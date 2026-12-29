# 墨狂联机匿名诊断（2.1.3–2.1.6、3.0.0、4.0.0）

玩家主动勾选并记住选择后，网页在建房登记、查找房间、握手、ICE/通道、欢迎包、第一房间/快照、断线重连的关键阶段记录事件。
本站 HTTPS 页面向同源 `POST /api/alan/diagnostics` 自动发送诊断快照。默认关闭；同意后保存布尔偏好，
本次与后续尝试的报告才上传（不会补发更早尝试）。全页至少间隔 5 秒，最多保留最近三次尝试的待发快照，
失败优先，合并更新避免固定次数用完；每份最多 60 个事件，不阻塞游戏，不自动重试。玩家可关闭匿名报告，
失败时诊断面板仍可手动复制或下载。禁止从镜像或本地 HTML 向生产站发送。
每次连接生成独立随机 UUID 用于合并更新（不是房间码或玩家 ID，不能跨玩家关联）；
绝不把用户名、完整房间码、URL、TURN 密码、SDP、候选地址、聊天/输入、存档或原始异常写入报告。
时间为 UTC 分钟和毫秒耗时。HTTP 传输本身仍有网络来源信息，应用不保存来源 IP。
报告是客户端自述，不能代表独立玩家数或用于处罚；同一局两端可用分钟/角色大致对照。

## 服务器
新的单独 Python 标准库服务，仅绑定 localhost:8787，SQLite 独立文件，最多 10,000 次尝试，保留
7 天（每次写入和每小时清理；服务正常运行时）。请求上限 8 KiB、全局平均每秒 1 次/突发 60、只接受固定来源和
指定枚举字段，重复 UUID 只保留较新的快照。公开接口无读能力、不回传报告，不依赖游戏账号。仅接受 2.1.3 至 2.1.6、3.0.0 和 4.0.0，拒绝旧默认开启的 2.1.2 客户端。
Origin 不是认证；限速与容量限制用于保护服务，不能防止所有伪造报告。站点须展示真实数据收集及
退出说明；部署前另外检查已有反代/CDN访问及错误日志的网络来源信息保留、适用的隐私规则、端口冲突及私有目录 ACL。禁止把数据文件纳入静态包和常规长期备份。

本地验证（不请求生产站）：
```sh
node --test tools/ink-online-lookup.test.mjs tools/alan-online.test.cjs tools/alan-integrity.test.cjs tools/alan-diagnostics/test_client_receiver.mjs
python3 -B tools/alan-diagnostics/test_server.py
```

## 发布次序（需独立审查、显式生产批准）
1. 在独立测试环境启动新服务并测试假报告返回 204、无效字段 400、GET 405。不要把测试报告作为玩家数据。
2. 在目标机核对端口空闲、现有 HTTPS server 块和 nginx 路由。保留原配置备份；不能覆盖账号、反馈或其他 API。
3. 将 server.py 安装到 /opt/bobbycn-alan-diagnostics，启用附带 systemd unit；
   只在 bobbycn.cc 的 HTTPS server 块包含附带的精确 location；先 `nginx -t` 再重载。
   检查 API 与静态站均正常。普通静态部署不会执行 tools 中的文件。
4. 确认接收端已识别 4.0.0 后，再发布同一批准提交的 Web 4.0.0。真实跨网试验须由同意测试的两位玩家完成；新遥测不会修复 NAT/TURN。
5. owner 在服务器本地只读查看 `reports.sqlite3` 的 received/revision/report，比较 signal-open、
   incoming、channel-open、welcome-received、first-room 和 first-snapshot。不要建立公开日志查询页。
6. 回退时先恢复静态版本，然后移除新增精确 location，核对 nginx 配置；
   独立服务留在回环地址、不可公网访问，待最后一条记录过期并确认清理后再停止；若必须立即停服务，
   单独安排并验证到期清理（不要擅自删除用户数据或让副本长期保留）。不触碰其他后台数据。
