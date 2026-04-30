const {
  addMessage,
  claimNextQueuedRun,
  completeAgentRun,
  completeRun,
  completeStep,
  createAgentRun,
  createStep,
  failAgentRun,
  failStep,
  getTaskById,
  saveReport,
  updateRunPlan
} = require('./repository')
const { executeAgent } = require('./agents')

let workerHandle = null
let isProcessing = false

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runStep(runId, orderIndex, step, task, outputs, extraInput) {
  const stepInput = {
    ...(step.input || {}),
    ...(extraInput || {})
  }

  const stepId = createStep(runId, orderIndex, step.agentKey, step.title, stepInput)
  const agentRunId = createAgentRun(runId, stepId, step.agentKey, stepInput)
  addMessage(runId, step.agentKey, 'agent', `${step.title} started.`)

  try {
    await sleep(250)
    const output = executeAgent(step.agentKey, {
      task,
      step: { ...step, input: stepInput },
      outputs,
      review: extraInput && extraInput.review ? extraInput.review : null
    })

    completeAgentRun(agentRunId, output.summary || `${step.agentKey} completed.`, output)
    completeStep(stepId, 'completed', output)
    addMessage(runId, step.agentKey, 'agent', output.summary || `${step.title} completed.`)

    return output
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failAgentRun(agentRunId, message)
    failStep(stepId, message)
    addMessage(runId, step.agentKey, 'agent', `${step.title} failed: ${message}`)
    throw error
  }
}

async function processRun(runRef) {
  const taskBundle = getTaskById(runRef.taskId)
  if (!taskBundle || !taskBundle.run) {
    return
  }

  const { run, ...task } = taskBundle
  addMessage(run.id, 'coordinator', 'system', `Task accepted: ${task.title}`)

  const planOutput = await runStep(
    run.id,
    0,
    {
      agentKey: 'planner',
      title: '任务拆解与执行计划',
      input: {
        objective: task.objective,
        context: task.context
      }
    },
    task,
    []
  )

  const plan = planOutput.plan || []
  updateRunPlan(run.id, plan)
  addMessage(run.id, 'coordinator', 'system', `Planner created ${plan.length} executable steps.`)

  const outputs = []
  let review = null

  for (let index = 0; index < plan.length; index += 1) {
    const step = plan[index]
    const result = await runStep(run.id, index + 1, step, task, outputs, review ? { review } : null)

    if (step.agentKey === 'reviewer') {
      review = result
    } else if (step.agentKey === 'reporter') {
      saveReport(task.id, run.id, result.markdown, result.html)
      outputs.push({
        agentKey: step.agentKey,
        title: step.title,
        ...result
      })
      continue
    }

    outputs.push({
      agentKey: step.agentKey,
      title: step.title,
      ...result
    })
  }

  addMessage(run.id, 'coordinator', 'system', 'Run completed and final report stored.')
  completeRun(run.id, task.id, 'completed')
}

async function workLoop() {
  if (isProcessing) {
    return
  }

  const nextRun = claimNextQueuedRun()
  if (!nextRun) {
    return
  }

  isProcessing = true

  try {
    await processRun(nextRun)
  } catch (error) {
    const taskBundle = getTaskById(nextRun.taskId)
    if (taskBundle && taskBundle.run) {
      addMessage(taskBundle.run.id, 'coordinator', 'system', `Run failed: ${error.message}`)
      completeRun(taskBundle.run.id, taskBundle.id, 'failed')
    }
  } finally {
    isProcessing = false
  }
}

function startWorker() {
  if (workerHandle) {
    return
  }

  workerHandle = setInterval(() => {
    workLoop().catch((error) => {
      console.error('Worker loop failed:', error)
    })
  }, 1000)

  workLoop().catch((error) => {
    console.error('Initial worker loop failed:', error)
  })
}

module.exports = {
  startWorker
}
