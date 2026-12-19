import { AxisLabelStrategy, ChartConfig, ChartDataRow } from '../models/chart-config.model';

const RESERVED_ROW_KEYS = new Set([
  'category',
  'subLabel',
  'parent',
  'target',
  'column',
  'meta',
  'tooltip',
  'extra',
]);

/**
 * Safely coerces unknown cell values (numbers, numeric strings like `"42.5"` or `"$1,200"`,
 * `null`, `undefined`, `NaN`, `Infinity`) into a finite number, defaulting invalid inputs to `0`.
 */
export function sanitizeNumericValue(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const direct = Number(trimmed);
    if (Number.isFinite(direct)) return direct;
    // Strip common currency/grouping commas if purely numeric string
    const cleaned = trimmed.replace(/,/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Checks whether an unknown cell value represents a valid number or coercible numeric string */
export function isCoercibleNumber(raw: unknown): boolean {
  if (typeof raw === 'number') return Number.isFinite(raw);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    return Number.isFinite(Number(trimmed)) || Number.isFinite(Number(trimmed.replace(/,/g, '')));
  }
  return false;
}

export function extractSeriesKeys<TRow extends ChartDataRow>(
  data: readonly TRow[],
  explicitKeys?: readonly string[]
): string[] {
  if (explicitKeys && explicitKeys.length > 0) {
    return [...explicitKeys];
  }
  if (!data || data.length === 0) return [];
  const keys = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    Object.keys(row).forEach((k) => {
      if (RESERVED_ROW_KEYS.has(k) || k.startsWith('_')) return;
      if (isCoercibleNumber(row[k])) {
        keys.add(k);
      }
    });
  }
  return Array.from(keys);
}

/** Returns duplicate category names (if any) found in `data` */
export function findDuplicateCategories(data: readonly ChartDataRow[]): string[] {
  if (!data || data.length < 2) return [];
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const row of data) {
    const cat = String(row?.category ?? '');
    if (seen.has(cat)) dupes.add(cat);
    else seen.add(cat);
  }
  return Array.from(dupes);
}

/** Builds a unique slice/stage key combining row index and category so duplicate categories toggle independently */
export function buildIndexedSliceKey(rowIndex: number, category: unknown): string {
  return `${rowIndex}:${String(category ?? '')}`;
}

export interface FormatValueOptions {
  prefix?: string;
  suffix?: string;
  compact?: boolean;
  compactDecimals?: number;
}

export function formatChartValue(
  val: unknown,
  prefixOrOpts: string | FormatValueOptions = '',
  suffix = ''
): string {
  const safeVal = sanitizeNumericValue(val);

  const opts: FormatValueOptions =
    typeof prefixOrOpts === 'string'
      ? { prefix: prefixOrOpts, suffix, compact: false }
      : prefixOrOpts;

  const pre = opts.prefix ?? '';
  const suf = opts.suffix ?? '';
  const sign = safeVal < 0 ? '-' : '';
  const abs = Math.abs(safeVal);

  if (opts.compact) {
    const dec = opts.compactDecimals ?? (abs >= 100 ? 1 : 2);
    const trimZeros = (n: number, d: number) => Number(n.toFixed(d)).toString();

    if (abs >= 1e12) return `${sign}${pre}${trimZeros(abs / 1e12, dec)}T${suf}`;
    if (abs >= 1e9) return `${sign}${pre}${trimZeros(abs / 1e9, dec)}B${suf}`;
    if (abs >= 1e6) return `${sign}${pre}${trimZeros(abs / 1e6, dec)}M${suf}`;
    if (abs >= 1e3) return `${sign}${pre}${trimZeros(abs / 1e3, abs >= 1e5 ? 0 : 1)}K${suf}`;
    const small = abs === Math.floor(abs) ? abs.toString() : trimZeros(abs, 2);
    return `${sign}${pre}${small}${suf}`;
  }

  const formatted =
    abs >= 1000
      ? abs.toLocaleString(undefined, { maximumFractionDigits: 1 })
      : Number(abs.toFixed(2)).toString();
  return `${sign}${pre}${formatted}${suf}`;
}

export function measureTextWidthPx(text: string, fontSize = 11): number {
  if (!text) return 0;
  let units = 0;
  for (const ch of text) {
    if ('ilI1|.,:;! '.includes(ch)) units += 0.34;
    else if ('mwMW@%'.includes(ch)) units += 0.88;
    else if (ch >= 'A' && ch <= 'Z') units += 0.68;
    else units += 0.58;
  }
  return Math.ceil(units * fontSize);
}

