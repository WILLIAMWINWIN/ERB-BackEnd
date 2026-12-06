# PhotoShareShare（ERB-BackEnd）安全审计、现代最佳实践架构重构与验证报告

本文档汇总了针对 `PhotoShareShare`（`final-proj/`）项目的**全面静态安全审计**、**现代最佳实践目标架构设计**、**一步到位重构落地明细**以及**工程化与自动化验证结果**。

---

## 一、重构前全面静态审计（安全隐患与架构缺陷）

在重构前的静态代码审计中，原 `final-proj/` 代码库存在多处 **OWASP Top 10** 级别高危安全漏洞及严重的并发与可靠性隐患：

### 1. 认证与访问控制漏洞（Broken Access Control / IDOR）

| 严重程度 | 原代码位置 | 漏洞描述 |
| :---: | :--- | :--- |
| **高危** | `routes/users.js` (`GET /users/delUser`) | **完全无鉴权**，任意未登录访问者通过构造 `?loginID=xxx` 即可删除任意用户账号、数据库记录及本地磁盘目录。 |
| **高危** | `routes/users.js` (`POST /users/editUser`) | 更新条件使用客户端可控的 `req.body.login_id` 而非服务端 `req.session.loginID`，存在水平越权篡改他人密码与资料风险。 |
| **高危** | `routes/list.js` (`GET /list/delePhoto`) | 无登录校验、无照片归属权校验（未限定 `login_id: req.session.loginID`），且仅删数据库记录未清理磁盘图片；同时使用 `GET` 执行破坏性操作。 |
| **中危** | `routes/photolist.js` (`GET /:uid/:filename`)、`routes/list.js` (`GET /photodetail`) | 缺少 `isAuthenticated` 鉴权中间件，未登录用户可直接访问照片资源与详情。 |

### 2. 路径遍历与任意文件上传（Path Traversal & Unrestricted Upload）

* **路径遍历**：`routes/index.js`、`routes/users.js`、`routes/photolist.js`、`routes/fileUpload.js` 直接将 `req.params` 拼入 `path.join`；`common_modules/config.js` 中定义的 `isPathWithinBaseDir` 从未被调用。
* **危险目录操作**：`login_id` 未经正则白名单校验即拼接至 `./data/<login_id>` 执行目录创建和递归删除（`fs.rmSync`）。
* **无真实文件类型校验**：`multer` 未校验 MIME 类型与文件头魔数（Magic Bytes），允许上传伪装成图片的恶意脚本；`fileLimits` 注释为 100MB 实际配置为 `1000 MB`，存在磁盘耗尽 DoS 风险。

### 3. 前端注入与会话安全缺陷（XSS / CSRF / Session）

* **DOM XSS**：`views/phoDetail.ejs` 直接将 `<%- JSON.stringify(resultAll) %>` 嵌入内联 `<script>` 单引号字符串，且 `phoDetail.ejs` 与 `photolist.ejs` 将数据库字段直接拼入 `innerHTML`。
* **CSRF 风险**：全站无 CSRF 防护，且点赞、取消点赞、删图、删用户等写操作均使用 `GET` 请求。
* **弱 Session 配置**：`app.js` 硬编码弱密钥 `'phtotshareshare'`，未设置 `httpOnly`、`sameSite`、`secure`，使用内存存储（无法水平扩展且存在内存泄漏）；登录未重建 Session（会话固定风险），登出未彻底销毁 Session 与 Cookie。
* **Mass Assignment**：`POST /users/addUser` 直接执行 `insertOne(req.body)`，允许恶意提交任意额外字段。

### 4. 架构反模式与运行时 Bug

* **数据库连接池反模式**：各路由文件分别 `new MongoClient(...)`，每次请求都执行 `connect()` + `close()`；多处误写为 `client.close;`（缺少调用括号导致连接泄漏）；连接串不统一（仅 `fileUpload.js` 读取环境变量，其余硬编码 `localhost`）。
* **并发状态污染**：
  * `routes/fileUpload.js` 使用模块级全局对象 `objFileUpload`，多用户并发上传会互相覆盖状态。
  * 多处遗漏 `const`/`let` 声明（如 `profile = ...`、`result = ...`），在 Node 进程中产生隐式全局变量导致并发串数据。
* **已确认运行时 Bug**：
  * `routes/fileUpload.js` 第 26 行误写为 `res.session.loginID`（应为 `req.session.loginID`），导致图片预览必现 500 崩溃。
  * `routes/fileUpload.js` 引用不存在的 `fileUploadV3.ejs`。
  * `routes/login.js` 使用回调式 `bcrypt.compare` 而非 `await`，与 `finally` 中的连接关闭存在异步竞态。
  * 大量同步文件操作（`fs.renameSync`、`fs.mkdirSync`、`fs.rmSync`）阻塞事件循环。

