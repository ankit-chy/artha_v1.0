import { Router } from 'express'
import db from '../db.js'
import { isValidMonth } from '../validation.js'

interface BudgetInput {
  category?: unknown
  monthly_limit?: unknown
  month?: unknown
}

const router = Router()
const listBudgets = db.prepare(`
  SELECT id, category, monthly_limit, month, created_at
  FROM budgets
  WHERE month = ?
  ORDER BY category ASC
`)

const upsertBudget = db.prepare(`
  INSERT INTO budgets (category, monthly_limit, month)
  VALUES (@category, @monthly_limit, @month)
  ON CONFLICT(category, month) DO UPDATE SET monthly_limit = excluded.monthly_limit
`)

const getBudget = db.prepare(`
  SELECT id, category, monthly_limit, month, created_at
  FROM budgets
  WHERE category = ? AND month = ?
`)
const getBudgetById = db.prepare(`
  SELECT id, category, monthly_limit, month, created_at
  FROM budgets
  WHERE id = ?
`)
const updateBudget = db.prepare(`
  UPDATE budgets SET category = @category, monthly_limit = @monthly_limit WHERE id = @id
`)

const deleteBudget = db.prepare('DELETE FROM budgets WHERE id = ?')

router.get('/', (request, response) => {
  const month = typeof request.query.month === 'string' ? request.query.month : ''
  if (!isValidMonth(month)) {
    response.status(400).json({ error: 'month must be in YYYY-MM format' })
    return
  }

  response.json(listBudgets.all(month))
})

router.put('/', (request, response) => {
  const body = (request.body ?? {}) as BudgetInput
  const category = typeof body.category === 'string' ? body.category.trim() : ''
  const month = typeof body.month === 'string' ? body.month : ''
  const monthlyLimit = typeof body.monthly_limit === 'number' ? body.monthly_limit : Number.NaN

  if (!category || category.length > 100) {
    response.status(400).json({ error: 'category is required and must be at most 100 characters' })
    return
  }

  if (!isValidMonth(month)) {
    response.status(400).json({ error: 'month must be in YYYY-MM format' })
    return
  }

  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    response.status(400).json({ error: 'monthly_limit must be a positive number' })
    return
  }

  upsertBudget.run({ category, monthly_limit: monthlyLimit, month })
  response.json(getBudget.get(category, month))
})

router.put('/:id', (request, response) => {
  const id = Number(request.params.id)
  const body = (request.body ?? {}) as BudgetInput
  const category = typeof body.category === 'string' ? body.category.trim() : ''
  const monthlyLimit = typeof body.monthly_limit === 'number' ? body.monthly_limit : Number.NaN

  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }
  if (!category || category.length > 100) {
    response.status(400).json({ error: 'category is required and must be at most 100 characters' })
    return
  }
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    response.status(400).json({ error: 'monthly_limit must be a positive number' })
    return
  }
  if (!getBudgetById.get(id)) {
    response.status(404).json({ error: 'budget not found' })
    return
  }

  try {
    updateBudget.run({ id, category, monthly_limit: monthlyLimit })
    response.json(getBudgetById.get(id))
  } catch {
    response.status(409).json({ error: 'A budget already exists for this category and month.' })
  }
})

router.delete('/:id', (request, response) => {
  const id = Number(request.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }

  const result = deleteBudget.run(id)
  if (result.changes === 0) {
    response.status(404).json({ error: 'budget not found' })
    return
  }

  response.status(204).send()
})

export default router
