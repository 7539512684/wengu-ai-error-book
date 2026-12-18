# 温故 AI 错题本

小组学生端使用 Vue 3、Spring Boot 和 MySQL。日常开发请从本目录进入，演示地址为 [http://localhost:3116/](http://localhost:3116/)。

| 目录 | 用途 |
| --- | --- |
| [frontend](frontend/) | Vue 3、TypeScript、Vite、Vue Router、Pinia、TDesign Vue Next、Three.js、ECharts、KaTeX 和本地 OCR |
| [backend](backend/) | Java 17、Spring Boot、Spring JDBC。账号、错题、统计、豆包及邮件接口 |
| [database](database/) | [MySQL 8 表结构](database/schema.sql)、Windows 本机数据库启动和服务检查 |
| [wrong-notebook-main](wrong-notebook-main/) | 保留迁移前的 Next.js、Prisma 代码和原有扩展页面，启动新版无需在此目录安装依赖 |

## 在 Windows 上启动

准备 JDK 17、Maven 3.9、Node.js 22.12 或更新版本、MySQL 8、Microsoft Edge。命令行应能找到 `java`、`mvn`、`node` 和 `npm`。首次构建需要下载依赖。选择下面任一数据库方式。

- **项目独立实例**。设置 `MYSQL_HOME` 为 MySQL 安装目录，例如 `D:\mysql`，其中应包含 `bin\mysqld.exe`。默认路径也是 `D:\mysql`。首次启动保留 `backend/.env` 不存在的状态。启动器会在本机 `127.0.0.1:3316` 启动独立实例，创建 `wengu` 数据库和应用账号，生成 `backend/.env`。现有 3306 服务可继续使用。
- **已有数据库**。先建立独立空库 `CREATE DATABASE wengu CHARACTER SET utf8mb4`，给该库的应用账号授予 `SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, REFERENCES`。将 [backend/.env.example](backend/.env.example) 复制为 `backend/.env`，填写 `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD`。使用已有 MySQL 时，去掉 `WENGU_LOCAL_INSTANCE=true` 并自行启动数据库服务。

双击 [start.cmd](start.cmd)。若没有 JAR，脚本会先调用 [build.cmd](build.cmd) 安装锁定版本的依赖、准备中英文识别资源、做类型检查并构建前后端。Spring Boot 启动时会自动执行建表脚本。健康检查通过后，Edge 会打开首页。新数据库请先注册，迁移后的账号可沿用原密码。

保持启动窗口运行，按 `Ctrl+C` 停止网页服务。重复运行脚本会打开已就绪的页面。修改源码后请先停止网页服务，运行 `.\build.cmd`，再运行 `.\start.cmd`；服务仍在运行时 `build.cmd` 会直接提示先停止，避免旧的 jar 被占用。若页面仍显示旧界面，按 `Ctrl+F5` 强制刷新一次。后端让浏览器对前端文件重新验证，`start.cmd` 打开的地址也附带查询参数，避免继续使用旧的首页缓存。若浏览器打不开，可访问 [健康检查](http://localhost:3116/api/health) 或运行 `.\start.cmd --check`。退出码 0 表示应用和 MySQL 已就绪，1 表示尚未就绪，2 表示端口上的服务不匹配。

独立实例的数据在 `%LOCALAPPDATA%\WenguStudy\data`，日志在同目录的上一级 `mysql.log`。关闭网页服务后独立数据库仍会运行。妥善保管本地 `backend/.env` 和 `%LOCALAPPDATA%\WenguStudy\admin.local`，请勿把它们、个人记录或数据库文件提交到 Git。重拉仓库时请恢复本机原配置，避免重复初始化。需要关闭独立实例时，用对应实例的管理员凭据执行 `mysqladmin --no-defaults -h 127.0.0.1 -P 3316 -u root -p shutdown`。

## 功能与入口

| 页面 | 地址 | 操作 |
| --- | --- | --- |
| 账号 | `/#/login` | 登录、注册、记住邮箱、邮件重置密码 |
| 今天 | `/#/` | 用左右方向键或箭头预览所有待复习题，选择当前题开始或续练。支持拍照、手动输题、直接录入、继续草稿和查看最近错题 |
| 错题本 | `/#/notebooks` | 按学科、掌握情况、关键词、错因和日期筛选。切换排序、列表或卡片，打开详情后编辑、标记掌握或删除 |
| 题目详情 | `/#/notes/:id` | 看解析、找小温追问、采纳建议。确认入本前可改写、清空、恢复解析 |
| 统计 | `/#/stats` | 选择收录日期，查看掌握率、趋势、学科、错因和知识点，按小温建议开始专项复习 |
| 专项复习 | `/#/review/:round` | 独立作答、对照答案、逐题自评、续练、查看本轮报告和再练 |
| 个人设置 | `/#/profile` | 资料、改密、主题、中英文切换、AI 授权、导出错题、对话与复习记录 JSON |

首页直接录入可从空表单开始。解析后先保存为草稿，确认后才进入错题本和统计。编辑使用版本号防止覆盖另一窗口里更新的内容。

桌面版错题本按学科自动生成书架。鼠标悬停或用 Tab 聚焦时，封面抬起，内页展开。点击封面可以筛选该科，再点一次取消，其他筛选条件保留。点击封面左下角的滚筒可换色，按 Esc 关闭色板。配色按账号保存在当前浏览器，清除站点数据后恢复默认。系统开启“减少动态效果”时，书本保持静止。

点击右下角小温「AI 助手」展开右侧对话栏。桌面宽度超过 960 px 时，主页面让出空间，可边看题边问。关闭按钮或 Esc 收起对话，原页面恢复宽度。今天页、题目详情和复习页关联当前题目，错题本默认关联当前列表首题。未配置模型时，助手会标明本地模式。

### 从识题到录入

1. 在首页选择“拍照识题”，可拖入图片、粘贴截图、上传文件或使用设备相机。可先裁剪、旋转，再对照图片修改识别结果。识别失败时可点“手动校对”。相机入口取决于浏览器与设备支持。
2. 选择“手动输题”可预览简单方程和用 `$...$` 包围的公式。点击“填入例题”即可体验本地方程练习。也可点“改为手动填写”，把当前题干、图片和作答带入录入表单。
3. 在解析页对照原题、作答、正确答案和分步解析。通过“继续追问”找小温换解法、解释步骤、分析错因、出同类题或验算。豆包答疑支持流式接收、逐字显示，完整公式一起排版。本地模式或单次返回的答案也按字显示。收到完整回复后可点击“显示全文”跳过，只有完整且已保存的建议可以采纳。
4. 勾选想采纳的思路、答案或错因。草稿可直接更新，已入本的题目会先打开编辑表单，确认保存后才覆盖原内容。过期建议仍可阅读。
5. 在“录入错题本”中确认学科和题目，按需修改错因、订正内容和知识点。清空后可恢复原有解析。关闭或跳转前会提醒放弃未保存的修改。

插画下方的「今日录入」「待复习」「掌握率」分别打开当天新增、全部未掌握和学习统计。掌握率按已掌握题数除以全部收录题数计算。「最近录入」展示最新 5 道已保存的错题。

学科书架显示各学科的全部收录数，筛选后的结果数量显示在列表上方。点选书架后录入新题会预选该学科。搜索框右侧可展开错因和日期筛选。桌面端每页 6 条，支持列表和卡片两种视图并记住选择。手机端每页 5 条，使用紧凑列表。

`GET /api/notes` 支持 `status=review`、`status=mastered`、`order=newest` 和 `order=oldest`。返回的 `total` 为筛选结果总数，`reviewTotal` 为其中待复习的题数，`overview` 为当前账号的全量汇总，不受筛选和分页影响。今日收录按北京时间计算，所有汇总均排除草稿。该接口使用现有的 `notes` 表，升级时无需手工迁移数据库。

### 桌面侧栏

在「今天」「错题本」「学习统计」上短暂停留即可预览快捷入口。点击主项直接跳转，点击右侧箭头固定菜单，再点箭头、点击外部或按 Esc 收起。键盘选中主项时按 → 进入菜单，用 Tab 选择，按 ← 返回。折叠模式可悬停图标或按 → 展开。复习作答过程中仅响应主动展开，避免挡住答题区。

「今天」的复习按钮跟随首页当前预览题。「错题本」保留未完成轮次的原题，还可直接查看待复习、已掌握和今日录入的列表。「学习统计」显示全本掌握率，并提供分时段和学科入口。悬停复用页面获取的汇总与复习预览，不写入复习记录。关闭首页插画动效或打开系统减少动效选项后，侧栏也可直接切换。

### 学习统计和专项复习

- 首页调用 `GET /api/notes?limit=5&preview=review` 读取推荐题和进度。左右切题时按需请求 `GET /api/notes?status=review&first=推荐题ID&page=1&limit=24`，推荐题排在最前面，其余待复习题按录入时间从新到旧排列。预览不附带答案，也不创建复习记录。
- 点击复习时，`POST /api/reviews/today?first=当前题ID` 会从当前显示的题开始。新一轮最多 10 题。有未完成的轮次时，首题可继续旧进度，选择别题则创建单题练习。完成后可接回原轮次，已经掌握的题将跳过。翻题页码按全部未掌握的题计算，可能大于本轮总数。

- 打开[学习统计](http://localhost:3116/#/stats)，选择近 7 天、近 30 天或自定义收录日期。掌握率按这段时间入本的题中当前已完全掌握的比例计算。图表、学科进度和高频知识点均可跳转到对应错题。草稿不参与统计。
- 小温根据所选日期内尚未掌握的题目，优先推荐重复的知识点，再考虑重复的具体错因，最后按学科推荐。此处使用本地规则，无需配置模型。点“查看相关错题”可先核对范围，也可以直接点“开始专项复习”。
- 也可从错题本自行筛选后点“专项复习”。每轮最多 10 道，今天练过的题排在后面，同组先练掌握程度低的题，再按未练过或距上次练习较久的顺序排列。
- 在网页上输入作答或写在纸上，点“查看答案”后自行选择“仍不会”“基本掌握”或“完全掌握”。前两档都算待复习。每次自评都会保存本次作答和进度，不会改写原题答案。未提交的文字不会跨刷新保存。
- 可在统计页继续最近未完成的一轮。完成后可从报告查看各题、返回错题详情或再练仍未掌握的题。删除错题会同步删除该题的复习记录。

Spring Boot 启动时根据 [schema.sql](database/schema.sql) 自动创建 `review_records`。每轮每题一行，只有提交自评后才计入复习次数。每次提交都检查登录用户、题目版本和当前题序，掌握程度与复习记录在同一事务中写入。重复提交相同自评不会增加次数。

| 接口 | 用途 |
| --- | --- |
| `GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` | 在原统计数据上返回推荐范围 `focus` 和最近未完成的复习轮次 `resume` |
| `POST /api/reviews` | 按错题本筛选参数生成待复习题单。传入 `retry` 可限定在某轮仍未掌握的题目 |
| `GET /api/reviews/{round}` | 加载当前题和已完成的自评，全部完成后显示报告 |
| `POST /api/reviews/{round}/grade` | 提交 `noteId`、`version`、`answerText` 和 `rating`（0、1 或 2）|

### 桌面界面与动效

[AppShell](frontend/src/components/AppShell.vue) 统一管理登录后的左侧导航、工具栏和正文。桌面侧栏展开宽 224 像素，收起宽 72 像素，浏览器会记住选择。

- 侧栏提供今天、错题本、学习统计、各学科与个人管理。学科数量按已保存的题统计，掌握状态可在错题本内筛选。
- 按 `Ctrl+K`、`⌘K` 或在输入框外按 `/` 打开全局搜索。用上下方向键选题，按回车打开选中题目，未选中时查看全部结果。按 `Esc` 关闭。错题本内的搜索框只搜索当前筛选范围。
- 侧栏「＋ 录入错题」提供拍照识题、手动输题和直接录入。按学科筛选后直接录入会预选当前学科。
- 删除、清空和放弃未保存的输入都需在站内确认。关闭或刷新整个标签页时仍由浏览器提示。系统启用减少动态效果时，界面会停用过渡动画。

今天页的[书本模型](frontend/src/components/bookScene.ts)按需加载 Three.js，切题时只翻页，保留场景和镜头。背景[拼贴](frontend/src/components/Collage.vue)与书页分别采用两种强度的细颗粒。右下角暂停键可以停下整幅插画，浏览器记住偏好。系统减少动态效果或 WebGL 2 不可用时展示同一场景的预渲染书本，复习功能仍可用。

颜色、间距和圆角在 [theme.css](frontend/src/styles/theme.css) 定义，通用表单、按钮和弹窗样式在 [app.css](frontend/src/app.css)。液态玻璃表面、环境色和主题圆形展开在 [glass.css](frontend/src/styles/glass.css)，跟随指针的光斑在 [glass.ts](frontend/src/glass.ts)；不支持 View Transitions 或开启减少动态效果时自动回退为普通切换。[布局状态](frontend/src/stores/layout.ts) 使用 Pinia 管理。登录后的主题保存在账号中，可以到个人设置选择跟随系统。登录页的深浅模式只保存在本机浏览器中。

界面字体为 HarmonyOS Sans SC，随项目放在 [frontend/src/assets/fonts](frontend/src/assets/fonts)，包含 Regular、Medium、Bold 三个字重及许可证文件，由 [fonts.css](frontend/src/styles/fonts.css) 声明并作为 `--font` 的首选字体；公式仍使用 KaTeX 自带字体。

按钮、标签和登录页“记住邮箱”复选框使用 [TDesign Vue Next](https://tdesign.tencent.com/vue-next/)，[tdesign.css](frontend/src/styles/tdesign.css) 把它的设计变量映射到本项目的石墨色、玻璃和 HarmonyOS 字体，页面结构与原有配色保持不变；输入框、弹窗、下拉框和导航没有整体替换，保留原有的原生表单语义。

## 豆包与邮件

- 未填写 `VOLCENGINE_API_KEY` 时，中英文印刷题使用浏览器本地 OCR。可练习有整数解的部分一元一次、二次方程，例如 `2x + 8 = 20` 或 `x² - 5x + 6 = 0`。其他题目可以手动保存。开放式分析和自由追问需要模型服务。
- 在 `backend/.env` 中填写火山方舟的 `VOLCENGINE_API_KEY` 和已开通、支持图文的 `VOLCENGINE_MODEL`，重启后端。前端只调用本站的 `/api/tutor`。经用户同意后，[DoubaoClient](backend/src/main/java/cn/wengu/DoubaoClient.java) 通过方舟 Chat Completions API 发送题目及相关图片或对话。密钥只存放在服务端。请核对模型分析后再保存。
- 真实邮件需填写 `SMTP_HOST`、`SMTP_PORT`、`SMTP_USERNAME`、`SMTP_PASSWORD`、`MAIL_FROM` 与 `APP_URL`。默认使用 465 端口和 SSL。使用 STARTTLS 时设置 `SMTP_SSL=false` 和 `SMTP_STARTTLS=true`。链接 15 分钟内有效，成功重置后失效。
- Spring Boot 从仓库根目录或 `backend` 工作目录加载配置。此处的 `.env` 使用 Java Properties 语法，值无需引号，反斜线应转义。不要把密钥放进前端变量。

## 开发与测试

在仓库根目录构建并启动 MySQL 后，可在两个终端分别运行以下命令。先停止占用 3116 的打包版。

```powershell
mvn -f backend/pom.xml spring-boot:run
```

```powershell
Set-Location frontend
npm ci
npm run dev
```

Vue 开发服务器为 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)，`/api` 代理到后端。打包版由 Spring Boot 从 `backend/target/wengu.jar` 同时提供静态资源与 API。

- `mvn -f backend/pom.xml test` 运行方程与模型接口单元测试，模型响应由本地模拟。
- `mvn -f backend/pom.xml "-Dtest=*Test,*IT" test` 增加真实 MySQL 集成测试。使用测试库，测试业务写入通过事务回滚，邮件发送使用模拟服务。
- 在 `frontend` 执行 `npm run test:e2e -- e2e/desktop.spec.ts`，用 Edge 检查跨页选题、连续切换、助手上下文、暂停、WebGL 降级和常见电脑分辨率。
- 在 `frontend` 执行 `npm run test:e2e -- e2e/layout.spec.ts e2e/sidebar.spec.ts`，使用 Edge 单独检查登录入口、导航悬停与快捷入口、搜索、新建、复习、学科筛选、分页、主题和移动端布局。这组用例模拟 API，无需测试账号。默认地址是 `http://localhost:3116`，可通过 `WENGU_TEST_URL` 指向已启动的前端开发服务器。
- 在 `frontend` 执行 `npm run test:e2e -- e2e/study.spec.ts`，使用模拟响应检查图片拖入、粘贴、旋转裁剪、校对、公式预览、分项采纳、旧建议、恢复原文和未保存提醒，无需测试账号或模型密钥。
- 运行中的本地服务保持未配模型且测试账号使用简体中文。为独立测试账号设置环境变量 `WENGU_TEST_EMAIL` 和 `WENGU_TEST_PASSWORD` 后，在 `frontend` 执行 `npm run test:e2e`。Playwright 使用 Edge 检查图片识别、解析、追问、入本、编辑、统计、专项复习和退出，成功后删除本次新增的测试题。

## 一次性导入旧学生数据

只在需要迁移时操作。先备份原库，停止旧版写入，确认目标 MySQL 为空且尚未注册新账号。构建完成、MySQL 已启动后，从仓库根目录执行以下命令。

```powershell
java "-Dfile.encoding=UTF-8" -jar backend/target/wengu.jar --spring.main.web-application-type=none --wengu.import-sqlite=wrong-notebook-main/prisma/dev.db
```

[导入器](backend/src/main/java/cn/wengu/LegacyImport.java) 以只读方式打开旧版学生库，将账号、题目、内嵌原图、知识点、掌握状态、待确认草稿和相关对话写入 MySQL。外部图片链接需先转为内嵌图片。写入异常会回滚，成功记录在 `legacy_imports` 中，重复运行会跳过。常规运行无需旧数据库。旧版管理、打印、专项练习等扩展模块仍留在原目录。
