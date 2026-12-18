# Wengu AI Notebook

The student workspace uses the existing Next.js, React, TypeScript, NextAuth, Prisma and SQLite stack. Recharts renders the charts. Tesseract.js uses Simplified Chinese and English data installed with npm.

## First run on Windows

Use Node.js 22 or newer. Open PowerShell in `wrong-notebook-main`, the directory containing `package.json`.

```powershell
npm ci --registry=https://registry.npmjs.org
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

On a fresh installation, save the generated value as `NEXTAUTH_SECRET` in your local `.env`. Keep existing secrets and database locations on upgrades. Edit the following entries for local development and uncomment the corresponding lines.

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

Back up existing data first. On Windows, creating the empty file first helps Prisma initialize a new SQLite database. Skip that line if using a different database path.

```powershell
if (-not (Test-Path -LiteralPath prisma/dev.db)) { New-Item -ItemType File -Path prisma/dev.db }
npx prisma generate
npx prisma migrate deploy
npm run dev:local
```

Open [the local home page](http://localhost:3116) in Edge and register a student account. For later sessions use `npm run dev:local`. This command listens on loopback only. Review registration, administrator settings and the public origin before deploying elsewhere.

## Doubao

1. Select an enabled multimodal model in the [Volcengine Ark console](https://console.volcengine.com/ark). See the [image guide](https://docs.volcengine.com/docs/ark/image-understanding?lang=zh) and [chat API](https://www.volcengine.com/docs/82379/1330626). Model availability varies by account and region.
2. Set `VOLCENGINE_API_KEY` only on the server. Replace `VOLCENGINE_MODEL` with your model or endpoint ID and restart. Check any saved provider and routing overrides in the admin settings. Keep credentials out of Git, screenshots, chats and client code.
3. Check Profile, consent to AI data processing and try a non-sensitive question. The status indicates whether settings are present. Test image recognition, analysis and follow-ups to verify connectivity. Provider charges may apply. You can revoke consent under Profile.
4. Without a vision provider the server reads clear printed text locally. Check handwriting, exponents and complex layouts carefully. With no text provider and `WENGU_LOCAL_MATH=true`, the built-in example demonstrates a subset of equations with integer roots. Open-ended tutoring needs a model. A failed request preserves the input for manual entry.

## Password recovery

Set `SMTP_URL`, `MAIL_FROM` and a matching `NEXTAUTH_URL` on the server. Reset links are single-use, expire after 15 minutes and are invalidated by an email or password change. The database stores only a digest. The login screen reports unavailable mail service.

## Data and verification

- Use `/login` or `/register` to access `/`, `/notebooks`, `/stats` and `/profile`. The original tools remain at `/classic`.
- `/api/learn` serves account-scoped filters and charts. `/api/learn/tutor` handles recognition, solutions, follow-ups and proposed edits. Drafts stay in `ImportTask` until confirmation links the conversation to an `ErrorItem`. Backup version 34 includes saved tutor conversations.
- Enter one note directly, then solve a second question. Check the statistics before and after confirming, reload, and open a matching chart segment. See the [student guide](wiki/en/User-Guide-en.md).
- Check with `npm run lint`, `npx tsc --noEmit`, `npm run test:unit` and `npm run test:integration`. The integration tests in `src/__tests__/integration/learn.test.ts` use an isolated database and mock Ark and email responses.
