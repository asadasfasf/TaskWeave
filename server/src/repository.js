const crypto = require('node:crypto')
const { getDb, now } = require('./database')

function stringify(value, fallback) {
  return JSON.stringify(value ?? fallback)
}

function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback
  } catch (error) {
    return fallback
  }
}

function createTask(payload) {
  const db = getDb()
  const id = crypto.randomUUID()
  const createdAt = now()

  db.prepare(`
    INSERT INTO tasks (id, title, objective, context, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'queued', ?, ?)
  `).run(id, payload.title, payload.objective, payload.context, createdAt, createdAt)

  const runId = queueRun(id)

  return getTaskById(id) || { id, latestRunId: runId }
}

function queueRun(taskId) {
  const db = getDb()
  const runId = crypto.randomUUID()
  const timestamp = now()

  db.prepare(`
    INSERT INTO task_runs (id, task_id, status, plan_json, created_at, updated_at)
    VALUES (?, ?, 'queued', '[]', ?, ?)
  `).run(runId, taskId, timestamp, timestamp)

  db.prepare(`
    UPDATE tasks
    SET status = 'queued', latest_run_id = ?, updated_at = ?
    WHERE id = ?
  `).run(runId, timestamp, taskId)

  return runId
}

function listTasks() {
  const db = getDb()
  const rows = db.prepare(`
    SELECT
      t.id,
      t.title,
      t.objective,
      t.context,
      t.status,
      t.latest_run_id AS latestRunId,
      t.created_at AS createdAt,
      t.updated_at AS updatedAt,
      tr.started_at AS runStartedAt,
      tr.ended_at AS runEndedAt,
      r.created_at AS reportCreatedAt,
      r.markdown AS reportMarkdown
    FROM tasks t
    LEFT JOIN task_runs tr ON tr.id = t.latest_run_id
    LEFT JOIN reports r ON r.run_id = tr.id
    ORDER BY t.created_at DESC
  `).all()

  return rows.map((row) => ({
    ...row,
    reportExcerpt: row.reportMarkdown ? row.reportMarkdown.split('\n').slice(0, 4).join(' ') : '',
    reportMarkdown: undefined
  }))
}

function getTaskById(taskId) {
  const db = getDb()
  const task = db.prepare(`
    SELECT
      id,
      title,
      objective,
      context,
      status,
      latest_run_id AS latestRunId,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM tasks
    WHERE id = ?
  `).get(taskId)

  if (!task) {
    return null
  }

  let run = null
  if (task.latestRunId) {
    run = db.prepare(`
      SELECT
        id,
        task_id AS taskId,
        status,
        plan_json AS planJson,
        started_at AS startedAt,
        ended_at AS endedAt,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM task_runs
      WHERE id = ?
    `).get(task.latestRunId)
  }

  const steps = run
    ? db.prepare(`
        SELECT
          id,
          run_id AS runId,
          agent_key AS agentKey,
          title,
          status,
          order_index AS orderIndex,
          input_json AS inputJson,
          output_json AS outputJson,
          started_at AS startedAt,
          ended_at AS endedAt,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM task_steps
        WHERE run_id = ?
        ORDER BY order_index ASC, created_at ASC
      `).all(run.id).map((step) => ({
        ...step,
        input: parseJson(step.inputJson, {}),
        output: parseJson(step.outputJson, {})
      }))
    : []

  const messages = run
    ? db.prepare(`
        SELECT
          id,
          run_id AS runId,
          agent_key AS agentKey,
          role,
          content,
          created_at AS createdAt
        FROM messages
        WHERE run_id = ?
        ORDER BY created_at ASC
      `).all(run.id)
    : []

  const report = run
    ? db.prepare(`
        SELECT
          id,
          task_id AS taskId,
          run_id AS runId,
          markdown,
          html,
          created_at AS createdAt
        FROM reports
        WHERE run_id = ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(run.id)
    : null

  return {
    ...task,
    run: run
      ? {
          ...run,
          plan: parseJson(run.planJson, [])
        }
      : null,
    steps,
    messages,
    report
  }
}

function getReportByTaskId(taskId) {
  const task = getTaskById(taskId)
  return task ? task.report : null
}

function listAgents() {
  const db = getDb()
  return db.prepare(`
    SELECT agent_key AS agentKey, name, description
    FROM agents
    ORDER BY name ASC
  `).all()
}

function getMetrics() {
  const db = getDb()
  const counts = db.prepare(`
    SELECT
      COUNT(*) AS totalTasks,
      SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queuedTasks,
      SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS runningTasks,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedTasks,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failedTasks
    FROM tasks
  `).get()

  const reports = db.prepare(`SELECT COUNT(*) AS totalReports FROM reports`).get()
  const runs = db.prepare(`SELECT COUNT(*) AS totalRuns FROM task_runs`).get()

  return {
    totalTasks: counts.totalTasks || 0,
    queuedTasks: counts.queuedTasks || 0,
    runningTasks: counts.runningTasks || 0,
    completedTasks: counts.completedTasks || 0,
    failedTasks: counts.failedTasks || 0,
    totalReports: reports.totalReports || 0,
    totalRuns: runs.totalRuns || 0
  }
}

function claimNextQueuedRun() {
  const db = getDb()
  const queuedRun = db.prepare(`
    SELECT id, task_id AS taskId
    FROM task_runs
    WHERE status = 'queued'
    ORDER BY created_at ASC
    LIMIT 1
  `).get()

  if (!queuedRun) {
    return null
  }

  const timestamp = now()
  db.exec('BEGIN')

  try {
    const updated = db.prepare(`
      UPDATE task_runs
      SET status = 'running', started_at = COALESCE(started_at, ?), updated_at = ?
      WHERE id = ? AND status = 'queued'
    `).run(timestamp, timestamp, queuedRun.id)

    if (!updated.changes) {
      db.exec('ROLLBACK')
      return null
    }

    db.prepare(`
      UPDATE tasks
      SET status = 'running', updated_at = ?
      WHERE id = ?
    `).run(timestamp, queuedRun.taskId)

    db.exec('COMMIT')
    return queuedRun
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function updateRunPlan(runId, plan) {
  const db = getDb()
  db.prepare(`
    UPDATE task_runs
    SET plan_json = ?, updated_at = ?
    WHERE id = ?
  `).run(stringify(plan, []), now(), runId)
}

function addMessage(runId, agentKey, role, content) {
  const db = getDb()
  db.prepare(`
    INSERT INTO messages (id, run_id, agent_key, role, content, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), runId, agentKey, role, content, now())
}

