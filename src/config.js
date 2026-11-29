// Pagina · 常量与配置（唯一来源）
// 规则：任何数字 / 文案都不许散落到业务模块里，改版面只动这里。

// —— 画布安全上限（超出会被浏览器静默裁切，见 docs §5.4）——
// iOS / iPadOS 的 Canvas 面积上限明显低于桌面 Chromium，按设备收紧后导出会自动分段而不是静默裁切。
const isIOS =
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const CANVAS_LIMITS = {
  maxSide: isIOS ? 8192 : 16384,
  maxArea: isIOS ? 16777216 : 268435456, // iOS 约 16 MP，桌面约 16384×16384
};

// —— 字体角色（自托管 OFL 子集，声明见 src/styles/fonts.css）——
// 小说标题 / 章节标题 → 源流明體 丹版 SB；正文 / 作者信息 → 思源宋体 SC（可在界面切换为源流明體）
export const TYPEFACE = {
  head: "'Pagina Head','Pagina Body',serif",
  body: "'Pagina Body',serif",
  headWeight: '600', // 探针 / 字体加载用（源流以 600 名义登记）
  bodyWeight: '400',
  loadPx: { body: 42, head: 90 }, // 预热加载用字号（字号不影响加载哪个 face，取版面上限值）
  checkPx: { body: 42, head: 54 }, // 就绪判定用字号
  probeChars: 400, // 预热探针取多少个去重样本字
  // 字体加载探针用的常见字（子集外的生僻字由 coverage 报告，不参与预加载）
  probeText: '的一是不了人我在有他这为之大来以个上们到国说和地也子时道出会三要于下得可你年生《》「」…—·0123456789',
};

// —— Worker 渲染用的字体文件（自托管 woff2，同一份文件也由 fonts.css 加载）——
// Canvas 在 WebWorker 里绘制，必须显式把字体注册进 worker 的 FontFaceSet，
// 否则会回退系统字体，导致换行与预览不一致。
export const FONT_FILES = [
  {
    family: 'Pagina Body',
    weight: '400',
    url: new URL('./fonts/pagina-body/noto-serif-sc-400.woff2', import.meta.url).href,
  },
  {
    family: 'Pagina Head',
    weight: '400 700',
    url: new URL('./fonts/pagina-head/genryumin2-tc-sb.woff2', import.meta.url).href,
  },
];

// —— 正文字体选项：只改正文 / 署名 / 页脚的字体族，标题始终用源流明體 ——
export const BODY_FONTS = [
  { id: 'song', name: '思源宋体', family: TYPEFACE.body },
  { id: 'ming', name: '源流明體', family: TYPEFACE.head },
];
export const BODY_FONT_DEFAULT = 'song';

// —— 版式规格：以 1080px 页宽为基准，实际尺寸按 u = 页宽 / 1080 等比缩放 ——
export const SPEC = {
  baseWidth: 1080,
  padX: 126,
  padTop: 120,
  padBottom: 104,
  frameInset: 44,
  footH: 92,
  coverH: 500, // 题头区带高（竖排书名 + 竖排署名）
  coverGap: 64,
  title: 112, // 竖排书名字号上限（字数多时自动缩小）
  titleMin: 40,
  titleCols: 2, // 书名最多占几列
  titleLH: 1.06, // 竖排下列宽 = 字号 × line-height
  titleLS: 0.14,
  titleMaxChars: 6, // 超过这个字数就启用多列
  titleSafety: 0.97, // 列高安全余量，避免意外多开一列
  author: 26,
  authorLH: 1.1,
  authorLS: 0.1,
  chapter: 54,
  chapterLH: 1.5,
  chapterLS: 0.05,
  chapterTop: 0.9, // 单位 = 章节字号（用 padding-top 表达，避免 margin 折叠漏测）
  chapterGap: 0.8, // 章节标题与正文的间距，单位 = 章节字号
  chapterMaxChars: 32, // 超过则不视为标题行（正文里的「第X章」长句不误判）
  paraGap: 0.42, // 段落间距，单位 = 正文字号
  bodyLS: 0.015,
  indent: 2, // 段落首行缩进（em）：每个正文段落都缩两字，跨页接续片不缩进
  footFontScale: 0.58, // 页脚字号 = 正文字号 × 该系数
  endFontScale: 1.1, // 落款字号 = 署名字号 × 该系数
  endTopPadScale: 1.15, // 落款顶部留白 = 正文字号 × 该系数（用 padding，避免 margin 折叠漏测）
  endOrnScale: 1.2, // 落款装饰符号字号 = 署名字号 × 该系数
  endLineGapScale: 0.8, // 落款行与装饰的间距 = 署名字号 × 该系数
  endLH: 1.8,
  authorRuleScale: 1.4, // 题头细线与署名的间距 = 署名字号 × 该系数
  authorRuleWidth: 3, // 竖细线基准宽（× u）
  authorRuleTop: 0.2, // 竖细线起点 = 题头区带高 × 该比例
  authorRuleHeight: 0.6, // 竖细线高度 = 题头区带高 × 该比例
  longStripTail: 520, // 长文末条带的最小高度
  endOrnament: '· · ·', // 落款装饰
  footFallback: 'Pagina', // 无作品标题时页脚显示的文字
};

