import * as XLSX from 'xlsx'

export type TransactionType = 'income' | 'expense'
export type ImportAction = 'import' | 'skip' | 'import_anyway' | 'replace'

export interface DuplicateMatch {
  id: number
  date: string
  merchant: string
  amount: number
  type: TransactionType
  category: string
  account: string
  payment_method: string
  category2: string
  comments: string
  created_at: string
}

export interface ImportPreviewRow {
  rowNumber: number
  date: string
  description: string
  debit: number | null
  credit: number | null
  type: TransactionType
  amount: number
  category: string
  account: string
  payment_method: string
  category2: string
  comments: string
  duplicate: boolean
  matchedTransaction: DuplicateMatch | null
  action: ImportAction
}

type Cell = string | number | boolean | Date | null
type ColumnKind = 'date' | 'description' | 'debit' | 'credit' | 'amount' | 'indicator'
type ParsedRow = Omit<ImportPreviewRow, 'duplicate' | 'matchedTransaction' | 'action'>

const headerAliases: Record<ColumnKind, string[]> = {
  date: ['transactiondatetime', 'datetime', 'transactiondate', 'txndate', 'valuedate', 'postingdate', 'bookdate', 'date'],
  description: [
    'transactiondetails', 'transactiondescription', 'description', 'narration', 'particulars',
    'remarks', 'merchant', 'payee', 'details',
  ],
  debit: ['debitamount', 'withdrawalamount', 'amountdebited', 'paidout', 'withdrawal', 'debit', 'dr'],
  credit: ['creditamount', 'depositamount', 'amountcredited', 'paidin', 'deposit', 'credit', 'cr'],
  amount: ['transactionamount', 'txnamount', 'amount', 'amt'],
  indicator: ['debitcredit', 'creditdebit', 'drcr', 'crdr', 'transactiontype', 'txntype', 'type'],
}

const metadataHeaders = new Set([
  'paymentduedate', 'statementdate', 'totalamountdue', 'minimumamountdue', 'accountsummary',
  'creditlimit', 'availablelimit',
])
const footerPattern = /reward(?:s| points?)?(?: program)? summary|cash ?back earned|gst summary|loan summary|registered office(?: address)?/i
const summaryPattern = /^(?:opening balance|closing balance|total(?: amount)? due|minimum amount due|credit limit|available limit|reward points|cash ?back|gst(?: summary)?|loan summary|grand total|total)$/i

const normalizeHeader = (value: Cell) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const findColumn = (row: Cell[], kind: ColumnKind) => {
  for (const alias of headerAliases[kind]) {
    const index = row.findIndex((cell) => normalizeHeader(cell) === alias)
    if (index >= 0) return index
  }
  return -1
}

const parseSignedAmount = (value: Cell): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) && value !== 0 ? value : null
  if (value === null || value === undefined || String(value).trim() === '') return null
  const text = String(value).trim()
  const negative = /^\s*-/.test(text) || /^\s*\(.*\)\s*$/.test(text) || /\bdr\b/i.test(text)
  const cleaned = text.replace(/[^0-9.]/g, '')
  const parsed = Number(cleaned)
  if (!Number.isFinite(parsed) || parsed === 0) return null
  return negative ? -parsed : parsed
}

const parseAmount = (value: Cell) => {
  const parsed = parseSignedAmount(value)
  return parsed === null ? null : Math.abs(parsed)
}

