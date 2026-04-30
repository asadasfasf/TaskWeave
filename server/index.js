const { createServer } = require('./src/server')
const { startWorker } = require('./src/orchestrator')
const { ensureDatabase } = require('./src/database')

const PORT = process.env.PORT || 3000

ensureDatabase()

const server = createServer()

server.listen(PORT, () => {
  console.log(`TaskWeave server listening on http://127.0.0.1:${PORT}`)
})

startWorker()
