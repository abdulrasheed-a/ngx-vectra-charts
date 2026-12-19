export type ChartType =
  // 1-14: Column, Bar & Categorical XY
  | 'column'
  | 'bar'
  | 'stacked-column'
  | 'percent-stacked-column'
  | 'stacked-bar'
  | 'percent-stacked-bar'
  | 'clustered-bar'
  | 'waterfall'
  | 'pareto'
  | 'lollipop'
  | 'dumbbell'
  | 'bullet'
  | 'histogram'
  | 'population-pyramid'
  // 15-24: Line, Area, Range & Combo
  | 'line'
  | 'spline'
  | 'step-line'
  | 'area'
  | 'stacked-area'
  | 'percent-stacked-area'
  | 'range-area'
  | 'range-column'
  | 'combo'
  | 'dual-axis-combo'
  // 25-32: Scatter, Statistical & Financial XY
  | 'scatter'
  | 'bubble'
  | 'error-bar'
  | 'candlestick'
  | 'ohlc'
  | 'box-plot'
  | 'violin'
  | 'strip-plot'
  // 33-42: Pie, Donut, Funnel, Pyramid & Pictorial
  | 'pie'
  | 'donut'
  | 'semi-pie'
  | 'nested-donut'
  | 'variable-radius-pie'
  | 'funnel'
  | 'horizontal-funnel'
  | 'pyramid'
  | 'pictorial-stacked'
  | 'waffle'
  // 43-50: Gauges, Radar & Polar
  | 'gauge'
  | 'solid-gauge'
  | 'clock-gauge'
  | 'compass-gauge'
  | 'radar'
  | 'radar-area'
  | 'polar-area'
  | 'radial-bar'
  // 51-56: Hierarchy & Part-to-Whole
  | 'treemap'
  | 'sunburst'
  | 'packed-circles'
  | 'force-directed'
  | 'partition'
  | 'org-tree'
  // 57-62: Flow, Matrix, Cloud & Timelines
  | 'sankey'
  | 'chord'
  | 'arc-diagram'
  | 'venn'
  | 'heatmap'
  | 'word-cloud'
  | 'serpentine-timeline'
  | 'spiral-timeline';

export type ChartThemeKey = 'slate-dark' | 'midnight' | 'light' | 'paper';
export type BuiltInPaletteKey =
  | 'ocean'
  | 'emerald'
  | 'sunset'
  | 'cyber'
  | 'royal'
  | 'coral'
  | 'mono'
  | 'pastel';
export type ChartPaletteKey = BuiltInPaletteKey | (string & {});

export type LegendPosition = 'top-left' | 'top-right';
export type LegendShape = 'circle' | 'square';
export type AxisLabelStrategy = 'wrap' | 'rotate' | 'thin';
export type TooltipColorMode = 'theme' | 'item';

export interface ChartAnimationOptions {
  /** Animation duration in milliseconds per bar/slice (default: 520) */
  duration?: number;
  /** Stagger delay in milliseconds per item index (default: 45) */
  stagger?: number;
}

export interface ChartLegendOptions {
  show?: boolean;
  position?: LegendPosition;
  shape?: LegendShape;
}

export interface ChartBarOptions {
  /** Maximum bar thickness in pixels (e.g. 28) */
  maxWidth?: number;
  /** Minimum visible pixel length/height for zero or near-zero bars without mutating data (e.g. 4) */
  minSize?: number;
  /** Gap in pixels between grouped bars (default: 6) */
  gap?: number;
  /** Fraction of category slot occupied by bar group (default: 0.56) */
  groupWidthRatio?: number;
  /** Corner border radius in pixels (default: 5) */
  cornerRadius?: number;
}