export function truncateSvgLabel(text: string, maxPx: number, fontSize = 11): string {
  if (maxPx <= 20 || measureTextWidthPx(text, fontSize) <= maxPx) return text;
  let out = text;
  while (out.length > 3 && measureTextWidthPx(out + '…', fontSize) > maxPx) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

/** Word-wraps a single line of text to fit within `maxWidthPx` (max `maxLines` lines, truncating overflow on last line) */
export function wrapTextToSlot(
  text: string,
  maxWidthPx: number,
  fontSize = 12,
  maxLines = 3
): string[] {
  const clean = String(text ?? '').trim();
  if (!clean) return [''];
  const safeMaxPx = Math.max(28, maxWidthPx);
  if (measureTextWidthPx(clean, fontSize) <= safeMaxPx) {
    return [clean];
  }

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    const candidate = `${current} ${word}`;
    if (measureTextWidthPx(candidate, fontSize) <= safeMaxPx) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines - 1);
    const remainder = lines.slice(maxLines - 1).join(' ');
    kept.push(truncateSvgLabel(remainder, safeMaxPx, fontSize));
    return kept;
  }

  return lines.map((ln) =>
    measureTextWidthPx(ln, fontSize) > safeMaxPx ? truncateSvgLabel(ln, safeMaxPx, fontSize) : ln
  );
}

export function getCategoryLabelLines(row: ChartDataRow, wrapWidthPx?: number): string[] {
  const raw = String(row?.category ?? '');
  const explicitLines = raw.split(/\r?\n/);
  const lines: string[] = [];

  for (const seg of explicitLines) {
    if (wrapWidthPx !== undefined && wrapWidthPx > 0) {
      lines.push(...wrapTextToSlot(seg, wrapWidthPx, 12, 3));
    } else {
      lines.push(seg);
    }
  }

  if (row?.subLabel !== undefined && row?.subLabel !== null && String(row.subLabel).trim() !== '') {
    const subSegments = String(row.subLabel).split(/\r?\n/);
    for (const sub of subSegments) {
      if (wrapWidthPx !== undefined && wrapWidthPx > 0) {
        lines.push(...wrapTextToSlot(sub, wrapWidthPx, 11, 2));
      } else {
        lines.push(sub);
      }
    }
  }
  return lines;
}

export interface CategoryAxisLabelLayout {
  index: number;
  x: number;
  visible: boolean;
  rotation: number;
  textAnchor: 'middle' | 'end';
  lines: string[];
}

/**
 * Computes category X-axis label layout for `'wrap' | 'rotate' | 'thin'` strategies so labels
 * remain legible when vertical charts have many categories.
 */
