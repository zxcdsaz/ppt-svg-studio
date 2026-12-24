#!/usr/bin/env python3
"""PPT SVG Studio · Finalize: metrics, summary, contact sheets, HTML gallery.

Usage: python finalize.py <deck_dir>

Reads  <deck>/deck.json, qa/page-NN-qa.json, optional qa/ppt-report.json
Writes qa/ppt-report.json (enriched), qa/ppt-report.txt, qa/summary.json,
       dist/preview.png, dist/before-after.png (when PPT report exists), dist/gallery.html
"""
import datetime
import html
import json
import os
import sys

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFont
    import numpy as np
except Exception as e:  # pragma: no cover
    print('MISSING_PY_DEPS: need Pillow + numpy (%s). Run: pip install pillow numpy' % e)
    sys.exit(2)

DECK = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
R = lambda *p: os.path.join(DECK, *p)
FONT_PATH = 'C:/Windows/Fonts/msyh.ttc'


def font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except Exception:
        return ImageFont.load_default()


def load_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8-sig') as f:
        return json.load(f)


def dump_json(path, obj):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def diff_stats(a_path, b_path):
    a = Image.open(a_path).convert('RGB')
    b = Image.open(b_path).convert('RGB')
    if a.size != b.size:
        b = b.resize(a.size, Image.LANCZOS)
    arr = np.asarray(ImageChops.difference(a, b)).astype('int16')
    mx = arr.max(axis=2)
    total = mx.size
    changed = int((mx > 24).sum())
    return {
        'meanAbs': round(float(arr.mean()), 2),
        'changedPct': round(100.0 * changed / total, 2),
        'maxDiff': int(mx.max()),
    }


def mk_label(img, text, size=20, height=32):
    out = Image.new('RGB', (img.width, img.height + height), (242, 239, 232))
    out.paste(img, (0, height))
    d = ImageDraw.Draw(out)
    d.text((8, 3), text, fill=(35, 30, 25), font=font(size))
    return out


def sheet(items, out_path, cols=2, cw=800, ch=450, label_size=20, bg=(226, 221, 211)):
    """items: list of (label, image_path); rows of `cols` images."""
    if not items:
        return
    rows = (len(items) + cols - 1) // cols
    pad = 12
    lh = 32
    W = cols * cw + (cols + 1) * pad
    H = rows * (ch + lh) + (rows + 1) * pad
    out = Image.new('RGB', (W, H), bg)
    for idx, (label, p) in enumerate(items):
        r, c = divmod(idx, cols)
        im = Image.open(p).convert('RGB').resize((cw, ch), Image.LANCZOS)
        im = mk_label(im, label, label_size, lh)
        x = pad + c * (cw + pad)
        y = pad + r * (ch + lh + pad)
        out.paste(im, (x, y))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out.save(out_path)
    return out_path


