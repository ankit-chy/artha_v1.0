import { Router } from 'express'
import db from '../db.js'
import { normalizeMerchant } from '../importParser.js'

type Frequency = 'weekly' | 'monthly' | 'yearly'

interface TransactionRow {
  id: number
  merchant: string
  type: 'income' | 'expense'
  amount: number
  date: string
  account: string
}

interface FrequencyRule {
  frequency: Frequency
  minimumDays: number
  maximumDays: number
}

const frequencyRules: FrequencyRule[] = [
  { frequency: 'weekly', minimumDays: 5, maximumDays: 9 },
  { frequency: 'monthly', minimumDays: 26, maximumDays: 35 },
  { frequency: 'yearly', minimumDays: 350, maximumDays: 380 },
]

const router = Router()

const getTransactions = db.prepare(`
  SELECT id, merchant, type, amount, date, account
  FROM transactions
  ORDER BY date ASC, id ASC
`)

const daysBetween = (start: string, end: string) =>
  Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000)

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

const estimateNextDate = (date: string, frequency: Frequency) => {
  const current = new Date(`${date}T00:00:00Z`)

  if (frequency === 'weekly') current.setUTCDate(current.getUTCDate() + 7)
  if (frequency === 'monthly') {
    const day = current.getUTCDate()
    current.setUTCDate(1)
    current.setUTCMonth(current.getUTCMonth() + 1)
    const lastDay = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate()
    current.setUTCDate(Math.min(day, lastDay))
  }
  if (frequency === 'yearly') {
    const month = current.getUTCMonth()
    const day = current.getUTCDate()
    current.setUTCDate(1)
    current.setUTCFullYear(current.getUTCFullYear() + 1)
    current.setUTCMonth(month)
    const lastDay = new Date(Date.UTC(current.getUTCFullYear(), month + 1, 0)).getUTCDate()
    current.setUTCDate(Math.min(day, lastDay))
  }

  return current.toISOString().slice(0, 10)
}

router.get('/', (_request, response) => {
  const groups = new Map<string, TransactionRow[]>()

  for (const transaction of getTransactions.all() as TransactionRow[]) {
    const merchantKey = normalizeMerchant(transaction.merchant)
    if (!merchantKey) continue
    const key = `${transaction.account}|${transaction.type}|${merchantKey}`
    const group = groups.get(key) ?? []
    group.push(transaction)
    groups.set(key, group)
  }

  const recurring = [...groups.values()].flatMap((transactions) => {
    if (transactions.length < 2) return []

    const intervals = transactions.slice(1).map((transaction, index) => daysBetween(transactions[index].date, transaction.date))
    const candidates = frequencyRules
      .map((rule) => ({
        ...rule,
        intervalFit: intervals.filter((days) => days >= rule.minimumDays && days <= rule.maximumDays).length / intervals.length,
      }))
      .sort((a, b) => b.intervalFit - a.intervalFit)
    const best = candidates[0]

    if (!best || best.intervalFit < 0.7) return []

    const amounts = transactions.map((transaction) => Number(transaction.amount))
    const typicalAmount = median(amounts)
    const averageDeviation = amounts.reduce((sum, amount) => sum + Math.abs(amount - typicalAmount), 0) / amounts.length
    const relativeVariation = typicalAmount > 0 ? averageDeviation / typicalAmount : 1

    if (relativeVariation > 0.5) return []

    const amountConsistency = Math.max(0, 1 - relativeVariation / 0.5)
    const occurrenceStrength = Math.min(1, (transactions.length - 1) / 3)
    let confidence = (best.intervalFit * 0.65 + amountConsistency * 0.25 + occurrenceStrength * 0.1) * 100
    if (transactions.length === 2) confidence = Math.min(confidence, 75)
    if (confidence < 65) return []

    const lastTransaction = transactions.at(-1)!
    return [
      {
        merchant: lastTransaction.merchant,
        account: lastTransaction.account,
        type: lastTransaction.type,
        typicalAmount: Math.round(typicalAmount * 100) / 100,
        frequency: best.frequency,
        confidence: Math.round(confidence),
        lastTransactionDate: lastTransaction.date,
        estimatedNextDate: estimateNextDate(lastTransaction.date, best.frequency),
        occurrences: transactions.length,
      },
    ]
  })

  recurring.sort((a, b) => b.confidence - a.confidence || b.lastTransactionDate.localeCompare(a.lastTransactionDate))
  response.json(recurring)
})

export default router