export function layoutCategoryAxisLabels(
  rows: readonly ChartDataRow[],
  plotLeft: number,
  plotWidth: number,
  strategy: AxisLabelStrategy = 'wrap'
): { labels: CategoryAxisLabelLayout[]; extraBottomPx: number } {
  const n = rows.length;
  if (n === 0) return { labels: [], extraBottomPx: 0 };

  const step = Math.max(8, plotWidth / n);

  if (strategy === 'thin') {
    const widestLabel = Math.max(
      24,
      ...rows.map((r) =>
        Math.max(...getCategoryLabelLines(r).map((ln) => measureTextWidthPx(ln, 12)))
      )
    );
    const minSlot = widestLabel + 12;
    const stride = Math.max(1, Math.ceil(minSlot / step));
    let maxLines = 1;
    const labels: CategoryAxisLabelLayout[] = rows.map((r, i) => {
      const lines = getCategoryLabelLines(r);
      if (lines.length > maxLines) maxLines = lines.length;
      return {
        index: i,
        x: plotLeft + i * step + step / 2,
        visible: i % stride === 0,
        rotation: 0,
        textAnchor: 'middle',
        lines,
      };
    });
    return { labels, extraBottomPx: (maxLines - 1) * 16 };
  }

  if (strategy === 'rotate') {
    const widestSingle = Math.max(
      0,
      ...rows.map((r) => measureTextWidthPx(String(r?.category ?? '').replace(/\r?\n/g, ' '), 12))
    );
    const shouldRotate = widestSingle > step - 8;
    const maxAllowedPx = 120;
    const labels: CategoryAxisLabelLayout[] = rows.map((r, i) => {
      const baseText = String(r?.category ?? '').replace(/\r?\n/g, ' ');
      const truncated = truncateSvgLabel(baseText, maxAllowedPx, 12);
      const lines = [truncated];
      if (r?.subLabel) {
        lines.push(truncateSvgLabel(String(r.subLabel), maxAllowedPx, 11));
      }
      return {
        index: i,
        x: plotLeft + i * step + step / 2,
        visible: true,
        rotation: shouldRotate ? -38 : 0,
        textAnchor: shouldRotate ? 'end' : 'middle',
        lines,
      };
    });
    const maxRotatedWidth = shouldRotate ? Math.min(maxAllowedPx, widestSingle) : 0;
    const extraBottomPx = shouldRotate
      ? Math.ceil(maxRotatedWidth * Math.sin((38 * Math.PI) / 180)) + 8
      : Math.max(0, ...labels.map((l) => (l.lines.length - 1) * 16));
    return { labels, extraBottomPx };
  }

  // Default: 'wrap'
  const wrapWidth = Math.max(30, step - 8);
  let maxLines = 1;
  const labels: CategoryAxisLabelLayout[] = rows.map((r, i) => {
    const lines = getCategoryLabelLines(r, wrapWidth);
    if (lines.length > maxLines) maxLines = lines.length;
    return {
      index: i,
      x: plotLeft + i * step + step / 2,
      visible: true,
      rotation: 0,
      textAnchor: 'middle',
      lines,
    };
  });

  return { labels, extraBottomPx: (maxLines - 1) * 15 };
}

export interface AxisScaleBounds {
  min: number;
  max: number;
  ticks: number[];
}

/**
 * Computes nice human-readable axis ticks while honoring optional fixed `forcedMin`/`forcedMax` bounds
 * and negative data minimums (`dataMin < 0`). Guaranteed never to return `NaN` ticks.
 */
export function computeNiceTicks(
  dataMax: number,
  count = 5,
  forcedMin?: number,
  forcedMax?: number,
  dataMin = 0
): AxisScaleBounds {
  const safeDataMax = sanitizeNumericValue(dataMax);
  const safeDataMin = sanitizeNumericValue(dataMin);
  const safeCount = Math.max(1, Math.floor(sanitizeNumericValue(count) || 5));

  const minBound =
    forcedMin !== undefined && Number.isFinite(forcedMin)
      ? forcedMin
      : Math.min(0, safeDataMin);

  if (forcedMax !== undefined && Number.isFinite(forcedMax) && forcedMax > minBound) {
    const span = forcedMax - minBound;
    const step = span / safeCount;
    const ticks: number[] = [];
    for (let i = 0; i <= safeCount; i++) {
      ticks.push(Number((minBound + i * step).toFixed(6)));
    }
    return { min: minBound, max: forcedMax, ticks };
  }

  let effectiveMax = Math.max(safeDataMax, minBound);
  if (effectiveMax <= minBound) {
    effectiveMax = minBound === 0 ? 100 : minBound + Math.abs(minBound || 100);
  }

  const span = Math.max(1e-6, effectiveMax - minBound);
  const roughStep = span / safeCount;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const niceMin =
    forcedMin !== undefined && Number.isFinite(forcedMin)
      ? forcedMin
      : Math.floor(minBound / step) * step;
  const niceMax = Math.ceil(effectiveMax / step) * step;
  const finalMax = niceMax <= niceMin ? niceMin + step : niceMax;

  const ticks: number[] = [];
  for (let v = niceMin; v <= finalMax + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  return { min: niceMin, max: finalMax, ticks };
}

/** Cubic-out easing for smooth bar & label tweening */
export function easeOutCubic(t: number): number {
  const safeT = sanitizeNumericValue(t);
  const clamped = Math.max(0, Math.min(1, safeT));
  return 1 - Math.pow(1 - clamped, 3);
}

/** Per-element staggered progress [0..1] given elapsed ms, duration, and index stagger */
export function computeStaggeredProgress(
  elapsedMs: number,
  index: number,
  durationMs = 520,
  staggerMs = 45
): number {
  if (durationMs <= 0) return 1;
  const localElapsed = sanitizeNumericValue(elapsedMs) - index * Math.max(0, sanitizeNumericValue(staggerMs));
  if (localElapsed <= 0) return 0;
  if (localElapsed >= durationMs) return 1;
  return easeOutCubic(localElapsed / durationMs);
}

export function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const safeCx = sanitizeNumericValue(cx);
  const safeCy = sanitizeNumericValue(cy);
  const safeR = Math.max(0, sanitizeNumericValue(r));
  const safeAngle = sanitizeNumericValue(angleDeg);
  const rad = ((safeAngle - 90) * Math.PI) / 180.0;
  return {
    x: safeCx + safeR * Math.cos(rad),
    y: safeCy + safeR * Math.sin(rad),
  };
}

