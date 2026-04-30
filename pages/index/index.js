const { request } = require('../../utils/request')

function mapStatus(status) {
  const labels = {
    queued: '排队中',
    running: '运行中',
    completed: '已完成',
    failed: '失败'
  }

  return {
    label: labels[status] || status,
    className: `status-${status || 'queued'}`
  }
}

Page({
  data: {
    title: '',
    objective: '',
    context: '',
    tasks: [],
    metrics: {
      totalTasks: 0,
      runningTasks: 0,
      completedTasks: 0
    },
    loading: true,
    submitting: false
  },

  onShow() {
    this.refresh()
  },

  async onPullDownRefresh() {
    await this.refresh()
    wx.stopPullDownRefresh()
  },

  async refresh() {
    this.setData({
      loading: true
    })

    try {
      const [tasks, metrics] = await Promise.all([
        request('/tasks'),
        request('/metrics')
      ])

      this.setData({
        tasks: tasks.map((task) => ({
          ...task,
          statusView: mapStatus(task.status)
        })),
        metrics,
        loading: false
      })
    } catch (error) {
      this.setData({
        loading: false
      })
      wx.showToast({
        title: '数据加载失败',
        icon: 'none'
      })
    }
  },

  handleTitleInput(e) {
    this.setData({
      title: e.detail.value
    })
  },

  handleObjectiveInput(e) {
    this.setData({
      objective: e.detail.value
    })
  },

  handleContextInput(e) {
    this.setData({
      context: e.detail.value
    })
  },

  async submitTask() {
    const title = this.data.title.trim()
    const objective = this.data.objective.trim()
    const context = this.data.context.trim()

    if (!title || !objective) {
      wx.showToast({
        title: '请填写标题和目标',
        icon: 'none'
      })
      return
    }

    this.setData({
      submitting: true
    })

    try {
      const task = await request('/tasks', {
        method: 'POST',
        data: {
          title,
          objective,
          context
        }
      })

      this.setData({
        title: '',
        objective: '',
        context: '',
        submitting: false
      })

      wx.showToast({
        title: '任务已排队',
        icon: 'success'
      })

      await this.refresh()
      wx.navigateTo({
        url: `/pages/detail/detail?id=${encodeURIComponent(task.id)}`
      })
    } catch (error) {
      this.setData({
        submitting: false
      })
      wx.showToast({
        title: error.message || '创建失败',
        icon: 'none'
      })
    }
  },

  openTask(e) {
    const taskId = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(taskId)}`
    })
  },

  async rerunTask(e) {
    const taskId = e.currentTarget.dataset.id
    try {
      await request(`/tasks/${taskId}/run`, {
        method: 'POST'
      })
      wx.showToast({
        title: '已重新排队',
        icon: 'success'
      })
      this.refresh()
    } catch (error) {
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none'
      })
    }
  }
})
