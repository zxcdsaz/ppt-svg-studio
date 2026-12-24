---
name: ppt-svg-studio
version: 1.0.0
description: 用「PPT 安全子集」整页 SVG 流水线，把主题、提纲或素材制作成设计感强的整套幻灯片，并交付可在 PowerPoint 中一键转为可编辑形状的 PPTX。用户要求做 PPT、演示文稿、汇报材料、路演 deck、把提纲或文章转成幻灯片、生成整页 SVG 幻灯片、把 SVG 做成可编辑 PPTX，或验收 PPT 在 PowerPoint 里的保真度时调用。不用于只修改已有 PPTX 里的少量文字，也不用于纯文字大纲写作。
---

# PPT SVG Studio

把内容变成“好看且进得了 PowerPoint”的整套幻灯片：

**逐页策划 → 按 PPT 安全子集生成整页 SVG（1280×720）→ 浏览器渲染与合规质检 → 打包 PPTX（嵌入 SVG + PNG 回退 + 讲者备注）→ PowerPoint 实测“转换为形状”并验收保真度。**

> 为什么必须是“安全子集”：实测发现裸 SVG 在 PowerPoint 里会出现 `<filter>` 导致卡片填充丢失、径向/半透明光晕把卡片冲白、渐变文字整段消失、`fill-opacity` 失效、`clipPath/pattern` 被丢弃、转换后圆角/渐变变形。本技能把这些问题消灭在生成阶段，**任何阶段都不要放宽约束**（证据见 `references/ppt-pitfalls.md`）。

## 何时使用

- 用户给一个主题、提纲、文章或素材，要求做 PPT / 演示文稿 / 汇报 / 路演 / 宣讲课件
- 用户已有大纲，要求“做成好看的 PPT”“做成可编辑的 PPTX”
- 用户要求“整页 SVG 幻灯片”“SVG 转可编辑 PPT”“AI PPT Agent”
- 验收已有 SVG 页面在 PowerPoint 中是否保真、是否可编辑

不适用：只改现有 PPTX 的几行文字；只要文字大纲、不要成品；纯数据图表分析。

> 与其它 PPT 技能的协作：需要“设计感强的整套视觉稿 + 转换为形状后可编辑的 PPTX”时用本技能；只修改已有 `.pptx` 的局部文字/图表/版式，或使用宿主自带的实时 PPT 编辑器时，请用对应的编辑能力。

---

## 环境与依赖

`<skill_dir>` 指本技能所在目录：LobsterAI 会在加载时替换成实际路径；OpenCode、Claude Code 等宿主没有这个占位符时，请把它替换为本技能目录的绝对路径（如 `C:/Users/you/skills/ppt-svg-studio`）。以下命令中的路径都基于它解析。

- **Node.js 18+**（推荐 22/24）
- **Python 3.10+**：需要 `Pillow`、`numpy`（`pip install pillow numpy`，或使用宿主随包 Python）
- **Microsoft Edge 或 Chrome**（Windows 自带 Edge 即可；也可用 `PPT_SVG_BROWSER` 环境变量指定浏览器路径）
- **Windows 桌面版 PowerPoint 2016+**（仅阶段 6“转形状验收”需要；非 Windows 或没有 PowerPoint 时跳过自动验收，交付后提示用户手动“转换为形状”）
- 字体：**Microsoft YaHei（微软雅黑）**、Arial（Windows 自带）
- npm 依赖：`playwright-core`、`pptxgenjs`、`jszip`（见 `package.json`）。首次使用前在技能目录执行 `node scripts/setup.mjs --install` 安装到 `<skill_dir>/node_modules/`（只需联网一次），之后可离线使用
- **离线宿主（内网部署）**：若依赖已随技能安装好（`node_modules/` 存在），不要再执行 `npm install`、`pip install` 或联网更新；缺少依赖时如实告诉用户，不要联网补装。

## 先读哪些文件

