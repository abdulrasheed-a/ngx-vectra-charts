# Changelog

All notable changes to `ngx-vectra-charts` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-11-27

### Added
- **64 Built-In Chart Types in `ngx-vectra-charts` (`ALL_CHART_TYPES`)**: Expanded `<oc-chart-viewer>` from 12 to **64 chart types** across 7 families:
  - *Column & Bar (14)*: `column`, `bar`, `clustered-bar`, `stacked-column`, `percent-stacked-column`, `stacked-bar`, `percent-stacked-bar`, `waterfall`, `pareto`, `lollipop`, `dumbbell`, `bullet`, `histogram`, `population-pyramid`.
  - *Line, Area & Combo (10)*: `line`, `spline`, `step-line`, `area`, `stacked-area`, `percent-stacked-area`, `range-area`, `range-column`, `combo`, `dual-axis-combo`.
  - *XY, Statistical & Financial (8)*: `scatter`, `bubble`, `error-bar`, `candlestick`, `ohlc`, `box-plot`, `violin`, `strip-plot`.
  - *Pie, Donut, Funnel & Pictorial (10)*: `pie`, `donut`, `semi-pie`, `nested-donut`, `variable-radius-pie`, `funnel`, `horizontal-funnel`, `pyramid`, `pictorial-stacked`, `waffle`.
  - *Gauges, Radar & Polar (8)*: `gauge`, `solid-gauge`, `clock-gauge`, `compass-gauge`, `radar`, `radar-area`, `polar-area`, `radial-bar`.
  - *Hierarchy & Trees (6)*: `treemap`, `sunburst`, `packed-circles`, `force-directed`, `partition`, `org-tree`.
  - *Flow, Matrix, Cloud & Timelines (8)*: `sankey`, `chord`, `arc-diagram`, `venn`, `heatmap`, `word-cloud`, `serpentine-timeline`, `spiral-timeline`.
- **4 Separate Tree-Shakeable Product Suites**:
  1. `ngx-vectra-charts` — `<oc-chart-viewer>` (64 chart types, zero `@angular/forms` dependency).
  2. `ngx-vectra-charts/maps` — `<oc-map-viewer>` (6 geo map modes: `choropleth`, `orthographic-globe`, `bubble-pins`, `pixel-map`, `honeycomb-tile`, `route-lines` with interactive zoom/reset).
  3. `ngx-vectra-charts/stock` — `<oc-stock-chart>` (multi-panel financial trading chart with `1M/3M/6M/YTD/1Y/ALL` range toolbar, `SMA`, `EMA`, `Bollinger Bands`, `RSI` oscillator panel, volume sub-panel, and interactive trendline drawing).
  4. `ngx-vectra-charts/gantt` — `<oc-gantt-chart>` (project timelines, task progress bars, diamond milestones, and dependency connector arrows).
  *(Plus `ngx-vectra-charts/studio` updated with all 64 chart types grouped by family.)*

## [1.6.0] - 2026-11-27

### Added
- **Pie & Donut Slice Hover Expansion (`pie.hoverScale` & `pie.hoverOffset`)**: Hovered or keyboard-focused slices in `pie` and `donut` charts now smoothly expand outward from the chart center (`hoverScale`, default `1.06`) with full-vibrancy highlight + elevation shadow (`drop-shadow`) and optional radial pull-out (`hoverOffset`, default `0` px). Driven by the existing outside-zone target transition state so moving inside a slice triggers zero extra Angular change-detection ticks.

## [1.5.0] - 2026-11-27

### Added
- **Configurable Tooltip Styling (`tooltip` & `tooltipColorMode`)**: Added `ChartTooltipOptions` (`colorMode: 'theme' | 'item'`, `background`, `textColor`, `borderColor`, `borderRadius`, `fontSize`, `padding`, `shadow`, `opacity`, `showSwatch`, `pointer`, `maxWidth`, `className`).
- **Automatic WCAG Contrast (`getReadableTextColor`)**: Exported pure luminance helper choosing `#ffffff` or `#0f172a` (`>= 4.5:1` contrast) for `'item'` and custom tooltip backgrounds.
- **Per-Item Formatter Color Overrides & Key-Value Rows**: `TooltipFormatterResult` now accepts `background`, `textColor`, `borderColor`, `subtitle`, and structured `{ label, value }` `extraLines`. Updated light/paper theme tooltips to crisp white cards (`#ffffff`) with subtle borders matching modern analytics cards.
- **Pointer Arrow & Studio Controls**: Added auto-flipping CSS pointer triangle (`pointer: true`) and a **Tooltip** configuration section in `ngx-vectra-charts/studio`.

## [1.4.0] - 2026-11-27

