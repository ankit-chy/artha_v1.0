import cors from 'cors'
import express, { type ErrorRequestHandler } from 'express'
import analyticsRouter from './routes/analytics.js'
import backupRouter from './routes/backup.js'
import exportRouter from './routes/export.js'
import budgetsRouter from './routes/budgets.js'
import goalsRouter from './routes/goals.js'
import recurringRouter from './routes/recurring.js'
import receiptsRouter from './routes/receipts.js'
import importRouter from './routes/import.js'
import transactionsRouter from './routes/transactions.js'

const app = express()
const port = Number(process.env.PORT) || 3001
const host = '0.0.0.0'

console.log('[server] Starting Artha API')

app.disable('x-powered-by')
app.use(cors())
app.use(express.json({ limit: '10mb' }))

app.get('/api/health', (_request, response) => {
  console.log('[request] GET /api/health')
  response.json({ status: 'ok' })
})

app.use('/api/transactions', transactionsRouter)
app.use('/api/import', importRouter)
app.use('/api/analytics', analyticsRouter)
app.use('/api/budgets', budgetsRouter)
app.use('/api/goals', goalsRouter)
app.use('/api/recurring', recurringRouter)
app.use('/api/receipts', receiptsRouter)
app.use('/api/backup', backupRouter)
app.use('/api/export', exportRouter)

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (response.headersSent) {
    _next(error)
    return
  }

  if (error instanceof SyntaxError && 'body' in error) {
    response.status(400).json({ error: 'Request body contains invalid JSON.' })
    return
  }

  console.error('[server] Request failed', error)
  response.status(500).json({ error: 'internal server error' })
}

app.use(errorHandler)

app.listen(port, host, () => {
  console.log(`[server] Artha API listening on http://${host}:${port}`)
})
