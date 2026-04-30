function request(path, options = {}) {
  const app = getApp()
  const apiBase = app.globalData.apiBase

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${apiBase}${path}`,
      method: options.method || 'GET',
      data: options.data || {},
      header: {
        'content-type': 'application/json'
      },
      success(res) {
        const payload = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && payload.ok) {
          resolve(payload.data)
          return
        }

        reject(new Error(payload.message || 'Request failed'))
      },
      fail(error) {
        reject(error)
      }
    })
  })
}

module.exports = {
  request
}
