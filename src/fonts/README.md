# 字体资源目录 /src/fonts

本目录存放项目实际使用的字体文件（`.woff2` 优先）及其许可证。

## 放置规范

1. **仅放置已核实授权的字体。** 优先使用 SIL Open Font License 1.1 等明确允许
   网页嵌入（Web Embed）与再分发（Redistribution）的开源字体。
2. 每个字体家族建议单独建子目录，例如：
   ```
   src/fonts/
   ├── noto-serif-sc/
   │   ├── NotoSerifSC-Regular.woff2
   │   ├── LICENSE OFL.txt
   │   └── ...
   ```
3. 字体原始 `LICENSE` 文件必须随字体一起保存在同一子目录，并在根目录
   `LICENSES.md` 中登记（名称 / 作者 / 来源 / 版本 / 许可证 / 许可证路径）。
4. 不得删除版权声明或许可证文本。OFL 允许子集化与修改，但子集属于 *Modified Version*：
   不得使用 Reserved Font Name，因此本目录内的子集已改名为 `pagina-head` / `pagina-body`，
   来源与许可证在根目录 `LICENSES.md` 登记。
5. 网络字体不得未经核实直接下载投入项目。
6. **不依赖用户本机字体**：所需字形必须作为 woff2 随包分发，保证“打开链接即可得到一致排版”。

## 当前内容

```
src/fonts/
├── pagina-head/  genryumin2-tc-sb.woff2  + LICENSE.txt   # 源流明體 丹版 SB：小说标题 / 章节标题
├── pagina-body/  noto-serif-sc-400.woff2 + LICENSE.txt   # 思源宋体 SC：正文 / 作者信息 / 页码
├── coverage.json     # 已收录码位范围，运行时做缺字检测与告警
└── build-info.json   # 来源、版本、字符集、修改说明（审计用）
```

两个字体均为 OFL-1.1 子集，由 `python3 tools/build-fonts.py` 从本地原始字体生成
（依赖 `fonttools` + `brotli`；正文字体由 `@fontsource/noto-serif-sc` 的 102 个 woff2 子集
合并后再子集化，因而不需要下载 Adobe 大型 OTF 原件）。修改字体后必须同步更新 `LICENSES.md`。
