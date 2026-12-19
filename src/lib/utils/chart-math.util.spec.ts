import {
  CHART_PALETTES,
  getPalette,
  registerPalette,
} from '../models/chart-config.model';
import {
  buildIndexedSliceKey,
  buildLinePath,
  computeNiceTicks,
  computeStaggeredProgress,
  decimateSeriesPoints,
  describeArcSlice,
  extractSeriesKeys,
  findDuplicateCategories,
  formatChartValue,
  layoutCategoryAxisLabels,
  layoutPieLabels,
  computeContrastRatio,
  computePieSliceHoverTransform,
  getReadableTextColor,
  sanitizeNumericValue,
  wrapTextToSlot,
} from './chart-math.util';

describe('chart-math.util', () => {
  describe('sanitizeNumericValue & dirty inputs', () => {
    it('coerces numeric strings and converts null, undefined, NaN, and Infinity to 0', () => {
      expect(sanitizeNumericValue(42)).toBe(42);
      expect(sanitizeNumericValue('125.5')).toBe(125.5);
      expect(sanitizeNumericValue(' 1,450.25 ')).toBe(1450.25);
      expect(sanitizeNumericValue('-18.4')).toBe(-18.4);
      expect(sanitizeNumericValue(null)).toBe(0);
      expect(sanitizeNumericValue(undefined)).toBe(0);
      expect(sanitizeNumericValue(Number.NaN)).toBe(0);
      expect(sanitizeNumericValue(Number.POSITIVE_INFINITY)).toBe(0);
      expect(sanitizeNumericValue('not-a-number')).toBe(0);
    });

    it('never emits NaN in SVG paths or scales even when passed NaN inputs', () => {
      const arc = describeArcSlice(Number.NaN, 200, 100, 40, 0, 90);
      expect(arc).not.toContain('NaN');

      const line = buildLinePath(
        [
          { x: 0, y: Number.NaN },
          { x: Number.NaN, y: 50 },
          { x: 100, y: 20 },
        ],
        true
      );
      expect(line).not.toContain('NaN');

      const scale = computeNiceTicks(Number.NaN, 5, undefined, undefined, -25);
      expect(scale.min).toBeLessThanOrEqual(-25);
      expect(scale.ticks.some((t) => Number.isNaN(t))).toBeFalse();
    });
  });

  describe('formatChartValue (compact & standard)', () => {
    it('formats billions, millions, and thousands cleanly in compact mode', () => {
      expect(formatChartValue(1_610_000_000, { prefix: '$', compact: true })).toBe('$1.61B');
      expect(formatChartValue(12_500_000, { prefix: '$', compact: true })).toBe('$12.5M');
      expect(formatChartValue(45_680, { prefix: '$', compact: true })).toBe('$45.7K');
      expect(formatChartValue(0, { prefix: '$', compact: true })).toBe('$0');
    });

    it('handles negative values, numeric strings, and invalid values safely', () => {
      expect(formatChartValue(-2500, { prefix: '$', compact: true })).toBe('-$2.5K');
      expect(formatChartValue('94.2', '', '%')).toBe('94.2%');
      expect(formatChartValue(null, '$')).toBe('$0');
    });
  });

  describe('computeNiceTicks & fixed/negative axis range', () => {
    it('generates nice ticks for automatic range', () => {
      const scale = computeNiceTicks(235, 5);
      expect(scale.min).toBe(0);
      expect(scale.max).toBe(250);
      expect(scale.ticks).toEqual([0, 50, 100, 150, 200, 250]);
    });

    it('respects fixed forcedMin and forcedMax (e.g. 30 days)', () => {
      const scale = computeNiceTicks(1, 5, 0, 30);
      expect(scale.min).toBe(0);
      expect(scale.max).toBe(30);
      expect(scale.ticks).toEqual([0, 6, 12, 18, 24, 30]);
    });

    it('expands lower bound below 0 when dataMin is negative', () => {
      const scale = computeNiceTicks(80, 5, undefined, undefined, -35);
      expect(scale.min).toBeLessThanOrEqual(-35);
      expect(scale.max).toBeGreaterThanOrEqual(80);
    });
  });

  describe('duplicate category helpers & category label overflow strategies', () => {
    it('detects duplicate categories and builds unique indexed slice keys', () => {
      const rows = [
        { category: 'Arya Satheesh', Count: 12 },
        { category: 'Rahul Menon', Count: 10 },
        { category: 'Arya Satheesh', Count: 9 },
      ];
      expect(findDuplicateCategories(rows)).toEqual(['Arya Satheesh']);
      expect(buildIndexedSliceKey(0, 'Arya Satheesh')).not.toBe(
        buildIndexedSliceKey(2, 'Arya Satheesh')
      );
    });

    it('wraps, rotates, and thins dense category labels', () => {
      const denseRows = Array.from({ length: 14 }, (_, i) => ({
        category: `Enterprise Territory Region ${i + 1}`,
        Revenue: 100,
      }));

      const wrapped = layoutCategoryAxisLabels(denseRows, 50, 560, 'wrap');
      expect(wrapped.labels[0].lines.length).toBeGreaterThan(1);
      expect(wrapped.extraBottomPx).toBeGreaterThan(0);

      const rotated = layoutCategoryAxisLabels(denseRows, 50, 560, 'rotate');
      expect(rotated.labels[0].rotation).toBe(-38);
      expect(rotated.labels[0].textAnchor).toBe('end');

      const thinned = layoutCategoryAxisLabels(denseRows, 50, 560, 'thin');
      const visibleCount = thinned.labels.filter((l) => l.visible).length;
      expect(visibleCount).toBeLessThan(denseRows.length);
      expect(visibleCount).toBeGreaterThan(0);

      expect(wrapTextToSlot('North America Enterprise Sales', 70, 12, 3).length).toBeGreaterThan(1);
    });
  });

  describe('computeStaggeredProgress', () => {
    it('staggers progress by item index and eases smoothly to 1', () => {
      expect(computeStaggeredProgress(20, 1, 500, 50)).toBe(0);
      const mid = computeStaggeredProgress(300, 1, 500, 50);
      expect(mid).toBeGreaterThan(0.8);
      expect(mid).toBeLessThan(1);
      expect(computeStaggeredProgress(700, 1, 500, 50)).toBe(1);
    });
  });

  describe('layoutPieLabels collision avoidance & labelMinPercent', () => {
    it('hides slices under labelMinPercent and nudges adjacent slice labels apart vertically', () => {
      const candidates = [
        { index: 0, category: 'Won', pct: 88, midAngle: 90 },
        { index: 1, category: 'Dropped', pct: 5, midAngle: 350 },
        { index: 2, category: 'Lost', pct: 5, midAngle: 354 },
        { index: 3, category: 'Tiny', pct: 2, midAngle: 358 },
      ];
      const labels = layoutPieLabels(candidates, 360, 180, 110, 720, 360, 3, 16);

      expect(labels[3].visible).toBeFalse();
      expect(labels[1].visible).toBeTrue();
      expect(labels[2].visible).toBeTrue();
      expect(Math.abs(labels[2].y - labels[1].y)).toBeGreaterThanOrEqual(16);
      expect(labels[1].x).toBeGreaterThan(10);
      expect(labels[0].x).toBeLessThan(710);
    });
  });

  describe('extractSeriesKeys', () => {
    it('extracts numbers and numeric strings while ignoring category, subLabel, and meta', () => {
      const rows = [
        {
          category: 'Portal',
          subLabel: 'Total: $1.6B',
          Qualified: 500,
          Proposal: '300',
          meta: { Qualified: { count: 12 } },
        },
      ];
      expect(extractSeriesKeys(rows)).toEqual(['Qualified', 'Proposal']);
    });
  });

  describe('SVG path & decimation helpers', () => {
    it('builds valid SVG arc and cubic bezier paths', () => {
      const arc = describeArcSlice(200, 200, 100, 50, 0, 90);
      expect(arc).toContain('M ');
      expect(arc).toContain('A 100 100');

      const line = buildLinePath([{ x: 0, y: 10 }, { x: 50, y: 40 }, { x: 100, y: 20 }], true);
      expect(line).toContain('C ');
    });

    it('decimates large point arrays while preserving endpoints and extrema', () => {
      const pts = Array.from({ length: 2000 }, (_, i) => ({ x: i, y: Math.sin(i * 0.1) * 100 }));
      const decimated = decimateSeriesPoints(pts, 200);
      expect(decimated.length).toBeLessThanOrEqual(200);
      expect(decimated[0]).toEqual(pts[0]);
      expect(decimated[decimated.length - 1]).toEqual(pts[pts.length - 1]);
    });
  });

  describe('Immutable CHART_PALETTES & registerPalette', () => {
    it('freezes built-in palettes and registers custom palettes cleanly', () => {
      expect(Object.isFrozen(CHART_PALETTES)).toBeTrue();
      expect(Object.isFrozen(CHART_PALETTES.ocean)).toBeTrue();

      registerPalette('brand-pipeline', ['#2563EB', '#FF5733', '#8E24AA']);
      expect(getPalette('brand-pipeline')).toEqual(['#2563EB', '#FF5733', '#8E24AA']);
    });
  });

  describe('getReadableTextColor (WCAG luminance & contrast)', () => {
    it('returns dark text (#0f172a) on light hex (#fff, #ffffff) and rgb() backgrounds with >= 4.5:1 contrast', () => {
      for (const lightBg of ['#fff', '#ffffff', '#facc15', 'rgb(248, 250, 252)', 'rgba(255, 255, 255, 0.95)']) {
        const text = getReadableTextColor(lightBg, '#f8fafc');
        expect(text).toBe('#0f172a');
        expect(computeContrastRatio(lightBg, text)!).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('returns white (#ffffff) on dark hex and rgb() backgrounds with >= 4.5:1 contrast', () => {
      for (const darkBg of ['#000', '#0f172a', '#2563eb', '#7c3aed', 'rgb(30, 41, 59)']) {
        const text = getReadableTextColor(darkBg, '#0f172a');
        expect(text).toBe('#ffffff');
        expect(computeContrastRatio(darkBg, text)!).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('falls back to fallbackTextColor when given invalid color strings', () => {
      expect(getReadableTextColor('not-a-color', '#cbd5e1')).toBe('#cbd5e1');
      expect(getReadableTextColor('', '#112233')).toBe('#112233');
    });
  });

  describe('computePieSliceHoverTransform', () => {
    it('computes center-anchored scale transform for hovered pie/donut slices and null when disabled', () => {
      const tr = computePieSliceHoverTransform(380, 170, 90, 1.06, 0);
      expect(tr).toBe('translate(-22.8 -10.2) scale(1.06)');

      // Disabled when scale is 1 and offset is 0
      expect(computePieSliceHoverTransform(380, 170, 90, 1, 0)).toBeNull();

      // Supports radial pull-out offset along bisector angle (90 deg = +X direction)
      const trOffset = computePieSliceHoverTransform(380, 170, 90, 1.06, 6);
      expect(trOffset).toBe('translate(-16.8 -10.2) scale(1.06)');
    });
  });
});
