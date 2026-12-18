# 温故 AI 错题本

温故学生端基于仓库原有的 Next.js、React、TypeScript、NextAuth、Prisma 和 SQLite 开发。图表使用 Recharts。本地识别使用 Tesseract.js，简体中文和英文语言包随 npm 依赖安装。

## 在 Windows 上首次运行

用 Node.js 22 或更高版本，在包含 `package.json` 的 `wrong-notebook-main` 目录打开 PowerShell。

```powershell
npm ci --registry=https://registry.npmjs.org
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

仅在全新环境中把上条命令生成的随机值写到本机 `.env` 的 `NEXTAUTH_SECRET`。已有项目保留原密钥、数据库地址和配置。下列值适用于仅限本机的开发环境，请在文件中修改对应行并去掉行首的注释符号。

```dotenv
DATABASE_URL="file:./dev.db"
NEXTAUTH_URL="http://localhost:3116"
ALLOW_REGISTRATION=true
WENGU_LOCAL_MATH=true
AI_PROVIDER="volcengine"
VOLCENGINE_API_KEY=""
VOLCENGINE_BASE_URL="https://ark.cn-beijing.volces.com/api/v3"
VOLCENGINE_MODEL="doubao-seed-2-1-pro-260915"
```

如有旧数据，升级前先备份数据库。以下命令对空数据库和已有数据库都执行增量迁移。首行解决某些 Windows 环境中 SQLite 文件不存在时无法初始化的问题。

```powershell
if (-not (Test-Path -LiteralPath prisma/dev.db)) { New-Item -ItemType File -Path prisma/dev.db }
npx prisma generate
npx prisma migrate deploy
npm run dev:local
```

用 Edge 访问[本机首页](http://localhost:3116)。首次使用时注册一个学生账号。以后在此目录运行 `npm run dev:local` 即可，服务仅监听本机。公开部署前请按需要关闭注册、设置对外访问地址并核对管理员配置。

## 接入豆包

1. 在[火山方舟控制台](https://console.volcengine.com/ark)选择已开通的图文模型。参考[图片理解文档](https://docs.volcengine.com/docs/ark/image-understanding?lang=zh)及[对话接口文档](https://www.volcengine.com/docs/82379/1330626)。示例模型仅用于演示配置，实际可用模型取决于账号和地区。
2. 只在服务端 `.env` 设置 `VOLCENGINE_API_KEY`，把 `VOLCENGINE_MODEL` 改为自己的模型 ID 或接入点 ID，重启服务。如果已经用后台保存了服务商或路由设置，同时核对 `config/app-config.json` 对应的后台选项。不要把密钥放入前端、聊天、截图或 Git。
3. 在「个人中心」核对当前配置状态。首次使用时确认 AI 数据授权，再用一道不含个人信息的题目测试识别、解析、追问和采纳。配置状态表示已提供参数，实际连通性以调用结果为准。调用可能消耗服务商额度，可在个人中心撤回授权。
4. 没有图像渠道时，图片由本机服务识别，适合清晰的中英文印刷题。手写、上下标及复杂排版请人工核对。没有文本渠道且 `WENGU_LOCAL_MATH=true` 时，可以用「手动输题 → 填入例题」体验部分整数解方程的求解和验算。开放式问答需要可用的模型。模型调用失败会保留输入，仍可选择手动录入。

## 找回密码

服务端需要 `SMTP_URL`、`MAIL_FROM` 和与访问地址相符的 `NEXTAUTH_URL`。重置邮件包含 15 分钟有效的一次性链接，数据库只保存摘要。修改邮箱或密码会让旧链接失效。未设置邮件服务时，页面会明确提示。

## 数据与验收

- 首页、错题本、统计、个人中心分别位于 `/`、`/notebooks`、`/stats` 和 `/profile`。登录及注册入口为 `/login`、`/register`。原工作区保留在 `/classic`。
- `/api/learn` 按登录账号读取范围、筛选和统计，`/api/learn/tutor` 负责图片、解答、追问和采纳。未确认的解析沿用 `ImportTask`。保存时通过原入库流程把对话关联到 `ErrorItem`。备份版本 34 支持保存已入库题目的辅导对话。
- 在首页直接录入一题，再从拍照或手动输入解析另一题。确认前检查统计没有增加，确认后刷新并从统计图进入相应列表。完整步骤见[学生使用指南](wiki/User-Guide.md)。
- 用 `npm run lint`、`npx tsc --noEmit`、`npm run test:unit` 和 `npm run test:integration` 进行检查。其中 `src/__tests__/integration/learn.test.ts` 使用隔离数据库和模拟的方舟与邮件响应，不使用真实密钥或发送邮件。