export interface ChartAxisOptions {
  showGrid?: boolean;
  /** Fixed minimum value for the value axis (default: 0, or auto-lowered if data contains negative values) */
  min?: number;
  /** Fixed maximum value for the value axis (e.g. 10, 30, 40 days) */
  max?: number;
  compact?: boolean;
  compactDecimals?: number;
  /**
   * Category X-axis label overflow strategy for vertical cartesian charts (default: 'wrap'):
   * - `'wrap'`: honors `\n` and automatically word-wraps long category labels to fit slot width.
   * - `'rotate'`: tilts category labels at -38 degrees when labels exceed slot width.
   * - `'thin'`: hides overlapping intermediate category labels, rendering every Nth label so none collide.
   */
  labelStrategy?: AxisLabelStrategy;
}

export interface ChartLabelOptions<TRow extends ChartDataRow = ChartDataRow> {
  show?: boolean;
  hideZero?: boolean;
  minValue?: number;
  /** Custom formatter for bar/point labels and axis ticks (e.g. "1 Day", "6 Hours") */
  formatter?: ValueFormatterFn<TRow>;
}

export type DonutCenterLabelOption =
  | boolean
  | string
  | { title?: string; value: string }
  | ((total: number, formattedTotal: string) => string | { title?: string; value: string });

export interface ChartPieOptions {
  /** Donut cutout percentage 0-85 (default: 58 for donut, 0 for pie) */
  innerRadius?: number;
  /** Hide outside slice labels below this percentage (default: 3) and leave them to tooltips */
  labelMinPercent?: number;
  /** Draw polyline leader connectors to outside labels (default: true) */
  leaderLines?: boolean;
  /**
   * Controls the built-in center label inside donut charts (default: true).
   * - `true` (default): displays "Total" and the formatted sum of visible slices.
   * - `false`: hides the center label completely (empty donut center).
   * - `string`: displays custom text (supports `\n` for two lines, e.g. `"Won\n142"`, or single line `"Won"`).
   * - `{ title?: string; value: string }`: explicit two-line or one-line label object.
   * - `(total, formattedTotal) => string | { title?: string; value: string }`: dynamic formatter callback.
   */
  centerLabel?: DonutCenterLabelOption;
  /**
   * Scale multiplier applied to the hovered/focused pie or donut slice so it expands outward
   * from the chart center with a subtle highlight shadow (default: `1.06`; set `1` to disable).
   */
  hoverScale?: number;
  /**
   * Optional radial pull-out offset in pixels along the slice bisector on hover/focus (default: `0`).
   */
  hoverOffset?: number;
}

export interface ChartTooltipOptions {
  /** `'theme'` (default, uses theme card surface) | `'item'` (background takes the hovered bar/slice/point color) */
  colorMode?: TooltipColorMode;
  /** Fixed background color override. Wins over `colorMode` and `theme`. */
  background?: string;
  /** Fixed text color override. Defaults to WCAG-readable contrast color when background is custom or `'item'`. */
  textColor?: string;
  /** Fixed border color override. Defaults to matching background in `'item'` mode or `theme.tooltipBorder` in `'theme'` mode. */
  borderColor?: string;
  /** Border radius in pixels (default: 8) */
  borderRadius?: number;
  /** Font size in pixels (default: 12) */
  fontSize?: number;
  /** CSS padding shorthand (default: '8px 12px') */
  padding?: string;
  /** `true` = default card drop-shadow, `false` = none, `string` = custom CSS `box-shadow` */
  shadow?: boolean | string;
  /** Background opacity `0..1` (default: 1) */
  opacity?: number;
  /** Small color swatch next to title/series (default: `true` in `'theme'` mode, `false` in `'item'` mode) */
  showSwatch?: boolean;
  /** Render a triangular pointer arrow aimed at the hovered item (default: `false`; flips when tooltip renders below item) */
  pointer?: boolean;
  /** Maximum width in pixels; long lines wrap cleanly when set */
  maxWidth?: number;
  /** Extra CSS class(es) added to `.oc-tooltip` for custom consumer styling */
  className?: string;
}

export interface TooltipKeyValueRow {
  label: string;
  value: string;
}

