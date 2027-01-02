# 主站维护指南

## 修改游戏厅

以 `catalog/racing3d.json` 为例。`id` 对应公开锚点，`order` 决定排序。`actions` 保留每个游戏原有的入口，显示名称和目录名称可以不同。`shots` 每张图都需要原图与 `-small.webp` 缩略图。`feature` 控制顶部推荐位。

`updates` 按日期从新到旧排列。新增日期时，在 `i18n/zh-CN.js`、`i18n/zh-TW.js`、`i18n/en.js` 补齐 `games.changes.<id>.<日期>.title` 和 `.text`。翻译键相同，正文分别填写。

游戏卡的 `play` 同时生成首页提示和游戏厅筛选条件。用 `access` 区分免登录、游客挑战、本站账号和区服登录。核实操作后再填写 `input`，`basic` 表示基础触屏适配。双人入口写入 `pair`。首页和游戏厅不另养一份游戏清单。改动后在主站运行 `node tools/shelf-browser.cjs` 及 `node tools/mobile-games.cjs`，核对交叉筛选、返回位置和开局按钮。

配置了 `shell` 的在线游戏才会同步站点授权脚本。`saves` 控制云存档脚本，`leaderboard` 记录排行榜能力，具体榜单逻辑归游戏维护。`vampire-survivors` 使用本地记录，保留登录和排行榜。`legacyMigration` 唯一指向 `zombie-survival`，这里的旧存档不能自动挪到其他游戏。

在主站根目录使用 Node 20 或更高版本运行

```sh
node tools/build-pages.mjs
node tools/sync-auth-shell.mjs --write
```

生成器替换 11 个入口中的公共导航、游戏厅卡片、反馈选项和共享脚本、样式的版本号。其余页面布局、每款游戏自己的代码和离线文件保留。需要同时更新博客模板时，在第一条命令后加 `--blog=../bobbychina-blog`。发布博客还需独立构建，模板本身不依赖主站工作区。

### 赛车排行榜同步

独立版的 `src/75_online.js` 管理读榜、赛道、成绩上传和回执。重新导入前核对该文件与站点 `games/racing3d/index.html` 中的同名段落。站点只把当前赛道成功返回的空数组显示为空榜。读榜失败时保留登录表单，关榜应清掉 `#board`，赛后重试应重新上传当前局成绩。

`tools/site-shell.mjs` 在同步前拒绝缺少此逻辑的旧构建。合并时保留各版的赛道编号和物理版本规则。在主站用 `node tools/racing-board.cjs` 验证当前页面。也可带上经站点同步处理的候选 HTML 路径，在覆盖之前使用相同的隔离浏览器测试。测试只用模拟成绩，不连接正式榜单。

### 游戏反馈

`/games/feedback/` 默认选中游戏厅。详情入口使用 `?game=<id>`，由目录统一生成。新增游戏时，在发布前同步更新反馈服务的游戏 ID 允许列表。页面文案在 `games/feedback.js`，随站点语言切换。不要在前端或静态包中配置 GitHub 凭据。

先启用独立服务的同源 `POST /api/games/feedback`，再发布静态页面。写入目标固定为 `Bobbychina/Bobbychina.github.io` 的公开 Issues。用同一份草稿重试会保留随机编号，确认成功后点击「再写一条」会换编号。结果不确定时先查看公开列表，刷新或重新打开页面会丢失草稿及编号。

配置好已有的 `PLAYWRIGHT_MODULE` 与 `BROWSER_EXE` 后运行 `node --test tools/feedback-browser.test.mjs`。默认在浏览器中拦截所有请求。测试可选的 `FEEDBACK_TEST_PORT` 只用于本机模拟了 GitHub 和验证码的测试进程。回退页面不会删除已发出的 Issue。

## 游戏源码和共享账号库

