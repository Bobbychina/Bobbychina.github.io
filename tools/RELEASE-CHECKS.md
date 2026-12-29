# Deployment check receipts

The existing deploy job calls `record-checks` after both public checks. It runs under the existing portal lock, binds the commit to the Actions run and attempt, reads the active file hashes again and verifies the previous bundle before writing a private record under `portal-checks/<run>-<attempt>.json` in the snapshot directory. The record carries UTC check time, commit, deployment transaction, manifest SHA-256, file count, previous commit and rollback archive SHA-256. It never goes into the public static package.

This is historical proof of the checks at that instant. Always compare the active transaction as well. A later rollback, a lost SSH acknowledgement or a replacement release can leave an accurate historical record for a version that is no longer live. Repeating the same operation preserves the original timestamp. A mismatched record, missing snapshot or changed file stops confirmation. The existing guarded rollback only acts on its own still-intact transaction. Lost connectivity or cancellation may require an operator to inspect the active manifest and recover manually.

Feedback checks use GET only. The page, consent default, target, script and stylesheet must survive delivery. Only the runner may warn on an explicit Cloudflare challenge after a successful public origin-side probe. The public form must not be submitted as part of production checks.

For local validation run `python3 tools/test_portal_release.py`, `python3 tools/test_verify_public.py` and `python3 tools/test_deploy_flow.py`. The last test uses Bash and fake transports.

## 2026-12-27 · 编辑、游戏与资源回访

本地 L2，起点为已核对的主站 main `120748fd87a34e7bc5a7f7fb2dfe3ae0787ab9c7`。为避免用户反复定位，登录后回到原栏目，账号存档使用清单中的游戏地址。收藏和最近六项只在当前浏览器保存游戏 ID。首页以构建器现有的 latest.json 为准，文章页沿用公共资源清单。互传速度、剩余时间和离开提醒跟随传输回执。公共 JS、样式和词典有内容变更，随构建同步页面和三个游戏入口的版本。静态镜像保留主站登录和坦克服务目标。没有变更账号、云档格式、服务器、镜像部署或传输协议。

Windows，Node 24、Python 3.13、Git Bash、独立无头 Chromium。以下最终检查退出 0。

- `node tools/build-pages.mjs --check`、`node tools/sync-auth-shell.mjs`、`node tools/i18n-check.mjs`，三种语言各 1570 条。`node --test tools/mirrors.test.mjs tools/site-sdk.test.mjs tools/i18n.test.mjs tools/mac-access.test.mjs tools/catalog.test.mjs tools/save-flow.test.mjs tools/legacy-sync.test.mjs tools/account-session.test.mjs tools/sync-account.test.mjs` 通过 73 项。
- 逐个用 `python -B` 运行 tools 下的 test_portal_release.py、test_verify_public.py、test_status_sample.py、test_deploy_flow.py、browser_gate.py。前三项分别 19、18、10 项。最初 Bash 不可用，明确使用已有 Git Bash 后模拟发布和三个回退分支通过。页面门禁覆盖五个入口。
- `node tools/latest-posts.test.cjs` 和 `node tools/qol-browser.cjs` 覆盖 390 和 1366 宽度、双镜像、模拟登录、资源筛选、收藏回访和存档链接。本机两端 WebRTC 发送 4 MiB，逐字节验证，延迟写入完成回执期间移除文件仍提醒。本机回环服务另实测浏览器后退，pageshow.persisted 为真，再改筛选并刷新未恢复陈旧搜索。
- 使用 `python -B tools/portal_release.py blog-assets` 生成清单，以合成文章运行独立构建器 `node build.mjs --posts <临时输入> --out <临时输出>`。Windows 换行的稿件在旧发布工具中无法识别草稿标记，另在博客仓库修复。用修复版发布、撤下、再发布，验证 JSON、RSS、文章页、评论登录回跳和 7 个资源版本。坦克目标视图在服务仓库的 site-browser.js 中分别验证。

独立 GPT-6.2 复核发现镜像登录和坦克目标、往返缓存、对端写入期间的提醒四处问题，修正后定向复审无阻塞。用户授权本地实现，尚无该版本生产授权。没有使用真实账号、上传或改写已有文章。L3 需发布人另核对上一版、构建器和主站资源清单，批准具体 SHA，按已有工作流仅回退本次仍一致的静态文件。独立服务、历史文章和用户存档不在回退范围。

## GitHub Pages 单镜像

以下规则取代上面的双镜像检查。项目只维护主站和 GitHub Pages，旧项目不再发布。构建时不读取博客目录，账号入口跳主站，静态游戏的公开榜单可直连原有独立 Worker。保留已有游戏更新记录中的历史文本。

- 主页工作流运行 `tools/mirrors.test.mjs`，阻止旧导出恢复文章、配图、转发脚本和路由文件。
- 镜像分支只交付 `docs/` 与说明。用主站同一版本的 `tools/verify-mirror.mjs` 离线检查，随后跑 `tools/mirror-smoke.mjs`。两个脚本均不发布。
- 跨仓库联测按草稿、发布、私有修订、重新发布与撤稿逐步核对旧书签、配图、评论和 RSS。镜像不承担登录和云存档。回退镜像游戏也要重新通过上述检查，不能恢复旧正文。
