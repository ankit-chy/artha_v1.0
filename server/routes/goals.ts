import { Router } from 'express'
import db from '../db.js'
import { isValidIsoDate } from '../validation.js'

interface GoalInput {
  name?: unknown
  target_amount?: unknown
  current_amount?: unknown
  target_date?: unknown
}

interface Goal {
  id: number
  name: string
  target_amount: number
  current_amount: number
  target_date: string | null
  created_at: string
}

const router = Router()

const listGoals = db.prepare(`
  SELECT id, name, target_amount, current_amount, target_date, created_at
  FROM goals
  ORDER BY created_at DESC, id DESC
`)

const getGoal = db.prepare(`
  SELECT id, name, target_amount, current_amount, target_date, created_at
  FROM goals
  WHERE id = ?
`)

const createGoal = db.prepare(`
  INSERT INTO goals (name, target_amount, current_amount, target_date)
  VALUES (@name, @target_amount, @current_amount, @target_date)
`)

const updateGoal = db.prepare(`
  UPDATE goals
  SET name = @name, target_amount = @target_amount, current_amount = @current_amount, target_date = @target_date
  WHERE id = @id
`)

const deleteGoal = db.prepare('DELETE FROM goals WHERE id = ?')

const parseGoal = (body: GoalInput, existing?: Goal) => {
  const name = body.name === undefined && existing ? existing.name : typeof body.name === 'string' ? body.name.trim() : ''
  const targetAmount =
    body.target_amount === undefined && existing
      ? existing.target_amount
      : typeof body.target_amount === 'number'
        ? body.target_amount
        : Number.NaN
  const currentAmount =
    body.current_amount === undefined && existing
      ? existing.current_amount
      : typeof body.current_amount === 'number'
        ? body.current_amount
        : 0
  const targetDateValue = body.target_date === undefined && existing ? existing.target_date : body.target_date
  const targetDate = targetDateValue === null || targetDateValue === '' ? null : targetDateValue

  if (!name || name.length > 120) return { error: 'name is required and must be at most 120 characters' } as const
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) return { error: 'target_amount must be a positive number' } as const
  if (!Number.isFinite(currentAmount) || currentAmount < 0) return { error: 'current_amount must be zero or greater' } as const
  if (targetDate !== null && (typeof targetDate !== 'string' || !isValidIsoDate(targetDate))) {
    return { error: 'target_date must be null or a valid date in YYYY-MM-DD format' } as const
  }

  return { name, target_amount: targetAmount, current_amount: currentAmount, target_date: targetDate } as const
}

router.get('/', (_request, response) => {
  response.json(listGoals.all())
})

router.post('/', (request, response) => {
  const goal = parseGoal((request.body ?? {}) as GoalInput)
  if ('error' in goal) {
    response.status(400).json({ error: goal.error })
    return
  }

  const result = createGoal.run(goal)
  response.status(201).json(getGoal.get(result.lastInsertRowid))
})

router.put('/:id', (request, response) => {
  const id = Number(request.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }

  const existing = getGoal.get(id) as Goal | undefined
  if (!existing) {
    response.status(404).json({ error: 'goal not found' })
    return
  }

  const goal = parseGoal((request.body ?? {}) as GoalInput, existing)
  if ('error' in goal) {
    response.status(400).json({ error: goal.error })
    return
  }

  updateGoal.run({ id, ...goal })
  response.json(getGoal.get(id))
})

router.delete('/:id', (request, response) => {
  const id = Number(request.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    response.status(400).json({ error: 'id must be a positive integer' })
    return
  }

  const result = deleteGoal.run(id)
  if (result.changes === 0) {
    response.status(404).json({ error: 'goal not found' })
    return
  }

  response.status(204).send()
})

export default router