export function describeArcSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sCx = sanitizeNumericValue(cx);
  const sCy = sanitizeNumericValue(cy);
  const sOuter = Math.max(0, sanitizeNumericValue(outerR));
  const sInner = Math.max(0, sanitizeNumericValue(innerR));
  const sStart = sanitizeNumericValue(startAngle);
  const sEnd = sanitizeNumericValue(endAngle);

  if (sOuter <= 0 || sEnd <= sStart + 0.01) return '';
  const clampedEnd = sEnd - sStart >= 359.99 ? sStart + 359.99 : sEnd;
  const outerStart = polarToCartesian(sCx, sCy, sOuter, clampedEnd);
  const outerEnd = polarToCartesian(sCx, sCy, sOuter, sStart);
  const largeArc = clampedEnd - sStart <= 180 ? 0 : 1;

  if (sInner <= 0) {
    return [
      `M ${sCx} ${sCy}`,
      `L ${outerStart.x} ${outerStart.y}`,
      `A ${sOuter} ${sOuter} 0 ${largeArc} 0 ${outerEnd.x} ${outerEnd.y}`,
      'Z',
    ].join(' ');
  }

  const innerStart = polarToCartesian(sCx, sCy, sInner, clampedEnd);
  const innerEnd = polarToCartesian(sCx, sCy, sInner, sStart);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${sOuter} ${sOuter} 0 ${largeArc} 0 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${sInner} ${sInner} 0 ${largeArc} 1 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

export interface PieSliceCandidate {
  index: number;
  category: string;
  pct: number;
  midAngle: number;
}

export interface ResolvedPieLabel {
  index: number;
  visible: boolean;
  side: 'left' | 'right';
  text: string;
  x: number;
  y: number;
  textAnchor: 'start' | 'end';
  leaderPoints: string;
}

