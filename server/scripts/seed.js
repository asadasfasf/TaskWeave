const crypto = require('node:crypto')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

const db = new DatabaseSync(path.join(__dirname, '..', 'data', 'ops.db'))

function iso(offsetHours) {
  return new Date(Date.now() + offsetHours * 60 * 60 * 1000).toISOString()
}

function createId() {
  return crypto.randomUUID()
}

function markdownToHtml(markdown) {
  const escaped = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  return escaped
    .split('\n')
    .map((line) => {
      if (line.startsWith('## ')) {
        return `<h2>${line.slice(3)}</h2>`
      }
      if (line.startsWith('# ')) {
        return `<h1>${line.slice(2)}</h1>`
      }
      if (line.startsWith('- ')) {
        return `<li>${line.slice(2)}</li>`
      }
      if (!line.trim()) {
        return ''
      }
      return `<p>${line}</p>`
    })
    .join('\n')
    .replace(/(<li>.*<\/li>\n?)+/g, (block) => `<ul>${block}</ul>`)
}

function stringify(value) {
  return JSON.stringify(value || {})
}

function insertTask(task) {
  db.prepare(`
    INSERT INTO tasks (id, title, objective, context, status, latest_run_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    task.id,
    task.title,
    task.objective,
    task.context,
    task.status,
    task.latestRunId || null,
    task.createdAt,
    task.updatedAt
  )
}

function insertRun(run) {
  db.prepare(`
    INSERT INTO task_runs (id, task_id, status, plan_json, started_at, ended_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    run.id,
    run.taskId,
    run.status,
    stringify(run.plan || []),
    run.startedAt || null,
    run.endedAt || null,
    run.createdAt,
    run.updatedAt
  )
}

function insertStep(step) {
  db.prepare(`
    INSERT INTO task_steps (
      id, run_id, parent_step_id, agent_key, title, status, order_index,
      input_json, output_json, started_at, ended_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    step.id,
    step.runId,
    null,
    step.agentKey,
    step.title,
    step.status,
    step.orderIndex,
    stringify(step.input),
    stringify(step.output),
    step.startedAt || null,
    step.endedAt || null,
    step.createdAt,
    step.updatedAt
  )
}

function insertAgentRun(agentRun) {
  db.prepare(`
    INSERT INTO agent_runs (
      id, run_id, step_id, agent_key, status, summary, input_json, output_json,
      started_at, ended_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    agentRun.id,
    agentRun.runId,
    agentRun.stepId,
    agentRun.agentKey,
    agentRun.status,
    agentRun.summary,
    stringify(agentRun.input),
    stringify(agentRun.output),
    agentRun.startedAt || null,
    agentRun.endedAt || null,
    agentRun.createdAt,
    agentRun.updatedAt
  )
}

function insertMessage(message) {
  db.prepare(`
    INSERT INTO messages (id, run_id, agent_key, role, content, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(message.id, message.runId, message.agentKey, message.role, message.content, message.createdAt)
}

function insertReport(report) {
  db.prepare(`
    INSERT INTO reports (id, task_id, run_id, markdown, html, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(report.id, report.taskId, report.runId, report.markdown, report.html, report.createdAt)
}

function clearTaskData() {
  db.exec(`
    DELETE FROM reports;
    DELETE FROM messages;
    DELETE FROM agent_runs;
    DELETE FROM task_steps;
    DELETE FROM task_runs;
    DELETE FROM tasks;
  `)
}

function createCompletedTask({
  title,
  objective,
  context,
  createdAt,
  plannerSummary,
  contentSummary,
  opsSummary,
  analystSummary,
  reviewSummary,
  reportLines
}) {
  const taskId = createId()
  const runId = createId()

  const task = {
    id: taskId,
    title,
    objective,
    context,
    status: 'completed',
    latestRunId: runId,
    createdAt,
    updatedAt: iso(0)
  }

  const plan = [
    { agentKey: 'content', title: '内容与信息架构输出', input: { focus: '提炼核心信息' } },
    { agentKey: 'operations', title: '运营动作编排', input: { focus: '梳理渠道动作' } },
    { agentKey: 'analyst', title: '指标与实验设计', input: { focus: '定义指标与验证方式' } },
    { agentKey: 'reviewer', title: '交付物复核', input: { focus: '检查闭环完整性' } },
    { agentKey: 'reporter', title: '生成最终运营报告', input: { focus: '汇总结论与建议' } }
  ]

  const run = {
    id: runId,
    taskId,
    status: 'completed',
    plan,
    startedAt: createdAt,
    endedAt: iso(0),
    createdAt,
    updatedAt: iso(0)
  }

  const stepDefs = [
    ['planner', '任务拆解与执行计划', plannerSummary],
    ['content', '内容与信息架构输出', contentSummary],
    ['operations', '运营动作编排', opsSummary],
    ['analyst', '指标与实验设计', analystSummary],
    ['reviewer', '交付物复核', reviewSummary],
    ['reporter', '生成最终运营报告', '已生成结构化运营报告。']
  ]

  const steps = stepDefs.map(([agentKey, stepTitle, summary], index) => {
    const time = iso(-8 + index)
    return {
      id: createId(),
      runId,
      agentKey,
      title: stepTitle,
      status: 'completed',
      orderIndex: index,
      input: index === 0 ? { objective, context } : { focus: stepTitle },
      output: { summary },
      startedAt: time,
      endedAt: time,
      createdAt: time,
      updatedAt: time
    }
  })

  const agentRuns = steps.map((step) => ({
    id: createId(),
    runId,
    stepId: step.id,
    agentKey: step.agentKey,
    status: 'completed',
    summary: step.output.summary,
    input: step.input,
    output: step.output,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    createdAt: step.createdAt,
    updatedAt: step.updatedAt
  }))

  const messages = [
    `Task accepted: ${title}`,
    'Planner created 5 executable steps.',
    contentSummary,
    opsSummary,
    analystSummary,
    reviewSummary,
    'Run completed and final report stored.'
  ].map((content, index) => ({
    id: createId(),
    runId,
    agentKey: index === 0 || index === 1 || index === 6 ? 'coordinator' : ['content', 'operations', 'analyst', 'reviewer'][index - 2] || 'reporter',
    role: index === 0 || index === 1 || index === 6 ? 'system' : 'agent',
    content,
    createdAt: iso(-8 + index)
  }))

  const markdown = [
    `# ${title} 多 Agent 执行报告`,
    '',
    '## 任务概览',
    `- 任务目标：${objective}`,
    `- 上下文摘要：${context}`,
    `- 评审结论：${reviewSummary}`,
    '',
    '## 关键结论',
    ...reportLines.map((line) => `- ${line}`)
  ].join('\n')

  const report = {
    id: createId(),
    taskId,
    runId,
    markdown,
    html: markdownToHtml(markdown),
    createdAt: iso(0)
  }

  return { task, run, steps, agentRuns, messages, report }
}

function createRunningTask() {
  const taskId = createId()
  const runId = createId()
  const createdAt = iso(-2)
  const updatedAt = iso(0)

  const task = {
    id: taskId,
    title: 'TaskWeave 社群裂变执行监控',
    objective: '监控社群裂变任务的执行状态，及时发现掉队环节并给出补救动作。',
    context: '当前正在跑首轮触达，需要同步关注报名转化、社群活跃度和人工接管点。',
    status: 'running',
    latestRunId: runId,
    createdAt,
    updatedAt
  }

  const plan = [
    { agentKey: 'content', title: '内容与信息架构输出', input: { focus: '输出社群触达文案' } },
    { agentKey: 'operations', title: '运营动作编排', input: { focus: '同步裂变节奏与提醒动作' } },
    { agentKey: 'analyst', title: '指标与实验设计', input: { focus: '实时监测关键指标' } }
  ]

  const run = {
    id: runId,
    taskId,
    status: 'running',
    plan,
    startedAt: createdAt,
    endedAt: null,
    createdAt,
    updatedAt
  }

  const steps = [
    {
      id: createId(),
      runId,
      agentKey: 'planner',
      title: '任务拆解与执行计划',
      status: 'completed',
      orderIndex: 0,
      input: { objective: task.objective, context: task.context },
      output: { summary: '已生成当前执行批次的监控计划。' },
      startedAt: iso(-2),
      endedAt: iso(-2),
      createdAt: iso(-2),
      updatedAt: iso(-2)
    },
    {
      id: createId(),
      runId,
      agentKey: 'content',
      title: '内容与信息架构输出',
      status: 'completed',
      orderIndex: 1,
      input: { focus: '输出社群触达文案' },
      output: { summary: '已生成首轮社群触达文案与提醒模板。' },
      startedAt: iso(-1.8),
      endedAt: iso(-1.7),
      createdAt: iso(-1.8),
      updatedAt: iso(-1.7)
    },
    {
      id: createId(),
      runId,
      agentKey: 'operations',
      title: '运营动作编排',
      status: 'running',
      orderIndex: 2,
      input: { focus: '同步裂变节奏与提醒动作' },
      output: { summary: '正在比对各群执行进度，待写入最新提醒动作。' },
      startedAt: iso(-1),
      endedAt: null,
      createdAt: iso(-1),
      updatedAt
    }
  ]

  const agentRuns = steps.map((step) => ({
    id: createId(),
    runId,
    stepId: step.id,
    agentKey: step.agentKey,
    status: step.status === 'running' ? 'running' : 'completed',
    summary: step.output.summary,
    input: step.input,
    output: step.output,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    createdAt: step.createdAt,
    updatedAt: step.updatedAt
  }))

  const messages = [
    'Task accepted: TaskWeave 社群裂变执行监控',
    'Planner created 3 executable steps.',
    '已生成首轮社群触达文案与提醒模板。',
    '正在拉取社群执行进度并刷新异常提醒。'
  ].map((content, index) => ({
    id: createId(),
    runId,
    agentKey: ['coordinator', 'coordinator', 'content', 'operations'][index],
    role: index < 2 ? 'system' : 'agent',
    content,
    createdAt: iso(-2 + index * 0.4)
  }))

  return { task, run, steps, agentRuns, messages }
}

function createFailedTask() {
  const taskId = createId()
  const runId = createId()
  const createdAt = iso(-18)
  const updatedAt = iso(-17)

  const task = {
    id: taskId,
    title: 'TaskWeave 私域复购人群包更新',
    objective: '自动整合用户分层、触达节奏和回流策略，生成私域复购激活方案。',
    context: 'CRM 标签映射存在缺口，要求在 2 小时内给出可回滚的更新方案。',
    status: 'failed',
    latestRunId: runId,
    createdAt,
    updatedAt
  }

  const plan = [
    { agentKey: 'content', title: '内容与信息架构输出', input: { focus: '整理触达话术' } },
    { agentKey: 'operations', title: '运营动作编排', input: { focus: '更新 CRM 人群包' } },
    { agentKey: 'reviewer', title: '交付物复核', input: { focus: '检查标签与策略一致性' } }
  ]

  const run = {
    id: runId,
    taskId,
    status: 'failed',
    plan,
    startedAt: createdAt,
    endedAt: updatedAt,
    createdAt,
    updatedAt
  }

  const steps = [
    {
      id: createId(),
      runId,
      agentKey: 'planner',
      title: '任务拆解与执行计划',
      status: 'completed',
      orderIndex: 0,
      input: { objective: task.objective, context: task.context },
      output: { summary: '已生成私域复购激活任务拆解。' },
      startedAt: createdAt,
      endedAt: iso(-17.8),
      createdAt,
      updatedAt: iso(-17.8)
    },
    {
      id: createId(),
      runId,
      agentKey: 'content',
      title: '内容与信息架构输出',
      status: 'completed',
      orderIndex: 1,
      input: { focus: '整理触达话术' },
      output: { summary: '已输出不同用户分层的召回话术。' },
      startedAt: iso(-17.7),
      endedAt: iso(-17.5),
      createdAt: iso(-17.7),
      updatedAt: iso(-17.5)
    },
    {
      id: createId(),
      runId,
      agentKey: 'operations',
      title: '运营动作编排',
      status: 'failed',
      orderIndex: 2,
      input: { focus: '更新 CRM 人群包' },
      output: { summary: 'CRM 标签映射缺失，无法安全生成更新动作。', error: 'CRM tag mapping not found' },
      startedAt: iso(-17.4),
      endedAt: updatedAt,
      createdAt: iso(-17.4),
      updatedAt
    }
  ]

  const agentRuns = steps.map((step) => ({
    id: createId(),
    runId,
    stepId: step.id,
    agentKey: step.agentKey,
    status: step.status === 'failed' ? 'failed' : 'completed',
    summary: step.output.summary,
    input: step.input,
    output: step.output,
    startedAt: step.startedAt,
    endedAt: step.endedAt,
    createdAt: step.createdAt,
    updatedAt: step.updatedAt
  }))

  const messages = [
    'Task accepted: TaskWeave 私域复购人群包更新',
    'Planner created 3 executable steps.',
    '已输出不同用户分层的召回话术。',
    '运营动作编排失败：CRM 标签映射缺失，已建议人工接管。'
  ].map((content, index) => ({
    id: createId(),
    runId,
    agentKey: ['coordinator', 'coordinator', 'content', 'operations'][index],
    role: index < 2 ? 'system' : 'agent',
    content,
    createdAt: iso(-18 + index * 0.3)
  }))

  return { task, run, steps, agentRuns, messages }
}

function createQueuedTask({ title, objective, context, createdAt }) {
  return {
    task: {
      id: createId(),
      title,
      objective,
      context,
      status: 'queued',
      latestRunId: null,
      createdAt,
      updatedAt: createdAt
    }
  }
}

function persistBundle(bundle) {
  insertTask(bundle.task)
  if (bundle.run) {
    insertRun(bundle.run)
  }
  if (bundle.steps) {
    bundle.steps.forEach(insertStep)
  }
  if (bundle.agentRuns) {
    bundle.agentRuns.forEach(insertAgentRun)
  }
  if (bundle.messages) {
    bundle.messages.forEach(insertMessage)
  }
  if (bundle.report) {
    insertReport(bundle.report)
  }
}

function seed() {
  clearTaskData()

  const bundles = [
    createCompletedTask({
      title: 'TaskWeave 618 拉新 campaign 编排',
      objective: '让内容、运营和分析 Agent 协同输出一份 618 拉新执行方案，并生成可复盘报告。',
      context: '渠道覆盖社群、短视频和活动页，需要在 48 小时内完成首轮上线与复盘框架。',
      createdAt: iso(-72),
      plannerSummary: '已生成 5 个执行步骤，覆盖内容、运营、分析、复核和报告。',
      contentSummary: '已输出内容主线、核心卖点和首轮交付建议。',
      opsSummary: '已编排渠道动作、执行节奏和负责人视角的检查清单。',
      analystSummary: '已定义关键指标、实验假设和数据观察窗口。',
      reviewSummary: '交付链路完整，可进入报告生成阶段。',
      reportLines: [
        '主信息围绕 618 拉新效率与执行透明度展开。',
        '建议以站内通知、短视频和落地页三段式推进首轮触达。',
        '后续应补充失败重试与人工接管策略。'
      ]
    }),
    createCompletedTask({
      title: 'TaskWeave 新客首购转化优化',
      objective: '围绕首购用户设计自动化触达节奏，提升新客从浏览到下单的转化率。',
      context: '需要统一站内消息、商品卡片文案和活动页 CTA，并沉淀可复用模板。',
      createdAt: iso(-36),
      plannerSummary: '已生成首购转化任务的执行计划与角色分工。',
      contentSummary: '已生成利益点表达、转化话术和 CTA 模板。',
      opsSummary: '已完成站内消息、商品卡和活动页的触达节奏设计。',
      analystSummary: '已明确点击率、加购率、下单率和素材复用率四项指标。',
      reviewSummary: '输出质量达标，建议进入 A/B 验证阶段。',
      reportLines: [
        '首购转化链路应优先缩短从兴趣到行动的决策路径。',
        '活动页与消息文案需要使用同一套价值表达，避免认知断层。',
        '适合继续扩展为模板化的自动运营任务。'
      ]
    }),
    createRunningTask(),
    createFailedTask(),
    createQueuedTask({
      title: 'TaskWeave 直播预热任务包',
      objective: '为周末直播活动生成预热节奏、内容主题和主播协同提醒动作。',
      context: '当前只完成活动目标定义，等待排入下一轮运行窗口。',
      createdAt: iso(-1)
    }),
    createQueuedTask({
      title: 'TaskWeave 周报自动汇总',
      objective: '汇总本周任务执行结果，输出管理层周报和下周优先级建议。',
      context: '需串联任务完成率、异常原因和报告复用情况，暂未开始执行。',
      createdAt: iso(-0.5)
    })
  ]

  db.exec('BEGIN')

  try {
    bundles.forEach(persistBundle)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }

  const summary = db.prepare(`
    SELECT
      COUNT(*) AS totalTasks,
      SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queuedTasks,
      SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS runningTasks,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedTasks,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failedTasks
    FROM tasks
  `).get()

  console.log(JSON.stringify(summary, null, 2))
}

seed()
