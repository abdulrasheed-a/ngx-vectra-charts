# ngx-vectra-charts

An accessible, zero-dependency, open-source SVG chart library for Angular (`>=17.1 <21`), featuring reactive Signals, `OnPush` change detection, outside-zone pointer delegation, SSR safety, WCAG AA contrast & keyboard navigation, staggered animations, and an optional visual Chart Studio (`ngx-vectra-charts/studio`).

---

## Installation

### From npm
```bash
npm install ngx-vectra-charts
```

### Local Tarball Build & Pre-Publish Testing
```bash
cd ngx-vectra-charts
npm install
npm run pack:lib

# Produces dist/ngx-vectra-charts-2.0.0.tgz
# In your consuming Angular application:
npm install ../ngx-vectra-charts/dist/ngx-vectra-charts-2.0.0.tgz --force
npx ng cache clean
```

---

## 4 Modular Product Suites (+ Visual Studio)

Each suite is compiled as an independent Angular Package Format (FESM2022) secondary entry point so your production bundle only ships the suites you import:

| Suite Entry Point | Component | Capabilities | `@angular/forms`? |
| :--- | :--- | :--- | :--- |
| `ngx-vectra-charts` | `<oc-chart-viewer>` | **64 chart types** (XY, Pie/Donut, Funnel/Waffle, Gauges/Polar, Hierarchy/Treemap/Sunburst, Sankey/Chord, Heatmap, Word Cloud, Serpentine/Spiral Timelines) | **No** |
| `ngx-vectra-charts/maps` | `<oc-map-viewer>` | **6 Geo Map modes**: `choropleth`, `orthographic-globe` (3D sphere), `bubble-pins`, `pixel-map`, `honeycomb-tile`, and `route-lines` + zoom controls | **No** |
| `ngx-vectra-charts/stock` | `<oc-stock-chart>` | **Financial Trading Suite**: Candlesticks, Volume sub-panel, `SMA`, `EMA`, `Bollinger Bands`, `RSI` sub-panel, `1M–ALL` timeframe toolbar & trendline drawing | **No** |
| `ngx-vectra-charts/gantt` | `<oc-gantt-chart>` | **Project Timeline Suite**: Task bars, completion progress fills, diamond milestones, ISO date or day scales & dependency arrows | **No** |
| `ngx-vectra-charts/studio` | `<oc-chart-studio>` | **No-Code Visual Builder**: Live inspector for all 64 chart modes, spreadsheet data grid, CSV import/export & PNG/SVG/JSON export | **Yes** |

---

## Immutability & `OnPush` Change Detection

`<oc-chart-viewer>` uses **`ChangeDetectionStrategy.OnPush`** and reactive Signal inputs (`input.required<ChartConfig<TRow>>()`).

**Always replace the `ChartConfig` reference when updating data or options — do not mutate properties or push into `config.data` in place:**

```ts
// Correct: creates a new ChartConfig reference so OnPush & computed() signals recompute
this.chartConfig.update((curr) => ({
  ...curr,
  data: [...curr.data, { category: 'Q4', Revenue: 340000 }],
}));

// Incorrect: mutating in place will NOT trigger an OnPush re-render
// this.chartConfig().data.push({ category: 'Q4', Revenue: 340000 });
```

---

## Quick Start (Typed & Animated)

```ts
import { Component, signal } from '@angular/core';
import {
  VectraChartViewerComponent,
  ChartConfig,
  ChartDataRow,
  ChartPointEvent,
  registerPalette,
} from 'ngx-vectra-charts';

registerPalette('pipeline-stages', ['#2563EB', '#FF5733', '#8E24AA']);

interface StageDurationRow extends ChartDataRow {
  category: string;
  Days: number;
}

@Component({
  selector: 'app-stage-duration-chart',
  standalone: true,
  imports: [VectraChartViewerComponent],
  template: `
    <oc-chart-viewer
      [config]="chartConfig()"
      (pointClick)="onBarClick($event)"
    />
  `,
})
export class StageDurationChartComponent {
  chartConfig = signal<ChartConfig<StageDurationRow>>({
    type: 'bar',
    title: 'Average Stage Duration',
    theme: 'light',
    palette: 'pipeline-stages',
    frameless: true,
    height: 300,
    animate: { duration: 520, stagger: 45 },
    seriesKeys: ['Days'],
    axis: {
      min: 0,
      max: 30,
      showGrid: true,
    },
    bars: {
      maxWidth: 24,
      minSize: 4,
    },
    labels: {
      show: true,
      hideZero: false,
      formatter: (val) => {
        if (val <= 0) return '0 Hours';
        if (val < 1) return `${Math.round(val * 24)} Hours`;
        return val === 1 ? '1 Day' : `${val} Days`;
      },
    },
    data: [
      { category: 'Qualification', Days: 4 },
      { category: 'Technical Review', Days: 1 },
      { category: 'Legal Sign-off', Days: 0 },
    ],
  });

  onBarClick(event: ChartPointEvent<StageDurationRow>): void {
    console.log('Clicked stage:', event.category, event.formattedValue);
  }
}
```

