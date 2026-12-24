# PPT 安全 SVG 规范（PPT-Safe SVG Subset）

> 目标：让一张 1280×720 的整页 SVG 在 **PowerPoint 2016+ 里原样显示** 与 **“转换为形状”后可编辑** 两种状态下都保持保真。
> 生成每一页 SVG 前读一遍；`scripts/validate.mjs` 会按本规范做静态检查。

## 1. 输出格式与画布

- 只输出一个完整的 `<svg>…</svg>`；**不要** Markdown 代码围栏、不要解释文字、不要 `<?xml?>` 之外的杂项。
- 根元素必须带：
  `xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"`
- 画布 16:9（1280×720 用户单位）。所有坐标以画布左上角为原点。
- 可在根或 `<g>` 上写 `font-family` 兜底，但**每个 `<text>` 必须自带完整文字样式**（见第 5 节）。

## 2. 允许的元素

仅允许：

```text
<svg> <g> <defs> <linearGradient> <radialGradient> <stop>
<rect> <circle> <ellipse> <line> <polyline> <polygon> <path>
<text> <tspan>
```

元素名与属性名按规范大小写（`viewBox` 例外）。`<g>` 只用于逻辑分组（可带 `id`、`font-family`、`fill` 等继承属性），**不要**在 `<g>` 上挂 `filter/clip-path/opacity/style/class/transform` 做视觉效果。

## 3. 禁止的元素、属性与写法

| 禁止 | 说明 / 实测后果 |
|---|---|
| `<style>`、`class`、CSS 变量 `var(--…)` | PowerPoint 对 CSS 选择器支持不完整；行为不可预期 |
| `<filter>`、`feDropShadow`、`feGaussianBlur` 等 | **最高危**：PowerPoint 原样模式会丢失被滤镜包裹的卡片填充（卡片变白、白字隐形）；转换后可能多出/丢掉底色 |
| `<mask>`、`<clipPath>`、`clip-path` | 装饰被裁切异常或整个裁剪组丢失（如点阵/同心圆溢出） |
| `<pattern>` | 底纹在 PowerPoint 中丢失 |
| `<symbol>`、`<use>`、`<marker>`、`<image>`、`<foreignObject>`、`<script>`、`<iframe>`、`<video>`、`<audio>` | 不支持或安全风险 |
| `<animate>`、`<animateTransform>`、`<animateMotion>`、`<set>` | 静态页不需要动画 |
| 外部资源：`href="http…"`、`@import`、网络字体、外链图片 | 离线/转换必坏；资产必须全部内联为矢量形状 |
| `rgba()`、`hsla()`、8 位 hex（`#RRGGBBAA`） | PowerPoint 不支持；用 6 位 hex +（如需）`fill-opacity`，但大面积禁止透明（见下） |
| 大面积元素用 `fill="url(#…)"` 渐变 | 见第 4 节 |
| 文字渐变填充 `<text fill="url(#…)">` | 实测：PPT 原样模式某些渐变文字**整段消失**，或转形状后颜色大变 |
| `<text transform=…>`、`<text opacity=…>`、文字 `filter` | 字体/位置/颜色在转换时不确定 |
| `dominant-baseline`、`alignment-baseline` | PowerPoint 支持差；用明确的基线 `y` 控制垂直位置 |

## 4. 颜色、填充与透明度

1. **颜色一律 6 位十六进制实色**：`#A61C28`、`#FFFDF8`。
2. **卡片、面板、色块、背景等大面积区域（约 > 15000 px²）必须实色填充**：
   - 卡片：实色底 + 实色描边（`stroke` + `stroke-width="1~1.5"`），圆角用 `rx`（建议 10–18）。
   - 需要层次：用同色系明度差（如 `#FFFDF8` / `#F7EFE1` / `#EFE4D0`），不要用透明度或渐变。
   - 需要阴影感：可在卡片下方叠一张向下偏移 3–4px、大 2–4px 的**实色浅暖灰/浅米色**圆角矩形（如 `#E7DAC6`），再在上面放正常卡片；不要用滤镜，也不要 `opacity`。
3. **渐变（`linearGradient`/`radialGradient`）只允许用于细装饰**：高度或宽度 ≤ 8px 的竖条/横条/细线（如标题侧装饰条、顶部细边）。每页不超过 2 个渐变；**不要**用 `stop-opacity` 做淡出光晕。
4. **透明度**：不要在面积 > 3000 px² 的元素上使用 `opacity`、`fill-opacity`、`stop-opacity` 小于 1。小装饰（小圆点、细线）可用 `opacity="0.9"` 之类，能不用就不用。
5. 装饰图形的描边可用 `stroke="#D9B36C"`；不要用半透明白色叠层提亮。

## 5. 文字（可编辑性的核心）

