import { Router } from 'express'
import db from '../db.js'
import { isValidIsoDate } from '../validation.js'
import { bulkDeleteTransactions } from '../bulkDelete.js'

type TransactionType = 'income' | 'expense'

interface TransactionInput {
  type?: unknown
  merchant?: unknown
  amount?: unknown
  category?: unknown
  date?: unknown
  account?: unknown
  payment_method?: unknown
  category2?: unknown
  comments?: unknown
}

interface Transaction extends Omit<Required<TransactionInput>, 'amount'> {
  id: number
  type: TransactionType
  merchant: string
  amount: number
  category: string
  date: string
  account: string
  payment_method: string
  category2: string
  comments: string
  created_at: string
}

const router = Router()

const listTransactions = db.prepare(`
  SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at
  FROM transactions
  ORDER BY date DESC, id DESC
`)

const createTransaction = db.prepare(`
  INSERT INTO transactions (type, merchant, amount, category, category2, account, payment_method, comments, date)
  VALUES (@type, @merchant, @amount, @category, @category2, @account, @payment_method, @comments, @date)
`)

const getTransaction = db.prepare(`
  SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at
  FROM transactions
  WHERE id = ?
`)

const deleteTransaction = db.prepare('DELETE FROM transactions WHERE id = ?')

router.get('/', (_request, response) => {
  response.json(listTransactions.all())
})

router.post('/', (request, response) => {
  const body = (request.body ?? {}) as TransactionInput
  const type = body.type
  const merchant = typeof body.merchant === 'string' ? body.merchant.trim() : ''
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Unassigned'
  const date = typeof body.date === 'string' ? body.date.trim() : ''
  const amount = typeof body.amount === 'number' ? body.amount : Number.NaN
  const account = typeof body.account === 'string' && body.account.trim() ? body.account.trim() : 'Unassigned'
  const paymentMethod = typeof body.payment_method === 'string' && body.payment_method.trim() ? body.payment_method.trim() : 'Unassigned'
  const category2 = typeof body.category2 === 'string' && body.category2.trim() ? body.category2.trim() : 'Unassigned'
  const comments = typeof body.comments === 'string' ? body.comments.trim() : ''

  if (type !== 'income' && type !== 'expense') {
    response.status(400).json({ error: 'type must be income or expense' })
    return
  }

  if (!merchant) {
    response.status(400).json({ error: 'merchant is required' })
    return
  }

  if (account.length > 100 || paymentMethod.length > 100 || category2.length > 100 || category.length > 100) {
    response.status(400).json({ error: 'account and classification fields must be 100 characters or fewer' })
    return
  }

  if (comments.length > 2000) {
    response.status(400).json({ error: 'comments must be 2000 characters or fewer' })
    return
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    response.status(400).json({ error: 'amount must be a positive number' })
    return
  }

  if (!isValidIsoDate(date)) {
    response.status(400).json({ error: 'date must be a valid date in YYYY-MM-DD format' })
    return
  }

  const result = createTransaction.run({ type, merchant, amount, category, category2, account, payment_method: paymentMethod, comments, date })
  const transaction = getTransaction.get(result.lastInsertRowid) as Transaction

  response.status(201).json(transaction)
})

router.delete('/bulk', (request, response) => {
  const ids = (request.body as { ids?: unknown } | undefined)?.ids
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5000 ||
      ids.some((id) => !Number.isSafeInteger(id) || Number(id) <= 0)) {
    response.status(400).json({ error: 'ids must contain between 1 and 5000 positive integers' })
    return
  }

  response.json({ deleted: bulkDeleteTransactions(db, ids as number[]) })
})

router.delete('/:id', (request, response) => {
  const id = Number(request.params.id)

  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }

  const result = deleteTransaction.run(id)

  if (result.changes === 0) {
    response.status(404).json({ error: 'transaction not found' })
    return
  }

  response.status(204).send()
})

export default router