| 文件 | 何时读 |
|---|---|
| `references/ppt-safe-svg-spec.md` | **生成任何 SVG 之前必读**：允许/禁止的元素、颜色、文字、字号、几何规则 |
| `references/design-playbook.md` | 定风格、选配色、搭版式时：三套配色、字号层级、各页型版式配方 |
| `prompts/03-page-svg.md` | **核心提示词**：每页 SVG 用它（把 C 组提示词模板化） |
| `prompts/01-outline.md` | 没有现成提纲时，生成金字塔结构 JSON 大纲 |
| `prompts/02-page-plan.md` | 把大纲变成逐页“上屏文案 + 版式规划” |
| `references/qa-checklist.md` | 质检、返工判定、验收阈值 |
| `references/ppt-pitfalls.md` | 遇到 PPT 失真时查原因；也用于向用户解释为什么这么约束 |
| `references/example-walkthrough.md` | 想看一个完整成品是怎么写的（党委提纲封面 + 总体思路页的版式拆解，无图片） |

---

## 工作区结构

在当前工作目录下创建 `ppt-<slug>/`（下称 `[DECK]`，用绝对路径操作）：

```
ppt-<slug>/
├─ deck.json                 # 元数据 + 页面清单（build 脚本依赖）
├─ brief.md                  # 需求确认：受众/目的/页数/风格/素材/约束
├─ context.md                # 可选：检索到的事实与来源
├─ outline.json              # 可选：结构化大纲
├─ style.md                  # 风格规范（色板/字号/页眉页脚/卡片规则）
├─ pages/page-01.md …        # 逐页上屏文案 + 版式提示 + 备注
├─ svg/page-01.svg …         # 模型生成的整页 SVG（唯一设计源）
├─ render/page-01-browser.png、page-01-1920.png
├─ qa/page-01-qa.json、ppt-report.json、ppt-report.txt、summary.json、ppt/
├─ build/manifest.json
└─ dist/
   ├─ <id>.pptx              # 嵌入 SVG（+PNG 回退 + 备注），原样展示用
   ├─ <id>-editable.pptx     # PowerPoint 里已“转换为形状”的原生可编辑版
   ├─ preview.png / before-after.png / gallery.html
```

`deck.json` 最小格式：

```json
{
  "id": "party-2027",
  "title": "强基·聚力·正风 协同共进",
  "author": "机关党委",
  "background": "F5EFE3",
  "pages": [
    { "no": "01", "type": "cover",   "title": "封面",     "notes": "开场 30 秒讲稿…" },
    { "no": "02", "type": "content", "title": "总体思路", "notes": "讲解要点…" }
  ]
}
```

- `no` 两位数，与 `pages/`、`svg/` 文件名一致。
- `notes` 写入 PPTX 讲者备注（可留空）。
- `background` 是 6 位 hex（不带 `#`）。

---

## 工作流

### 阶段 0 · 环境检查

```bash
node "<skill_dir>/scripts/setup.mjs"
```

检查 Node / Python / Pillow / numpy / Edge|Chrome / PowerPoint / 字体 / npm 依赖。缺 npm 依赖时运行 `node "<skill_dir>/scripts/setup.mjs" --install`（需要一次联网；离线宿主请直接使用已随包携带的 `node_modules`）。只有 `PowerPoint desktop` 一项 `[FAIL]` 时仍可继续，只是阶段 6 不能自动“转换为形状”。

### 阶段 1 · 需求与内容（brief → outline → context）

1. **已有提纲/文章/材料**（文档、粘贴文本、上一轮对话产物）：以用户材料为准，只做提炼与分页，不改观点、不增事实。写入 `pages/`。
2. **只有主题**：
   - 需要时向用户确认 3–4 件事：受众与场景、页数与时长、风格偏好、必含内容/禁用内容。
   - 用户希望直接开始时，按合理默认执行并在 `brief.md` 里标明“假设”，不要卡住。
   - 写 `brief.md`：主题、受众、目的、页数预算、风格、素材来源、事实/口径约束。
3. **大纲**：已有结构就直接用；没有就按 `prompts/01-outline.md` 生成 `outline.json`（金字塔原理：结论先行、以上统下、归类分组、逻辑递进；输出 `cover / table_of_contents / parts / end_page`）。
4. **事实检索（可选）**：需要外部事实或数据时用可用的检索能力查证，把要点 + 来源记入 `context.md`。离线/无网络时只用用户材料。**绝不编造数据、政策、机构名、口号、英文标语**；查不到就改用定性表述。
5. **页数建议**：普通汇报 8–14 页（封面 + 正文 + 结尾）；超 16 页先和用户确认。

