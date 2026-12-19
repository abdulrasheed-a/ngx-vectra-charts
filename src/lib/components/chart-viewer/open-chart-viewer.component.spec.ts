import { ApplicationRef, NgZone } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VectraChartViewerComponent } from './open-chart-viewer.component';
import { ALL_CHART_TYPES, CHART_PALETTES, CHART_THEMES, ChartConfig } from '../../models/chart-config.model';
import { computeContrastRatio } from '../../utils/chart-math.util';

describe('VectraChartViewerComponent', () => {
  let fixture: ComponentFixture<VectraChartViewerComponent>;
  let component: VectraChartViewerComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VectraChartViewerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(VectraChartViewerComponent);
    component = fixture.componentInstance;
  });

  it('renders accessible SVG with role="img", aria-label, minBarSize, and custom valueFormatter', () => {
    const cfg: ChartConfig = {
      type: 'bar',
      title: 'Average Stage Duration',
      animate: false,
      valueAxisMax: 30,
      minBarSize: 5,
      valueFormatter: (val) => (val === 0 ? '0 Hours' : val === 1 ? '1 Day' : `${val} Days`),
      data: [
        { category: 'Discovery', Days: 1 },
        { category: 'Contract', Days: 0 },
      ],
    };
    fixture.componentRef.setInput('config', cfg);
    fixture.detectChanges();

    const svg: SVGSVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toContain('Average Stage Duration');

    const bars = component.horizontalBars();
    expect(bars[0].formatted).toBe('1 Day');
    expect(bars[1].formatted).toBe('0 Hours');
    expect(bars[1].w).toBe(5);
  });

  it('emits seriesToggle and updates aria-pressed on legend buttons', () => {
    const cfg: ChartConfig = {
      type: 'column',
      title: 'Pipeline',
      animate: false,
      data: [{ category: 'Q1', Won: 10, Lost: 4 }],
    };
    fixture.componentRef.setInput('config', cfg);
    fixture.detectChanges();

    let emittedSeries = '';
    component.seriesToggle.subscribe((ev) => (emittedSeries = ev.series));

    const firstLegendBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.oc-legend-btn');
    expect(firstLegendBtn.getAttribute('aria-pressed')).toBe('true');
    firstLegendBtn.click();
    fixture.detectChanges();

    expect(emittedSeries).toBe('Won');
    expect(firstLegendBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('supports pie.centerLabel: true (default), false (empty center), custom string, and callback', () => {
    const baseDonut: ChartConfig = {
      type: 'donut',
      title: 'Won Opportunities',
      animate: false,
      data: [
        { category: 'Enterprise', Deals: 60 },
        { category: 'Mid-Market', Deals: 40 },
      ],
    };

    fixture.componentRef.setInput('config', baseDonut);
    fixture.detectChanges();
    expect(component.donutCenterContent()).toEqual({ title: 'Total', value: '100' });

    fixture.componentRef.setInput('config', { ...baseDonut, pie: { centerLabel: false } });
    fixture.detectChanges();
    expect(component.donutCenterContent()).toBeNull();

    fixture.componentRef.setInput('config', { ...baseDonut, pie: { centerLabel: 'Won' } });
    fixture.detectChanges();
    expect(component.donutCenterContent()).toEqual({ value: 'Won' });

    fixture.componentRef.setInput('config', {
      ...baseDonut,
      pie: { centerLabel: (total) => `Won\n${total} Deals` },
    });
    fixture.detectChanges();
    expect(component.donutCenterContent()).toEqual({ title: 'Won', value: '100 Deals' });
  });

  describe('Problem 1: Duplicate category names (zero NG0955, distinct shapes & pie colors)', () => {
    const duplicateSalesRows = [
      { category: 'Arya Satheesh', Count: 12, Quota: 15 },
      { category: 'Arya Satheesh', Count: 9, Quota: 10 },
      { category: 'Vishnu Nair', Count: 7, Quota: 8 },
    ];

    it('renders column, stacked-column, bar, and pie with duplicate categories without NG0955 errors', () => {
      const errorSpy = spyOn(console, 'error');
      const warnSpy = spyOn(console, 'warn');

      const chartTypes: Array<'column' | 'stacked-column' | 'bar' | 'pie'> = [
        'column',
        'stacked-column',
        'bar',
        'pie',
      ];

      for (const type of chartTypes) {
        fixture.componentRef.setInput('config', {
          type,
          title: `Sales Rep (${type})`,
          animate: false,
          palette: 'ocean',
          data: duplicateSalesRows.map((r) => ({ ...r })),
        });
        fixture.detectChanges();

        const ng0955Logged =
          errorSpy.calls.allArgs().some((args) => String(args[0] ?? '').includes('NG0955')) ||
          warnSpy.calls.allArgs().some((args) => String(args[0] ?? '').includes('NG0955'));
        expect(ng0955Logged).withContext(`NG0955 check for ${type}`).toBeFalse();

        if (type === 'column') {
          const rects = fixture.nativeElement.querySelectorAll('svg rect.oc-shape');
          // 3 rows * 2 series = 6 bars
          expect(rects.length).toBe(6);
        } else if (type === 'stacked-column') {
          const rects = fixture.nativeElement.querySelectorAll('svg rect.oc-shape');
          expect(rects.length).toBe(6);
        } else if (type === 'bar') {
          const rects = fixture.nativeElement.querySelectorAll('svg rect.oc-shape');
          expect(rects.length).toBe(3);
        } else if (type === 'pie') {
          const slices = component.pieSlices();
          expect(slices.length).toBe(3);
          // Distinct colors matching rowIndex 0, 1, 2 from ocean palette
          expect(slices[0].color).toBe(CHART_PALETTES.ocean[0]);
          expect(slices[1].color).toBe(CHART_PALETTES.ocean[1]);
          expect(slices[2].color).toBe(CHART_PALETTES.ocean[2]);
          expect(slices[0].color).not.toBe(slices[1].color);

          // Toggling the first 'Arya Satheesh' legend button hides ONLY slice 0, keeping slice 1 visible
          const legendBtns: NodeListOf<HTMLButtonElement> =
            fixture.nativeElement.querySelectorAll('.oc-legend-btn');
          expect(legendBtns.length).toBe(3);
          legendBtns[0].click();
          fixture.detectChanges();

          const remainingSlices = component.pieSlices();
          expect(remainingSlices.length).toBe(2);
          expect(remainingSlices[0].rowIndex).toBe(1);
          expect(remainingSlices[0].val).toBe(9);
        }
      }

      // Verify dev-mode warning was logged cleanly without throwing
      const devDupeWarnings = warnSpy.calls
        .allArgs()
        .filter((args) => String(args[0] ?? '').includes('[ngx-vectra-charts] Duplicate category'));
      expect(devDupeWarnings.length).toBeGreaterThan(0);
    });
  });

  describe('Problem 2: Outside-zone delegated hover performance', () => {
    let originalRaf: typeof window.requestAnimationFrame;

    beforeEach(() => {
      originalRaf = window.requestAnimationFrame;
      // Synchronous RAF stub for deterministic unit testing
      spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
        cb(performance.now());
        return 1;
      });
    });

    afterEach(() => {
      window.requestAnimationFrame = originalRaf;
    });

    it('causes 0 zone microtask/tick emissions across 50 mousemoves on the same bar, and updates tooltip when moving to a new bar', () => {
      const cfg: ChartConfig = {
        type: 'column',
        title: 'Rep Performance',
        animate: false,
        seriesKeys: ['Deals'],
        data: [
          { category: 'Rep Alpha', Deals: 25 },
          { category: 'Rep Beta', Deals: 40 },
        ],
      };
      fixture.componentRef.setInput('config', cfg);
      fixture.detectChanges();

      const appRef = TestBed.inject(ApplicationRef);
      const ngZone = TestBed.inject(NgZone);
      const tickSpy = spyOn(appRef, 'tick').and.callThrough();
      let zoneEntries = 0;
      const sub = ngZone.onMicrotaskEmpty.subscribe(() => zoneEntries++);

      const bars: NodeListOf<SVGRectElement> =
        fixture.nativeElement.querySelectorAll('svg rect.oc-shape');
      expect(bars.length).toBe(2);

      // Prime hover onto first bar (1 target transition -> enters zone once)
      bars[0].dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 120, clientY: 150 })
      );
      fixture.detectChanges();
      expect(component.tooltip().visible).toBeTrue();
      expect(component.tooltip().title).toBe('Rep Alpha');
      expect(component.tooltip().formattedValue).toBe('25');

      // Reset counters before firing 50 pixel-by-pixel moves over the SAME bar
      tickSpy.calls.reset();
      zoneEntries = 0;

      for (let i = 0; i < 50; i++) {
        bars[0].dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            clientX: 120 + (i % 10),
            clientY: 150 + (i % 6),
          })
        );
      }

      expect(tickSpy.calls.count()).toBe(0);
      expect(zoneEntries).toBe(0);

      // Now move onto the second bar -> at most 1 zone entry & tooltip updates to Rep Beta
      bars[1].dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 320, clientY: 110 })
      );
      expect(zoneEntries).toBeLessThanOrEqual(1);

      fixture.detectChanges();
      expect(component.tooltip().title).toBe('Rep Beta');
      expect(component.tooltip().formattedValue).toBe('40');

      sub.unsubscribe();
    });
  });

  describe('Hardening: Dirty numeric values (null, undefined, NaN, numeric strings, negatives)', () => {
    it('renders safely with zero NaN strings in SVG markup across dirty rows', () => {
      const dirtyRows = [
        { category: 'North', Revenue: '1500' as unknown as number, Margin: null as unknown as number },
        { category: 'South', Revenue: undefined as unknown as number, Margin: Number.NaN },
        { category: 'West', Revenue: -320, Margin: '45.5' as unknown as number },
      ];

      for (const type of ['column', 'stacked-column', 'line', 'area', 'bar', 'pie', 'donut', 'radar', 'funnel'] as const) {
        fixture.componentRef.setInput('config', {
          type,
          title: `Dirty (${type})`,
          animate: false,
          seriesKeys: ['Revenue', 'Margin'],
          data: dirtyRows.map((r) => ({ ...r })),
        });
        fixture.detectChanges();

        const svgHtml: string = fixture.nativeElement.querySelector('svg').innerHTML;
        expect(svgHtml).withContext(`No NaN in ${type} SVG`).not.toContain('NaN');
      }
    });
  });

  describe('Tooltip styling & colorMode (v1.5.0)', () => {
    let originalRaf: typeof window.requestAnimationFrame;

    beforeEach(() => {
      originalRaf = window.requestAnimationFrame;
      spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
        cb(performance.now());
        return 1;
      });
    });

    afterEach(() => {
      window.requestAnimationFrame = originalRaf;
    });

    it('uses theme().tooltipBg by default when no tooltip option is provided', () => {
      fixture.componentRef.setInput('config', {
        type: 'column',
        theme: 'slate-dark',
        animate: false,
        data: [{ category: 'Portal', Analysis: 2880 }],
      });
      fixture.detectChanges();

      const bar = fixture.nativeElement.querySelector('svg rect.oc-shape') as SVGRectElement;
      bar.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 120, clientY: 140 }));
      fixture.detectChanges();

      expect(component.tooltip().background).toBe(CHART_THEMES['slate-dark'].tooltipBg);
      expect(component.tooltip().showSwatch).toBeTrue();
    });

    it('updates tooltip background to each hovered bar color in colorMode="item" with >= 4.5:1 text contrast and 0 ticks across 50 moves', () => {
      fixture.componentRef.setInput('config', {
        type: 'column',
        theme: 'light',
        animate: false,
        colors: ['#1d4ed8', '#fde047'],
        tooltip: { colorMode: 'item', pointer: true },
        data: [{ category: 'Portal', DarkSeries: 300, LightSeries: 200 }],
      });
      fixture.detectChanges();

      const appRef = TestBed.inject(ApplicationRef);
      const tickSpy = spyOn(appRef, 'tick').and.callThrough();
      const bars: NodeListOf<SVGRectElement> = fixture.nativeElement.querySelectorAll('svg rect.oc-shape');
      expect(bars.length).toBe(2);

      bars[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 100, clientY: 120 }));
      fixture.detectChanges();
      expect(component.tooltip().background).toBe('#1d4ed8');
      expect(component.tooltip().textColor).toBe('#ffffff');
      expect(computeContrastRatio('#1d4ed8', component.tooltip().textColor)!).toBeGreaterThanOrEqual(4.5);
      expect(component.tooltip().showSwatch).toBeFalse();

      tickSpy.calls.reset();
      for (let i = 0; i < 50; i++) {
        bars[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 100 + i, clientY: 120 }));
      }
      expect(tickSpy.calls.count()).toBe(0);

      bars[1].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 150, clientY: 140 }));
      fixture.detectChanges();
      expect(component.tooltip().background).toBe('#fde047');
      expect(component.tooltip().textColor).toBe('#0f172a');
      expect(computeContrastRatio('#fde047', component.tooltip().textColor)!).toBeGreaterThanOrEqual(4.5);
    });

    it('enforces precedence: tooltipFormatter.background > tooltip.background > tooltip.colorMode', () => {
      fixture.componentRef.setInput('config', {
        type: 'column',
        animate: false,
        colors: ['#2563eb'],
        tooltip: { colorMode: 'item', background: '#1e293b' },
        data: [{ category: 'Inbound', Deals: 50 }],
      });
      fixture.detectChanges();

      let bar = fixture.nativeElement.querySelector('svg rect.oc-shape') as SVGRectElement;
      bar.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 110, clientY: 130 }));
      fixture.detectChanges();
      expect(component.tooltip().background).toBe('#1e293b');

      fixture.componentRef.setInput('config', {
        type: 'column',
        animate: false,
        colors: ['#2563eb'],
        tooltip: { colorMode: 'item', background: '#1e293b' },
        tooltipFormatter: () => ({
          title: 'Alert Row',
          value: '50',
          background: '#dc2626',
        }),
        data: [{ category: 'Inbound', Deals: 50 }],
      });
      fixture.detectChanges();

      bar = fixture.nativeElement.querySelector('svg rect.oc-shape') as SVGRectElement;
      bar.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 115, clientY: 130 }));
      fixture.detectChanges();
      expect(component.tooltip().background).toBe('#dc2626');
      expect(component.tooltip().textColor).toBe('#ffffff');
    });

    it('applies each slice color in pie and donut charts with duplicate category names', () => {
      for (const type of ['pie', 'donut'] as const) {
        fixture.componentRef.setInput('config', {
          type,
          animate: false,
          colors: ['#2563eb', '#ea580c'],
          tooltip: { colorMode: 'item' },
          data: [
            { category: 'Arya Satheesh', Won: 60 },
            { category: 'Arya Satheesh', Won: 40 },
          ],
        });
        fixture.detectChanges();

        const slices: NodeListOf<SVGPathElement> = fixture.nativeElement.querySelectorAll('svg path.oc-shape');
        expect(slices.length).toBe(2);

        slices[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 200, clientY: 160 }));
        fixture.detectChanges();
        expect(component.tooltip().background).toBe('#2563eb');

        slices[1].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 260, clientY: 200 }));
        fixture.detectChanges();
        expect(component.tooltip().background).toBe('#ea580c');
      }
    });
  });

  describe('Pie & Donut slice hover expansion (v1.6.0)', () => {
    let originalRaf: typeof window.requestAnimationFrame;

    beforeEach(() => {
      originalRaf = window.requestAnimationFrame;
      spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
        cb(performance.now());
        return 1;
      });
    });

    afterEach(() => {
      window.requestAnimationFrame = originalRaf;
    });

    it('expands only the hovered slice on pie and donut charts, switches cleanly between slices, and resets on mouseleave with 0 extra ticks on same-slice moves', () => {
      for (const type of ['pie', 'donut'] as const) {
        fixture.componentRef.setInput('config', {
          type,
          title: 'Opportunities',
          animate: false,
          pie: { hoverScale: 1.07 },
          data: [
            { category: 'Won', Value: 56.1 },
            { category: 'In Progress', Value: 40.9 },
            { category: 'On Hold', Value: 3.0 },
          ],
        });
        fixture.detectChanges();

        const appRef = TestBed.inject(ApplicationRef);
        const tickSpy = spyOn(appRef, 'tick').and.callThrough();

        const paths: NodeListOf<SVGPathElement> = fixture.nativeElement.querySelectorAll('svg path.oc-pie-slice');
        expect(paths.length).toBe(3);
        expect(paths[0].getAttribute('transform')).toBeNull();
        expect(paths[1].getAttribute('transform')).toBeNull();

        // Hover second slice ("In Progress") -> expands outward with scale(1.07) and active highlight class
        paths[1].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 240, clientY: 160 }));
        fixture.detectChanges();

        expect(paths[1].getAttribute('transform')).toContain('scale(1.07)');
        expect(paths[1].classList.contains('oc-pie-slice-active')).toBeTrue();
        expect(paths[0].getAttribute('transform')).toBeNull();
        expect(paths[0].classList.contains('oc-pie-slice-active')).toBeFalse();

        // 30 mousemove events inside the same slice -> 0 ApplicationRef.tick calls
        tickSpy.calls.reset();
        for (let i = 0; i < 30; i++) {
          paths[1].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 240 + (i % 5), clientY: 160 }));
        }
        expect(tickSpy.calls.count()).toBe(0);

        // Move to first slice ("Won") -> slice 0 expands, slice 1 returns to base radius
        paths[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 160, clientY: 180 }));
        fixture.detectChanges();
        expect(paths[0].getAttribute('transform')).toContain('scale(1.07)');
        expect(paths[1].getAttribute('transform')).toBeNull();

        // Mouseleave wrapper -> all slices return to resting size
        const wrap = fixture.nativeElement.querySelector('.oc-svg-wrap') as HTMLElement;
        wrap.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
        fixture.detectChanges();
        expect(paths[0].getAttribute('transform')).toBeNull();
        expect(component.hoveredRowIndex()).toBeNull();
      }
    });

    it('disables slice expansion when pie.hoverScale is set to 1', () => {
      fixture.componentRef.setInput('config', {
        type: 'pie',
        animate: false,
        pie: { hoverScale: 1 },
        data: [
          { category: 'Won', Value: 60 },
          { category: 'Lost', Value: 40 },
        ],
      });
      fixture.detectChanges();

      const paths: NodeListOf<SVGPathElement> = fixture.nativeElement.querySelectorAll('svg path.oc-pie-slice');
      paths[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 200, clientY: 150 }));
      fixture.detectChanges();

      expect(paths[0].getAttribute('transform')).toBeNull();
    });
  });

  describe('v2.0.0 Full 64-Chart Catalog Smoke & NaN-Safety Suite', () => {
    it('renders all 64 ChartType modes cleanly without throwing or emitting NaN in SVG paths', () => {
      const sampleRows = [
        { category: 'Alpha', target: 'Stage 1', Revenue: 240, Target: 200, open: 100, high: 135, low: 92, close: 124, size: 40 },
        { category: 'Beta', target: 'Stage 2', Revenue: 180, Target: 160, open: 124, high: 140, low: 110, close: 115, size: 28 },
        { category: 'Gamma', target: 'Stage 1', Revenue: 310, Target: 275, open: 115, high: 158, low: 112, close: 152, size: 65 },
        { category: 'Delta', target: 'Stage 3', Revenue: 145, Target: 150, open: 152, high: 160, low: 130, close: 138, size: 22 },
      ];

      expect(ALL_CHART_TYPES.length).toBeGreaterThanOrEqual(60);

      for (const ct of ALL_CHART_TYPES) {
        fixture.componentRef.setInput('config', {
          type: ct.id,
          title: ct.label,
          animate: false,
          seriesKeys: ['Revenue', 'Target'],
          data: sampleRows.map((r) => ({ ...r })),
        });
        fixture.detectChanges();

        const svgEl: SVGSVGElement = fixture.nativeElement.querySelector('svg');
        expect(svgEl).withContext(`SVG rendered for ${ct.id}`).toBeTruthy();
        expect(svgEl.innerHTML).withContext(`Zero NaN in ${ct.id}`).not.toContain('NaN');
      }
    });
  });
});
