# ASSETS.md · 外部素材授权登记

本文件登记 **Pagina** 项目使用的全部图片、纹理、图标等外部素材及其来源与授权情况。

## 一、素材准入规范

1. **优先自绘：** 能用 **CSS、SVG** 实现的装饰元素一律自行绘制，不从外部下载。
2. **独立设计：** 风格参考可用于**分析**（布局、留白、字距），但最终模板必须独立设计，
   **不得直接复制** 其他网站的模板、插画、背景图或具体版式。
3. **禁止未授权使用：** 不得直接使用未经授权的插画、图片、背景纹理和装饰素材。
4. **必须记录：** 每个外部素材需登记名称、作者 / 来源、许可证、使用范围与文件路径。
5. **公版参考：** 公版古籍扫描件等仅作为视觉研究参考，成品不复用原始扫描图。

## 二、当前素材清单

> 当前唯一的外部图片素材是五张纸材贴图：由用户提供的 Unsplash 原图（`papertexture/`）离线派生，
> 随构建打包在本地使用，不从网络加载。纯白预设（第 2 档底图）**不带任何贴图与光影层**，只由纯色与文字构成，
> 因此不引入外部素材。字体见 `LICENSES.md`；根目录 JPEG 与 `references/` 仅作视觉研究。

| 素材名称 | 类型 | 作者 / 来源 | 许可证 | 使用范围 | 文件路径 |
|---|---|---|---|---|---|
| Pagina 站点图标 | SVG（自绘） | 本项目原创 | 项目自有（见下） | 浏览器 favicon、品牌标识 | `public/favicon.svg` |
| 纸材贴图 × 5（白纤维纸 / 自然纸 / 牛皮纸 / 墨绿布 / 绛红布） | JPEG（自 Unsplash 原图派生） | 见 §二·1 | Unsplash License（见下） | 书页底图 + 底图 chip 缩略图，随 PNG 导出栅格化 | `src/assets/paper/*.jpg`、`src/assets/paper/thumbs/*.jpg` |

### 1. 纸材贴图（`papertexture/` 派生）

五张贴图均由用户提供的 Unsplash 原图离线加工：裁切 → 统一为 3:4 → 去掉大块明暗（避免纵向平铺时
重复同一块污渍）→ 保留纤维 / 织纹 / 纸浆颗粒 → 底色归一 → 底缘与顶部交叉淡化做无缝。
成品是**材质贴图**，不单独分发原图；作者与来源如下：

| 纸材 | 派生文件 | Unsplash 原图（`papertexture/`） | 作者 | 原图链接 |
|---|---|---|---|---|
| 白纤维纸 | `src/assets/paper/white.jpg` | `alexander-nedviga-dSD5nSQme8c-unsplash.jpg` | Alexander Nedviga | https://unsplash.com/photos/dSD5nSQme8c |
| 自然纸 | `src/assets/paper/natural.jpg` | `bart-wesolek-yBAp_IVJTy0-unsplash.jpg` | Bart Wesołek | https://unsplash.com/photos/yBAp_IVJTy0 |
| 牛皮纸 | `src/assets/paper/kraft.jpg` | `heather-green-Xz2OtTd65BE-unsplash.jpg` | Heather Green | https://unsplash.com/photos/Xz2OtTd65BE |
| 墨绿布 | `src/assets/paper/emerald.jpg` | `annie-spratt-h-LcVG8W1XY-unsplash.jpg` | Annie Spratt | https://unsplash.com/photos/h-LcVG8W1XY |
| 绛红布 | `src/assets/paper/madder.jpg` | `annie-spratt-im8y4BO2hso-unsplash.jpg` | Annie Spratt | https://unsplash.com/photos/im8y4BO2hso |

**Unsplash License 要点：** 可免费用于商业与非商业用途，无需许可、无需署名（本项目仍在此致谢作者）；
不得把未修改的图片原样再分发 / 出售，也不得用 Unsplash 图片搭建同类图库服务。贴图已做实质性加工，
仅作为本工具书页背景使用。缩略图（`thumbs/`）为同一加工的 120×160 版本，用于界面 chip 色点。

### 2. 自绘原创资产