---

## Configuration Reference (`ChartConfig<TRow>`)

### Core & Layout
| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `type` | `ChartType` | `'column'` | `'column' \| 'bar' \| 'stacked-column' \| 'line' \| 'area' \| 'combo' \| 'pie' \| 'donut' \| 'gauge' \| 'radar' \| 'scatter' \| 'funnel'` |
| `height` | `number` | `340` | Fixed SVG height in pixels. Width adapts dynamically via `ResizeObserver` so text never distorts. |
| `frameless` / `bare` | `boolean` | `false` | Removes outer card border, background, and padding. |
| `animate` | `boolean \| { duration?: number; stagger?: number }` | `false` | Staggered cubic-out grow animation for bars/slices and synchronized value labels. |
| `seriesKeys` | `ReadonlyArray<keyof TRow>` | Auto | Explicit numeric keys to plot (type-checked against `TRow`). |

### Axis, Bars, Labels & Pie Groups
| Group / Flat Alias | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `axis.min` / `valueAxisMin` | `number` | `0` | Fixed lower bound for value axis (auto-expands below `0` when negative values exist). |
| `axis.max` / `valueAxisMax` | `number` | Auto | Fixed upper bound for value axis (e.g. `10`, `30`, `40`). |
| `axis.compact` / `compact` | `boolean` | `false` | Formats K / M / B / T numbers and auto-sizes left padding to widest tick. |
| `axis.labelStrategy` / `labelStrategy` | `'wrap' \| 'rotate' \| 'thin'` | `'wrap'` | Controls category X-axis label overflow: word-wraps to slot width (`'wrap'`), rotates `-38°` (`'rotate'`), or skips overlapping intermediate labels (`'thin'`). |
| `bars.maxWidth` / `maxBarWidth` | `number` | `32` | Caps individual bar thickness in pixels. |
| `bars.minSize` / `minBarSize` | `number` | `0` | Minimum pixel length/height stub so `0` or tiny bars stay visible without altering data. |
| `labels.formatter` / `valueFormatter` | `(val, row?, series?) => string` | — | Custom formatter for bar/point labels and axis ticks. |
| `labels.hideZero` / `hideZeroLabels` | `boolean` | `true` | Suppresses labels on `=== 0` values. |
| `pie.labelMinPercent` / `labelMinPercent` | `number` | `3` | Hides slice labels under `N%` (still accessible via hover/keyboard tooltip). |
| `pie.leaderLines` | `boolean` | `true` | Draws polyline connectors to collision-avoided outside labels. |
| `pie.hoverScale` / `pieHoverScale` | `number` | `1.06` | Expands the hovered/focused pie or donut slice outward from center (`1` to disable). |
| `pie.hoverOffset` / `pieHoverOffset` | `number` | `0` | Optional radial pull-out distance in pixels along the slice bisector on hover. |
| `pie.centerLabel` / `centerLabel` | `boolean \| string \| { title?, value } \| ((total, fmt) => ...)` | `true` | Shows default total (`true`), hides center text (`false`), or renders custom text/callback inside a donut. |
| `legend` | `{ show?, position?, shape? }` | `'top-right'`, `'circle'` | Supports `'top-left'` stacked under title and `'square'` swatches. |

### Outputs & Accessibility
| Output / Option | Type | Description |
| :--- | :--- | :--- |
| `(pointClick)` | `OutputEmitterRef<ChartPointEvent<TRow>>` | Fired on mouse click or keyboard `Enter` / `Space` on any bar/point/slice. |
| `(pointHover)` | `OutputEmitterRef<ChartPointEvent<TRow> \| null>` | Fired only when entering a distinct `(row, series)` target or leaving the chart. |
| `(seriesToggle)` | `OutputEmitterRef<ChartSeriesToggleEvent>` | Fired when a legend button toggles series or slice visibility (`aria-pressed`). |
| `usePatterns` | `boolean` | Overlays diagonal/dot SVG patterns so series are distinguishable without color vision. |
| `maxRenderPoints` | `number` | Bucket-decimates line/area/scatter series past `600` points. |

