import { Router, raw } from 'express'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { createWorker } from 'tesseract.js'
import db from '../db.js'
import { duplicateKey, suggestCategory, suggestCategory2, suggestPaymentMethod } from '../importParser.js'
import { isValidIsoDate } from '../validation.js'

interface ExistingTransaction {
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

const router = Router()

const getTransactions = db.prepare(`
  SELECT id, type, merchant, amount, category, category2, account, payment_method, comments, date, created_at
  FROM transactions
  ORDER BY id ASC
`)

const findDuplicate = (date: string, amount: number, merchant: string, type: 'income' | 'expense', account: string) => {
  const key = duplicateKey({ date, amount, description: merchant, type, account })
  return (getTransactions.all() as ExistingTransaction[]).find((transaction) =>
    duplicateKey({ ...transaction, description: transaction.merchant }) === key,
  ) ?? null
}

const parseAmount = (text: string) => {
  const amountPattern = /(?:₹|rs\.?|inr)?\s*(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)/gi
  const candidates: Array<{ amount: number; score: number; index: number }> = []

  text.split(/\r?\n/).forEach((line, index) => {
    const normalized = line.toLowerCase()
    const score = /grand\s*total|amount\s*due|net\s*(?:amount|payable)|balance\s*due/.test(normalized)
      ? 5
      : /\btotal\b/.test(normalized)
        ? 4
        : /\bamount\b/.test(normalized)
          ? 3
          : /₹|\brs\.?\b|\binr\b/.test(normalized)
            ? 2
            : 0

    for (const match of line.matchAll(amountPattern)) {
      const amount = Number(match[1].replace(/,/g, ''))
      if (Number.isFinite(amount) && amount > 0 && amount < 100_000_000) {
        candidates.push({ amount, score, index })
      }
    }
  })

  const prioritized = candidates.filter((candidate) => candidate.score > 0)
  const pool = prioritized.length > 0 ? prioritized : candidates.filter((candidate) => Number.isInteger(candidate.amount) === false)
  return pool.sort((a, b) => b.score - a.score || b.index - a.index || b.amount - a.amount)[0]?.amount ?? 0
}

const parseDate = (text: string) => {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  const dayFirst = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/)
  const monthNames: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  }
  const named = text.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d{2}|\d{2})\b/i)

  let year: number
  let month: number
  let day: number

  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3])
  } else if (dayFirst) {
    day = Number(dayFirst[1]); month = Number(dayFirst[2]); year = Number(dayFirst[3])
    if (year < 100) year += 2000
  } else if (named) {
    day = Number(named[1]); month = monthNames[named[2].slice(0, 3).toLowerCase()]; year = Number(named[3])
    if (year < 100) year += 2000
  } else {
    return null
  }

  const value = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return isValidIsoDate(value) ? value : null
}

const parseMerchant = (text: string) => {
  const ignored = /^(tax\s*)?(invoice|receipt)|^(date|time|gst|gstin|tin|phone|tel|bill|order)\b|total|amount|thank\s*you/i
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find((line) => line.length >= 2 && line.length <= 120 && /[a-z]/i.test(line) && !ignored.test(line)) ?? ''
}

const hasValidImageSignature = (buffer: Buffer, extension: string) => {
  if (extension === '.png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
}

router.post(
  '/preview',
  raw({ type: ['image/jpeg', 'image/png', 'application/octet-stream'], limit: '10mb' }),
  async (request, response) => {
    const fileName = request.header('x-file-name') ?? ''
    const extension = extname(fileName).toLowerCase()

    if (!['.jpg', '.jpeg', '.png'].includes(extension)) {
      response.status(400).json({ error: 'Please upload a .jpg, .jpeg, or .png receipt image.' })
      return
    }

    if (!Buffer.isBuffer(request.body) || request.body.length === 0 || !hasValidImageSignature(request.body, extension)) {
      response.status(400).json({ error: 'The uploaded file is empty or is not a valid supported image.' })
      return
    }

    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'artha-receipt-'))
    const temporaryFile = join(temporaryDirectory, `receipt${extension === '.jpeg' ? '.jpg' : extension}`)
    let worker: Awaited<ReturnType<typeof createWorker>> | undefined

    try {
      await writeFile(temporaryFile, request.body)
      worker = await createWorker('eng')
      const { data } = await worker.recognize(temporaryFile)
      const rawText = data.text.trim()

      if (!rawText) {
        response.status(422).json({ error: 'No readable text was found in the receipt image.' })
        return
      }

      const merchant = parseMerchant(rawText)
      const amount = parseAmount(rawText)
      const extractedDate = parseDate(rawText)
      const date = extractedDate ?? new Date().toISOString().slice(0, 10)
      const category = suggestCategory(merchant, 'expense')
      const category2 = suggestCategory2(category)
      const paymentMethod = suggestPaymentMethod(merchant)
      const matchedTransaction = merchant && amount > 0 ? findDuplicate(date, amount, merchant, 'expense', 'Unassigned') : null
      const warnings = [
        ...(!merchant ? ['Merchant could not be identified.'] : []),
        ...(amount <= 0 ? ['Amount could not be identified.'] : []),
        ...(!extractedDate ? ['Date could not be identified; today was used.'] : []),
      ]

      response.json({
        merchant,
        amount,
        date,
        category,
        category2,
        payment_method: paymentMethod,
        comments: '',
        type: 'expense',
        confidence: Math.round(data.confidence),
        rawText,
        warnings,
        matchedTransaction,
      })
    } catch (error) {
      console.error('[receipt] OCR failed', error)
      response.status(500).json({ error: 'Receipt OCR failed. Try a clearer, higher-resolution image.' })
    } finally {
      if (worker) await worker.terminate().catch(() => undefined)
      await rm(temporaryDirectory, { recursive: true, force: true })
    }
  },
)

router.post('/duplicate', (request, response) => {
  const body = (request.body ?? {}) as Record<string, unknown>
  const merchant = typeof body.merchant === 'string' ? body.merchant.trim() : ''
  const date = typeof body.date === 'string' ? body.date : ''
  const amount = typeof body.amount === 'number' ? body.amount : Number.NaN
  const type = body.type === 'income' || body.type === 'expense' ? body.type : null
  const account = typeof body.account === 'string' && body.account.trim() ? body.account.trim() : 'Unassigned'

  if (!merchant || !isValidIsoDate(date) || !Number.isFinite(amount) || amount <= 0 || !type) {
    response.status(400).json({ error: 'Valid merchant, amount, date, and type are required.' })
    return
  }

  response.json({ matchedTransaction: findDuplicate(date, amount, merchant, type, account) })
})

export default router
