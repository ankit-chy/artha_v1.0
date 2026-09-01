import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import express from 'express'
import * as XLSX from 'xlsx'
import { bulkDeleteTransactions } from './bulkDelete.js'
import { duplicateKey, parseWorkbook, suggestCategory2, suggestPaymentMethod } from './importParser.js'
import { ACCOUNT_OPTIONS } from '../src/types.js'

const workbookBuffer = (rows: unknown[][], sheetName = 'Statement') => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName)
  return Buffer.from(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }))
}

test('parses a simple debit and credit statement', () => {
  const result = parseWorkbook(workbookBuffer([
    ['Transaction Date', 'Narration', 'Debit', 'Credit'],
    ['13/07/2026', 'Grocery Store', 1250, null],
    ['14/07/2026', 'Salary', null, 50000],
  ]), 'HDFC Savings')
  assert.deepEqual(result.rows.map(({ date, type, amount, account }) => ({ date, type, amount, account })), [
    { date: '2026-07-13', type: 'expense', amount: 1250, account: 'HDFC Savings' },
    { date: '2026-07-14', type: 'income', amount: 50000, account: 'HDFC Savings' },
  ])
})

test('detects a savings transaction table after metadata', () => {
  const result = parseWorkbook(workbookBuffer([
    ['Account Summary'], ['Account holder', 'Example'], ['Statement Date', '31/07/2026'],
    [], ['Value Date', 'Particulars', 'Withdrawal Amount', 'Deposit Amount', 'Balance'],
    ['15-07-2026', 'UPI PAYMENT', '2,500.00', null, 10000],
  ]), 'PNB Savings')
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0].description, 'UPI PAYMENT')
  assert.equal(result.rows[0].type, 'expense')
})

test('uses conservative payment method and Category 2 suggestions', () => {
  assert.equal(suggestPaymentMethod('UPI/12345/example@bank'), 'UPI')
  assert.equal(suggestPaymentMethod('POS DEBIT PURCHASE'), 'Debit Card')
  assert.equal(suggestPaymentMethod('GENERAL PURCHASE'), 'Unassigned')
  assert.equal(suggestCategory2('Groceries'), 'Need')
  assert.equal(suggestCategory2('Entertainment'), 'Want')
  assert.equal(suggestCategory2('Investment'), 'Investment')
  assert.equal(suggestCategory2('Loan/EMI'), 'Loan Repayment')
  assert.equal(suggestCategory2('Transfer'), 'Transfer')
})

test('standard account options contain only the three savings banks', () => {
  assert.deepEqual([...ACCOUNT_OPTIONS], ['HDFC', 'KOTAK', 'PNB'])
})

test('normalizes HDFC-card blank debits and Cr credits with date and time', () => {
  const preamble = Array.from({ length: 18 }, (_, index) => [`Statement metadata ${index + 1}`])
  const result = parseWorkbook(workbookBuffer([
    ...preamble,
    ['Transaction type', 'Primary / Addon Customer Name', 'Date & Time', 'Description', 'REWARDS', 'AMT', 'Debit / Credit'],
    ['Domestic', 'Example', '18/07/2026 / 13:20', 'WWW AMAZON IN GURGAON', 0, '46,124.00', null],
    ['Domestic', 'Example', '19/07/2026 / 00:00', 'AGGREGATOR EMI - OFFUS CREDIT', 0, '46,124.00', 'Cr'],
  ]), 'HDFC Credit Card 2355')
  assert.deepEqual(result.rows.map(({ type, amount, date }) => ({ type, amount, date })), [
    { type: 'expense', amount: 46124, date: '2026-07-18' },
    { type: 'income', amount: 46124, date: '2026-07-19' },
  ])
  assert.ok(result.rows.every((row) => row.payment_method === 'Credit Card'))
})

