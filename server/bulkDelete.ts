type BulkDeleteDatabase = {
  prepare: (sql: string) => { run: (id: number) => { changes: number } }
  transaction: <Result>(operation: () => Result) => () => Result
}

export const bulkDeleteTransactions = (database: BulkDeleteDatabase, ids: number[]) => {
  const statement = database.prepare('DELETE FROM transactions WHERE id = ?')
  return database.transaction(() => {
    let deleted = 0
    for (const id of [...new Set(ids)]) deleted += statement.run(id).changes
    return deleted
  })()
}
