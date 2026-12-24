# 质检清单与验收标准（Gate 1–3）

每页都要依次通过三道门。脚本能给客观项，**目检不能省**。

## Gate 1 · 静态合规（`scripts/validate.mjs` 硬错误）

一页出现以下任何一项即 FAIL（退出码非 0），必须返工：

- [ ] 文件不是纯 `<svg …>…</svg>`（有 Markdown 围栏、前后解释文字、缺失开头/结尾）
- [ ] 根元素缺少 `xmlns="http://www.w3.org/2000/svg"`，或 `viewBox` 不是 `0 0 1280 720`
- [ ] 出现禁用元素：`style` `foreignObject` `filter` `mask` `clipPath` `pattern` `symbol` `use` `marker` `image` `script` `animate` `animateTransform` `animateMotion` `set` `iframe` `video` `audio`
- [ ] 出现 `class=`、`var(--`、`rgba(`、`rgb(`、`hsla(`、8 位 hex、`http(s)` 外链 `href`、`@import`
- [ ] 大面积图形（bbox 面积 > 15000 px²）用 `fill="url(#…)"`（渐变）
- [ ] 大面积元素（bbox 面积 > 3000 px²）使用 `opacity/fill-opacity/stop-opacity < 1`
- [ ] 任意 `<text>` 使用渐变填充 `fill="url(…)"`、`transform=`、`dominant-baseline`、`alignment-baseline`
- [ ] 任意 `<text>` 没有内联写全 `font-family`、`font-size`、`fill`
- [ ] 字体不在 `Microsoft YaHei` / `Arial`（含 fallback 列表只认这两个）
- [ ] 字号 < 13px
- [ ] 文字 bbox 超出画布，或两个 `<text>` bbox 重叠 > 较小者面积的 20%
- [ ] `<text>` 数量为 0

**警告（不阻塞，但要逐条看）**：

- 文字距画布边 < 40px（眉题/页码允许略近，但 y 不应 < 36）
- 渐变数量 > 2；正文 < 16px 的行较多；无 `font-weight="700"` 的标题可能性
- 缺失目录、页码不一致等（人工看）

## Gate 2 · 浏览器渲染目检（看 `render/page-NN-browser.png`）

逐页对照：

- [ ] **文字是否溢出卡片**：每一行都在所属卡片内部，距边缘 ≥ 20px；最后一行不贴底
- [ ] **卡片间距 ≥ 20px**，没有叠压；对齐（左边缘/顶部/等宽）整齐
- [ ] **页眉**：眉题与主标题不贴；主标题底部到下方卡片/正文有明显空隙（≥12px）；竖条不压字
- [ ] **层级**：视觉焦点唯一且明确（最大或最深的卡片给了核心信息）；不是所有卡片一样大一样重
- [ ] **对比度**：浅底深字、深底浅字、红底白/浅金字；金色字只出现在深底或足够深的铜金色在浅底
- [ ] **可读性**：正文 ≥16px、最小 ≥13px；长段落每行 ≤24 个汉字且按语义断行；行距舒适
- [ ] **留白与平衡**：页面不空不挤；没有孤字、落单的小碎片、明显歪斜；边缘留白一致
- [ ] **装饰**：不压文字、不出画布；同心圆/菱形/引号/徽章不喧宾夺主
- [ ] **内容忠实**：对照 `pages/page-NN.md` 逐项核对关键词/数字/引语，无遗漏、无编造、无自创英文
- [ ] **一致性**：与其它页同一套色板、字体、页眉位置、页码样式；与 `style.md` 一致
- [ ] 如页面是封面/结尾/章节页：与内容页规则区分，但仍同属一套视觉系统

发现任何一项问题：在提示词里明确写出问题（可附上脚本坐标/错误）后只重生成该页；最多 3 轮，仍不达标就简化版式或换用 `design-playbook.md` 中更稳的版式配方。

## Gate 3 · PowerPoint 验收（Windows + PowerPoint）

运行 `convert_pptx.ps1` + `finalize.py` 后检查：

- [ ] 每页 `convertOk=true`
- [ ] `textShapeCount` ≥ 源 `<text>` 数；`texts` 包含该页所有关键文案（对照页面内容）
- [ ] 浏览器 vs PPT 原样：`meanAbs ≤ 2.5` 且 `changed% ≤ 3`
- [ ] 浏览器 vs 转形状后：`meanAbs ≤ 10` 且 `changed% ≤ 8`
- [ ] 目检 `before-after.png`：before 无发白/变透明/缺字；after 无丢字、无错位、无丢色、无圆角/装饰崩坏
- [ ] 汇总 PPTX 结构：转后 `editable.pptx` 每页 `<p:sp>` 原生形状、无 `<p:pic>`、无 `asvg:svgBlip`、`<a:t>` 文本节点 > 0

**任一页超阈值**：

1. 先看 `before` 是否走样 → 多半是 `filter`、径向/半透明叠层、渐变文字、`pattern`、`clipPath`、`<style>`。
2. 再看 `after` 是否走样 → 多半是渐变/圆角卡片、`fill-opacity`、文字 transform。
3. 用 `validate.mjs` 的 errors/warnings + 原始 SVG 搜索定位；修完重跑 Gate 1→3。
4. 不要靠改阈值“通过”；阈值是实测出来的底线。

## 交付前最终核对

- [ ] `deck.json` 页数与 `pages/`、`svg/`、`render/`、`dist/` 一致，`no` 连续
- [ ] `dist/<id>.pptx` 与 `dist/<id>-editable.pptx` 都是最新构建（修改 SVG 后重跑过阶段 5–6）
- [ ] `dist/preview.png`、`dist/before-after.png`、`dist/gallery.html` 已生成且内容正确
- [ ] 未验证项（如 WPS、缺 PowerPoint、缺字体）已在交付说明里如实写明
- [ ] 无编造内容；占位/待补信息已标出

## 评分参考（用于自评或对用户汇报）

| 维度 | 1 | 3 | 5 |
|---|---|---|---|
| 视觉表现 | 像草稿 | 干净但普通 | 有明确设计语言、焦点突出、耐看 |
| 信息忠实 | 有增删改写 | 基本忠实 | 逐项对应、无误无增 |
| 版式可读 | 挤/空/小字 | 可读但平淡 | 层级清晰、留白舒适、投屏可读 |
| PPT 原样保真 | 大块变色/缺字 | 局部走样 | 与浏览器肉眼无差 |
| 转后可编辑 | 丢字/错位 | 可编辑但明显变色 | 文字全部可编辑，版面配色保持 |