export function layoutPieLabels(
  candidates: readonly PieSliceCandidate[],
  cx: number,
  cy: number,
  outerR: number,
  svgW: number,
  svgH: number,
  labelMinPercent = 3,
  minRowSpacing = 16
): ResolvedPieLabel[] {
  const sCx = sanitizeNumericValue(cx);
  const sCy = sanitizeNumericValue(cy);
  const sOuter = Math.max(10, sanitizeNumericValue(outerR));
  const sW = Math.max(100, sanitizeNumericValue(svgW));
  const sH = Math.max(100, sanitizeNumericValue(svgH));

  const results: ResolvedPieLabel[] = candidates.map((c) => ({
    index: c.index,
    visible: false,
    side: 'right',
    text: '',
    x: sCx,
    y: sCy,
    textAnchor: 'start',
    leaderPoints: '',
  }));

  const leftGroup: Array<{ c: PieSliceCandidate; y: number; rimX: number; rimY: number; elbowX: number; elbowY: number }> = [];
  const rightGroup: Array<{ c: PieSliceCandidate; y: number; rimX: number; rimY: number; elbowX: number; elbowY: number }> = [];

  for (const c of candidates) {
    const safePct = sanitizeNumericValue(c.pct);
    if (safePct < labelMinPercent) continue;
    const normAngle = ((sanitizeNumericValue(c.midAngle) % 360) + 360) % 360;
    const isRight = normAngle <= 180;
    const rim = polarToCartesian(sCx, sCy, sOuter + 2, normAngle);
    const elbow = polarToCartesian(sCx, sCy, sOuter + 14, normAngle);
    const entry = {
      c: { ...c, pct: safePct },
      y: elbow.y,
      rimX: rim.x,
      rimY: rim.y,
      elbowX: elbow.x,
      elbowY: elbow.y,
    };
    if (isRight) rightGroup.push(entry);
    else leftGroup.push(entry);
  }

  const relaxVertical = (
    group: typeof rightGroup,
    topBound: number,
    bottomBound: number
  ) => {
    if (group.length === 0) return;
    group.sort((a, b) => a.y - b.y);

    for (let i = 1; i < group.length; i++) {
      if (group[i].y - group[i - 1].y < minRowSpacing) {
        group[i].y = group[i - 1].y + minRowSpacing;
      }
    }
    const last = group[group.length - 1];
    if (last.y > bottomBound) {
      last.y = bottomBound;
      for (let i = group.length - 2; i >= 0; i--) {
        if (group[i + 1].y - group[i].y < minRowSpacing) {
          group[i].y = group[i + 1].y - minRowSpacing;
        }
      }
    }
    if (group[0].y < topBound) {
      group[0].y = topBound;
      for (let i = 1; i < group.length; i++) {
        if (group[i].y - group[i - 1].y < minRowSpacing) {
          group[i].y = Math.min(bottomBound, group[i - 1].y + minRowSpacing);
        }
      }
    }
  };

  const topPad = 16;
  const botPad = Math.max(topPad + 20, sH - 16);
  relaxVertical(rightGroup, topPad, botPad);
  relaxVertical(leftGroup, topPad, botPad);

  const labelGapFromCenter = sOuter + 22;

  for (const item of rightGroup) {
    const anchorX = Math.max(item.elbowX + 6, sCx + labelGapFromCenter * 0.75);
    const maxTextPx = Math.max(48, sW - anchorX - 10);
    const pctStr = `(${item.c.pct.toFixed(1)}%)`;
    const pctPx = measureTextWidthPx(' ' + pctStr, 11);
    const catTrunc = truncateSvgLabel(item.c.category, Math.max(28, maxTextPx - pctPx), 11);
    results[item.c.index] = {
      index: item.c.index,
      visible: true,
      side: 'right',
      text: `${catTrunc} ${pctStr}`,
      x: anchorX + 4,
      y: item.y,
      textAnchor: 'start',
      leaderPoints: `${item.rimX.toFixed(1)},${item.rimY.toFixed(1)} ${item.elbowX.toFixed(1)},${item.y.toFixed(1)} ${anchorX.toFixed(1)},${item.y.toFixed(1)}`,
    };
  }

  for (const item of leftGroup) {
    const anchorX = Math.min(item.elbowX - 6, sCx - labelGapFromCenter * 0.75);
    const maxTextPx = Math.max(48, anchorX - 10);
    const pctStr = `(${item.c.pct.toFixed(1)}%)`;
    const pctPx = measureTextWidthPx(' ' + pctStr, 11);
    const catTrunc = truncateSvgLabel(item.c.category, Math.max(28, maxTextPx - pctPx), 11);
    results[item.c.index] = {
      index: item.c.index,
      visible: true,
      side: 'left',
      text: `${catTrunc} ${pctStr}`,
      x: anchorX - 4,
      y: item.y,
      textAnchor: 'end',
      leaderPoints: `${item.rimX.toFixed(1)},${item.rimY.toFixed(1)} ${item.elbowX.toFixed(1)},${item.y.toFixed(1)} ${anchorX.toFixed(1)},${item.y.toFixed(1)}`,
    };
  }

  return results;
}

