# LICENSES.md · 字体许可证登记

本文件登记 **Pagina** 项目使用的全部字体及其许可证。任何字体入库前必须完成核实与登记，
原始 `LICENSE` 文件必须随字体保存在 `src/fonts/<字体家族>/` 目录下。

## 一、字体准入规范

1. **优先许可类型：** SIL Open Font License 1.1（OFL-1.1）等明确允许
   **网页嵌入（Web Font Embedding）** 与 **再分发（Redistribution）** 的开源字体。
2. **必须记录：** 字体名称、作者 / 版权方、官方来源、版本、许可证类型、许可证文件路径、使用范围。
3. **禁止事项：**
   - 未经核实授权的字体不得加入项目；
   - 不得擅自删除版权声明或许可证文本；
   - 不得依赖用户本机安装的字体（必须随包分发，用户打开链接即可排版）。
4. **验证流程：** 核实官方来源许可证 → 保存原始 LICENSE → 在本文件登记 → 在 `src/fonts/` 放置文件。
5. **子集化（subset）合规：** 子集属于 OFL 意义上的 *Modified Version*：
   - **不得单独售卖字体本体**；随工具分发、嵌入网页、导出图片均允许；
   - 保留版权与许可证名称记录（name ID 0 / 13 / 14）；
   - **不得使用 Reserved Font Name**：本项目子集的内部字族名改为 `Pagina Head` / `Pagina Body`，
     原始字体名仅在来源说明中署名；
   - 修改内容（去除 GPOS/GSUB 等排版表、重命名）记录在 `src/fonts/build-info.json`。

## 二、当前字体清单

| 字体名称 | 作者 / 版权方 | 官方来源 | 版本 | 许可证 | 使用范围 | 许可证文件路径 |
|---|---|---|---|---|---|---|
| 源流明體 丹版 SB<br>GenRyuMin2 TC SB（子集，内部名 `Pagina Head`） | buttaiwan（基于 源起明體 / 思源宋体 V2.0 改造）；底层版权归 Adobe，RFN 为 `Source` | <https://buttaiwan.github.io/font/> （随包 `genryu-font-master/`） | 2.100 | OFL-1.1 | **小说标题、章节标题**；`src/fonts/pagina-head/genryumin2-tc-sb.woff2`（GB2312 常用字子集，1.45 MB） | `src/fonts/pagina-head/LICENSE.txt` |
| 思源宋体 SC<br>Source Han Serif SC = Noto Serif SC 400（子集，内部名 `Pagina Body`） | The Noto Project Authors；底层 Adobe（Source Han Serif） | <https://fonts.google.com/noto/specimen/Noto+Serif+SC> · <https://github.com/adobe-fonts/source-han-serif> · npm `@fontsource/noto-serif-sc@5.3.1` | 2.003（Noto Serif SC） | OFL-1.1 | **正文、作者信息、页码**；`src/fonts/pagina-body/noto-serif-sc-400.woff2`（CJK 基本区整块子集，2.37 MB） | `src/fonts/pagina-body/LICENSE.txt` |

字体声明集中在 `src/styles/fonts.css`；用户打开页面即加载，无需安装任何本地字体。

### 角色分工（产品指定）

| 版面角色 | 字体 | CSS 字族 |
|---|---|---|
| 小说标题 | 源流明體 丹版 SB | `Pagina Head` |
| 章节标题 | 源流明體 丹版 SB | `Pagina Head` |
| 正文 | 思源宋体 SC | `Pagina Body` |
| 作者信息 / 页码 / 落款 | 思源宋体 SC | `Pagina Body` |

### 子集边界与运行时兜底（已知限制）

- 正文字子集覆盖 CJK 基本区约 13,000 字（含 GB2312 全部、以及「瑾 翊 昱 珝 曦 珞 漪 棠 砚 旻 曜」等文言人名用字）；
  极生僻字（如 `忺`）不在子集内，界面会明确告警并回退系统衬线，不静默替换。
- 标题子集为 GB2312 常用字；标题 / 章节名若含子集外字符，该块自动改用 `Pagina Body` 渲染，
  保证同一张图里不混入系统字体。
- 扩充字符集或改回全量字形：`python3 tools/build-fonts.py`（依赖 `fonttools` + `brotli`）。

## 三、导出图片与再分发说明

- 用户正文经字体渲染后导出的 PNG 属于 *文档 / 作品*，OFL 不对其施加限制，可自由发布于微博、小红书等。
- 本项目不分发原始 `.otf` / 大型字体文件，仅分发上述子集；仓库内的 `genryu-font-master/` 为用户提供的原始来源，
  仅作构建输入，**不进入构建产物**（Vite 只打包 `src/fonts/` 中被 CSS 引用的两个 woff2）。

## 四、候选字体评估（待定，未引入）

| 候选字体 | 预期许可证 | 备注 |
|---|---|---|
| 霞鹜文楷 LXGW WenKai | OFL-1.1 | 书信 / 古风方向的候选正文字体 |
| 思源黑体 Source Han Sans | OFL-1.1 | 界面与注释用无衬线 |

> 引入任一候选字体前：确认精确版本号、按第一节「子集化合规」处理后再登记。

## 五、变更记录

| 日期 | 变更 | 负责人 |
|---|---|---|
| 2026-11-22 | 建立字体许可规范与登记框架，暂无引入字体 | Pagina 团队 |
| 2026-11-22 | 引入 **源流明體 丹版 SB** 与 **思源宋体 SC** 的 OFL 子集并随包分发；按 RFN 条款重命名内部字族，补写版权记录，许可证随字体存放 | Pagina 团队 |