### Fixed
- **Duplicate Category Names (`NG0955` & Slice Colors/Keys)**: Replaced all category-text `@for ... track` expressions and shape IDs across all 12 chart types (`column`, `stacked-column`, `bar`, `line`, `area`, `combo`, `scatter`, `pie`, `donut`, `funnel`, `radar`, `gauge`) with index-based tracking (`rowIndex` and `${rowIndex}-${seriesKey}`). Preserved original `rowIndex` through `pieSlices` and `funnelStages` visibility pipelines so repeated category names receive distinct palette colors and independent legend toggle keys (`${rowIndex}:${category}`).
- **Outside-Zone Delegated Hover Performance**: Removed per-shape template `(mousemove)`, `(mouseleave)`, and `(focus)` bindings that triggered Angular zone ticks on every pixel moved. Attached passive delegated listeners once on the SVG wrapper inside `NgZone.runOutsideAngular()`, throttled pointer updates with `requestAnimationFrame`, wrote tooltip `style.transform` (`translate3d`) directly to the DOM element, and re-entered `NgZone` only when the hovered `(row, series)` target changes or `(pointClick)` / `(pointHover)` fires.

### Added
- **Dev-Mode Duplicate Category Warning**: Logs a single `console.warn` per dataset in `isDevMode()` when duplicate category labels are present, noting how to disambiguate tooltips via `subLabel` or `tooltipFormatter`.
- **Value Sanitizing & Negative Scale Support**: Added `sanitizeNumericValue()` across every chart geometry builder so `null`, `undefined`, `NaN`, `Infinity`, numeric strings (`"1,450.25"`), and negative values render cleanly with zero `"NaN"` SVG path artifacts.
- **Category X-Axis Label Overflow Strategy (`axis.labelStrategy`)**: Added `'wrap' | 'rotate' | 'thin'` (plus flat `labelStrategy` alias; default `'wrap'`) to automatically word-wrap to category slot width, rotate dense labels at `-38°`, or thin overlapping intermediate labels.

## [1.3.0] - 2026-11-27

### Added
- **Configurable Donut Center Label (`pie.centerLabel` / `centerLabel`)**: Supports `true` (default `"Total"` + sum), `false` (empty center), custom `string` (single-line `"Won"` or multi-line `"Won\n142"`), `{ title?: string; value: string }`, or `(total, formattedTotal) => ...` callback.

## [1.2.0] - 2026-11-27

### Added
- **Staggered RAF Animation (`animate`)**: Per-bar/slice cubic-out tweening (`animate: boolean | { duration: number; stagger: number }`) where bar heights, horizontal widths, and value labels smoothly grow together by index.
- **Pie & Donut Collision Avoidance**: Automatic vertical label relaxation, outside polyline leader connectors, `labelMinPercent` threshold (default `3%`), and dynamic outer radius clamping so labels never clip or overlap.
- **Custom Value Formatter (`valueFormatter`)**: `(val, row?, series?) => string` applied to axis ticks, bar/point labels, and default tooltips.
- **Fixed Value Axis Range (`valueAxisMin`, `valueAxisMax`)**: Lock min/max scale bounds on vertical and horizontal charts.
- **Minimum Bar Stub (`minBarSize`)**: Render a visible pixel sliver for `0` or near-zero stages without altering underlying data or labels.
- **Grouped Configuration Surface & Generics**: `ChartConfig<TRow>` generic row typing plus nested `legend`, `bars`, `axis`, `labels`, and `pie` option groups (with full flat-option backward compatibility).
- **Accessibility (WCAG AA)**: `role="img"` + summarized `aria-label` on SVG, `tabindex="0"` + keyboard Enter/Space/Focus tooltip & click support on data marks, `aria-pressed` on legend buttons, high-contrast theme tokens, and optional SVG pattern fills (`usePatterns: true`).
- **Interaction Outputs**: `(pointClick)`, `(pointHover)`, and `(seriesToggle)` Angular `output()` emitters.
- **Immutable Palettes & Registry**: `Object.freeze(CHART_PALETTES)` with `registerPalette(name, colors)` and `getPalette(name)`.
- **SSR Safety (`isPlatformBrowser`)**: Guarded `ResizeObserver`, `document`, `XMLSerializer`, and `Image` calls for Angular SSR / hydration compatibility.
- **Point Decimation**: Automatic bucket decimation (`maxRenderPoints`, default `600`) for large line/area/scatter series.
- **Secondary Entry Point (`ngx-vectra-charts/studio`)**: Isolated `FormsModule` dependency to `ngx-vectra-charts/studio` so `<oc-chart-viewer>` stays lean.
- **Unit Tests & CI**: Added Jasmine unit tests and GitHub Actions CI + provenance release workflow.

## [1.1.0] - 2026-11-27

### Added
- Custom `colors[]` override, compact K/M/B formatting, dynamic left tick padding, `maxBarWidth`, `hideZeroLabels`, `frameless` mode, multi-line category `subLabel`, `tooltipFormatter`, `legendPosition`, `legendShape`, and fixed pixel `height`.

## [1.0.0] - 2026-11-27

### Added
- Initial release of native Angular SVG chart viewer and interactive studio.