export function buildLinePath(points: ReadonlyArray<{ x: number; y: number }>, smooth = true): string {
  const safePts = points.map((p) => ({
    x: sanitizeNumericValue(p.x),
    y: sanitizeNumericValue(p.y),
  }));
  if (safePts.length === 0) return '';
  if (safePts.length === 1) return `M ${safePts[0].x} ${safePts[0].y}`;
  if (!smooth) {
    return safePts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }
  let d = `M ${safePts[0].x} ${safePts[0].y}`;
  for (let i = 0; i < safePts.length - 1; i++) {
    const p0 = safePts[i === 0 ? i : i - 1];
    const p1 = safePts[i];
    const p2 = safePts[i + 1];
    const p3 = safePts[i + 2 < safePts.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export function decimateSeriesPoints<T extends { x: number; y: number }>(
  points: readonly T[],
  maxPoints = 600
): T[] {
  if (points.length <= maxPoints || maxPoints < 4) {
    return [...points];
  }
  const bucketCount = Math.floor((maxPoints - 2) / 2);
  const step = (points.length - 2) / bucketCount;
  const sampled: T[] = [points[0]];

  for (let b = 0; b < bucketCount; b++) {
    const start = 1 + Math.floor(b * step);
    const end = Math.min(points.length - 1, 1 + Math.floor((b + 1) * step));
    if (start >= end) continue;
    let minPt = points[start];
    let maxPt = points[start];
    for (let i = start + 1; i < end; i++) {
      if (points[i].y < minPt.y) minPt = points[i];
      if (points[i].y > maxPt.y) maxPt = points[i];
    }
    if (minPt === maxPt) {
      sampled.push(minPt);
    } else if (minPt.x <= maxPt.x) {
      sampled.push(minPt, maxPt);
    } else {
      sampled.push(maxPt, minPt);
    }
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}

export function parseCsvToChartData(csvText: string): ChartDataRow[] {
  const lines = csvText
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(',').map((c) => c.trim());
    const row: ChartDataRow = { category: cells[0] || 'Item' };
    for (let i = 1; i < headers.length; i++) {
      const key = headers[i];
      if (key === 'subLabel') {
        row.subLabel = cells[i] || '';
      } else {
        row[key] = sanitizeNumericValue(cells[i]);
      }
    }
    return row;
  });
}

export function serializeChartDataToCsv(data: readonly ChartDataRow[], explicitKeys?: readonly string[]): string {
  const series = extractSeriesKeys(data, explicitKeys);
  const hasSub = data.some((r) => !!r.subLabel);
  const header = ['category', ...(hasSub ? ['subLabel'] : []), ...series].join(',');
  const rows = data.map((r) =>
    [
      String(r.category ?? '').replace(/\n/g, ' / '),
      ...(hasSub ? [r.subLabel ?? ''] : []),
      ...series.map((s) => sanitizeNumericValue(r[s])),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function exportSvgElementAsSvg(svgEl: SVGSVGElement, filename = 'vectra-chart.svg'): void {
  if (typeof document === 'undefined' || typeof XMLSerializer === 'undefined') return;
  const serialized = svgEl.cloneNode(true) as SVGSVGElement;
  serialized.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(serialized);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, filename);
}

export function exportSvgElementAsPng(svgEl: SVGSVGElement, bgColor: string, filename = 'vectra-chart@2x.png'): void {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof XMLSerializer === 'undefined') return;
  const serialized = svgEl.cloneNode(true) as SVGSVGElement;
  serialized.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(serialized);
  const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const width = svgEl.viewBox.baseVal.width || 800;
    const height = svgEl.viewBox.baseVal.height || 320;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bgColor || '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((pngBlob) => {
        if (pngBlob) triggerDownload(pngBlob, filename);
        URL.revokeObjectURL(url);
      }, 'image/png');
    }
  };
  img.src = url;
}

export function exportConfigAsJson<TRow extends ChartDataRow>(
  config: ChartConfig<TRow>,
  filename = 'chart-config.json'
): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
  triggerDownload(blob, filename);
}

function triggerDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


/**
 * Parses a CSS color string (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(...)`, `rgba(...)`)
 * into `[r, g, b]` in `0..255`, or returns `null` if invalid/unsupported.
 */
export function parseCssColorToRgb(color: string): [number, number, number] | null {
  if (typeof color !== 'string') return null;
  const raw = color.trim().toLowerCase();
  if (!raw) return null;

  if (raw === 'white') return [255, 255, 255];
  if (raw === 'black') return [0, 0, 0];

  if (raw.startsWith('#')) {
    const hex = raw.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return [r, g, b];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return [r, g, b];
    }
    return null;
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*([+-]?\d+(?:\.\d+)?)\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?)\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?)(?:\s*(?:,|\/)\s*[+-]?\d*(?:\.\d+)?%?)?\s*\)$/
  );
  if (rgbMatch) {
    const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
    return [clamp(Number(rgbMatch[1])), clamp(Number(rgbMatch[2])), clamp(Number(rgbMatch[3]))];
  }

  return null;
}

