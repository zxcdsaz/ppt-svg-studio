# PPT SVG Studio · 整页 SVG → 可编辑 PPTX

> 一个给 AI Agent 用的 PPT 制作技能：按「PPT 安全子集」逐页生成 1280×720 整页 SVG，自动质检，再打包成 PPTX，并在真实 Microsoft PowerPoint 里一键“转换为形状”——每个字都能编辑，版式不走样。

---

## 这是什么

市面上的 AI PPT 大多两条路：套模板，或者生成一页“好看的图片”。前者的设计千篇一律，后者放进 PowerPoint 后改不动字。

**PPT SVG Studio** 走第三条路——把「顶级设计公司的工作流」和「PowerPoint 的真实兼容性」一起写进 Agent 的提示词与脚本：

1. **先策划，再设计**：需求/大纲 → 逐页策划（上屏文案 + Bento 版式）→ 统一风格规范 → 逐页生成整页 SVG（1280×720）。
2. **把坑消灭在生成阶段**：只用「PPT 安全子集」——实色卡片、真实 `<text>`、简单几何图形；禁止滤镜、半透明光晕、渐变填充卡片、渐变文字、`clipPath`/`pattern`/`<style>` 等在 PowerPoint 里会坏掉的写法。
3. **脚本自动验收**：静态合规检查 + 浏览器渲染 + 文字重叠/出界检测 → 打包 PPTX（嵌入 SVG + PNG 回退 + 讲者备注）→ **调用真实 PowerPoint 执行“转换为形状”** → 逐页比对转换前后与浏览器渲染的像素偏差、统计可编辑文本。
4. **两份成品**：`dist/<id>.pptx`（嵌入 SVG，展示最稳）+ `dist/<id>-editable.pptx`（已转换为原生形状，可直接改字）。

### 为什么不是“让 AI 直接生成 SVG 再拖进 PPT”？

因为大多数模型默认生成的“炫技 SVG”在 PowerPoint 里会严重走样。我们做了同模型、同内容的横评：

| 提示词组 | 禁用元素 | 浏览器 vs PPT 原样（偏差 / 变化像素） | 浏览器 vs 转形状后 | 结果 |
|---|---|---|---|---|
| A · 原帖裸版 Bento 提示词 | filter×3, clipPath×2, pattern×1 | 9.08 / 12.2% · 46.20 / 32.2% | 28.50 / 44.1% · 28.29 / 52.0% | 转后圆角丢、渐变平、点阵消失；原样模式下红卡被冲白 |
| B · 开源仓库加强版提示词 | filter×3, clipPath×2, style+class | 60.69 / 53.4% · 2.72 / 4.0% | 14.34 / 20.6% · 10.04 / 9.0% | 原样模式卡片填充全丢、主文案（渐变文字）整段消失 |
| **C · 本技能的 PPT 安全子集** | **无** | **0.40 / 0.9% · 0.78 / 1.8%** | **3.48 / 3.4% · 8.57 / 6.9%**（仅字形边缘） | **通过：16/16、30/30 文本可编辑，版面配色保持** |

> 同一批测试还验证了：直接用某开源复刻仓库的成品 PPTX，22 页里 2 页转换后严重失真、1 页明显变样，根因都是 `filter` 与 `fill-opacity`。所以本技能把“真实 PowerPoint 转形状验收”做成必需的质量门，而不是只检查 PPTX 压缩包结构。

---

## 工作流

```mermaid
flowchart LR
  A[需求/大纲<br>brief · outline] --> B[逐页策划 + style.md<br>上屏文案 · Bento 版式 · 实色规范]
  B --> C[逐页生成 SVG<br>prompts/03-page-svg.md<br>PPT 安全子集]
  C --> D{Gate 1 · 2<br>validate.mjs + 人工目检}
  D -- 违规/溢出/失衡 --> C
  D -- 全部 PASS --> E[build_pptx.mjs<br>嵌入 SVG + PNG 回退 + 备注]
  E --> F[convert_pptx.ps1<br>PowerPoint 转换为形状]
  F --> G{Gate 3 · finalize.py<br>原样/转后保真 + 文本可编辑}
  G -- 超阈值 --> C
  G -- 通过 --> H[交付<br>嵌入版 PPTX + 可编辑版 PPTX<br>预览图 · 画廊 · 逐页 SVG]
```

### 三道质量门

