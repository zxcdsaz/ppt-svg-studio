// PPT SVG Studio · Environment check (+ optional npm install)
// Usage: node setup.mjs [--install]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const install = process.argv.includes('--install');
const rows = [];
const add = (name, ok, detail) => rows.push({ name, ok, detail });

// Node
const nodeMajor = parseInt(process.versions.node.split('.')[0], 10);
add('Node.js', nodeMajor >= 18, process.versions.node + (nodeMajor >= 18 ? '' : ' (need >=18)'));

// npm deps
const need = ['playwright-core', 'pptxgenjs', 'jszip'];
let missingDeps = [];
for (const dep of need) {
  const ok = fs.existsSync(path.join(SKILL, 'node_modules', dep));
  if (!ok) missingDeps.push(dep);
}
if (install && missingDeps.length) {
  console.log('Installing npm deps in ' + SKILL + ' ...');
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: SKILL, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) console.log('npm install failed, exit=' + r.status);
  missingDeps = need.filter(dep => !fs.existsSync(path.join(SKILL, 'node_modules', dep)));
}
add('npm deps', missingDeps.length === 0, missingDeps.length ? 'missing: ' + missingDeps.join(', ') + '  →  node scripts/setup.mjs --install' : need.join(', '));

// Browser
const env = process.env;
const pf86 = env['PROGRAMFILES(X86)'] || env.ProgramFiles || 'C:/Program Files (x86)';
const pf = env.ProgramFiles || env.PROGRAMFILES || 'C:/Program Files';
const lad = env.LOCALAPPDATA || path.join(env.USERPROFILE || 'C:/Users', 'AppData', 'Local');
const browsers = [
  env.PPT_SVG_BROWSER,
  `${pf86}/Microsoft/Edge/Application/msedge.exe`,
  `${pf}/Microsoft/Edge/Application/msedge.exe`,
  `${pf86}/Google/Chrome/Application/chrome.exe`,
  `${pf}/Google/Chrome/Application/chrome.exe`,
  `${lad}/Google/Chrome/Application/chrome.exe`,
].filter(Boolean);
const browser = browsers.find(p => fs.existsSync(p));
add('Browser (Edge/Chrome)', !!browser, browser || 'not found — install Edge or Chrome, or set PPT_SVG_BROWSER');

// PowerPoint
const pptPaths = [
  'C:/Program Files/Microsoft Office/root/Office16/POWERPNT.EXE',
  'C:/Program Files (x86)/Microsoft Office/root/Office16/POWERPNT.EXE',
];
const ppt = pptPaths.find(p => fs.existsSync(p));
add('PowerPoint desktop', !!ppt, ppt ? ppt : 'not found — Gate 3 (convert-to-shape) will be skipped; manual convert in PowerPoint still possible');

// Fonts
const f1 = fs.existsSync('C:/Windows/Fonts/msyh.ttc') || fs.existsSync('C:/Windows/Fonts/msyh.ttf');
const f2 = fs.existsSync('C:/Windows/Fonts/arial.ttf');
add('Fonts', f1 && f2, 'Microsoft YaHei=' + (f1 ? 'ok' : 'MISSING') + ', Arial=' + (f2 ? 'ok' : 'MISSING'));

// Python + PIL + numpy
const py = spawnSync('python', ['-c', 'import sys,PIL,numpy;print(sys.version.split()[0],PIL.__version__,numpy.__version__)'], { encoding: 'utf8' });
add('Python + Pillow + numpy', py.status === 0, py.status === 0 ? py.stdout.trim() : 'missing — need python with pillow & numpy (pip install pillow numpy)');

// PowerShell
const PS_FULL = 'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
const psExe = fs.existsSync(PS_FULL) ? PS_FULL : 'powershell.exe';
const ps = spawnSync(psExe, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], { encoding: 'utf8' });
add('Windows PowerShell', ps.status === 0, ps.status === 0 ? 'v' + ps.stdout.trim() : 'not found (needed for PowerPoint COM)');

console.log('\nPPT SVG Studio · environment check  (' + SKILL + ')');
for (const r of rows) console.log(`  ${r.ok ? '[ OK ]' : '[FAIL]'} ${r.name.padEnd(26)} ${r.detail}`);
const essential = rows.filter(r => ['Node.js', 'npm deps', 'Browser (Edge/Chrome)', 'Python + Pillow + numpy'].includes(r.name));
const ok = essential.every(r => r.ok);
console.log(ok ? '\nREADY (essential deps OK).' : '\nNOT READY: fix [FAIL] items above.');
process.exit(ok ? 0 : 1);
