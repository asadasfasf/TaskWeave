const state = {
  selectedTaskId: null
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json'
    },
    ...options
  })
  const payload = await response.json()

  if (!response.ok || !payload.ok) {
    throw new Error(payload.message || 'Request failed')
  }

  return payload.data
}

function statusLabel(status) {
  const labels = {
    queued: '排队中',
    running: '运行中',
    completed: '已完成',
    failed: '失败'
  }
  return labels[status] || status
}

function renderMetrics(metrics) {
  const cards = [
    ['任务总数', metrics.totalTasks],
    ['排队任务', metrics.queuedTasks],
    ['运行中任务', metrics.runningTasks],
    ['已完成任务', metrics.completedTasks],
    ['失败任务', metrics.failedTasks],
    ['报告数', metrics.totalReports]
  ]

  document.getElementById('metricsGrid').innerHTML = cards
    .map(
      ([label, value]) => `
        <article class="metric-card">
          <p>${label}</p>
          <strong>${value}</strong>
        </article>
      `
    )
    .join('')
}

function renderTasks(tasks) {
  const list = document.getElementById('taskList')

  if (!tasks.length) {
    list.innerHTML = '<div class="empty-state">还没有任务，先创建一条任务触发多 Agent 流程。</div>'
    return
  }

  list.innerHTML = tasks
    .map(
      (task) => `
        <button class="task-card ${state.selectedTaskId === task.id ? 'selected' : ''}" data-id="${task.id}">
          <div class="task-card-head">
            <strong>${task.title}</strong>
            <span class="status-pill status-${task.status}">${statusLabel(task.status)}</span>
          </div>
          <p>${task.objective}</p>
          <small>${new Date(task.createdAt).toLocaleString()}</small>
        </button>
      `
    )
    .join('')

  list.querySelectorAll('[data-id]').forEach((element) => {
    element.addEventListener('click', () => {
      state.selectedTaskId = element.dataset.id
      loadTaskDetail()
      loadTasks()
    })
  })
}

function renderTaskDetail(task) {
  const detailPane = document.getElementById('detailPane')
  const reportPane = document.getElementById('reportPane')

  detailPane.innerHTML = `
    <article class="detail-card">
      <div class="detail-head">
        <div>
          <p class="panel-kicker">Task</p>
          <h3>${task.title}</h3>
        </div>
        <button class="ghost-btn" id="rerunTask">重新运行</button>
      </div>
      <p class="detail-copy">${task.objective}</p>
      <p class="detail-subcopy">${task.context || '无额外上下文'}</p>
      <div class="timeline">
        ${task.steps
          .map(
            (step) => `
              <div class="timeline-item">
                <div>
                  <strong>${step.title}</strong>
                  <span>${step.agentKey}</span>
                </div>
                <p>${step.output && step.output.summary ? step.output.summary : '等待输出'}</p>
              </div>
            `
          )
          .join('')}
      </div>
      <div class="log-stream">
        ${(task.messages || [])
          .map(
            (message) => `
              <div class="log-row">
                <span>${message.agentKey}</span>
                <p>${message.content}</p>
              </div>
            `
          )
          .join('')}
      </div>
    </article>
  `

  if (task.report && task.report.html) {
    reportPane.className = 'report-pane'
    reportPane.innerHTML = task.report.html
  } else {
    reportPane.className = 'report-pane empty-state'
    reportPane.textContent = '当前任务还没有报告，运行完成后自动生成。'
  }

  const rerunButton = document.getElementById('rerunTask')
  if (rerunButton) {
    rerunButton.addEventListener('click', async () => {
      await api(`/api/tasks/${task.id}/run`, { method: 'POST' })
      await Promise.all([loadTasks(), loadTaskDetail()])
    })
  }
}

async function loadMetrics() {
  const metrics = await api('/api/metrics')
  renderMetrics(metrics)
}

async function loadTasks() {
  const tasks = await api('/api/tasks')
  renderTasks(tasks)

  if (!state.selectedTaskId && tasks.length) {
    state.selectedTaskId = tasks[0].id
    loadTaskDetail()
  }
}

async function loadTaskDetail() {
  if (!state.selectedTaskId) {
    return
  }

  const task = await api(`/api/tasks/${state.selectedTaskId}`)
  renderTaskDetail(task)
}

function bindForm() {
  const form = document.getElementById('taskForm')
  const status = document.getElementById('formStatus')

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    status.textContent = '正在创建任务...'

    const formData = new FormData(form)
    const payload = {
      title: formData.get('title'),
      objective: formData.get('objective'),
      context: formData.get('context')
    }

    try {
      const task = await api('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      state.selectedTaskId = task.id
      form.reset()
      status.textContent = '任务已创建并进入排队。'
      await Promise.all([loadMetrics(), loadTasks(), loadTaskDetail()])
    } catch (error) {
      status.textContent = error.message
    }
  })

  document.getElementById('refreshTasks').addEventListener('click', async () => {
    await Promise.all([loadMetrics(), loadTasks(), loadTaskDetail()])
  })
}

async function boot() {
  bindForm()
  await Promise.all([loadMetrics(), loadTasks()])
  setInterval(() => {
    Promise.all([loadMetrics(), loadTasks(), loadTaskDetail()]).catch((error) => {
      console.error(error)
    })
  }, 4000)
}

boot().catch((error) => {
  console.error(error)
})