### 阶段 2 · 逐页策划 + 风格系统

1. 用 `prompts/02-page-plan.md` 或手工，为每页写 `pages/page-NN.md`：
   - 页面类型（封面 / 章节页 / 内容页 / 数据页 / 流程时间线 / 结尾页）
   - 眉题、主标题
   - 各卡片/分组的上屏文案（**精炼、可直接上屏**）
   - 版式提示（选哪种 Bento 组合，见 playbook）
   - 给设计的备注
   - 上屏文案长度：主标题 ≤ 18 个汉字（正式长标题可保留），卡片标题 ≤ 10 字，要点 ≤ 20 字；**可做不改变原意的精简与分行**。
2. 写 `style.md`：从 `references/design-playbook.md` 选一套配色预设或按主题定制（只能是**实色 hex**），定下：主色/深色/金色点缀/底色/卡片色/描边色/正文色；字号层级；页眉/页脚/页码位置；卡片圆角/描边；允许的装饰母题（竖条、菱形、同心圆、印章、引号等）。全篇共用一份。
3. 写 `deck.json`（见上）。
4. **字号粗规则**：字体只用 `Microsoft YaHei` / `Arial`；封面主标题 48–72px、内容页主标题 30–40px 粗体、眉题 14–16px、卡片标题 20–24px 粗体、正文 16–19px、最小 13px（尽量不用 13px 以下）。

### 阶段 3 · 逐页生成 SVG（核心）

对每一页：

1. 读 `prompts/03-page-svg.md`，把 `{{STYLE_BLOCK}}` 替换为 `style.md` 的实色规范、`{{PAGE_CONTENT}}` 替换为 `pages/page-NN.md`（可带一行版式建议）。
2. **每页单独一次生成**：由当前模型逐页直接生成并写入 `<DECK>/svg/page-NN.svg`（或对每页起独立子任务并行，并行 ≤ 4；只给该页完整提示词与输出路径）。
   - 输出必须是纯 SVG 文本：`<svg …>` 开头、`</svg>` 结尾，**无 Markdown 代码围栏、无解释文字**。
3. 写法参照 `references/example-walkthrough.md`（扁平结构、实色卡片、独立 `<text>`、简单几何装饰；含封面与内容页的版式拆解）。
4. **跨页一致**：所有页共用同一套色板/字体/页眉结构/页码样式/装饰母题；内容页版式可按 playbook 轮换，但页眉基线、边距、卡片圆角、主色保持一致。
5. **不要边生成边“美化”**：不加滤镜、光晕、半透明叠层、渐变卡片、渐变文字、`clipPath`、`pattern`、`<style>`——这些正是会在 PowerPoint 里坏掉的东西。

### 阶段 4 · 质检与返工（Gate 1 合规 + Gate 2 目检）

```bash
node "<skill_dir>/scripts/validate.mjs" "[DECK]"            # 全部页
node "<skill_dir>/scripts/validate.mjs" "[DECK]" 02         # 只查/只重渲第 02 页
```

脚本做什么：静态合规检查（硬错误/警告）→ Edge/Chrome 无头渲染 1280×720 与 1920×1080 PNG 到 `render/` → 文本 bbox 出界/重叠检查 → 写出 `qa/page-NN-qa.json`；有硬错误时退出码非 0。

**硬错误（必须修，按 `references/ppt-safe-svg-spec.md`）**：
- 文件不是纯 `<svg>…</svg>`、缺 `xmlns`、`viewBox` 不是 `0 0 1280 720`
- 出现任何禁用元素/属性：`style/class/filter/mask/clipPath/pattern/symbol/use/marker/image/foreignObject/script/animate*/set`、CSS 变量、`rgba()/hsla()`、8 位 hex、外链资源、`@import`
- 大面积元素使用渐变/`url(#…)` 填充，或使用 `opacity/fill-opacity/stop-opacity < 1`
- 文字使用渐变填充、`transform`、`dominant-baseline/alignment-baseline`，或 `<text>` 未显式写 `font-family/font-size/fill`
- 字体不属于 `Microsoft YaHei` / `Arial`；字号 < 13px
- 文字出画布、文本相互重叠（重叠面积 > 较小者 20%）

