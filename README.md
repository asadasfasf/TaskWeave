# TaskWeave

TaskWeave 是一个可运行的多 Agent 协同运营自动化系统 MVP，包含：

- 微信小程序前端：任务创建、任务列表、详情查看、报告查看
- 管理后台：原生静态页面，展示指标、任务、执行细节和报告
- 后端服务：Node.js HTTP API
- 数据库：Node 内置 SQLite，自动建表
- 多 Agent 编排：Coordinator / Planner / Content / Operations / Analyst / Reviewer / Reporter

## 运行方式

1. 启动后端

```bash
npm start
```

2. 打开 TaskWeave 管理后台

浏览器访问 `http://127.0.0.1:3000`

3. 打开微信开发者工具

- 导入当前小程序目录
- 确保本机后端运行在 `127.0.0.1:3000`
- 如需真机调试，请把 `app.js` 里的 `apiBase` 改成可访问的服务地址

## API

- `GET /api/health`
- `GET /api/metrics`
- `GET /api/agents`
- `GET /api/tasks`
- `POST /api/tasks`
- `GET /api/tasks/:id`
- `POST /api/tasks/:id/run`
- `GET /api/tasks/:id/report`

## 核心目录

- `server/`：后端服务、数据库、编排引擎、管理后台静态资源
- `pages/index`：任务创建与列表
- `pages/detail`：任务执行详情
- `pages/report`：报告查看
- `utils/request.js`：小程序请求封装
