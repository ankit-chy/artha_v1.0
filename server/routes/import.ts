import { Router, raw } from 'express'
import db from '../db.js'
import {
  duplicateKey,
  normalizeMerchant,
  parseWorkbook,
  type DuplicateMatch,
  type ImportAction,
  type ImportPreviewRow,
} from '../importParser.js'

type ConfirmedImportRow = ImportPreviewRow & { action: ImportAction }

const router = Router()

const existingTransactions = db.prepare(`
  SELECT id, date, amount, merchant, type, category, category2, account, payment_method, comments, created_at
  FROM transactions
  ORDER BY id ASC
`)

const insertTransaction = db.prepare(`
  INSERT INTO transactions (type, merchant, amount, category, category2, account, payment_method, comments, date)
  VALUES (@type, @merchant, @amount, @category, @category2, @account, @payment_method, @comments, @date)
`)

const getAllTransactions = db.prepare(`
  SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at
  FROM transactions
  ORDER BY date DESC, id DESC
`)

const getTransactionById = db.prepare(`
  SELECT id, date, amount, merchant, type, category, category2, account, payment_method, comments, created_at
  FROM transactions
  WHERE id = ?
`)

const updateTransaction = db.prepare(`
  UPDATE transactions
  SET type = @type, merchant = @merchant, amount = @amount, category = @category,
      category2 = @category2, account = @account, payment_method = @payment_method,
      comments = @comments, date = @date
  WHERE id = @id
`)

const keyForTransaction = (transaction: DuplicateMatch) =>
  duplicateKey({ ...transaction, description: transaction.merchant })

const getExistingByKey = () => {
  const matches = new Map<string, DuplicateMatch>()
  for (const transaction of existingTransactions.all() as DuplicateMatch[]) {
    const key = keyForTransaction(transaction)
    if (!matches.has(key)) matches.set(key, transaction)
  }
  return matches
}

router.post('/preview', raw({ type: 'application/octet-stream', limit: '15mb' }), (request, response) => {
  const fileName = request.header('x-file-name') ?? ''
  const account = request.header('x-account')?.trim() ?? ''

  if (!/\.(xlsx|xls)$/i.test(fileName)) {
    response.status(400).json({ error: 'Please upload an .xls or .xlsx file.' })
    return
  }

  if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
    response.status(400).json({ error: 'The uploaded file is empty.' })
    return
  }

  if (account.length > 100) {
    response.status(400).json({ error: 'Account must be 100 characters or fewer.' })
    return
  }

  try {
    const parsed = parseWorkbook(request.body, account || 'Unassigned')
    const existingByKey = getExistingByKey()
    const rows: ImportPreviewRow[] = parsed.rows.map((row) => {
      const previewRow = account ? row : { ...row, account: '' }
      const matchedTransaction = existingByKey.get(duplicateKey(previewRow)) ?? null
      const duplicate = matchedTransaction !== null
      return { ...previewRow, duplicate, matchedTransaction, action: duplicate ? 'skip' : 'import' }
    })

    response.json({ ...parsed, rows })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not parse the workbook.'
    response.status(400).json({ error: message })
  }
})

router.post('/confirm', (request, response) => {
  const rows = (request.body as { rows?: unknown } | undefined)?.rows

  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 5000) {
    response.status(400).json({ error: 'Select between 1 and 5000 transactions to import.' })
    return
  }

  const selected = rows.filter((row): row is ConfirmedImportRow => {
    if (!row || typeof row !== 'object') return false
    const value = row as Partial<ImportPreviewRow>
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(value.date ?? '') &&
      typeof value.description === 'string' &&
      normalizeMerchant(value.description).length > 0 &&
      (value.type === 'income' || value.type === 'expense') &&
      typeof value.amount === 'number' &&
      Number.isFinite(value.amount) &&
      value.amount > 0 &&
      typeof value.category === 'string' &&
      value.category.trim().length <= 100 &&
      typeof value.category2 === 'string' &&
      value.category2.trim().length > 0 && value.category2.trim().length <= 100 &&
      typeof value.account === 'string' &&
      value.account.trim().length <= 100 &&
      typeof value.payment_method === 'string' &&
      value.payment_method.trim().length > 0 && value.payment_method.trim().length <= 100 &&
      typeof value.comments === 'string' && value.comments.trim().length <= 2000 &&
      (value.action === 'import' ||
        value.action === 'skip' ||
        value.action === 'import_anyway' ||
        value.action === 'replace')
    )
  })

  if (selected.length !== rows.length) {
    response.status(400).json({ error: 'One or more selected transactions are invalid.' })
    return
  }

  const summary = { imported: 0, replaced: 0, skipped: 0, failed: 0 }

  const saveRows = db.transaction(() => {
    const existingByKey = getExistingByKey()

    for (const row of selected) {
      const key = duplicateKey(row)
      const storedAccount = row.account.trim() || 'Unassigned'

      if (row.action === 'skip') {
        summary.skipped += 1
        continue
      }

      if (row.action === 'replace') {
        const matchedId = row.matchedTransaction?.id
        const currentMatch = Number.isSafeInteger(matchedId)
          ? (getTransactionById.get(matchedId) as DuplicateMatch | undefined)
          : undefined

        if (!currentMatch || keyForTransaction(currentMatch) !== key) {
          throw new Error(`The matched transaction for statement row ${row.rowNumber} has changed or no longer exists.`)
        }

        updateTransaction.run({
          id: currentMatch.id,
          type: row.type,
          merchant: row.description.trim(),
          amount: row.amount,
          category: row.category.trim() || 'Unassigned',
          category2: row.category2.trim(),
          account: storedAccount,
          payment_method: row.payment_method.trim(),
          comments: row.comments.trim(),
          date: row.date,
        })
        existingByKey.set(key, {
          ...currentMatch, merchant: row.description.trim(), category: row.category.trim() || 'Unassigned',
          category2: row.category2.trim(), account: storedAccount, payment_method: row.payment_method.trim(),
          comments: row.comments.trim(),
        })
        summary.replaced += 1
        continue
      }

      if (row.action === 'import' && existingByKey.has(key)) {
        summary.skipped += 1
        continue
      }

      const result = insertTransaction.run({
        type: row.type,
        merchant: row.description.trim(),
        amount: row.amount,
        category: row.category.trim() || 'Unassigned',
        category2: row.category2.trim(),
        account: storedAccount,
        payment_method: row.payment_method.trim(),
        comments: row.comments.trim(),
        date: row.date,
      })
      existingByKey.set(key, {
        id: Number(result.lastInsertRowid),
        type: row.type,
        merchant: row.description.trim(),
        amount: row.amount,
        category: row.category.trim() || 'Unassigned',
        category2: row.category2.trim(),
        account: storedAccount,
        payment_method: row.payment_method.trim(),
        comments: row.comments.trim(),
        date: row.date,
        created_at: '',
      })
      summary.imported += 1
    }
  })

  try {
    saveRows()
    response.status(201).json({ summary, transactions: getAllTransactions.all() })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The import could not be completed.'
    response.status(409).json({ error: message, summary: { imported: 0, replaced: 0, skipped: 0, failed: 1 } })
  }
})

export default router
