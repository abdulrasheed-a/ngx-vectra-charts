import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CHART_THEMES,
  ChartThemeKey,
  buildLinePath,
  formatChartValue,
  sanitizeNumericValue,
} from 'ngx-vectra-charts';

export type TechnicalIndicatorType = 'SMA' | 'EMA' | 'BOLLINGER' | 'RSI' | 'MACD' | 'VWAP';
export type StockRangePreset = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';

export interface StockCandleDatum {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface StockChartConfig {
  symbol: string;
  title?: string;
  theme?: ChartThemeKey;
  prefix?: string;
  height?: number;
  showVolumePanel?: boolean;
  indicators?: TechnicalIndicatorType[];
  defaultRange?: StockRangePreset;
  enableDrawingTrendline?: boolean;
  data: StockCandleDatum[];
}

/** Pure technical indicator math (SMA, EMA, Bollinger Bands, RSI, VWAP) */
export function computeSMA(values: readonly number[], period = 5): Array<number | null> {
  return values.map((_, idx) => {
    if (idx + 1 < period) return null;
    const slice = values.slice(idx + 1 - period, idx + 1);
    return slice.reduce((a, b) => a + b, 0) / period;
  });
}

export function computeEMA(values: readonly number[], period = 5): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

export function computeBollingerBands(values: readonly number[], period = 5, stdMult = 2) {
  const sma = computeSMA(values, period);
  return values.map((_, idx) => {
    const mid = sma[idx];
    if (mid === null) return null;
    const slice = values.slice(idx + 1 - period, idx + 1);
    const variance = slice.reduce((acc, v) => acc + Math.pow(v - mid, 2), 0) / period;
    const sd = Math.sqrt(variance);
    return { upper: mid + stdMult * sd, mid, lower: mid - stdMult * sd };
  });
}

export function computeRSI(values: readonly number[], period = 6): number[] {
  if (values.length === 0) return [];
  const rsi: number[] = [50];
  for (let i = 1; i < values.length; i++) {
    const start = Math.max(1, i - period + 1);
    let gains = 0;
    let losses = 0;
    for (let j = start; j <= i; j++) {
      const diff = values[j] - values[j - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    const rs = losses === 0 ? 100 : gains / losses;
    rsi.push(100 - 100 / (1 + rs));
  }
  return rsi;
}

@Component({
  selector: 'oc-stock-chart',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="oc-stock-card"
      [style.background]="theme().bg"
      [style.color]="theme().text"
      [style.borderColor]="theme().border"
    >
      <!-- Trading Toolbar: Symbol, Price Readout, Period Selector & Indicator Toggles -->
      <div class="oc-stock-toolbar">
        <div class="oc-stock-symbol">
          <strong>{{ config().symbol }}</strong>
          @if (latestCandle(); as last) {
            <span [style.color]="last.close >= last.open ? '#10b981' : '#ef4444'" class="oc-stock-price">
              {{ fmt(last.close) }}
            </span>
          }
        </div>

        <div class="oc-stock-btns" role="group" aria-label="Timeframe range">
          @for (rg of ranges; track rg) {
            <button
              type="button"
              class="oc-pill-btn"
              [class.active]="selectedRange() === rg"
              (click)="selectedRange.set(rg)"
            >{{ rg }}</button>
          }
        </div>

        <div class="oc-stock-btns" role="group" aria-label="Technical indicators">
          @for (ind of availableIndicators; track ind) {
            <button
              type="button"
              class="oc-pill-btn"
              [class.active]="activeIndicators().has(ind)"
              (click)="toggleIndicator(ind)"
            >{{ ind }}</button>
          }
        </div>
      </div>

      <!-- Multi-Panel SVG (Main Candlestick + Overlays + Volume Sub-Panel + Optional RSI Oscillator) -->
      <svg
        role="img"
        [attr.aria-label]="config().symbol + ' Financial Stock Chart'"
        [attr.viewBox]="'0 0 ' + svgW + ' ' + svgH()"
        class="oc-stock-svg"
        (mousedown)="onCanvasMouseDown($event)"
      >
        <!-- Price Grid -->
        @for (gy of [0.2, 0.5, 0.8]; track gy) {
          <line
            [attr.x1]="padLeft"
            [attr.x2]="svgW - padRight"
            [attr.y1]="priceTop + priceH() * gy"
            [attr.y2]="priceTop + priceH() * gy"
            [attr.stroke]="theme().grid"
            stroke-dasharray="3 3"
          />
        }

        <!-- Bollinger Shaded Band -->
        @if (bollingerOverlay(); as bb) {
          <path [attr.d]="bb.areaD" fill="#38bdf8" fill-opacity="0.12" />
          <path [attr.d]="bb.upperD" fill="none" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="3 2" />
          <path [attr.d]="bb.lowerD" fill="none" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="3 2" />
        }

        <!-- Candlesticks -->
        @for (c of plottedCandles(); track c.index) {
          <line
            [attr.x1]="c.cx"
            [attr.y1]="c.yHigh"
            [attr.x2]="c.cx"
            [attr.y2]="c.yLow"
            [attr.stroke]="c.color"
            stroke-width="1.6"
          />
          <rect
            [attr.x]="c.cx - c.w / 2"
            [attr.y]="c.yTop"
            [attr.width]="c.w"
            [attr.height]="c.h"
            [attr.fill]="c.color"
            rx="1.5"
          />
        }

        <!-- SMA & EMA Indicator Lines -->
        @if (smaPath()) {
          <path [attr.d]="smaPath()" fill="none" stroke="#f59e0b" stroke-width="2" />
        }
        @if (emaPath()) {
          <path [attr.d]="emaPath()" fill="none" stroke="#a855f7" stroke-width="2" />
        }

        <!-- Interactive Trendline Annotation -->
        @if (trendline(); as tl) {
          <line
            [attr.x1]="tl.x1"
            [attr.y1]="tl.y1"
            [attr.x2]="tl.x2"
            [attr.y2]="tl.y2"
            stroke="#38bdf8"
            stroke-width="2"
            stroke-dasharray="5 3"
          />
        }

        <!-- Volume Sub-Panel -->
        @if (config().showVolumePanel !== false) {
          @for (v of volumeBars(); track v.index) {
            <rect
              [attr.x]="v.x"
              [attr.y]="v.y"
              [attr.width]="v.w"
              [attr.height]="v.h"
              [attr.fill]="v.color"
              fill-opacity="0.45"
            />
          }
        }

        <!-- RSI Sub-Panel -->
        @if (activeIndicators().has('RSI') && rsiPath()) {
          <line
            [attr.x1]="padLeft"
            [attr.x2]="svgW - padRight"
            [attr.y1]="rsiTop() + 14"
            [attr.y2]="rsiTop() + 14"
            stroke="#ef4444"
            stroke-dasharray="2 2"
            stroke-width="0.9"
          />
          <path [attr.d]="rsiPath()" fill="none" stroke="#14b8a6" stroke-width="1.8" />
        }
      </svg>
    </div>
  `,
  styles: [
    `
      :host { display: block; width: 100%; font-family: Inter, system-ui, sans-serif; }
      .oc-stock-card { border: 1px solid; border-radius: 14px; padding: 14px 16px; box-sizing: border-box; }
      .oc-stock-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }
      .oc-stock-symbol { display: flex; align-items: baseline; gap: 10px; font-size: 16px; }
      .oc-stock-price { font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; }
      .oc-stock-btns { display: flex; flex-wrap: wrap; gap: 4px; }
      .oc-pill-btn { background: transparent; border: 1px solid rgba(148,163,184,0.3); color: inherit; border-radius: 6px; padding: 3px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .oc-pill-btn.active { background: #2563eb; border-color: #2563eb; color: #ffffff; }
      .oc-stock-svg { width: 100%; height: auto; display: block; cursor: crosshair; }
    `,
  ],
})
export class VectraStockChartComponent {
  readonly config = input.required<StockChartConfig>();

  readonly svgW = 780;
  readonly padLeft = 54;
  readonly padRight = 24;
  readonly priceTop = 14;

  readonly ranges: StockRangePreset[] = ['1M', '3M', '6M', 'YTD', '1Y', 'ALL'];
  readonly availableIndicators: TechnicalIndicatorType[] = ['SMA', 'EMA', 'BOLLINGER', 'RSI'];

  readonly selectedRange = signal<StockRangePreset>('ALL');
  readonly activeIndicators = signal<Set<TechnicalIndicatorType>>(new Set(['SMA', 'BOLLINGER']));
  readonly trendline = signal<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  private drawStart: { x: number; y: number } | null = null;

  readonly theme = computed(() => CHART_THEMES[this.config().theme ?? 'slate-dark'] ?? CHART_THEMES['slate-dark']);
  readonly svgH = computed(() => Math.max(260, sanitizeNumericValue(this.config().height ?? 380)));
  readonly priceH = computed(() => this.svgH() * (this.activeIndicators().has('RSI') ? 0.56 : 0.72));
  readonly rsiTop = computed(() => this.svgH() - 62);

  readonly visibleCandles = computed(() => {
    const all = this.config().data ?? [];
    const rg = this.selectedRange();
    if (rg === 'ALL') return all;
    const countMap: Record<StockRangePreset, number> = {
      '1M': 22,
      '3M': 66,
      '6M': 130,
      YTD: 180,
      '1Y': 252,
      ALL: all.length,
    };
    return all.slice(-Math.min(all.length, countMap[rg]));
  });

  readonly latestCandle = computed(() => {
    const c = this.visibleCandles();
    return c.length ? c[c.length - 1] : null;
  });

  private priceBounds = computed(() => {
    const list = this.visibleCandles();
    if (!list.length) return { min: 0, max: 100 };
    const lows = list.map((d) => sanitizeNumericValue(d.low));
    const highs = list.map((d) => sanitizeNumericValue(d.high));
    return { min: Math.min(...lows) * 0.985, max: Math.max(...highs) * 1.015 };
  });

  readonly plottedCandles = computed(() => {
    const list = this.visibleCandles();
    if (!list.length) return [];
    const { min, max } = this.priceBounds();
    const span = Math.max(1e-6, max - min);
    const plotW = this.svgW - this.padLeft - this.padRight;
    const step = plotW / list.length;
    const w = Math.max(2.5, Math.min(18, step * 0.62));
    const pH = this.priceH();
    const yAt = (v: number) => this.priceTop + pH - ((v - min) / span) * pH;

    return list.map((d, idx) => {
      const open = sanitizeNumericValue(d.open);
      const close = sanitizeNumericValue(d.close);
      const high = sanitizeNumericValue(d.high);
      const low = sanitizeNumericValue(d.low);
      const yOpen = yAt(open);
      const yClose = yAt(close);
      return {
        index: idx,
        cx: this.padLeft + idx * step + step / 2,
        w,
        yHigh: yAt(high),
        yLow: yAt(low),
        yTop: Math.min(yOpen, yClose),
        h: Math.max(2, Math.abs(yClose - yOpen)),
        color: close >= open ? '#10b981' : '#ef4444',
      };
    });
  });

  readonly smaPath = computed(() => {
    if (!this.activeIndicators().has('SMA')) return '';
    const closes = this.visibleCandles().map((c) => sanitizeNumericValue(c.close));
    const sma = computeSMA(closes, 5);
    const { min, max } = this.priceBounds();
    const span = Math.max(1e-6, max - min);
    const pH = this.priceH();
    const candles = this.plottedCandles();
    const pts = sma
      .map((val, idx) =>
        val === null
          ? null
          : { x: candles[idx].cx, y: this.priceTop + pH - ((val - min) / span) * pH }
      )
      .filter((p): p is { x: number; y: number } => p !== null);
    return buildLinePath(pts, true);
  });

  readonly emaPath = computed(() => {
    if (!this.activeIndicators().has('EMA')) return '';
    const closes = this.visibleCandles().map((c) => sanitizeNumericValue(c.close));
    const ema = computeEMA(closes, 6);
    const { min, max } = this.priceBounds();
    const span = Math.max(1e-6, max - min);
    const pH = this.priceH();
    const candles = this.plottedCandles();
    const pts = ema.map((val, idx) => ({
      x: candles[idx].cx,
      y: this.priceTop + pH - ((val - min) / span) * pH,
    }));
    return buildLinePath(pts, true);
  });

  readonly bollingerOverlay = computed(() => {
    if (!this.activeIndicators().has('BOLLINGER')) return null;
    const closes = this.visibleCandles().map((c) => sanitizeNumericValue(c.close));
    const bands = computeBollingerBands(closes, 5, 2);
    const { min, max } = this.priceBounds();
    const span = Math.max(1e-6, max - min);
    const pH = this.priceH();
    const candles = this.plottedCandles();
    const yAt = (v: number) => this.priceTop + pH - ((v - min) / span) * pH;

    const upPts: Array<{ x: number; y: number }> = [];
    const loPts: Array<{ x: number; y: number }> = [];
    bands.forEach((b, idx) => {
      if (!b) return;
      upPts.push({ x: candles[idx].cx, y: yAt(b.upper) });
      loPts.push({ x: candles[idx].cx, y: yAt(b.lower) });
    });
    if (upPts.length < 2) return null;
    const upperD = buildLinePath(upPts, false);
    const lowerD = buildLinePath(loPts, false);
    const areaD = [
      ...upPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`),
      ...[...loPts].reverse().map((p) => `L ${p.x} ${p.y}`),
      'Z',
    ].join(' ');
    return { upperD, lowerD, areaD };
  });

  readonly volumeBars = computed(() => {
    const list = this.visibleCandles();
    const candles = this.plottedCandles();
    if (!list.length) return [];
    const vols = list.map((d) => Math.max(0, sanitizeNumericValue(d.volume ?? 100)));
    const maxVol = Math.max(1, ...vols);
    const volTop = this.priceTop + this.priceH() + 10;
    const volH = 42;
    return vols.map((v, idx) => {
      const h = (v / maxVol) * volH;
      return {
        index: idx,
        x: candles[idx].cx - candles[idx].w / 2,
        y: volTop + volH - h,
        w: candles[idx].w,
        h,
        color: candles[idx].color,
      };
    });
  });

  readonly rsiPath = computed(() => {
    const closes = this.visibleCandles().map((c) => sanitizeNumericValue(c.close));
    const rsi = computeRSI(closes, 6);
    const candles = this.plottedCandles();
    const top = this.rsiTop();
    const h = 46;
    const pts = rsi.map((v, idx) => ({
      x: candles[idx].cx,
      y: top + h - (v / 100) * h,
    }));
    return buildLinePath(pts, false);
  });

  toggleIndicator(ind: TechnicalIndicatorType): void {
    const next = new Set(this.activeIndicators());
    if (next.has(ind)) next.delete(ind);
    else next.add(ind);
    this.activeIndicators.set(next);
  }

  onCanvasMouseDown(ev: MouseEvent): void {
    if (this.config().enableDrawingTrendline === false) return;
    const svg = ev.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / (rect.width || 1)) * this.svgW;
    const y = ((ev.clientY - rect.top) / (rect.height || 1)) * this.svgH();
    if (!this.drawStart) {
      this.drawStart = { x, y };
    } else {
      this.trendline.set({ x1: this.drawStart.x, y1: this.drawStart.y, x2: x, y2: y });
      this.drawStart = null;
    }
  }

  fmt(val: number): string {
    return formatChartValue(val, { prefix: this.config().prefix ?? '$' });
  }
}

/** Backward-compatible class alias */
export { VectraStockChartComponent as OpenStockChartComponent };