| 要改什么 | 修改入口 | 如何更新 |
|---|---|---|
| 共享账号与旧存档 | 游戏项目的 `src/account/` 模块 | 审查后显式更新主站副本与摘要 |
| 游戏界面和加密接入 | 游戏项目的 `src/v4/account-ui.ts` 和 `src/v4/account-vault.ts` | 构建游戏，再同步对应页面 |
| 游戏厅登录和存档面板 | 主站的 `games/hall-account.js` | 生成公共页面 |
| 站点授权与云存档 SDK | 主站的 `games/site-auth.js` 和 `games/site-saves.js` | 生成公共页面并刷新在线游戏脚本版本 |
| 版本校验与存储服务 | 独立后端的 `src/modules/game-saves/` | 在后端工作区独立构建、验证和发布 |

三个在线游戏各引用一次 `/games/account.js`。主站用 `tools/account-source.sha256` 记录审查过的账号库摘要，忽略 CRLF 与 LF 的差别。日常检查和 CI 不需要相邻的游戏仓库。单游戏同步不会替换共享脚本。

账号库来自游戏项目的 ES 模块。入口 `src/account/account.js` 组装一个供所有调用方使用的 `window.DSHAccount`，游戏会在同一个对象上接入加密读写。通过游戏项目锁定的 Rollup 生成单个经典脚本。主站只接受可作为普通脚本加载的构建产物。

修改共享库后，在主站根目录执行下列 PowerShell 命令。差异检查发现变化会返回 1。先确认没有漏掉主站原有修改，再更新共享脚本与摘要。

```powershell
$game = '../Games/zombieSurvival'
npm.cmd --prefix $game run build:account
$source = "$game/.runtime/account.js"
git diff --no-index --ignore-space-at-eol -- games/account.js $source
node tools/sync-auth-shell.mjs --account-source=$source --update-account --write
node tools/build-pages.mjs --blog=../bobbychina-blog
node tools/sync-auth-shell.mjs --write --account-source=$source
node tools/sync-auth-shell.mjs --account-source=$source
```

如果主站副本已有独立改动，工具会拒绝覆盖。先在源文件合并，核对两份内容后再同步。两份内容已经一致但摘要尚未更新时，重复执行更新命令即可。将共享库、摘要、引用它的生成页和工具一起纳入主站版本。

丧尸生存单文件包含带 `data-zsv-account` 标记的完整账号库。同步工具只认 `docs/index.html`，会先检查标记、内容和主站版本，再把内联库替换成外部脚本。旧版单文件、重复标记、缺少发布源或工作区不明确时停止。可按以下步骤从主站根目录检查。

```powershell
$env:DSH_PAGES_REPO = $PWD.Path
node ../Games/zombieSurvival/tools/sync-site.mjs --check
```

更新离线版时，进入游戏项目运行 `npm run build`，它会更新 `dist/index.html`、`docs/index.html` 和根目录单文件。核对后执行 `node tools/sync-site.mjs` 更新目标主站。更新在线共享库本身无需重新构建其他游戏。修改翻译后运行页面生成命令，再用带 `--write` 的接入同步命令刷新游戏的字典版本。

## 登录和回归检查

站点登录由 `assets/site.js` 的 `SiteSession.ready` 读取。`SiteAuth.status('bobbycn-games')` 单独表示游戏厅授权。`DSHAccount` 负责原有账号和存档。站点身份与游戏身份不匹配时禁止自动关联和显示旧存档。维护这些路径时要分别模拟访客、仅登录站点、其他游戏授权、游戏厅已授权、服务错误和退出。

```sh
node tools/build-pages.mjs --check
node tools/sync-auth-shell.mjs
node tools/i18n-check.mjs
node --test tools/catalog.test.mjs tools/i18n.test.mjs tools/site-sdk.test.mjs tools/mac-access.test.mjs tools/save-flow.test.mjs tools/legacy-sync.test.mjs tools/account-session.test.mjs tools/sync-account.test.mjs
python3 -B tools/test_portal_release.py
```

已有 Playwright 和 Chromium 时，通过 `PLAYWRIGHT_MODULE` 和 `BROWSER_EXE` 指定本机路径，运行 `node --test tools/games-auth.test.mjs`。默认使用模拟账号与本地文件，保留 `AUTH_LIVE` 为空。博客模板用 `node tools/build-pages.mjs --blog=../bobbychina-blog --check` 另行核对。

