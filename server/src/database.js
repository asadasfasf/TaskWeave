const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const crypto = require('node:crypto')

const dataDir = path.join(__dirname, '..', 'data')
const databasePath = path.join(dataDir, 'ops.db')

let db

function now() {
  return new Date().toISOString()
}

function containsCjk(text) {
  return /[\u3400-\u9fff]/.test(String(text || ''))
}

function looksCorruptedValue(text) {
  const value = String(text || '')
  const questionMarks = (value.match(/\?/g) || []).length
  const nonAsciiLetters = (value.match(/[^\x00-\x7F]/g) || []).length

  if (!value) {
    return false
  }

  return !containsCjk(value) && questionMarks >= 4 && nonAsciiLetters === 0
}

function purgeCorruptedTasks(database) {
  const tasks = database.prepare(`
    SELECT id, title, objective, context
    FROM tasks
  `).all()

  const corruptedTaskIds = tasks
    .filter((task) => {
      const fields = [task.title, task.objective, task.context]
      const corruptedFields = fields.filter(looksCorruptedValue).length
      return corruptedFields >= 2
    })
    .map((task) => task.id)

  if (!corruptedTaskIds.length) {
    return
  }

  const deleteTaskRuns = database.prepare(`
    SELECT id
    FROM task_runs
    WHERE task_id = ?
  `)
  const deleteReports = database.prepare(`DELETE FROM reports WHERE task_id = ?`)
  const deleteMessages = database.prepare(`DELETE FROM messages WHERE run_id = ?`)
  const deleteAgentRuns = database.prepare(`DELETE FROM agent_runs WHERE run_id = ?`)
  const deleteTaskSteps = database.prepare(`DELETE FROM task_steps WHERE run_id = ?`)
  const deleteRuns = database.prepare(`DELETE FROM task_runs WHERE task_id = ?`)
  const deleteTask = database.prepare(`DELETE FROM tasks WHERE id = ?`)

  database.exec('BEGIN')

  try {
    for (const taskId of corruptedTaskIds) {
      const runs = deleteTaskRuns.all(taskId)
      deleteReports.run(taskId)

      for (const run of runs) {
        deleteMessages.run(run.id)
        deleteAgentRuns.run(run.id)
        deleteTaskSteps.run(run.id)
      }

      deleteRuns.run(taskId)
      deleteTask.run(taskId)
    }

    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

function ensureDir() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }
}

function seedAgents(database) {
  const agents = [
    ['coordinator', 'Coordinator Agent', 'Owns task intake, orchestration and state transitions.'],
    ['planner', 'Planner Agent', 'Breaks a goal into ordered execution steps.'],
    ['content', 'Content Agent', 'Drafts campaign messaging, content angles and deliverables.'],
    ['operations', 'Operations Agent', 'Builds launch checklist, workflow and channel actions.'],
    ['analyst', 'Analyst Agent', 'Defines metrics, experiments and forecast assumptions.'],
    ['reviewer', 'Reviewer Agent', 'Checks completeness, risks and internal consistency.'],
    ['reporter', 'Reporter Agent', 'Produces the final execution report.']
  ]

  const stmt = database.prepare(`
    INSERT OR IGNORE INTO agents (id, agent_key, name, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  const createdAt = now()

  for (const [agentKey, name, description] of agents) {
    stmt.run(crypto.randomUUID(), agentKey, name, description, createdAt)
  }
}

function ensureDatabase() {
  if (db) {
    return db
  }

  ensureDir()
  db = new DatabaseSync(databasePath)
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      agent_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      context TEXT NOT NULL,
      status TEXT NOT NULL,
      latest_run_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_runs (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      status TEXT NOT NULL,
      plan_json TEXT NOT NULL DEFAULT '[]',
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_steps (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      parent_step_id TEXT,
      agent_key TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      input_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      agent_key TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      input_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      agent_key TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      markdown TEXT NOT NULL,
      html TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `)

  db.prepare(`UPDATE task_runs SET status = 'queued', updated_at = ? WHERE status = 'running'`).run(now())
  db.prepare(`UPDATE tasks SET status = 'queued', updated_at = ? WHERE status = 'running'`).run(now())
  seedAgents(db)
  purgeCorruptedTasks(db)

  return db
}

function getDb() {
  return ensureDatabase()
}

module.exports = {
  getDb,
  ensureDatabase,
  now
}
