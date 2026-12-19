import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  isDevMode,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AxisLabelStrategy,
  CHART_THEMES,
  ChartConfig,
  ChartDataRow,
  ChartPointEvent,
  ChartSeriesToggleEvent,
  TooltipKeyValueRow,
  getPalette,
} from '../../models/chart-config.model';
import {
  computeSpecializedChartLayout,
} from '../../utils/advanced-chart-layouts.util';
import {
  applyColorOpacity,
  buildIndexedSliceKey,
  buildLinePath,
  buildStepLinePath,
  computeNiceTicks,
  computePieSliceHoverTransform,
  computeStaggeredProgress,
  decimateSeriesPoints,
  describeArcSlice,
  exportSvgElementAsPng,
  exportSvgElementAsSvg,
  extractSeriesKeys,
  findDuplicateCategories,
  formatChartValue,
  getCategoryLabelLines,
  getReadableTextColor,
  layoutCategoryAxisLabels,
  layoutPieLabels,
  measureTextWidthPx,
  polarToCartesian,
  sanitizeNumericValue,
} from '../../utils/chart-math.util';

export interface TooltipContentState {
  visible: boolean;
  targetKey: string;
  title: string;
  subtitle?: string;
  seriesName: string;
  formattedValue: string;
  extraLines: Array<string | TooltipKeyValueRow>;
  customLines: string[] | null;
  color: string;
  background: string;
  textColor: string;
  borderColor: string;
  showSwatch: boolean;
}

interface DelegatedTargetMeta {
  rowIndex: number;
  series: string;
  value: number;
  color: string;
  anchorX: number;
  anchorY: number;
}

let instanceCounter = 0;

