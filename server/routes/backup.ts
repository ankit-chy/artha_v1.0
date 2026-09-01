import { Router } from 'express'
import db from '../db.js'
import { duplicateKey, normalizeMerchant } from '../importParser.js'
import { isValidIsoDate, isValidMonth } from '../validation.js'

const BACKUP_VERSION = 1

interface BackupTransaction {
  id: number
  type: 'income' | 'expense'
  merchant: string
  amount: number
  category: string
  account: string
  payment_method: string
  category2: string
  comments: string
  date: string
  created_at: string
}

interface BackupBudget {
  id: number
  category: string
  monthly_limit: number
  month: string
  created_at: string
}

interface BackupGoal {
  id: number
  name: string
  target_amount: number
  current_amount: number
  target_date: string | null
  created_at: string
}

interface ArthaBackup {
  version: number
  createdAt: string
  data: {
    transactions: BackupTransaction[]
    budgets: BackupBudget[]
    goals: BackupGoal[]
  }
}

const router = Router()

const selectTransactions = db.prepare('SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at FROM transactions ORDER BY id ASC')
const selectBudgets = db.prepare('SELECT id, category, monthly_limit, month, created_at FROM budgets ORDER BY id ASC')
const selectGoals = db.prepare('SELECT id, name, target_amount, current_amount, target_date, created_at FROM goals ORDER BY id ASC')

const insertTransaction = db.prepare(`
  INSERT INTO transactions (type, merchant, amount, category, category2, account, payment_method, comments, date, created_at)
  VALUES (@type, @merchant, @amount, @category, @category2, @account, @payment_method, @comments, @date, @created_at)
`)
const insertTransactionWithId = db.prepare(`
  INSERT INTO transactions (id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at)
  VALUES (@id, @type, @merchant, @amount, @category, @category2, @account, @payment_method, @comments, @date, @created_at)
`)
const insertBudget = db.prepare(`
  INSERT INTO budgets (category, monthly_limit, month, created_at)
  VALUES (@category, @monthly_limit, @month, @created_at)
`)
const insertBudgetWithId = db.prepare(`
  INSERT INTO budgets (id, category, monthly_limit, month, created_at)
  VALUES (@id, @category, @monthly_limit, @month, @created_at)
`)
const insertGoal = db.prepare(`
  INSERT INTO goals (name, target_amount, current_amount, target_date, created_at)
  VALUES (@name, @target_amount, @current_amount, @target_date, @created_at)
`)
const insertGoalWithId = db.prepare(`
  INSERT INTO goals (id, name, target_amount, current_amount, target_date, created_at)
  VALUES (@id, @name, @target_amount, @current_amount, @target_date, @created_at)
`)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const validCreatedAt = (value: unknown) => typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
const validId = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0
const uniqueIds = (rows: Array<{ id: number }>) => new Set(rows.map((row) => row.id)).size === rows.length