| 质量门 | 工具 | 检查内容 | 标准 |
|---|---|---|---|
| **Gate 1 · 静态合规** | `scripts/validate.mjs` | 纯 SVG、`viewBox="0 0 1280 720"`；禁用元素/属性；大面积渐变/半透明；文字渐变/transform/未显式写样式；字体白名单；最小字号；文字出界/重叠；大面积渐变/透明度（DOM 计算） | 有硬错误退出码 1；全部 PASS 才可打包 |
| **Gate 2 · 人工目检** | 看 `render/page-NN-browser.png` | 文字是否溢出卡片、对比度、页眉间距、卡片间距/留白、对齐、信息是否完整、风格是否一致 | 按 `references/qa-checklist.md` 清单逐页过 |
| **Gate 3 · PowerPoint 验收** | `convert_pptx.ps1` + `finalize.py` | 每页 `SVGEdit` 转形状；原样/转后导出 PNG 与浏览器渲染比对；递归统计原生形状、文本形状与文本内容 | 原样 `meanAbs ≤ 2.5` 且 `changed ≤ 3%`；转后 `meanAbs ≤ 10` 且 `changed ≤ 8%`；文本形状数 ≥ 源文本数；目检无丢字/错位/丢色 |

（`meanAbs` 为 1920×1080 截图的逐像素平均绝对差，范围 0–255；`changed%` 为最大通道差 > 24 的像素占比。）

---

## 特性

- **PPT 安全子集规范**（`references/ppt-safe-svg-spec.md`）：允许/禁止的元素、实色与渐变政策、逐行 `<text>` 显式样式、字体字号、几何边距、页眉规则——全部来自实测失效机理，不是凭空规定。
- **三套实色配色 + 版式配方**（`references/design-playbook.md`）：政务红金 / 商务藏青 / 墨绿清雅；封面、内容页主次 Bento、三栏、四宫格 KPI、时间线、数据页、结尾页的坐标级配方；安全装饰母题库（同心圆、菱形、星形、徽章、引号、序号块）。
- **提示词模板**（`prompts/03-page-svg.md`）：核心生成提示词；另有 `01-outline.md`（金字塔大纲）与 `02-page-plan.md`（逐页策划稿）。
- **自动质检 + 可视化**：`validate.mjs` 同时产出 1280×720 与 1920×1080 PNG、QA JSON；`finalize.py` 产出 `preview.png`、`before-after.png`、可点击的 `gallery.html` 与 `summary.json`。
- **PPTX 打包**：`build_pptx.mjs` 用 PptxGenJS 生成 16:9 幻灯片（PNG 打底 + 讲者备注），再向 OOXML 注入 `asvg:svgBlip` 让 PowerPoint 原样显示矢量 SVG；旧环境/预览可回退 PNG。
- **PowerPoint 自动化验收**：`convert_pptx.ps1` 通过 COM 调用 `CommandBars.ExecuteMso("SVGEdit")`（=右键“转换为形状”），逐页导出前后 PNG 并统计原生形状/文本。
- **提示词与模型无关**：任何能写 SVG 的模型都可以；质量由 Gate 1–3 兜底。横评时使用的是 DeepSeek V4.1 Flash 1214。

---

## 环境要求

| 依赖 | 要求 | 说明 |
|---|---|---|
| 操作系统 | Windows 10/11 x64 | PowerPoint 自动化验收仅 Windows 支持；其它系统可完成到“嵌入 SVG 的 PPTX”，再手动转换 |
| Node.js | ≥ 18（推荐 22/24） | 运行校验、打包脚本；技能代码为标准 ESM |
| Python | ≥ 3.10，含 `Pillow`、`numpy` | `finalize.py` 图像比对与预览图；`pip install pillow numpy` |
| 浏览器 | Microsoft Edge 或 Chrome | `validate.mjs` 用 Playwright-core 驱动本机浏览器渲染；可用 `PPT_SVG_BROWSER` 指定路径 |
| PowerPoint | Microsoft PowerPoint 2016+ 桌面版（可选） | 仅 Gate 3 自动“转换为形状”需要；没有时跳过并提示用户手动转换 |
| 字体 | Microsoft YaHei（微软雅黑）、Arial | SVG 与 PPT 中只使用这两种字体 |

---

## 安装

```bash
git clone https://github.com/zxcdsaz/ppt-svg-studio.git
cd ppt-svg-studio
npm install                 # 或 node scripts/setup.mjs --install
node scripts/setup.mjs      # 环境自检：Node / 依赖 / 浏览器 / PowerPoint / 字体 / Python
```