export interface TooltipFormatterResult {
  title?: string;
  /** Optional unbolded secondary text next to title (e.g. title="Portal", subtitle="Analysis" -> "**Portal** Analysis") */
  subtitle?: string;
  label?: string;
  value?: string;
  extraLines?: Array<string | TooltipKeyValueRow>;
  /** Per-item tooltip background override (wins over `tooltip.*` and `theme`) */
  background?: string;
  /** Per-item tooltip text color override (wins over `tooltip.*` and `theme`; auto-contrasted if `background` is set without `textColor`) */
  textColor?: string;
  /** Per-item tooltip border color override */
  borderColor?: string;
}

export type TooltipFormatterFn<TRow extends ChartDataRow = ChartDataRow> = (
  row: TRow,
  seriesKey: Extract<keyof TRow, string> | string,
  rawValue: number,
  defaultFormattedValue: string
) => string | string[] | TooltipFormatterResult;

export type ValueFormatterFn<TRow extends ChartDataRow = ChartDataRow> = (
  value: number,
  row?: TRow,
  seriesKey?: Extract<keyof TRow, string> | string
) => string;

export interface ChartHierarchyNode {
  name: string;
  value?: number;
  color?: string;
  children?: ChartHierarchyNode[];
}

export interface ChartFlowLink {
  source: string;
  target: string;
  value: number;
}

export interface ChartDataRow {
  category: string;
  /** Optional secondary line rendered beneath category on the X-axis (e.g. "Total: $1.61B") */
  subLabel?: string;
  /** Optional parent group name for hierarchy charts (treemap, sunburst, org-tree, partition) */
  parent?: string;
  /** Optional target node name for flow/network charts (sankey, chord, arc-diagram, force-directed) */
  target?: string;
  /** Optional matrix column key for heatmap charts */
  column?: string;
  /** Optional OHLC / Box-Plot / Range / Bubble / Error fields */
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  q1?: number;
  median?: number;
  q3?: number;
  size?: number;
  error?: number;
  /** Optional non-plotted metadata map (e.g. { Qualified: { count: 14 } }) */
  meta?: Record<string, unknown>;
  [seriesKey: string]: unknown;
}

export interface ChartPointEvent<TRow extends ChartDataRow = ChartDataRow> {
  row: TRow;
  category: string;
  series: string;
  value: number;
  formattedValue: string;
  index: number;
  color: string;
}

export interface ChartSeriesToggleEvent {
  /** Stable key toggled (`seriesName` on multi-series charts, or `rowIndex:category` on pie/donut/funnel) */
  series: string;
  /** Display label of the toggled legend item */
  label?: string;
  /** Row index when toggling a slice/stage in pie, donut, or funnel charts */
  rowIndex?: number;
  visible: boolean;
  visibleSeries: string[];
}

/**
 * Strongly-typed configuration for `<oc-chart-viewer>`.
 * Note: `<oc-chart-viewer>` uses `ChangeDetectionStrategy.OnPush`. Always pass a new `ChartConfig`
 * object reference (e.g. `signal.set({ ...cfg, data: [...next] })`) rather than mutating fields in place.
 */
export interface ChartConfig<TRow extends ChartDataRow = ChartDataRow> {
  type: ChartType;
  title?: string;
  subtitle?: string;
  theme?: ChartThemeKey;
  palette?: ChartPaletteKey;
  /** Custom CSS/hex colors array that overrides `palette` */
  colors?: readonly string[];
  /** Explicit typed series keys to plot */
  seriesKeys?: ReadonlyArray<Extract<keyof TRow, string>>;

  // Grouped configuration surface (recommended)
  legend?: ChartLegendOptions;
  bars?: ChartBarOptions;
  axis?: ChartAxisOptions;
  labels?: ChartLabelOptions<TRow>;
  pie?: ChartPieOptions;
  tooltip?: ChartTooltipOptions;

  /** Staggered grow animation for bars, slices, and value labels (`true` or `{ duration, stagger }`) */
  animate?: boolean | ChartAnimationOptions;