@Component({
  selector: 'oc-chart-viewer',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="oc-viewer-card"
      [class.oc-frameless]="isFrameless()"
      [style.background]="isFrameless() ? 'transparent' : theme().bg"
      [style.color]="theme().text"
      [style.borderColor]="isFrameless() ? 'transparent' : theme().border"
    >
      <!-- Header + Accessible Legend -->
      @if (hasHeaderContent()) {
        <div
          class="oc-viewer-header"
          [class.oc-header-stacked]="legendPos() === 'top-left'"
        >
          @if (config().title || config().subtitle) {
            <div class="oc-titles">
              @if (config().title) {
                <h3 class="oc-title" [style.color]="theme().text">{{ config().title }}</h3>
              }
              @if (config().subtitle) {
                <p class="oc-subtitle" [style.color]="theme().subtext">{{ config().subtitle }}</p>
              }
            </div>
          }

          @if (isLegendVisible() && legendItems().length > 0) {
            <div
              class="oc-legend"
              role="group"
              aria-label="Chart series filter"
              [class.oc-legend-left]="legendPos() === 'top-left'"
            >
              @for (item of legendItems(); track item.key) {
                <button
                  type="button"
                  class="oc-legend-btn"
                  [class.oc-legend-square-btn]="isSquareSwatch()"
                  [class.oc-legend-muted]="isHidden(item.key)"
                  [attr.aria-pressed]="!isHidden(item.key)"
                  [style.color]="theme().text"
                  [style.borderColor]="isSquareSwatch() ? 'transparent' : theme().border"
                  (click)="toggleLegendItem(item)"
                >
                  <span
                    class="oc-swatch"
                    [class.oc-swatch-square]="isSquareSwatch()"
                    [style.background]="item.color"
                  ></span>
                  <span>{{ item.label }}</span>
                </button>
              }
            </div>
          }
        </div>
      }

      <!-- Responsive, Accessible SVG Canvas (Delegated outside-zone pointer & keyboard listeners) -->
      <div
        #wrapRef
        class="oc-svg-wrap"
        [style.height.px]="svgH()"
      >
        <svg
          #svgRef
          role="img"
          [attr.aria-label]="svgAriaLabel()"
          [attr.viewBox]="'0 0 ' + svgW() + ' ' + svgH()"
          [attr.width]="svgW()"
          [attr.height]="svgH()"
          preserveAspectRatio="none"
          class="oc-svg"
        >
          <title>{{ svgAriaLabel() }}</title>

          <!-- Optional Colorblind-Safe Pattern Definitions -->
          @if (config().usePatterns) {
            <defs>
              @for (c of palette(); track $index; let pi = $index) {
                <pattern
                  [attr.id]="uid + '-pat-' + pi"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  [attr.patternTransform]="'rotate(' + ((pi * 45) % 135) + ')'"
                >
                  <rect width="8" height="8" [attr.fill]="c" />
                  @if (pi % 3 === 1) {
                    <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.42)" stroke-width="2.5" />
                  } @else if (pi % 3 === 2) {
                    <circle cx="4" cy="4" r="1.6" fill="rgba(255,255,255,0.45)" />
                  }
                </pattern>
              }
            </defs>
          }

          @if (!isFrameless()) {
            <rect
              x="0"
              y="0"
              [attr.width]="svgW()"
              [attr.height]="svgH()"
              [attr.fill]="theme().bg"
              rx="8"
            />
          }

          <!-- CARTESIAN VERTICAL CHARTS -->
          @if (isCartesianVertical()) {
            @for (tick of yScale().ticks; track $index) {
              @if (isGridVisible()) {
                <line
                  [attr.x1]="pad().left"
                  [attr.x2]="svgW() - pad().right"
                  [attr.y1]="yPos(tick)"
                  [attr.y2]="yPos(tick)"
                  [attr.stroke]="theme().grid"
                  stroke-dasharray="4 4"
                  stroke-width="1"
                />
              }
              <text
                [attr.x]="pad().left - 10"
                [attr.y]="yPos(tick) + 4"
                text-anchor="end"
                font-size="11"
                [attr.fill]="theme().subtext"
              >
                {{ fmtAxis(tick) }}
              </text>
            }

            @for (cat of categoryAxisLayout().labels; track cat.index) {
              @if (cat.visible) {
                <text
                  [attr.x]="cat.x"
                  [attr.y]="svgH() - pad().bottom + 18"
                  [attr.text-anchor]="cat.textAnchor"
                  [attr.transform]="cat.rotation !== 0 ? 'rotate(' + cat.rotation + ' ' + cat.x + ' ' + (svgH() - pad().bottom + 18) + ')' : null"
                  font-size="12"
                  [attr.fill]="theme().subtext"
                >
                  @for (line of cat.lines; track $index; let li = $index) {
                    <tspan
                      [attr.x]="cat.x"
                      [attr.dy]="li === 0 ? 0 : 15"
                      [attr.font-weight]="li === 0 ? '600' : '400'"
                      [attr.font-size]="li === 0 ? '12' : '11'"
                      [attr.fill]="li === 0 ? theme().text : theme().subtext"
                    >{{ line }}</tspan>
                  }
                </text>
              }
            }

            <!-- Grouped Column -->
            @if (config().type === 'column') {
              @for (col of groupedColumns(); track col.id) {
                @if (col.h > 0) {
                  <rect
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="col.rowIndex"
                    [attr.data-series]="col.series"
                    [attr.data-index]="col.rowIndex"
                    [attr.aria-label]="col.category + ' ' + col.series + ': ' + col.formatted"
                    [attr.x]="col.x"
                    [attr.y]="col.y"
                    [attr.width]="col.w"
                    [attr.height]="col.h"
                    [attr.fill]="col.fill"
                    [attr.rx]="cornerRadius()"
                    class="oc-shape"
                  />
                }
                @if (shouldShowValueLabel(col.val, col.targetH)) {
                  <text
                    [attr.x]="col.x + col.w / 2"
                    [attr.y]="col.labelY"
                    [attr.opacity]="col.labelOpacity"
                    text-anchor="middle"
                    font-size="10.5"
                    font-weight="600"
                    [attr.fill]="theme().text"
                  >
                    {{ col.formatted }}
                  </text>
                }
              }
            }

            <!-- Stacked Column -->
            @if (config().type === 'stacked-column') {
              @for (seg of stackedColumns(); track seg.id) {
                @if (seg.h > 0) {
                  <rect
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="seg.rowIndex"
                    [attr.data-series]="seg.series"
                    [attr.data-index]="seg.rowIndex"
                    [attr.aria-label]="seg.category + ' ' + seg.series + ': ' + seg.formatted"
                    [attr.x]="seg.x"
                    [attr.y]="seg.y"
                    [attr.width]="seg.w"
                    [attr.height]="seg.h"
                    [attr.fill]="seg.fill"
                    [attr.rx]="2"
                    class="oc-shape"
                  />
                }
              }
              @if (isValuesVisible()) {
                @for (tot of stackedTotals(); track tot.index) {
                  @if (shouldShowValueLabel(tot.total, tot.targetH)) {
                    <text
                      [attr.x]="tot.x"
                      [attr.y]="tot.y - 6"
                      [attr.opacity]="tot.opacity"
                      text-anchor="middle"
                      font-size="10.5"
                      font-weight="600"
                      [attr.fill]="theme().text"
                    >
                      {{ fmtPoint(tot.total, tot.row) }}
                    </text>
                  }
                }
              }
            }

            <!-- Line, Spline, Step-Line & Area -->
            @if (config().type === 'line' || config().type === 'spline' || config().type === 'step-line' || config().type === 'area') {
              @for (ln of lineSeriesShapes(); track ln.trackId) {
                @if (config().type === 'area') {
                  <path [attr.d]="ln.areaPath" [attr.fill]="ln.fill" fill-opacity="0.22" />
                }
                <path
                  [attr.d]="ln.linePath"
                  fill="none"
                  [attr.stroke]="ln.color"
                  stroke-width="3"
                  stroke-linecap="round"
                />
                @for (pt of ln.points; track pt.id) {
                  <circle
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="pt.rowIndex"
                    [attr.data-series]="ln.series"
                    [attr.data-index]="pt.rowIndex"
                    [attr.aria-label]="pt.category + ' ' + ln.series + ': ' + pt.formatted"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="5"
                    [attr.fill]="ln.color"
                    [attr.stroke]="isFrameless() ? '#ffffff' : theme().bg"
                    stroke-width="2"
                    class="oc-shape"
                  />
                  @if (shouldShowValueLabel(pt.val, 14)) {
                    <text
                      [attr.x]="pt.x"
                      [attr.y]="pt.y - 9"
                      [attr.opacity]="pt.opacity"
                      text-anchor="middle"
                      font-size="10.5"
                      font-weight="600"
                      [attr.fill]="theme().text"
                    >
                      {{ pt.formatted }}
                    </text>
                  }
                }
              }
            }

            <!-- Combo -->
            @if (config().type === 'combo') {
              @for (col of comboShapes().bars; track col.id) {
                @if (col.h > 0) {
                  <rect
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="col.rowIndex"
                    [attr.data-series]="col.series"
                    [attr.data-index]="col.rowIndex"
                    [attr.aria-label]="col.category + ' ' + col.series + ': ' + col.formatted"
                    [attr.x]="col.x"
                    [attr.y]="col.y"
                    [attr.width]="col.w"
                    [attr.height]="col.h"
                    [attr.fill]="col.fill"
                    fill-opacity="0.88"
                    [attr.rx]="cornerRadius()"
                    class="oc-shape"
                  />
                }
                @if (shouldShowValueLabel(col.val, col.targetH)) {
                  <text
                    [attr.x]="col.x + col.w / 2"
                    [attr.y]="col.labelY"
                    [attr.opacity]="col.opacity"
                    text-anchor="middle"
                    font-size="10.5"
                    font-weight="600"
                    [attr.fill]="theme().text"
                  >
                    {{ col.formatted }}
                  </text>
                }
              }
              @for (ln of comboShapes().lines; track ln.trackId) {
                <path
                  [attr.d]="ln.linePath"
                  fill="none"
                  [attr.stroke]="ln.color"
                  stroke-width="3"
                />
                @for (pt of ln.points; track pt.id) {
                  <circle
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="pt.rowIndex"
                    [attr.data-series]="ln.series"
                    [attr.data-index]="pt.rowIndex"
                    [attr.aria-label]="pt.category + ' ' + ln.series + ': ' + pt.formatted"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="5"
                    [attr.fill]="ln.color"
                    [attr.stroke]="isFrameless() ? '#ffffff' : theme().bg"
                    stroke-width="2"
                    class="oc-shape"
                  />
                }
              }
            }

            <!-- Scatter -->
            @if (config().type === 'scatter') {
              @for (ln of lineSeriesShapes(); track ln.trackId) {
                @for (pt of ln.points; track pt.id) {
                  <circle
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.data-row]="pt.rowIndex"
                    [attr.data-series]="ln.series"
                    [attr.data-index]="pt.rowIndex"
                    [attr.aria-label]="pt.category + ' ' + ln.series + ': ' + pt.formatted"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="7.5"
                    [attr.fill]="ln.color"
                    fill-opacity="0.82"
                    [attr.stroke]="ln.color"
                    stroke-width="2"
                    class="oc-shape"
                  />
                }
              }
            }
          }

          <!-- HORIZONTAL BAR -->
          @if (config().type === 'bar') {
            @if (isGridVisible()) {
              @for (tick of barAxisScale().ticks; track $index) {
                <line
                  [attr.x1]="barXPos(tick)"
                  [attr.x2]="barXPos(tick)"
                  [attr.y1]="pad().top"
                  [attr.y2]="svgH() - pad().bottom"
                  [attr.stroke]="theme().grid"
                  stroke-dasharray="4 4"
                  stroke-width="1"
                />
                <text
                  [attr.x]="barXPos(tick)"
                  [attr.y]="svgH() - pad().bottom + 16"
                  text-anchor="middle"
                  font-size="10.5"
                  [attr.fill]="theme().subtext"
                >
                  {{ fmtAxis(tick) }}
                </text>
              }
            }

            @for (bar of horizontalBars(); track bar.id) {
              <text
                [attr.x]="pad().left - 10"
                [attr.y]="bar.labelY"
                text-anchor="end"
                font-size="12"
                [attr.fill]="theme().subtext"
              >
                {{ bar.label }}
              </text>
              @if (bar.w > 0) {
                <rect
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="bar.rowIndex"
                  [attr.data-series]="bar.series"
                  [attr.data-index]="bar.rowIndex"
                  [attr.aria-label]="bar.label + ': ' + bar.formatted"
                  [attr.x]="bar.x"
                  [attr.y]="bar.y"
                  [attr.width]="bar.w"
                  [attr.height]="bar.h"
                  [attr.fill]="bar.fill"
                  [attr.rx]="cornerRadius()"
                  class="oc-shape"
                />
              }
              @if (!(isHideZero() && bar.val <= 0)) {
                <text
                  [attr.x]="bar.x + bar.w + 8"
                  [attr.y]="bar.y + bar.h / 2 + 4"
                  [attr.opacity]="bar.labelOpacity"
                  font-size="11"
                  font-weight="600"
                  [attr.fill]="theme().text"
                >
                  {{ bar.formatted }}
                </text>
              }
            }
          }

          <!-- PIE & DONUT (Tracked strictly by original rowIndex; hovered slice expands smoothly from center) -->
          @if (config().type === 'pie' || config().type === 'donut') {
            @for (slice of pieSlices(); track slice.rowIndex) {
              @if (slice.path) {
                <path
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="slice.rowIndex"
                  [attr.data-series]="slice.tooltipSeriesLabel"
                  [attr.data-index]="slice.rowIndex"
                  [attr.aria-label]="slice.category + ': ' + slice.formatted + ' (' + slice.pctStr + '%)'"
                  [attr.d]="slice.path"
                  [attr.transform]="hoveredRowIndex() === slice.rowIndex ? slice.hoverTransform : null"
                  [attr.fill]="slice.fill"
                  [attr.stroke]="isFrameless() ? '#ffffff' : theme().bg"
                  stroke-width="2"
                  class="oc-shape oc-pie-slice"
                  [class.oc-pie-slice-active]="hoveredRowIndex() === slice.rowIndex"
                />
              }
            }
            @for (slice of pieSlices(); track slice.rowIndex) {
              @if (slice.label.visible) {
                @if (pieLeaderLines()) {
                  <polyline
                    [attr.points]="slice.label.leaderPoints"
                    fill="none"
                    [attr.stroke]="theme().subtext"
                    stroke-opacity="0.55"
                    stroke-width="1"
                    [attr.opacity]="slice.labelOpacity"
                    pointer-events="none"
                  />
                }
                <text
                  [attr.x]="slice.label.x"
                  [attr.y]="slice.label.y + 4"
                  [attr.text-anchor]="slice.label.textAnchor"
                  [attr.opacity]="slice.labelOpacity"
                  font-size="11"
                  font-weight="600"
                  [attr.fill]="theme().text"
                  pointer-events="none"
                >
                  {{ slice.label.text }}
                </text>
              }
            }
            @if (donutCenterContent(); as center) {
              @if (center.title) {
                <text
                  [attr.x]="svgW() / 2"
                  [attr.y]="svgH() / 2 - 6"
                  text-anchor="middle"
                  font-size="12"
                  [attr.fill]="theme().subtext"
                >
                  {{ center.title }}
                </text>
                <text
                  [attr.x]="svgW() / 2"
                  [attr.y]="svgH() / 2 + 18"
                  text-anchor="middle"
                  font-size="18"
                  font-weight="700"
                  [attr.fill]="theme().text"
                >
                  {{ center.value }}
                </text>
              } @else {
                <text
                  [attr.x]="svgW() / 2"
                  [attr.y]="svgH() / 2 + 6"
                  text-anchor="middle"
                  font-size="17"
                  font-weight="700"
                  [attr.fill]="theme().text"
                >
                  {{ center.value }}
                </text>
              }
            }
          }

          <!-- SEMI-CIRCLE GAUGE -->
          @if (config().type === 'gauge') {
            <path [attr.d]="gaugeShapes().trackPath" [attr.fill]="theme().grid" />
            @if (gaugeShapes().valuePath) {
              <path
                tabindex="0"
                role="graphics-symbol"
                [attr.data-row]="0"
                data-series="Score"
                [attr.data-index]="0"
                [attr.aria-label]="gaugeShapes().label + ': ' + fmtAxis(gaugeShapes().value)"
                [attr.d]="gaugeShapes().valuePath"
                [attr.fill]="palette()[0]"
                class="oc-shape"
              />
            }
            <text
              [attr.x]="svgW() / 2"
              [attr.y]="gaugeShapes().cy - 14"
              text-anchor="middle"
              font-size="30"
              font-weight="700"
              [attr.fill]="theme().text"
            >
              {{ fmtPoint(gaugeShapes().displayValue, gaugeShapes().row) }}
            </text>
            <text
              [attr.x]="svgW() / 2"
              [attr.y]="gaugeShapes().cy + 12"
              text-anchor="middle"
              font-size="12.5"
              [attr.fill]="theme().subtext"
            >
              {{ gaugeShapes().label }} ({{ gaugeShapes().pct }}% of {{ fmtAxis(gaugeShapes().max) }})
            </text>
          }

          <!-- RADAR SPIDER -->
          @if (config().type === 'radar') {
            @for (ring of radarShapes().rings; track $index) {
              <polygon
                [attr.points]="ring"
                fill="none"
                [attr.stroke]="theme().grid"
                stroke-dasharray="3 3"
              />
            }
            @for (axis of radarShapes().axes; track axis.index) {
              <line
                [attr.x1]="svgW() / 2"
                [attr.y1]="svgH() / 2"
                [attr.x2]="axis.x"
                [attr.y2]="axis.y"
                [attr.stroke]="theme().grid"
              />
              <text
                [attr.x]="axis.lx"
                [attr.y]="axis.ly"
                text-anchor="middle"
                font-size="12"
                [attr.fill]="theme().subtext"
              >
                {{ axis.label }}
              </text>
            }
            @for (poly of radarShapes().polygons; track poly.trackId) {
              <polygon
                [attr.points]="poly.pointsStr"
                [attr.fill]="poly.color"
                fill-opacity="0.22"
                [attr.stroke]="poly.color"
                stroke-width="2.5"
              />
              @for (pt of poly.dots; track pt.id) {
                <circle
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="pt.rowIndex"
                  [attr.data-series]="poly.series"
                  [attr.data-index]="pt.rowIndex"
                  [attr.aria-label]="pt.category + ' ' + poly.series + ': ' + pt.formatted"
                  [attr.cx]="pt.x"
                  [attr.cy]="pt.y"
                  r="4.5"
                  [attr.fill]="poly.color"
                  class="oc-shape"
                />
              }
            }
          }

          <!-- CONVERSION FUNNEL -->
          @if (config().type === 'funnel') {
            @for (stage of funnelStages(); track stage.rowIndex) {
              <polygon
                tabindex="0"
                role="graphics-symbol"
                [attr.data-row]="stage.rowIndex"
                [attr.data-series]="stage.tooltipSeriesLabel"
                [attr.data-index]="stage.rowIndex"
                [attr.aria-label]="stage.category + ': ' + stage.formatted + ' (' + stage.pct + '%)'"
                [attr.points]="stage.points"
                [attr.fill]="stage.fill"
                class="oc-shape"
              />
              <text
                [attr.x]="svgW() / 2"
                [attr.y]="stage.textY"
                text-anchor="middle"
                font-size="12.5"
                font-weight="600"
                fill="#ffffff"
              >
                {{ stage.category }}: {{ stage.formatted }} ({{ stage.pct }}%)
              </text>
            }
          }

          <!-- SPECIALIZED CHART MODES (50+ Advanced XY, Hierarchy, Flow, Polar, Financial, Statistical, Timelines) -->
          @if (isSpecializedMode()) {
            @for (dec of specializedLayout().decorations; track $index) {
              @if (dec.kind === 'line') {
                <line
                  [attr.x1]="dec.x1"
                  [attr.y1]="dec.y1"
                  [attr.x2]="dec.x2"
                  [attr.y2]="dec.y2"
                  [attr.stroke]="dec.stroke"
                  [attr.stroke-width]="dec.strokeWidth ?? 1"
                  [attr.stroke-dasharray]="dec.dash ?? null"
                  [attr.opacity]="dec.opacity ?? 1"
                  pointer-events="none"
                />
              } @else if (dec.kind === 'path') {
                <path
                  [attr.d]="dec.d"
                  [attr.fill]="dec.fill ?? 'none'"
                  [attr.stroke]="dec.stroke ?? 'none'"
                  [attr.stroke-width]="dec.strokeWidth ?? 1"
                  [attr.stroke-dasharray]="dec.dash ?? null"
                  [attr.opacity]="dec.opacity ?? 1"
                  pointer-events="none"
                />
              } @else if (dec.kind === 'rect') {
                <rect
                  [attr.x]="dec.x"
                  [attr.y]="dec.y"
                  [attr.width]="dec.w"
                  [attr.height]="dec.h"
                  [attr.rx]="dec.rx ?? 0"
                  [attr.fill]="dec.fill ?? 'none'"
                  [attr.stroke]="dec.stroke ?? 'none'"
                  [attr.opacity]="dec.opacity ?? 1"
                  pointer-events="none"
                />
              } @else if (dec.kind === 'circle') {
                <circle
                  [attr.cx]="dec.cx"
                  [attr.cy]="dec.cy"
                  [attr.r]="dec.r"
                  [attr.fill]="dec.fill ?? 'none'"
                  [attr.stroke]="dec.stroke ?? 'none'"
                  [attr.stroke-width]="dec.strokeWidth ?? 1"
                  [attr.opacity]="dec.opacity ?? 1"
                  pointer-events="none"
                />
              } @else if (dec.kind === 'text') {
                <text
                  [attr.x]="dec.x"
                  [attr.y]="dec.y"
                  [attr.text-anchor]="dec.anchor ?? 'middle'"
                  [attr.fill]="dec.fill ?? theme().text"
                  [attr.font-size]="dec.fontSize ?? 11"
                  [attr.font-weight]="dec.fontWeight ?? '400'"
                  pointer-events="none"
                >{{ dec.text }}</text>
              }
            }

            @for (sh of specializedLayout().shapes; track sh.id) {
              @if (sh.kind === 'rect') {
                <rect
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="sh.rowIndex"
                  [attr.data-series]="sh.series"
                  [attr.data-index]="sh.rowIndex"
                  [attr.aria-label]="sh.series + ': ' + sh.formatted"
                  [attr.x]="sh.x"
                  [attr.y]="sh.y"
                  [attr.width]="sh.w"
                  [attr.height]="sh.h"
                  [attr.rx]="sh.rx ?? 0"
                  [attr.fill]="sh.fill"
                  [attr.fill-opacity]="sh.fillOpacity ?? 1"
                  [attr.stroke]="sh.stroke ?? 'none'"
                  [attr.stroke-width]="sh.strokeWidth ?? 0"
                  class="oc-shape"
                />
              } @else if (sh.kind === 'path' && sh.d) {
                <path
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="sh.rowIndex"
                  [attr.data-series]="sh.series"
                  [attr.data-index]="sh.rowIndex"
                  [attr.aria-label]="sh.series + ': ' + sh.formatted"
                  [attr.d]="sh.d"
                  [attr.fill]="sh.fill"
                  [attr.fill-opacity]="sh.fillOpacity ?? 1"
                  [attr.stroke]="sh.stroke ?? 'none'"
                  [attr.stroke-width]="sh.strokeWidth ?? 1"
                  class="oc-shape"
                />
              } @else if (sh.kind === 'circle') {
                <circle
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="sh.rowIndex"
                  [attr.data-series]="sh.series"
                  [attr.data-index]="sh.rowIndex"
                  [attr.aria-label]="sh.series + ': ' + sh.formatted"
                  [attr.cx]="sh.cx"
                  [attr.cy]="sh.cy"
                  [attr.r]="sh.r"
                  [attr.fill]="sh.fill"
                  [attr.fill-opacity]="sh.fillOpacity ?? 1"
                  [attr.stroke]="sh.stroke ?? 'none'"
                  [attr.stroke-width]="sh.strokeWidth ?? 1"
                  class="oc-shape"
                />
              } @else if (sh.kind === 'polygon' && sh.points) {
                <polygon
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.data-row]="sh.rowIndex"
                  [attr.data-series]="sh.series"
                  [attr.data-index]="sh.rowIndex"
                  [attr.aria-label]="sh.series + ': ' + sh.formatted"
                  [attr.points]="sh.points"
                  [attr.fill]="sh.fill"
                  [attr.fill-opacity]="sh.fillOpacity ?? 1"
                  class="oc-shape"
                />
              }
              @if (sh.label; as lbl) {
                <text
                  [attr.x]="lbl.x"
                  [attr.y]="lbl.y"
                  [attr.text-anchor]="lbl.anchor ?? 'middle'"
                  [attr.fill]="lbl.fill ?? theme().text"
                  [attr.font-size]="lbl.fontSize ?? 11"
                  [attr.font-weight]="lbl.fontWeight ?? '600'"
                  pointer-events="none"
                >{{ lbl.text }}</text>
              }
            }
          }
        </svg>

        <!-- Floating Tooltip (Zero-zone transform positioning; styles update only on target change) -->
        <div
          #tooltipRef
          [class]="'oc-tooltip' + (!tooltip().visible ? ' oc-tooltip-hidden' : '') + (tooltipBox().maxWidth ? ' oc-tooltip-wrap' : '') + (tooltipBox().className ? ' ' + tooltipBox().className : '')"
          role="status"
          aria-live="polite"
          [style.background]="tooltip().background || theme().tooltipBg"
          [style.color]="tooltip().textColor || theme().tooltipText"
          [style.borderColor]="tooltip().borderColor || theme().tooltipBorder"
          [style.borderRadius.px]="tooltipBox().radius"
          [style.fontSize.px]="tooltipBox().fontSize"
          [style.padding]="tooltipBox().padding"
          [style.boxShadow]="tooltipBox().boxShadow"
          [style.maxWidth.px]="tooltipBox().maxWidth ?? null"
        >
          @if (tooltipBox().pointer) {
            <span
              class="oc-tooltip-arrow"
              [style.background]="tooltip().background || theme().tooltipBg"
              [style.borderColor]="tooltip().borderColor || theme().tooltipBorder"
            ></span>
          }

          @if (tooltip().visible) {
            @if (tooltip().customLines; as cLines) {
              @for (line of cLines; track $index; let li = $index) {
                <div [class.oc-tooltip-title]="li === 0" class="oc-tooltip-custom-line">
                  @if (li === 0 && tooltip().showSwatch) {
                    <span
                      class="oc-swatch"
                      [class.oc-swatch-square]="isSquareSwatch()"
                      [style.background]="tooltip().color"
                    ></span>
                  }
                  <span>{{ line }}</span>
                </div>
              }
            } @else {
              <div class="oc-tooltip-header">
                @if (tooltip().showSwatch) {
                  <span
                    class="oc-swatch oc-swatch-square"
                    [style.background]="tooltip().color"
                  ></span>
                }
                <span class="oc-tooltip-title-text">{{ tooltip().title }}</span>
                @if (tooltip().subtitle) {
                  <span class="oc-tooltip-subtitle-text">{{ tooltip().subtitle }}</span>
                }
              </div>

              <div class="oc-tooltip-divider"></div>

              <div class="oc-tooltip-kv">
                <span class="oc-tooltip-kv-label">{{ tooltip().seriesName }}</span>
                <strong class="oc-tooltip-kv-val">{{ tooltip().formattedValue }}</strong>
              </div>

              @for (extra of tooltip().extraLines; track $index) {
                @if (isKeyValueExtra(extra)) {
                  <div class="oc-tooltip-kv">
                    <span class="oc-tooltip-kv-label">{{ extra.label }}</span>
                    <strong class="oc-tooltip-kv-val">{{ extra.value }}</strong>
                  </div>
                } @else {
                  <div class="oc-tooltip-extra">{{ extra }}</div>
                }
              }
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        font-family: Inter, system-ui, -apple-system, sans-serif;
      }
      .oc-viewer-card {
        border: 1px solid;
        border-radius: 14px;
        padding: 18px 20px;
        box-sizing: border-box;
        width: 100%;
      }
      .oc-viewer-card.oc-frameless {
        border: none;
        border-radius: 0;
        padding: 0;
        background: transparent;
      }
      .oc-viewer-header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px 14px;
        margin-bottom: 10px;
      }
      .oc-viewer-header.oc-header-stacked {
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }
      .oc-title {
        margin: 0;
        font-size: 16.5px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .oc-subtitle {
        margin: 3px 0 0;
        font-size: 12.5px;
      }
      .oc-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .oc-legend.oc-legend-left {
        justify-content: flex-start;
        gap: 14px;
      }
      .oc-legend-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: transparent;
        border: 1px solid;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 12px;
        cursor: pointer;
        transition: opacity 0.15s ease;
      }
      .oc-legend-btn:focus-visible {
        outline: 2px solid #38bdf8;
        outline-offset: 2px;
      }
      .oc-legend-btn.oc-legend-square-btn {
        border: none;
        border-radius: 4px;
        padding: 2px 4px;
        font-weight: 500;
      }
      .oc-legend-muted {
        opacity: 0.38;
        text-decoration: line-through;
      }
      .oc-swatch {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        display: inline-block;
        flex-shrink: 0;
      }
      .oc-swatch.oc-swatch-square {
        width: 10px;
        height: 10px;
        border-radius: 2px;
      }
      .oc-svg-wrap {
        position: relative;
        width: 100%;
      }
      .oc-svg {
        width: 100%;
        height: 100%;
        display: block;
        overflow: visible;
      }
      .oc-shape {
        cursor: pointer;
        transition: opacity 0.15s ease;
        outline: none;
      }
      .oc-shape:hover,
      .oc-shape:focus-visible {
        opacity: 0.84;
      }
      .oc-pie-slice {
        transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), filter 0.2s ease, opacity 0.15s ease;
      }
      .oc-pie-slice:hover,
      .oc-pie-slice:focus-visible,
      .oc-pie-slice.oc-pie-slice-active {
        opacity: 1;
        filter: drop-shadow(0 4px 10px rgba(15, 23, 42, 0.22)) brightness(1.03);
      }
      .oc-shape:focus-visible {
        stroke: #38bdf8;
        stroke-width: 2px;
      }
      .oc-tooltip {
        position: absolute;
        left: 0;
        top: 0;
        pointer-events: none;
        padding: 8px 12px;
        border-radius: 8px;
        border: 1px solid;
        font-size: 12px;
        min-width: 148px;
        transform: translate3d(0, 0, 0) translate(-50%, calc(-100% - 12px));
        will-change: transform;
        z-index: 30;
        white-space: nowrap;
      }
      .oc-tooltip.oc-tooltip-wrap {
        white-space: normal;
        word-break: break-word;
      }
      .oc-tooltip.oc-tooltip-hidden {
        display: none;
      }
      .oc-tooltip-arrow {
        position: absolute;
        left: 50%;
        bottom: -5px;
        width: 9px;
        height: 9px;
        border-right: 1px solid;
        border-bottom: 1px solid;
        transform: translateX(-50%) rotate(45deg);
        pointer-events: none;
      }
      .oc-tooltip.oc-tooltip-below .oc-tooltip-arrow {
        bottom: auto;
        top: -5px;
        transform: translateX(-50%) rotate(225deg);
      }
      .oc-tooltip-header,
      .oc-tooltip-title {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 6px;
      }
      .oc-tooltip-title-text {
        font-weight: 700;
      }
      .oc-tooltip-subtitle-text {
        font-weight: 400;
        opacity: 0.82;
      }
      .oc-tooltip-divider {
        height: 1px;
        background: currentColor;
        opacity: 0.12;
        margin: 5px 0 6px;
      }
      .oc-tooltip-kv {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 16px;
        margin-top: 3px;
      }
      .oc-tooltip-kv-label {
        opacity: 0.78;
      }
      .oc-tooltip-kv-val {
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .oc-tooltip-extra,
      .oc-tooltip-custom-line {
        font-size: 11.5px;
        opacity: 0.9;
        margin-top: 3px;
      }
    `,
  ],
})
export class VectraChartViewerComponent<TRow extends ChartDataRow = ChartDataRow>
  implements AfterViewInit, OnDestroy
{
  readonly uid = `oc-${++instanceCounter}`;
  readonly config = input.required<ChartConfig<TRow>>();

  /** Emits when a user clicks or presses Enter/Space on any bar, point, or slice */
  readonly pointClick = output<ChartPointEvent<TRow>>();
  /** Emits when a user hovers or focuses a distinct bar, point, or slice (or leaves the chart) */
  readonly pointHover = output<ChartPointEvent<TRow> | null>();
  /** Emits when a legend item is toggled on or off */
  readonly seriesToggle = output<ChartSeriesToggleEvent>();

  private readonly svgRef = viewChild<ElementRef<SVGSVGElement>>('svgRef');
  private readonly wrapRef = viewChild<ElementRef<HTMLDivElement>>('wrapRef');
  private readonly tooltipRef = viewChild<ElementRef<HTMLDivElement>>('tooltipRef');
  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  private resizeObserver: ResizeObserver | null = null;
  private animRafId: number | null = null;
  private hoverRafId: number | null = null;
  private pendingMouseEvent: MouseEvent | null = null;
  private activeTargetKey: string | null = null;
  private lastWarnedDupeSignature: string | null = null;
  private cleanupDomListeners: Array<() => void> = [];

  readonly measuredWidth = signal<number>(760);
  readonly animElapsedMs = signal<number>(1e9);

  readonly hiddenKeys = signal<Set<string>>(new Set());
  /** Tracks currently hovered/focused row index (updated only on target transitions) */
  readonly hoveredRowIndex = signal<number | null>(null);
  readonly tooltip = signal<TooltipContentState>({
    visible: false,
    targetKey: '',
    title: '',
    subtitle: undefined,
    seriesName: '',
    formattedValue: '',
    extraLines: [],
    customLines: null,
    color: '#2563eb',
    background: '',
    textColor: '',
    borderColor: '',
    showSwatch: true,
  });

  readonly tooltipBox = computed(() => {
    const t = this.config().tooltip;
    const radius = t?.borderRadius ?? 8;
    const fontSize = t?.fontSize ?? 12;
    const padding = t?.padding ?? '8px 12px';
    const maxWidth = t?.maxWidth;
    const pointer = !!t?.pointer;
    const className = t?.className ?? '';

    let boxShadow = '0 8px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08)';
    if (t?.shadow === false) {
      boxShadow = 'none';
    } else if (typeof t?.shadow === 'string') {
      boxShadow = t.shadow;
    }

    return { radius, fontSize, padding, maxWidth, pointer, className, boxShadow };
  });

  isKeyValueExtra(item: string | TooltipKeyValueRow): item is TooltipKeyValueRow {
    return typeof item === 'object' && item !== null && 'label' in item && 'value' in item;
  }

  constructor() {
    // 1. Dev-mode-only single warning per chart dataset when duplicate category labels exist
    effect(() => {
      const cfg = this.config();
      if (!isDevMode() || !cfg?.data) return;
      const dupes = findDuplicateCategories(cfg.data);
      if (dupes.length === 0) {
        this.lastWarnedDupeSignature = null;
        return;
      }
      const signature = `${cfg.title ?? ''}::${dupes.join('|')}::${cfg.data.length}`;
      if (this.lastWarnedDupeSignature !== signature) {
        this.lastWarnedDupeSignature = signature;
        console.warn(
          `[ngx-vectra-charts] Duplicate category labels detected (${dupes.map((d) => `"${d}"`).join(', ')}). ` +
            `Duplicate categories are supported and tracked by row index, but identical labels may be ambiguous in tooltips unless distinguished via subLabel or tooltipFormatter.`
        );
      }
    });

    // 2. Trigger staggered grow animation outside NgZone whenever data, chart type, or animate option changes
    effect(
      () => {
        const cfg = this.config();
        const _trackData = cfg.data;
        const _trackType = cfg.type;
        const anim = cfg.animate;

        if (!this.isBrowser || !anim) {
          this.cancelAnimation();
          this.animElapsedMs.set(1e9);
          return;
        }

        const duration = typeof anim === 'object' ? (anim.duration ?? 520) : 520;
        const stagger = typeof anim === 'object' ? (anim.stagger ?? 45) : 45;
        const itemCount = Math.max(
          1,
          (cfg.data?.length ?? 0) * Math.max(1, extractSeriesKeys(cfg.data ?? [], cfg.seriesKeys).length)
        );
        const totalMs = duration + stagger * Math.min(40, itemCount) + 32;

        this.startAnimationLoop(totalMs);
      },
      { allowSignalWrites: true }
    );
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const wrap = this.wrapRef()?.nativeElement;
    if (!wrap) return;

    const initialW = wrap.clientWidth;
    if (initialW > 0) this.measuredWidth.set(initialW);

    this.ngZone.runOutsideAngular(() => {
      // ResizeObserver outside Angular zone
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            const w = Math.round(entry.contentRect.width);
            if (w > 80 && w !== this.measuredWidth()) {
              this.ngZone.run(() => this.measuredWidth.set(w));
            }
          }
        });
        this.resizeObserver.observe(wrap);
      }

      // Delegated pointer + keyboard listeners outside NgZone
      const onMouseMove = (ev: MouseEvent) => {
        this.pendingMouseEvent = ev;
        if (this.hoverRafId !== null) return;
        if (typeof requestAnimationFrame !== 'undefined') {
          this.hoverRafId = requestAnimationFrame(() => {
            this.hoverRafId = null;
            if (this.pendingMouseEvent) {
              this.processDelegatedMove(this.pendingMouseEvent);
              this.pendingMouseEvent = null;
            }
          });
        } else {
          this.processDelegatedMove(ev);
        }
      };

      const onMouseLeave = () => {
        this.pendingMouseEvent = null;
        if (this.hoverRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
          cancelAnimationFrame(this.hoverRafId);
          this.hoverRafId = null;
        }
        this.clearHoverOutsideZone();
      };

      const onFocusIn = (ev: FocusEvent) => {
        const shapeEl = this.findShapeElement(ev.target);
        if (!shapeEl) return;
        const key = this.buildTargetKeyFromElement(shapeEl);
        const meta = this.targetLookup().get(key);
        if (!meta) return;
        this.writeTooltipTransform(meta.anchorX, meta.anchorY);
        if (this.activeTargetKey !== key) {
          this.activeTargetKey = key;
          this.ngZone.run(() => this.updateTooltipContentAndEmit(key, meta));
        }
      };

      const onFocusOut = (ev: FocusEvent) => {
        const nextFocused = ev.relatedTarget as Node | null;
        if (nextFocused && wrap.contains(nextFocused) && this.findShapeElement(nextFocused)) {
          return;
        }
        this.clearHoverOutsideZone();
      };

      const onClick = (ev: MouseEvent) => {
        const shapeEl = this.findShapeElement(ev.target);
        if (!shapeEl) return;
        const key = this.buildTargetKeyFromElement(shapeEl);
        const meta = this.targetLookup().get(key);
        if (!meta) return;
        this.ngZone.run(() => this.emitPointClickFromMeta(meta));
      };

      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        const shapeEl = this.findShapeElement(ev.target);
        if (!shapeEl) return;
        if (ev.key === ' ') ev.preventDefault();
        const key = this.buildTargetKeyFromElement(shapeEl);
        const meta = this.targetLookup().get(key);
        if (!meta) return;
        this.ngZone.run(() => this.emitPointClickFromMeta(meta));
      };

      wrap.addEventListener('mousemove', onMouseMove, { passive: true });
      wrap.addEventListener('mouseleave', onMouseLeave, { passive: true });
      wrap.addEventListener('focusin', onFocusIn);
      wrap.addEventListener('focusout', onFocusOut);
      wrap.addEventListener('click', onClick);
      wrap.addEventListener('keydown', onKeyDown);

      this.cleanupDomListeners.push(
        () => wrap.removeEventListener('mousemove', onMouseMove),
        () => wrap.removeEventListener('mouseleave', onMouseLeave),
        () => wrap.removeEventListener('focusin', onFocusIn),
        () => wrap.removeEventListener('focusout', onFocusOut),
        () => wrap.removeEventListener('click', onClick),
        () => wrap.removeEventListener('keydown', onKeyDown)
      );
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.cancelAnimation();
    if (this.hoverRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.hoverRafId);
      this.hoverRafId = null;
    }
    this.cleanupDomListeners.forEach((fn) => fn());
    this.cleanupDomListeners = [];
  }

  private findShapeElement(target: EventTarget | null): Element | null {
    if (!target || !(target instanceof Element)) return null;
    return target.closest('[data-row]');
  }

  private buildTargetKeyFromElement(el: Element): string {
    const r = el.getAttribute('data-row') ?? '';
    const s = el.getAttribute('data-series') ?? '';
    return `${r}::${s}`;
  }

  private writeTooltipTransform(x: number, y: number): void {
    const tipEl = this.tooltipRef()?.nativeElement;
    if (!tipEl) return;
    const showBelow = y < 68;
    tipEl.classList.toggle('oc-tooltip-below', showBelow);
    const yOffset = showBelow ? '14px' : 'calc(-100% - 12px)';
    tipEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, ${yOffset})`;
  }

  private processDelegatedMove(ev: MouseEvent): void {
    const wrap = this.wrapRef()?.nativeElement;
    if (!wrap) return;
    const shapeEl = this.findShapeElement(ev.target);
    if (!shapeEl) {
      this.clearHoverOutsideZone();
      return;
    }

    const rect = wrap.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;

    // Always reposition tooltip directly on the DOM element with zero signal / NgZone overhead
    this.writeTooltipTransform(x, y);

    const key = this.buildTargetKeyFromElement(shapeEl);
    if (this.activeTargetKey === key) {
      // Same (row, series) target -> zero signal writes, zero zone re-entry!
      return;
    }

    const meta = this.targetLookup().get(key);
    if (!meta) return;

    this.activeTargetKey = key;
    this.ngZone.run(() => this.updateTooltipContentAndEmit(key, meta));
  }

  private clearHoverOutsideZone(): void {
    if (this.activeTargetKey === null && !this.tooltip().visible && this.hoveredRowIndex() === null) return;
    this.activeTargetKey = null;
    this.ngZone.run(() => {
      this.hoveredRowIndex.set(null);
      if (this.tooltip().visible) {
        this.tooltip.update((t) => ({ ...t, visible: false, targetKey: '' }));
        this.pointHover.emit(null);
      }
    });
  }

  private startAnimationLoop(totalMs: number): void {
    this.cancelAnimation();
    if (!this.isBrowser || typeof requestAnimationFrame === 'undefined') {
      this.animElapsedMs.set(1e9);
      return;
    }
    const start = performance.now();
    this.animElapsedMs.set(0);

    this.ngZone.runOutsideAngular(() => {
      const step = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= totalMs) {
          this.animRafId = null;
          this.animElapsedMs.set(1e9);
          // Re-enter zone once at completion so OnPush host settles final state cleanly
          this.ngZone.run(() => {});
        } else {
          this.animElapsedMs.set(elapsed);
          this.ngZone.run(() => {});
          this.animRafId = requestAnimationFrame(step);
        }
      };
      this.animRafId = requestAnimationFrame(step);
    });
  }

  private cancelAnimation(): void {
    if (this.animRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.animRafId);
      this.animRafId = null;
    }
  }

  private itemProgress(index: number): number {
    const anim = this.config().animate;
    if (!anim) return 1;
    const elapsed = this.animElapsedMs();
    if (elapsed >= 1e8) return 1;
    const duration = typeof anim === 'object' ? (anim.duration ?? 520) : 520;
    const stagger = typeof anim === 'object' ? (anim.stagger ?? 45) : 45;
    return computeStaggeredProgress(elapsed, index, duration, stagger);
  }

  // Normalized option resolvers
  readonly isFrameless = computed(() => !!(this.config().frameless || this.config().bare));
  readonly isLegendVisible = computed(
    () => (this.config().legend?.show ?? this.config().showLegend) !== false
  );
  readonly legendPos = computed(
    () => this.config().legend?.position ?? this.config().legendPosition ?? 'top-right'
  );
  readonly isSquareSwatch = computed(
    () => (this.config().legend?.shape ?? this.config().legendShape) === 'square'
  );
  readonly isGridVisible = computed(
    () => (this.config().axis?.showGrid ?? this.config().showGrid) !== false
  );
  readonly labelStrategy = computed<AxisLabelStrategy>(
    () => this.config().axis?.labelStrategy ?? this.config().labelStrategy ?? 'wrap'
  );
  readonly isValuesVisible = computed(
    () => !!(this.config().labels?.show ?? this.config().showValues)
  );
  readonly isHideZero = computed(
    () => (this.config().labels?.hideZero ?? this.config().hideZeroLabels) !== false
  );
  readonly cornerRadius = computed(
    () => sanitizeNumericValue(this.config().bars?.cornerRadius ?? this.config().cornerRadius ?? 5)
  );
  readonly minBarSizePx = computed(
    () => Math.max(0, sanitizeNumericValue(this.config().bars?.minSize ?? this.config().minBarSize ?? 0))
  );
  readonly pieLeaderLines = computed(() => this.config().pie?.leaderLines !== false);

  readonly hasHeaderContent = computed(
    () =>
      !!(this.config().title || this.config().subtitle) ||
      (this.isLegendVisible() && this.legendItems().length > 0)
  );

  readonly svgW = computed(() => Math.max(240, sanitizeNumericValue(this.measuredWidth()) || 760));
  readonly svgH = computed(() => Math.max(160, sanitizeNumericValue(this.config().height ?? 340) || 340));

  readonly theme = computed(
    () => CHART_THEMES[this.config().theme ?? 'slate-dark'] ?? CHART_THEMES['slate-dark']
  );

  readonly palette = computed(() => {
    const custom = this.config().colors;
    if (custom && custom.length > 0) return custom;
    return getPalette(this.config().palette);
  });

  readonly safeData = computed<TRow[]>(() => this.config().data ?? []);

  readonly allSeries = computed(() =>
    extractSeriesKeys(this.safeData(), this.config().seriesKeys)
  );
  readonly visibleSeries = computed(() =>
    this.allSeries().filter((s) => !this.hiddenKeys().has(s))
  );

  readonly svgAriaLabel = computed(() => {
    const cfg = this.config();
    if (cfg.ariaLabel) return cfg.ariaLabel;
    const title = cfg.title || `${cfg.type} chart`;
    const count = this.safeData().length;
    const series = this.visibleSeries();
    return `${title}. ${cfg.type} chart with ${count} categories and ${series.length} series (${series.join(', ')}).`;
  });

  readonly isCartesianVertical = computed(() =>
    [
      'column',
      'stacked-column',
      'percent-stacked-column',
      'waterfall',
      'pareto',
      'lollipop',
      'histogram',
      'line',
      'spline',
      'step-line',
      'area',
      'stacked-area',
      'percent-stacked-area',
      'range-area',
      'range-column',
      'combo',
      'dual-axis-combo',
      'scatter',
      'bubble',
      'error-bar',
      'candlestick',
      'ohlc',
      'box-plot',
      'violin',
      'strip-plot',
    ].includes(this.config().type)
  );

  readonly isHorizontalCategory = computed(() =>
    [
      'bar',
      'clustered-bar',
      'stacked-bar',
      'percent-stacked-bar',
      'population-pyramid',
      'bullet',
      'dumbbell',
      'heatmap',
    ].includes(this.config().type)
  );

  readonly isSpecializedMode = computed(
    () =>
      ![
        'column',
        'stacked-column',
        'line',
        'spline',
        'step-line',
        'area',
        'combo',
        'scatter',
        'bar',
        'pie',
        'donut',
        'gauge',
        'radar',
        'funnel',
      ].includes(this.config().type)
  );

  private axisMinCfg = computed(
    () => this.config().axis?.min ?? this.config().valueAxisMin ?? this.config().axisMin
  );
  private axisMaxCfg = computed(
    () => this.config().axis?.max ?? this.config().valueAxisMax ?? this.config().axisMax
  );

  readonly yScale = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    let maxVal = 0;
    let minVal = 0;
    for (const row of rows) {
      if (cfg.type === 'stacked-column') {
        const posSum = active.reduce((acc, s) => acc + Math.max(0, sanitizeNumericValue(row?.[s])), 0);
        if (posSum > maxVal) maxVal = posSum;
      } else {
        for (const s of active) {
          const v = sanitizeNumericValue(row?.[s]);
          if (v > maxVal) maxVal = v;
          if (v < minVal) minVal = v;
        }
      }
    }
    return computeNiceTicks(maxVal, 5, this.axisMinCfg(), this.axisMaxCfg(), minVal);
  });

  readonly barAxisScale = computed(() => {
    const rows = this.safeData();
    const primary = this.visibleSeries()[0];
    let maxVal = 0;
    let minVal = 0;
    if (primary) {
      for (const r of rows) {
        const v = sanitizeNumericValue(r?.[primary]);
        if (v > maxVal) maxVal = v;
        if (v < minVal) minVal = v;
      }
    } else {
      maxVal = 100;
    }
    return computeNiceTicks(maxVal, 5, this.axisMinCfg(), this.axisMaxCfg(), minVal);
  });

  private leftPadCartesian = computed(() => {
    const widestTickPx = Math.max(
      0,
      ...this.yScale().ticks.map((t) => measureTextWidthPx(this.fmtAxis(t), 11))
    );
    return Math.max(40, widestTickPx + 18);
  });

  readonly categoryAxisLayout = computed(() => {
    if (!this.isCartesianVertical()) {
      return { labels: [], extraBottomPx: 0 };
    }
    const left = this.leftPadCartesian();
    const plotW = Math.max(40, this.svgW() - left - 20);
    return layoutCategoryAxisLabels(this.safeData(), left, plotW, this.labelStrategy());
  });

  readonly pad = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const top = this.isValuesVisible() ? 28 : 18;

    if (this.isHorizontalCategory()) {
      const widestCat = Math.max(
        0,
        ...rows.map((r) => measureTextWidthPx(String(r?.category ?? ''), 12))
      );
      const primary = this.visibleSeries()[0];
      const widestValLabel = primary
        ? Math.max(
            44,
            ...rows.map((r) =>
              measureTextWidthPx(this.fmtPoint(sanitizeNumericValue(r?.[primary]), r, primary), 11)
            )
          )
        : 56;
      return {
        top,
        right: widestValLabel + 20,
        bottom: this.isGridVisible() ? 28 : 14,
        left: Math.max(48, widestCat + 18),
      };
    }

    if (!this.isCartesianVertical()) {
      return { top: 16, right: 16, bottom: 16, left: 16 };
    }

    return {
      top,
      right: 20,
      left: this.leftPadCartesian(),
      bottom: 26 + this.categoryAxisLayout().extraBottomPx,
    };
  });

  /** Legend items use index-prefixed keys on slice/stage charts so duplicate categories never collide */
  readonly legendItems = computed(() => {
    const t = this.config().type;
    const pal = this.palette();
    if (
      [
        'pie',
        'donut',
        'semi-pie',
        'variable-radius-pie',
        'funnel',
        'horizontal-funnel',
        'pyramid',
        'pictorial-stacked',
        'waffle',
        'treemap',
        'packed-circles',
        'polar-area',
        'venn',
      ].includes(t)
    ) {
      return this.safeData().map((r, rowIndex) => {
        const label = String(r?.category ?? '').replace(/\n/g, ' ');
        return {
          key: buildIndexedSliceKey(rowIndex, r?.category),
          label,
          rowIndex,
          color: pal[rowIndex % pal.length],
        };
      });
    }
    return this.allSeries().map((s, i) => ({
      key: s,
      label: s,
      rowIndex: undefined as number | undefined,
      color: pal[i % pal.length],
    }));
  });

  private resolveFill(colorIndex: number, color: string): string {
    if (this.config().usePatterns) {
      return `url(#${this.uid}-pat-${colorIndex % this.palette().length})`;
    }
    return color;
  }

  readonly groupedColumns = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    const all = this.allSeries();
    const pal = this.palette();
    const p = this.pad();
    const W = this.svgW();
    const H = this.svgH();

    const plotW = Math.max(40, W - p.left - p.right);
    const plotH = Math.max(40, H - p.top - p.bottom);
    const nCats = Math.max(1, rows.length);
    const step = plotW / nCats;

    const groupRatio = sanitizeNumericValue(cfg.bars?.groupWidthRatio ?? cfg.groupWidthRatio ?? 0.56) || 0.56;
    const gap = Math.max(0, sanitizeNumericValue(cfg.bars?.gap ?? cfg.barGap ?? 6));
    const maxBarW = Math.max(4, sanitizeNumericValue(cfg.bars?.maxWidth ?? cfg.maxBarWidth ?? 32));
    const minStub = this.minBarSizePx();
    const nSeries = Math.max(1, active.length);

    const availableGroupW = step * groupRatio;
    const rawBarW = (availableGroupW - gap * (nSeries - 1)) / nSeries;
    const barW = Math.max(4, Math.min(maxBarW, rawBarW));
    const actualGroupW = barW * nSeries + gap * (nSeries - 1);
    const scale = this.yScale();
    const span = Math.max(1e-9, scale.max - scale.min);
    const zeroBaselineY = this.yPos(Math.max(scale.min, Math.min(scale.max, 0)));

    const shapes: Array<{
      id: string;
      rowIndex: number;
      x: number;
      y: number;
      w: number;
      h: number;
      targetH: number;
      labelY: number;
      val: number;
      formatted: string;
      labelOpacity: number;
      category: string;
      row: TRow;
      series: string;
      color: string;
      fill: string;
    }> = [];

    let staggerIdx = 0;
    rows.forEach((row, rowIndex) => {
      const slotCenter = p.left + rowIndex * step + step / 2;
      const startX = slotCenter - actualGroupW / 2;
      active.forEach((s, si) => {
        const val = sanitizeNumericValue(row?.[s]);
        const clampedVal = Math.max(scale.min, Math.min(scale.max, val));
        const valY = this.yPos(clampedVal);
        const rawH = Math.abs(zeroBaselineY - valY);
        const targetH = rawH > 0 ? Math.max(minStub, rawH) : minStub;
        const prog = this.itemProgress(staggerIdx++);
        const h = targetH * prog;
        const isNegative = val < 0 && scale.min < 0;
        const y = isNegative ? zeroBaselineY : zeroBaselineY - h;
        const labelY = isNegative ? y + h + 13 : y - 6;

        const colorIdx = Math.max(0, all.indexOf(s));
        const color = pal[colorIdx % pal.length];
        shapes.push({
          id: `${rowIndex}-${s}`,
          rowIndex,
          x: startX + si * (barW + gap),
          y,
          w: barW,
          h,
          targetH,
          labelY,
          val,
          formatted: this.fmtPoint(val, row, s),
          labelOpacity: Math.min(1, prog * 1.25),
          category: String(row?.category ?? '').replace(/\n/g, ' '),
          row,
          series: s,
          color,
          fill: this.resolveFill(colorIdx, color),
        });
      });
    });
    return shapes;
  });

  readonly stackedColumns = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    const all = this.allSeries();
    const pal = this.palette();
    const p = this.pad();
    const W = this.svgW();
    const H = this.svgH();

    const plotW = Math.max(40, W - p.left - p.right);
    const plotH = Math.max(40, H - p.top - p.bottom);
    const step = plotW / Math.max(1, rows.length);
    const maxBarW = Math.max(6, sanitizeNumericValue(cfg.bars?.maxWidth ?? cfg.maxBarWidth ?? 44));
    const ratio = sanitizeNumericValue(cfg.bars?.groupWidthRatio ?? cfg.groupWidthRatio ?? 0.5) || 0.5;
    const barW = Math.max(6, Math.min(maxBarW, step * ratio));
    const scale = this.yScale();
    const span = Math.max(1e-9, scale.max - scale.min);

    const segs: Array<{
      id: string;
      rowIndex: number;
      x: number;
      y: number;
      w: number;
      h: number;
      val: number;
      formatted: string;
      category: string;
      row: TRow;
      series: string;
      color: string;
      fill: string;
    }> = [];

    rows.forEach((row, rowIndex) => {
      const prog = this.itemProgress(rowIndex);
      let runningBottom = H - p.bottom;
      const x = p.left + rowIndex * step + (step - barW) / 2;
      active.forEach((s) => {
        const val = sanitizeNumericValue(row?.[s]);
        const posVal = Math.max(0, val);
        const h = Math.max(0, (posVal / span) * plotH) * prog;
        runningBottom -= h;
        const colorIdx = Math.max(0, all.indexOf(s));
        const color = pal[colorIdx % pal.length];
        segs.push({
          id: `${rowIndex}-${s}`,
          rowIndex,
          x,
          y: runningBottom,
          w: barW,
          h,
          val,
          formatted: this.fmtPoint(val, row, s),
          category: String(row?.category ?? '').replace(/\n/g, ' '),
          row,
          series: s,
          color,
          fill: this.resolveFill(colorIdx, color),
        });
      });
    });
    return segs;
  });

  readonly stackedTotals = computed(() => {
    const rows = this.safeData();
    const active = this.visibleSeries();
    const p = this.pad();
    const H = this.svgH();
    const plotH = Math.max(40, H - p.top - p.bottom);
    const span = Math.max(1e-9, this.yScale().max - this.yScale().min);

    return rows.map((row, rowIndex) => {
      const prog = this.itemProgress(rowIndex);
      const total = active.reduce((acc, s) => acc + Math.max(0, sanitizeNumericValue(row?.[s])), 0);
      const targetH = Math.max(0, (total / span) * plotH);
      const h = targetH * prog;
      return {
        index: rowIndex,
        row,
        x: this.categoryCenterX(rowIndex),
        y: H - p.bottom - h,
        targetH,
        opacity: prog,
        total,
      };
    });
  });

  readonly lineSeriesShapes = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    const all = this.allSeries();
    const pal = this.palette();
    const scale = this.yScale();
    const baselineY = this.yPos(Math.max(scale.min, Math.min(scale.max, 0)));
    const maxPts = Math.max(4, sanitizeNumericValue(cfg.maxRenderPoints ?? 600) || 600);

    return active.map((s, si) => {
      const colorIdx = Math.max(0, all.indexOf(s));
      const color = pal[colorIdx % pal.length];
      const rawPoints = rows.map((row, rowIndex) => {
        const val = sanitizeNumericValue(row?.[s]);
        const prog = this.itemProgress(rowIndex);
        const targetY = this.yPos(val);
        const y = baselineY - (baselineY - targetY) * prog;
        return {
          id: `${rowIndex}-${s}`,
          rowIndex,
          category: String(row?.category ?? '').replace(/\n/g, ' '),
          row,
          val,
          formatted: this.fmtPoint(val, row, s),
          opacity: prog,
          x: this.categoryCenterX(rowIndex),
          y,
        };
      });
      const points = decimateSeriesPoints(rawPoints, maxPts);
      const linePath =
        cfg.type === 'step-line'
          ? buildStepLinePath(points)
          : buildLinePath(points, cfg.type === 'spline' ? true : cfg.smooth !== false);
      const areaPath =
        points.length > 0
          ? `${linePath} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`
          : '';
      return {
        trackId: `${si}-${s}`,
        series: s,
        color,
        fill: this.resolveFill(colorIdx, color),
        points,
        linePath,
        areaPath,
      };
    });
  });

  readonly comboShapes = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    const all = this.allSeries();
    const pal = this.palette();
    if (active.length === 0) return { bars: [], lines: [] };

    const barSeries = active[0];
    const lineKeys = active.slice(1);
    const p = this.pad();
    const W = this.svgW();
    const H = this.svgH();
    const plotW = Math.max(40, W - p.left - p.right);
    const step = plotW / Math.max(1, rows.length);
    const maxBarW = Math.max(6, sanitizeNumericValue(cfg.bars?.maxWidth ?? cfg.maxBarWidth ?? 40));
    const minStub = this.minBarSizePx();
    const ratio = sanitizeNumericValue(cfg.bars?.groupWidthRatio ?? cfg.groupWidthRatio ?? 0.45) || 0.45;
    const barW = Math.max(6, Math.min(maxBarW, step * ratio));
    const scale = this.yScale();
    const zeroBaselineY = this.yPos(Math.max(scale.min, Math.min(scale.max, 0)));
    const barColorIdx = Math.max(0, all.indexOf(barSeries));
    const barColor = pal[barColorIdx % pal.length];

    const bars = rows.map((row, rowIndex) => {
      const prog = this.itemProgress(rowIndex);
      const val = sanitizeNumericValue(row?.[barSeries]);
      const clampedVal = Math.max(scale.min, Math.min(scale.max, val));
      const rawH = Math.abs(zeroBaselineY - this.yPos(clampedVal));
      const targetH = rawH > 0 ? Math.max(minStub, rawH) : minStub;
      const h = targetH * prog;
      const isNegative = val < 0 && scale.min < 0;
      const y = isNegative ? zeroBaselineY : zeroBaselineY - h;
      return {
        id: `combo-bar-${rowIndex}-${barSeries}`,
        rowIndex,
        x: p.left + rowIndex * step + (step - barW) / 2,
        y,
        labelY: isNegative ? y + h + 13 : y - 6,
        w: barW,
        h,
        targetH,
        opacity: prog,
        val,
        formatted: this.fmtPoint(val, row, barSeries),
        category: String(row?.category ?? '').replace(/\n/g, ' '),
        row,
        series: barSeries,
        color: barColor,
        fill: this.resolveFill(barColorIdx, barColor),
      };
    });

    const lines = lineKeys.map((s, lIdx) => {
      const color = pal[Math.max(0, all.indexOf(s)) % pal.length];
      const points = rows.map((row, rowIndex) => {
        const prog = this.itemProgress(rowIndex);
        const val = sanitizeNumericValue(row?.[s]);
        const targetY = this.yPos(val);
        return {
          id: `combo-pt-${rowIndex}-${s}`,
          rowIndex,
          category: String(row?.category ?? '').replace(/\n/g, ' '),
          row,
          val,
          formatted: this.fmtPoint(val, row, s),
          x: this.categoryCenterX(rowIndex),
          y: zeroBaselineY - (zeroBaselineY - targetY) * prog,
        };
      });
      return {
        trackId: `combo-ln-${lIdx}-${s}`,
        series: s,
        color,
        points,
        linePath: buildLinePath(points, cfg.smooth !== false),
      };
    });

    return { bars, lines };
  });

  readonly horizontalBars = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const active = this.visibleSeries();
    const primary = active[0];
    if (!primary) return [];
    const pal = this.palette();
    const p = this.pad();
    const W = this.svgW();
    const H = this.svgH();

    const scale = this.barAxisScale();
    const zeroX = this.barXPos(Math.max(scale.min, Math.min(scale.max, 0)));
    const plotH = Math.max(40, H - p.top - p.bottom);
    const rowH = plotH / Math.max(1, rows.length);
    const maxBarW = Math.max(4, sanitizeNumericValue(cfg.bars?.maxWidth ?? cfg.maxBarWidth ?? 28));
    const minStub = this.minBarSizePx();
    const barH = Math.min(maxBarW, rowH * 0.64);

    return rows.map((row, rowIndex) => {
      const prog = this.itemProgress(rowIndex);
      const val = sanitizeNumericValue(row?.[primary]);
      const clampedVal = Math.max(scale.min, Math.min(scale.max, val));
      const valX = this.barXPos(clampedVal);
      const rawW = Math.abs(valX - zeroX);
      const targetW = rawW > 0 ? Math.max(minStub, rawW) : minStub;
      const w = targetW * prog;
      const isNegative = val < 0 && scale.min < 0;
      const x = isNegative ? zeroX - w : zeroX;
      const y = p.top + rowIndex * rowH + (rowH - barH) / 2;
      const color = pal[rowIndex % pal.length];
      return {
        id: `hbar-${rowIndex}-${primary}`,
        rowIndex,
        label: String(row?.category ?? '').replace(/\n/g, ' '),
        row,
        series: primary,
        val,
        formatted: this.fmtPoint(val, row, primary),
        labelOpacity: Math.min(1, prog * 1.25),
        x,
        y,
        labelY: y + barH / 2 + 4,
        w,
        h: barH,
        color,
        fill: this.resolveFill(rowIndex, color),
      };
    });
  });

  readonly specializedLayout = computed(() => {
    if (!this.isSpecializedMode()) {
      return { shapes: [], decorations: [] };
    }
    const cfg = this.config();
    const hidden = this.hiddenKeys();
    const t = cfg.type;
    const isRowFiltered = [
      'semi-pie',
      'variable-radius-pie',
      'horizontal-funnel',
      'pyramid',
      'pictorial-stacked',
      'waffle',
      'treemap',
      'packed-circles',
      'polar-area',
      'venn',
    ].includes(t);

    const rows = isRowFiltered
      ? this.safeData().filter((r, ri) => !hidden.has(buildIndexedSliceKey(ri, r?.category)))
      : this.safeData();

    return computeSpecializedChartLayout({
      cfg,
      rows,
      visibleSeries: this.visibleSeries(),
      allSeries: this.allSeries(),
      palette: this.palette(),
      svgW: this.svgW(),
      svgH: this.svgH(),
      pad: this.pad(),
      gridColor: this.theme().grid,
      textColor: this.theme().text,
      subtextColor: this.theme().subtext,
      bgColor: this.isFrameless() ? '#ffffff' : this.theme().bg,
      fmtPoint: (v, r, s) => this.fmtPoint(v, r, s),
      fmtAxis: (v) => this.fmtAxis(v),
      resolveFill: (ci, c) => this.resolveFill(ci, c),
      progressFn: (idx) => this.itemProgress(idx),
    });
  });

  readonly pieSlices = computed(() => {
    const cfg = this.config();
    const rows = this.safeData();
    const primary = this.allSeries()[0];
    if (!primary) return [];
    const pal = this.palette();
    const hidden = this.hiddenKeys();

    // Preserve original rowIndex across filtering so duplicate category names keep distinct colors & keys
    const indexedVisible = rows
      .map((row, rowIndex) => ({
        row,
        rowIndex,
        sliceKey: buildIndexedSliceKey(rowIndex, row?.category),
      }))
      .filter((entry) => !hidden.has(entry.sliceKey));

    const total =
      indexedVisible.reduce(
        (acc, entry) => acc + Math.max(0, sanitizeNumericValue(entry.row?.[primary])),
        0
      ) || 1;

    const cx = this.svgW() / 2;
    const cy = this.svgH() / 2;
    const horizontalRoom = Math.max(54, cx - 135);
    const verticalRoom = Math.max(54, cy - 28);
    const outerR = Math.min(horizontalRoom, verticalRoom);
    const cutout = Math.max(0, Math.min(85, sanitizeNumericValue(cfg.pie?.innerRadius ?? cfg.innerRadius ?? 58)));
    const innerR = cfg.type === 'donut' ? (outerR * cutout) / 100 : 0;
    const minPct = sanitizeNumericValue(cfg.pie?.labelMinPercent ?? cfg.labelMinPercent ?? 3);

    let runningAngle = 0;
    const rawSlices = indexedVisible.map((entry, visibleIdx) => {
      const { row, rowIndex } = entry;
      const val = Math.max(0, sanitizeNumericValue(row?.[primary]));
      const pct = (val / total) * 100;
      const sweep = (val / total) * 360;
      const start = runningAngle;
      const end = runningAngle + sweep;
      runningAngle = end;
      const midAngle = start + sweep / 2;
      const color = pal[rowIndex % pal.length];
      const prog = this.itemProgress(visibleIdx);
      const animEnd = start + sweep * prog;
      const hoverScale = cfg.pie?.hoverScale ?? cfg.pieHoverScale ?? 1.06;
      const hoverOffset = cfg.pie?.hoverOffset ?? cfg.pieHoverOffset ?? 0;
      const hoverTransform = computePieSliceHoverTransform(cx, cy, midAngle, hoverScale, hoverOffset);
      const focusPt = polarToCartesian(cx, cy, (outerR + innerR) / 2, midAngle);
      const pctStr = pct.toFixed(1);

      return {
        rowIndex,
        visibleIdx,
        category: String(row?.category ?? '').replace(/\n/g, ' '),
        row,
        val,
        pct,
        pctStr,
        tooltipSeriesLabel: `${pctStr}%`,
        formatted: this.fmtPoint(val, row, primary),
        midAngle,
        path: describeArcSlice(cx, cy, outerR, innerR, start, animEnd),
        hoverTransform,
        focusX: focusPt.x,
        focusY: focusPt.y,
        labelOpacity: prog,
        color,
        fill: this.resolveFill(rowIndex, color),
      };
    });

    const resolvedLabels = layoutPieLabels(
      rawSlices.map((s, idx) => ({
        index: idx,
        category: s.category,
        pct: s.pct,
        midAngle: s.midAngle,
      })),
      cx,
      cy,
      outerR,
      this.svgW(),
      this.svgH(),
      minPct
    );

    return rawSlices.map((s, idx) => ({
      ...s,
      label: resolvedLabels[idx],
    }));
  });

  readonly pieTotal = computed(() => {
    const primary = this.allSeries()[0];
    if (!primary) return 0;
    const hidden = this.hiddenKeys();
    return this.safeData().reduce((acc, row, rowIndex) => {
      if (hidden.has(buildIndexedSliceKey(rowIndex, row?.category))) return acc;
      return acc + Math.max(0, sanitizeNumericValue(row?.[primary]));
    }, 0);
  });

  readonly donutCenterContent = computed<null | { title?: string; value: string }>(() => {
    const cfg = this.config();
    if (cfg.type !== 'donut') return null;

    const opt = cfg.pie?.centerLabel ?? cfg.centerLabel ?? true;
    if (opt === false) return null;

    const total = this.pieTotal();
    const formattedTotal = this.fmtAxis(total);

    if (opt === true) {
      return { title: 'Total', value: formattedTotal };
    }

    const resolved = typeof opt === 'function' ? opt(total, formattedTotal) : opt;
    if (!resolved) return null;

    if (typeof resolved === 'string') {
      const lines = resolved.split(/\r?\n/);
      if (lines.length >= 2) {
        return { title: lines[0], value: lines.slice(1).join(' ') };
      }
      return { value: lines[0] };
    }

    if (typeof resolved === 'object' && 'value' in resolved) {
      return resolved.value ? resolved : null;
    }

    return null;
  });

  readonly gaugeShapes = computed(() => {
    const rows = this.safeData();
    const keys = this.allSeries();
    const firstRow = (rows[0] ?? { category: 'KPI' }) as TRow;
    const val = Math.max(0, sanitizeNumericValue(firstRow?.[keys[0]]));
    const maxCandidate = sanitizeNumericValue(
      this.axisMaxCfg() ?? (keys[1] ? firstRow?.[keys[1]] : 100)
    );
    const max = maxCandidate > val ? maxCandidate : Math.max(100, val * 1.25);
    const prog = this.itemProgress(0);
    const ratio = Math.min(1, Math.max(0, val / (max || 100))) * prog;
    const cx = this.svgW() / 2;
    const cy = this.svgH() * 0.72;
    const outerR = Math.max(50, Math.min(cx - 40, cy - 24));
    const innerR = outerR * 0.67;
    return {
      row: firstRow,
      label: String(firstRow?.category ?? '').replace(/\n/g, ' '),
      cy,
      anchorX: cx,
      anchorY: cy - outerR * 0.7,
      value: val,
      displayValue: Number((val * prog).toFixed(2)),
      max,
      pct: Math.round(ratio * 100),
      trackPath: describeArcSlice(cx, cy, outerR, innerR, -90, 90),
      valuePath: describeArcSlice(cx, cy, outerR, innerR, -90, -90 + ratio * 180),
    };
  });

  readonly radarShapes = computed(() => {
    const cats = this.safeData();
    const n = Math.max(3, cats.length);
    const cx = this.svgW() / 2;
    const cy = this.svgH() / 2;
    const radius = Math.max(50, Math.min(cx, cy) - 42);
    const maxY = Math.max(1, this.yScale().max);
    const pal = this.palette();
    const all = this.allSeries();

    const rings = [0.25, 0.5, 0.75, 1].map((level) =>
      cats
        .map((_, idx) => {
          const p = polarToCartesian(cx, cy, radius * level, (idx * 360) / n);
          return `${p.x},${p.y}`;
        })
        .join(' ')
    );

    const axes = cats.map((row, idx) => {
      const end = polarToCartesian(cx, cy, radius, (idx * 360) / n);
      const lbl = polarToCartesian(cx, cy, radius + 20, (idx * 360) / n);
      return {
        index: idx,
        label: String(row?.category ?? '').replace(/\n/g, ' '),
        x: end.x,
        y: end.y,
        lx: lbl.x,
        ly: lbl.y,
      };
    });

    const polygons = this.visibleSeries().map((s, si) => {
      const prog = this.itemProgress(si);
      const color = pal[Math.max(0, all.indexOf(s)) % pal.length];
      const dots = cats.map((row, rowIndex) => {
        const val = Math.max(0, sanitizeNumericValue(row?.[s]));
        const r = Math.min(1, val / maxY) * radius * prog;
        const p = polarToCartesian(cx, cy, r, (rowIndex * 360) / n);
        return {
          id: `radar-${rowIndex}-${s}`,
          rowIndex,
          category: String(row?.category ?? '').replace(/\n/g, ' '),
          row,
          val,
          formatted: this.fmtPoint(val, row, s),
          x: p.x,
          y: p.y,
        };
      });
      return {
        trackId: `radar-poly-${si}-${s}`,
        series: s,
        color,
        dots,
        pointsStr: dots.map((d) => `${d.x},${d.y}`).join(' '),
      };
    });

    return { rings, axes, polygons };
  });

  readonly funnelStages = computed(() => {
    const rows = this.safeData();
    const primary = this.allSeries()[0];
    if (!primary) return [];
    const pal = this.palette();
    const hidden = this.hiddenKeys();

    const indexedVisible = rows
      .map((row, rowIndex) => ({
        row,
        rowIndex,
        sliceKey: buildIndexedSliceKey(rowIndex, row?.category),
      }))
      .filter((entry) => !hidden.has(entry.sliceKey));

    if (indexedVisible.length === 0) return [];

    const cx = this.svgW() / 2;
    const H = this.svgH();
    const maxVal = Math.max(
      1,
      ...indexedVisible.map((e) => Math.max(0, sanitizeNumericValue(e.row?.[primary])))
    );
    const maxW = Math.min(520, this.svgW() * 0.72);
    const topStart = 20;
    const availH = Math.max(120, H - 40);
    const stageH = availH / indexedVisible.length - 6;

    return indexedVisible.map((entry, i) => {
      const { row, rowIndex } = entry;
      const prog = this.itemProgress(i);
      const val = Math.max(0, sanitizeNumericValue(row?.[primary]));
      const nextVal =
        i + 1 < indexedVisible.length
          ? Math.max(0, sanitizeNumericValue(indexedVisible[i + 1].row?.[primary]))
          : val * 0.75;
      const wTop = Math.max(90, (val / maxVal) * maxW) * prog;
      const wBot = Math.max(70, (nextVal / maxVal) * maxW) * prog;
      const y1 = topStart + i * (stageH + 6);
      const y2 = y1 + stageH;
      const color = pal[rowIndex % pal.length];
      const pct = Math.round((val / maxVal) * 100);
      return {
        rowIndex,
        row,
        category: String(row?.category ?? '').replace(/\n/g, ' '),
        val,
        formatted: this.fmtPoint(val, row, primary),
        pct,
        tooltipSeriesLabel: `${pct}% conversion`,
        points: `${cx - wTop / 2},${y1} ${cx + wTop / 2},${y1} ${cx + wBot / 2},${y2} ${cx - wBot / 2},${y2}`,
        textY: y1 + stageH / 2 + 5,
        anchorX: cx,
        anchorY: y1 + stageH / 3,
        color,
        fill: this.resolveFill(rowIndex, color),
      };
    });
  });

  /** O(1) lookup map used by outside-zone delegated pointer & focus handlers */
  private readonly targetLookup = computed<Map<string, DelegatedTargetMeta>>(() => {
    const map = new Map<string, DelegatedTargetMeta>();
    const type = this.config().type;

    if (type === 'column') {
      for (const c of this.groupedColumns()) {
        map.set(`${c.rowIndex}::${c.series}`, {
          rowIndex: c.rowIndex,
          series: c.series,
          value: c.val,
          color: c.color,
          anchorX: c.x + c.w / 2,
          anchorY: c.y,
        });
      }
    } else if (type === 'stacked-column') {
      for (const s of this.stackedColumns()) {
        map.set(`${s.rowIndex}::${s.series}`, {
          rowIndex: s.rowIndex,
          series: s.series,
          value: s.val,
          color: s.color,
          anchorX: s.x + s.w / 2,
          anchorY: s.y,
        });
      }
    } else if (type === 'line' || type === 'spline' || type === 'step-line' || type === 'area' || type === 'scatter') {
      for (const ln of this.lineSeriesShapes()) {
        for (const pt of ln.points) {
          map.set(`${pt.rowIndex}::${ln.series}`, {
            rowIndex: pt.rowIndex,
            series: ln.series,
            value: pt.val,
            color: ln.color,
            anchorX: pt.x,
            anchorY: pt.y,
          });
        }
      }
    } else if (type === 'combo') {
      for (const b of this.comboShapes().bars) {
        map.set(`${b.rowIndex}::${b.series}`, {
          rowIndex: b.rowIndex,
          series: b.series,
          value: b.val,
          color: b.color,
          anchorX: b.x + b.w / 2,
          anchorY: b.y,
        });
      }
      for (const ln of this.comboShapes().lines) {
        for (const pt of ln.points) {
          map.set(`${pt.rowIndex}::${ln.series}`, {
            rowIndex: pt.rowIndex,
            series: ln.series,
            value: pt.val,
            color: ln.color,
            anchorX: pt.x,
            anchorY: pt.y,
          });
        }
      }
    } else if (type === 'bar') {
      for (const b of this.horizontalBars()) {
        map.set(`${b.rowIndex}::${b.series}`, {
          rowIndex: b.rowIndex,
          series: b.series,
          value: b.val,
          color: b.color,
          anchorX: b.x + b.w,
          anchorY: b.y + b.h / 2,
        });
      }
    } else if (type === 'pie' || type === 'donut') {
      for (const sl of this.pieSlices()) {
        map.set(`${sl.rowIndex}::${sl.tooltipSeriesLabel}`, {
          rowIndex: sl.rowIndex,
          series: sl.tooltipSeriesLabel,
          value: sl.val,
          color: sl.color,
          anchorX: sl.focusX,
          anchorY: sl.focusY,
        });
      }
    } else if (type === 'gauge') {
      const g = this.gaugeShapes();
      map.set(`0::Score`, {
        rowIndex: 0,
        series: 'Score',
        value: g.value,
        color: this.palette()[0],
        anchorX: g.anchorX,
        anchorY: g.anchorY,
      });
    } else if (type === 'radar') {
      for (const poly of this.radarShapes().polygons) {
        for (const pt of poly.dots) {
          map.set(`${pt.rowIndex}::${poly.series}`, {
            rowIndex: pt.rowIndex,
            series: poly.series,
            value: pt.val,
            color: poly.color,
            anchorX: pt.x,
            anchorY: pt.y,
          });
        }
      }
    } else if (type === 'funnel') {
      for (const st of this.funnelStages()) {
        map.set(`${st.rowIndex}::${st.tooltipSeriesLabel}`, {
          rowIndex: st.rowIndex,
          series: st.tooltipSeriesLabel,
          value: st.val,
          color: st.color,
          anchorX: st.anchorX,
          anchorY: st.anchorY,
        });
      }
    } else if (this.isSpecializedMode()) {
      for (const sh of this.specializedLayout().shapes) {
        map.set(`${sh.rowIndex}::${sh.series}`, {
          rowIndex: sh.rowIndex,
          series: sh.series,
          value: sh.val,
          color: sh.color,
          anchorX: sh.anchorX,
          anchorY: sh.anchorY,
        });
      }
    }

    return map;
  });

  yPos(val: number): number {
    const p = this.pad();
    const H = this.svgH();
    const plotH = Math.max(40, H - p.top - p.bottom);
    const scale = this.yScale();
    const span = Math.max(1e-9, scale.max - scale.min);
    const safeVal = sanitizeNumericValue(val);
    return H - p.bottom - ((safeVal - scale.min) / span) * plotH;
  }

  barXPos(val: number): number {
    const p = this.pad();
    const plotW = Math.max(40, this.svgW() - p.left - p.right);
    const scale = this.barAxisScale();
    const span = Math.max(1e-9, scale.max - scale.min);
    const safeVal = sanitizeNumericValue(val);
    return p.left + ((safeVal - scale.min) / span) * plotW;
  }

  categoryCenterX(index: number): number {
    const p = this.pad();
    const plotW = Math.max(40, this.svgW() - p.left - p.right);
    const step = plotW / Math.max(1, this.safeData().length);
    return p.left + index * step + step / 2;
  }

  private resolveFormatter() {
    return this.config().labels?.formatter ?? this.config().valueFormatter;
  }

  fmtAxis(val: number): string {
    const safeVal = sanitizeNumericValue(val);
    const customFn = this.resolveFormatter();
    if (customFn) return customFn(safeVal);
    const cfg = this.config();
    return formatChartValue(safeVal, {
      prefix: cfg.prefix ?? '',
      suffix: cfg.suffix ?? '',
      compact: !!(cfg.axis?.compact ?? cfg.compact),
      compactDecimals: cfg.axis?.compactDecimals ?? cfg.compactDecimals,
    });
  }

  fmtPoint(val: number, row?: TRow, series?: string): string {
    const safeVal = sanitizeNumericValue(val);
    const customFn = this.resolveFormatter();
    if (customFn) return customFn(safeVal, row, series);
    const cfg = this.config();
    return formatChartValue(safeVal, {
      prefix: cfg.prefix ?? '',
      suffix: cfg.suffix ?? '',
      compact: !!(cfg.axis?.compact ?? cfg.compact),
      compactDecimals: cfg.axis?.compactDecimals ?? cfg.compactDecimals,
    });
  }

  shouldShowValueLabel(val: number, barHeightPx: number): boolean {
    if (!this.isValuesVisible()) return false;
    const safeVal = sanitizeNumericValue(val);
    if (this.isHideZero() && safeVal === 0) return false;
    const minVal = this.config().labels?.minValue ?? this.config().minLabelValue;
    if (minVal !== undefined && safeVal < minVal) return false;
    if (this.isHideZero() && barHeightPx < 8 && this.minBarSizePx() === 0) return false;
    return true;
  }

  isHidden(key: string): boolean {
    return this.hiddenKeys().has(key);
  }

  toggleLegendItem(item: { key: string; label: string; rowIndex?: number }): void {
    const next = new Set(this.hiddenKeys());
    const nowVisible = next.has(item.key);
    if (nowVisible) next.delete(item.key);
    else next.add(item.key);
    this.hiddenKeys.set(next);
    this.seriesToggle.emit({
      series: item.key,
      label: item.label,
      rowIndex: item.rowIndex,
      visible: nowVisible,
      visibleSeries: this.visibleSeries(),
    });
  }

  toggleSeries(key: string): void {
    this.toggleLegendItem({ key, label: key });
  }

  private emitPointClickFromMeta(meta: DelegatedTargetMeta): void {
    const rows = this.safeData();
    const row = rows[meta.rowIndex];
    if (!row) return;
    const clickSeries =
      this.config().type === 'pie' || this.config().type === 'donut' || this.config().type === 'funnel'
        ? String(row.category ?? '')
        : meta.series;
    this.pointClick.emit({
      row,
      category: String(row.category ?? ''),
      series: clickSeries,
      value: meta.value,
      formattedValue: this.fmtPoint(meta.value, row, meta.series),
      index: meta.rowIndex,
      color: meta.color,
    });
  }

  private updateTooltipContentAndEmit(targetKey: string, meta: DelegatedTargetMeta): void {
    const rows = this.safeData();
    const row = rows[meta.rowIndex];
    if (!row) return;

    const cfg = this.config();
    const tOpts = cfg.tooltip;
    const th = this.theme();
    const colorMode = tOpts?.colorMode ?? cfg.tooltipColorMode ?? 'theme';

    const defaultFormatted = this.fmtPoint(meta.value, row, meta.series);
    const cleanTitle = getCategoryLabelLines(row)[0] || String(row.category ?? '');
    const isSliceChart = cfg.type === 'pie' || cfg.type === 'donut' || cfg.type === 'funnel';

    const formatter = cfg.tooltipFormatter;
    let customLines: string[] | null = null;
    let title = cleanTitle;
    let subtitle: string | undefined = isSliceChart ? undefined : meta.series;
    let label = isSliceChart ? 'Share' : 'Value';
    let formattedValue = defaultFormatted;
    const extraLines: Array<string | TooltipKeyValueRow> = [];
    let fmtBg: string | undefined;
    let fmtText: string | undefined;
    let fmtBorder: string | undefined;

    if (formatter) {
      const res = formatter(row, meta.series, meta.value, defaultFormatted);
      if (typeof res === 'string') {
        customLines = res.split(/\r?\n/);
      } else if (Array.isArray(res)) {
        customLines = res;
      } else if (res && typeof res === 'object') {
        if (res.title !== undefined) title = res.title;
        if (res.subtitle !== undefined) subtitle = res.subtitle;
        if (res.label !== undefined) label = res.label;
        if (res.value !== undefined) formattedValue = res.value;
        if (res.extraLines) extraLines.push(...res.extraLines);
        fmtBg = res.background;
        fmtText = res.textColor;
        fmtBorder = res.borderColor;
      }
    } else {
      label = meta.series;
      subtitle = undefined;
      if (row.meta && typeof row.meta === 'object' && meta.series in row.meta) {
        const m = (row.meta as Record<string, unknown>)[meta.series];
        if (typeof m === 'string' || typeof m === 'number') {
          extraLines.push(String(m));
        } else if (m && typeof m === 'object' && m !== null && 'count' in m) {
          extraLines.push({
            label: 'Opportunities',
            value: String((m as Record<string, unknown>)['count']),
          });
        }
      }
    }

    // Precedence: formatter override > tooltip.* fixed option > colorMode ('item' vs 'theme')
    const baseBg =
      fmtBg ??
      tOpts?.background ??
      (colorMode === 'item' ? meta.color : th.tooltipBg);

    const resolvedBg = applyColorOpacity(baseBg, tOpts?.opacity);

    const hasCustomOrItemBg = !!(fmtBg || tOpts?.background || colorMode === 'item');
    const resolvedText =
      fmtText ??
      tOpts?.textColor ??
      (hasCustomOrItemBg ? getReadableTextColor(baseBg, th.tooltipText) : th.tooltipText);

    const resolvedBorder =
      fmtBorder ??
      tOpts?.borderColor ??
      (fmtBg || tOpts?.background || colorMode === 'item' ? resolvedBg : th.tooltipBorder);

    const showSwatch = tOpts?.showSwatch ?? (colorMode === 'theme');

    this.hoveredRowIndex.set(meta.rowIndex);
    this.tooltip.set({
      visible: true,
      targetKey,
      title,
      subtitle,
      seriesName: label,
      formattedValue,
      extraLines,
      customLines,
      color: meta.color,
      background: resolvedBg,
      textColor: resolvedText,
      borderColor: resolvedBorder,
      showSwatch,
    });

    this.pointHover.emit({
      row,
      category: String(row.category ?? ''),
      series: meta.series,
      value: meta.value,
      formattedValue,
      index: meta.rowIndex,
      color: meta.color,
    });
  }

  downloadPng(filename = 'vectra-chart@2x.png'): void {
    const svg = this.svgRef()?.nativeElement;
    if (svg) exportSvgElementAsPng(svg, this.theme().bg, filename);
  }

  downloadSvg(filename = 'vectra-chart.svg'): void {
    const svg = this.svgRef()?.nativeElement;
    if (svg) exportSvgElementAsSvg(svg, filename);
  }
}

/** Backward-compatible class alias */
export { VectraChartViewerComponent as OpenChartViewerComponent };