| 资产 | 说明 | 授权 |
|---|---|---|
| `public/favicon.svg` | 站点图标，由矩形与文字线条构成的原创图形，未使用任何外部素材 | 项目原创，随项目许可证分发 |
| 题头竖排书名 / 署名、封面分隔线、章节起首短线、页脚短线、收尾「· · ·」落款装饰 | 由 `src/core/layout.js` 产出绘制指令、`src/render/paint.js` 在 Worker 内绘制；参考对象为公开出版物的一般版式语法（竖排、版心、页码位），未复制任何具体版面 | 项目原创 |
| 界面底色 / 书页纸色渐变 / 漫射光 / 四角压暗 | 界面部分由 CSS 渐变生成（`tokens.css` 的 `--bg-page` 等）；书页部分由 `render/paint.js` 用 Canvas 渐变绘制，无外部图像文件；色值依据 PRD2 低饱和规范 | 项目原创 |
| 纸面文字色板（六档，含纯白无纹理平面） | 每档纸材的墨色 / 分隔线色值，兼顾对比度与低饱和观感，定义在 `src/config.js`；纯白档只有色值，无任何贴图或派生资产 | 项目原创 |

## 三、纹理与背景策略

- 纸张表面由**实拍材质贴图采样 + Canvas 渐变**共同构成：贴图是唯一像素采样源（提供纤维 / 织纹），
  渐变提供纸色、柔光与压暗。采样是**全局坐标的确定性哈希扫描线偏移**（固定种子、整数哈希 + 平滑插值，
  禁用 `Math.random()`），同一全局坐标结果恒定，长图分段拼接纹理连续，且不产生平铺周期纹路；
  `TEXTURE.mode` 可切回 `drawImage` 平铺用于对照。只做采样，不额外生成噪声叠加。
- 纯白预设是例外：不带贴图，也不带柔光 / 压暗，只有纯色平面，导出体积更小。
- 贴图必须同源（随构建打包在本地）、不含任何网络请求，由 Worker `fetch → createImageBitmap` 读取，
  画布不被污染。
- 新增纸材时须先核实许可证（Unsplash License / CC0 / 明确可商用），登记本表后再放入 `src/assets/paper/`。

## 四、参考素材库（references/ 与 papertexture/）

`references/` 与根目录 JPEG 仅作视觉研究；`papertexture/` 是纸材贴图的**原图来源**，原图本身不打包，
其派生贴图（§二·1）进入构建。

| 文件 | 用途 | 是否进入产物 |
|---|---|---|
| `references/ formatdesign1.jpg`（文件名带前导空格） | 竖排题名、题头留白、页脚版式分析 | 否 |
| `references/formatdesign2.jpg` | 版面留白与套色分析 | 否 |
| `references/Document10.docx` | DOCX 导入的真实样本（题头在浮动文本框里） | 否 |
| `papertexture/`（Unsplash 纸材 / 布面 5 张，用户提供） | 五张实拍纸材贴图的原图（§二·1；纯白档无原图） | 原图否；派生贴图是 |
| `shore-pause.jpeg` / `yellow-step.jpeg` / `pause-map.jpeg` | 旧版题头插图的色彩 / 构图参考，现不参与产物 | 否 |

构建只从 `index.html` 与 `src/` 引用资源；`references/` 与 `papertexture/` 原图不会进入 `dist/`，
进入 `dist/` 的只有 `src/assets/paper/` 下的派生贴图与缩略图。

## 五、变更记录

| 日期 | 变更 | 负责人 |
|---|---|---|
| 2026-11-22 | 建立素材授权规范，登记自绘 favicon，无外部素材引入 | Pagina 团队 |
| 2026-11-22 | 登记书页版式的自绘装饰（分隔线 / 章节短线 / 收尾落款），均为 CSS 实现 | Pagina 团队 |
| 2026-11-23 | 登记三枚自绘题头插图与程序化纸面纹理；补登 `references/` 与根目录 JPEG 的研究用途（不进入产物） | Pagina 团队 |
| 2026-11-23 | 删除题头插图与三档旧纸色；纸面收敛为单一纯白杂志纸，补登 `papertexture/` 观感参考（不进入产物） | Pagina 团队 |
| 2026-11-23 | 底图改为直接取材 `papertexture/`：登记五张 Unsplash 原图的作者与链接；派生 3:4 无缝材质贴图与 chip 缩略图进入构建（Unsplash License） | Pagina 团队 |
| 2026-11-23 | 底图新增纯白无纹理平面（六档纸面，纯白档不引入贴图 / 光影层）；段落统一首行缩进两字；分页改为填充优先 + 孤行 / 末页控制 | Pagina 团队 |
| 2026-11-23 | 渲染改为 Canvas + Web Worker：纸面改由确定性格子哈希扫描线采样（不再 CSS 平铺 / 不生成噪声），贴图仍为唯一像素采样源；删除 DOM 渲染链（html-to-image） | Pagina 团队 |