// —— 底图（纸面）：一张纯白 + 五张取材 papertexture/ 的实拍 ——
// 实拍原图经离线处理成 3:4 材质贴图（1350×1800）：去掉大块明暗（避免平铺重复），
// 保留纤维 / 织纹 / 纸浆颗粒，底缘与顶部交叉淡化，纵向无缝平铺。
// 渲染端（WebWorker + OffscreenCanvas）按全局坐标做确定性哈希扰动采样，
// 因此长图分片之间不会出现接缝或周期性重复；纯白预设不带贴图与光影层。
// 图片同源（src/assets/paper/*.jpg），Worker 只接收 job 传入的 URL，不写死纹理。
export const PAPER_IMG_RATIO = 0.75; // 贴图高 / 宽（3:4），与分页页面同比例
export const PAPER_DEFAULT = 'white';

// —— 纸面采样（渲染阶段，不参与排版）——
// 扰动场由固定哈希种子决定：同一全局坐标永远采样到同一像素，禁止 Math.random。
// 长图分片时按同一全局坐标采样，拼接后纹理连续；分页可切回 'tile'（drawImage 平铺）。
export const TEXTURE = {
  seed: 0x9e3779b1,
  cell: 520, // 扰动场格子（CSS px）：越大越平缓
  amplitude: 110, // 源图最大偏移（CSS px），打破 1350px 的平铺周期
  mode: { long: 'warp', pages: 'warp' }, // 'warp' 哈希扰动采样 / 'tile' drawImage 平铺
  previewRatio: 0.6, // 预览栅格倍率（导出的 1×/2×/3× 与之无关）
};

const paperImg = (file) => new URL(`./assets/paper/${file}.jpg`, import.meta.url).href;
const paperThumb = (file) => new URL(`./assets/paper/thumbs/${file}.jpg`, import.meta.url).href;

