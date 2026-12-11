# BLACKTOP 21 素材清单

运行所需文件已放入 `public/assets/`。解压工程后即可安装依赖并启动，用户需要自行补放的运行素材为零。开场、比赛、动作图册和比例检查都是实际 WebGL 渲染。

| 随包文件 | 来源与制作方式 | 如何重新取得 |
| --- | --- | --- |
| `athlete.glb` 的人体、头发、运动服和鞋 | MakeHuman / MPFB 的 CC0 网格。校准身高、指尖和腕骨。鞋底最低 6 厘米随同侧足骨刚性运动，6–12 厘米渐变到原有鞋面权重 | `npm run assets:athlete` 从固定上游生成离线 GLB。[上游导出物与授权](https://github.com/kblood/CharacterCreator/blob/852e48f316b90a0937234886630e4fb4cdfd1f78/LICENSE-NOTES.md) |
| `athlete.glb` 中的 idle、walk、run | three.js r179 官方示例使用的 Mixamo Xbot 动作，离线重定向到比赛骨架。运球、假投、跳投、上篮、防守、扣篮及足部接地由游戏叠加层驱动 | 与角色同一构建命令。Mixamo 动作随游戏内嵌，单独再发布原始动作库须另行核对条款。[官方示例](https://threejs.org/examples/webgl_animation_skinning_blending.html) · [固定版源文件](https://github.com/mrdoob/three.js/blob/r179/examples/models/gltf/Xbot.glb) · [Adobe Mixamo 使用说明](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) |
| `skin-home.jpg`、`skin-away.jpg` | MakeHuman System Assets 的深肤色、浅肤色男性漫反射纹理，转为 2048 像素 JPEG | 从官方 CC0 包提取 `skins/young_african_male/young_darkskinned_male_diffuse.png` 与 `skins/young_caucasian_male/young_lightskinned_male_diffuse.png`，等比缩放并按左栏命名。[官方资源包](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) |
| `block.glb` | Poly Haven 的 Modular Factory Facade，窗、门、砖面离线拼成街区，游戏中按共享几何和材质进行实例化绘制 | `npm run assets:street` 下载 1K glTF 及关联纹理并打包。[模型原页](https://polyhaven.com/a/modular_factory_facade) |
| `court-motion.glb`、`art/blacktop-motion.blend` | 在随包球员骨架上用 Blender 制作的十组篮球动作曲线。包含步态承重、两侧运球、双向换手、贴防、收球、随球和手指动作 | 工程中保留控制骨、可编辑曲线和六段游戏回放。重新烘焙的命令见 [工程说明](README.md#在-blender-里改动作) |
| `street-light.hdr` | Poly Haven 的 Urban Street 04 实拍环境，用于天空、环境照明和反射 | 下载 2K HDR 格式并按左栏命名。[环境原页](https://polyhaven.com/a/urban_street_04) |
| `asphalt.jpg`、`asphalt-normal.jpg` | Poly Haven 的 Asphalt 04，沥青颜色和 OpenGL 法线 | 下载 Diffuse 与 Normal (GL) 的 JPEG 版本。[沥青原页](https://polyhaven.com/a/asphalt_04) |
| `brick.jpg`、`brick-normal.jpg` | Poly Haven 的 Brown Brick 02，砖石颜色和 OpenGL 法线 | 下载 Diffuse 与 Normal (GL) 的 JPEG 版本。[砖材原页](https://polyhaven.com/a/brown_brick_02) |
| `BarlowCondensed-SemiBold.ttf`、`BarlowCondensed-BoldItalic.ttf`、`OFL.txt` | Barlow Condensed，SIL Open Font License 1.1。英文标题、比赛数字、球衣编号用本地字体，中文使用系统字体 | 保留分发的许可文件。[字体与授权](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) |

Poly Haven 模型、贴图和 HDR 使用 CC0。两条模型构建命令仅在重新制作模型时联网，下载缓存写入工程的 `.asset-cache/`。角色输入按提交 `852e48f316b90a0937234886630e4fb4cdfd1f78` 固定，动作输入按 three.js 标签 `r179` 固定。[Poly Haven 素材许可](https://polyhaven.com/license)

## 程序化生成

| 内容 | 模块 | 生成方式 |
| --- | --- | --- |
| 球场标线与磨损、球皮、缝线、球衣数字、布料纹路 | `src/view/materials.ts` | Canvas 2D 绘制和固定种子噪声，贴在 PBR 网格上 |
| 篮架、篮圈、网绳、围栏、板凳、场边树和扬尘 | `src/view/court.ts`、`src/view/renderer.ts` | 米制几何、实例化物件、网绳顶点形变 |
| 运球、出手、刷网、篮圈、擦板、盖帽、哨音和场边人群 | `src/audio.ts` | Web Audio 运行时合成。运球随碰撞速度切换三个音色，刷网由短时摩擦噪声和绳结拍击组成 |
| 骨骼动作和体测照片 | `scripts/capture-actions.mjs`、`tests/action-review.ts`、`tests/span-review.ts` | Chromium 截取实际 WebGL 画面，每张动作图的对应状态见 `review/frames.json` |

## 角色测量依据

研究汇总 2000–2018 年 NBA 联合试训。控卫组中，被选中者平均赤足身高 186.3 cm、臂展 198.0 cm、手长 21.2 cm，未被选中者分别为 183.9、193.4、21.1 cm。两组均值用于校准街球后卫的尺寸范围。[研究原文表 2](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2019.02359/full#T2)

工程将裸身高度缩放至 185.0 cm，双手中指尖横向间距 193.2 cm，腕关节中心至中指尖 20.8 cm。测量脚本直接变换、采样随包 GLB 的蒙皮顶点。正视图使用正交投影，标尺与两侧顶点从同一世界坐标投影。[测量原图](review/arm-span.jpg) · [原始数值](review/measurements.json)