def main():
    meta = load_json(R('deck.json'))
    if not meta:
        print('NO_DECK_JSON: ' + R('deck.json'))
        sys.exit(2)
    deck_id = meta.get('id') or 'deck'
    pages = sorted(meta.get('pages', []), key=lambda p: str(p.get('no')).zfill(2))
    if not pages:
        print('NO_PAGES in deck.json')
        sys.exit(2)
    os.makedirs(R('dist'), exist_ok=True)

    # ---------- load QA ----------
    page_info = []
    for p in pages:
        no = str(p.get('no')).zfill(2)
        qa = load_json(R('qa', 'page-%s-qa.json' % no))
        if not qa:
            print('MISSING_QA: qa/page-%s-qa.json (run validate.mjs first)' % no)
            sys.exit(2)
        dom = qa.get('dom') or {}
        page_info.append({
            'no': no,
            'type': p.get('type') or '',
            'title': p.get('title') or '',
            'notes': p.get('notes') or '',
            'verdict': qa.get('verdict'),
            'errors': qa.get('errors', []),
            'warnings': qa.get('warnings', []),
            'textCount': dom.get('textCount'),
            'minFont': (dom.get('fontSizes') or {}).get('min'),
            'bytes': (qa.get('static') or {}).get('bytes'),
            'svg': 'svg/page-%s.svg' % no,
            'png1280': 'render/page-%s-browser.png' % no,
            'png1920': 'render/page-%s-1920.png' % no,
        })

    # ---------- PPT report ----------
    ppt = load_json(R('qa', 'ppt-report.json'))
    ppt_summary = {'available': False}
    if ppt:
        ppt_summary['available'] = True
        slides = ppt.get('slides', [])
        checks_rows = []
        textlines = []
        all_ok = True
        for i, pi in enumerate(page_info):
            no = pi['no']
            row = {'no': no}
            if i < len(slides):
                s = slides[i]
                browser = R(pi['png1920'])
                before = s.get('pngBefore')
                after = s.get('pngAfter')
                if os.path.exists(browser) and before and os.path.exists(before):
                    row['browserVsBefore'] = diff_stats(browser, before)
                if os.path.exists(browser) and after and os.path.exists(after):
                    row['browserVsAfter'] = diff_stats(browser, after)
                if before and after and os.path.exists(before) and os.path.exists(after):
                    row['beforeVsAfter'] = diff_stats(before, after)
                s['verification'] = row
                src_text = pi['textCount'] or 0
                checks = {
                    'convertOk': bool(s.get('convertOk')),
                    'textNotLessThanSource': (s.get('textShapeCount') or 0) >= src_text,
                    'beforeWithinThreshold': bool(row.get('browserVsBefore') and row['browserVsBefore']['meanAbs'] <= 2.5 and row['browserVsBefore']['changedPct'] <= 3.0),
                    'afterWithinThreshold': bool(row.get('browserVsAfter') and row['browserVsAfter']['meanAbs'] <= 10.0 and row['browserVsAfter']['changedPct'] <= 8.0),
                }
                row['checks'] = checks
                if not all(checks.values()):
                    all_ok = False
                checks_rows.append((no, s.get('convertOk'), s.get('totalShapesAfter'), s.get('textShapeCount'), src_text,
                                    row.get('browserVsBefore'), row.get('browserVsAfter'), checks))
                lines = ['===== Slide %s · %s %s =====' % (no, pi['type'], pi['title'])]
                for ck, v in checks.items():
                    lines.append('  %-26s %s' % (ck, 'OK' if v else 'FAIL'))
                if row.get('browserVsBefore'):
                    b = row['browserVsBefore']; lines.append('  browser vs PPT-before    meanAbs=%.2f changed=%.2f%%' % (b['meanAbs'], b['changedPct']))
                if row.get('browserVsAfter'):
                    a = row['browserVsAfter']; lines.append('  browser vs PPT-after     meanAbs=%.2f changed=%.2f%%' % (a['meanAbs'], a['changedPct']))
                lines.append('  texts (%s):' % (s.get('textShapeCount'),))
                for t in s.get('texts', []):
                    lines.append('    - ' + ' '.join(str(t).split()))
                textlines.extend(lines)
            else:
                all_ok = False
                checks_rows.append((no, None, None, None, pi['textCount'], None, None, {}))
        ppt['verificationSummary'] = {
            'allConverted': all(bool(s.get('convertOk')) for s in slides),
            'slideCount': len(slides),
            'pageCount': len(page_info),
            'allChecksPassed': all_ok and len(slides) == len(page_info),
        }
        dump_json(R('qa', 'ppt-report.json'), ppt)
        with open(R('qa', 'ppt-report.txt'), 'w', encoding='utf-8') as f:
            f.write('PPT verification report · %s · %s\n\n' % (deck_id, ppt.get('convertedAt', '')))
            f.write('\n'.join(textlines) + '\n')
        ppt_summary.update({
            'allConverted': ppt['verificationSummary']['allConverted'],
            'allChecksPassed': ppt['verificationSummary']['allChecksPassed'],
            'slides': checks_rows,
        })

    # ---------- summary.json ----------
    overall_pass = all(pi['verdict'] == 'PASS' for pi in page_info)
    summary = {
        'deckId': deck_id,
        'title': meta.get('title', ''),
        'generatedAt': datetime.datetime.now().isoformat(timespec='seconds'),
        'pageCount': len(page_info),
        'staticAllPass': overall_pass,
        'pages': page_info,
        'ppt': ppt_summary,
    }
    dump_json(R('qa', 'summary.json'), summary)

    # ---------- dist/preview.png ----------
    items = []
    for pi in page_info:
        p = R(pi['png1280'])
        if os.path.exists(p):
            items.append(('P%s · %s · %s' % (pi['no'], pi['type'] or 'page', pi['title']), p))
    sheet(items, R('dist', 'preview.png'), cols=2 if len(items) <= 4 else 3)

    # ---------- dist/before-after.png ----------
    if ppt:
        pair_items = []
        for i, pi in enumerate(page_info):
            if i >= len(ppt.get('slides', [])):
                break
            s = ppt['slides'][i]
            b, a = s.get('pngBefore'), s.get('pngAfter')
            if b and os.path.exists(b):
                pair_items.append(('P%s · PowerPoint 原样（SVG 图形）' % pi['no'], b))
            if a and os.path.exists(a):
                pair_items.append(('P%s · 转换为形状后（可编辑）' % pi['no'], a))
        if pair_items:
            sheet(pair_items, R('dist', 'before-after.png'), cols=2, label_size=18)

    # ---------- dist/gallery.html ----------
    cards = []
    for i, pi in enumerate(page_info):
        metrics_html = ''
        if ppt and i < len(ppt.get('slides', [])):
            s = ppt['slides'][i]
            vr = s.get('verification') or {}
            bb = vr.get('browserVsBefore'); aa = vr.get('browserVsAfter')
            bits = []
            if bb: bits.append('原样偏差 %.2f / %.2f%%' % (bb['meanAbs'], bb['changedPct']))
            if aa: bits.append('转形状后 %.2f / %.2f%%' % (aa['meanAbs'], aa['changedPct']))
            bits.append('可编辑文本 %s' % s.get('textShapeCount'))
            bits.append('转后形状 %s' % s.get('totalShapesAfter'))
            metrics_html = '<div class="metrics">%s</div>' % html.escape(' · '.join(bits))
        warn_html = ''
        if pi['warnings']:
            warn_html = '<div class="warn">⚠ ' + html.escape('；'.join(pi['warnings'])[:220]) + '</div>'
        cards.append(f'''
    <div class="card">
      <a href="../{pi['png1280']}" target="_blank"><img src="../{pi['png1280']}" alt="page {pi['no']}"></a>
      <div class="body">
        <h2><span class="no">P{pi['no']}</span> {html.escape(pi['title'] or '')}</h2>
        <div class="meta">{html.escape(pi['type'] or 'page')} · <span class="{"ok" if pi['verdict'] == 'PASS' else "bad"}">{pi['verdict']}</span> · 文本 {pi['textCount']} · 最小字号 {pi['minFont']}px</div>
        {metrics_html}{warn_html}
        <div class="links"><a href="../{pi['svg']}" target="_blank">SVG 源文件</a><a href="../{pi['png1920']}" target="_blank">PNG 1920×1080</a></div>
      </div>
    </div>''')
    gallery = f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(meta.get('title') or deck_id)} · PPT SVG Studio</title>
