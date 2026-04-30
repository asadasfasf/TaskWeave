const { request } = require('../../utils/request')

function statusView(status) {
  const labels = {
    queued: '排队中',
    running: '运行中',
    completed: '已完成',
    failed: '失败'
  }

  return {
    text: labels[status] || status,
    className: `status-${status || 'queued'}`
  }
}

Page({
  data: {
    loading: true,
    task: null,
    reportPreview: '',
    error: ''
  },

  onLoad(options) {
    this.taskId = decodeURIComponent(options.id || '')
  },

  onShow() {
    this.loadTask()
  },

  async loadTask() {
    if (!this.taskId) {
      this.setData({
        loading: false,
        error: '缺少任务 ID'
      })
      return
    }

    this.setData({
      loading: true,
      error: ''
    })

    try {
      const task = await request(`/tasks/${this.taskId}`)
      this.setData({
        loading: false,
        task: {
          ...task,
          statusView: statusView(task.status),
          steps: (task.steps || []).map((step) => ({
            ...step,
            statusView: statusView(step.status)
          }))
        },
        reportPreview: task.report ? task.report.markdown.slice(0, 280) : ''
      })
    } catch (error) {
      this.setData({
        loading: false,
        error: error.message || '加载失败'
      })
    }
  },

  async rerunTask() {
    try {
      await request(`/tasks/${this.taskId}/run`, {
        method: 'POST'
      })
      wx.showToast({
        title: '已重新排队',
        icon: 'success'
      })
      this.loadTask()
    } catch (error) {
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none'
      })
    }
  },

  openReport() {
    wx.navigateTo({
      url: `/pages/report/report?id=${encodeURIComponent(this.taskId)}`
    })
  }
})