/** Computes WCAG 2.1 relative luminance (`0..1`) for an `[r, g, b]` tuple (`0..255`). */
export function computeRelativeLuminance(rgb: readonly [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = Math.max(0, Math.min(255, channel)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

/** Computes WCAG 2.1 contrast ratio (`1..21`) between two CSS colors, or `null` if either cannot be parsed. */
export function computeContrastRatio(colorA: string, colorB: string): number | null {
  const rgbA = parseCssColorToRgb(colorA);
  const rgbB = parseCssColorToRgb(colorB);
  if (!rgbA || !rgbB) return null;
  const lumA = computeRelativeLuminance(rgbA);
  const lumB = computeRelativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Pure WCAG contrast helper: chooses `'#ffffff'` (white) or `'#0f172a'` (near-black),
 * whichever achieves the higher WCAG contrast ratio against `bg` (>= 4.5:1 across the sRGB gamut).
 * Falls back to `fallbackTextColor` (default `'#f8fafc'`) if `bg` is invalid or unparseable.
 */
export function getReadableTextColor(bg: string, fallbackTextColor = '#f8fafc'): string {
  const bgRgb = parseCssColorToRgb(bg);
  if (!bgRgb) return fallbackTextColor;

  const bgLum = computeRelativeLuminance(bgRgb);
  const whiteLum = 1.0; // #ffffff
  const darkLum = computeRelativeLuminance([15, 23, 42]); // #0f172a

  const contrastWithWhite = (whiteLum + 0.05) / (bgLum + 0.05);
  const contrastWithDark = (Math.max(bgLum, darkLum) + 0.05) / (Math.min(bgLum, darkLum) + 0.05);

  return contrastWithWhite >= contrastWithDark ? '#ffffff' : '#0f172a';
}

/**
 * Applies an alpha multiplier `opacity` (`0..1`) to a hex or rgb/rgba background color string
 * without affecting child text opacity. If `opacity >= 1` or `color` is unparseable, returns `color` as-is.
 */
export function applyColorOpacity(color: string, opacity?: number): string {
  if (opacity === undefined || !Number.isFinite(opacity) || opacity >= 1) return color;
  const clampedAlpha = Math.max(0, Math.min(1, Number(opacity.toFixed(3))));
  const rgb = parseCssColorToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clampedAlpha})`;
}


/**
 * Computes an SVG `transform` string that scales a pie/donut slice outward from `(cx, cy)`
 * by `hoverScale` (e.g. `1.06`) and optionally shifts it radially along `midAngleDeg` by `hoverOffsetPx`.
 * Returns `null` when both `hoverScale <= 1` (or `1`) and `hoverOffsetPx === 0`.
 */
export function computePieSliceHoverTransform(
  cx: number,
  cy: number,
  midAngleDeg: number,
  hoverScale = 1.06,
  hoverOffsetPx = 0
): string | null {
  const sCx = sanitizeNumericValue(cx);
  const sCy = sanitizeNumericValue(cy);
  const scale = Math.max(0.5, sanitizeNumericValue(hoverScale) || 1);
  const offset = Math.max(0, sanitizeNumericValue(hoverOffsetPx));

  if (Math.abs(scale - 1) < 0.001 && offset < 0.1) {
    return null;
  }

  const rad = ((sanitizeNumericValue(midAngleDeg) - 90) * Math.PI) / 180.0;
  const dx = offset > 0 ? Number((Math.cos(rad) * offset).toFixed(2)) : 0;
  const dy = offset > 0 ? Number((Math.sin(rad) * offset).toFixed(2)) : 0;

  if (Math.abs(scale - 1) < 0.001) {
    return `translate(${dx} ${dy})`;
  }

  const tx = Number((dx + sCx * (1 - scale)).toFixed(2));
  const ty = Number((dy + sCy * (1 - scale)).toFixed(2));
  return `translate(${tx} ${ty}) scale(${Number(scale.toFixed(4))})`;
}


/** Builds an orthogonal step-line SVG path (`M x0 y0 H x1 V y1 ...`) */
export function buildStepLinePath(points: ReadonlyArray<{ x: number; y: number }>): string {
  const safePts = points.map((p) => ({
    x: sanitizeNumericValue(p.x),
    y: sanitizeNumericValue(p.y),
  }));
  if (safePts.length === 0) return '';
  if (safePts.length === 1) return `M ${safePts[0].x} ${safePts[0].y}`;
  let d = `M ${safePts[0].x} ${safePts[0].y}`;
  for (let i = 1; i < safePts.length; i++) {
    const midX = Number(((safePts[i - 1].x + safePts[i].x) / 2).toFixed(2));
    d += ` H ${midX} V ${safePts[i].y} H ${safePts[i].x}`;
  }
  return d;
}