**返工方式**：把 `qa/page-NN-qa.json` 的 `errors` 原文追加进该页提示词：“只修复以下问题，保持版式与文案不变” → 重新生成整页 SVG → 重新 validate；每页最多 3 轮。3 轮不过就简化版式/装饰后重写该页。

**人工目检（每页 PNG 必看，不能只信脚本）**：对照 `references/qa-checklist.md` 的 Gate 2 清单——文字是否溢出卡片边界、对比度是否足够、页眉间距、卡片间距与留白、对齐、信息是否完整、是否有孤字/失衡、是否与其它页风格一致。发现问题同样返工。

**全部页面 PASS 才进入打包。**

### 阶段 5 · 打包 PPTX

```bash
node "<skill_dir>/scripts/build_pptx.mjs" "[DECK]"
```

- 读取 `deck.json` → `dist/<id>.pptx`：16:9；每页以 1920×1080 PNG 打底并注入 SVG（`asvg:svgBlip`，PNG 作回退），写入讲者备注；脚本自检 zip 结构。
- 输出后确认每页都用了最新的 `render/page-NN-1920.png` 与 `svg/page-NN.svg`。

### 阶段 6 · PowerPoint 转形状与验收（Gate 3）

```bash
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<skill_dir>/scripts/convert_pptx.ps1" -DeckDir "[DECK]"
python "<skill_dir>/scripts/finalize.py" "[DECK]"
```

> 如果当前 shell 找不到 `powershell.exe`（PATH 未包含系统目录），改用完整路径：`C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`（Git Bash 写法 `/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`）。

- `convert_pptx.ps1`：把 `dist/<id>.pptx` 复制为 `dist/<id>-editable.pptx` → PowerPoint COM 打开 → 逐页导出 `qa/ppt/<id>-sNN-before.png` → 选中 SVG 图形执行 `CommandBars.ExecuteMso("SVGEdit")`（=右键“转换为形状”）→ 导出 `-after.png` → 递归统计形状/文本形状/文本内容 → 保存并写 `qa/ppt-report.json`。
- `finalize.py`：计算 浏览器 vs PPT 原样 / 转形状后 的像素偏差，生成 `dist/preview.png`、`dist/before-after.png`、`dist/gallery.html`、`qa/summary.json`，打印验收表。
- **验收阈值**（实测经验值，见 `references/ppt-pitfalls.md`）：

| 项 | 目标 | 说明 |
|---|---|---|
| convertOk | 全部 true | 每页 SVG 图形都能转成形状 |
| 可编辑文本 | 文本形状数 ≥ 源 `<text>` 数，关键词无缺失 | 允许 1 个 `<text>` 拆成多个形状，不可少关键文字 |
| 浏览器 vs PPT 原样 meanAbs / changed% | **≤ 2.5 / ≤ 3%** | C 组实测 0.40–0.78 / 0.9–1.8% |
| 浏览器 vs 转形状后 meanAbs / changed% | **≤ 10 / ≤ 8%**，且目检无丢字/错位/丢色 | C 组实测 3.48–8.57 / 3.4–6.9%，差异只在字形边缘 |

- 任何一页超阈值 → 打开 `before/after` PNG 对照定位 → 99% 是混入了 `filter`/渐变叠层/渐变文字/半透明/`clipPath`/`pattern`/`<style>` → 修 SVG → 重跑阶段 4 → 6。
- **没有 PowerPoint 的环境**（或 `setup.mjs` 报 PowerPoint `[FAIL]`）：跳过 `convert_pptx.ps1`；`finalize.py` 仍可生成预览/画廊（但不会有转形状验收）。向用户说明：可在装有 Microsoft PowerPoint 的电脑上选中图片 → 右键“转换为形状”（或“图形格式 → 转换为形状”）得到可编辑形状。**不要伪造验收数据。**
- WPS / Office 2016 / macOS 未在本技能中自动验证；交付时说明以 Microsoft PowerPoint 2016+ 实测为准，WPS 对 SVG 的兼容性更弱。

### 阶段 7 · 交付与汇报

- 交付清单（回复用户时列明路径）：
  - `dist/<id>.pptx`（嵌入 SVG 版：展示最稳、体积小）
  - `dist/<id>-editable.pptx`（已转换为原生形状：每个字可直接编辑）
  - `dist/preview.png` / `dist/before-after.png` / `dist/gallery.html`（浏览器可点开看每页 SVG）
  - `svg/page-NN.svg`（源文件，可继续改）