// ink* / line / rule 是纸面上的文字色板，由排版层写进绘制指令；
// skin 供界面 chip 显示材质色点（dark 用浅字）。
export const PAPERS = [
  {
    id: 'white',
    name: '白纤维纸',
    note: '白纤维纸 · 艺术纸的细纤维与柔光，掺着零星彩色纤维',
    img: paperImg('white'),
    thumb: paperThumb('white'),
    skin: 'light',
    scale: 1.25, // 贴图显示宽 = 页宽 × scale（≈原图 1:1），决定纤维大小与重复间隔
    top: '#fbf9f4',
    bottom: '#f2efe7',
    sheen: 0.3,
    vignette: 0.028,
    ink: '#2b2a27',
    inkSoft: '#57544f',
    inkFaint: '#8a867f',
    line: 'rgba(44, 42, 38, 0.15)',
    rule: 'rgba(44, 42, 38, 0.28)',
  },
  {
    id: 'plain',
    name: '纯白',
    note: '纯白 · 无任何纹理的素净纸面，杂志式的干净留白',
    skin: 'light',
    top: '#ffffff',
    bottom: '#ffffff',
    sheen: 0,
    vignette: 0,
    ink: '#2b2a27',
    inkSoft: '#57544f',
    inkFaint: '#8a867f',
    line: 'rgba(44, 42, 38, 0.15)',
    rule: 'rgba(44, 42, 38, 0.28)',
  },
  {
    id: 'natural',
    name: '自然纸',
    note: '自然纸 · 米色手抄纸的起伏与细碎杂质，温润耐看',
    img: paperImg('natural'),
    thumb: paperThumb('natural'),
    skin: 'light',
    scale: 1.2,
    top: '#f2ecdf',
    bottom: '#e7dfcd',
    sheen: 0.26,
    vignette: 0.032,
    ink: '#37302a',
    inkSoft: '#5c5244',
    inkFaint: '#7d7160',
    line: 'rgba(55, 48, 42, 0.17)',
    rule: 'rgba(55, 48, 42, 0.32)',
  },
  {
    id: 'kraft',
    name: '牛皮纸',
    note: '牛皮纸 · 暖褐色粗纤维与纸浆颗粒，适合手记式的短篇',
    img: paperImg('kraft'),
    thumb: paperThumb('kraft'),
    skin: 'light',
    scale: 1.15,
    top: '#bb9060',
    bottom: '#ad8148',
    sheen: 0.16,
    vignette: 0.045,
    ink: '#241a0f',
    inkSoft: '#43331f',
    inkFaint: '#55411f',
    line: 'rgba(46, 34, 21, 0.2)',
    rule: 'rgba(46, 34, 21, 0.36)',
  },
  {
    id: 'emerald',
    name: '墨绿布',
    note: '墨绿布 · 深墨绿亚麻布面的织纹，浅色字更醒目',
    img: paperImg('emerald'),
    thumb: paperThumb('emerald'),
    skin: 'dark',
    scale: 1.25,
    top: '#1a372f',
    bottom: '#10231d',
    sheen: 0.07,
    vignette: 0.1,
    ink: '#f2ede1',
    inkSoft: '#d9d3c4',
    inkFaint: '#a7a394',
    line: 'rgba(242, 237, 225, 0.2)',
    rule: 'rgba(242, 237, 225, 0.38)',
  },
  {
    id: 'madder',
    name: '绛红布',
    note: '绛红布 · 暗绛红棉麻布面，低调的红与细密的织纹',
    img: paperImg('madder'),
    thumb: paperThumb('madder'),
    skin: 'dark',
    scale: 1.25,
    top: '#552026',
    bottom: '#431317',
    sheen: 0.07,
    vignette: 0.1,
    ink: '#f5e9e2',
    inkSoft: '#dfc9c1',
    inkFaint: '#b79c93',
    line: 'rgba(245, 233, 226, 0.2)',
    rule: 'rgba(245, 233, 226, 0.38)',
  },
];

// —— 可调版面参数 ——
export const DENSITY = [
  { id: 'sm', name: '小', v: 38 },
  { id: 'md', name: '标准', v: 42 },
  { id: 'lg', name: '大', v: 46 },
];
export const LEADING = [
  { id: 'tight', name: '紧凑', v: 1.78 },
  { id: 'normal', name: '标准', v: 1.92 },
  { id: 'loose', name: '疏朗', v: 2.06 },
];

// —— 输出形式：只有长图（单张连续长图）与分页（固定 3:4 页面）——
export const MODES = {
  long: { id: 'long', name: '长图模式', label: '长图', w: 1080, stripH: 1920 }, // 9:16 起，随内容增高
  pages: { id: 'pages', name: '分页模式', label: '分页', w: 1080, h: 1440 }, // 3:4
};
export const MODE_LIST = [MODES.long, MODES.pages];

// —— 清晰度：1× 为社交平台原尺寸，手机端超长图更稳；2× / 3× 为高清导出 ——
export const EXPORT_RATIOS = [
  { v: 1, name: '1× 原尺寸（长图更稳）' },
  { v: 2, name: '2× 高清' },
  { v: 3, name: '3× 超清' },
];

// —— 分页规则（行边界切页，详见 docs/TECHNICAL-ARCHITECTURE.md §5.3）——
export const PAGINATION = {
  minTailLines: 2, // 跨页段落接续片至少两行（不在页首留孤行）
  minFillLines: 2, // 本页剩余不足两行就整段翻页，不在页尾留孤行
  headingBodyLines: 2, // 章节标题后至少要同页排出的正文行数
  minLastLines: 4, // 全文最后一段不拆出少于四行的末页
};