`setup.mjs` 的 `npm deps`、`Browser`、`Python + Pillow + numpy` 是必需项；只有 `PowerPoint desktop` 为 `[FAIL]` 时仍可使用（跳过 Gate 3）。

### 放到各 Agent 宿主里

宿主只需能读取 `SKILL.md` 并执行本地命令。`SKILL.md` 中的 `<skill_dir>` 指本技能目录：LobsterAI 等支持占位符的宿主会自动替换；其它宿主请让 Agent 把它替换为绝对路径。

| 宿主 | 放置位置 | 备注 |
|---|---|---|
| **OpenCode** | 项目 `.opencode/skills/ppt-svg-studio/` 或全局 `~/.config/opencode/skills/ppt-svg-studio/` | 放好后会自动发现；用 `@ppt-svg-studio` 显式调用，或直接说“做一套 PPT” |
| **Claude Code** | 项目 `.claude/skills/ppt-svg-studio/` 或全局 `~/.claude/skills/ppt-svg-studio/` | 安装依赖后即可使用 |
| **LobsterAI / 办公助手** | 安装目录 `resources/SKILLs/ppt-svg-studio/`（内置）或 `<userData>/SKILLs/ppt-svg-studio/`（我的） | 离线环境请把装好 `node_modules/` 的整个目录一起放入；本技能的 `SKILL.md` 已按 `<skill_dir>` 约定编写 |
| **其它 Agent 框架** | 任意技能/工具目录 | 告知 Agent：“先读 `SKILL.md`，把 `<skill_dir>` 换成本目录绝对路径，然后按其工作流执行” |

> 离线/内网部署：在有网络的机器上执行一次 `npm install`，把生成的 `node_modules/` 随技能目录一起拷贝即可；运行时脚本不联网。

---

## 快速开始

### 对 Agent 说

```
用 ppt-svg-studio 把这份提纲做成一套 10 页左右的 PPT，政务红金风，要可编辑版
把 article.md 整理成 12 页汇报幻灯片
用 PPT 视觉设计做一套季度经营分析 PPT，商务藏青风
```

Agent 会在当前工作目录建立 `ppt-<slug>/`，按工作流产出：

```
ppt-<slug>/
├─ deck.json / brief.md / style.md / pages/        # 策划与风格规范
├─ svg/page-01.svg …                               # 逐页源 SVG（唯一设计源）
├─ render/page-01-browser.png、page-01-1920.png   # 浏览器渲染稿
├─ qa/page-01-qa.json、ppt-report.json、summary.json、ppt/   # 质检与验收证据
├─ build/manifest.json
└─ dist/
   ├─ <id>.pptx              # 嵌入 SVG（+PNG 回退 + 讲者备注）
   ├─ <id>-editable.pptx     # PowerPoint 已“转换为形状”的原生可编辑版
   ├─ preview.png / before-after.png / gallery.html
```

### 验证安装

```bash
node scripts/setup.mjs
```

必需项（Node / npm 依赖 / 浏览器 / Python + Pillow + numpy）全部 `[ OK ]` 即可开始使用。想手动验证生成链路：让 Agent 先生成 2 页 SVG，再按下方「脚本说明」依次执行 `validate.mjs` → `build_pptx.mjs` → `convert_pptx.ps1` → `finalize.py`；验收表最后一行应为 `allChecksPassed=True`。

---

## 脚本说明