---

## Tooltips

By default in `'light'` and `'paper'` themes, `<oc-chart-viewer>` renders a crisp white floating card (`#ffffff`) with a subtle border, swatch badge, divider, and tabular key-value alignment. Customize appearance globally via `tooltip` (or flat `tooltipColorMode`) or per data point via `tooltipFormatter`:

### 1. Match Hovered Item Color (`colorMode: 'item'`)
Automatically adopts the hovered bar/slice/point color and picks WCAG-compliant white (`#ffffff`) or near-black (`#0f172a`) text (`>= 4.5:1` contrast):
```ts
tooltip: {
  colorMode: 'item',
  borderRadius: 6,
  shadow: true,
  pointer: true,
}
```

### 2. Per-Row Color Overrides & Custom CSS Classes
Return `background`, `textColor`, or `borderColor` from `tooltipFormatter` to color tooltips dynamically by row status (wins over `tooltip.*` and `theme`), or attach a custom class via `tooltip.className` (or target `.oc-tooltip` in global styles):
```ts
tooltip: {
  pointer: true,
  className: 'my-dashboard-tooltip',
  maxWidth: 240,
},
tooltipFormatter: (row, series, val, formatted) => ({
  title: row.category,
  subtitle: String(series),
  label: 'Absolute Value',
  value: formatted,
  extraLines: [
    { label: 'Opportunities', value: String((row.meta?.[series] as any)?.count ?? 0) },
  ],
  background: val < 50_000 ? '#fef2f2' : '#ffffff',
  borderColor: val < 50_000 ? '#fecaca' : '#e2e8f0',
  textColor: '#0f172a',
})
```

---

## Duplicate Category Names

Real-world datasets frequently contain repeated category labels (for example, two sales representatives who share the same full name `[{ category: 'Arya Satheesh', Count: 12 }, { category: 'Arya Satheesh', Count: 9 }]`).

`ngx-vectra-charts` natively supports duplicate category names across every chart type:
- All `@for ... track` expressions, SVG shape IDs, and pointer delegation targets are keyed by **row index** (`${rowIndex}-${seriesKey}`), preventing Angular `NG0955` duplicate-key warnings.
- In `pie`, `donut`, and `funnel` charts, slice colors and legend filter keys preserve each item's original `rowIndex` (`${rowIndex}:${category}`), so toggling one duplicate slice in the legend never hides the other.
- In Angular development mode (`isDevMode()`), `<oc-chart-viewer>` logs a single informational `console.warn` per dataset when duplicate category labels are detected. To disambiguate identical names for end users, add a `subLabel` (e.g. `{ category: 'Arya Satheesh', subLabel: 'Enterprise West', Count: 12 }`) or supply a `tooltipFormatter` using `row.meta` (such as an employee ID or territory).

---

## Performance Notes

- **Zero-Zone Pointer Delegation:** `<oc-chart-viewer>` attaches a single set of passive delegated listeners (`mousemove`, `mouseleave`, `focusin`, `focusout`, `click`, `keydown`) on the SVG wrapper inside `NgZone.runOutsideAngular()`. Moving the cursor across pixels within a bar updates the tooltip's `translate3d(...)` CSS transform directly on the DOM element inside `requestAnimationFrame` without writing Angular signals or triggering `ApplicationRef.tick()`. Angular's zone is re-entered only when the hovered `(row, series)` target actually changes.
- **Outside-Zone Animations & Resize:** Staggered `animate` loops and `ResizeObserver` callbacks run outside `NgZone` and automatically cancel on completion or component destruction.
- **Point Decimation & SVG Ceiling:** Line, area, and scatter series automatically apply min/max bucket decimation above `maxRenderPoints` (default `600`, preserving endpoints and local extrema). Declarative SVG is ideal for dashboards up to ~5,000 raw data points per chart.
- **Input Sanitizing:** Numeric strings (`"1,250.5"`), `null`, `undefined`, `NaN`, and `Infinity` are sanitized automatically so malformed API rows never break scales or produce invalid `"NaN"` SVG paths.

---

## Theming & Palettes

Built-in themes (`'slate-dark'`, `'midnight'`, `'light'`, `'paper'`) meet WCAG AA contrast ratios. `CHART_PALETTES` is frozen (`Object.freeze`); pass `colors: ['#2563EB', ...]` per chart or call `registerPalette('my-brand', [...])` globally.

## License

MIT © ngx-vectra-charts Contributors