  /** Accessibility: overlay SVG pattern fills (stripes, dots, crosshatch) so series aren't identified by color alone */
  usePatterns?: boolean;
  /** Accessibility: custom aria-label override on the SVG element */
  ariaLabel?: string;
  /** Performance: maximum points rendered per line/area/scatter series before bucket decimation (default: 600) */
  maxRenderPoints?: number;

  // Flat convenience aliases (backward-compatible)
  prefix?: string;
  suffix?: string;
  compact?: boolean;
  compactDecimals?: number;
  showGrid?: boolean;
  labelStrategy?: AxisLabelStrategy;
  showLegend?: boolean;
  legendPosition?: LegendPosition;
  legendShape?: LegendShape;
  showValues?: boolean;
  hideZeroLabels?: boolean;
  minLabelValue?: number;
  valueFormatter?: ValueFormatterFn<TRow>;
  valueAxisMin?: number;
  valueAxisMax?: number;
  axisMin?: number;
  axisMax?: number;
  smooth?: boolean;
  cornerRadius?: number;
  innerRadius?: number;
  labelMinPercent?: number;
  /** Flat convenience alias for `pie.centerLabel` */
  centerLabel?: DonutCenterLabelOption;
  /** Flat convenience alias for `pie.hoverScale` (default: `1.06`) */
  pieHoverScale?: number;
  /** Flat convenience alias for `pie.hoverOffset` (default: `0`) */
  pieHoverOffset?: number;
  maxBarWidth?: number;
  minBarSize?: number;
  groupWidthRatio?: number;
  barGap?: number;
  frameless?: boolean;
  bare?: boolean;
  height?: number;
  /** Flat convenience alias for `tooltip.colorMode` (`'theme' | 'item'`) */
  tooltipColorMode?: TooltipColorMode;
  tooltipFormatter?: TooltipFormatterFn<TRow>;
  /** Optional nested tree root for hierarchy modes ('treemap' | 'sunburst' | 'packed-circles' | 'partition' | 'org-tree') */
  hierarchy?: ChartHierarchyNode;
  /** Optional explicit links for flow/network modes ('sankey' | 'chord' | 'arc-diagram' | 'force-directed') */
  links?: ChartFlowLink[];
  data: TRow[];
}

