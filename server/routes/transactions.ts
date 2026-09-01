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

interface ValidatedTransactionInput {
  type: TransactionType
  merchant: string
  amount: number
  category: string
  date: string
  account: string
  payment_method: string
  category2: string
  comments: string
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

const updateTransaction = db.prepare(`
  UPDATE transactions
  SET type = @type, merchant = @merchant, amount = @amount, category = @category,
      category2 = @category2, account = @account, payment_method = @payment_method,
      comments = @comments, date = @date
  WHERE id = @id
`)

const deleteTransaction = db.prepare('DELETE FROM transactions WHERE id = ?')

const validateTransaction = (body: TransactionInput): { value: ValidatedTransactionInput } | { error: string } => {
  const type = body.type
  const merchant = typeof body.merchant === 'string' ? body.merchant.trim() : ''
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Unassigned'
  const date = typeof body.date === 'string' ? body.date.trim() : ''
  const amount = typeof body.amount === 'number' ? body.amount : Number.NaN
  const account = typeof body.account === 'string' && body.account.trim() ? body.account.trim() : 'Unassigned'
  const paymentMethod = typeof body.payment_method === 'string' && body.payment_method.trim() ? body.payment_method.trim() : 'Unassigned'
  const category2 = typeof body.category2 === 'string' && body.category2.trim() ? body.category2.trim() : 'Unassigned'
  const comments = typeof body.comments === 'string' ? body.comments.trim() : ''

  if (type !== 'income' && type !== 'expense') return { error: 'type must be income or expense' }
  if (!merchant) return { error: 'merchant is required' }
  if (account.length > 100 || paymentMethod.length > 100 || category2.length > 100 || category.length > 100) {
    return { error: 'account and classification fields must be 100 characters or fewer' }
  }
  if (comments.length > 2000) return { error: 'comments must be 2000 characters or fewer' }
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'amount must be a positive number' }
  if (!isValidIsoDate(date)) return { error: 'date must be a valid date in YYYY-MM-DD format' }

  return { value: { type, merchant, amount, category, category2, account, payment_method: paymentMethod, comments, date } }
}

router.get('/', (_request, response) => {
  response.json(listTransactions.all())
})

router.post('/', (request, response) => {
  const body = (request.body ?? {}) as TransactionInput
  const validated = validateTransaction(body)
  if ('error' in validated) {
    response.status(400).json({ error: validated.error })
    return
  }

  const result = createTransaction.run(validated.value)
  const transaction = getTransaction.get(result.lastInsertRowid) as Transaction

  response.status(201).json(transaction)
})

router.put('/:id', (request, response) => {
  const id = Number(request.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }

  const validated = validateTransaction((request.body ?? {}) as TransactionInput)
  if ('error' in validated) {
    response.status(400).json({ error: validated.error })
    return
  }

  const result = updateTransaction.run({ id, ...validated.value })
  if (result.changes === 0) {
    response.status(404).json({ error: 'transaction not found' })
    return
  }

  response.json(getTransaction.get(id) as Transaction)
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
