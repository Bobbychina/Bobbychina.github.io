# 第三方 TURN 备用（不经过东京服务器）

设计依据：真实 2.1.2 来客日志，信令约 2.9 秒成功；ICE 约 4 秒 checking，
19.8 秒 peer failed，27.9 秒数据通道超时；至少一个 STUN 返回 701，
另一个取得 srflx；未配置 TURN。无法据此确定是哪一种 NAT 或封锁。

## 流量与延迟
- 默认纯 P2P，PeerJS 信令不搬到本站。玩家主动启用后取得 Cloudflare TURN 临时凭据，
  WebRTC iceTransportPolicy=all，ICE 可优先使用直连候选，无法直连时选择 TURN。
  东京站只提供网页（另行授权可收匿名遥测），不转发任何游戏数据。
- TURN 转发加密的 WebRTC DataChannel；房主继续是游戏权威。
- 双端使用同一对战数据通道测量探测包和应答实际 RTT，每 3 秒一次，
  最近 10 次至少 5 个样本才显示结果。所有探测收到且样本 P95 <100 ms 才达标；
  探测丢失、延迟超标和样本不足分别提示。不是地理距离推算，也不是低延迟承诺。

## 配置与安全
默认禁用；无账号、密钥、真实 TURN、支付或 Worker 已部署的假设。
需要有权管理的 Cloudflare 账户和已确认的账单/支出上限；TURN 免费额度及超额计费
以官方文档为准。签发数量上限**不是流量或费用硬上限**，禁止在无法控制账单的情况下
打开公网签发。需确认目标玩家所在地可访问 workers.dev 和 TURN；不可假定跨网可用。
如 workers.dev 不可达，应使用经批准的 Cloudflare Worker 自定义域并单独更新客户端
域名允许列表，不能回退到东京服务器转发。

经审批部署独立 Worker（不是东京主机），用 wrangler.toml.example 作为模板，
确认原生 Rate Limit 绑定及全局 Durable Object 日预算生效；配置独立 Turnstile
widget，允许 bobbycn.cc，action ink-online-turn。通过平台秘密管理配置
TURN_KEY_ID、TURN_KEY_API_TOKEN 和 TURNSTILE_SECRET，严禁把主密钥放入仓库、网页或日志。
启用前核对平台 WAF 限流、Cloudflare 日志/隐私、带宽和账单保护。只允许
已验证挑战、严格 Origin、有限每日签发量。验证无效/超额/上游失败都不发凭据。
半小时凭据只在玩家当前页内存中保存。过期后需重新验证；已建立连接不主动迁移。
Worker 不接受房间码、玩家 ID、对战状态，也没有游戏/WebSocket 转发功能。
客户端仅在 turn-provider.js 写入经批准的真实 Worker 地址和公有 sitekey。
源码默认空值、不会发送任何外部请求。两端创建/加入前启用备用中继；验证失败仍可直连。

## 测试
在隔离环境通过 mock 验证请求、拒绝未授权、超额、凭据解析、直接连接保留和 RTT 计算。
发布前还需两位真实同意测试的玩家：同一网络直接连接；原失败的跨网络组合，
确认选定候选确实是直连或第三方 relay；中继必须实际双方收到数据、进入对战并获取初始快照；
双端分别观察至少 10 次 RTT、P95 <100ms 且无探测丢失。若无法达到，不标为修复。

The managed feature has a fixed 30-minute credential lifetime. A room created with managed TURN is warned two minutes before expiration and closed 15 seconds early; players must re-authorize and create/join a new room. This is a bounded pilot, not uninterrupted renewal. No public enablement until the account's cost limits and eligible-user access are verified.
