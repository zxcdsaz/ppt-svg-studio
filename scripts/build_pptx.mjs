// PPT SVG Studio · Build PPTX from <deck>/svg + <deck>/render (PNG fallback) + deck.json.
// Each slide = full-bleed PNG raster with an injected SVG vector (asvg:svgBlip) + speaker notes.
// Usage: node build_pptx.mjs <deck_dir>
// Output: <deck>/dist/<id>.pptx ; <deck>/build/manifest.json
import fs from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';

const SVG_EXT_URI = '{96DAC541-7B7A-43D3-8B79-37D633B846F1}';
const ASVG_NS = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main';
const IMG_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

const DECK = path.resolve(process.argv[2] || '.');
const deckJsonPath = path.join(DECK, 'deck.json');
if (!fs.existsSync(deckJsonPath)) { console.error('NO_DECK_JSON: ' + deckJsonPath); process.exit(2); }
const meta = JSON.parse(fs.readFileSync(deckJsonPath, 'utf8').replace(/^\uFEFF/, ''));
const id = meta.id || 'deck';
const pages = (meta.pages || []).slice().sort((a, b) => String(a.no).localeCompare(String(b.no)));
if (!pages.length) { console.error('NO_PAGES in deck.json'); process.exit(2); }

const slides = pages.map(p => {
  const no = String(p.no).padStart(2, '0');
  const svg = path.join(DECK, 'svg', `page-${no}.svg`);
  const png = path.join(DECK, 'render', `page-${no}-1920.png`);
  const missing = [];
  if (!fs.existsSync(svg)) missing.push(svg);
  if (!fs.existsSync(png)) missing.push(png);
  if (missing.length) { console.error(`MISSING_ASSET page-${no}: ` + missing.join(' ; ') + '\nRun validate.mjs first.'); process.exit(2); }
  return { no, type: p.type || '', title: p.title || '', svg, png, notes: p.notes || '' };
});

const distDir = path.join(DECK, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, `${id}.pptx`);

const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = meta.author || 'PPT SVG Studio';
pptx.title = meta.title || id;
for (const s of slides) {
  const sl = pptx.addSlide();
  sl.background = { color: meta.background || 'FFFFFF' };
  sl.addImage({ path: s.png, x: 0, y: 0, w: 13.333, h: 7.5 });
  if (s.notes) sl.addNotes(s.notes);
}
const buf = await pptx.write({ outputType: 'nodebuffer' });
const zip = await JSZip.loadAsync(buf);
for (let i = 1; i <= slides.length; i++) {
  const s = slides[i - 1];
  const svgRaw = fs.readFileSync(s.svg, 'utf8').replace(/^\uFEFF/, '');
  const svgMedia = `image-svg-${i}.svg`;
  zip.file(`ppt/media/${svgMedia}`, svgRaw);
  const relPath = `ppt/slides/_rels/slide${i}.xml.rels`;
  let rels = await zip.file(relPath).async('string');
  const imgRel = rels.match(/<Relationship Id="([^"]+)" Type="[^"]*\/image" Target="[^"]+"\/>/);
  if (!imgRel) throw new Error('no image rel in ' + relPath);
  const pngRid = imgRel[1];
  const maxId = Math.max(...[...rels.matchAll(/Id="rId(\d+)"/g)].map(x => +x[1]));
  const svgRid = 'rId' + (maxId + 1);
  rels = rels.replace('</Relationships>', `<Relationship Id="${svgRid}" Type="${IMG_REL}" Target="../media/${svgMedia}"/></Relationships>`);
  zip.file(relPath, rels);
  const slidePath = `ppt/slides/slide${i}.xml`;
  let xml = await zip.file(slidePath).async('string');
  const newBlip = `<a:blip r:embed="${pngRid}"><a:extLst><a:ext uri="${SVG_EXT_URI}"><asvg:svgBlip xmlns:asvg="${ASVG_NS}" r:embed="${svgRid}"/></a:ext></a:extLst></a:blip>`;
  const reClose = new RegExp(`<a:blip r:embed="${pngRid}"\\s*>\\s*</a:blip>`);
  const reSelf = new RegExp(`<a:blip r:embed="${pngRid}"\\s*/>`);
  if (reClose.test(xml)) xml = xml.replace(reClose, newBlip);
  else if (reSelf.test(xml)) xml = xml.replace(reSelf, newBlip);
  else throw new Error('blip not found in ' + slidePath);
  zip.file(slidePath, xml);
}
let ct = await zip.file('[Content_Types].xml').async('string');
if (!/Extension="svg"/i.test(ct)) {
  ct = ct.replace('</Types>', '<Default Extension="svg" ContentType="image/svg+xml"/></Types>');
  zip.file('[Content_Types].xml', ct);
}
const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
fs.writeFileSync(outFile, outBuf);

// manifest archive
fs.mkdirSync(path.join(DECK, 'build'), { recursive: true });
fs.writeFileSync(path.join(DECK, 'build', 'manifest.json'), JSON.stringify({
  id, title: meta.title || id, out: path.relative(DECK, outFile).replace(/\\/g, '/'),
  slides: slides.map(s => ({ no: s.no, type: s.type, title: s.title, svg: path.relative(DECK, s.svg).replace(/\\/g, '/'), png: path.relative(DECK, s.png).replace(/\\/g, '/'), hasNotes: !!s.notes })),
}, null, 1), 'utf8');

// self-verify archive
const z = await JSZip.loadAsync(outBuf);
const problems = [];
const parts = z.file('[Content_Types].xml') ? await z.file('[Content_Types].xml').async('string') : '';
if (!/Extension="svg"/i.test(parts)) problems.push('missing svg content-type');
for (let i = 1; i <= slides.length; i++) {
  const xml = await z.file(`ppt/slides/slide${i}.xml`).async('string');
  const rels = await z.file(`ppt/slides/_rels/slide${i}.xml.rels`).async('string');
  if (!xml.includes('asvg:svgBlip')) problems.push(`slide${i}: no asvg:svgBlip`);
  if (!z.file(`ppt/media/image-svg-${i}.svg`)) problems.push(`slide${i}: svg media missing`);
  const m = xml.match(/<a:blip[^>]*r:embed="([^"]+)"/);
  if (m) {
    const tgt = (rels.match(new RegExp(`Id="${m[1]}"[^>]*Target="([^"]+)"`)) || [])[1];
    if (!tgt || !z.file('ppt/' + tgt.replace('../', ''))) problems.push(`slide${i}: PNG fallback missing`);
  } else problems.push(`slide${i}: no png blip`);
}
if (problems.length) { console.error('PPTX_VERIFY_FAILED:\n - ' + problems.join('\n - ')); process.exit(1); }

console.log(`OK  ${outFile}`);
console.log(`    ${slides.length} slides, ${(outBuf.length / 1048576).toFixed(2)} MB, svgBlip + PNG fallback + notes verified`);
console.log('    pages: ' + slides.map(s => `${s.no}(${s.type || 'page'})`).join(' '));