// —— 导出参数 ——
export const EXPORT = {
  background: '#f2efe7', // 兜底底色（= 默认白纤维纸下缘色）；实际导出用当前纸面的底色
  revokeDelayMs: 4000,
  pageNamePad: 2, // 分页文件名页码位数
  // 微信内长按保存不认 blob:，结果图改内联 data URL；超过该体积（base64 再膨胀约 1/3）
  // 才放弃内联，避免移动端内存被长字符串拖垮。
  wechatDataUrlMaxBytes: 32 * 1024 * 1024,
};

// —— 整图拼接：超过画布单张上限时，Worker 逐段渲染并流式编码为一张 PNG ——
// PNG 文件本身没有画布尺寸限制，但解码需要约 4 字节/像素内存；超过上限的图在部分设备 / 平台打不开，
// 因此按像素数设安全线（1.6 亿像素 ≈ 640 MB 解码内存），超出请改用更低清晰度或分页模式。
export const STITCH = {
  maxPixels: 160_000_000,
  blockRows: 256, // 编码时每次交给 deflate 的扫描线行数
};

// —— 界面行为 ——
export const UI = {
  debounceMs: 200,
  stageGutterPx: 16,
  glyphSampleMax: 18,
  fileNameMax: 40,
  fallbackName: 'pagina',
};

// —— 文案（集中在这一处，便于统一措辞：长文 / 分页，不用「长图」）——
export const TEXT = {
  fontMissing: '⚠ 内置字体加载较慢，暂以系统衬线显示，正在后台重试；也可以刷新页面。',
  needInput: '请先粘贴正文，或导入 TXT / Markdown / DOCX 文件。',
  fontEmbedFailed: '内置字体未能内联，导出会丢失字体，已中止',
  workerUnsupported:
    '当前浏览器不支持 WebWorker + OffscreenCanvas，无法进行 Canvas 排版渲染；请使用新版 Chrome / Edge / Safari。',
  charCount: (n) => `字数：${n}`,
  btnLong: '下载长图图片',
  btnPages: '下载全部分页 (ZIP)',
  btnConfirmStitch: '再次点击，拼接导出长图',
  stitchConfirm: (n) =>
    `长图超出单张画布上限，将在本地按连续 ${n} 段拼接为一张长图后下载（不重新排版，内容完整）。再次点击按钮确认。`,
  stitchTooLarge: ({ pixels }) =>
    `拼接后约 ${(pixels / 1e8).toFixed(1)} 亿像素，超出单张安全上限（${STITCH.maxPixels / 1e8} 亿），已取消导出；请改用更低清晰度或分页模式。`,
  stageEmpty: '粘贴或导入 TXT / Markdown / DOCX，排版成品会显示在这里。',
  checkFail: (why) => `⚠ 完整性校验失败${why}`,
  importing: (name) => `正在本地解析 ${name}…`,
  imported: (name, chars) => `已导入 ${name} · ${chars} 字（文件未离开本机）。`,
  confirmReplace: '导入新文件会替换当前正文，继续吗？',
  canceled: '已取消导入。',
  glyphWarn: (n, sample, more, family = '思源宋体') =>
    `⚠ ${n} 个字不在内置${family}子集内，将按回退链改用其他内置字体或系统字体：${sample}${more}（可把这些字反馈给维护者扩充字体子集）`,
  statusLongStrip: (i, n) => `正在生成长文 ${i} / ${n} 段…`,
  statusStitch: '正在拼接完整长文…',
  statusStitchStrip: (i, n) => `正在本地拼接长图 ${i} / ${n} 段…`,
  stitchUnsupported:
    '当前浏览器不支持流式 PNG 编码（CompressionStream），无法把超大长图拼接为单张，将改为分段导出。',
  statusPage: (i, n) => `正在导出第 ${i} / ${n} 页…`,
  statusZip: '正在打包 ZIP…',
  unitStrip: (i) => `第 ${i} 段`,
  unitPage: (i) => `第 ${i} 页`,
  verifyFailed: (unit) => `${unit}完整性校验未通过，已中止导出`,
  resultTitle: '导出完成',
  resultHintImage: '长按图片可存入相册，也可用下方按钮保存或分享。',
  resultHintWechat: '长按图片保存到相册。若保存失败，可降低清晰度或改用分页后重试。',
  resultHintFile: '文件已在本机生成，可用下方按钮保存或分享。',
  resultShare: '保存 / 分享',
  resultDownload: '下载文件',
  resultShareFailed: '系统分享不可用，请改用「下载文件」。',
};