export const ALL_CHART_TYPES: ReadonlyArray<{ id: ChartType; label: string; family: string }> = Object.freeze([
  // Column & Bar (14)
  { id: 'column', label: 'Grouped Column', family: 'Column & Bar' },
  { id: 'bar', label: 'Horizontal Bar', family: 'Column & Bar' },
  { id: 'clustered-bar', label: 'Clustered Horizontal Bar', family: 'Column & Bar' },
  { id: 'stacked-column', label: 'Stacked Column', family: 'Column & Bar' },
  { id: 'percent-stacked-column', label: '100% Stacked Column', family: 'Column & Bar' },
  { id: 'stacked-bar', label: 'Stacked Horizontal Bar', family: 'Column & Bar' },
  { id: 'percent-stacked-bar', label: '100% Stacked Bar', family: 'Column & Bar' },
  { id: 'waterfall', label: 'Waterfall Bridge', family: 'Column & Bar' },
  { id: 'pareto', label: 'Pareto (80/20 Curve)', family: 'Column & Bar' },
  { id: 'lollipop', label: 'Lollipop Pin Chart', family: 'Column & Bar' },
  { id: 'dumbbell', label: 'Dumbbell Gap Chart', family: 'Column & Bar' },
  { id: 'bullet', label: 'Bullet Target Bar', family: 'Column & Bar' },
  { id: 'histogram', label: 'Frequency Histogram', family: 'Column & Bar' },
  { id: 'population-pyramid', label: 'Population Pyramid', family: 'Column & Bar' },
  // Line, Area & Range (10)
  { id: 'line', label: 'Multi-Line', family: 'Line, Area & Combo' },
  { id: 'spline', label: 'Smooth Cubic Spline', family: 'Line, Area & Combo' },
  { id: 'step-line', label: 'Step Line', family: 'Line, Area & Combo' },
  { id: 'area', label: 'Smooth Area', family: 'Line, Area & Combo' },
  { id: 'stacked-area', label: 'Stacked Area', family: 'Line, Area & Combo' },
  { id: 'percent-stacked-area', label: '100% Stacked Area', family: 'Line, Area & Combo' },
  { id: 'range-area', label: 'Range Band Area', family: 'Line, Area & Combo' },
  { id: 'range-column', label: 'Floating Range Column', family: 'Line, Area & Combo' },
  { id: 'combo', label: 'Column + Line Combo', family: 'Line, Area & Combo' },
  { id: 'dual-axis-combo', label: 'Dual Y-Axis Combo', family: 'Line, Area & Combo' },
  // Financial & Statistical XY (8)
  { id: 'scatter', label: 'Scatter Plot', family: 'XY, Statistical & Financial' },
  { id: 'bubble', label: 'Bubble Z-Scale Chart', family: 'XY, Statistical & Financial' },
  { id: 'error-bar', label: 'Error Bar Chart', family: 'XY, Statistical & Financial' },
  { id: 'candlestick', label: 'Candlestick Financial', family: 'XY, Statistical & Financial' },
  { id: 'ohlc', label: 'OHLC Tick Bars', family: 'XY, Statistical & Financial' },
  { id: 'box-plot', label: 'Quartile Box Plot', family: 'XY, Statistical & Financial' },
  { id: 'violin', label: 'Density Violin Plot', family: 'XY, Statistical & Financial' },
  { id: 'strip-plot', label: 'Jitter Strip Plot', family: 'XY, Statistical & Financial' },
  // Pie, Donut, Funnel & Pictorial (10)
  { id: 'pie', label: 'Pie Chart', family: 'Pie, Funnel & Sliced' },
  { id: 'donut', label: 'Donut Ring', family: 'Pie, Funnel & Sliced' },
  { id: 'semi-pie', label: 'Semi-Circle Donut', family: 'Pie, Funnel & Sliced' },
  { id: 'nested-donut', label: 'Multi-Ring Nested Donut', family: 'Pie, Funnel & Sliced' },
  { id: 'variable-radius-pie', label: 'Variable-Radius Pie', family: 'Pie, Funnel & Sliced' },
  { id: 'funnel', label: 'Conversion Funnel', family: 'Pie, Funnel & Sliced' },
  { id: 'horizontal-funnel', label: 'Horizontal Pipeline Funnel', family: 'Pie, Funnel & Sliced' },
  { id: 'pyramid', label: 'Stage Pyramid', family: 'Pie, Funnel & Sliced' },
  { id: 'pictorial-stacked', label: 'Pictorial Fraction Fill', family: 'Pie, Funnel & Sliced' },
  { id: 'waffle', label: '10x10 Waffle Grid', family: 'Pie, Funnel & Sliced' },
  // Gauges, Radar & Polar (8)
  { id: 'gauge', label: 'Semi-Circle Gauge', family: 'Gauges, Radar & Polar' },
  { id: 'solid-gauge', label: 'Multi-Ring Activity Gauge', family: 'Gauges, Radar & Polar' },
  { id: 'clock-gauge', label: 'Analog Clock Face', family: 'Gauges, Radar & Polar' },
  { id: 'compass-gauge', label: 'Compass Bearing Rose', family: 'Gauges, Radar & Polar' },
  { id: 'radar', label: 'Radar Spider', family: 'Gauges, Radar & Polar' },
  { id: 'radar-area', label: 'Stacked Radar Area', family: 'Gauges, Radar & Polar' },
  { id: 'polar-area', label: 'Nightingale Polar Rose', family: 'Gauges, Radar & Polar' },
  { id: 'radial-bar', label: 'Circular Radial Bar', family: 'Gauges, Radar & Polar' },
  // Hierarchy (6)
  { id: 'treemap', label: 'Squarified Treemap', family: 'Hierarchy & Trees' },
  { id: 'sunburst', label: 'Multi-Level Sunburst', family: 'Hierarchy & Trees' },
  { id: 'packed-circles', label: 'Circle Packing', family: 'Hierarchy & Trees' },
  { id: 'force-directed', label: 'Force-Directed Network', family: 'Hierarchy & Trees' },
  { id: 'partition', label: 'Icicle Partition', family: 'Hierarchy & Trees' },
  { id: 'org-tree', label: 'Dendrogram / Org Tree', family: 'Hierarchy & Trees' },
  // Flow, Matrix, Cloud & Timelines (8) -> Total = 64!
  { id: 'sankey', label: 'Sankey Ribbon Flow', family: 'Flow, Matrix & Timelines' },
  { id: 'chord', label: 'Circular Chord Diagram', family: 'Flow, Matrix & Timelines' },
  { id: 'arc-diagram', label: 'Linear Arc Network', family: 'Flow, Matrix & Timelines' },
  { id: 'venn', label: 'Venn Set Overlap', family: 'Flow, Matrix & Timelines' },
  { id: 'heatmap', label: 'Matrix Heatmap', family: 'Flow, Matrix & Timelines' },
  { id: 'word-cloud', label: 'Spiral Word Cloud', family: 'Flow, Matrix & Timelines' },
  { id: 'serpentine-timeline', label: 'Serpentine Timeline', family: 'Flow, Matrix & Timelines' },
  { id: 'spiral-timeline', label: 'Archimedean Spiral Chart', family: 'Flow, Matrix & Timelines' },
]);