test('stops before reward, GST, and loan footer sections', () => {
  const result = parseWorkbook(workbookBuffer([
    ['Date & Time', 'Description', 'AMT', 'Debit / Credit'],
    ['18/07/2026 / 13:20', 'VALID PURCHASE', 1000, null],
    ['Reward Points Summary'],
    ['19/07/2026', 'FAKE REWARD ROW', 999, null],
    ['GST Summary'], ['Loan Summary'],
  ]), 'Card')
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0].description, 'VALID PURCHASE')
})

test('supports amount with DR/CR and signed amount layouts', () => {
  const indicated = parseWorkbook(workbookBuffer([
    ['Txn Date', 'Remarks', 'Amount', 'DR/CR'],
    ['20/07/2026', 'UTILITY BILL', 900, 'DR'],
    ['21/07/2026', 'REFUND', 250, 'CR'],
  ]))
  assert.deepEqual(indicated.rows.map((row) => row.type), ['expense', 'income'])

  const signed = parseWorkbook(workbookBuffer([
    ['Posting Date', 'Merchant', 'Transaction Amount'],
    ['2026-07-22', 'PURCHASE', -300],
    ['2026-07-23', 'CREDIT', 400],
  ]))
  assert.deepEqual(signed.rows.map(({ type, amount }) => ({ type, amount })), [
    { type: 'expense', amount: 300 }, { type: 'income', amount: 400 },
  ])
})

test('duplicate keys include normalized account', () => {
  const transaction = { date: '2026-07-18', amount: 100, description: 'Example Store', type: 'expense' as const }
  assert.equal(duplicateKey({ ...transaction, account: 'HDFC Savings' }), duplicateKey({ ...transaction, account: ' hdfc  savings ' }))
  assert.notEqual(duplicateKey({ ...transaction, account: 'HDFC Savings' }), duplicateKey({ ...transaction, account: 'PNB Savings' }))
  const original = duplicateKey({ ...transaction, account: 'HDFC Savings' })
  const reclassified = {
    ...transaction, account: 'HDFC Savings', payment_method: 'Cash', category: 'Food', category2: 'Want',
    comments: 'A changed note must not affect duplicate matching',
  }
  assert.equal(original, duplicateKey(reclassified))
})

test('bulk delete removes multiple IDs in one operation', () => {
  const database = new Database(':memory:')
  database.exec('CREATE TABLE transactions (id INTEGER PRIMARY KEY, merchant TEXT); INSERT INTO transactions VALUES (1, \'A\'), (2, \'B\'), (3, \'C\');')
  assert.equal(bulkDeleteTransactions(database, [1, 3]), 2)
  assert.deepEqual(database.prepare('SELECT id FROM transactions ORDER BY id').all(), [{ id: 2 }])
  database.close()
})

