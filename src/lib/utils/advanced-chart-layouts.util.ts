import { ChartConfig, ChartDataRow, ChartFlowLink, ChartHierarchyNode } from '../models/chart-config.model';
import {
  describeArcSlice,
  extractSeriesKeys,
  measureTextWidthPx,
  polarToCartesian,
  sanitizeNumericValue,
  truncateSvgLabel,
} from './chart-math.util';

export interface GenericSvgShape {
  id: string;
  rowIndex: number;
  series: string;
  val: number;
  formatted: string;
  color: string;
  fill: string;
  anchorX: number;
  anchorY: number;
  kind: 'rect' | 'path' | 'circle' | 'polygon';
  // rect props
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rx?: number;
  // path props
  d?: string;
  stroke?: string;
  strokeWidth?: number;
  fillOpacity?: number;
  // circle props
  cx?: number;
  cy?: number;
  r?: number;
  // polygon props
  points?: string;
  // optional auxiliary lines (whiskers, stems, error caps, links)
  auxPaths?: Array<{ d: string; stroke: string; strokeWidth: number; dash?: string; opacity?: number }>;
  // optional inline label
  label?: {
    text: string;
    x: number;
    y: number;
    anchor?: 'start' | 'middle' | 'end';
    fill?: string;
    fontSize?: number;
    fontWeight?: string;
  };
}

export interface AdvancedLayoutResult {
  shapes: GenericSvgShape[];
  decorations: Array<{
    kind: 'line' | 'path' | 'circle' | 'rect' | 'text';
    d?: string;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    cx?: number;
    cy?: number;
    r?: number;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    rx?: number;
    text?: string;
    anchor?: 'start' | 'middle' | 'end';
    stroke?: string;
    strokeWidth?: number;
    dash?: string;
    fill?: string;
    opacity?: number;
    fontSize?: number;
    fontWeight?: string;
  }>;
}

/** Squarified-style binary split treemap layout */
export function computeTreemapRects(
  items: ReadonlyArray<{ rowIndex: number; label: string; val: number; color: string; fill: string; formatted: string }>,
  x: number,
  y: number,
  w: number,
  h: number
): GenericSvgShape[] {
  const valid = items.filter((it) => it.val > 0);
  if (valid.length === 0 || w <= 2 || h <= 2) return [];

  const out: GenericSvgShape[] = [];
  const subdivide = (
    list: typeof valid,
    bx: number,
    by: number,
    bw: number,
    bh: number
  ) => {
    if (list.length === 0) return;
    if (list.length === 1) {
      const it = list[0];
      const pad = 2;
      const rw = Math.max(2, bw - pad * 2);
      const rh = Math.max(2, bh - pad * 2);
      out.push({
        id: `tm-${it.rowIndex}`,
        rowIndex: it.rowIndex,
        series: it.label,
        val: it.val,
        formatted: it.formatted,
        color: it.color,
        fill: it.fill,
        anchorX: bx + bw / 2,
        anchorY: by + bh / 2,
        kind: 'rect',
        x: bx + pad,
        y: by + pad,
        w: rw,
        h: rh,
        rx: 5,
        label:
          rw > 44 && rh > 24
            ? {
                text: `${truncateSvgLabel(it.label, rw - 10, 11)} (${it.formatted})`,
                x: bx + bw / 2,
                y: by + bh / 2 + 4,
                anchor: 'middle',
                fill: '#ffffff',
                fontSize: 11,
                fontWeight: '600',
              }
            : undefined,
      });
      return;
    }

    const total = list.reduce((s, a) => s + a.val, 0) || 1;
    let acc = 0;
    let splitIdx = 0;
    for (let i = 0; i < list.length - 1; i++) {
      acc += list[i].val;
      splitIdx = i + 1;
      if (acc >= total / 2) break;
    }
    const leftSum = list.slice(0, splitIdx).reduce((s, a) => s + a.val, 0);
    const ratio = Math.max(0.12, Math.min(0.88, leftSum / total));

    if (bw >= bh) {
      const w1 = bw * ratio;
      subdivide(list.slice(0, splitIdx), bx, by, w1, bh);
      subdivide(list.slice(splitIdx), bx + w1, by, bw - w1, bh);
    } else {
      const h1 = bh * ratio;
      subdivide(list.slice(0, splitIdx), bx, by, bw, h1);
      subdivide(list.slice(splitIdx), bx, by + h1, bw, bh - h1);
    }
  };

  const sorted = [...valid].sort((a, b) => b.val - a.val);
  subdivide(sorted, x, y, w, h);
  return out;
}

/** Builds flow links from explicit `config.links` or `data` rows (`category` -> `target` or series matrix) */
export function resolveFlowLinks(
  rows: readonly ChartDataRow[],
  seriesKeys: readonly string[],
  explicitLinks?: readonly ChartFlowLink[]
): Array<{ source: string; target: string; value: number; rowIndex: number }> {
  if (explicitLinks && explicitLinks.length > 0) {
    return explicitLinks.map((l, idx) => ({
      source: l.source,
      target: l.target,
      value: Math.max(0, sanitizeNumericValue(l.value)),
      rowIndex: Math.min(idx, Math.max(0, rows.length - 1)),
    }));
  }

  const links: Array<{ source: string; target: string; value: number; rowIndex: number }> = [];
  const hasTargetField = rows.some((r) => typeof r?.target === 'string' && r.target.trim().length > 0);

  if (hasTargetField && seriesKeys.length > 0) {
    const valKey = seriesKeys[0];
    rows.forEach((r, ri) => {
      const v = Math.max(0, sanitizeNumericValue(r?.[valKey]));
      if (v > 0) {
        links.push({
          source: String(r.category ?? `Source ${ri + 1}`),
          target: String(r.target ?? `Target ${ri + 1}`),
          value: v,
          rowIndex: ri,
        });
      }
    });
    return links;
  }

  // Fallback: treat each row.category as source and each seriesKey as target stage!
  rows.forEach((r, ri) => {
    seriesKeys.forEach((sk) => {
      const v = Math.max(0, sanitizeNumericValue(r?.[sk]));
      if (v > 0) {
        links.push({
          source: String(r?.category ?? `Node ${ri + 1}`),
          target: sk,
          value: v,
          rowIndex: ri,
        });
      }
    });
  });
  return links;
}

