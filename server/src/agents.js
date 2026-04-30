function summarizeContext(text) {
  return String(text || '')
    .split(/\r?\n|[。！？!?\.;；]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6)
}

function pickChannels(task) {
  const haystack = `${task.objective} ${task.context}`.toLowerCase()
  const channels = []

  if (haystack.includes('社群') || haystack.includes('community')) {
    channels.push('社群触达')
  }
  if (haystack.includes('视频') || haystack.includes('live') || haystack.includes('短视频')) {
    channels.push('短视频/直播')
  }
  if (haystack.includes('活动') || haystack.includes('campaign')) {
    channels.push('活动页与报名链路')
  }
  if (haystack.includes('复购') || haystack.includes('crm') || haystack.includes('私域')) {
    channels.push('私域复访')
  }
  if (!channels.length) {
    channels.push('站内通知', '社媒内容分发', '转化落地页')
  }

  return channels
}

function buildPlan(task) {
  const contextBullets = summarizeContext(task.context)
  const channels = pickChannels(task)

  return [
    {
      agentKey: 'content',
      title: '内容与信息架构输出',
      input: {
        focus: '提炼用户利益点与主消息框架',
        contextBullets
      }
    },
    {
      agentKey: 'operations',
      title: '运营动作编排',
      input: {
        focus: '制定触达顺序、渠道和执行节奏',
        channels
      }
    },
    {
      agentKey: 'analyst',
      title: '指标与实验设计',
      input: {
        focus: '定义漏斗、风险与验证方式',
        channels
      }
    },
    {
      agentKey: 'reviewer',
      title: '交付物复核',
      input: {
        focus: '检查闭环是否完整，找出风险和缺口'
      }
    },
    {
      agentKey: 'reporter',
      title: '生成最终运营报告',
      input: {
        focus: '汇总结论、优先级和下一步动作'
      }
    }
  ]
}

function runContentAgent(task, step, outputs) {
  const coreMessage = `${task.title} 的主信息应围绕“${task.objective.slice(0, 36)}”展开，并用一句承诺式价值表达拉齐认知。`
  return {
    summary: '已输出内容主线、核心卖点和首轮交付建议。',
    deliverables: [
      '主标题 1 条',
      '副标题 2 条',
      '内容支柱 3 个',
      '首轮投放素材清单'
    ],
    insights: [
      coreMessage,
      '先讲结果，再讲路径，避免把运营信息写成产品说明书。',
      '把用户行动拆成“看见 -> 理解 -> 点击 -> 提交”四段，保证文案与流程一致。'
    ],
    draft: [
      `主标题：让 ${task.title} 从人工推进切换为自动协同执行`,
      '副标题：统一任务创建、Agent 调度、执行跟踪和报告沉淀',
      '内容支柱：价值承诺 / 执行透明度 / 结果可复盘'
    ],
    references: outputs.map((item) => item.agentKey)
  }
}

function runOperationsAgent(task, step) {
  const channels = step.input.channels || pickChannels(task)
  return {
    summary: '已编排渠道动作、执行节奏和负责人视角的检查清单。',
    channels,
    checklist: [
      'T-2 天：确认任务目标、素材版本和负责人',
      'T-1 天：完成渠道排期、埋点检查和测试数据验证',
      'T 日：执行首波触达，监控异常并记录调整',
      'T+1 日：汇总执行数据，回收问题并触发复盘'
    ],
    risks: [
      '如果渠道节奏不一致，用户在不同入口看到的信息会割裂。',
      '如果没有统一状态面板，运营人员很难判断哪个 Agent 卡住了。'
    ]
  }
}

function runAnalystAgent(task, step) {
  const channels = step.input.channels || pickChannels(task)
  return {
    summary: '已定义关键指标、实验假设和数据观察窗口。',
    metrics: [
      '任务完成率',
      'Agent 成功率',
      '平均执行时长',
      '报告生成时延',
      '渠道转化率'
    ],
    experiments: [
      `针对 ${channels[0]} 设计 A/B 文案对照，验证点击率提升空间。`,
      '将报告中的下一步动作按 P1/P2/P3 分层，观察复用率与复盘速度。'
    ],
    assumptions: [
      '第一版以流程跑通为核心，不要求模型输出达到最终商用文案质量。',
      '执行日志需要结构化入库，否则后续无法做 Agent 表现分析。'
    ]
  }
}

function runReviewerAgent(outputs) {
  const missingAreas = []
  const hasContent = outputs.some((item) => item.agentKey === 'content')
  const hasOps = outputs.some((item) => item.agentKey === 'operations')
  const hasAnalytics = outputs.some((item) => item.agentKey === 'analyst')

  if (!hasContent) {
    missingAreas.push('缺少内容策略输出')
  }
  if (!hasOps) {
    missingAreas.push('缺少执行编排输出')
  }
  if (!hasAnalytics) {
    missingAreas.push('缺少指标与实验输出')
  }

  return {
    summary: missingAreas.length
      ? `发现 ${missingAreas.length} 个缺口，需补齐后再交付。`
      : '交付链路完整，可进入报告生成阶段。',
    findings: missingAreas.length
      ? missingAreas
      : [
          '任务目标、执行动作和指标闭环已经对齐。',
          '适合继续扩展为可插拔 Agent 或外部大模型接入。'
        ],
    qualityScore: missingAreas.length ? 72 : 91
  }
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

function buildReport(task, outputs, review) {
  const content = outputs.find((item) => item.agentKey === 'content')
  const ops = outputs.find((item) => item.agentKey === 'operations')
  const analytics = outputs.find((item) => item.agentKey === 'analyst')

  const markdown = [
    `# ${task.title} 多 Agent 执行报告`,
    '',
    '## 任务概览',
    `- 任务目标：${task.objective}`,
    `- 上下文摘要：${summarizeContext(task.context).join(' / ') || '未提供额外上下文'}`,
    `- 评审结论：${review.summary}`,
    '',
    '## 内容输出',
    ...(content ? content.insights.map((item) => `- ${item}`) : ['- 暂无内容输出']),
    '',
    '## 运营动作',
    ...(ops ? ops.checklist.map((item) => `- ${item}`) : ['- 暂无运营动作']),
    '',
    '## 指标与实验',
    ...(analytics ? analytics.metrics.map((item) => `- ${item}`) : ['- 暂无指标定义']),
    '',
    '## 下一步建议',
    '- 先用 1 个标准化任务模板跑通流程，再逐步增加 Agent 数量和工具调用。',
    '- 对失败步骤做重试与人工接管，避免长任务卡死。',
    '- 把报告字段结构化沉淀为可检索资产，支持后续复盘和推荐。'
  ].join('\n')

  return {
    summary: '已生成结构化运营报告。',
    markdown,
    html: markdownToHtml(markdown)
  }
}

function executeAgent(agentKey, payload) {
  if (agentKey === 'planner') {
    return {
      summary: '已生成多 Agent 执行计划。',
      plan: buildPlan(payload.task)
    }
  }

  if (agentKey === 'content') {
    return runContentAgent(payload.task, payload.step, payload.outputs)
  }

  if (agentKey === 'operations') {
    return runOperationsAgent(payload.task, payload.step)
  }

  if (agentKey === 'analyst') {
    return runAnalystAgent(payload.task, payload.step)
  }

  if (agentKey === 'reviewer') {
    return runReviewerAgent(payload.outputs)
  }

  if (agentKey === 'reporter') {
    return buildReport(payload.task, payload.outputs, payload.review)
  }

  return {
    summary: `${agentKey} completed.`,
    detail: payload
  }
}

module.exports = {
  executeAgent
}