### 旧账号的操作范围

登录与切换、改密、恢复、第三方授权和注销以发起时的会话为准。删除面板会显示旧游戏厅账号名，并区分仅本机和旧服务器两种范围。仅本机删除需要明确看到并确认这个范围。旧服务器必须明确返回成功，客户端才会继续清理本地资料。请求期间有新进度、切号或本机写入失败时，先查看本机保留的进度，再核对服务器结果。站点身份、站点云存档和第三方云盘文件不属于这项操作。

### 历史存档

- 站点云存档列表会连同账号、应用、游戏与每个槽位的摘要一起保存。读取失败时显示重试，禁止用空列表代替。旧版 API 缺少条件写入能力时，面板保留列表，只开放查看。
- 迁移会比较同名进度的时间。仅当本地时间明确较新时才尝试替换，提交时附带列表返回的摘要。新槽位使用 `missing`。遇到冲突时停止剩余操作，已成功的槽位仍会保留。重新读取后可以继续。
- 删除前显示存储位置和槽位，取消不会发送请求。站点存档在服务端校验内容摘要。旧云盘沿用原有接口，只能核对账号、存储位置和槽位。两种存储都不会在点击之后自动切换到另一处执行删除。

### 旧版云端同步

旧 Worker、GitHub Gist 与 OneDrive 共用同一套同步流程。只在成功写入后记录槽位。查不到可靠列表、登录身份变化、下载期间本机进度变化或云端发生冲突时停止，并保留已成功的部分。旧 Worker 按列表时间检查 `expectUpdatedAt`，其 KV 读写仍然分步进行。旧云盘不提供站点数据库的原子条件写入。OneDrive 列表被分页截断时会拒绝自动同步，避免拿不完整的列表决定覆盖。

`noServer: true` 用于本地缓存、加密和下载回写，禁止自动上传。丧尸生存的上传操作先确认旧存储已写入，再尝试在已关联的站点账号中保存一份带版本检查的副本。界面显示的来源指实际读取或写入的存储。站点副本失败不会抹掉已成功的旧存储记录。旧版密文无法在当前设备解开时保留本地进度。

### 丧尸生存的两份本地进度

主档和账号槽各有密钥。加密代码在游戏项目 `src/v4/` 下。密钥读取和旧版迁移由 `vault-keys.ts` 处理，`vault-store.ts` 负责 IndexedDB 事务。主档提交前由 `primary-slot.ts` 核对版本和原件，账号槽由 `account-vault.ts` 处理。预读失败时保留原件，切勿用正在游玩的进度重建不可读账号槽。

在游戏项目执行 `npm run build` 后，配置已有的 Playwright 和 Chromium，运行 `npm run test:vault`。检查旧档升级时使用隔离浏览器。旧构建可能在刷新时重新生成账号密钥，切勿在真实存档所在的浏览器存储区验证旧版本。密钥已经丢失的旧密文无法靠更新代码恢复。

## 核对后端版本

后端位于独立的私有 Git 仓库。在该目录运行 `git rev-parse HEAD`、`node scripts/build.cjs --id` 和 `npm run build:verify`。前一项是仓库提交，后两项对应运行代码和编译结果。切换前核对后端挂载和代理，先更新后端，检查实际路由 `/api/health` 的 `service` 与 `sourceId`，再切换主站。缺少版本号时无法确认运行版本。主站静态文件清单只代表主站。

## 主站发布与恢复

`tools/portal_release.py` 使用 Python 3.9 或以上。打包使用 Git 文件清单，新增脚本、清单和生成的 HTML 应一起纳入版本控制。包内清单记录文件摘要，公开的 `/portal-version.json` 返回提交号。发布时先验证构建和源站文件，再从两个位置检查公开地址。