1. **所有文字必须是 `<text>` / `<tspan>`**，绝不转成 `<path>` 轮廓。
2. **逐行独立**：每行一个 `<text>` 元素，或同一 `<text>` 内用 `<tspan x="…" dy="…">`；不要依赖自动换行（SVG 没有自动换行）。
3. **每个 `<text>` 直接写全**：`x`、`y`、`font-family`、`font-size`、`font-weight`、`fill`；可选 `text-anchor="middle|end"`、`letter-spacing`。
   - 正确：`<text x="84" y="214" font-family="Microsoft YaHei" font-size="17" font-weight="400" fill="#FFFDF8">坚持党的全面领导，深入学习贯彻</text>`
   - 不要依赖 `<style>` 或只靠祖先 `<g>` 继承。
4. **字体只用两种**：`Microsoft YaHei`（中文与粗体标题）、`Arial`（纯数字/英文标注可用）。不要用 `PingFang SC`、`Noto Sans SC`、`Source Han Sans`、`Georgia`、`Times New Roman`、`SimSun`、`KaiTi` 等。
5. **字号下限 13px**；建议层级：

| 用途 | 字号 | 字重 |
|---|---|---|
| 封面主标题 | 48–72（两行可 44–60） | 700 |
| 内容页主标题 | 30–40 | 700 |
| 眉题 / 小标题 | 14–16 | 400 或 700（可加 `letter-spacing="1"`） |
| 卡片标题 | 20–24 | 700 |
| 正文 / 条目 | 16–19 | 400（强调可 700） |
| 注释 / 页脚 / 页码 | 13–14 | 400 |

6. **颜色**：浅底卡片配深色字（如 `#241D19` / `#2B2320`，次要文字 `#6B5F52`）；深色/红色卡片配 `#FFFDF8` 或 `#F8E7CF`；金色文字只用在深色底上（如 `#E9C57C` / `#D9B36C`）。
7. **换行**：
   - 正文 17px 时，每行 ≤ 24 个汉字；19px 时 ≤ 21 个；16px 时 ≤ 25 个。按语义断行，不要把一个词拆开。
   - 行距 26–32px（约字号的 1.55–1.7 倍）。
   - 右对齐/居中文字的 `x` 用 `text-anchor="end"` / `"middle"`，并确保 bbox 不越过卡片内边距。
8. **不要**改字造词、不要中英混排装饰性英文（除非原文有）；数字与单位照抄原文。

## 6. 几何与版式硬约束

| 规则 | 数值 |
|---|---|
| 画布 | 1280 × 720 |
| 内容安全边距 | 重要内容距四边 ≥ 40px（推荐左右 48/56px，顶 38–40px，底 36–40px） |
| 卡片间距 | ≥ 20px（推荐 20–24px） |
| 卡片内边距 | 文字距所在卡片边缘 ≥ 20px（推荐左 28–32px、上 24–28px） |
| 页眉竖条 | 例如 `x=48, y=40, w=6, h=68, rx=3`，可贯穿眉题与主标题两行 |
| 眉题基线 | y ≈ 56–60（字号 14–16） |
| 主标题基线 | y ≈ 108–120（字号 30–38）；与眉题基线差 ≥ 主标题字号 + 12px |
| 主标题底部到正文/首卡 | ≥ 12px（推荐 16–24px） |
| 页脚 / 页码 | y ≈ 690–704；页码放右下角，避让卡片 |

- 封面不受内容页页眉规则限制，但仍需 ≥ 40px 安全边距（大面积色块可贴边，或留 48–56px 外边距，二选一并在全篇封面/结尾保持一致）。
- 装饰（同心圆、菱形、星、引号、序号块等）必须完整位于画布内，且不覆盖任何文字。
- **自检**：文字不得超出所属卡片边界；任意两个 `<text>` 的 bbox 不重叠（面积重叠 ≤ 较小者 20%）。

## 7. 信息忠实

- 只使用给定内容；允许不改变原意的精简、断行、加序号。
- 不新增数据、机构名、口号、英文翻译、日期；不确定的内容宁可不写。
- 必须保留的关键词/标题/引语逐条核对。

## 8. 输出前自检清单

- [ ] 只有一个 `<svg>`，根属性完整，纯代码无围栏/解释
- [ ] 没有禁用元素/属性（style/class/filter/mask/clipPath/pattern/use/symbol/image/foreignObject/动画/rgba/8位hex/外链）
- [ ] 卡片全是实色；渐变只出现在 ≤8px 的装饰条；无大面积透明度
- [ ] 所有文字是 `<text>`，每行独立，显式 `x y font-family font-size font-weight fill`，实色、无 transform
- [ ] 字体只有 `Microsoft YaHei` / `Arial`；最小字号 ≥ 13px
- [ ] 所有文字在画布内、在所属卡片内、互不重叠；卡片间距 ≥ 20px、卡内边距 ≥ 20px
- [ ] 文案与给定内容一致，无编造；关键信息齐全