---

## 二、现代目标架构与技术选型

```mermaid
flowchart LR
    Client["Browser / Client"] -->|"HTTPS + Secure Cookie + CSRF Token"| ReverseProxy["Reverse Proxy (Optional)"]
    ReverseProxy --> Security["Security Layer (Helmet CSP, RateLimit, Session/MongoStore, CSRF)"]
    Security --> Router["Express 5 Modular Routes (RESTful)"]
    Router --> Validator["Zod v4 Schema Validation"]
    Validator --> Controller["Controllers"]
    Controller --> Service["Domain Services (Auth, Users, Photos)"]
    Service --> Repo["Repositories (Singleton MongoDB Pool)"]
    Service --> Storage["LocalStorageService (Magic Bytes + Sharp WebP + Safe Root)"]
    Repo --> Mongo[(MongoDB + Unique/Compound Indexes)]
    Security --> Mongo
```

### 技术栈升级对比

| 维度 | 重构前 | 重构后（现代最佳实践） |
| :--- | :--- | :--- |
| **语言与模块** | CommonJS + 松散 JS | **TypeScript (strict) + ESM (`NodeNext`)** |
| **Web 框架** | Express 4 + `body-parser` | **Express 5**（内置 JSON/URL 解析与原生 async 错误捕获） |
| **配置与校验** | 硬编码 + 无输入校验 | **Zod v4**（启动时强校验 `.env` 与所有表单/查询/路径参数） |
| **数据库管理** | 每请求开关连接 + 硬编码 URL | **单例 `MongoClient` 连接池** + 自动建索引 + 优雅停机关闭 |
| **密码学** | `bcrypt@5`（含旧版原生编译依赖） | **Node.js 内置 `crypto.scrypt`** + 随机盐 + `timingSafeEqual` 恒定时间校验 |
| **会话与安全** | 内存 Session + 无防护 | **`connect-mongo` 持久化 Session + `helmet`（严格 CSP）+ `express-rate-limit` + `csrf-csrf`** |
| **媒体处理** | `multer` 磁盘直写原文件名 | **`multer.memoryStorage()` + `file-type` 魔数校验 + `sharp` 重编码 WebP + UUID 命名** |
| **日志与测试** | `console.log` + `morgan` + 无测试 | **`pino` 结构化脱敏日志 + Vitest 5 + Supertest 集成测试** |
| **部署交付** | 手工 `node ./bin/www` | **多阶段非 root `Dockerfile` + `docker-compose.yml`（App + MongoDB 7）** |

---

## 三、一步到位重构落地明细

### 1. 新的分层目录结构（`final-proj/`）

已彻底移除旧版 `app.js`、`bin/www`、`common_modules/`、`routes/` 及冗余视图 `views/index.ejs`、`views/users.ejs`，重建为标准分层结构：

```text
final-proj/
├── src/
│   ├── app.ts                          # Express 5 应用工厂（支持依赖注入与测试）
│   ├── server.ts                       # 服务启动入口 + SIGINT/SIGTERM 优雅停机
│   ├── config/
│   │   ├── env.ts                      # Zod v4 环境变量校验（生产强制 ≥32 位密钥）
│   │   └── db.ts                       # 单例 MongoDB 连接池 + 自动创建索引
│   ├── types/
│   │   └── express-session.d.ts        # SessionData 类型扩展
│   ├── utils/
│   │   ├── errors.ts                   # AppError 分层异常体系（400/401/403/404/409）
│   │   ├── logger.ts                   # Pino 结构化日志（自动脱敏 Cookie/Password）
│   │   └── password.ts                 # scrypt 哈希 + timingSafeEqual 校验
│   ├── middlewares/
│   │   ├── auth.middleware.ts          # requireAuth（区分 HTML 重定向与 JSON 401）
│   │   ├── csrf.middleware.ts          # csrf-csrf 双重提交 Cookie 防护
│   │   ├── error.middleware.ts         # 404 与全局统一错误处理（生产隐藏堆栈）
│   │   ├── security.middleware.ts      # Helmet 严格 CSP + 全局/认证接口限流
│   │   └── upload.middleware.ts        # Multer 内存上传 + 文件大小与数量上限
│   ├── services/
│   │   └── storage.service.ts          # file-type 魔数校验 + Sharp WebP 重编码 + 安全路径解析
│   └── modules/
│       ├── auth/                       # 登录（session.regenerate）、登出（POST + session.destroy）
│       ├── users/                      # 注册、个人资料更新、DELETE /users/me 注销
│       └── photos/                     # 上传（失败回滚）、相册、详情、点赞 API、安全媒体分发
├── views/                              # 现代化 EJS 模板（零内联脚本、零 innerHTML）
├── public/js/                          # CSP 合规外部前端脚本（albumlist/userForm/fileUpload/photolist/phoDetail）
├── tests/                              # Vitest + Supertest 安全与业务集成测试
├── Dockerfile                          # 多阶段非 root 生产镜像
├── docker-compose.yml                  # App + MongoDB 7 一键编排
└── .env.example                        # 环境变量配置模板
```