const toIsoDate = (value: Cell): string | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    return parsed
      ? `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
      : null
  }
  const text = String(value ?? '').trim()
  if (!text) return null
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/)
  const dayFirstMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s*\/\s*\d{1,2}:\d{2}|\D|$)/)
  let year: number
  let month: number
  let day: number
  if (isoMatch) {
    year = Number(isoMatch[1]); month = Number(isoMatch[2]); day = Number(isoMatch[3])
  } else if (dayFirstMatch) {
    day = Number(dayFirstMatch[1]); month = Number(dayFirstMatch[2]); year = Number(dayFirstMatch[3])
    if (year < 100) year += 2000
  } else return null
  const candidate = new Date(Date.UTC(year, month - 1, day))
  return candidate.getUTCFullYear() === year && candidate.getUTCMonth() === month - 1 && candidate.getUTCDate() === day
    ? candidate.toISOString().slice(0, 10)
    : null
}

export const suggestCategory = (description: string, type: TransactionType) => {
  const value = description.toLowerCase()
  if (type === 'income' && /salary|payroll|wages/.test(value)) return 'Salary'
  if (/grocery|groceries|supermarket/.test(value)) return 'Groceries'
  if (/restaurant|cafe|swiggy|zomato|dining/.test(value)) return 'Eating Out'
  if (/petrol|diesel|fuel station/.test(value)) return 'Fuel'
  if (/bike service|motorcycle|two wheeler/.test(value)) return 'Bike Care'
  if (/uber|ola|metro|rail|transport|taxi|bus/.test(value)) return 'Transport'
  if (/hospital|clinic|pharmacy|medical|doctor/.test(value)) return 'Medical'
  if (/electric|water|utility|broadband|internet|mobile|recharge|bill/.test(value)) return 'Bills & Utilities'
  if (/\brent\b|landlord/.test(value)) return 'Rent'
  if (/netflix|spotify|subscription/.test(value)) return 'Subscriptions'
  if (/movie|cinema|entertainment/.test(value)) return 'Entertainment'
  if (/flight|hotel|travel|airbnb/.test(value)) return 'Travel'
  if (/school|college|tuition|course|education/.test(value)) return 'Education'
  if (/insurance|premium/.test(value)) return 'Insurance'
  if (/mutual fund|investment|broker|sip\b/.test(value)) return 'Investment'
  if (/\bemi\b|loan repayment/.test(value)) return 'Loan/EMI'
  if (/atm|cash withdrawal/.test(value)) return 'Cash Withdrawal'
  if (/bank transfer|fund transfer|neft|rtgs|imps/.test(value)) return 'Transfer'
  if (/amazon|flipkart|shopping|store|mall/.test(value)) return 'Shopping'
  return 'Other'
}

export const suggestCategory2 = (category: string) => {
  if (['Groceries', 'Medical', 'Health', 'Fuel', 'Rent', 'Bills & Utilities', 'Bills'].includes(category)) return 'Need'
  if (['Entertainment', 'Eating Out', 'Shopping'].includes(category)) return 'Want'
  if (category === 'Investment') return 'Investment'
  if (category === 'Loan/EMI') return 'Loan Repayment'
  if (category === 'Transfer') return 'Transfer'
  return 'Other'
}

export const suggestPaymentMethod = (description: string, creditCardStatement = false) => {
  if (creditCardStatement) return 'Credit Card'
  if (/(?:^|[\s:/-])upi(?:[/@-]|$)|@upi\b/i.test(description)) return 'UPI'
  if (/\b(?:debit card|debitcard|dc purchase|pos debit)\b/i.test(description)) return 'Debit Card'
  return 'Unassigned'
}

const typeFromCell = (value: Cell): TransactionType | null => {
  const normalized = normalizeHeader(value)
  if (/^(cr|credit|income|deposit)$/.test(normalized)) return 'income'
  if (/^(dr|debit|expense|withdrawal)$/.test(normalized)) return 'expense'
  return null
}

export const normalizeMerchant = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const normalizeAccount = (value: string | undefined) => normalizeMerchant(value?.trim() || 'Unassigned')
export const duplicateKey = (row: Pick<ImportPreviewRow, 'date' | 'amount' | 'description' | 'type' | 'account'>) =>
  `${normalizeAccount(row.account)}|${row.date}|${row.amount.toFixed(2)}|${normalizeMerchant(row.description)}|${row.type}`

type TableCandidate = {
  sheetName: string
  rows: Cell[][]
  headerIndex: number
  score: number
  columns: Record<ColumnKind, number>
  cardStyle: boolean
}

const scoreHeader = (row: Cell[]) => {
  const columns = {
    date: findColumn(row, 'date'), description: findColumn(row, 'description'), debit: findColumn(row, 'debit'),
    credit: findColumn(row, 'credit'), amount: findColumn(row, 'amount'), indicator: findColumn(row, 'indicator'),
  }
  const normalized = row.map(normalizeHeader)
  if (normalized.some((cell) => metadataHeaders.has(cell))) return null
  if (columns.date < 0 || columns.description < 0) return null
  const hasSeparate = columns.debit >= 0 || columns.credit >= 0
  if (!hasSeparate && columns.amount < 0) return null
  let score = 6
  if (columns.debit >= 0) score += 2
  if (columns.credit >= 0) score += 2
  if (columns.amount >= 0) score += 2
  if (columns.indicator >= 0) score += 1
  if (columns.debit >= 0 && columns.credit >= 0) score += 2
  const amountHeader = columns.amount >= 0 ? normalized[columns.amount] : ''
  const indicatorHeader = columns.indicator >= 0 ? normalized[columns.indicator] : ''
  const cardStyle = !hasSeparate && ['amt', 'transactionamount'].includes(amountHeader) &&
    ['debitcredit', 'creditdebit', 'drcr', 'crdr'].includes(indicatorHeader)
  return { score, columns, cardStyle }
}

const findBestTable = (workbook: XLSX.WorkBook): TableCandidate | null => {
  let best: TableCandidate | null = null
  for (const sheetName of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Cell[]>(workbook.Sheets[sheetName], {
      header: 1, raw: true, defval: null, blankrows: true,
    })
    rows.forEach((row, headerIndex) => {
      const candidate = scoreHeader(row)
      if (!candidate) return
      const value = { sheetName, rows, headerIndex, ...candidate }
      if (!best || value.score > best.score) best = value
    })
  }
  return best
}

export const parseWorkbook = (buffer: Buffer, account = 'Unassigned') => {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const table = findBestTable(workbook)
  if (!table) throw new Error('Could not identify a transaction table with date, description, and amount columns.')
  const parsedRows: ParsedRow[] = []
  let skippedRows = 0
  let consecutiveInvalidRows = 0
  const { columns } = table

  for (let index = table.headerIndex + 1; index < table.rows.length; index += 1) {
    const row = table.rows[index]
    if (row.every((cell) => cell === null || String(cell).trim() === '')) continue
    const rowText = row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' ')
    if (footerPattern.test(rowText)) break
    const date = toIsoDate(row[columns.date])
    const description = String(row[columns.description] ?? '').trim()
    let debit = columns.debit >= 0 ? parseAmount(row[columns.debit]) : null
    let credit = columns.credit >= 0 ? parseAmount(row[columns.credit]) : null
    const signedAmount = columns.amount >= 0 ? parseSignedAmount(row[columns.amount]) : null
    const combinedAmount = signedAmount === null ? null : Math.abs(signedAmount)
    let type = columns.indicator >= 0 ? typeFromCell(row[columns.indicator]) : null
    if (!type && debit !== null) type = 'expense'
    if (!type && credit !== null) type = 'income'
    if (!type && signedAmount !== null && columns.debit < 0 && columns.credit < 0) {
      type = table.cardStyle ? 'expense' : signedAmount < 0 ? 'expense' : 'income'
    }
    const amount = type === 'expense' ? debit ?? combinedAmount : type === 'income' ? credit ?? combinedAmount : null
    if (!date || !description || summaryPattern.test(description) || !type || amount === null) {
      skippedRows += 1
      consecutiveInvalidRows += 1
      if (parsedRows.length > 0 && consecutiveInvalidRows >= 4) break
      continue
    }
    consecutiveInvalidRows = 0
    if (type === 'expense' && debit === null) debit = amount
    if (type === 'income' && credit === null) credit = amount
    parsedRows.push({
      rowNumber: index + 1, date, description, debit, credit, type, amount,
      category: suggestCategory(description, type), account: account.trim() || 'Unassigned',
      payment_method: suggestPaymentMethod(description, table.cardStyle || /credit\s*card/i.test(account)),
      category2: suggestCategory2(suggestCategory(description, type)),
      comments: '',
    })
  }
  if (parsedRows.length === 0) throw new Error('No valid transaction rows were found in the statement.')
  return { rows: parsedRows, skippedRows, sheetName: table.sheetName }
}
