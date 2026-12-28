# 静态镜像

本分支的 docs 是 GitHub Pages 和 Cloudflare Pages 使用的同一份产物。根目录 functions 与发布目录内的处理程序来自同一版本。镜像只保留原来的游戏与静态页面。旧文章地址转到 bobbycn.cc。GitHub 的 feed.xml 只保留订阅迁移提示，Cloudflare 的同一路径由 Pages Functions 返回 302。

构建、发布检查及浏览器测试统一维护在主分支的 tools 目录。本次生成使用 efc3f9407110baff72b45e06a7dadecf6093add2，输入是 32360d8b670e81bfce377a83f1859829aa0f73d8 的公开静态文件。请从主分支运行 export-mirror.py 和 build-mirrors.mjs，始终输出到空目录。只在 MIRROR_VALIDATE_ONLY=1 下运行部署预检。检查新包的 posts 只含跳转页，确认没有 media、旧地图、旧文章和后台文件。

回退游戏时也要用经过检查的新路由重新打包。旧快照含有已失效的文章副本，直接恢复会再次公开它们。生产发布需另行按提交审批。