### 2. 核心安全修复映射

* **鉴权与所有权强制绑定**：
  * 彻底移除无鉴权 `GET /users/delUser`，替换为 `DELETE /users/me`（仅删除当前 Session 对应用户、其全部照片与本地目录并销毁 Session）。
  * `POST /users/editUser` 强制使用 `req.session.loginID` 更新当前用户，忽略表单中任何伪造的 `login_id`。
  * 删图改为 `DELETE /api/photos/:id`，强制校验 `existing.login_id === req.session.loginID`，非本人返回 `403 Forbidden`，删除成功同步清理主图与 `raw1`/`raw2` 磁盘文件。
  * 点赞/取消点赞改为 `POST /api/photos/:id/like` 与 `DELETE /api/photos/:id/like`。
* **上传与媒体访问安全**：
  * `LocalStorageService` 先通过 `file-type` 验证文件头魔数（仅放行真实 JPEG/PNG/WebP/GIF），再用 `sharp` 自动旋转、限宽重编码为 `.webp` 并赋予随机 UUID 文件名，剥离恶意载荷；上传中途出错自动回滚已写文件。
  * 所有用户图片统一经由 `GET /media/:uid/:filename`（需 `requireAuth`）分发，通过正则白名单、`path.basename` 及 `res.sendFile(safeFilename, { root: rootDir, dotfiles: 'deny' })` 彻底杜绝路径遍历。
* **前端消除 DOM XSS 与严格 CSP**：
  * 所有 EJS 模板移除内联 `<script>`、内联 `onclick` 及 `innerHTML` 拼接；`phoDetail.ejs` 采用 `<script type="application/json">` Data Island + `textContent` 安全渲染；启用 `helmet` 严格 `script-src 'self' https://cdn.jsdelivr.net`。
  * 全站 `<form>` 与 `fetch()` 均携带 CSRF Token（`_csrf` / `x-csrf-token`），登出改为 `POST /login/logout`。

---

## 四、工程化与自动化验证结果

重构完成后，在 `final-proj/` 目录执行全套自动化校验，全部通过：

| 检查项 | 执行命令 | 结果 |
| :--- | :--- | :--- |
| **TypeScript 严格类型检查** | `npm run typecheck` (`tsc --noEmit`) | **通过**（0 错误） |
| **TypeScript 生产编译** | `npm run build` (`tsc`) | **通过**（完整输出 `dist/`） |
| **安全与功能集成测试** | `npm test` (`vitest run`) | **4/4 全部通过**（`tests/app.security.test.ts`） |
| **依赖安全漏洞审计** | `npm audit` | **0 vulnerabilities** |

### 自动化集成测试覆盖场景（`tests/app.security.test.ts`）

1. **安全头与健康检查**：验证 `/healthz` 返回 `200 OK`，响应包含 `x-content-type-options: nosniff`、`content-security-policy`，且隐藏 `x-powered-by`。
2. **未鉴权拦截与旧接口清理**：验证未登录访问 `/` 重定向至 `/login`，未登录调用 `/api/photos/:id` 返回 `401`，旧版高危接口 `GET /users/delUser` 已彻底移除（返回 `404`）。
3. **CSRF 防护**：验证缺失 CSRF Token 的 `POST /login` 被拒绝并返回 `403`。
4. **端到端安全与业务全流程**：
   * 伪造为 `image/png` 的 `<script>alert(1)</script>` 载荷被魔数校验拦截（`400`）。
   * 合法 PNG 头像注册成功并自动重编码为 `.webp`，密码使用 `scrypt$` 哈希存储。
   * 登录成功并重建 Session；上传主图 + Raw1 图与摄影参数成功返回 `201`，且经 `/media/:uid/:filename` 正常返回 `image/webp`（彻底修复原 `res.session.loginID` 崩溃 Bug）。
   * `/media/alice_01/..%2Fpackage.json` 路径遍历攻击被拦截（`400`）。
   * 跨用户（Bob）对 Alice 照片点赞/取消点赞原子更新计数正常；Bob 尝试删除 Alice 照片被拦截（`403 Forbidden`）；Bob 在修改资料时伪造 `login_id=alice_01` 仅修改自身资料，Alice 资料不受影响。
   * Alice 删除本人照片返回 `200` 且磁盘文件同步清理（再访问 `/media` 返回 `404`）；Alice 通过 `DELETE /users/me` 注销账号后数据清空且 Session 立即失效。