export interface ThemeTokens {
  readonly label: string;
  readonly bg: string;
  readonly panel: string;
  readonly text: string;
  readonly subtext: string;
  readonly grid: string;
  readonly border: string;
  readonly tooltipBg: string;
  readonly tooltipText: string;
  readonly tooltipBorder: string;
}

/**
 * WCAG AA contrast-verified theme tokens.
 * Clean Light & Editorial Warm use crisp white card tooltips (`#ffffff`) with subtle borders and dark text
 * matching modern analytics cards.
 */
export const CHART_THEMES: Readonly<Record<ChartThemeKey, ThemeTokens>> = Object.freeze({
  'slate-dark': Object.freeze({
    label: 'Slate Dark',
    bg: '#0f172a',
    panel: '#1e293b',
    text: '#f8fafc',
    subtext: '#cbd5e1',
    grid: '#334155',
    border: '#334155',
    tooltipBg: '#020617',
    tooltipText: '#f8fafc',
    tooltipBorder: '#334155',
  }),
  midnight: Object.freeze({
    label: 'Midnight',
    bg: '#09090b',
    panel: '#18181b',
    text: '#fafafa',
    subtext: '#d4d4d8',
    grid: '#27272a',
    border: '#27272a',
    tooltipBg: '#18181b',
    tooltipText: '#fafafa',
    tooltipBorder: '#27272a',
  }),
  light: Object.freeze({
    label: 'Clean Light',
    bg: '#ffffff',
    panel: '#f8fafc',
    text: '#0f172a',
    subtext: '#475569',
    grid: '#e2e8f0',
    border: '#cbd5e1',
    tooltipBg: '#ffffff',
    tooltipText: '#0f172a',
    tooltipBorder: '#e2e8f0',
  }),
  paper: Object.freeze({
    label: 'Editorial Warm',
    bg: '#faf8f5',
    panel: '#f3efe9',
    text: '#1c1917',
    subtext: '#57534e',
    grid: '#e7e5e4',
    border: '#d6d3d1',
    tooltipBg: '#ffffff',
    tooltipText: '#1c1917',
    tooltipBorder: '#e7e5e4',
  }),
});