test('HTTP import duplicates are account-aware and bulk delete is atomic', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'artha-import-test-'))
  const databasePath = join(directory, 'test.db')
  process.env.ARTHA_DB_PATH = databasePath
  const legacyDatabase = new Database(databasePath)
  legacyDatabase.exec(`
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, merchant TEXT NOT NULL,
      amount REAL NOT NULL, category TEXT NOT NULL,
      account TEXT NOT NULL DEFAULT 'Unassigned', payment_method TEXT NOT NULL DEFAULT 'Unassigned',
      category2 TEXT NOT NULL DEFAULT 'Unassigned', date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO transactions (type, merchant, amount, category, account, date)
    VALUES ('expense', 'Legacy Purchase', 75, 'Food', 'HDFC Savings', '2026-07-17');
  `)
  legacyDatabase.close()
  const [
    { default: transactionsRouter }, { default: importRouter }, { default: backupRouter },
    { default: exportRouter }, { default: analyticsRouter }, { default: receiptsRouter },
    { default: budgetsRouter }, { default: db },
  ] = await Promise.all([
    import('./routes/transactions.js'), import('./routes/import.js'), import('./routes/backup.js'),
    import('./routes/export.js'), import('./routes/analytics.js'), import('./routes/receipts.js'),
    import('./routes/budgets.js'), import('./db.js'),
  ])
  const app = express()
  app.use(express.json())
  app.use('/api/transactions', transactionsRouter)
  app.use('/api/import', importRouter)
  app.use('/api/backup', backupRouter)
  app.use('/api/export', exportRouter)
  app.use('/api/analytics', analyticsRouter)
  app.use('/api/receipts', receiptsRouter)
  app.use('/api/budgets', budgetsRouter)
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const origin = `http://127.0.0.1:${address.port}`

  try {
    const initial = await (await fetch(`${origin}/api/transactions`)).json() as Array<Record<string, unknown>>
    assert.equal(initial[0].merchant, 'Legacy Purchase')
    assert.equal(initial[0].account, 'HDFC Savings')
    assert.equal(initial[0].payment_method, 'Unassigned')
    assert.equal(initial[0].category2, 'Unassigned')
    assert.equal(initial[0].comments, '')

    const create = (account: string, merchant = 'Example Store', comments = '') => fetch(`${origin}/api/transactions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense', merchant, amount: 100, category: 'Groceries', category2: 'Need',
        date: '2026-07-18', account, payment_method: 'UPI', comments,
      }),
    })
    const createdResponse = await create('HDFC', 'Example Store', 'Dinner, "office"\nteam')
    assert.equal(createdResponse.status, 201)
    const created = await createdResponse.json() as Record<string, unknown>
    assert.equal(created.account, 'HDFC')
    assert.equal(created.payment_method, 'UPI')
    assert.equal(created.category, 'Groceries')
    assert.equal(created.category2, 'Need')
    assert.equal(created.comments, 'Dinner, "office"\nteam')

    const createdId = Number(created.id)
    const blankClassificationUpdate = await fetch(`${origin}/api/transactions/${createdId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'income', merchant: 'Edited Store', amount: 125, category: '', category2: 'Saving',
        date: '2026-07-19', account: '', payment_method: 'Bank Transfer', comments: '',
      }),
    })
    assert.equal(blankClassificationUpdate.status, 200)
    const blankUpdated = await blankClassificationUpdate.json() as Record<string, unknown>
    assert.equal(blankUpdated.id, createdId)
    assert.equal(blankUpdated.account, 'Unassigned')
    assert.equal(blankUpdated.category, 'Unassigned')
    assert.equal(blankUpdated.comments, '')

    const legacyCategoryUpdate = await fetch(`${origin}/api/transactions/${createdId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense', merchant: 'Example Store', amount: 100, category: 'Food & Dining', category2: 'Need',
        date: '2026-07-18', account: 'HDFC', payment_method: 'UPI', comments: 'Edited note',
      }),
    })
    assert.equal(legacyCategoryUpdate.status, 200)
    const legacyUpdated = await legacyCategoryUpdate.json() as Record<string, unknown>
    assert.equal(legacyUpdated.id, createdId)
    assert.equal(legacyUpdated.category, 'Food & Dining')
    assert.equal(legacyUpdated.comments, 'Edited note')

    const accountlessManualResponse = await fetch(`${origin}/api/transactions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense', merchant: 'No Account Manual', amount: 25, category: 'Other',
        category2: 'Other', payment_method: 'Cash', comments: '', date: '2026-07-18',
      }),
    })
    assert.equal(accountlessManualResponse.status, 201)
    const accountlessManual = await accountlessManualResponse.json() as { id: number; account: string }
    assert.equal(accountlessManual.account, 'Unassigned')
    assert.equal((await fetch(`${origin}/api/transactions/${accountlessManual.id}`, { method: 'DELETE' })).status, 204)

    const statement = workbookBuffer([
      ['Transaction Date', 'Narration', 'Debit', 'Credit'],
      ['18/07/2026', 'Example Store', 100, null],
    ])
    const preview = async (account: string) => {
      const response = await fetch(`${origin}/api/import/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'statement.xlsx', 'X-Account': account },
        body: statement,
      })
      assert.equal(response.status, 200)
      return response.json() as Promise<{ rows: Array<{
        duplicate: boolean; matchedTransaction: { account: string } | null;
        payment_method: string; category: string; category2: string;
      }> }>
    }
    assert.equal((await preview('PNB')).rows[0].duplicate, false)
    const sameAccount = await preview('HDFC')
    assert.equal(sameAccount.rows[0].duplicate, true)
    assert.equal(sameAccount.rows[0].matchedTransaction?.account, 'HDFC')

    const accountlessPreview = await preview('')
    assert.equal((accountlessPreview.rows[0] as { account?: string }).account, '')
    const accountlessImportResponse = await fetch(`${origin}/api/import/confirm`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: [{ ...accountlessPreview.rows[0], action: 'import' }] }),
    })
    assert.equal(accountlessImportResponse.status, 201)
    const accountlessImport = (await accountlessImportResponse.json() as {
      transactions: Array<{ id: number; merchant: string; account: string }>;
    }).transactions.find((row) => row.merchant === 'Example Store' && row.account === 'Unassigned')
    assert.ok(accountlessImport)
    assert.equal((await fetch(`${origin}/api/transactions/${accountlessImport.id}`, { method: 'DELETE' })).status, 204)

    const differentAccount = await preview('PNB')
    const importedRow = {
      ...differentAccount.rows[0], payment_method: 'Cash', category: 'Entertainment', category2: 'Want',
      comments: 'Refund expected next month', action: 'import',
    }
    const confirmImport = await fetch(`${origin}/api/import/confirm`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: [importedRow] }),
    })
    assert.equal(confirmImport.status, 201)
    const importedTransactions = (await confirmImport.json() as { transactions: Array<Record<string, unknown>> }).transactions
    const imported = importedTransactions.find((row) => row.account === 'PNB' && row.merchant === 'Example Store')
    assert.equal(imported?.payment_method, 'Cash')
    assert.equal(imported?.category, 'Entertainment')
    assert.equal(imported?.category2, 'Want')
    assert.equal(imported?.comments, 'Refund expected next month')

    const receiptDuplicate = await fetch(`${origin}/api/receipts/duplicate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense', merchant: 'Example Store', amount: 100, date: '2026-07-18', account: 'HDFC',
        payment_method: 'Other', category: 'Medical', category2: 'Need', comments: 'Different note',
      }),
    })
    assert.equal(receiptDuplicate.status, 200)
    assert.ok((await receiptDuplicate.json() as { matchedTransaction: unknown }).matchedTransaction)

    const receiptCreatedResponse = await create('KOTAK', 'Receipt Merchant', 'Paid for parents')
    assert.equal(receiptCreatedResponse.status, 201)
    assert.equal((await receiptCreatedResponse.json() as { comments: string }).comments, 'Paid for parents')

    assert.equal((await create('PNB', 'Second')).status, 201)
    assert.equal((await create('KOTAK', 'Third')).status, 201)
    const listed = await (await fetch(`${origin}/api/transactions`)).json() as Array<{ id: number; merchant: string }>
    const idsToDelete = listed.filter((row) => row.merchant === 'Second' || row.merchant === 'Third').map((row) => row.id)
    const bulkResponse = await fetch(`${origin}/api/transactions/bulk`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: idsToDelete }),
    })
    assert.equal(bulkResponse.status, 200)
    assert.equal((await bulkResponse.json() as { deleted: number }).deleted, 2)
    const afterBulkDelete = await (await fetch(`${origin}/api/transactions`)).json() as Array<{ merchant: string; comments: string }>
    assert.equal(afterBulkDelete.length, 4)
    assert.equal(afterBulkDelete.find((row) => row.merchant === 'Receipt Merchant')?.comments, 'Paid for parents')

    const legacyBudgetResponse = await fetch(`${origin}/api/budgets`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Food and Dine', monthly_limit: 2000, month: '2026-07' }),
    })
    assert.equal(legacyBudgetResponse.status, 200)
    const legacyBudget = await legacyBudgetResponse.json() as { id: number; category: string }
    assert.equal(legacyBudget.category, 'Food and Dine')
    const updatedBudgetResponse = await fetch(`${origin}/api/budgets/${legacyBudget.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'Food & Eating Out', monthly_limit: 2500 }),
    })
    assert.equal(updatedBudgetResponse.status, 200)
    const updatedBudget = await updatedBudgetResponse.json() as { id: number; category: string; monthly_limit: number }
    assert.equal(updatedBudget.id, legacyBudget.id)
    assert.equal(updatedBudget.category, 'Food & Eating Out')
    assert.equal(updatedBudget.monthly_limit, 2500)

    const analyticsResponse = await fetch(`${origin}/api/analytics?month=2026-07`)
    assert.equal(analyticsResponse.status, 200)
    const analytics = await analyticsResponse.json() as {
      transactionCount: number
      spendingByCategory: Array<{ category: string }>
      expensesByPaymentMethod: Array<{ paymentMethod: string; amount: number }>
      expensesByCategory2: Array<{ category2: string; amount: number }>
    }
    assert.equal(analytics.transactionCount, 4)
    assert.ok(analytics.spendingByCategory.some((row) => row.category === 'Groceries'))
    assert.ok(analytics.expensesByPaymentMethod.some((row) => row.paymentMethod === 'UPI' && row.amount > 0))
    assert.ok(analytics.expensesByCategory2.some((row) => row.category2 === 'Need' && row.amount > 0))

    const csvResponse = await fetch(`${origin}/api/export/transactions.csv?payment_method=UPI&category2=Need`)
    assert.equal(csvResponse.status, 200)
    const csv = await csvResponse.text()
    assert.match(csv, /Payment Method,Category 1,Category 2/)
    assert.match(csv, /HDFC,UPI,Food & Dining,Need,Edited note/)
    const commentSearchCsv = await (await fetch(`${origin}/api/export/transactions.csv?search=Edited`)).text()
    assert.match(commentSearchCsv, /Example Store/)

    const versionOneBackup = {
      version: 1,
      createdAt: '2026-07-31T00:00:00.000Z',
      data: {
        transactions: [{
          id: 99, type: 'income', merchant: 'Legacy Salary', amount: 50000, category: 'Salary',
          date: '2026-07-31', created_at: '2026-07-31T00:00:00.000Z',
        }],
        budgets: [], goals: [],
      },
    }
    const previewBackup = await fetch(`${origin}/api/backup/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(versionOneBackup),
    })
    assert.equal(previewBackup.status, 200)
    const restoreBackup = await fetch(`${origin}/api/backup/restore`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup: versionOneBackup, mode: 'merge', confirmed: true }),
    })
    assert.equal(restoreBackup.status, 200)
    const restored = await (await fetch(`${origin}/api/transactions`)).json() as Array<{
      merchant: string; account: string; payment_method: string; category2: string; comments: string;
    }>
    const restoredLegacy = restored.find((row) => row.merchant === 'Legacy Salary')
    assert.equal(restoredLegacy?.account, 'Unassigned')
    assert.equal(restoredLegacy?.payment_method, 'Unassigned')
    assert.equal(restoredLegacy?.category2, 'Unassigned')
    assert.equal(restoredLegacy?.comments, '')

    const exportedBackup = await (await fetch(`${origin}/api/backup`)).json() as {
      version: number; data: { transactions: Array<Record<string, unknown>> };
    }
    assert.equal(exportedBackup.version, 1)
    assert.ok(exportedBackup.data.transactions.every((row) =>
      typeof row.payment_method === 'string' && typeof row.category2 === 'string' && typeof row.comments === 'string'))
    const newBackupPreview = await fetch(`${origin}/api/backup/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(exportedBackup),
    })
    assert.equal(newBackupPreview.status, 200)
    const newBackupRestore = await fetch(`${origin}/api/backup/restore`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup: exportedBackup, mode: 'merge', confirmed: true }),
    })
    assert.equal(newBackupRestore.status, 200)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    db.close()
    delete process.env.ARTHA_DB_PATH
    await rm(directory, { recursive: true, force: true })
  }
})
