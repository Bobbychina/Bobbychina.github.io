# 2026-12-16 主站发布边界

首页与 /hosted/ 共用 tools/build-pages.mjs 中的 hosted 清单。项目主页必须存在。
/games/tank-arena/ 整段由 bobbycn-site-backend 的 services/tank-arena 容器提供。
主站仅持有游戏卡、截图与入口，旧静态候选可在 e6d06fa 查看。禁止把静态候选覆盖回生产。
变更公共脚本后执行 node tools/build-pages.mjs 与 node tools/sync-auth-shell.mjs --write。
浏览器验收 node --test tools/games-auth.test.mjs，使用 PLAYWRIGHT_MODULE 与 BROWSER_EXE 指向已有运行环境。
发布失败时核对主站版本和容器服务，分别恢复，禁止全量覆盖 Nginx 或赛季卷。
