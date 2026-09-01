import { Router } from 'express'
import db from '../db.js'
import { isValidMonth } from '../validation.js'

interface ExportTransaction {
  date: string
  type: 'income' | 'expense'
  merchant: string
  category: string
  account: string
  payment_method: string
  category2: string
  comments: string
  amount: number
  created_at: string
}

const router = Router()

const escapeCsv = (value: string | number) => {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

router.get('/transactions.csv', (request, response) => {
  const month = typeof request.query.month === 'string' ? request.query.month : ''
  const type = typeof request.query.type === 'string' ? request.query.type : ''
  const category = typeof request.query.category === 'string' ? request.query.category.trim() : ''
  const search = typeof request.query.search === 'string' ? request.query.search.trim() : ''
  const account = typeof request.query.account === 'string' ? request.query.account.trim() : ''
  const paymentMethod = typeof request.query.payment_method === 'string' ? request.query.payment_method.trim() : ''
  const category2 = typeof request.query.category2 === 'string' ? request.query.category2.trim() : ''

  if (month && !isValidMonth(month)) {
    response.status(400).json({ error: 'month must be in YYYY-MM format' })
    return
  }
  if (type && type !== 'income' && type !== 'expense') {
    response.status(400).json({ error: 'type must be income or expense' })
    return
  }

  const clauses: string[] = []
  const parameters: Array<string> = []

  if (month) {
    const [year, monthNumber] = month.split('-').map(Number)
    const nextMonth = monthNumber === 12 ? `${year + 1}-01` : `${year}-${String(monthNumber + 1).padStart(2, '0')}`
    clauses.push('date >= ? AND date < ?')
    parameters.push(`${month}-01`, `${nextMonth}-01`)
  }
  if (type) {
    clauses.push('type = ?')
    parameters.push(type)
  }
  if (category) {
    clauses.push('category = ?')
    parameters.push(category)
  }
  if (search) {
    clauses.push('(instr(lower(merchant), lower(?)) > 0 OR instr(lower(comments), lower(?)) > 0)')
    parameters.push(search, search)
  }
  if (account) {
    clauses.push('account = ?')
    parameters.push(account)
  }
  if (paymentMethod) {
    clauses.push('payment_method = ?')
    parameters.push(paymentMethod)
  }
  if (category2) {
    clauses.push('category2 = ?')
    parameters.push(category2)
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const transactions = db.prepare(`
    SELECT date, type, merchant, category, category2, account, payment_method, comments, amount, created_at
    FROM transactions
    ${where}
    ORDER BY date DESC, id DESC
  `).all(...parameters) as ExportTransaction[]

  const header = ['Date', 'Type', 'Merchant', 'Account', 'Payment Method', 'Category 1', 'Category 2', 'Comments', 'Amount', 'Created At']
  const rows = transactions.map((transaction) => [
    transaction.date,
    transaction.type,
    transaction.merchant,
    transaction.account,
    transaction.payment_method,
    transaction.category,
    transaction.category2,
    transaction.comments,
    transaction.amount,
    transaction.created_at,
  ])
  const csv = [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n')
  const suffix = month || 'all'

  response.setHeader('Content-Type', 'text/csv; charset=utf-8')
  response.setHeader('Content-Disposition', `attachment; filename="artha-transactions-${suffix}.csv"`)
  response.send(`\uFEFF${csv}\r\n`)
})

export default router