function createStep(runId, orderIndex, agentKey, title, input) {
  const db = getDb()
  const id = crypto.randomUUID()
  const timestamp = now()
  db.prepare(`
    INSERT INTO task_steps (
      id, run_id, agent_key, title, status, order_index,
      input_json, output_json, started_at, ended_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, 'running', ?, ?, '{}', ?, NULL, ?, ?)
  `).run(id, runId, agentKey, title, orderIndex, stringify(input, {}), timestamp, timestamp, timestamp)
  return id
}

function completeStep(stepId, status, output) {
  const db = getDb()
  const timestamp = now()
  db.prepare(`
    UPDATE task_steps
    SET status = ?, output_json = ?, ended_at = ?, updated_at = ?
    WHERE id = ?
  `).run(status, stringify(output, {}), timestamp, timestamp, stepId)
}

function failStep(stepId, errorMessage) {
  completeStep(stepId, 'failed', { summary: errorMessage, error: errorMessage })
}

function createAgentRun(runId, stepId, agentKey, input) {
  const db = getDb()
  const id = crypto.randomUUID()
  const timestamp = now()
  db.prepare(`
    INSERT INTO agent_runs (
      id, run_id, step_id, agent_key, status, summary, input_json, output_json,
      started_at, ended_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, 'running', '', ?, '{}', ?, NULL, ?, ?)
  `).run(id, runId, stepId, agentKey, stringify(input, {}), timestamp, timestamp, timestamp)
  return id
}

function completeAgentRun(agentRunId, summary, output) {
  const db = getDb()
  const timestamp = now()
  db.prepare(`
    UPDATE agent_runs
    SET status = 'completed', summary = ?, output_json = ?, ended_at = ?, updated_at = ?
    WHERE id = ?
  `).run(summary, stringify(output, {}), timestamp, timestamp, agentRunId)
}

function failAgentRun(agentRunId, errorMessage) {
  const db = getDb()
  const timestamp = now()
  db.prepare(`
    UPDATE agent_runs
    SET status = 'failed', summary = ?, output_json = ?, ended_at = ?, updated_at = ?
    WHERE id = ?
  `).run(errorMessage, stringify({ error: errorMessage }, {}), timestamp, timestamp, agentRunId)
}

function completeRun(runId, taskId, status) {
  const db = getDb()
  const timestamp = now()
  db.prepare(`
    UPDATE task_runs
    SET status = ?, ended_at = ?, updated_at = ?
    WHERE id = ?
  `).run(status, timestamp, timestamp, runId)

  db.prepare(`
    UPDATE tasks
    SET status = ?, updated_at = ?
    WHERE id = ?
  `).run(status, timestamp, taskId)
}

function saveReport(taskId, runId, markdown, html) {
  const db = getDb()
  db.prepare(`
    INSERT INTO reports (id, task_id, run_id, markdown, html, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), taskId, runId, markdown, html, now())
}

module.exports = {
  addMessage,
  claimNextQueuedRun,
  completeAgentRun,
  completeRun,
  completeStep,
  createAgentRun,
  createStep,
  createTask,
  failAgentRun,
  failStep,
  getMetrics,
  getReportByTaskId,
  getTaskById,
  listAgents,
  listTasks,
  queueRun,
  saveReport,
  updateRunPlan
}