const validateBackup = (value: unknown): { backup: ArthaBackup } | { error: string } => {
  if (!isRecord(value)) return { error: 'Backup must be a JSON object.' }
  if (value.version !== BACKUP_VERSION) return { error: `Unsupported backup version. Expected version ${BACKUP_VERSION}.` }
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) {
    return { error: 'Backup createdAt must be a valid date.' }
  }
  if (!isRecord(value.data)) return { error: 'Backup data section is missing.' }

  const { transactions, budgets, goals } = value.data
  if (!Array.isArray(transactions) || !Array.isArray(budgets) || !Array.isArray(goals)) {
    return { error: 'Backup data must contain transactions, budgets, and goals arrays.' }
  }

  const validTransactions = transactions.every((row) => isRecord(row) &&
    validId(row.id) && (row.type === 'income' || row.type === 'expense') &&
    typeof row.merchant === 'string' && normalizeMerchant(row.merchant).length > 0 &&
    typeof row.amount === 'number' && Number.isFinite(row.amount) && row.amount > 0 &&
    typeof row.category === 'string' && row.category.trim().length > 0 &&
    (row.account === undefined || (typeof row.account === 'string' && row.account.trim().length > 0 && row.account.length <= 100)) &&
    (row.payment_method === undefined || (typeof row.payment_method === 'string' && row.payment_method.trim().length > 0 && row.payment_method.length <= 100)) &&
    (row.category2 === undefined || (typeof row.category2 === 'string' && row.category2.trim().length > 0 && row.category2.length <= 100)) &&
    (row.comments === undefined || (typeof row.comments === 'string' && row.comments.length <= 2000)) &&
    typeof row.date === 'string' && isValidIsoDate(row.date) && validCreatedAt(row.created_at))
  if (!validTransactions) return { error: 'Backup contains an invalid transaction.' }

  const validBudgets = budgets.every((row) => isRecord(row) && validId(row.id) &&
    typeof row.category === 'string' && row.category.trim().length > 0 &&
    typeof row.monthly_limit === 'number' && Number.isFinite(row.monthly_limit) && row.monthly_limit > 0 &&
    typeof row.month === 'string' && isValidMonth(row.month) && validCreatedAt(row.created_at))
  if (!validBudgets) return { error: 'Backup contains an invalid budget.' }

  const validGoals = goals.every((row) => isRecord(row) && validId(row.id) &&
    typeof row.name === 'string' && row.name.trim().length > 0 &&
    typeof row.target_amount === 'number' && Number.isFinite(row.target_amount) && row.target_amount > 0 &&
    typeof row.current_amount === 'number' && Number.isFinite(row.current_amount) && row.current_amount >= 0 &&
    (row.target_date === null || (typeof row.target_date === 'string' && isValidIsoDate(row.target_date))) &&
    validCreatedAt(row.created_at))
  if (!validGoals) return { error: 'Backup contains an invalid savings goal.' }

  const typed = value as unknown as ArthaBackup
  typed.data.transactions = typed.data.transactions.map((transaction) => ({
    ...transaction,
    account: typeof transaction.account === 'string' && transaction.account.trim() ? transaction.account.trim() : 'Unassigned',
    payment_method: typeof transaction.payment_method === 'string' && transaction.payment_method.trim() ? transaction.payment_method.trim() : 'Unassigned',
    category2: typeof transaction.category2 === 'string' && transaction.category2.trim() ? transaction.category2.trim() : 'Unassigned',
    comments: typeof transaction.comments === 'string' ? transaction.comments.trim() : '',
  }))
  if (!uniqueIds(typed.data.transactions) || !uniqueIds(typed.data.budgets) || !uniqueIds(typed.data.goals)) {
    return { error: 'Backup contains duplicate IDs.' }
  }
  const budgetKeys = typed.data.budgets.map((budget) => `${budget.category.toLowerCase()}|${budget.month}`)
  if (new Set(budgetKeys).size !== budgetKeys.length) return { error: 'Backup contains duplicate category-month budgets.' }

  return { backup: typed }
}

const transactionKey = (transaction: BackupTransaction) =>
  duplicateKey({ ...transaction, description: transaction.merchant })
const budgetKey = (budget: Pick<BackupBudget, 'category' | 'month'>) => `${budget.category.toLowerCase()}|${budget.month}`
const goalKey = (goal: Pick<BackupGoal, 'name' | 'target_amount' | 'current_amount' | 'target_date'>) =>
  `${goal.name.toLowerCase().trim()}|${goal.target_amount.toFixed(2)}|${goal.current_amount.toFixed(2)}|${goal.target_date ?? ''}`

const getMergeSummary = (backup: ArthaBackup) => {
  const transactionKeys = new Set((selectTransactions.all() as BackupTransaction[]).map(transactionKey))
  const budgetKeys = new Set((selectBudgets.all() as BackupBudget[]).map(budgetKey))
  const goalKeys = new Set((selectGoals.all() as BackupGoal[]).map(goalKey))
  let transactionsToAdd = 0
  let budgetsToAdd = 0
  let goalsToAdd = 0

  for (const row of backup.data.transactions) {
    const key = transactionKey(row)
    if (!transactionKeys.has(key)) { transactionKeys.add(key); transactionsToAdd += 1 }
  }
  for (const row of backup.data.budgets) {
    const key = budgetKey(row)
    if (!budgetKeys.has(key)) { budgetKeys.add(key); budgetsToAdd += 1 }
  }
  for (const row of backup.data.goals) {
    const key = goalKey(row)
    if (!goalKeys.has(key)) { goalKeys.add(key); goalsToAdd += 1 }
  }

  return {
    transactionsToAdd,
    transactionsSkipped: backup.data.transactions.length - transactionsToAdd,
    budgetsToAdd,
    budgetsSkipped: backup.data.budgets.length - budgetsToAdd,
    goalsToAdd,
    goalsSkipped: backup.data.goals.length - goalsToAdd,
  }
}

