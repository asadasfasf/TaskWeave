const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const {
  createTask,
  getMetrics,
  getReportByTaskId,
  getTaskById,
  listAgents,
  listTasks,
  queueRun
} = require('./repository')

const publicDir = path.join(__dirname, '..', 'public')

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  })
  response.end(JSON.stringify(payload))
}

function sendFile(response, filePath, contentType) {
  if (!fs.existsSync(filePath)) {
    response.writeHead(404)
    response.end('Not found')
    return
  }

  response.writeHead(200, {
    'Content-Type': contentType
  })
  response.end(fs.readFileSync(filePath))
}

function parseBody(request) {
  return new Promise((resolve, reject) => {
    let raw = ''
    request.on('data', (chunk) => {
      raw += chunk
    })
    request.on('end', () => {
      if (!raw) {
        resolve({})
        return
      }

      try {
        resolve(JSON.parse(raw))
      } catch (error) {
        reject(new Error('Invalid JSON body'))
      }
    })
    request.on('error', reject)
  })
}

function validateTaskPayload(payload) {
  const title = String(payload.title || '').trim()
  const objective = String(payload.objective || '').trim()
  const context = String(payload.context || '').trim()

  if (!title || !objective) {
    return {
      ok: false,
      message: 'title and objective are required'
    }
  }

  return {
    ok: true,
    value: {
      title,
      objective,
      context
    }
  }
}

function createServer() {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    const { pathname } = url

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      })
      response.end()
      return
    }

    if (pathname === '/api/health' && request.method === 'GET') {
      sendJson(response, 200, {
        ok: true,
        message: 'server healthy'
      })
      return
    }

    if (pathname === '/api/metrics' && request.method === 'GET') {
      sendJson(response, 200, {
        ok: true,
        data: getMetrics()
      })
      return
    }

    if (pathname === '/api/agents' && request.method === 'GET') {
      sendJson(response, 200, {
        ok: true,
        data: listAgents()
      })
      return
    }

    if (pathname === '/api/tasks' && request.method === 'GET') {
      sendJson(response, 200, {
        ok: true,
        data: listTasks()
      })
      return
    }

    if (pathname === '/api/tasks' && request.method === 'POST') {
      try {
        const payload = await parseBody(request)
        const validation = validateTaskPayload(payload)
        if (!validation.ok) {
          sendJson(response, 400, {
            ok: false,
            message: validation.message
          })
          return
        }

        const task = createTask(validation.value)
        sendJson(response, 201, {
          ok: true,
          data: task
        })
      } catch (error) {
        sendJson(response, 400, {
          ok: false,
          message: error.message
        })
      }
      return
    }

    const runMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/run$/)
    if (runMatch && request.method === 'POST') {
      const taskId = decodeURIComponent(runMatch[1])
      const task = getTaskById(taskId)

      if (!task) {
        sendJson(response, 404, {
          ok: false,
          message: 'task not found'
        })
        return
      }

      const runId = queueRun(taskId)
      sendJson(response, 201, {
        ok: true,
        data: {
          runId
        }
      })
      return
    }

    const reportMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/report$/)
    if (reportMatch && request.method === 'GET') {
      const taskId = decodeURIComponent(reportMatch[1])
      const report = getReportByTaskId(taskId)

      if (!report) {
        sendJson(response, 404, {
          ok: false,
          message: 'report not found'
        })
        return
      }

      sendJson(response, 200, {
        ok: true,
        data: report
      })
      return
    }

    const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/)
    if (taskMatch && request.method === 'GET') {
      const taskId = decodeURIComponent(taskMatch[1])
      const task = getTaskById(taskId)

      if (!task) {
        sendJson(response, 404, {
          ok: false,
          message: 'task not found'
        })
        return
      }

      sendJson(response, 200, {
        ok: true,
        data: task
      })
      return
    }

    if ((pathname === '/' || pathname === '/dashboard' || pathname === '/dashboard/') && request.method === 'GET') {
      sendFile(response, path.join(publicDir, 'index.html'), 'text/html; charset=utf-8')
      return
    }

    if (pathname === '/app.js' && request.method === 'GET') {
      sendFile(response, path.join(publicDir, 'app.js'), 'application/javascript; charset=utf-8')
      return
    }

    if (pathname === '/styles.css' && request.method === 'GET') {
      sendFile(response, path.join(publicDir, 'styles.css'), 'text/css; charset=utf-8')
      return
    }

    response.writeHead(404)
    response.end('Not found')
  })
}

module.exports = {
  createServer
}
