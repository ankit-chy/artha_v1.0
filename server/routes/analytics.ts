import { Router } from 'express'
import db from '../db.js'
import { isValidMonth } from '../validation.js'

interface SummaryRow {
  total_income: number
  total_expenses: number
  transaction_count: number
}

interface CategoryRow {
  category: string
  amount: number
}

interface PaymentMethodRow {
  paymentMethod: string
  amount: number
}

interface Category2Row {
  category2: string
  amount: number
}

interface BudgetRow {
  id: number
  category: string
  monthly_limit: number
}

const standardCategories = [
  'Groceries', 'Food & Eating Out', 'Vehicle & Fuel', 'Bills & Utilities', 'Housing',
  'Shopping & Personal', 'Health', 'Entertainment & Subscriptions', 'EMI & Loan Repayment',
  'Family & Gifts', 'Other',
]

const router = Router()

const getSummary = db.prepare(`
  SELECT
    COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS total_income,
    COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS total_expenses,
    COUNT(*) AS transaction_count
  FROM transactions
  WHERE date >= ? AND date < ?
`)

const getSpendingByCategory = db.prepare(`
  SELECT category, SUM(amount) AS amount
  FROM transactions
  WHERE type = 'expense' AND date >= ? AND date < ?
  GROUP BY category
  ORDER BY amount DESC, category ASC
`)

const getExpensesByPaymentMethod = db.prepare(`
  SELECT payment_method AS paymentMethod, SUM(amount) AS amount
  FROM transactions
  WHERE type = 'expense' AND date >= ? AND date < ?
  GROUP BY payment_method
  ORDER BY amount DESC, payment_method ASC
`)

const getExpensesByCategory2 = db.prepare(`
  SELECT category2, SUM(amount) AS amount
  FROM transactions
  WHERE type = 'expense' AND date >= ? AND date < ?
  GROUP BY category2
  ORDER BY amount DESC, category2 ASC
`)

const getRecentTransactions = db.prepare(`
  SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at
  FROM transactions
  WHERE date >= ? AND date < ?
  ORDER BY date DESC, id DESC
  LIMIT 5
`)

const getBudgets = db.prepare(`
  SELECT id, category, monthly_limit
  FROM budgets
  WHERE month = ?
`)

const getMonthRange = (month: string) => {
  const [year, monthNumber] = month.split('-').map(Number)
  const nextMonth = monthNumber === 12 ? `${year + 1}-01` : `${year}-${String(monthNumber + 1).padStart(2, '0')}`
  return { start: `${month}-01`, end: `${nextMonth}-01` }
}

router.get('/', (request, response) => {
  const month = typeof request.query.month === 'string' ? request.query.month : ''

  if (!isValidMonth(month)) {
    response.status(400).json({ error: 'month must be in YYYY-MM format' })
    return
  }

  const { start, end } = getMonthRange(month)
  const summary = getSummary.get(start, end) as SummaryRow
  const spendingByCategory = (getSpendingByCategory.all(start, end) as CategoryRow[]).map((row) => ({
    category: row.category,
    amount: Number(row.amount),
  }))
  const expensesByPaymentMethod = (getExpensesByPaymentMethod.all(start, end) as PaymentMethodRow[]).map((row) => ({
    paymentMethod: row.paymentMethod || 'Unassigned',
    amount: Number(row.amount),
  }))
  const expensesByCategory2 = (getExpensesByCategory2.all(start, end) as Category2Row[]).map((row) => ({
    category2: row.category2 || 'Unassigned',
    amount: Number(row.amount),
  }))
  const totalIncome = Number(summary.total_income)
  const totalExpenses = Number(summary.total_expenses)
  const budgets = getBudgets.all(month) as BudgetRow[]
  const spendingMap = new Map(spendingByCategory.map((row) => [row.category, row.amount]))
  const budgetMap = new Map(budgets.map((row) => [row.category, row]))
  const categories = [...new Set([...standardCategories, ...spendingMap.keys(), ...budgetMap.keys()])]
  const budgetProgress = categories.map((category) => {
    const spent = spendingMap.get(category) ?? 0
    const budgetRow = budgetMap.get(category)
    const budget = budgetRow ? Number(budgetRow.monthly_limit) : 0
    const remaining = budget > 0 ? budget - spent : 0
    const percentageUsed = budget > 0 ? (spent / budget) * 100 : 0
    const status = budget > 0 && spent > budget ? 'over' : budget > 0 && percentageUsed >= 80 ? 'near' : 'within'

    return {
      budgetId: budgetRow?.id ?? null,
      category,
      spent,
      budget,
      remaining,
      percentageUsed,
      status,
    }
  })

  response.json({
    month,
    totalIncome,
    totalExpenses,
    netBalance: totalIncome - totalExpenses,
    transactionCount: Number(summary.transaction_count),
    spendingByCategory,
    expensesByPaymentMethod,
    expensesByCategory2,
    topExpenseCategories: spendingByCategory.slice(0, 5),
    recentTransactions: getRecentTransactions.all(start, end),
    budgetProgress,
  })
})

export default router
