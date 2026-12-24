# 曼哈顿蓝调

这是面向桌面键鼠的第一人称自由跑酷游戏。打开 `/games/manhattan-blue/` 就能起跑。场景、声音和渲染库全部在这个目录内。无需登录、存档、分数、网络地图服务或独立后台。

## 跨过东河

这是按街道走向压缩的可玩切片。两岸合计 140 栋主体建筑，其中曼哈顿一侧 94 栋。可以从开场在 Front Street 向东跑过 Adams Street，到桥头步行梯上曼哈顿大桥，沿桥面到唐人街。往西穿过双桥区、沿滨水方向往南，再从布鲁克林大桥返回。两座桥都可双向通行。地图之外的背景楼只用来构成天际线。

用数字键随时换起点。1 回华盛顿街，2 面向曼哈顿站在桥头，3 到唐人街屋顶，4 面向布鲁克林站在另一座桥头。切换会重置速度和安全点。正常移动不用按这些键。

## 自由挂索

直接瞄准可见屋沿，左右移动准星，金环就跟着落在相应位置。从上方能看见屋顶时也可以直接勾住屋面。按住左键或 E 收绳，松开保持惯性。需要翻上时朝墙按住 W 和空格。沿桥主缆也能选点。可选的屋面和主缆距离上限 112 米，吊臂和水塔灯的辅助选点为 73 米。墙体、桥面和屋顶设备会遮挡绳索。

## 街上的行人和丝线

两岸街头有行人。点击画面锁定鼠标后，用右键射丝。键盘用 Q，无需先锁定鼠标。瞄准可见的行人时，准星出现蓝圈，金环仍专门指示摆荡位置。射程 68 米，间隔约 0.36 秒。可以在摆荡中发射，也可以连续命中同一个人。N 暂时隐藏所有行人并停用射丝，再按一次恢复。行人不会挡住玩家或反击，也没有得分和任务。

行走和布娃娃使用同一套 15 关节骨架。命中时丝线缠住外套，身体受冲量翻滚，触地后起身，绕过车辆回到人行道。人物沿临街路段往返，远处只更新路线上位置。布娃娃按 120 Hz 模拟，躯干和四肢用距离约束连接。碰撞按关节球与街头主要实体近似，细小构件和其他行人没有完整碰撞。

## 生命与坠落

开局 100 点生命。落地时只按向下的速度结算一次，16 米/秒以内无伤，30 米/秒起满血也会死亡。其间的伤害逐渐升高，带着横向速度落到楼顶可以减伤。开场直冲过女儿墙落到路面后剩 64 点。先用挂绳减速再落地更安全。连续 6 秒没受伤后，每秒恢复 9 点生命。

死亡时绳索脱开，视角下沉，电流音响起，画面变红。过 3 秒自动满血回到上次安全落点，期间按 R 可以立即复活。P 会暂停模拟。选择系统减少动态效果时会取消倒地侧倾。落水仍直接回到安全位置。

## 第一次摆荡

点击画面接管鼠标。正对桥塔按住 Shift 和 W，翻过开场屋顶的女儿墙。踏上湿路后抬头，对准前方右侧越过楼顶的吊臂，等金色圆环套住灯。按住左键，身体离地后可以松开 W。越过吊臂下方、视线升到对面楼的上层窗户时松开左键，让惯性把你送上水街另一侧的屋顶。过早松手会落回街面，过晚会往回荡。也能在街上面对消防梯，按住 W 和空格直接爬上楼。

| 键鼠 | 操作 |
| --- | --- |
| WASD | 移动和空中修正 |
| 鼠标、方向键 | 转头。无法锁定指针时按住右键拖动 |
| Shift | 冲刺、越过低障碍。跳起后斜贴墙面可短暂墙跑 |
| 空格 | 起跳、墙跑时蹬离。迎向楼沿或消防梯时按住抓边或攀爬 |
| 左键或 E | 对准屋面、屋沿、主缆或吊臂，按住挂索、松开释放。S 放绳，A 和 D 调方向 |
| 右键或 Q | 朝行人射丝。鼠标未锁定时右键仍用于拖动转头，射丝用 Q |
| N | 隐藏或显示行人 |
| P、H、F | 原地定格并转头、隐藏界面、按住拉近 |
| R、Home | 上次安全站立点、开场屋顶 |
| M、?、Esc | 切换声音、操作说明、释放鼠标以返回游戏厅 |

## 场景和实现

