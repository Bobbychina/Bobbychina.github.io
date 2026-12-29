# GitHub Pages 静态镜像

本分支从 `docs/` 发布静态页面与原有小游戏。主站负责账号、云存档、文章、配图和订阅。旧文章书签通过 404 页跳回主站，旧 RSS 只保留一条订阅迁移提示。原 Cloudflare Pages 项目不再维护，本分支不包含其发布程序、路由或转发函数。

本次发布以主站 `0020b6d76273528b9c6d4a24b04ac7605f317829` 的工具重建。输入为本分支 `32360d8b670e81bfce377a83f1859829aa0f73d8` 的 `docs/` 中通过 `tools/export-mirror.py` 筛选的 89 个公开文件。构建时排除两份旧云存档脚本，保留 87 个输入。将归档解到新目录，再使用主分支的命令构建和验证。

```sh
node tools/build-mirrors.mjs <export> <new-docs>
node tools/verify-mirror.mjs <new-docs>
node tools/mirror-smoke.mjs <new-docs> <evidence>
```

必须使用全新输出目录。回退游戏也要通过同一组检查。切勿恢复旧的整站快照，以免重新公开已经撤下的文章。生产发布按提交单独放行。
