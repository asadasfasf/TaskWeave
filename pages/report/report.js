const { request } = require('../../utils/request')

Page({
  data: {
    loading: true,
    taskId: '',
    report: null,
    error: ''
  },

  onLoad(options) {
    this.taskId = decodeURIComponent(options.id || '')
  },

  onShow() {
    this.loadReport()
  },

  async loadReport() {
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
      const report = await request(`/tasks/${this.taskId}/report`)
      this.setData({
        report,
        loading: false
      })
    } catch (error) {
      this.setData({
        loading: false,
        error: error.message || '报告获取失败'
      })
    }
  },

  goBack() {
    wx.navigateBack()
  }
})