/** Computes advanced layout for specialized ChartTypes (hierarchy, flow, polar, gauges, financial, statistical, timelines, etc.) */
export function computeSpecializedChartLayout<TRow extends ChartDataRow>(params: {
  cfg: ChartConfig<TRow>;
  rows: readonly TRow[];
  visibleSeries: readonly string[];
  allSeries: readonly string[];
  palette: readonly string[];
  svgW: number;
  svgH: number;
  pad: { top: number; right: number; bottom: number; left: number };
  gridColor: string;
  textColor: string;
  subtextColor: string;
  bgColor: string;
  fmtPoint: (val: number, row?: TRow, series?: string) => string;
  fmtAxis: (val: number) => string;
  resolveFill: (colorIdx: number, color: string) => string;
  progressFn: (idx: number) => number;
}): AdvancedLayoutResult {
  const {
    cfg,
    rows,
    visibleSeries,
    allSeries,
    palette,
    svgW,
    svgH,
    pad,
    gridColor,
    textColor,
    subtextColor,
    bgColor,
    fmtPoint,
    fmtAxis,
    resolveFill,
    progressFn,
  } = params;

  const shapes: GenericSvgShape[] = [];
  const decorations: AdvancedLayoutResult['decorations'] = [];
  const t = cfg.type;
  const primary = visibleSeries[0] ?? allSeries[0] ?? 'Value';
  const secondary = visibleSeries[1] ?? allSeries[1];
  const cx = svgW / 2;
  const cy = svgH / 2;
  const plotLeft = pad.left;
  const plotTop = pad.top;
  const plotW = Math.max(60, svgW - pad.left - pad.right);
  const plotH = Math.max(60, svgH - pad.top - pad.bottom);

  // 1. SQUARIFIED TREEMAP ('treemap')
  if (t === 'treemap') {
    const items = rows.map((r, ri) => {
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      const color = palette[ri % palette.length];
      return {
        rowIndex: ri,
        label: String(r?.category ?? `Item ${ri + 1}`),
        val: val * progressFn(ri),
        color,
        fill: resolveFill(ri, color),
        formatted: fmtPoint(val, r, primary),
      };
    });
    return {
      shapes: computeTreemapRects(items, 12, 12, svgW - 24, svgH - 24),
      decorations,
    };
  }

  // 2. SUNBURST ('sunburst') & NESTED DONUT ('nested-donut')
  if (t === 'sunburst' || t === 'nested-donut') {
    const maxR = Math.max(55, Math.min(cx - 40, cy - 22));
    const seriesList = visibleSeries.length >= 2 ? visibleSeries : [primary];

    if (t === 'nested-donut' || seriesList.length >= 2) {
      const ringCount = seriesList.length;
      const innerStart = maxR * 0.28;
      const ringThickness = ((maxR - innerStart) / ringCount) - 4;

      seriesList.forEach((sKey, ringIdx) => {
        const rIn = innerStart + ringIdx * (ringThickness + 4);
        const rOut = rIn + ringThickness;
        const tot = rows.reduce((sum, r) => sum + Math.max(0, sanitizeNumericValue(r?.[sKey])), 0) || 1;
        let angle = 0;
        rows.forEach((r, ri) => {
          const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
          const sweep = (val / tot) * 360 * progressFn(ri);
          const mid = angle + sweep / 2;
          const pt = polarToCartesian(cx, cy, (rIn + rOut) / 2, mid);
          const color = palette[ri % palette.length];
          shapes.push({
            id: `nd-${ringIdx}-${ri}`,
            rowIndex: ri,
            series: sKey,
            val,
            formatted: fmtPoint(val, r, sKey),
            color,
            fill: resolveFill(ri, color),
            anchorX: pt.x,
            anchorY: pt.y,
            kind: 'path',
            d: describeArcSlice(cx, cy, rOut, rIn, angle, angle + sweep),
            stroke: bgColor,
            strokeWidth: 1.5,
          });
          angle += (val / tot) * 360;
        });
      });
      return { shapes, decorations };
    }

    // Single-series hierarchical Sunburst grouped by `row.parent` (or synthetic top groups)
    const groups = new Map<string, Array<{ row: TRow; ri: number; val: number }>>();
    rows.forEach((r, ri) => {
      const gName = String(r?.parent || (ri % 2 === 0 ? 'Core' : 'Expansion'));
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      if (!groups.has(gName)) groups.set(gName, []);
      groups.get(gName)!.push({ row: r, ri, val });
    });
    const total = rows.reduce((s, r) => s + Math.max(0, sanitizeNumericValue(r?.[primary])), 0) || 1;
    let angle = 0;
    let gIdx = 0;
    groups.forEach((children, gName) => {
      const gSum = children.reduce((s, c) => s + c.val, 0);
      const gSweep = (gSum / total) * 360;
      const gColor = palette[gIdx % palette.length];
      const firstChild = children[0];
      const midG = polarToCartesian(cx, cy, maxR * 0.42, angle + gSweep / 2);
      shapes.push({
        id: `sb-inner-${gIdx}`,
        rowIndex: firstChild.ri,
        series: gName,
        val: gSum,
        formatted: fmtAxis(gSum),
        color: gColor,
        fill: gColor,
        anchorX: midG.x,
        anchorY: midG.y,
        kind: 'path',
        d: describeArcSlice(cx, cy, maxR * 0.58, maxR * 0.25, angle, angle + gSweep * progressFn(gIdx)),
        stroke: bgColor,
        strokeWidth: 2,
      });

      let childAngle = angle;
      children.forEach((c) => {
        const cSweep = (c.val / total) * 360;
        const midC = polarToCartesian(cx, cy, maxR * 0.80, childAngle + cSweep / 2);
        shapes.push({
          id: `sb-outer-${c.ri}`,
          rowIndex: c.ri,
          series: String(c.row.category ?? ''),
          val: c.val,
          formatted: fmtPoint(c.val, c.row, primary),
          color: gColor,
          fill: gColor,
          fillOpacity: 0.78,
          anchorX: midC.x,
          anchorY: midC.y,
          kind: 'path',
          d: describeArcSlice(cx, cy, maxR, maxR * 0.60, childAngle, childAngle + cSweep * progressFn(c.ri)),
          stroke: bgColor,
          strokeWidth: 1.5,
        });
        childAngle += cSweep;
      });
      angle += gSweep;
      gIdx++;
    });
    return { shapes, decorations };
  }

  // 3. PACKED CIRCLES ('packed-circles')
  if (t === 'packed-circles') {
    const vals = rows.map((r) => Math.max(1, sanitizeNumericValue(r?.[primary])));
    const maxV = Math.max(1, ...vals);
    const maxBubbleR = Math.min(svgW, svgH) / Math.max(3.2, Math.sqrt(rows.length) * 1.9);
    // Golden-angle phyllotaxis spiral packing
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    rows.forEach((r, ri) => {
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      const radius = Math.max(14, Math.sqrt((val || 1) / maxV) * maxBubbleR) * progressFn(ri);
      const dist = ri === 0 ? 0 : Math.sqrt(ri) * (maxBubbleR * 1.38);
      const bx = cx + Math.cos(ri * goldenAngle) * dist;
      const by = cy + Math.sin(ri * goldenAngle) * dist * 0.78;
      const color = palette[ri % palette.length];
      shapes.push({
        id: `pc-${ri}`,
        rowIndex: ri,
        series: primary,
        val,
        formatted: fmtPoint(val, r, primary),
        color,
        fill: resolveFill(ri, color),
        fillOpacity: 0.86,
        anchorX: bx,
        anchorY: by,
        kind: 'circle',
        cx: bx,
        cy: by,
        r: radius,
        stroke: bgColor,
        strokeWidth: 2,
        label:
          radius >= 20
            ? {
                text: truncateSvgLabel(String(r?.category ?? ''), radius * 1.7, 10),
                x: bx,
                y: by + 4,
                anchor: 'middle',
                fill: '#ffffff',
                fontSize: 10,
                fontWeight: '600',
              }
            : undefined,
      });
    });
    return { shapes, decorations };
  }

  // 4. FORCE-DIRECTED NETWORK ('force-directed') & ORG TREE ('org-tree') & ICICLE PARTITION ('partition')
  if (t === 'force-directed' || t === 'org-tree' || t === 'partition') {
    if (t === 'partition') {
      const total = rows.reduce((s, r) => s + Math.max(1, sanitizeNumericValue(r?.[primary])), 0) || 1;
      // Top root bar
      decorations.push({
        kind: 'rect',
        x: 16,
        y: 14,
        w: svgW - 32,
        h: (svgH - 40) * 0.28,
        rx: 6,
        fill: palette[0],
        opacity: 0.9,
      });
      decorations.push({
        kind: 'text',
        x: cx,
        y: 14 + (svgH - 40) * 0.16,
        text: `${cfg.title || 'Total'}: ${fmtAxis(total)}`,
        anchor: 'middle',
        fill: '#ffffff',
        fontSize: 12,
        fontWeight: '700',
      });
      let curX = 16;
      const availW = svgW - 32;
      const rowY = 20 + (svgH - 40) * 0.30;
      const rowH = (svgH - 40) * 0.66;
      rows.forEach((r, ri) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const w = Math.max(4, ((val || 1) / total) * availW - 3) * progressFn(ri);
        const color = palette[(ri + 1) % palette.length];
        shapes.push({
          id: `part-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: resolveFill(ri, color),
          anchorX: curX + w / 2,
          anchorY: rowY + rowH / 2,
          kind: 'rect',
          x: curX,
          y: rowY,
          w,
          h: rowH,
          rx: 5,
          label:
            w > 42
              ? {
                  text: truncateSvgLabel(String(r?.category ?? ''), w - 8, 10.5),
                  x: curX + w / 2,
                  y: rowY + rowH / 2 + 4,
                  anchor: 'middle',
                  fill: '#ffffff',
                  fontSize: 10.5,
                  fontWeight: '600',
                }
              : undefined,
        });
        curX += ((val || 1) / total) * availW;
      });
      return { shapes, decorations };
    }

    if (t === 'org-tree') {
      const rootX = cx;
      const rootY = 38;
      decorations.push({ kind: 'circle', cx: rootX, cy: rootY, r: 18, fill: palette[0] });
      decorations.push({
        kind: 'text',
        x: rootX,
        y: rootY - 24,
        text: cfg.title || 'Root',
        anchor: 'middle',
        fill: textColor,
        fontSize: 11.5,
        fontWeight: '700',
      });
      const n = Math.max(1, rows.length);
      const leafY = svgH - 52;
      rows.forEach((r, ri) => {
        const lx = 48 + (ri + 0.5) * ((svgW - 96) / n);
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const color = palette[(ri + 1) % palette.length];
        const midY = (rootY + leafY) / 2;
        decorations.push({
          kind: 'path',
          d: `M ${rootX} ${rootY + 18} C ${rootX} ${midY}, ${lx} ${midY}, ${lx} ${leafY - 18}`,
          stroke: gridColor,
          strokeWidth: 2,
        });
        shapes.push({
          id: `org-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          anchorX: lx,
          anchorY: leafY,
          kind: 'circle',
          cx: lx,
          cy: leafY,
          r: 16 * progressFn(ri),
          stroke: bgColor,
          strokeWidth: 2,
          label: {
            text: truncateSvgLabel(String(r?.category ?? ''), Math.max(44, (svgW - 96) / n - 6), 10.5),
            x: lx,
            y: leafY + 30,
            anchor: 'middle',
            fill: textColor,
            fontSize: 10.5,
            fontWeight: '600',
          },
        });
      });
      return { shapes, decorations };
    }

    // Force-directed hub-and-spoke spring layout
    const n = Math.max(1, rows.length);
    const orbitR = Math.min(cx - 65, cy - 42);
    const maxV = Math.max(1, ...rows.map((r) => Math.max(1, sanitizeNumericValue(r?.[primary]))));
    decorations.push({ kind: 'circle', cx, cy, r: 22, fill: palette[0], opacity: 0.92 });
    rows.forEach((r, ri) => {
      const ang = (ri * 360) / n;
      const pos = polarToCartesian(cx, cy, orbitR * progressFn(ri), ang);
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      const nodeR = 11 + (val / maxV) * 14;
      const color = palette[(ri + 1) % palette.length];
      decorations.push({
        kind: 'line',
        x1: cx,
        y1: cy,
        x2: pos.x,
        y2: pos.y,
        stroke: gridColor,
        strokeWidth: 1.8,
      });
      shapes.push({
        id: `fd-${ri}`,
        rowIndex: ri,
        series: primary,
        val,
        formatted: fmtPoint(val, r, primary),
        color,
        fill: color,
        anchorX: pos.x,
        anchorY: pos.y,
        kind: 'circle',
        cx: pos.x,
        cy: pos.y,
        r: nodeR,
        stroke: bgColor,
        strokeWidth: 2,
        label: {
          text: String(r?.category ?? ''),
          x: pos.x,
          y: pos.y - nodeR - 6,
          anchor: 'middle',
          fill: textColor,
          fontSize: 11,
          fontWeight: '600',
        },
      });
    });
    return { shapes, decorations };
  }

  // 5. SANKEY DIAGRAM ('sankey')
  if (t === 'sankey') {
    const links = resolveFlowLinks(rows, visibleSeries.length ? visibleSeries : allSeries, cfg.links);
    const leftNodes = Array.from(new Set(links.map((l) => l.source)));
    const rightNodes = Array.from(new Set(links.map((l) => l.target)));
    const totalFlow = links.reduce((s, l) => s + l.value, 0) || 1;
    const availH = svgH - 48;
    const leftX = 96;
    const rightX = svgW - 112;
    const nodeW = 16;

    const leftTotals = new Map<string, number>();
    const rightTotals = new Map<string, number>();
    links.forEach((l) => {
      leftTotals.set(l.source, (leftTotals.get(l.source) ?? 0) + l.value);
      rightTotals.set(l.target, (rightTotals.get(l.target) ?? 0) + l.value);
    });

    const leftGeom = new Map<string, { y: number; h: number; curY: number; color: string }>();
    let ly = 24;
    const lGap = leftNodes.length > 1 ? Math.min(14, (availH * 0.18) / (leftNodes.length - 1)) : 0;
    const lScaleH = availH - lGap * Math.max(0, leftNodes.length - 1);
    leftNodes.forEach((name, idx) => {
      const h = Math.max(8, ((leftTotals.get(name) ?? 0) / totalFlow) * lScaleH);
      const color = palette[idx % palette.length];
      leftGeom.set(name, { y: ly, h, curY: ly, color });
      decorations.push({ kind: 'rect', x: leftX, y: ly, w: nodeW, h, rx: 3, fill: color });
      decorations.push({
        kind: 'text',
        x: leftX - 8,
        y: ly + h / 2 + 4,
        text: truncateSvgLabel(name, 82, 11),
        anchor: 'end',
        fill: textColor,
        fontSize: 11,
        fontWeight: '600',
      });
      ly += h + lGap;
    });

    const rightGeom = new Map<string, { y: number; h: number; curY: number; color: string }>();
    let ry = 24;
    const rGap = rightNodes.length > 1 ? Math.min(14, (availH * 0.18) / (rightNodes.length - 1)) : 0;
    const rScaleH = availH - rGap * Math.max(0, rightNodes.length - 1);
    rightNodes.forEach((name, idx) => {
      const h = Math.max(8, ((rightTotals.get(name) ?? 0) / totalFlow) * rScaleH);
      const color = palette[(idx + leftNodes.length) % palette.length];
      rightGeom.set(name, { y: ry, h, curY: ry, color });
      decorations.push({ kind: 'rect', x: rightX, y: ry, w: nodeW, h, rx: 3, fill: color });
      decorations.push({
        kind: 'text',
        x: rightX + nodeW + 8,
        y: ry + h / 2 + 4,
        text: truncateSvgLabel(name, 96, 11),
        anchor: 'start',
        fill: textColor,
        fontSize: 11,
        fontWeight: '600',
      });
      ry += h + rGap;
    });

    links.forEach((lnk, li) => {
      const lg = leftGeom.get(lnk.source);
      const rg = rightGeom.get(lnk.target);
      if (!lg || !rg) return;
      const h1 = Math.max(3, (lnk.value / (leftTotals.get(lnk.source) || 1)) * lg.h);
      const h2 = Math.max(3, (lnk.value / (rightTotals.get(lnk.target) || 1)) * rg.h);
      const y1Top = lg.curY;
      const y2Top = rg.curY;
      lg.curY += h1;
      rg.curY += h2;

      const x1 = leftX + nodeW;
      const x2 = rightX;
      const midX = (x1 + x2) / 2;
      const d = [
        `M ${x1} ${y1Top}`,
        `C ${midX} ${y1Top}, ${midX} ${y2Top}, ${x2} ${y2Top}`,
        `L ${x2} ${y2Top + h2}`,
        `C ${midX} ${y2Top + h2}, ${midX} ${y1Top + h1}, ${x1} ${y1Top + h1}`,
        'Z',
      ].join(' ');

      shapes.push({
        id: `sk-${li}`,
        rowIndex: lnk.rowIndex,
        series: `${lnk.source} → ${lnk.target}`,
        val: lnk.value,
        formatted: fmtAxis(lnk.value),
        color: lg.color,
        fill: lg.color,
        fillOpacity: 0.36 * progressFn(li),
        anchorX: midX,
        anchorY: (y1Top + y2Top + (h1 + h2) / 2) / 2,
        kind: 'path',
        d,
      });
    });
    return { shapes, decorations };
  }

  // 6. CHORD DIAGRAM ('chord') & ARC DIAGRAM ('arc-diagram')
  if (t === 'chord' || t === 'arc-diagram') {
    const links = resolveFlowLinks(rows, visibleSeries.length ? visibleSeries : allSeries, cfg.links);
    const nodes = Array.from(new Set([...links.map((l) => l.source), ...links.map((l) => l.target)]));
    const n = Math.max(2, nodes.length);

    if (t === 'arc-diagram') {
      const baseY = svgH - 54;
      const stepX = (svgW - 100) / Math.max(1, n - 1);
      const nodeX = new Map<string, number>();
      nodes.forEach((nm, idx) => {
        const nx = 50 + idx * stepX;
        nodeX.set(nm, nx);
        decorations.push({ kind: 'circle', cx: nx, cy: baseY, r: 7, fill: palette[idx % palette.length] });
        decorations.push({
          kind: 'text',
          x: nx,
          y: baseY + 22,
          text: truncateSvgLabel(nm, Math.max(44, stepX - 6), 10.5),
          anchor: 'middle',
          fill: textColor,
          fontSize: 10.5,
          fontWeight: '600',
        });
      });
      const maxLink = Math.max(1, ...links.map((l) => l.value));
      links.forEach((lnk, li) => {
        const x1 = nodeX.get(lnk.source) ?? 50;
        const x2 = nodeX.get(lnk.target) ?? svgW - 50;
        const span = Math.abs(x2 - x1);
        const arcH = Math.min(baseY - 24, span * 0.52) * progressFn(li);
        const midX = (x1 + x2) / 2;
        const color = palette[nodes.indexOf(lnk.source) % palette.length];
        shapes.push({
          id: `arc-${li}`,
          rowIndex: lnk.rowIndex,
          series: `${lnk.source} → ${lnk.target}`,
          val: lnk.value,
          formatted: fmtAxis(lnk.value),
          color,
          fill: 'none',
          stroke: color,
          strokeWidth: 2 + (lnk.value / maxLink) * 6,
          anchorX: midX,
          anchorY: baseY - arcH * 0.75,
          kind: 'path',
          d: `M ${x1} ${baseY} Q ${midX} ${baseY - arcH * 1.4} ${x2} ${baseY}`,
        });
      });
      return { shapes, decorations };
    }

    // Chord diagram
    const outerR = Math.max(55, Math.min(cx - 75, cy - 28));
    const innerR = outerR - 12;
    const sliceDeg = 360 / n;
    const nodeAngles = new Map<string, number>();
    nodes.forEach((nm, idx) => {
      const start = idx * sliceDeg + 2;
      const end = (idx + 1) * sliceDeg - 2;
      const mid = (start + end) / 2;
      nodeAngles.set(nm, mid);
      const color = palette[idx % palette.length];
      decorations.push({
        kind: 'path',
        d: describeArcSlice(cx, cy, outerR, innerR, start, end),
        fill: color,
      });
      const lblPt = polarToCartesian(cx, cy, outerR + 18, mid);
      decorations.push({
        kind: 'text',
        x: lblPt.x,
        y: lblPt.y + 4,
        text: truncateSvgLabel(nm, 72, 10.5),
        anchor: mid > 180 ? 'end' : 'start',
        fill: textColor,
        fontSize: 10.5,
        fontWeight: '600',
      });
    });

    links.forEach((lnk, li) => {
      const a1 = nodeAngles.get(lnk.source) ?? 0;
      const a2 = nodeAngles.get(lnk.target) ?? 180;
      const p1a = polarToCartesian(cx, cy, innerR - 2, a1 - 4);
      const p1b = polarToCartesian(cx, cy, innerR - 2, a1 + 4);
      const p2a = polarToCartesian(cx, cy, innerR - 2, a2 - 4);
      const p2b = polarToCartesian(cx, cy, innerR - 2, a2 + 4);
      const color = palette[nodes.indexOf(lnk.source) % palette.length];
      const d = [
        `M ${p1a.x} ${p1a.y}`,
        `Q ${cx} ${cy} ${p2a.x} ${p2a.y}`,
        `L ${p2b.x} ${p2b.y}`,
        `Q ${cx} ${cy} ${p1b.x} ${p1b.y}`,
        'Z',
      ].join(' ');
      shapes.push({
        id: `ch-${li}`,
        rowIndex: lnk.rowIndex,
        series: `${lnk.source} ↔ ${lnk.target}`,
        val: lnk.value,
        formatted: fmtAxis(lnk.value),
        color,
        fill: color,
        fillOpacity: 0.34 * progressFn(li),
        anchorX: (p1a.x + p2a.x + cx) / 3,
        anchorY: (p1a.y + p2a.y + cy) / 3,
        kind: 'path',
        d,
      });
    });
    return { shapes, decorations };
  }

  // 7. VENN DIAGRAM ('venn')
  if (t === 'venn') {
    const subset = rows.slice(0, 3);
    const rCircle = Math.min(cx * 0.42, cy * 0.62);
    const offsets =
      subset.length === 1
        ? [{ dx: 0, dy: 0 }]
        : subset.length === 2
        ? [{ dx: -rCircle * 0.52, dy: 0 }, { dx: rCircle * 0.52, dy: 0 }]
        : [
            { dx: -rCircle * 0.48, dy: -rCircle * 0.32 },
            { dx: rCircle * 0.48, dy: -rCircle * 0.32 },
            { dx: 0, dy: rCircle * 0.46 },
          ];
    subset.forEach((r, ri) => {
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      const color = palette[ri % palette.length];
      const vx = cx + offsets[ri].dx;
      const vy = cy + offsets[ri].dy;
      shapes.push({
        id: `venn-${ri}`,
        rowIndex: ri,
        series: primary,
        val,
        formatted: fmtPoint(val, r, primary),
        color,
        fill: color,
        fillOpacity: 0.48,
        stroke: color,
        strokeWidth: 2,
        anchorX: vx,
        anchorY: vy,
        kind: 'circle',
        cx: vx,
        cy: vy,
        r: rCircle * progressFn(ri),
        label: {
          text: `${r?.category ?? ''}: ${fmtPoint(val, r, primary)}`,
          x: vx,
          y: vy + (ri === 2 ? 16 : -6),
          anchor: 'middle',
          fill: textColor,
          fontSize: 11.5,
          fontWeight: '700',
        },
      });
    });
    return { shapes, decorations };
  }

  // 8. HEATMAP MATRIX ('heatmap')
  if (t === 'heatmap') {
    const cols = visibleSeries.length > 0 ? visibleSeries : [primary];
    const nRows = Math.max(1, rows.length);
    const nCols = Math.max(1, cols.length);
    const cellW = plotW / nCols;
    const cellH = plotH / nRows;
    let maxV = 0;
    rows.forEach((r) =>
      cols.forEach((c) => {
        const v = Math.max(0, sanitizeNumericValue(r?.[c]));
        if (v > maxV) maxV = v;
      })
    );
    maxV = maxV || 1;
    const baseColor = palette[0];

    cols.forEach((cName, ci) => {
      decorations.push({
        kind: 'text',
        x: plotLeft + ci * cellW + cellW / 2,
        y: svgH - pad.bottom + 18,
        text: truncateSvgLabel(cName, cellW - 6, 11),
        anchor: 'middle',
        fill: textColor,
        fontSize: 11,
        fontWeight: '600',
      });
    });

    rows.forEach((r, ri) => {
      decorations.push({
        kind: 'text',
        x: plotLeft - 10,
        y: plotTop + ri * cellH + cellH / 2 + 4,
        text: truncateSvgLabel(String(r?.category ?? ''), pad.left - 16, 11),
        anchor: 'end',
        fill: subtextColor,
        fontSize: 11,
      });

      cols.forEach((cName, ci) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[cName]));
        const intensity = Math.max(0.12, Math.min(1, val / maxV)) * progressFn(ri);
        const cxCell = plotLeft + ci * cellW + 2;
        const cyCell = plotTop + ri * cellH + 2;
        const cw = Math.max(4, cellW - 4);
        const ch = Math.max(4, cellH - 4);
        shapes.push({
          id: `hm-${ri}-${cName}`,
          rowIndex: ri,
          series: cName,
          val,
          formatted: fmtPoint(val, r, cName),
          color: baseColor,
          fill: baseColor,
          fillOpacity: intensity,
          anchorX: cxCell + cw / 2,
          anchorY: cyCell + ch / 2,
          kind: 'rect',
          x: cxCell,
          y: cyCell,
          w: cw,
          h: ch,
          rx: 4,
          label:
            cw > 36 && ch > 20
              ? {
                  text: fmtPoint(val, r, cName),
                  x: cxCell + cw / 2,
                  y: cyCell + ch / 2 + 4,
                  anchor: 'middle',
                  fill: intensity > 0.55 ? '#ffffff' : textColor,
                  fontSize: 10.5,
                  fontWeight: '600',
                }
              : undefined,
        });
      });
    });
    return { shapes, decorations };
  }

  // 9. WORD CLOUD ('word-cloud')
  if (t === 'word-cloud') {
    const vals = rows.map((r) => Math.max(1, sanitizeNumericValue(r?.[primary])));
    const maxV = Math.max(1, ...vals);
    const minV = Math.min(...vals);
    const sorted = rows
      .map((r, ri) => ({ r, ri, val: Math.max(1, sanitizeNumericValue(r?.[primary])) }))
      .sort((a, b) => b.val - a.val);

    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    sorted.forEach((item, idx) => {
      const norm = maxV === minV ? 0.6 : (item.val - minV) / (maxV - minV);
      const fontSize = Math.round(13 + norm * 24);
      const word = String(item.r?.category ?? `Tag ${item.ri + 1}`);
      const tw = measureTextWidthPx(word, fontSize) + 10;
      const th = fontSize + 6;
      let px = cx;
      let py = cy;
      for (let step = 0; step < 260; step++) {
        const angle = step * 0.48;
        const rad = step * 2.4;
        const tx = cx + Math.cos(angle) * rad * 1.45;
        const ty = cy + Math.sin(angle) * rad * 0.82;
        const box = { x1: tx - tw / 2, y1: ty - th / 2, x2: tx + tw / 2, y2: ty + th / 2 };
        if (
          box.x1 > 10 &&
          box.x2 < svgW - 10 &&
          box.y1 > 10 &&
          box.y2 < svgH - 10 &&
          !placed.some((p) => !(box.x2 < p.x1 || box.x1 > p.x2 || box.y2 < p.y1 || box.y1 > p.y2))
        ) {
          px = tx;
          py = ty;
          placed.push(box);
          break;
        }
      }
      const color = palette[item.ri % palette.length];
      shapes.push({
        id: `wc-${item.ri}`,
        rowIndex: item.ri,
        series: primary,
        val: item.val,
        formatted: fmtPoint(item.val, item.r, primary),
        color,
        fill: color,
        fillOpacity: 0.10,
        anchorX: px,
        anchorY: py - th / 2,
        kind: 'rect',
        x: px - tw / 2,
        y: py - th / 2,
        w: tw,
        h: th,
        rx: 6,
        label: {
          text: word,
          x: px,
          y: py + fontSize * 0.34,
          anchor: 'middle',
          fill: color,
          fontSize: Math.round(fontSize * Math.max(0.4, progressFn(idx))),
          fontWeight: '700',
        },
      });
    });
    return { shapes, decorations };
  }

  // 10. SERPENTINE TIMELINE ('serpentine-timeline') & SPIRAL TIMELINE ('spiral-timeline')
  if (t === 'serpentine-timeline' || t === 'spiral-timeline') {
    const n = Math.max(1, rows.length);
    const maxV = Math.max(1, ...rows.map((r) => Math.max(1, sanitizeNumericValue(r?.[primary]))));

    if (t === 'spiral-timeline') {
      const maxR = Math.min(cx - 48, cy - 28);
      let spiralD = '';
      const steps = 140;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const ang = frac * 720; // 2 full revolutions
        const r = 22 + frac * (maxR - 22);
        const pt = polarToCartesian(cx, cy, r, ang);
        spiralD += `${s === 0 ? 'M' : ' L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }
      decorations.push({ kind: 'path', d: spiralD, stroke: gridColor, strokeWidth: 2.5, dash: '4 3' });

      rows.forEach((r, ri) => {
        const frac = (ri + 1) / (n + 1);
        const ang = frac * 720;
        const rad = 22 + frac * (maxR - 22);
        const pt = polarToCartesian(cx, cy, rad, ang);
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const dotR = (7 + (val / maxV) * 11) * progressFn(ri);
        const color = palette[ri % palette.length];
        shapes.push({
          id: `sp-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          anchorX: pt.x,
          anchorY: pt.y,
          kind: 'circle',
          cx: pt.x,
          cy: pt.y,
          r: dotR,
          stroke: bgColor,
          strokeWidth: 2,
          label: {
            text: truncateSvgLabel(String(r?.category ?? ''), 64, 10),
            x: pt.x,
            y: pt.y - dotR - 5,
            anchor: 'middle',
            fill: textColor,
            fontSize: 10,
            fontWeight: '600',
          },
        });
      });
      return { shapes, decorations };
    }

    // Serpentine 3-lane S-curve track
    const laneY = [svgH * 0.24, svgH * 0.52, svgH * 0.80];
    const lx = 72;
    const rx = svgW - 72;
    const rTurn = (laneY[1] - laneY[0]) / 2;
    const serpPath = [
      `M ${lx} ${laneY[0]} L ${rx} ${laneY[0]}`,
      `A ${rTurn} ${rTurn} 0 0 1 ${rx} ${laneY[1]}`,
      `L ${lx} ${laneY[1]}`,
      `A ${rTurn} ${rTurn} 0 0 0 ${lx} ${laneY[2]}`,
      `L ${rx} ${laneY[2]}`,
    ].join(' ');
    decorations.push({ kind: 'path', d: serpPath, stroke: gridColor, strokeWidth: 6 });

    rows.forEach((r, ri) => {
      const frac = n === 1 ? 0.5 : ri / (n - 1);
      const lane = Math.min(2, Math.floor(frac * 3));
      const localFrac = Math.min(1, (frac - lane / 3) * 3);
      const px = lane === 1 ? rx - localFrac * (rx - lx) : lx + localFrac * (rx - lx);
      const py = laneY[lane];
      const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
      const color = palette[ri % palette.length];
      shapes.push({
        id: `serp-${ri}`,
        rowIndex: ri,
        series: primary,
        val,
        formatted: fmtPoint(val, r, primary),
        color,
        fill: color,
        anchorX: px,
        anchorY: py,
        kind: 'circle',
        cx: px,
        cy: py,
        r: 10 * progressFn(ri),
        stroke: bgColor,
        strokeWidth: 2.5,
        label: {
          text: `${truncateSvgLabel(String(r?.category ?? ''), 72, 10.5)} (${fmtPoint(val, r, primary)})`,
          x: px,
          y: py - 16,
          anchor: 'middle',
          fill: textColor,
          fontSize: 10.5,
          fontWeight: '600',
        },
      });
    });
    return { shapes, decorations };
  }

  // 11. SPECIALIZED PIE / SLICED / WAFFLE MODES
  if (
    t === 'semi-pie' ||
    t === 'variable-radius-pie' ||
    t === 'pyramid' ||
    t === 'horizontal-funnel' ||
    t === 'pictorial-stacked' ||
    t === 'waffle'
  ) {
    if (t === 'semi-pie') {
      const baseY = svgH * 0.78;
      const outerR = Math.max(60, Math.min(cx - 80, baseY - 28));
      const innerR = outerR * 0.55;
      const total = rows.reduce((s, r) => s + Math.max(0, sanitizeNumericValue(r?.[primary])), 0) || 1;
      let ang = -90;
      rows.forEach((r, ri) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const sweep = (val / total) * 180;
        const mid = ang + sweep / 2;
        const pt = polarToCartesian(cx, baseY, (outerR + innerR) / 2, mid);
        const lblPt = polarToCartesian(cx, baseY, outerR + 18, mid);
        const color = palette[ri % palette.length];
        shapes.push({
          id: `spie-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: resolveFill(ri, color),
          anchorX: pt.x,
          anchorY: pt.y,
          kind: 'path',
          d: describeArcSlice(cx, baseY, outerR, innerR, ang, ang + sweep * progressFn(ri)),
          stroke: bgColor,
          strokeWidth: 2,
          label:
            val / total >= 0.04
              ? {
                  text: `${truncateSvgLabel(String(r?.category ?? ''), 70, 10.5)} (${((val / total) * 100).toFixed(0)}%)`,
                  x: lblPt.x,
                  y: lblPt.y,
                  anchor: mid >= 0 ? 'start' : 'end',
                  fill: textColor,
                  fontSize: 10.5,
                  fontWeight: '600',
                }
              : undefined,
        });
        ang += sweep;
      });
      return { shapes, decorations };
    }

    if (t === 'variable-radius-pie') {
      const maxR = Math.max(55, Math.min(cx - 90, cy - 26));
      const minR = maxR * 0.42;
      const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
      const maxV = Math.max(1, ...vals);
      const tot = vals.reduce((a, b) => a + b, 0) || 1;
      let ang = 0;
      rows.forEach((r, ri) => {
        const val = vals[ri];
        const sweep = (val / tot) * 360;
        const sliceR = (minR + (val / maxV) * (maxR - minR)) * progressFn(ri);
        const mid = ang + sweep / 2;
        const pt = polarToCartesian(cx, cy, sliceR * 0.65, mid);
        const color = palette[ri % palette.length];
        shapes.push({
          id: `vrp-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: resolveFill(ri, color),
          anchorX: pt.x,
          anchorY: pt.y,
          kind: 'path',
          d: describeArcSlice(cx, cy, sliceR, maxR * 0.2, ang, ang + sweep),
          stroke: bgColor,
          strokeWidth: 2,
        });
        ang += sweep;
      });
      return { shapes, decorations };
    }

    if (t === 'pyramid') {
      const n = Math.max(1, rows.length);
      const maxW = Math.min(500, svgW * 0.72);
      const topY = 20;
      const totH = svgH - 40;
      const stageH = totH / n - 5;
      rows.forEach((r, ri) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const wTop = ((ri / n) * maxW + 36) * progressFn(ri);
        const wBot = (((ri + 1) / n) * maxW + 36) * progressFn(ri);
        const y1 = topY + ri * (stageH + 5);
        const y2 = y1 + stageH;
        const color = palette[ri % palette.length];
        shapes.push({
          id: `pyr-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: resolveFill(ri, color),
          anchorX: cx,
          anchorY: (y1 + y2) / 2,
          kind: 'polygon',
          points: `${cx - wTop / 2},${y1} ${cx + wTop / 2},${y1} ${cx + wBot / 2},${y2} ${cx - wBot / 2},${y2}`,
          label: {
            text: `${r?.category ?? ''}: ${fmtPoint(val, r, primary)}`,
            x: cx,
            y: (y1 + y2) / 2 + 4,
            anchor: 'middle',
            fill: '#ffffff',
            fontSize: 11.5,
            fontWeight: '600',
          },
        });
      });
      return { shapes, decorations };
    }

    if (t === 'horizontal-funnel') {
      const n = Math.max(1, rows.length);
      const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
      const maxV = Math.max(1, ...vals);
      const maxH = svgH - 56;
      const stageW = (svgW - 64) / n - 6;
      rows.forEach((r, ri) => {
        const val = vals[ri];
        const nextVal = ri + 1 < n ? vals[ri + 1] : val * 0.72;
        const h1 = Math.max(40, (val / maxV) * maxH) * progressFn(ri);
        const h2 = Math.max(32, (nextVal / maxV) * maxH) * progressFn(ri);
        const x1 = 32 + ri * (stageW + 6);
        const x2 = x1 + stageW;
        const color = palette[ri % palette.length];
        shapes.push({
          id: `hf-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: resolveFill(ri, color),
          anchorX: (x1 + x2) / 2,
          anchorY: cy,
          kind: 'polygon',
          points: `${x1},${cy - h1 / 2} ${x2},${cy - h2 / 2} ${x2},${cy + h2 / 2} ${x1},${cy + h1 / 2}`,
          label: {
            text: `${truncateSvgLabel(String(r?.category ?? ''), stageW - 6, 10.5)}`,
            x: (x1 + x2) / 2,
            y: cy - 2,
            anchor: 'middle',
            fill: '#ffffff',
            fontSize: 10.5,
            fontWeight: '700',
          },
        });
        decorations.push({
          kind: 'text',
          x: (x1 + x2) / 2,
          y: cy + 14,
          text: fmtPoint(val, r, primary),
          anchor: 'middle',
          fill: '#ffffff',
          fontSize: 10.5,
          fontWeight: '600',
        });
      });
      return { shapes, decorations };
    }

    // Pictorial Stacked ('pictorial-stacked') & 10x10 Waffle Grid ('waffle')
    const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
    const tot = vals.reduce((a, b) => a + b, 0) || 1;
    const gridCols = t === 'pictorial-stacked' ? 20 : 10;
    const gridRows = t === 'pictorial-stacked' ? 5 : 10;
    const totalCells = gridCols * gridRows;
    const cellSize = Math.min((svgW - 140) / gridCols, (svgH - 40) / gridRows) - 4;
    const gridW = gridCols * (cellSize + 4);
    const gridH = gridRows * (cellSize + 4);
    const startX = cx - gridW / 2;
    const startY = cy - gridH / 2;

    // Assign each of the 100 cells to a rowIndex proportionally
    const cellOwners: number[] = [];
    rows.forEach((_, ri) => {
      const count = Math.round((vals[ri] / tot) * totalCells);
      for (let k = 0; k < count && cellOwners.length < totalCells; k++) cellOwners.push(ri);
    });
    while (cellOwners.length < totalCells) cellOwners.push(Math.max(0, rows.length - 1));

    cellOwners.forEach((ownerRi, cellIdx) => {
      const gr = Math.floor(cellIdx / gridCols);
      const gc = cellIdx % gridCols;
      const xCell = startX + gc * (cellSize + 4);
      const yCell = startY + gr * (cellSize + 4);
      const row = rows[ownerRi];
      const val = vals[ownerRi] ?? 0;
      const color = palette[ownerRi % palette.length];
      if (t === 'pictorial-stacked') {
        shapes.push({
          id: `pic-${cellIdx}`,
          rowIndex: ownerRi,
          series: String(row?.category ?? primary),
          val,
          formatted: fmtPoint(val, row, primary),
          color,
          fill: color,
          anchorX: xCell + cellSize / 2,
          anchorY: yCell + cellSize / 2,
          kind: 'circle',
          cx: xCell + cellSize / 2,
          cy: yCell + cellSize / 2,
          r: (cellSize / 2) * progressFn(ownerRi),
        });
      } else {
        shapes.push({
          id: `waf-${cellIdx}`,
          rowIndex: ownerRi,
          series: String(row?.category ?? primary),
          val,
          formatted: fmtPoint(val, row, primary),
          color,
          fill: resolveFill(ownerRi, color),
          anchorX: xCell + cellSize / 2,
          anchorY: yCell + cellSize / 2,
          kind: 'rect',
          x: xCell,
          y: yCell,
          w: cellSize,
          h: cellSize * progressFn(ownerRi),
          rx: 3,
        });
      }
    });
    return { shapes, decorations };
  }

  // 12. GAUGES, RADAR AREA & POLAR MODES
  if (
    t === 'solid-gauge' ||
    t === 'clock-gauge' ||
    t === 'compass-gauge' ||
    t === 'polar-area' ||
    t === 'radial-bar' ||
    t === 'radar-area'
  ) {
    const maxR = Math.max(55, Math.min(cx - 56, cy - 24));

    if (t === 'solid-gauge' || t === 'radial-bar') {
      const maxV = Math.max(100, ...rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary]))));
      const n = Math.max(1, Math.min(6, rows.length));
      const ringW = Math.max(8, (maxR * 0.76) / n - 5);
      const maxSweep = t === 'solid-gauge' ? 270 : 300;
      const startAng = t === 'solid-gauge' ? -135 : 0;

      rows.slice(0, n).forEach((r, ri) => {
        const rOut = maxR - ri * (ringW + 5);
        const rIn = rOut - ringW;
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const sweep = Math.min(1, val / maxV) * maxSweep * progressFn(ri);
        const color = palette[ri % palette.length];
        decorations.push({
          kind: 'path',
          d: describeArcSlice(cx, cy, rOut, rIn, startAng, startAng + maxSweep),
          fill: gridColor,
          opacity: 0.45,
        });
        const pt = polarToCartesian(cx, cy, (rOut + rIn) / 2, startAng + sweep / 2);
        shapes.push({
          id: `sg-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          anchorX: pt.x,
          anchorY: pt.y,
          kind: 'path',
          d: describeArcSlice(cx, cy, rOut, rIn, startAng, startAng + Math.max(2, sweep)),
        });
      });
      return { shapes, decorations };
    }

    if (t === 'clock-gauge' || t === 'compass-gauge') {
      decorations.push({ kind: 'circle', cx, cy, r: maxR, stroke: gridColor, strokeWidth: 3, fill: 'none' });
      const labels =
        t === 'compass-gauge'
          ? [
              { a: 0, txt: 'N' },
              { a: 90, txt: 'E' },
              { a: 180, txt: 'S' },
              { a: 270, txt: 'W' },
            ]
          : [
              { a: 0, txt: '12' },
              { a: 90, txt: '3' },
              { a: 180, txt: '6' },
              { a: 270, txt: '9' },
            ];
      labels.forEach((lb) => {
        const p = polarToCartesian(cx, cy, maxR - 16, lb.a);
        decorations.push({
          kind: 'text',
          x: p.x,
          y: p.y + 4,
          text: lb.txt,
          anchor: 'middle',
          fill: textColor,
          fontSize: 12,
          fontWeight: '700',
        });
      });
      const r0 = rows[0] ?? ({ category: 'Bearing' } as TRow);
      const val = sanitizeNumericValue(r0?.[primary]);
      const angle = ((val % 360) + 360) % 360 * progressFn(0);
      const tip = polarToCartesian(cx, cy, maxR - 28, angle);
      const leftBase = polarToCartesian(cx, cy, 8, angle - 90);
      const rightBase = polarToCartesian(cx, cy, 8, angle + 90);
      shapes.push({
        id: `dial-0`,
        rowIndex: 0,
        series: primary,
        val,
        formatted: t === 'compass-gauge' ? `${val}°` : fmtPoint(val, r0, primary),
        color: palette[0],
        fill: palette[0],
        anchorX: tip.x,
        anchorY: tip.y,
        kind: 'polygon',
        points: `${tip.x},${tip.y} ${leftBase.x},${leftBase.y} ${rightBase.x},${rightBase.y}`,
      });
      decorations.push({ kind: 'circle', cx, cy, r: 7, fill: textColor });
      return { shapes, decorations };
    }

    if (t === 'polar-area') {
      const n = Math.max(1, rows.length);
      const sweep = 360 / n;
      const maxV = Math.max(1, ...rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary]))));
      [0.33, 0.66, 1].forEach((lvl) => {
        decorations.push({
          kind: 'circle',
          cx,
          cy,
          r: maxR * lvl,
          stroke: gridColor,
          strokeWidth: 1,
          dash: '3 3',
          fill: 'none',
        });
      });
      rows.forEach((r, ri) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[primary]));
        const rad = Math.max(12, (val / maxV) * maxR) * progressFn(ri);
        const start = ri * sweep;
        const mid = start + sweep / 2;
        const pt = polarToCartesian(cx, cy, rad * 0.65, mid);
        const lbl = polarToCartesian(cx, cy, maxR + 16, mid);
        const color = palette[ri % palette.length];
        shapes.push({
          id: `pa-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          fillOpacity: 0.78,
          stroke: bgColor,
          strokeWidth: 1.5,
          anchorX: pt.x,
          anchorY: pt.y,
          kind: 'path',
          d: describeArcSlice(cx, cy, rad, 8, start, start + sweep),
        });
        decorations.push({
          kind: 'text',
          x: lbl.x,
          y: lbl.y + 4,
          text: truncateSvgLabel(String(r?.category ?? ''), 68, 10.5),
          anchor: 'middle',
          fill: subtextColor,
          fontSize: 10.5,
          fontWeight: '600',
        });
      });
      return { shapes, decorations };
    }

    // Stacked Radar Area ('radar-area')
    const n = Math.max(3, rows.length);
    const sList = visibleSeries.length > 0 ? visibleSeries : [primary];
    const maxSum = Math.max(
      1,
      ...rows.map((r) => sList.reduce((acc, s) => acc + Math.max(0, sanitizeNumericValue(r?.[s])), 0))
    );
    [0.25, 0.5, 0.75, 1].forEach((lvl) => {
      decorations.push({
        kind: 'circle',
        cx,
        cy,
        r: maxR * lvl,
        stroke: gridColor,
        strokeWidth: 1,
        dash: '3 3',
        fill: 'none',
      });
    });
    const runningSums = rows.map(() => 0);
    sList.forEach((sKey, si) => {
      const color = palette[Math.max(0, allSeries.indexOf(sKey)) % palette.length];
      const pts: string[] = [];
      rows.forEach((r, ri) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
        runningSums[ri] += val;
        const rad = (runningSums[ri] / maxSum) * maxR * progressFn(si);
        const p = polarToCartesian(cx, cy, rad, (ri * 360) / n);
        pts.push(`${p.x},${p.y}`);
        shapes.push({
          id: `ra-dot-${ri}-${sKey}`,
          rowIndex: ri,
          series: sKey,
          val,
          formatted: fmtPoint(val, r, sKey),
          color,
          fill: color,
          anchorX: p.x,
          anchorY: p.y,
          kind: 'circle',
          cx: p.x,
          cy: p.y,
          r: 4.5,
        });
      });
      decorations.push({
        kind: 'path',
        d: `M ${pts.join(' L ')} Z`,
        fill: color,
        opacity: 0.24,
        stroke: color,
        strokeWidth: 2,
      });
    });
    return { shapes, decorations };
  }


  // 13. ADVANCED HORIZONTAL BARS ('clustered-bar', 'stacked-bar', 'percent-stacked-bar', 'population-pyramid', 'bullet', 'dumbbell')
  if (
    t === 'clustered-bar' ||
    t === 'stacked-bar' ||
    t === 'percent-stacked-bar' ||
    t === 'population-pyramid' ||
    t === 'bullet' ||
    t === 'dumbbell'
  ) {
    const sList = visibleSeries.length > 0 ? visibleSeries : [primary];
    const nRows = Math.max(1, rows.length);
    const rowSlotH = plotH / nRows;

    rows.forEach((r, ri) => {
      decorations.push({
        kind: 'text',
        x: plotLeft - 10,
        y: plotTop + ri * rowSlotH + rowSlotH / 2 + 4,
        text: truncateSvgLabel(String(r?.category ?? ''), pad.left - 16, 11.5),
        anchor: 'end',
        fill: subtextColor,
        fontSize: 11.5,
      });
    });

    if (t === 'population-pyramid') {
      const sLeft = sList[0];
      const sRight = sList[1] ?? sList[0];
      const maxHalf = Math.max(
        1,
        ...rows.map((r) =>
          Math.max(
            Math.abs(sanitizeNumericValue(r?.[sLeft])),
            Math.abs(sanitizeNumericValue(r?.[sRight]))
          )
        )
      );
      const midX = plotLeft + plotW / 2;
      const halfW = plotW / 2 - 6;
      decorations.push({
        kind: 'line',
        x1: midX,
        y1: plotTop,
        x2: midX,
        y2: plotTop + plotH,
        stroke: gridColor,
        strokeWidth: 1.5,
      });
      rows.forEach((r, ri) => {
        const barH = Math.min(24, rowSlotH * 0.65);
        const by = plotTop + ri * rowSlotH + (rowSlotH - barH) / 2;
        const vL = Math.abs(sanitizeNumericValue(r?.[sLeft]));
        const vR = Math.abs(sanitizeNumericValue(r?.[sRight]));
        const wL = Math.max(2, (vL / maxHalf) * halfW) * progressFn(ri);
        const wR = Math.max(2, (vR / maxHalf) * halfW) * progressFn(ri);

        shapes.push({
          id: `pp-l-${ri}`,
          rowIndex: ri,
          series: sLeft,
          val: vL,
          formatted: fmtPoint(vL, r, sLeft),
          color: palette[0],
          fill: palette[0],
          anchorX: midX - wL / 2,
          anchorY: by + barH / 2,
          kind: 'rect',
          x: midX - wL,
          y: by,
          w: wL,
          h: barH,
          rx: 3,
        });
        shapes.push({
          id: `pp-r-${ri}`,
          rowIndex: ri,
          series: sRight,
          val: vR,
          formatted: fmtPoint(vR, r, sRight),
          color: palette[1 % palette.length],
          fill: palette[1 % palette.length],
          anchorX: midX + wR / 2,
          anchorY: by + barH / 2,
          kind: 'rect',
          x: midX,
          y: by,
          w: wR,
          h: barH,
          rx: 3,
        });
      });
      return { shapes, decorations };
    }

    if (t === 'dumbbell') {
      const sA = sList[0];
      const sB = sList[1] ?? sList[0];
      const maxV = Math.max(
        1,
        ...rows.map((r) =>
          Math.max(sanitizeNumericValue(r?.[sA]), sanitizeNumericValue(r?.[sB]))
        )
      );
      rows.forEach((r, ri) => {
        const cyRow = plotTop + ri * rowSlotH + rowSlotH / 2;
        const vA = Math.max(0, sanitizeNumericValue(r?.[sA]));
        const vB = Math.max(0, sanitizeNumericValue(r?.[sB]));
        const xA = plotLeft + (vA / maxV) * plotW * progressFn(ri);
        const xB = plotLeft + (vB / maxV) * plotW * progressFn(ri);
        decorations.push({
          kind: 'line',
          x1: xA,
          y1: cyRow,
          x2: xB,
          y2: cyRow,
          stroke: gridColor,
          strokeWidth: 4,
        });
        shapes.push({
          id: `db-a-${ri}`,
          rowIndex: ri,
          series: sA,
          val: vA,
          formatted: fmtPoint(vA, r, sA),
          color: palette[0],
          fill: palette[0],
          anchorX: xA,
          anchorY: cyRow,
          kind: 'circle',
          cx: xA,
          cy: cyRow,
          r: 7,
        });
        shapes.push({
          id: `db-b-${ri}`,
          rowIndex: ri,
          series: sB,
          val: vB,
          formatted: fmtPoint(vB, r, sB),
          color: palette[1 % palette.length],
          fill: palette[1 % palette.length],
          anchorX: xB,
          anchorY: cyRow,
          kind: 'circle',
          cx: xB,
          cy: cyRow,
          r: 7,
        });
      });
      return { shapes, decorations };
    }

    if (t === 'bullet') {
      const sActual = sList[0];
      const sTarget = sList[1];
      const maxV = Math.max(
        1,
        ...rows.map((r) =>
          Math.max(
            sanitizeNumericValue(r?.[sActual]),
            sTarget ? sanitizeNumericValue(r?.[sTarget]) : 0
          )
        )
      ) * 1.15;
      rows.forEach((r, ri) => {
        const trackH = Math.min(28, rowSlotH * 0.68);
        const ty = plotTop + ri * rowSlotH + (rowSlotH - trackH) / 2;
        decorations.push({
          kind: 'rect',
          x: plotLeft,
          y: ty,
          w: plotW,
          h: trackH,
          rx: 4,
          fill: gridColor,
          opacity: 0.45,
        });
        const actual = Math.max(0, sanitizeNumericValue(r?.[sActual]));
        const barH = trackH * 0.5;
        const wAct = Math.max(2, (actual / maxV) * plotW) * progressFn(ri);
        shapes.push({
          id: `bul-${ri}`,
          rowIndex: ri,
          series: sActual,
          val: actual,
          formatted: fmtPoint(actual, r, sActual),
          color: palette[0],
          fill: palette[0],
          anchorX: plotLeft + wAct,
          anchorY: ty + trackH / 2,
          kind: 'rect',
          x: plotLeft,
          y: ty + (trackH - barH) / 2,
          w: wAct,
          h: barH,
          rx: 3,
        });
        if (sTarget) {
          const targ = Math.max(0, sanitizeNumericValue(r?.[sTarget]));
          const tx = plotLeft + (targ / maxV) * plotW;
          decorations.push({
            kind: 'line',
            x1: tx,
            y1: ty - 2,
            x2: tx,
            y2: ty + trackH + 2,
            stroke: palette[1 % palette.length],
            strokeWidth: 3,
          });
        }
      });
      return { shapes, decorations };
    }

    if (t === 'clustered-bar') {
      let maxV = 1;
      rows.forEach((r) => {
        sList.forEach((s) => {
          const v = Math.max(0, sanitizeNumericValue(r?.[s]));
          if (v > maxV) maxV = v;
        });
      });
      const groupH = rowSlotH * 0.72;
      const barH = Math.max(4, groupH / sList.length - 3);
      rows.forEach((r, ri) => {
        const startY = plotTop + ri * rowSlotH + (rowSlotH - groupH) / 2;
        sList.forEach((sKey, si) => {
          const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
          const w = Math.max(2, (val / maxV) * plotW) * progressFn(ri);
          const colorIdx = Math.max(0, allSeries.indexOf(sKey));
          const color = palette[colorIdx % palette.length];
          const y = startY + si * (barH + 3);
          shapes.push({
            id: `cbar-${ri}-${sKey}`,
            rowIndex: ri,
            series: sKey,
            val,
            formatted: fmtPoint(val, r, sKey),
            color,
            fill: resolveFill(colorIdx, color),
            anchorX: plotLeft + w,
            anchorY: y + barH / 2,
            kind: 'rect',
            x: plotLeft,
            y,
            w,
            h: barH,
            rx: 3,
          });
        });
      });
      return { shapes, decorations };
    }

    // 'stacked-bar' & 'percent-stacked-bar'
    const rowSums = rows.map((r) =>
      sList.reduce((acc, s) => acc + Math.max(0, sanitizeNumericValue(r?.[s])), 0)
    );
    const maxSum = Math.max(1, ...rowSums);
    const barH = Math.min(28, rowSlotH * 0.62);

    rows.forEach((r, ri) => {
      const y = plotTop + ri * rowSlotH + (rowSlotH - barH) / 2;
      let curX = plotLeft;
      const denom = t === 'percent-stacked-bar' ? rowSums[ri] || 1 : maxSum;
      sList.forEach((sKey) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
        const w = ((val / denom) * plotW) * progressFn(ri);
        const colorIdx = Math.max(0, allSeries.indexOf(sKey));
        const color = palette[colorIdx % palette.length];
        const pctDisp = t === 'percent-stacked-bar' ? `${((val / (rowSums[ri] || 1)) * 100).toFixed(1)}%` : fmtPoint(val, r, sKey);
        shapes.push({
          id: `sbar-${ri}-${sKey}`,
          rowIndex: ri,
          series: sKey,
          val,
          formatted: pctDisp,
          color,
          fill: resolveFill(colorIdx, color),
          anchorX: curX + w / 2,
          anchorY: y + barH / 2,
          kind: 'rect',
          x: curX,
          y,
          w: Math.max(0, w),
          h: barH,
          rx: 2,
        });
        curX += w;
      });
    });
    return { shapes, decorations };
  }

  // 14. ADVANCED VERTICAL CARTESIAN ('percent-stacked-column', 'waterfall', 'pareto', 'lollipop', 'histogram',
  // 'stacked-area', 'percent-stacked-area', 'range-area', 'range-column', 'dual-axis-combo', 'bubble',
  // 'error-bar', 'candlestick', 'ohlc', 'box-plot', 'violin', 'strip-plot')
  const sList = visibleSeries.length > 0 ? visibleSeries : [primary];
  const nCats = Math.max(1, rows.length);
  const stepX = plotW / nCats;
  const baseY = plotTop + plotH;

  if (t === 'percent-stacked-column') {
    const barW = Math.min(48, stepX * 0.56);
    rows.forEach((r, ri) => {
      const sum = sList.reduce((a, s) => a + Math.max(0, sanitizeNumericValue(r?.[s])), 0) || 1;
      let curBottom = baseY;
      const bx = plotLeft + ri * stepX + (stepX - barW) / 2;
      sList.forEach((sKey) => {
        const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
        const h = (val / sum) * plotH * progressFn(ri);
        curBottom -= h;
        const cIdx = Math.max(0, allSeries.indexOf(sKey));
        const color = palette[cIdx % palette.length];
        shapes.push({
          id: `psc-${ri}-${sKey}`,
          rowIndex: ri,
          series: sKey,
          val,
          formatted: `${((val / sum) * 100).toFixed(1)}% (${fmtPoint(val, r, sKey)})`,
          color,
          fill: resolveFill(cIdx, color),
          anchorX: bx + barW / 2,
          anchorY: curBottom,
          kind: 'rect',
          x: bx,
          y: curBottom,
          w: barW,
          h: Math.max(0, h),
          rx: 2,
        });
      });
    });
    return { shapes, decorations };
  }

  if (t === 'waterfall') {
    let running = 0;
    const intervals = rows.map((r) => {
      const delta = sanitizeNumericValue(r?.[primary]);
      const start = running;
      running += delta;
      return { start, end: running, delta };
    });
    const allBounds: number[] = [0];
    intervals.forEach((iv) => {
      allBounds.push(iv.start, iv.end);
    });
    const minB = Math.min(...allBounds);
    const maxB = Math.max(1, ...allBounds);
    const span = Math.max(1, maxB - minB);
    const yAt = (v: number) => baseY - ((v - minB) / span) * plotH;
    const barW = Math.min(44, stepX * 0.58);

    intervals.forEach((iv, ri) => {
      const bx = plotLeft + ri * stepX + (stepX - barW) / 2;
      const yTop = Math.min(yAt(iv.start), yAt(iv.end));
      const h = Math.max(3, Math.abs(yAt(iv.end) - yAt(iv.start))) * progressFn(ri);
      const isPos = iv.delta >= 0;
      const color = isPos ? '#10b981' : '#ef4444';
      if (ri > 0) {
        const prevX = plotLeft + (ri - 1) * stepX + (stepX - barW) / 2 + barW;
        decorations.push({
          kind: 'line',
          x1: prevX,
          y1: yAt(iv.start),
          x2: bx,
          y2: yAt(iv.start),
          stroke: subtextColor,
          strokeWidth: 1,
          dash: '3 3',
        });
      }
      shapes.push({
        id: `wf-${ri}`,
        rowIndex: ri,
        series: primary,
        val: iv.delta,
        formatted: `${iv.delta >= 0 ? '+' : ''}${fmtPoint(iv.delta, rows[ri], primary)}`,
        color,
        fill: color,
        anchorX: bx + barW / 2,
        anchorY: yTop,
        kind: 'rect',
        x: bx,
        y: yTop,
        w: barW,
        h,
        rx: 4,
      });
    });
    return { shapes, decorations };
  }

  if (t === 'pareto') {
    const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
    const maxV = Math.max(1, ...vals);
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const barW = Math.min(44, stepX * 0.56);
    let cum = 0;
    const linePts: string[] = [];

    rows.forEach((r, ri) => {
      const val = vals[ri];
      cum += val;
      const cumPct = cum / total;
      const bh = (val / maxV) * plotH * progressFn(ri);
      const bx = plotLeft + ri * stepX + (stepX - barW) / 2;
      const cxSlot = plotLeft + ri * stepX + stepX / 2;
      const py = baseY - cumPct * plotH * progressFn(ri);
      linePts.push(`${ri === 0 ? 'M' : 'L'} ${cxSlot} ${py}`);

      shapes.push({
        id: `par-bar-${ri}`,
        rowIndex: ri,
        series: primary,
        val,
        formatted: fmtPoint(val, r, primary),
        color: palette[0],
        fill: palette[0],
        anchorX: cxSlot,
        anchorY: baseY - bh,
        kind: 'rect',
        x: bx,
        y: baseY - bh,
        w: barW,
        h: bh,
        rx: 4,
      });
      shapes.push({
        id: `par-pt-${ri}`,
        rowIndex: ri,
        series: 'Cumulative %',
        val: Number((cumPct * 100).toFixed(1)),
        formatted: `${(cumPct * 100).toFixed(1)}%`,
        color: '#ea580c',
        fill: '#ea580c',
        anchorX: cxSlot,
        anchorY: py,
        kind: 'circle',
        cx: cxSlot,
        cy: py,
        r: 5,
      });
    });
    decorations.push({
      kind: 'path',
      d: linePts.join(' '),
      stroke: '#ea580c',
      strokeWidth: 2.5,
      fill: 'none',
    });
    return { shapes, decorations };
  }

  if (t === 'lollipop' || t === 'histogram') {
    const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
    const maxV = Math.max(1, ...vals);
    rows.forEach((r, ri) => {
      const val = vals[ri];
      const h = (val / maxV) * plotH * progressFn(ri);
      const cxSlot = plotLeft + ri * stepX + stepX / 2;
      const color = palette[ri % palette.length];
      if (t === 'lollipop') {
        decorations.push({
          kind: 'line',
          x1: cxSlot,
          y1: baseY,
          x2: cxSlot,
          y2: baseY - h,
          stroke: color,
          strokeWidth: 3,
        });
        shapes.push({
          id: `lol-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          anchorX: cxSlot,
          anchorY: baseY - h,
          kind: 'circle',
          cx: cxSlot,
          cy: baseY - h,
          r: 8,
        });
      } else {
        const bw = Math.max(4, stepX - 2);
        shapes.push({
          id: `hist-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color: palette[0],
          fill: palette[0],
          fillOpacity: 0.85,
          stroke: bgColor,
          strokeWidth: 1,
          anchorX: cxSlot,
          anchorY: baseY - h,
          kind: 'rect',
          x: plotLeft + ri * stepX + 1,
          y: baseY - h,
          w: bw,
          h,
          rx: 2,
        });
      }
    });
    return { shapes, decorations };
  }

  if (t === 'stacked-area' || t === 'percent-stacked-area') {
    const rowSums = rows.map((r) =>
      sList.reduce((a, s) => a + Math.max(0, sanitizeNumericValue(r?.[s])), 0)
    );
    const maxSum = Math.max(1, ...rowSums);
    const prevTopY = rows.map(() => baseY);

    sList.forEach((sKey) => {
      const cIdx = Math.max(0, allSeries.indexOf(sKey));
      const color = palette[cIdx % palette.length];
      const topPts: Array<{ x: number; y: number }> = [];
      const botPts: Array<{ x: number; y: number }> = [];

      rows.forEach((r, ri) => {
        const x = plotLeft + ri * stepX + stepX / 2;
        const val = Math.max(0, sanitizeNumericValue(r?.[sKey]));
        const denom = t === 'percent-stacked-area' ? rowSums[ri] || 1 : maxSum;
        const h = (val / denom) * plotH * progressFn(ri);
        const yBot = prevTopY[ri];
        const yTop = yBot - h;
        prevTopY[ri] = yTop;
        topPts.push({ x, y: yTop });
        botPts.unshift({ x, y: yBot });

        shapes.push({
          id: `sa-pt-${ri}-${sKey}`,
          rowIndex: ri,
          series: sKey,
          val,
          formatted:
            t === 'percent-stacked-area'
              ? `${((val / denom) * 100).toFixed(1)}%`
              : fmtPoint(val, r, sKey),
          color,
          fill: color,
          anchorX: x,
          anchorY: yTop,
          kind: 'circle',
          cx: x,
          cy: yTop,
          r: 4.5,
        });
      });

      if (topPts.length > 0) {
        const polyD = [
          ...topPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`),
          ...botPts.map((p) => `L ${p.x} ${p.y}`),
          'Z',
        ].join(' ');
        decorations.push({
          kind: 'path',
          d: polyD,
          fill: color,
          opacity: 0.35,
          stroke: color,
          strokeWidth: 2,
        });
      }
    });
    return { shapes, decorations };
  }

  if (t === 'range-area' || t === 'range-column') {
    const lowKey = secondary ? primary : 'low';
    const highKey = secondary ?? 'high';
    const bounds = rows.map((r) => {
      const a = sanitizeNumericValue(r?.[lowKey] ?? r?.low ?? 0);
      const b = sanitizeNumericValue(r?.[highKey] ?? r?.high ?? sanitizeNumericValue(r?.[primary]) * 1.35);
      return { lo: Math.min(a, b), hi: Math.max(a, b) };
    });
    const maxV = Math.max(1, ...bounds.map((b) => b.hi));
    const minV = Math.min(0, ...bounds.map((b) => b.lo));
    const span = Math.max(1, maxV - minV);
    const yAt = (v: number) => baseY - ((v - minV) / span) * plotH;

    if (t === 'range-column') {
      const bw = Math.min(34, stepX * 0.5);
      bounds.forEach((b, ri) => {
        const x = plotLeft + ri * stepX + (stepX - bw) / 2;
        const yTop = yAt(b.hi);
        const yBot = yAt(b.lo);
        shapes.push({
          id: `rc-${ri}`,
          rowIndex: ri,
          series: `${fmtAxis(b.lo)} – ${fmtAxis(b.hi)}`,
          val: b.hi - b.lo,
          formatted: `${fmtAxis(b.lo)} – ${fmtAxis(b.hi)}`,
          color: palette[0],
          fill: palette[0],
          anchorX: x + bw / 2,
          anchorY: yTop,
          kind: 'rect',
          x,
          y: yTop,
          w: bw,
          h: Math.max(4, (yBot - yTop) * progressFn(ri)),
          rx: 5,
        });
      });
      return { shapes, decorations };
    }

    const topPts = bounds.map((b, ri) => ({ x: plotLeft + ri * stepX + stepX / 2, y: yAt(b.hi) }));
    const botPts = [...bounds]
      .map((b, ri) => ({ x: plotLeft + ri * stepX + stepX / 2, y: yAt(b.lo) }))
      .reverse();
    if (topPts.length > 0) {
      const d = [
        ...topPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`),
        ...botPts.map((p) => `L ${p.x} ${p.y}`),
        'Z',
      ].join(' ');
      decorations.push({ kind: 'path', d, fill: palette[0], opacity: 0.28, stroke: palette[0], strokeWidth: 2 });
    }
    bounds.forEach((b, ri) => {
      const x = plotLeft + ri * stepX + stepX / 2;
      shapes.push({
        id: `ra-hi-${ri}`,
        rowIndex: ri,
        series: 'Range',
        val: b.hi,
        formatted: `${fmtAxis(b.lo)} – ${fmtAxis(b.hi)}`,
        color: palette[0],
        fill: palette[0],
        anchorX: x,
        anchorY: yAt(b.hi),
        kind: 'circle',
        cx: x,
        cy: yAt(b.hi),
        r: 4.5,
      });
    });
    return { shapes, decorations };
  }

  if (t === 'dual-axis-combo') {
    const sBar = sList[0];
    const sLine = sList[1] ?? sList[0];
    const maxBar = Math.max(1, ...rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[sBar]))));
    const maxLine = Math.max(1, ...rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[sLine]))));
    const bw = Math.min(40, stepX * 0.48);
    const lnPts: string[] = [];

    rows.forEach((r, ri) => {
      const cxSlot = plotLeft + ri * stepX + stepX / 2;
      const vBar = Math.max(0, sanitizeNumericValue(r?.[sBar]));
      const vLine = Math.max(0, sanitizeNumericValue(r?.[sLine]));
      const bh = (vBar / maxBar) * plotH * progressFn(ri);
      const ly = baseY - (vLine / maxLine) * plotH * progressFn(ri);
      lnPts.push(`${ri === 0 ? 'M' : 'L'} ${cxSlot} ${ly}`);

      shapes.push({
        id: `dac-b-${ri}`,
        rowIndex: ri,
        series: sBar,
        val: vBar,
        formatted: fmtPoint(vBar, r, sBar),
        color: palette[0],
        fill: palette[0],
        fillOpacity: 0.85,
        anchorX: cxSlot,
        anchorY: baseY - bh,
        kind: 'rect',
        x: cxSlot - bw / 2,
        y: baseY - bh,
        w: bw,
        h: bh,
        rx: 4,
      });
      shapes.push({
        id: `dac-l-${ri}`,
        rowIndex: ri,
        series: sLine,
        val: vLine,
        formatted: `${vLine}`,
        color: palette[1 % palette.length],
        fill: palette[1 % palette.length],
        anchorX: cxSlot,
        anchorY: ly,
        kind: 'circle',
        cx: cxSlot,
        cy: ly,
        r: 5,
      });
    });
    decorations.push({
      kind: 'path',
      d: lnPts.join(' '),
      stroke: palette[1 % palette.length],
      strokeWidth: 3,
      fill: 'none',
    });
    return { shapes, decorations };
  }

  if (t === 'bubble' || t === 'error-bar' || t === 'strip-plot' || t === 'violin') {
    const vals = rows.map((r) => Math.max(0, sanitizeNumericValue(r?.[primary])));
    const maxV = Math.max(1, ...vals) * 1.18;
    const sizeKey = visibleSeries[1] ?? 'size';
    const maxSize = Math.max(
      1,
      ...rows.map((r) => Math.max(1, sanitizeNumericValue(r?.[sizeKey] ?? r?.size ?? r?.[primary])))
    );

    rows.forEach((r, ri) => {
      const cxSlot = plotLeft + ri * stepX + stepX / 2;
      const val = vals[ri];
      const py = baseY - (val / maxV) * plotH * progressFn(ri);
      const color = palette[ri % palette.length];

      if (t === 'bubble') {
        const zVal = Math.max(1, sanitizeNumericValue(r?.[sizeKey] ?? r?.size ?? val));
        const rad = (8 + Math.sqrt(zVal / maxSize) * 22) * progressFn(ri);
        shapes.push({
          id: `bub-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: `${fmtPoint(val, r, primary)} (Size: ${fmtAxis(zVal)})`,
          color,
          fill: color,
          fillOpacity: 0.68,
          stroke: color,
          strokeWidth: 2,
          anchorX: cxSlot,
          anchorY: py,
          kind: 'circle',
          cx: cxSlot,
          cy: py,
          r: rad,
        });
      } else if (t === 'error-bar') {
        const err = Math.max(val * 0.12, sanitizeNumericValue(r?.error ?? (secondary ? r?.[secondary] : 0)));
        const yHi = baseY - (Math.min(maxV, val + err) / maxV) * plotH;
        const yLo = baseY - (Math.max(0, val - err) / maxV) * plotH;
        const bw = Math.min(32, stepX * 0.45);
        shapes.push({
          id: `eb-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: `${fmtPoint(val, r, primary)} (±${fmtAxis(err)})`,
          color: palette[0],
          fill: palette[0],
          fillOpacity: 0.72,
          anchorX: cxSlot,
          anchorY: py,
          kind: 'rect',
          x: cxSlot - bw / 2,
          y: py,
          w: bw,
          h: Math.max(2, baseY - py),
          rx: 4,
        });
        decorations.push(
          { kind: 'line', x1: cxSlot, y1: yHi, x2: cxSlot, y2: yLo, stroke: textColor, strokeWidth: 2 },
          { kind: 'line', x1: cxSlot - 6, y1: yHi, x2: cxSlot + 6, y2: yHi, stroke: textColor, strokeWidth: 2 },
          { kind: 'line', x1: cxSlot - 6, y1: yLo, x2: cxSlot + 6, y2: yLo, stroke: textColor, strokeWidth: 2 }
        );
      } else if (t === 'violin') {
        const spread = Math.max(val * 0.28, maxV * 0.08);
        const yHi = baseY - (Math.min(maxV, val + spread) / maxV) * plotH;
        const yLo = baseY - (Math.max(0, val - spread) / maxV) * plotH;
        const hw = Math.min(26, stepX * 0.38) * progressFn(ri);
        const d = `M ${cxSlot} ${yHi} C ${cxSlot + hw} ${py - 8}, ${cxSlot + hw} ${py + 8}, ${cxSlot} ${yLo} C ${cxSlot - hw} ${py + 8}, ${cxSlot - hw} ${py - 8}, ${cxSlot} ${yHi} Z`;
        shapes.push({
          id: `vio-${ri}`,
          rowIndex: ri,
          series: primary,
          val,
          formatted: fmtPoint(val, r, primary),
          color,
          fill: color,
          fillOpacity: 0.58,
          stroke: color,
          strokeWidth: 2,
          anchorX: cxSlot,
          anchorY: py,
          kind: 'path',
          d,
        });
      } else {
        // 'strip-plot'
        sList.forEach((sKey, si) => {
          const sv = Math.max(0, sanitizeNumericValue(r?.[sKey]));
          const spy = baseY - (sv / maxV) * plotH;
          const jitter = ((si - (sList.length - 1) / 2) * 10);
          const sc = palette[si % palette.length];
          shapes.push({
            id: `stp-${ri}-${sKey}`,
            rowIndex: ri,
            series: sKey,
            val: sv,
            formatted: fmtPoint(sv, r, sKey),
            color: sc,
            fill: sc,
            fillOpacity: 0.78,
            anchorX: cxSlot + jitter,
            anchorY: spy,
            kind: 'circle',
            cx: cxSlot + jitter,
            cy: spy,
            r: 5.5,
          });
        });
      }
    });
    return { shapes, decorations };
  }

  // 15. CANDLESTICK ('candlestick'), OHLC ('ohlc'), & BOX-PLOT ('box-plot')
  if (t === 'candlestick' || t === 'ohlc' || t === 'box-plot') {
    const ohlcRows = rows.map((r, ri) => {
      const base = sanitizeNumericValue(r?.[primary] ?? r?.close ?? 100);
      const open = sanitizeNumericValue(r?.open ?? (sList[0] ? r?.[sList[0]] : base * 0.94));
      const close = sanitizeNumericValue(r?.close ?? (sList[1] ? r?.[sList[1]] : base * 1.04));
      const high = Math.max(
        open,
        close,
        sanitizeNumericValue(r?.high ?? (sList[2] ? r?.[sList[2]] : Math.max(open, close) * 1.08))
      );
      const low = Math.min(
        open,
        close,
        sanitizeNumericValue(
          r?.low ?? (sList[3] ? r?.[sList[3]] : Math.min(open, close) * 0.92)
        )
      );
      const median = sanitizeNumericValue(r?.median ?? (open + close) / 2);
      return { ri, r, open, high, low, close, median };
    });

    const minP = Math.min(...ohlcRows.map((o) => o.low)) * 0.96;
    const maxP = Math.max(1, ...ohlcRows.map((o) => o.high)) * 1.04;
    const span = Math.max(1, maxP - minP);
    const yAt = (v: number) => baseY - ((v - minP) / span) * plotH;
    const bodyW = Math.min(28, stepX * 0.52);

    ohlcRows.forEach((o) => {
      const cxSlot = plotLeft + o.ri * stepX + stepX / 2;
      const yOpen = yAt(o.open);
      const yClose = yAt(o.close);
      const yHigh = yAt(o.high);
      const yLow = yAt(o.low);
      const bullish = o.close >= o.open;
      const color = t === 'box-plot' ? palette[o.ri % palette.length] : bullish ? '#10b981' : '#ef4444';

      // High-low wick
      decorations.push({
        kind: 'line',
        x1: cxSlot,
        y1: yHigh,
        x2: cxSlot,
        y2: yLow,
        stroke: color,
        strokeWidth: 2,
      });

      if (t === 'ohlc') {
        const tickW = bodyW / 2;
        const d = `M ${cxSlot - tickW} ${yOpen} H ${cxSlot} M ${cxSlot} ${yHigh} V ${yLow} M ${cxSlot} ${yClose} H ${cxSlot + tickW}`;
        shapes.push({
          id: `ohlc-${o.ri}`,
          rowIndex: o.ri,
          series: `O:${fmtAxis(o.open)} H:${fmtAxis(o.high)} L:${fmtAxis(o.low)} C:${fmtAxis(o.close)}`,
          val: o.close,
          formatted: fmtAxis(o.close),
          color,
          fill: 'none',
          stroke: color,
          strokeWidth: 2.5,
          anchorX: cxSlot,
          anchorY: Math.min(yOpen, yClose),
          kind: 'path',
          d,
        });
      } else {
        const top = Math.min(yOpen, yClose);
        const h = Math.max(3, Math.abs(yClose - yOpen)) * progressFn(o.ri);
        shapes.push({
          id: `cs-${o.ri}`,
          rowIndex: o.ri,
          series:
            t === 'box-plot'
              ? `Median: ${fmtAxis(o.median)}`
              : `O:${fmtAxis(o.open)} C:${fmtAxis(o.close)}`,
          val: o.close,
          formatted: fmtAxis(t === 'box-plot' ? o.median : o.close),
          color,
          fill: color,
          fillOpacity: t === 'box-plot' ? 0.55 : 0.92,
          stroke: color,
          strokeWidth: 1.5,
          anchorX: cxSlot,
          anchorY: top,
          kind: 'rect',
          x: cxSlot - bodyW / 2,
          y: top,
          w: bodyW,
          h,
          rx: 2,
        });
        if (t === 'box-plot') {
          const yMed = yAt(o.median);
          decorations.push(
            { kind: 'line', x1: cxSlot - bodyW / 2, y1: yMed, x2: cxSlot + bodyW / 2, y2: yMed, stroke: '#ffffff', strokeWidth: 2 },
            { kind: 'line', x1: cxSlot - 6, y1: yHigh, x2: cxSlot + 6, y2: yHigh, stroke: color, strokeWidth: 2 },
            { kind: 'line', x1: cxSlot - 6, y1: yLow, x2: cxSlot + 6, y2: yLow, stroke: color, strokeWidth: 2 }
          );
        }
      }
    });
    return { shapes, decorations };
  }

  return { shapes, decorations };
}
