# bobbychina.github.io

这是 [bobbycn.cc](https://bobbycn.cc/) 主站和[游戏厅](https://bobbycn.cc/games/)的静态源码。`main` 分支的 [.github/workflows/deploy.yml](.github/workflows/deploy.yml) 构建主站发布包。独立写作台、博客产物、用户上传和站点 API 分别维护。

改游戏展示、公共导航、登录显示或发布流程前，请看[维护指南](docs/maintenance.md)。[GitHub Pages](https://bobbychina.github.io/) 可用作静态阅读入口。云功能依赖主站服务，具体连接方式见 `games/auth-config.js`。

## 结构

| 路径 | 说明 |
|---|---|
| `index.html` | 主页（项目 / 游戏厅 / 关于），复用公共样式、导航与站点会话 |
| `catalog/*.json` | 每款游戏的入口、截图、更新日期、翻译键和接入设置 |
| `games/index.html` | 游戏厅静态入口，游戏目录和卡片由 `tools/build-pages.mjs` 生成 |
| `games/hall-account.js` | 游戏厅授权、旧账号关联和历史存档面板 |
| `games/alan/index.html` | 墨狂网页动作游戏，游戏厅入口为 `/games/alan/` |
| `games/math-inspiration/index.html` | 数学灵感：公理纪元；从 `Games/afkGame/dist/index.html` 同步的自包含发布版本，本地存档，不接游戏厅云存档 |
| `i18n/i18n.js` | 多语言引擎：按语言同步载入词典、替换 `data-i18n`、生成语言切换器 |
| `i18n/zh-CN.js`、`i18n/zh-TW.js`、`i18n/en.js` | 简中、繁中、英文词典 |
| `tools/i18n-check.mjs` | i18n 自检：词典键 ↔ 页面实际用键是否对齐 |
| `games/zombie-survival/index.html` | 游戏本体，**由游戏仓库构建后同步过来**（`zombie-survival/tools/sync-site.mjs`），别手改 |
| `games/account.js` | 共享账号与存档客户端。由游戏项目打包为经典脚本，按 [维护指南](docs/maintenance.md) 同步并校验摘要 |
| `games/auth-config.js` | 云后端地址与 GitHub OAuth client_id |
| `games/oauth-callback.html` | OAuth 回调页 |
| `beta-notice.js` | 全站 BETA 声明条 + 手机端未适配提醒 + 第一方匿名访问计数 |
| `chat/index.html` | 站内私线（2026-10-27）：站主与受邀账号（`role=subadmin`）的两人对话页 |
| `assets/chat.css`、`assets/chat.js` | 私线的样式与交互：发文本/文件/链接、内置 emoji、SSE 实时、手机自适应 |
| `tools/site-probe.mjs` | 站点自检：公开文案、外链、横向滚动、移动视口 |
| `tools/site-beta-probe.mjs` | BETA 条与手机提醒的 DOM 自检（含截图） |

## 多语言（i18n）

网站页面、管理后台、账号与存档面板支持 `简体 / 繁體 / EN`。可用 `?lang=en` 或 `?lang=zh-TW` 直达，
选择记在 localStorage；首次访问按浏览器语言判断，`zh-HK`、`zh-Hant` 等归入繁中。文章正文、标题、摘要、标签和用户输入保留原文。
系统邮件与 OAuth 同意页也支持三种语言。游戏内部玩法、剧情、道具和交易界面不属于此次翻译范围。

页面里怎么标注：

```html
<h1 data-i18n="home.h1">默认文案</h1>                    <!-- textContent -->
<p  data-i18n-html="home.about.p1">默认文案</p>          <!-- 允许词条里带 <b>/<a> -->
<meta name="description" data-i18n-attr="content:meta.desc">
<span data-i18n-switch></span>                           <!-- 语言切换器落点 -->
```

运行时拼的 HTML（账号面板、彩蛋面板等）用 `I18N.t('games.login.title')` 取词；语言切换后需要重画的动态内容用
`I18N.onChange(render)` 订阅。查不到的键会原样显示并在控制台警告一次，方便发现漏词条。

**加一种语言（两步）：**

1. 复制 `i18n/en.js` 为 `i18n/<code>.js`，改 `I18N.define('<code>', {…})` 的值；
2. 在 `i18n/i18n.js` 顶部的 `LANGS` 数组里加一行 `{ code:'<code>', label:'显示名', tag:'<html lang 值>' }`。

然后 `node tools/i18n-check.mjs` 自检（缺词条、三种语言的键或插值参数不一致、繁中 emoji 损坏时退出码为 1）。

动态标签可用 `I18N.bind(element, 'textContent', () => I18N.t(key))`；日期和数字分别用 `I18N.date` 与 `I18N.number`。
`I18N.onChange(render)` 返回取消订阅函数。账号弹窗切换语言会保留输入，不要求重新登录。
验收范围、源文件与命令见 [国际化说明](docs/i18n.md)。

## 站内私线（`/chat/`，2026-10-27）

只对两类人开放：**站主本人**与**受邀账号**（身份表 `role=subadmin`，当前只有 `tina`）。页面地址不保密，
门在服务端：`/api/chat/access` 与每个读写端点都会裁决，其它账号看到的是「这条线不通」。

- 能力：发文本、发文件（≤20MB，图片内联预览、其它给下载卡）、发链接（带说明）、内置 emoji（常用/表情/手势/物件）；
  已读回执、对方在线状态、时间分隔、历史分页。
- 实时：上行全 REST，下行 SSE（`/api/chat/stream`，零第三方脚本）；SSE 断了自动退回 5 秒轮询。
- 入口：登录后若你是站主或受邀账号，顶栏会多一个「对话」；账号页也会出现「私线」卡片。
- 私线由独立站点后端的 `src/modules/chat/` 提供，部署与版本核对见该后端的 README。
- 文案三语齐全，改完跑 `node tools/i18n-check.mjs`。

## 反馈

在游戏厅打开「问题反馈」就能报错或提建议。从游戏详情打开时，页面会选好对应的游戏。玩家无需账号，勾选同意并通过人机验证后，网站会把内容发布到[公开反馈列表](https://github.com/Bobbychina/Bobbychina.github.io/issues)。请勿填写个人信息、口令或存档密钥。

也可以直接到 [GitHub](https://github.com/Bobbychina/Bobbychina.github.io/issues) 提交。丧尸末日生存的开发问题仍可在[游戏仓库](https://github.com/Bobbychina/zombie-survival/issues)跟进。

## 当前状态

整站是 **BETA**（页面顶部那条横条就是它）：还在开发中，不代表最终品质。
已知情况：

- **手机端做了基础适配**（按钮 ≥44px、字号下限、无横向滚动），但游戏仍以键鼠为设计目标，地图操作和快捷键在手机上不如电脑顺手；手机上会弹一条提醒。
- 访问计数使用本站 Worker。游戏反馈等需要人机验证的页面会加载 Cloudflare Turnstile。
- 当前站点账号与云存档入口按 `games/auth-config.js` 的 `site` 配置连接主站 API。仓库保留部分历史 Worker 路线；不要把旧额度提示当成现有后端架构或套餐承诺。

## 许可

[PolyForm Noncommercial License 1.0.0](LICENSE)：源码可以随便读、改、分享、拿去玩或做视频/教学，**但不能用于任何商业用途**。

## 本地预览

账号库的修改入口、游戏同步步骤、网站发布与恢复命令见[维护指南](docs/maintenance.md)。

从本仓库根目录启动静态预览（不要用 `file://` 测试账号流程）：

```powershell
python -m http.server 5180 --bind 127.0.0.1
```

打开 `http://127.0.0.1:5180/`，先检查主页、游戏厅与语言切换。静态服务器不会实现 `/api`；本地登录和云存档需要按 `games/auth-config.js` 的开发说明连接真实后端。页面能打开不等于认证链路已通过。

2026-10-22 已静态核对当前配置与词典脚本，未重新登录、部署或测试生产 API。练习新增一个词条时，同步三份词典，运行 `node tools/i18n-check.mjs`，然后切换三种语言确认动态内容也更新。新增语言还需检查后端邮件及同意页支持，不能只修改前端 `LANGS` 就声称全站支持。

## macOS 访问（2026-10-10）

主站已取消平台拦截。保留空的 mac-block.js 以兼容旧页面，尚未在真实 Mac 上验证全部游戏。

## GitHub Pages 静态镜像

只从 `codex/pages-mirror` 分支的 `docs/` 发布镜像。Cloudflare Pages 已停止维护，残留旧项目的页面不再同步，不能用于判断文章是否已撤回。主站的 CDN、域名和独立 Worker 继续使用。

用 `tools/export-mirror.py` 导出受审的公开静态目录，解包后运行 `node tools/build-mirrors.mjs <输入> <新目录>`。再运行 `node tools/verify-mirror.mjs <新目录>` 和 `node tools/mirror-smoke.mjs <新目录> <测试输出>`。构建与校验均不发布。使用新目录可避免旧正文与图片残留。

读者打开旧文章地址会前往主站。旧 RSS 只保留一条更换订阅地址的提示。回退游戏时也必须保留这一策略，禁止直接复原带有文章的旧镜像快照。
