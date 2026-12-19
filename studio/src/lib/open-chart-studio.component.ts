import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ALL_CHART_TYPES,
  CHART_PALETTES,
  CHART_THEMES,
  ChartConfig,
  ChartThemeKey,
  ChartType,
  DEFAULT_CHART_CONFIG,
  VectraChartViewerComponent,
  exportConfigAsJson,
  extractSeriesKeys,
  getPalette,
  getRegisteredPaletteNames,
  parseCsvToChartData,
  serializeChartDataToCsv,
} from 'ngx-vectra-charts';

@Component({
  selector: 'oc-chart-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, VectraChartViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="oc-studio">
      <header class="oc-topbar">
        <div class="oc-brand">
          <span class="oc-badge">STUDIO</span>
          <div>
            <strong>ngx-vectra-charts Studio</strong>
            <span class="oc-sub">Interactive Angular SVG Chart Builder</span>
          </div>
        </div>

        <div class="oc-actions">
          <button type="button" class="oc-btn" (click)="viewerRef()?.downloadPng()">Export 2x PNG</button>
          <button type="button" class="oc-btn" (click)="viewerRef()?.downloadSvg()">Export SVG</button>
          <button type="button" class="oc-btn" (click)="downloadJson()">Export JSON</button>
          <button type="button" class="oc-btn oc-btn-primary" (click)="emitSave()">Save Config</button>
        </div>
      </header>

      <div class="oc-workspace">
        <aside class="oc-sidebar">
          <section class="oc-section">
            <label class="oc-label">Chart Type (64 Built-In Modes)</label>
            <select
              class="oc-input"
              [ngModel]="draft().type"
              (ngModelChange)="patchConfig({ type: $event })"
            >
              @for (fam of chartFamilies; track fam) {
                <optgroup [label]="fam">
                  @for (ct of getTypesByFamily(fam); track ct.id) {
                    <option [value]="ct.id">{{ ct.label }} ({{ ct.id }})</option>
                  }
                </optgroup>
              }
            </select>
          </section>

          <section class="oc-section">
            <label class="oc-label">Chart Title, Units & Dimensions</label>
            <input
              class="oc-input"
              placeholder="Chart Title"
              [ngModel]="draft().title"
              (ngModelChange)="patchConfig({ title: $event })"
            />
            <input
              class="oc-input"
              placeholder="Subtitle"
              [ngModel]="draft().subtitle"
              (ngModelChange)="patchConfig({ subtitle: $event })"
            />
            <div class="oc-row-2">
              <input
                class="oc-input"
                placeholder="Prefix ($)"
                [ngModel]="draft().prefix"
                (ngModelChange)="patchConfig({ prefix: $event })"
              />
              <input
                class="oc-input"
                placeholder="Suffix (%, Days)"
                [ngModel]="draft().suffix"
                (ngModelChange)="patchConfig({ suffix: $event })"
              />
            </div>
            <div class="oc-row-2">
              <input
                type="number"
                class="oc-input"
                placeholder="Height (320)"
                [ngModel]="draft().height ?? 320"
                (ngModelChange)="patchConfig({ height: +$event || 320 })"
              />
              <input
                type="number"
                class="oc-input"
                placeholder="Max Bar W (28)"
                [ngModel]="draft().bars?.maxWidth ?? draft().maxBarWidth ?? 28"
                (ngModelChange)="patchConfig({ maxBarWidth: +$event || 28 })"
              />
            </div>
          </section>

          <section class="oc-section">
            <label class="oc-label">Theme, Custom Colors & Legend</label>
            <select
              class="oc-input"
              [ngModel]="draft().theme ?? 'slate-dark'"
              (ngModelChange)="patchConfig({ theme: $event })"
            >
              @for (th of themeKeys; track th) {
                <option [value]="th">{{ themes[th].label }}</option>
              }
            </select>

            <select
              class="oc-input"
              [ngModel]="draft().axis?.labelStrategy ?? draft().labelStrategy ?? 'wrap'"
              (ngModelChange)="patchConfig({ labelStrategy: $event })"
            >
              <option value="wrap">X-Axis Labels: Auto Wrap</option>
              <option value="rotate">X-Axis Labels: Rotate (-38°)</option>
              <option value="thin">X-Axis Labels: Thin Overlapping</option>
            </select>

            <input
              class="oc-input"
              placeholder="Custom Hex (#2563EB, #FF5733, #8E24AA)"
              [ngModel]="customColorsInput()"
              (ngModelChange)="applyCustomColors($event)"
            />

            <div class="oc-palette-list">
              @for (pk of paletteKeys(); track pk) {
                <button
                  type="button"
                  class="oc-palette-btn"
                  [class.active]="!draft().colors?.length && draft().palette === pk"
                  (click)="selectNamedPalette(pk)"
                >
                  <span>{{ pk }}</span>
                  <span class="oc-swatches">
                    @for (c of resolvePaletteSwatches(pk); track c) {
                      <i [style.background]="c"></i>
                    }
                  </span>
                </button>
              }
            </div>
          </section>

          <section class="oc-section">
            <label class="oc-label">Tooltip</label>
            <select
              class="oc-input"
              [ngModel]="draft().tooltip?.colorMode ?? draft().tooltipColorMode ?? 'theme'"
              (ngModelChange)="patchTooltip({ colorMode: $event })"
            >
              <option value="theme">Color Mode: Theme Card</option>
              <option value="item">Color Mode: Match Item</option>
            </select>

            <div class="oc-row-2">
              <label class="oc-color-field">
                <span>BG</span>
                <input
                  type="color"
                  [ngModel]="draft().tooltip?.background || '#ffffff'"
                  (ngModelChange)="patchTooltip({ background: $event })"
                />
              </label>
              <label class="oc-color-field">
                <span>Text</span>
                <input
                  type="color"
                  [ngModel]="draft().tooltip?.textColor || '#0f172a'"
                  (ngModelChange)="patchTooltip({ textColor: $event })"
                />
              </label>
            </div>

            <div class="oc-row-2">
              <label class="oc-check-inline">
                <input
                  type="checkbox"
                  [ngModel]="!!draft().tooltip?.pointer"
                  (ngModelChange)="patchTooltip({ pointer: $event })"
                />
                Pointer Arrow
              </label>
              <button type="button" class="oc-btn" (click)="resetTooltipColors()">Reset</button>
            </div>
          </section>

          <section class="oc-section oc-toggles">
            <label><input type="checkbox" [ngModel]="!!draft().animate" (ngModelChange)="patchConfig({ animate: $event ? { duration: 520, stagger: 45 } : false })" /> Staggered Animation</label>
            <label><input type="checkbox" [ngModel]="!!draft().compact" (ngModelChange)="patchConfig({ compact: $event })" /> Compact K / M / B Numbers</label>
            <label><input type="checkbox" [ngModel]="!!draft().usePatterns" (ngModelChange)="patchConfig({ usePatterns: $event })" /> Accessible Pattern Fills</label>
            <label><input type="checkbox" [ngModel]="!!draft().frameless" (ngModelChange)="patchConfig({ frameless: $event })" /> Frameless Mode</label>
            <label><input type="checkbox" [ngModel]="!!(draft().labels?.show ?? draft().showValues)" (ngModelChange)="patchConfig({ showValues: $event })" /> Value Labels</label>
            @if (draft().type === 'pie' || draft().type === 'donut') {
              <label><input type="checkbox" [ngModel]="(draft().pie?.hoverScale ?? draft().pieHoverScale ?? 1.06) > 1" (ngModelChange)="patchPie({ hoverScale: $event ? 1.06 : 1 })" /> Expand Slice on Hover</label>
            }
            @if (draft().type === 'donut') {
              <label><input type="checkbox" [ngModel]="(draft().pie?.centerLabel ?? draft().centerLabel) !== false" (ngModelChange)="patchConfig({ centerLabel: $event })" /> Donut Center Label</label>
            }
          </section>
        </aside>

        <main class="oc-main">
          <oc-chart-viewer #viewer [config]="draft()" />

          <div class="oc-tabs-card">
            <div class="oc-tab-header">
              <div class="oc-tab-btns">
                <button type="button" [class.active]="activeTab() === 'data'" (click)="activeTab.set('data')">Spreadsheet Data</button>
                <button type="button" [class.active]="activeTab() === 'csv'" (click)="openCsvTab()">CSV Import / Export</button>
                <button type="button" [class.active]="activeTab() === 'angular'" (click)="activeTab.set('angular')">Angular Snippet</button>
              </div>
              @if (activeTab() === 'data') {
                <div class="oc-tab-btns">
                  <button type="button" (click)="addRow()">+ Add Row</button>
                  <button type="button" (click)="addSeries()">+ Add Series</button>
                </div>
              }
            </div>

            @if (activeTab() === 'data') {
              <div class="oc-table-wrap">
                <table class="oc-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Sub-Label</th>
                      @for (s of seriesKeys(); track s) {
                        <th>{{ s }}</th>
                      }
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of draft().data; track $index; let ri = $index) {
                      <tr>
                        <td>
                          <input
                            class="oc-cell"
                            [ngModel]="row.category"
                            (ngModelChange)="updateCategory(ri, $event)"
                          />
                        </td>
                        <td>
                          <input
                            class="oc-cell"
                            placeholder="Optional subLabel"
                            [ngModel]="row.subLabel ?? ''"
                            (ngModelChange)="updateSubLabel(ri, $event)"
                          />
                        </td>
                        @for (s of seriesKeys(); track s) {
                          <td>
                            <input
                              type="number"
                              class="oc-cell"
                              [ngModel]="row[s]"
                              (ngModelChange)="updateCell(ri, s, $event)"
                            />
                          </td>
                        }
                        <td>
                          <button type="button" class="oc-del-btn" aria-label="Delete row" (click)="removeRow(ri)">×</button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }

            @if (activeTab() === 'csv') {
              <div class="oc-csv-pane">
                <textarea
                  rows="7"
                  class="oc-textarea"
                  [ngModel]="csvBuffer()"
                  (ngModelChange)="csvBuffer.set($event)"
                ></textarea>
                <button type="button" class="oc-btn oc-btn-primary" (click)="applyCsv()">Apply CSV to Chart</button>
              </div>
            }

            @if (activeTab() === 'angular') {
              <pre class="oc-code">{{ angularSnippet() }}</pre>
            }
          </div>
        </main>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        font-family: Inter, system-ui, -apple-system, sans-serif;
        color: #f8fafc;
      }
      .oc-studio {
        background: #020617;
        border: 1px solid #1e293b;
        border-radius: 14px;
        overflow: hidden;
      }
      .oc-topbar {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        padding: 12px 18px;
        background: #0f172a;
        border-bottom: 1px solid #1e293b;
        gap: 12px;
      }
      .oc-brand {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .oc-badge {
        background: linear-gradient(135deg, #0ea5e9, #4f46e5);
        color: #fff;
        font-weight: 800;
        font-size: 11px;
        padding: 4px 8px;
        border-radius: 6px;
      }
      .oc-sub {
        display: block;
        font-size: 11.5px;
        color: #cbd5e1;
      }
      .oc-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .oc-btn {
        background: #1e293b;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .oc-btn-primary {
        background: #4f46e5;
        border-color: #6366f1;
      }
      .oc-workspace {
        display: grid;
        grid-template-columns: 300px 1fr;
        min-height: 640px;
      }
      @media (max-width: 900px) {
        .oc-workspace {
          grid-template-columns: 1fr;
        }
      }
      .oc-sidebar {
        background: #0f172a;
        border-right: 1px solid #1e293b;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .oc-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .oc-label {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #cbd5e1;
      }
      .oc-type-grid,
      .oc-palette-list {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 6px;
      }
      .oc-type-btn,
      .oc-palette-btn {
        background: #1e293b;
        color: #e2e8f0;
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 6px 8px;
        font-size: 11.5px;
        cursor: pointer;
        text-align: left;
      }
      .oc-type-btn.active,
      .oc-palette-btn.active {
        border-color: #38bdf8;
        color: #ffffff;
      }
      .oc-palette-btn {
        display: flex;
        justify-content: space-between;
        align-items: center;
        text-transform: capitalize;
      }
      .oc-swatches {
        display: inline-flex;
        gap: 2px;
      }
      .oc-swatches i {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        display: inline-block;
      }
      .oc-input,
      .oc-textarea {
        background: #1e293b;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 7px 10px;
        font-size: 12px;
        width: 100%;
        box-sizing: border-box;
      }
      .oc-row-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
      }
      .oc-color-field {
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: #1e293b;
        border: 1px solid #334155;
        border-radius: 7px;
        padding: 4px 8px;
        font-size: 11.5px;
        color: #e2e8f0;
      }
      .oc-color-field input[type='color'] {
        width: 24px;
        height: 22px;
        border: none;
        background: transparent;
        padding: 0;
        cursor: pointer;
      }
      .oc-check-inline {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: #e2e8f0;
        cursor: pointer;
      }
      .oc-toggles {
        font-size: 12px;
        color: #e2e8f0;
      }
      .oc-toggles label {
        display: flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
      }
      .oc-main {
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .oc-tabs-card {
        background: #0f172a;
        border: 1px solid #1e293b;
        border-radius: 12px;
        padding: 12px;
      }
      .oc-tab-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 10px;
        gap: 8px;
        flex-wrap: wrap;
      }
      .oc-tab-btns {
        display: flex;
        gap: 6px;
      }
      .oc-tab-btns button {
        background: #1e293b;
        color: #e2e8f0;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 5px 10px;
        font-size: 12px;
        cursor: pointer;
      }
      .oc-tab-btns button.active {
        background: #38bdf8;
        color: #020617;
        border-color: #38bdf8;
        font-weight: 700;
      }
      .oc-table-wrap {
        overflow-x: auto;
      }
      .oc-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12.5px;
      }
      .oc-table th {
        text-align: left;
        padding: 6px 8px;
        color: #cbd5e1;
        border-bottom: 1px solid #1e293b;
      }
      .oc-table td {
        padding: 4px;
      }
      .oc-cell {
        width: 100%;
        background: #1e293b;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 5px;
        padding: 5px 8px;
        box-sizing: border-box;
      }
      .oc-del-btn {
        background: transparent;
        border: none;
        color: #ef4444;
        font-size: 16px;
        cursor: pointer;
      }
      .oc-csv-pane {
        display: flex;
        flex-direction: column;
        gap: 8px;
        align-items: flex-start;
      }
      .oc-code {
        background: #020617;
        padding: 12px;
        border-radius: 8px;
        font-size: 12px;
        overflow-x: auto;
        color: #7dd3fc;
        margin: 0;
      }
    `,
  ],
})
export class VectraChartStudioComponent {
  readonly initialConfig = input<ChartConfig>(DEFAULT_CHART_CONFIG);
  readonly saveChart = output<ChartConfig>();

  readonly viewerRef = viewChild<VectraChartViewerComponent>('viewer');

  readonly draft = signal<ChartConfig>({ ...DEFAULT_CHART_CONFIG, data: DEFAULT_CHART_CONFIG.data.map((r) => ({ ...r })) });
  readonly activeTab = signal<'data' | 'csv' | 'angular'>('data');
  readonly csvBuffer = signal<string>('');
  readonly customColorsInput = signal<string>('');

  readonly themes = CHART_THEMES;
  readonly themeKeys = Object.keys(CHART_THEMES) as ChartThemeKey[];
  readonly paletteKeys = signal<string[]>(getRegisteredPaletteNames());

  readonly chartTypes = ALL_CHART_TYPES;
  readonly chartFamilies = Array.from(new Set(ALL_CHART_TYPES.map((t) => t.family)));

  getTypesByFamily(family: string) {
    return ALL_CHART_TYPES.filter((t) => t.family === family);
  }

  readonly seriesKeys = computed(() =>
    extractSeriesKeys(this.draft().data, this.draft().seriesKeys)
  );

  readonly angularSnippet = computed(
    () => `import { Component, signal } from '@angular/core';
import { VectraChartViewerComponent, ChartConfig } from 'ngx-vectra-charts';

@Component({
  selector: 'app-dashboard-chart',
  standalone: true,
  imports: [VectraChartViewerComponent],
  template: \`<oc-chart-viewer [config]="chartConfig()" (pointClick)="onPoint($event)" />\`
})
export class DashboardChartComponent {
  chartConfig = signal<ChartConfig>(${JSON.stringify(this.draft(), null, 2)});

  onPoint(ev: unknown) {
    console.log('Clicked point:', ev);
  }
}`
  );

  constructor() {
    effect(
      () => {
        const incoming = this.initialConfig();
        if (incoming) {
          const copy = { ...incoming, data: incoming.data.map((r) => ({ ...r })) };
          this.draft.set(copy);
          this.customColorsInput.set(incoming.colors?.join(', ') ?? '');
          this.paletteKeys.set(getRegisteredPaletteNames());
        }
      },
      { allowSignalWrites: true }
    );
  }

  resolvePaletteSwatches(pk: string): readonly string[] {
    return getPalette(pk).slice(0, 4);
  }

  patchConfig(partial: Partial<ChartConfig>): void {
    this.draft.update((curr) => ({ ...curr, ...partial }));
  }

  patchPie(partial: Partial<NonNullable<ChartConfig['pie']>>): void {
    this.draft.update((curr) => ({
      ...curr,
      pie: { ...(curr.pie ?? {}), ...partial },
    }));
  }

  patchTooltip(partial: Partial<NonNullable<ChartConfig['tooltip']>>): void {
    this.draft.update((curr) => ({
      ...curr,
      tooltip: { ...(curr.tooltip ?? {}), ...partial },
    }));
  }

  resetTooltipColors(): void {
    this.draft.update((curr) => {
      const nextTooltip = { ...(curr.tooltip ?? {}) };
      delete nextTooltip.background;
      delete nextTooltip.textColor;
      delete nextTooltip.borderColor;
      return { ...curr, tooltip: nextTooltip };
    });
  }

  applyCustomColors(raw: string): void {
    this.customColorsInput.set(raw);
    const parsed = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    this.patchConfig({ colors: parsed.length > 0 ? parsed : undefined });
  }

  selectNamedPalette(pk: string): void {
    this.customColorsInput.set('');
    this.patchConfig({ palette: pk, colors: undefined });
  }

  updateCategory(rowIndex: number, value: string): void {
    this.draft.update((curr) => {
      const data = curr.data.map((r, i) => (i === rowIndex ? { ...r, category: value } : r));
      return { ...curr, data };
    });
  }

  updateSubLabel(rowIndex: number, value: string): void {
    this.draft.update((curr) => {
      const data = curr.data.map((r, i) =>
        i === rowIndex ? { ...r, subLabel: value || undefined } : r
      );
      return { ...curr, data };
    });
  }

  updateCell(rowIndex: number, series: string, value: string | number): void {
    const num = Number(value);
    this.draft.update((curr) => {
      const data = curr.data.map((r, i) =>
        i === rowIndex ? { ...r, [series]: Number.isFinite(num) ? num : 0 } : r
      );
      return { ...curr, data };
    });
  }

  addRow(): void {
    const keys = this.seriesKeys();
    const newRow: Record<string, unknown> = { category: `Item ${this.draft().data.length + 1}` };
    keys.forEach((k) => (newRow[k] = 100000));
    this.draft.update((curr) => ({ ...curr, data: [...curr.data, newRow as ChartConfig['data'][number]] }));
  }

  removeRow(rowIndex: number): void {
    if (this.draft().data.length <= 1) return;
    this.draft.update((curr) => ({
      ...curr,
      data: curr.data.filter((_, idx) => idx !== rowIndex),
    }));
  }

  addSeries(): void {
    const nextName = `Series${this.seriesKeys().length + 1}`;
    this.draft.update((curr) => ({
      ...curr,
      data: curr.data.map((r) => ({ ...r, [nextName]: 120000 })),
    }));
  }

  openCsvTab(): void {
    this.csvBuffer.set(serializeChartDataToCsv(this.draft().data, this.draft().seriesKeys));
    this.activeTab.set('csv');
  }

  applyCsv(): void {
    const parsed = parseCsvToChartData(this.csvBuffer());
    if (parsed.length > 0) {
      this.patchConfig({ data: parsed });
      this.activeTab.set('data');
    }
  }

  downloadJson(): void {
    exportConfigAsJson(this.draft());
  }

  emitSave(): void {
    const curr = this.draft();
    this.saveChart.emit({ ...curr, data: curr.data.map((r) => ({ ...r })) });
  }
}

/** Backward-compatible class alias */
export { VectraChartStudioComponent as OpenChartStudioComponent };