- 如果宿主提供文件交付/登记工具（例如 LobsterAI 的 `lobster_deliver_file`），可用它把最终 PPTX 登记到用户指定路径；没有时直接给出工作区内的绝对路径即可。
- 汇报内容：页数与文件路径、验收指标摘要（原样偏差、转后文本形状数）、人工目检备注、任何假设或待补内容。
- 局部返工：改 `pages/` 或 `style.md` 后只重生成受影响页，再按需重跑阶段 4–6。

---

## 硬规则速查（写 SVG 时贴在眼前）

- 根：`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">…</svg>`，纯 SVG，无围栏/解释。
- 只用：`svg g defs linearGradient radialGradient stop rect circle ellipse line polyline polygon path text tspan`。
- 不用：`style/class/filter/mask/clipPath/pattern/symbol/use/marker/image/foreignObject/script/animate*/set`、CSS 变量、`rgba()/hsla()`、8 位 hex、外链。
- 卡片和大面积色块 = **实色 hex**；不加半透明叠层、光晕、渐变填充的卡片；渐变只用于 ≤ 8px 的装饰条/细线（可不用）。
- 文字 = 真 `<text>`；每行独立写全 `x y font-family font-size font-weight fill`（可加 `text-anchor`）；实色填充；不加 `transform`；不用 `dominant-baseline`。
- 字体只用 `Microsoft YaHei`（微软雅黑）或 `Arial`；字号：封面主标题 48–72、内容主标题 30–40 粗体、眉题 14–16、卡片标题 20–24 粗体、正文 16–19、最小 13。
- 几何：内容距画布边 ≥ 40px；卡片间距 ≥ 20px；卡内文字距卡片边 ≥ 20px；文字不溢出卡片、不重叠；装饰不压文字、不出画布。
- 页眉（内容页）：左侧 6px 宽竖条（如 x=48,y=40,w=6,h=68,rx=3）+ 眉题（y≈58）+ 主标题（基线 y≈110–118）；主标题底部到正文 ≥ 12px。
- 只使用给定内容，不编造数据/机构/口号/英文标语。

---

## 常见失败 → 处理

| 现象 | 原因 | 处理 |
|---|---|---|
| PPT 原样模式下卡片变白/透明、白字看不见 | `<g filter>` 包裹卡片，PPT 不执行滤镜并丢填充 | 删除 filter 与伪阴影滤镜；用实色卡片 + 实色描边/偏移浅色块 |
| PPT 原样模式下彩色卡片被冲成淡粉/发白 | 径向渐变/半透明叠层（`stop-opacity`）盖在卡片上 | 删除叠层；卡片只留实色，装饰只用细线/小图形 |
| PPT 原样模式下某段文字消失 | 渐变填充文字（`fill="url(#…)"`） | 文字改实色 `fill` |
| 转换后雷达图/图形变成实心色块 | `fill-opacity` 在转换时失效 | 大面积不用半透明；用更浅的实色或仅保留描边 |
| 转换后圆角变直角、渐变变纯色 | 圆角/渐变卡片在转形状时被简化 | 卡片以实色为主，不依赖渐变建立层级 |
| validate 报“大面积渐变/透明度” | 给卡片用了渐变或 `opacity` | 改实色；需要层次就换邻近色（浅一档/深一档） |
| 全部 PASS 但页面平庸 | 版式太保守 | 按 playbook 换 Bento 组合、加允许的装饰母题（细金线、菱形、同心圆、引号、序号块），别动安全规则 |

---

## 模型与并行建议

- 提示词与模型无关：当前模型或用户指定模型都可以；质量取决于对安全规则的遵守度，**任何模型产物都必须过 Gate 1–3**。
- 页与页之间相互独立时可并行生成（每页独立子任务，≤ 4 个并发）；返工只重跑失败页。
- 想要视觉更“贵”的方向（仅限安全范围内）：更讲究的实色配色（深红/墨绿/藏青/酒红 + 米白 + 金铜色）、更多留白、大字号、衬线感靠粗体与间距模拟、几何徽章/同心圆/印章/编号块/引号装饰、实色图标（圆/多边形/路径）。
