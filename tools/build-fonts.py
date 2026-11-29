#!/usr/bin/env python3
"""构建 Pagina 自托管中文字体子集（源流明體丹 SB + 思源宋体 SC / Noto Serif SC）。

产出（OFL-1.1 允许子集化与网页嵌入；子集属“修改版本”，按 RFN 条款改用项目内族名）：
  src/fonts/pagina-head/genryumin2-tc-sb.woff2   小说标题 / 章节标题（源流明體 丹版 SB，GB2312 常用字）
  src/fonts/pagina-body/noto-serif-sc-400.woff2  正文 / 作者信息（思源宋体 SC = Noto Serif SC 400，整块 CJK 基本区）
  src/fonts/coverage.json                        已收录码位范围（运行时缺字检测）
  src/fonts/build-info.json                      来源、版本、字符集、字形数（审计留档）

用法： python3 tools/build-fonts.py [--keep-layout]
"""
import argparse
import codecs
import json
import os
import sys
import time

from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GENRYU = os.path.join(ROOT, 'src', 'assets', 'genryu-font-master', 'otf', 'TC', 'GenRyuMin2TC-SB.otf')
FONTSOURCE = os.path.join(ROOT, 'node_modules', '@fontsource', 'noto-serif-sc', 'files')
MERGED_CACHE = '/tmp/pagina-fonts/merged-noto-serif-sc-400.ttf'
OUT_ROOT = os.path.join(ROOT, 'src', 'fonts')

# 标题字形只出现在短文本里，用 GB2312 常用字集即可（1.4 MB）；
# 正文必须尽量全，故收整块 CJK 基本区（2.4 MB）。
# 标题遇到子集外字符时，运行时自动改用正文字体渲染，避免系统字体混入。
HEAD_CHARSET = 'common'
BODY_CHARSET = 'full'

BASE_RANGES = [
    (0x0020, 0x007E),  # 基本拉丁
    (0x00A0, 0x00FF),  # 拉丁-1 补充
    (0x2010, 0x2027),  # 通用标点（引号、破折号、省略号）
    (0x2018, 0x201F),
    (0x2103, 0x2103),  # ℃
    (0x2026, 0x2026),
    (0x2236, 0x223A),
    (0x2460, 0x24FF),  # 带圈数字
    (0x25A0, 0x25FF),  # 几何图形（装饰符号）
    (0x2E80, 0x2EFF),  # CJK  radicals 补充
    (0x3000, 0x303F),  # CJK 符号和标点
    (0x3040, 0x30FF),  # 平假名 / 片假名（日文人名术语）
    (0x3105, 0x312F),  # 注音符号
    (0xFE10, 0xFE19),  # 竖排标点
    (0xFE30, 0xFE4F),  # CJK 兼容形式
    (0xFF01, 0xFF5E),  # 全角 ASCII / 半角片假名
    (0xFFE0, 0xFFE6),
]


def common_hanzi():
    """GB2312 收录的全部汉字 + 符号（6763 字级常用汉字的权威集合）。"""
    out = set()
    for hi in range(0xA1, 0xFF):
        for lo in range(0xA1, 0xFF):
            try:
                s = codecs.decode(bytes([hi, lo]), 'gb2312')
            except Exception:
                continue
            for ch in s:
                if ord(ch) > 0x2000:
                    out.add(ord(ch))
    return out


def charset(kind):
    unicodes = set()
    for a, b in BASE_RANGES:
        unicodes.update(range(a, b + 1))
    if kind == 'common':
        unicodes |= common_hanzi()
    else:  # full：整块 CJK 基本区（约 2.1 万字）
        unicodes.update(range(0x4E00, 0x9FFF + 1))
        unicodes |= common_hanzi()
    return sorted(unicodes)


def merge_noto():
    if os.path.exists(MERGED_CACHE):
        return MERGED_CACHE
    files = sorted(
        os.path.join(FONTSOURCE, p)
        for p in os.listdir(FONTSOURCE)
        if p.startswith('noto-serif-sc-') and p.endswith('-400-normal.woff2')
    )
    if not files:
        sys.exit('找不到 @fontsource/noto-serif-sc 的 woff2 子集，请先 npm install')
    os.makedirs(os.path.dirname(MERGED_CACHE), exist_ok=True)
    t0 = time.time()
    merged = Merger().merge(files)
    merged.save(MERGED_CACHE)
    print(f'merged {len(files)} subsets in {time.time() - t0:.1f}s -> {MERGED_CACHE}')
    return MERGED_CACHE