- 以 Front Street、Washington Street、Water Street 和滨水步道为骨架。华盛顿街向北望曼哈顿大桥，向西看下曼哈顿与布鲁克林大桥。参考了[街景照片](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_from_Washington_Street,_Dumbo,_Brooklyn,_New_York.jpg)、[公园滨水区](https://brooklynbridgepark.org/places-to-see/main-street/)和[纽约市交通局的桥梁资料](https://home4.nyc.gov/html/dot/html/infrastructure/manhattan-bridge.shtml)。照片没有打进游戏。街廓、桥跨、河宽和远景比例为构图及跑酷压缩。商户名称与楼面装饰为创作。
- 曼哈顿端参考[纽约市交通局的两岸说明](https://www.nyc.gov/html/dot/html/infrastructure/manhattan-bridge.shtml)和[双桥区滨水示意图](https://www.nyc.gov/assets/lmcr/downloads/pdf/20230724_BMCR_SANDTWOBR_CB1_LMCR_Update_v3.pdf#page=5)。街区组合、商铺、桥头楼梯、街牌与高度为游戏构图服务，不是逐门牌测绘。
- `geography.js` 给出两岸地块、桥面、桥缆曲线和楼群。`grapple.js` 用视线与屋面、女儿墙和桥缆的交点选取挂索位置。碰撞网格负责查找绳索经过的遮挡物。`layout.js` 提供静态建筑、吊臂、消防梯和碰撞布局。`motion.js` 每秒 120 步，渲染帧间插值。挂索按当前视角和遮挡选点，用只产生拉力的弹性绳和收绳速度控制起荡。跌入河中或掉出场地会回到最近安全点，并清除当前按键，防止反复跌落。
- `geometry.js`、`streets.js`、`river.js`、`park.js` 和 `wrist.js` 构建手套、街景和远景。`materials.js`、`shaders.js` 和 `view.js` 负责程序材质、固定日照阴影和实时镜面反射。`audio.js` 负责脚步、风声和收索声，`impact.wav` 是 Sound 生成的原创电流短音。第三方运行库 Three.js 0.179.1 随 `vendor/LICENSE` 提供。
- 使用手工街区布局与程序细节，窗户、店铺和屋顶设施有复用。精细碰撞集中在可玩区的主实体。消防梯踏板允许从下方穿过并从上方落脚。小装饰、远景楼和桥上列车没有逐件碰撞。
- 注册在 `catalog/manhattan-blue.json`。游戏厅沿用原站根目录约定，资源页在 `assets/games/screens/`，只有进入游戏时请求游戏模块。游戏内用相对 URL，左上角返回上一级。三语文案通过旧站现有键和版本生成器更新，未启用账号接入。

## 本地复查

在旧仓库根目录，用静态服务器打开 `/games/`。模块版需要 HTTP 静态托管。单文件版由 `tests/standalone.cjs` 内联同一套运行代码、样式与许可，支持直接双击，左上角改为回到屋顶。

```sh
node tools/build-pages.mjs --check
node tools/sync-auth-shell.mjs
node tools/i18n-check.mjs
node --test games/manhattan-blue/tests/*.test.mjs
node games/manhattan-blue/tests/browser.cjs OUT keys
node games/manhattan-blue/tests/browser.cjs OUT crowd
node games/manhattan-blue/tests/browser.cjs OUT hall
node games/manhattan-blue/tests/browser.cjs OUT tour
node games/manhattan-blue/tests/browser.cjs OUT waterfront
node games/manhattan-blue/tests/browser.cjs OUT roofs
node games/manhattan-blue/tests/browser.cjs OUT crossing
node games/manhattan-blue/tests/browser.cjs OUT film
node games/manhattan-blue/tests/screens.cjs OUT assets/games/screens street swing-bridge rooftop-swing
node games/manhattan-blue/tests/standalone.cjs OUT/game.html
node games/manhattan-blue/tests/offline.cjs OUT/game.html OUT
```

`OUT` 代表已有的仓库外输出目录。浏览器脚本可通过 `PLAYWRIGHT_MODULE`、`BROWSER_EXE` 和 `PREVIEW_ROOT` 指定已有的 Playwright、Chromium 和解包后的站点目录，默认以 1920×1080 运行。单文件工具可用 `ESBUILD_MODULE` 指向 esbuild。仅开发测试用这些工具。主站打包器排除 tests 和 docs，收录进入 Git 索引的游戏与封面。

## 行人与摔伤版记录

本次按玩家反馈加入步行、射丝、布娃娃、摔伤和复活。以旧仓库主线 `23e983b7fe1ce071e212e986640ba3900910a1d4` 为基线，本地分支 `codex/manhattan-crowd`。没有改动游戏厅入口、其他游戏、账号和部署配置。只完成本地实现与验收，回退时可在独立副本中重新使用上述基线。此次没有申请推送、合并或生产发布。

- 物理、输入、音效和渲染联动，按 L2 管理。独立同模型只读审查发现连续击飞超出回程范围时寻路会读到空节点、落水后仍可能在水上行走、暂停切换显示时布娃娃会移动、极近处仍可击中隐藏模型。已修复并补充回归。当前为待审候选，正式放行仍需满足异模型或人工审查要求。
- Node 24 下执行 `node --test games/manhattan-blue/tests/*.test.mjs` 共 25 项通过。连同不操作浏览器的旧站测试共 102 项通过。未运行另外两套使用点击的全站浏览器用例。Python 用已有 Git Bash 设置 `BASH_EXE` 和 `SHELLOPTS=igncr` 后，`python -B -X utf8 -m unittest discover -s tools -p 'test_*.py'` 47 项通过。首轮缺少 Bash 路径。页面、登录页公共文件和多语言一致性检查均退出 0。
- 浏览器实测包括受伤、射丝、自动和手动复活、静音、游戏厅和深链接、断网单文件、键盘跨河和挂绳减速。跨河的旧测试曾直接从 24 米高处跳下，现改成回勾屋沿。射丝及跑图的具体帧时间和原始画面保存在本地验收目录。
- 需要避免操作鼠标时设置 `NO_POINTER=1`，浏览器回归只选择 `keys`、`hall`、`crossing` 和单独的 `offline.cjs`。可选 `FILM_DIR` 指向临时录像目录。游戏厅联测用 `TANK_PUBLIC` 指向现有坦克服务的 public 目录，只映射其入口 HTML，详见 [主站运行边界](runtime-boundaries.md)。该服务不进入静态包。

## 跨河扩区记录

基线为本地第一版 `9e6bdfcf6007ccdd379572010d0289188117de12`。本次在同一独立副本、同一功能分支内调整可玩区、绳索、桥梁及游戏厅本游戏的说明和实机图。用户要求增加可进入的曼哈顿街区并支持自由挂楼顶。桌面优先和仅本地待审范围保持不变，L2 风险主要在新碰撞和遮挡、地面边界及加载量。没有变更旧游戏逻辑、账号或部署配置。撤回本次改动可回到本地第一版，生产发布及回滚仍需另行放行。

- Node 24 运行 `node --test tools/*.test.mjs games/manhattan-blue/tests/*.test.mjs` 122 项通过，Python 运行 `python -X utf8 -m unittest discover -s tools -p 'test_*.py'` 20 项通过。上述两个命令初次在沙箱的临时目录内受限，改在隔离副本中重新执行退出码为 0。页面、三语与账号公共页一致性检查均退出 0。
- Playwright 在 Thorium 138、RTX 5070 Laptop、1920×1080 下用实际输入完成了跨两座桥的往返和普通屋沿挂索。一次旧路线街角等待超时，增加相对鼠标位移与视角检查后复跑通过。浏览器及静态包的详细状态和版本见交付目录下的验收报告。
- 新上下文同模型只读审查指出了桥塔导流宽度、屋沿翻上、河岸复位与角点精度。修复后均有对应回归。未完成异模型独审，正式放行前仍需按本机规则复核或由 Owner 豁免。没有推送、合并、发布或更改生产。
- 美术有复用。桥的主通道和塔身有碰撞，吊索、路标和细装饰未逐件碰撞。连接到主缆后可能从细吊索间穿过。没有真人或其他设备验收。

## 首版本地候选记录

本次为 L2 本地候选。基线是旧仓库 `59c1c0eb8bdb9fdf3681c699c6015c967ce49ac9`，采用独立副本和 `codex/manhattan-blue`，未改原工作区和新 Website。用户确认桌面优先，授权实现、接入及本地验收，要求保留给人工审核。没有推送、合并、部署或修改保护规则。

- 本地 Node 测试 79 项、Python 测试 20 项通过，页面与三语校验通过。浏览器用临时隔离数据及匿名接口模拟，验证卡片、深链接和十个旧入口。两个站外游戏只比较原有链接。制作阶段曾修复 GLSL 编译、吊臂坐标、梯下挤出、锚点遮挡、暂停松手、快速换向挂点、静音与恢复。旧站检查曾在沙箱的临时文件重命名和清理中失败，经授权在隔离副本外层运行通过。
- 新上下文同模型 GPT 分别只读检查了动作与网站/实机截图，反馈的阻塞项已修并定向复核。此项仅作补充。同模型复核不满足本机 v0.3 的异模型独审要求。如要放行，还需完成该项或按规则由 Owner 确认豁免。未做线上、真人手感、真实扬声器听感和其他硬件验证。
- 本机审核包旁的验收记录列出候选 SHA、构建摘要、实际运行环境和复现记录。尚未上线，回退只需不用该候选。若未来获准集成后需要撤回，由站主在审查分支反向还原这一个功能提交，并复查目录、三语和旧入口，避免覆盖并行改动。正式上线和生产回滚需另行按具体版本获批。