1. 服务器通过普通 DNS 与 HTTPS 访问公开域名。公开页面、接口和资源须返回经过 Cloudflare 的 200，并通过内容和版本检查。根目录的两份仓库文档只接受 404 或 410，检查原地址时不加版本参数，不保存响应正文。这里收到的任何验证页都会让任务失败。
2. GitHub 运行器使用同一个提交复查这些地址。两份文档在两个出口都必须明确返回 404 或 410。其余页面只有在第一步全部成功、提交号一致且运行器收到同时含 `cf-mitigated: challenge` 和 `cf-ray` 的 403 时，才记录为 Cloudflare 验证页警告。普通 403、其他错误状态、版本不符或内容异常均会失败。回退时还会复查源站路径，避免缓存的 404 掩盖文件再次出现。

在仓库根目录运行 `python3 tools/test_verify_public.py` 检查响应判定，运行 `python3 tools/test_portal_release.py` 检查发布及恢复。`python3 tools/test_deploy_flow.py` 用模拟传输运行发布脚本，需 Bash。

### 仓库文档边界

根目录的 README.md 和 CHANGELOG.md 只供仓库阅读。不要在公开说明里记录受邀账号、内部角色分配或服务器操作过程。公开协议 auth.md、许可证和其他独立站点文件保持原有归属。

安装前和签发验收回执前都会检查这两个路径。任何同名文件或链接都会阻止放行。普通发布不会主动删除未知文件。若源站已经没有这两个文件但公网仍可访问，应核对实际响应来源和缓存，再决定处理范围。

历史副本需单独审批。先核对在线版本、两个文件的归属及与已审查 Git 原件一致的 SHA-256。将同一受审提交的两个工具放在独立的受控目录，只在版本稳定时执行 `python3 -EB tools/archive_portal_docs.py <当前提交> --readme-sha256 <已核对摘要> --changelog-sha256 <已核对摘要>`。不要把待移文件现场计算的摘要直接作为批准值。命令与发布共用锁，先检查全部剩余原件，再逐个移动到同一文件系统的独立私有目录。遇到链接、登记冲突、内容变化或跨文件系统时停止。中断后先核对归档与剩余路径，再用相同参数续做。

迁移期间暂停发版。归档中断时，保留 `portal-docs.pending`，在同一版本用原审批摘要续做。新版发布器检测到该标记后会阻止版本切换和签发回执。旧发布器不认识这个标记，不可并行执行。遇到独立修改冲突时，保留两边原件并核查归属。归档不进入静态包，回退站点版本也不会重新公开文档。需取回文件时从私有目录核对摘要，恢复到非公开位置。

### 静态发布与回退

发布只处理静态路径白名单，保留 BLACKTOP 21 的公开回看。写作台、博客、媒体、开发工具和其余游戏评审资料不随主站包上传。首次部署不清理未知的历史文件。后续只移除上一次清单中已下线且摘要未改变的文件。与新包同名的旧文件会先备份，只替换内容发生变化的文件。Markdown 服务仅在其挂载的 HTML 文件被替换时重新绑定。每个文件单独替换，切换期间可能短暂读到不同版本的文件。

恢复时将 `tools/rollback-portal.sh` 与 `tools/portal_release.py` 保持在同一目录。在有权限的 Linux 主机上，无参数运行 `bash rollback-portal.sh` 只列出快照。指定时间戳将先备份当前文件，再恢复所选版本。`latest` 指最近一次可恢复备份，回滚后再次使用会回到刚才的状态。旧格式快照只按受管路径恢复，无法确认提交号时版本显示 `legacy`。空目录和残缺备份不作为自动回滚目标。定期核对快照占用与保留期。

如果发布进程被强制中断，可先运行 `bash rollback-portal.sh recover`，检查源站与公开版本后再决定是否需要手动回滚。下一次部署也会先检查中断记录。版本清单写入前中断会恢复安装前的文件，写入后中断只完成备份登记。同一提交重新发布也会获得单独的操作编号。发现独立改动时工具会停止并保留记录，先检查提示的文件、快照和当前内容，避免覆盖手工修复。进程退出后到恢复命令运行前，服务器可能暂时保留混合版本。

写作台、站点 API 和博客构建器需要各自的发布流程。不要将这些私有源码、线上数据或配置打入主站包。