def rename(font, family, full, ps, copyright=None):
    """子集 = OFL 意义下的修改版本，不得沿用 Reserved Font Name；
    改写 1/2/3/4/6/16/17 名称记录，并保证版权（0）与许可证（13/14）记录存在。"""
    name = font['name']
    for rec in list(name.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17):
            name.names.remove(rec)
    for pid, eid, lang in ((3, 1, 0x409), (1, 0, 0)):
        for nameID, value in ((1, family), (2, 'Regular'), (3, ps + ';1.000'),
                             (4, full), (6, ps), (16, family), (17, 'Regular')):
            if pid == 1 and nameID in (16, 17):
                continue
            name.setName(value, nameID, pid, eid, lang)
    if copyright and not name.getDebugName(0):
        # 只写 Unicode 平台记录：mac_roman 无法编码中文版权声明
        name.setName(copyright, 0, 3, 1, 0x409)
    if not name.getDebugName(13):
        name.setName(
            'This Font Software is licensed under the SIL Open Font License, Version 1.1. '
            'See LICENSE.txt in this directory.', 13, 3, 1, 0x409)
    if not name.getDebugName(14):
        name.setName('http://scripts.sil.org/OFL', 14, 3, 1, 0x409)
    return font


def subset(src, dst, unicodes, names=None, keep_layout=False, weight=400):
    font = TTFont(src, lazy=False)
    options = Options()
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 16, 17]
    options.notdef_outline = True
    options.recalc_bounds = False
    options.drop_tables += ['DSIG']
    if not keep_layout:
        # 丢弃连字/字距调整表以减小导出时内联进 SVG 的字体体积；
        # 但 **vhea / vmtx 必须保留**：书名与署名是竖排（writing-mode: vertical-rl），
        # 缺竖排度量表时竖排列高会回退到水平 metrics，字形基线错位、列高不准。
        options.drop_tables += ['GPOS', 'GSUB', 'GDEF', 'BASE', 'JSTF']
    options.layout_features = ['*']
    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    if 'OS/2' in font:
        font['OS/2'].usWeightClass = weight
    if names:
        rename(font, *names)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    font.flavor = 'woff2'
    font.save(dst)
    cov = sorted(font.getBestCmap().keys())
    print(f'  {os.path.relpath(dst, ROOT)}: {os.path.getsize(dst) / 1048576:.2f} MB, {len(cov)} codepoints')
    return cov


def ranges(codes):
    out = []
    for c in codes:
        if out and c == out[-1][1] + 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--keep-layout', action='store_true', help='保留 GPOS/GSUB 等排版表（体积更大）')
    ap.add_argument('--out', default=OUT_ROOT)
    args = ap.parse_args()

    print(f'标题字体字符集 = {HEAD_CHARSET}，正文字符集 = {BODY_CHARSET}')
    head_codes = charset(HEAD_CHARSET)
    body_codes = charset(BODY_CHARSET)

    print('源流明體 丹版 SB（标题 / 章节标题）:')
    head_cov = subset(
        GENRYU,
        os.path.join(args.out, 'pagina-head', 'genryumin2-tc-sb.woff2'),
        head_codes,
        names=('Pagina Head', 'Pagina Head (GenRyuMin2 TC SB subset)', 'PaginaHead-GenRyuSubset',
               "Copyright 2014-2019 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'. "
               'GenRyu Serif / 源流明體 © buttaiwan (https://buttaiwan.github.io/font/), derived from Source Han Serif.'),
        keep_layout=args.keep_layout,
        weight=600,
    )

    print('思源宋体 SC（正文 / 作者信息）:')
    body_cov = subset(
        merge_noto(),
        os.path.join(args.out, 'pagina-body', 'noto-serif-sc-400.woff2'),
        body_codes,
        names=('Pagina Body', 'Pagina Body (Noto Serif SC 400 subset)', 'PaginaBody-NotoSerifSCSubset'),
        keep_layout=args.keep_layout,
        weight=400,
    )

    with open(os.path.join(args.out, 'coverage.json'), 'w', encoding='utf-8') as fh:
        json.dump({'heading': ranges(head_cov), 'body': ranges(body_cov)}, fh)
    with open(os.path.join(args.out, 'build-info.json'), 'w', encoding='utf-8') as fh:
        json.dump({
            'heading': {
                'source': 'src/assets/genryu-font-master/otf/TC/GenRyuMin2TC-SB.otf',
                'sourceName': '源流明體 丹版 SB / GenRyuMin2 TC SB v2.100',
                'license': 'OFL-1.1', 'charset': HEAD_CHARSET, 'codepoints': len(head_cov),
            },
            'body': {
                'source': '@fontsource/noto-serif-sc 5.x woff2 子集合并（= Source Han Serif SC / 思源宋体 SC）',
                'sourceName': 'Noto Serif SC 400',
                'license': 'OFL-1.1', 'charset': BODY_CHARSET, 'codepoints': len(body_cov),
            },
            'note': '子集化去除了 GPOS/GSUB 等排版表并按 OFL RFN 条款重命名内部字族，版权与许可证记录保留。',
        }, fh, ensure_ascii=False, indent=2)
    print('coverage.json / build-info.json written')


if __name__ == '__main__':
    main()