router.get('/', (_request, response) => {
  const backup: ArthaBackup = {
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    data: {
      transactions: selectTransactions.all() as BackupTransaction[],
      budgets: selectBudgets.all() as BackupBudget[],
      goals: selectGoals.all() as BackupGoal[],
    },
  }
  const date = backup.createdAt.slice(0, 10)
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Content-Disposition', `attachment; filename="artha-backup-${date}.json"`)
  response.json(backup)
})

router.post('/preview', (request, response) => {
  const validated = validateBackup(request.body)
  if ('error' in validated) {
    response.status(validated.error.startsWith('Unsupported backup version') ? 409 : 400).json({ error: validated.error })
    return
  }

  const { backup } = validated
  response.json({
    version: backup.version,
    createdAt: backup.createdAt,
    counts: {
      transactions: backup.data.transactions.length,
      budgets: backup.data.budgets.length,
      goals: backup.data.goals.length,
    },
    merge: getMergeSummary(backup),
  })
})

router.post('/restore', (request, response) => {
  const body = isRecord(request.body) ? request.body : {}
  if (body.confirmed !== true) {
    response.status(400).json({ error: 'Restore requires explicit confirmation.' })
    return
  }
  if (body.mode !== 'merge' && body.mode !== 'replace') {
    response.status(400).json({ error: 'Restore mode must be merge or replace.' })
    return
  }

  const validated = validateBackup(body.backup)
  if ('error' in validated) {
    response.status(validated.error.startsWith('Unsupported backup version') ? 409 : 400).json({ error: validated.error })
    return
  }

  const summary = { transactionsAdded: 0, transactionsSkipped: 0, budgetsAdded: 0, budgetsSkipped: 0, goalsAdded: 0, goalsSkipped: 0 }
  const restore = db.transaction(() => {
    const { backup } = validated

    if (body.mode === 'replace') {
      db.exec('DELETE FROM transactions; DELETE FROM budgets; DELETE FROM goals;')
      for (const row of backup.data.transactions) insertTransactionWithId.run(row)
      for (const row of backup.data.budgets) insertBudgetWithId.run(row)
      for (const row of backup.data.goals) insertGoalWithId.run(row)
      summary.transactionsAdded = backup.data.transactions.length
      summary.budgetsAdded = backup.data.budgets.length
      summary.goalsAdded = backup.data.goals.length
      return
    }

    const transactionKeys = new Set((selectTransactions.all() as BackupTransaction[]).map(transactionKey))
    const budgetKeys = new Set((selectBudgets.all() as BackupBudget[]).map(budgetKey))
    const goalKeys = new Set((selectGoals.all() as BackupGoal[]).map(goalKey))

    for (const row of backup.data.transactions) {
      const key = transactionKey(row)
      if (transactionKeys.has(key)) summary.transactionsSkipped += 1
      else { insertTransaction.run(row); transactionKeys.add(key); summary.transactionsAdded += 1 }
    }
    for (const row of backup.data.budgets) {
      const key = budgetKey(row)
      if (budgetKeys.has(key)) summary.budgetsSkipped += 1
      else { insertBudget.run(row); budgetKeys.add(key); summary.budgetsAdded += 1 }
    }
    for (const row of backup.data.goals) {
      const key = goalKey(row)
      if (goalKeys.has(key)) summary.goalsSkipped += 1
      else { insertGoal.run(row); goalKeys.add(key); summary.goalsAdded += 1 }
    }
  })

  try {
    restore()
    response.json({ mode: body.mode, summary })
  } catch (error) {
    console.error('[backup] Restore failed', error)
    response.status(500).json({ error: 'Restore failed and no partial changes were saved.' })
  }
})

export default router
