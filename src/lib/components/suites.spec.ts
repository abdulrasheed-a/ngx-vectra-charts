import { TestBed } from '@angular/core/testing';
import { VectraMapViewerComponent } from '../../../maps/src/public-api';
import { VectraStockChartComponent, computeBollingerBands, computeRSI, computeSMA } from '../../../stock/src/public-api';
import { VectraGanttChartComponent } from '../../../gantt/src/public-api';

describe('Modular Suites: Maps, Stock & Gantt (v2.0.0)', () => {
  it('renders all 6 MapMode projections in VectraMapViewerComponent', async () => {
    await TestBed.configureTestingModule({ imports: [VectraMapViewerComponent] }).compileComponents();
    const fix = TestBed.createComponent(VectraMapViewerComponent);

    for (const mode of ['choropleth', 'orthographic-globe', 'bubble-pins', 'pixel-map', 'honeycomb-tile', 'route-lines'] as const) {
      fix.componentRef.setInput('config', {
        mode,
        title: `World (${mode})`,
        data: [
          { id: 'NA', name: 'North America', value: 420 },
          { id: 'EU', name: 'Europe', value: 310 },
          { id: 'AS', name: 'Asia', value: 540 },
        ],
      });
      fix.detectChanges();
      const svg = fix.nativeElement.querySelector('svg') as SVGSVGElement;
      expect(svg.innerHTML).not.toContain('NaN');
    }
  });

  it('computes SMA, Bollinger Bands, and RSI and renders VectraStockChartComponent', async () => {
    expect(computeSMA([10, 20, 30, 40, 50], 5)[4]).toBe(30);
    expect(computeBollingerBands([10, 12, 11, 13, 14], 5)[4]?.mid).toBe(12);
    expect(computeRSI([100, 104, 108, 106, 112, 115], 5).length).toBe(6);

    await TestBed.configureTestingModule({ imports: [VectraStockChartComponent] }).compileComponents();
    const fix = TestBed.createComponent(VectraStockChartComponent);
    fix.componentRef.setInput('config', {
      symbol: 'ACME',
      data: [
        { date: '2026-11-01', open: 140, high: 148, low: 138, close: 146, volume: 1200 },
        { date: '2026-11-02', open: 146, high: 152, low: 144, close: 150, volume: 1550 },
        { date: '2026-11-03', open: 150, high: 151, low: 141, close: 143, volume: 1100 },
        { date: '2026-11-04', open: 143, high: 155, low: 142, close: 154, volume: 1900 },
        { date: '2026-11-05', open: 154, high: 160, low: 152, close: 158, volume: 2100 },
      ],
    });
    fix.detectChanges();
    expect(fix.nativeElement.querySelectorAll('svg rect').length).toBeGreaterThan(5);
  });

  it('renders tasks, progress bars, milestones, and dependency arrows in VectraGanttChartComponent', async () => {
    await TestBed.configureTestingModule({ imports: [VectraGanttChartComponent] }).compileComponents();
    const fix = TestBed.createComponent(VectraGanttChartComponent);
    fix.componentRef.setInput('config', {
      title: 'Q4 Launch Roadmap',
      tasks: [
        { id: 't1', name: 'Architecture', start: 0, end: 8, progress: 100 },
        { id: 't2', name: 'Implementation', start: 8, end: 20, progress: 65, dependencies: ['t1'] },
        { id: 'm1', name: 'GA Release', start: 20, end: 20, milestone: true, dependencies: ['t2'] },
      ],
    });
    fix.detectChanges();
    const svg = fix.nativeElement.querySelector('svg') as SVGSVGElement;
    expect(svg.innerHTML).not.toContain('NaN');
    expect(fix.componentInstance.dependencyPaths().length).toBe(2);
  });
});
