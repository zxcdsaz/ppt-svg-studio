// PPT SVG Studio · Gate 1 (static compliance) + browser render + text bbox checks.
// Usage: node validate.mjs <deck_dir> [page numbers...]
// Reads  <deck>/svg/page-NN.svg
// Writes <deck>/render/page-NN-browser.png, page-NN-1920.png, <deck>/qa/page-NN-qa.json
// Exit code 1 if any validated page has hard errors.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DECK = path.resolve(process.argv[2] || '.');
const only = process.argv.slice(3).map(s => s.replace(/^page-/i, '').replace(/\.svg$/i, '').replace(/^(\d)$/, '0$1'));
const env = process.env;
const pf86 = env['PROGRAMFILES(X86)'] || env.ProgramFiles || 'C:/Program Files (x86)';
const pf = env.ProgramFiles || env.PROGRAMFILES || 'C:/Program Files';
const lad = env.LOCALAPPDATA || path.join(env.USERPROFILE || 'C:/Users', 'AppData', 'Local');
const EXE = [
  env.PPT_SVG_BROWSER,
  `${pf86}/Microsoft/Edge/Application/msedge.exe`,
  `${pf}/Microsoft/Edge/Application/msedge.exe`,
  `${pf86}/Google/Chrome/Application/chrome.exe`,
  `${pf}/Google/Chrome/Application/chrome.exe`,
  `${lad}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean).find(p => fs.existsSync(p));
if (!EXE) { console.error('NO_BROWSER: install Edge or Chrome, or set PPT_SVG_BROWSER to the browser executable path'); process.exit(2); }

const SVG_DIR = path.join(DECK, 'svg');
const RENDER_DIR = path.join(DECK, 'render');
const QA_DIR = path.join(DECK, 'qa');
fs.mkdirSync(RENDER_DIR, { recursive: true });
fs.mkdirSync(QA_DIR, { recursive: true });
if (!fs.existsSync(SVG_DIR)) { console.error('NO_SVG_DIR: ' + SVG_DIR); process.exit(2); }

let pages = fs.readdirSync(SVG_DIR).filter(f => /^page-\d+\.svg$/i.test(f)).sort().map(f => f.match(/page-(\d+)\.svg/i)[1]);
if (only.length) pages = pages.filter(p => only.includes(p));
if (!pages.length) { console.error('NO_PAGES: no svg/page-NN.svg matched'); process.exit(2); }

const FORBIDDEN_TAGS = ['style', 'foreignObject', 'filter', 'mask', 'clipPath', 'pattern', 'symbol', 'use', 'marker', 'image', 'script', 'animate', 'animateTransform', 'animateMotion', 'set', 'iframe', 'video', 'audio'];
const ALLOWED_TAGS = ['svg', 'g', 'defs', 'linearGradient', 'radialGradient', 'stop', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan'];
const ALLOWED_FONTS = new Set(['microsoft yahei', 'arial']);

function staticChecks(raw) {
  const r = {};
  const t = raw.replace(/^\uFEFF/, '');
  r.bytes = Buffer.byteLength(raw, 'utf8');
  r.startsSvg = /^\s*<svg[\s>]/.test(t);
  r.endsSvg = /<\/svg>\s*$/.test(t);
  r.markdownFence = /```/.test(t);
  const head = t.slice(0, t.indexOf('>') + 1);
  r.rootAttrs = head.replace(/\s+/g, ' ');
  const vb = /viewBox\s*=\s*["']([^"']+)["']/.exec(t);
  r.viewBox = vb ? vb[1].trim().replace(/\s+/g, ' ') : null;
  const w = /\swidth\s*=\s*["']([^"']+)["']/.exec(head);
  const h = /\sheight\s*=\s*["']([^"']+)["']/.exec(head);
  r.width = w ? w[1] : null; r.height = h ? h[1] : null;
  r.hasXmlns = /xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(head);
  r.forbidden = {};
  for (const tag of FORBIDDEN_TAGS) { const m = t.match(new RegExp('<' + tag + '[\\s>/]', 'g')); if (m) r.forbidden[tag] = m.length; }
  r.allowedViolations = {};
  for (const m of t.matchAll(/<([a-zA-Z][a-zA-Z0-9:_-]*)[\s/>]/g)) {
    const tag = m[1];
    if (!ALLOWED_TAGS.includes(tag)) r.allowedViolations[tag] = (r.allowedViolations[tag] || 0) + 1;
  }
  const count = (tag) => (t.match(new RegExp('<' + tag + '[\\s>/]', 'g')) || []).length;
  r.counts = {};
  for (const tag of ['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'g', 'linearGradient', 'radialGradient', 'stop', 'defs']) r.counts[tag] = count(tag);
  r.classAttr = (t.match(/\sclass\s*=\s*["']/g) || []).length;
  r.cssVar = (t.match(/var\(--/g) || []).length;
  r.rgba = (t.match(/rgba?\(|hsla?\(/g) || []).length;
  r.eightHex = (t.match(/#[0-9a-fA-F]{8}\b/g) || []).length;
  r.externalRef = (t.match(/(?:href|xlink:href)\s*=\s*["']https?:/g) || []).length;
  r.importRule = (t.match(/@import/g) || []).length;
  r.stopOpacity = (t.match(/\bstop-opacity\s*=\s*["']/g) || []).length;
  r.dominantBaseline = (t.match(/dominant-baseline|alignment-baseline/g) || []).length;
  r.urlFillOnText = (t.match(/<text\b[^>]*fill\s*=\s*["']url\(/g) || []).length;
  r.transformOnText = (t.match(/<text\b[^>]*transform\s*=/g) || []).length;
  // every <text> must carry explicit font-family / font-size / fill
  const textTags = [...t.matchAll(/<text\b([^>]*)>/g)].map(m => m[1]);
  r.textTagCount = textTags.length;
  r.textMissingExplicit = textTags.filter(a => !/\bfont-family\s*=/.test(a) || !/\bfont-size\s*=/.test(a) || !/\bfill\s*=/.test(a)).length;
  const fams = [...t.matchAll(/font-family\s*=\s*["']([^"']+)["']/g)].map(m => m[1].split(',')[0].trim().replace(/^['"]|['"]$/g, ''));
  r.fontFamilies = [...new Set(fams)];
  r.badFonts = r.fontFamilies.filter(f => !ALLOWED_FONTS.has(f.toLowerCase()));
  r.rawGradientTextCount = (t.match(/<text\b[^>]*fill\s*=\s*["']url\(/g) || []).length;
  return r;
}

async function inPageChecks(page) {
  return await page.evaluate(() => {
    const out = {};
    const svg = document.querySelector('svg');
    if (!svg) { out.error = 'no svg element'; return out; }
    out.rootTag = svg.tagName;
    out.viewBoxAttr = svg.getAttribute('viewBox');
    const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : null;
    out.vbW = vb ? vb.width : null; out.vbH = vb ? vb.height : null;
    const sr = svg.getBoundingClientRect();
    const sx = vb && vb.width ? vb.width / sr.width : 1;
    const sy = vb && vb.height ? vb.height / sr.height : 1;
    const texts = [...svg.querySelectorAll('text')];
    const items = texts.map((el, i) => {
      const cr = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        i, text: el.textContent,
        x: +((cr.left - sr.left) * sx).toFixed(1), y: +((cr.top - sr.top) * sy).toFixed(1),
        w: +(cr.width * sx).toFixed(1), h: +(cr.height * sy).toFixed(1),
        fontSize: parseFloat(cs.fontSize), fontFamily: cs.fontFamily, fontWeight: cs.fontWeight,
        fill: cs.fill, fillOpacity: parseFloat(cs.fillOpacity), opacity: parseFloat(cs.opacity), anchor: cs.textAnchor,
        hasTransformAttr: el.hasAttribute('transform'),
      };
    });
    out.textCount = items.length;
    out.texts = items;
    out.fontSizes = {
      min: items.length ? Math.min(...items.map(t => t.fontSize)) : null,
      max: items.length ? Math.max(...items.map(t => t.fontSize)) : null,
      below13: items.filter(t => t.fontSize < 13).length,
      below16: items.filter(t => t.fontSize < 16).length,
      bold: items.filter(t => parseInt(t.fontWeight, 10) >= 700).length,
    };
    out.outOfCanvas = items.filter(t => t.x < -1 || t.y < -1 || t.x + t.w > 1281 || t.y + t.h > 721).map(t => ({ text: t.text.slice(0, 24), x: t.x, y: t.y, w: t.w, h: t.h }));
    out.outOfSafe40 = items.filter(t => t.x < 39 || t.y < 36 || t.x + t.w > 1241 || t.y + t.h > 682).map(t => ({ text: t.text.slice(0, 20), x: t.x, y: t.y, right: +(t.x + t.w).toFixed(1), bottom: +(t.y + t.h).toFixed(1) }));
    out.longLines = items.filter(t => t.text.replace(/[\s·・]/g, '').length > 28).map(t => ({ text: t.text.slice(0, 30), len: t.text.replace(/[\s·・]/g, '').length, fontSize: t.fontSize }));
    const overlaps = [];
    for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
      const A = items[a], B = items[b];
      const ix = Math.max(0, Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x));
      const iy = Math.max(0, Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y));
      if (ix > 1 && iy > 1) {
        const inter = ix * iy; const minArea = Math.min(A.w * A.h, B.w * B.h);
        if (inter / minArea > 0.2 && iy / Math.min(A.h, B.h) > 0.25) overlaps.push({ a: A.text.slice(0, 24), b: B.text.slice(0, 24), ix: +ix.toFixed(1), iy: +iy.toFixed(1), ratio: +(inter / minArea).toFixed(2) });
      }
    }
    out.textOverlaps = overlaps;
    // large shapes: gradient fill or transparency
    const largeGradientFills = [], largeTransparentFills = [];
    for (const el of svg.querySelectorAll('rect,circle,ellipse,line,polyline,polygon,path')) {
      const cr = el.getBoundingClientRect();
      const w = cr.width * sx, h = cr.height * sy; const area = w * h;
      if (area < 3000) continue;
      const cs = getComputedStyle(el);
      const fill = cs.fill;
      if (fill && fill !== 'none' && fill !== 'rgba(0, 0, 0, 0)') {
        if (fill.startsWith('url(') && area > 15000) largeGradientFills.push({ tag: el.tagName.toLowerCase(), area: Math.round(area) });
        let op = 1, n = el;
        while (n && n !== svg.parentNode) { const o = parseFloat(getComputedStyle(n).opacity); if (!isNaN(o)) op *= o; n = n.parentNode; }
        const fo = parseFloat(cs.fillOpacity);
        if (op * (isNaN(fo) ? 1 : fo) < 0.999) largeTransparentFills.push({ tag: el.tagName.toLowerCase(), area: Math.round(area), opacity: +(op * (isNaN(fo) ? 1 : fo)).toFixed(2), fill });
      }
    }
    out.largeGradientFills = largeGradientFills;
    out.largeTransparentFills = largeTransparentFills;
    const grads = { linear: svg.querySelectorAll('linearGradient').length, radial: svg.querySelectorAll('radialGradient').length };
    out.gradients = grads;
    out.gradientTotal = grads.linear + grads.radial;
    out.urlRefs = [...svg.querySelectorAll('*')].filter(e => { const f = e.getAttribute('fill'); return f && f.startsWith('url('); }).length;
    const tags = [...svg.querySelectorAll('*')].map(e => e.tagName.toLowerCase());
    out.domTags = [...new Set(tags)].sort();
    return out;
  });
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--force-device-scale-factor=1'] });
let failed = 0;
const all = [];
try {
  for (const p of pages) {
    const stem = `page-${p}`;
    const svgPath = path.join(SVG_DIR, `${stem}.svg`);
    const raw = fs.readFileSync(svgPath, 'utf8');
    const st = staticChecks(raw);
    const errors = [], warnings = [];
    const E = (m) => errors.push(m); const W = (m) => warnings.push(m);

    // --- static errors ---
    if (!st.startsSvg || !st.endsSvg) E(`SVG 不是以 <svg> 开头、</svg> 结尾的完整文件 (startsSvg=${st.startsSvg}, endsSvg=${st.endsSvg})`);
    if (st.markdownFence) E('文件中出现 ``` 代码围栏，应只输出纯 SVG');
    if (!st.hasXmlns) E('根元素缺少 xmlns="http://www.w3.org/2000/svg"');
    if (st.viewBox !== '0 0 1280 720') E(`viewBox 必须是 "0 0 1280 720"，实际: ${JSON.stringify(st.viewBox)}`);
    if (!st.width || !st.height) E('根元素缺少 width/height 属性');
    if (Object.keys(st.forbidden).length) E(`出现禁用元素: ${JSON.stringify(st.forbidden)}`);
    if (Object.keys(st.allowedViolations).length) E(`出现允许清单之外的元素: ${JSON.stringify(st.allowedViolations)}`);
    if (st.classAttr) E(`出现 class 属性 ×${st.classAttr}：禁止用 class/<style> 控制样式`);
    if (st.cssVar) E(`出现 CSS 变量 var(--…) ×${st.cssVar}`);
    if (st.rgba) E(`出现 rgba()/hsla() ×${st.rgba}：请用 6 位 hex 实色`);
    if (st.eightHex) E(`出现 8 位 hex 颜色 ×${st.eightHex}`);
    if (st.externalRef) E(`出现外链资源 href=http(s) ×${st.externalRef}`);
    if (st.importRule) E('出现 @import');
    if (st.stopOpacity) E(`出现 stop-opacity ×${st.stopOpacity}：禁止用渐变透明度做光晕/淡出`);
    if (st.dominantBaseline) E('出现 dominant-baseline / alignment-baseline：用明确的基线 y 控制垂直位置');
    if (st.urlFillOnText) E(`有 ${st.urlFillOnText} 个 <text> 使用渐变填充 fill="url(#…)"：文字必须用实色`);
    if (st.transformOnText) E(`有 ${st.transformOnText} 个 <text> 带 transform：请用 x/y 定位`);
    if (!st.textTagCount) E('没有任何 <text> 元素');
    if (st.textMissingExplicit) E(`有 ${st.textMissingExplicit}/${st.textTagCount} 个 <text> 未在标签内显式写明 font-family / font-size / fill`);
    if (st.badFonts.length) E(`使用了不允许的字体: ${st.badFonts.join(', ')}（只允许 Microsoft YaHei / Arial）`);
    if (st.counts.text && st.counts.text < 3) W('文本元素少于 3 个，确认内容是否完整');

    // --- browser render + DOM checks ---
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on('pageerror', e => consoleErrors.push(String(e)));
    await page.goto('file:///' + svgPath.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page.waitForTimeout(250);
    let dom = null;
    try { dom = await inPageChecks(page); } catch (e) { E('DOM 检查失败: ' + String(e)); }
    const png1280 = path.join(RENDER_DIR, `${stem}-browser.png`);
    await page.screenshot({ path: png1280 });
    await ctx.close();
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
    const page2 = await ctx2.newPage();
    await page2.goto('file:///' + svgPath.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page2.waitForTimeout(150);
    const png1920 = path.join(RENDER_DIR, `${stem}-1920.png`);
    await page2.screenshot({ path: png1920 });
    await ctx2.close();

    if (dom) {
      if (dom.error) E('页面没有可识别的 <svg> 根元素: ' + dom.error);
      else {
        if (dom.vbW !== 1280 || dom.vbH !== 720) E(`viewBox 解析结果不是 1280×720: ${dom.vbW}×${dom.vbH}`);
        if (dom.textCount === 0) E('DOM 中没有任何 <text>');
        const fs_ = dom.fontSizes || {};
        if (fs_.below13 > 0) E(`有 ${fs_.below13} 行文字字号 < 13px: ` + dom.texts.filter(t => t.fontSize < 13).slice(0, 4).map(t => `「${t.text.slice(0, 12)}」${t.fontSize}px`).join('、'));
        if (dom.outOfCanvas.length) E(`有 ${dom.outOfCanvas.length} 行文字超出画布: ` + dom.outOfCanvas.slice(0, 3).map(t => `「${t.text}」`).join('、'));
        if (dom.outOfSafe40.length) W(`有 ${dom.outOfSafe40.length} 行文字距画布边较近(<40px): ` + dom.outOfSafe40.slice(0, 3).map(t => `「${t.text}」(y=${t.y}, bottom=${t.bottom})`).join('、'));
        if (dom.textOverlaps.length) E(`有 ${dom.textOverlaps.length} 处文字相互重叠: ` + dom.textOverlaps.slice(0, 3).map(o => `「${o.a}」×「${o.b}」`).join('；'));
        if (dom.largeGradientFills.length) E(`有 ${dom.largeGradientFills.length} 个大面积图形(>15000px²)使用渐变填充: ` + JSON.stringify(dom.largeGradientFills.slice(0, 3)));
        if (dom.largeTransparentFills.length) E(`有 ${dom.largeTransparentFills.length} 个大面积图形(>3000px²)使用半透明填充: ` + JSON.stringify(dom.largeTransparentFills.slice(0, 3)));
        if (dom.gradientTotal > 2) W(`渐变数量为 ${dom.gradientTotal}（建议 ≤2，且仅用于 ≤8px 的细装饰）`);
        if (fs_.below16 > 0) W(`有 ${fs_.below16} 行文字 < 16px（注释/页码/小标签可接受，正文请保持 16–19px）`);
        if (fs_.bold === 0) W('没有任何粗体文字（font-weight="700"），检查标题层级');
        if (dom.longLines && dom.longLines.length) W(`有 ${dom.longLines.length} 行文字超过 28 个字符（确认未超出卡片宽度）: ` + dom.longLines.slice(0, 3).map(t => `「${t.text}」`).join('、'));
      }
    }
    if (consoleErrors.length) W('浏览器控制台报错: ' + consoleErrors.join(' | ').slice(0, 200));

    const verdict = errors.length ? 'FAIL' : 'PASS';
    if (verdict === 'FAIL') failed++;
    const rec = { page: p, svg: `svg/${stem}.svg`, verdict, errors, warnings, static: st, dom, render: { browser1280: `render/${stem}-browser.png`, browser1920: `render/${stem}-1920.png` } };
    fs.writeFileSync(path.join(QA_DIR, `${stem}-qa.json`), JSON.stringify(rec, null, 1), 'utf8');
    all.push(rec);
    console.log(`${verdict}  ${stem}  (${st.bytes} bytes, texts=${dom && dom.textCount}, minFont=${dom && dom.fontSizes && dom.fontSizes.min}, grads=${dom && dom.gradientTotal})`);
    for (const m of errors) console.log('   [ERROR] ' + m);
    for (const m of warnings) console.log('   [warn ] ' + m);
  }
} finally {
  await browser.close();
}
console.log(`\n${all.length - failed}/${all.length} PASS`);
process.exit(failed ? 1 : 0);