<style>
:root{{--ink:#241d19;--muted:#6b5f52;--paper:#f5efe3;--red:#a61c28;--gold:#c9a45c;}}
*{{box-sizing:border-box}} body{{margin:0;background:var(--paper);color:var(--ink);font-family:"Microsoft YaHei",Arial,sans-serif}}
header{{padding:34px 40px 8px}} h1{{margin:0 0 6px;font-size:30px}} .sub{{color:var(--muted);font-size:14px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(460px,1fr));gap:24px;padding:24px 40px 48px}}
.card{{background:#fffdf8;border:1px solid #e0d2b8;border-radius:14px;overflow:hidden;box-shadow:0 4px 0 #e3d8c4}}
.card img{{display:block;width:100%;height:auto;border-bottom:1px solid #e0d2b8}}
.body{{padding:14px 18px 16px}} h2{{margin:0 0 6px;font-size:18px}} .no{{color:var(--red)}}
.meta{{font-size:13px;color:var(--muted);margin-bottom:6px}} .ok{{color:#1f6b3a;font-weight:700}} .bad{{color:var(--red);font-weight:700}}
.metrics{{font-size:13px;color:#3c332b;background:#f7efe1;border-radius:8px;padding:6px 9px;margin:6px 0}}
.warn{{font-size:12px;color:#8a5a00;margin:4px 0}} .links{{margin-top:8px;display:flex;gap:16px;font-size:13px}}
a{{color:var(--red);text-decoration:none}} a:hover{{text-decoration:underline}}
</style></head>
<body>
<header><h1>{html.escape(meta.get('title') or deck_id)}</h1><div class="sub">{len(page_info)} 页 · 生成于 {summary['generatedAt']} · 静态合规：{"全部 PASS" if overall_pass else "存在 FAIL"} · PPT 验收：{"全部通过" if ppt_summary.get("allChecksPassed") else ("未运行" if not ppt_summary.get("available") else "存在未通过项")}</div></header>
<div class="grid">{''.join(cards)}
</div></body></html>'''
    with open(R('dist', 'gallery.html'), 'w', encoding='utf-8') as f:
        f.write(gallery)

    # ---------- console report ----------
    print('=' * 78)
    print('Deck: %s  (%s)  pages=%d  static=%s' % (deck_id, meta.get('title', ''), len(page_info), 'ALL PASS' if overall_pass else 'HAS FAIL'))
    print('%-4s %-5s %-5s %-6s %-22s %-22s %s' % ('page', 'qa', 'texts', 'minFnt', 'browser-vs-PPT-before', 'browser-vs-PPT-after', 'checks'))
    for pi in page_info:
        no = pi['no']
        vr = {}
        if ppt:
            for i, s in enumerate(ppt.get('slides', [])):
                if i < len(page_info) and page_info[i]['no'] == no:
                    vr = s.get('verification') or {}
        bb = vr.get('browserVsBefore'); aa = vr.get('browserVsAfter'); ck = vr.get('checks') or {}
        bbs = ('%.2f / %.2f%%' % (bb['meanAbs'], bb['changedPct'])) if bb else '-'
        aas = ('%.2f / %.2f%%' % (aa['meanAbs'], aa['changedPct'])) if aa else '-'
        cks = ('OK' if all(ck.values()) else 'CHECK') if ck else '-'
        print('%-4s %-5s %-5s %-6s %-22s %-22s %s' % (no, pi['verdict'], pi['textCount'], pi['minFont'], bbs, aas, cks))
    if ppt:
        print('PPT: converted=%s/%s  allChecksPassed=%s' % (
            sum(1 for s in ppt.get('slides', []) if s.get('convertOk')), len(page_info), ppt['verificationSummary']['allChecksPassed']))
    else:
        print('PPT: not verified (no qa/ppt-report.json) — preview/gallery generated without PPT metrics')
    print('dist/preview.png · dist/gallery.html' + (' · dist/before-after.png' if ppt else ''))
    print('qa/summary.json' + (' · qa/ppt-report.json · qa/ppt-report.txt' if ppt else ''))
    print('=' * 78)


if __name__ == '__main__':
    main()