/** Immutable built-in color palettes. Use `registerPalette(name, colors)` to register custom palettes safely. */
export const CHART_PALETTES: Readonly<Record<BuiltInPaletteKey, readonly string[]>> = Object.freeze({
  ocean: Object.freeze(['#2563eb', '#0ea5e9', '#0d9488', '#d97706', '#db2777', '#7c3aed']),
  emerald: Object.freeze(['#059669', '#0284c7', '#65a30d', '#2563eb', '#ea580c', '#9333ea']),
  sunset: Object.freeze(['#ea580c', '#dc2626', '#ca8a04', '#db2777', '#7c3aed', '#0891b2']),
  cyber: Object.freeze(['#06b6d4', '#a855f7', '#f43f5e', '#eab308', '#22c55e', '#3b82f6']),
  royal: Object.freeze(['#4f46e5', '#7c3aed', '#db2777', '#2563eb', '#0d9488', '#d97706']),
  coral: Object.freeze(['#e11d48', '#ea580c', '#0284c7', '#7c3aed', '#059669', '#d97706']),
  mono: Object.freeze(['#1d4ed8', '#3b82f6', '#60a5fa', '#1e40af', '#475569', '#94a3b8']),
  pastel: Object.freeze(['#38bdf8', '#a78bfa', '#fb7185', '#facc15', '#4ade80', '#fb923c']),
});

const customPaletteRegistry = new Map<string, readonly string[]>();

/** Registers a named custom palette without mutating frozen built-in `CHART_PALETTES`. */
export function registerPalette(name: string, colors: readonly string[]): void {
  if (!name || !Array.isArray(name ? colors : null) || colors.length === 0) {
    throw new Error('registerPalette requires a non-empty palette name and non-empty colors array.');
  }
  customPaletteRegistry.set(name, Object.freeze([...colors]));
}

/** Resolves a custom registered palette or falls back to built-in `CHART_PALETTES`. */
export function getPalette(name?: string): readonly string[] {
  if (name && customPaletteRegistry.has(name)) {
    return customPaletteRegistry.get(name)!;
  }
  if (name && name in CHART_PALETTES) {
    return CHART_PALETTES[name as BuiltInPaletteKey];
  }
  return CHART_PALETTES.ocean;
}

/** Lists all available palette keys (built-in + custom registered). */
export function getRegisteredPaletteNames(): string[] {
  return [...Object.keys(CHART_PALETTES), ...Array.from(customPaletteRegistry.keys())];
}

export const DEFAULT_CHART_CONFIG: ChartConfig = {
  type: 'column',
  title: 'Quarterly ARR & Net Expansion',
  subtitle: 'Enterprise SaaS Telemetry',
  theme: 'slate-dark',
  palette: 'ocean',
  prefix: '$',
  compact: true,
  animate: { duration: 520, stagger: 45 },
  legend: { show: true, position: 'top-right', shape: 'circle' },
  bars: { maxWidth: 28, minSize: 3, gap: 6, groupWidthRatio: 0.56, cornerRadius: 5 },
  axis: { showGrid: true, labelStrategy: 'wrap' },
  labels: { show: false, hideZero: true },
  pie: { innerRadius: 58, labelMinPercent: 3, leaderLines: true, centerLabel: true, hoverScale: 1.06 },
  tooltip: { colorMode: 'theme', pointer: true, shadow: true, borderRadius: 8 },
  height: 320,
  data: [
    { category: 'Q1', subLabel: 'Total: $417K', Revenue: 185000, Expansion: 62000, Target: 170000 },
    { category: 'Q2', subLabel: 'Total: $518K', Revenue: 224000, Expansion: 84000, Target: 210000 },
    { category: 'Q3', subLabel: 'Total: $623K', Revenue: 268000, Expansion: 105000, Target: 250000 },
    { category: 'Q4', subLabel: 'Total: $780K', Revenue: 342000, Expansion: 138000, Target: 300000 },
  ],
};