| 脚本 | 作用 | 用法 |
|---|---|---|
| `scripts/setup.mjs` | 环境自检；`--install` 在技能目录执行 `npm install` | `node scripts/setup.mjs [--install]` |
| `scripts/validate.mjs` | Gate 1 静态合规 + 浏览器渲染（1280×720、1920×1080）+ 文本 bbox 出界/重叠/大面积渐变/透明度检测；输出 `qa/page-NN-qa.json` | `node scripts/validate.mjs <deck_dir> [页码…]`；有硬错误退出码 1 |
| `scripts/build_pptx.mjs` | 读取 `deck.json`，PNG 打底 + 注入 `asvg:svgBlip` + 备注，生成 `dist/<id>.pptx` 并自检 zip | `node scripts/build_pptx.mjs <deck_dir>` |
| `scripts/convert_pptx.ps1` | 复制为 `<id>-editable.pptx` → PowerPoint COM 逐页导出转换前 PNG → `SVGEdit` 转形状 → 导出转换后 PNG → 统计形状与文本 → 写 `qa/ppt-report.json` | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/convert_pptx.ps1 -DeckDir <deck_dir>` |
| `scripts/finalize.py` | 计算浏览器 vs 原样/转后的像素偏差，生成 `preview.png`、`before-after.png`、`gallery.html`、`summary.json`、`ppt-report.txt` 并打印验收表 | `python scripts/finalize.py <deck_dir>` |

`deck.json` 最小格式：

```json
{
  "id": "party-2027",
  "title": "强基·聚力·正风 协同共进",
  "author": "机关党委",
  "background": "F5EFE3",
  "pages": [
    { "no": "01", "type": "cover",   "title": "封面",     "notes": "开场讲稿…" },
    { "no": "02", "type": "content", "title": "总体思路", "notes": "讲解要点…" }
  ]
}
```

---

## 目录结构

```
ppt-svg-studio/
├─ SKILL.md                          # 主入口：何时使用、工作流、质量门、硬规则、常见失败→处理
├─ package.json / package-lock.json  # Node 依赖：playwright-core、pptxgenjs、jszip
├─ prompts/
│  ├─ 01-outline.md                  # 金字塔结构大纲（JSON）
│  ├─ 02-page-plan.md                # 逐页策划稿（上屏文案 + 版式规划）
│  └─ 03-page-svg.md                 # ★ 核心：PPT 安全子集整页 SVG 提示词（{{STYLE_BLOCK}} / {{PAGE_CONTENT}}）
├─ references/
│  ├─ ppt-safe-svg-spec.md           # PPT 安全子集规范（允许/禁止/字号/几何/自检）
│  ├─ design-playbook.md             # 3 套配色、字号层级、各页型 Bento 版式配方、安全装饰母题库
│  ├─ ppt-pitfalls.md                # PowerPoint 失效模式、实测数据、验收阈值
│  ├─ qa-checklist.md                # Gate 1–3 清单、返工规则、评分参考
│  └─ example-walkthrough.md         # 样例写法拆解（封面 + 内容页）
├─ scripts/                          # setup / validate / build_pptx / convert_pptx.ps1 / finalize.py
├─ README.md
└─ LICENSE
```

---

## 已知限制

- **PowerPoint 版本**：自动转形状验收在 Microsoft PowerPoint 16.0 实测；WPS、早期 Office 2016、macOS PowerPoint / Keynote 未自动验证。对外交付时建议直接给 `-editable.pptx`（已是原生形状，不依赖目标端解析 SVG）。
- **没有 PowerPoint 的机器**：仍会生成嵌入 SVG 的 PPTX，但无法自动转形状与验收；请在有 PowerPoint 的电脑上选中图片 → 右键“转换为形状”（或“图形格式 → 转换为形状”）。
- **字体**：SVG 与转换后的文本使用 Microsoft YaHei / Arial；目标机器缺字体时会替换，需自行确认显示效果。
- **文本度量微差**：转换为原生文本后，字宽/抗锯齿会与浏览器渲染有极微小差异（表现为转后偏差 3–9 的主要来源），版式与配色不变，属预期现象。
- **不支持动画/复杂图表**：每页是一张静态设计稿；图表用基础图形与文字表达，不生成可交互图表对象。需要可编辑图表或频繁改数时，建议文字密集页改用原生 PPT 编辑工具或宿主自带编辑器。
- **横评样本规模**：兼容性结论来自 1 个模型、2 页 × 3 组提示词的单次生成以及两套开源成品的 22 页测试；换模型/主题后视觉观感可能不同，但 Gate 1–3 的失效机理与验收标准不变。

---

## 实测与致谢

- 实测数据、失效机理与阈值：[`references/ppt-pitfalls.md`](references/ppt-pitfalls.md)
- 思路来源：linux.do 帖子《应该是目前最强的 PPT Agent，附上完整思路分享》公开的“策划稿 / Bento Grid / 整页 SVG 进 PowerPoint”思路，以及基于该帖的开源复刻 `ProgrammerDream/AI-PPT-Project`。本仓库的「PPT 安全子集」规范、提示词模板、校验/验收脚本与横评均为独立整理与实现；PowerPoint 的失效机理均以本机实测为准。

## 许可

[MIT](LICENSE) © 2026 zxcdsaz
