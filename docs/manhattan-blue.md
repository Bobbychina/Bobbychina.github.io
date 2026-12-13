# 曼哈顿蓝调

这是面向桌面键鼠的第一人称自由跑酷游戏。打开 `/games/manhattan-blue/` 就能起跑。场景、声音和渲染库全部在这个目录内。无需登录、存档、分数、网络地图服务或独立后台。

## 第一次摆荡

点击画面接管鼠标。正对桥塔按住 Shift 和 W，翻过开场屋顶的女儿墙。踏上湿路后抬头，对准前方右侧越过楼顶的吊臂，等金色圆环套住灯。按住左键，身体离地后可以松开 W。越过吊臂下方、视线升到对面楼的上层窗户时松开左键，让惯性把你送上水街另一侧的屋顶。过早松手会落回街面，过晚会往回荡。也能在街上面对消防梯，按住 W 和空格直接爬上楼。

| 键鼠 | 操作 |
| --- | --- |
| WASD | 移动和空中修正 |
| 鼠标、方向键 | 转头。无法锁定指针时按住右键拖动 |
| Shift | 冲刺、越过低障碍。跳起后斜贴墙面可短暂墙跑 |
| 空格 | 起跳、墙跑时蹬离。迎向楼沿或消防梯时按住抓边或攀爬 |
| 左键或 E | 按住挂索、松开释放。S 放绳，A 和 D 调方向 |
| P、H、F | 原地定格并转头、隐藏界面、按住拉近 |
| R、Home | 上次安全站立点、开场屋顶 |
| M、?、Esc | 切换声音、操作说明、释放鼠标以返回游戏厅 |

## 场景和实现

- 以 Front Street、Washington Street、Water Street 和滨水步道为骨架。华盛顿街向北望曼哈顿大桥，向西看下曼哈顿与布鲁克林大桥。参考了[街景照片](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_from_Washington_Street,_Dumbo,_Brooklyn,_New_York.jpg)、[公园滨水区](https://brooklynbridgepark.org/places-to-see/main-street/)和[纽约市交通局的桥梁资料](https://home4.nyc.gov/html/dot/html/infrastructure/manhattan-bridge.shtml)。照片没有打进游戏。街廓、桥跨、河宽和远景比例为构图及跑酷压缩。商户名称与楼面装饰为创作。
- `layout.js` 提供静态建筑、吊臂、消防梯和碰撞布局。`motion.js` 每秒 120 步，渲染帧间插值。挂索按当前视角和遮挡选点，用只产生拉力的弹性绳和收绳速度控制起荡。越过场地外边界会回到最近安全点。
- `geometry.js`、`streets.js`、`river.js`、`park.js` 和 `wrist.js` 构建手套、街景和远景。`materials.js`、`shaders.js` 和 `view.js` 负责程序材质、固定日照阴影和实时镜面反射。`audio.js` 用 Web Audio 合成脚步、风声和收索声。第三方运行库 Three.js 0.179.1 随 `vendor/LICENSE` 提供。
- 使用手工街区布局与程序细节，窗户、店铺和屋顶设施有复用。精细碰撞集中在可玩区的主实体。消防梯踏板允许从下方穿过并从上方落脚。小装饰、远景楼和桥上列车没有逐件碰撞。
- 注册在 `catalog/manhattan-blue.json`。游戏厅沿用原站根目录约定，资源页在 `assets/games/screens/`，只有进入游戏时请求游戏模块。游戏内用相对 URL，左上角返回上一级。三语文案通过旧站现有键和版本生成器更新，未启用账号接入。

## 本地复查

在旧仓库根目录，用静态服务器打开 `/games/`。模块版需要 HTTP 静态托管。单文件版由 `tests/standalone.cjs` 内联同一套运行代码、样式与许可，支持直接双击，左上角改为回到屋顶。

```sh
node tools/build-pages.mjs --check
node tools/sync-auth-shell.mjs
node tools/i18n-check.mjs
node --test games/manhattan-blue/tests/physics.test.mjs
node games/manhattan-blue/tests/browser.cjs OUT hall
node games/manhattan-blue/tests/browser.cjs OUT tour
node games/manhattan-blue/tests/browser.cjs OUT waterfront
node games/manhattan-blue/tests/browser.cjs OUT film
node games/manhattan-blue/tests/screens.cjs OUT assets/games/screens street swing-bridge water-tower
node games/manhattan-blue/tests/standalone.cjs OUT/game.html
node games/manhattan-blue/tests/offline.cjs OUT/game.html OUT
```

`OUT` 代表已有的仓库外输出目录。浏览器脚本可通过 `PLAYWRIGHT_MODULE`、`BROWSER_EXE` 和 `PREVIEW_ROOT` 指定已有的 Playwright、Chromium 和解包后的站点目录，默认以 1920×1080 运行。单文件工具可用 `ESBUILD_MODULE` 指向 esbuild。仅开发测试用这些工具。主站打包器排除 tests 和 docs，收录进入 Git 索引的游戏与封面。

## 本地候选记录

本次为 L2 本地候选。基线是旧仓库 `59c1c0eb8bdb9fdf3681c699c6015c967ce49ac9`，采用独立副本和 `codex/manhattan-blue`，未改原工作区和新 Website。用户确认桌面优先，授权实现、接入及本地验收，要求保留给人工审核。没有推送、合并、部署或修改保护规则。

- 本地 Node 测试 79 项、Python 测试 20 项通过，页面与三语校验通过。浏览器用临时隔离数据及匿名接口模拟，验证卡片、深链接和十个旧入口。两个站外游戏只比较原有链接。制作阶段曾修复 GLSL 编译、吊臂坐标、梯下挤出、锚点遮挡、暂停松手、快速换向挂点、静音与恢复。旧站检查曾在沙箱的临时文件重命名和清理中失败，经授权在隔离副本外层运行通过。
- 新上下文同模型 GPT 分别只读检查了动作与网站/实机截图，反馈的阻塞项已修并定向复核。此项仅作补充。同模型复核不满足本机 v0.3 的异模型独审要求。如要放行，还需完成该项或按规则由 Owner 确认豁免。未做线上、真人手感、真实扬声器听感和其他硬件验证。
- 本机审核包旁的验收记录列出候选 SHA、构建摘要、实际运行环境和复现记录。尚未上线，回退只需不用该候选。若未来获准集成后需要撤回，由站主在审查分支反向还原这一个功能提交，并复查目录、三语和旧入口，避免覆盖并行改动。正式上线和生产回滚需另行按具体版本获批。
