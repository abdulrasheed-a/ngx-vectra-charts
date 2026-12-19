import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CHART_THEMES,
  ChartThemeKey,
  getPalette,
  sanitizeNumericValue,
  truncateSvgLabel,
} from 'ngx-vectra-charts';

export interface GanttTaskItem {
  id: string;
  name: string;
  /** Numeric day/week offset or ISO date string ('2026-11-01') */
  start: number | string;
  end: number | string;
  /** Completion percentage 0..100 */
  progress?: number;
  /** Task IDs that must finish before this task starts */
  dependencies?: string[];
  milestone?: boolean;
  assignee?: string;
  color?: string;
}

export interface GanttChartConfig {
  title?: string;
  subtitle?: string;
  theme?: ChartThemeKey;
  palette?: string;
  height?: number;
  frameless?: boolean;
  tasks: GanttTaskItem[];
}

function parseGanttTime(val: number | string): number {
  if (typeof val === 'number') return sanitizeNumericValue(val);
  const ts = Date.parse(val);
  return Number.isFinite(ts) ? ts / 86_400_000 : sanitizeNumericValue(val);
}

@Component({
  selector: 'oc-gantt-chart',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="oc-gantt-card"
      [class.oc-frameless]="config().frameless"
      [style.background]="config().frameless ? 'transparent' : theme().bg"
      [style.color]="theme().text"
      [style.borderColor]="config().frameless ? 'transparent' : theme().border"
    >
      @if (config().title || config().subtitle) {
        <div class="oc-gantt-header">
          @if (config().title) {
            <h3 class="oc-gantt-title">{{ config().title }}</h3>
          }
          @if (config().subtitle) {
            <p class="oc-gantt-sub" [style.color]="theme().subtext">{{ config().subtitle }}</p>
          }
        </div>
      }

      <svg
        role="img"
        [attr.aria-label]="config().title || 'Project Gantt Schedule'"
        [attr.viewBox]="'0 0 ' + svgW + ' ' + svgH()"
        class="oc-gantt-svg"
      >
        <!-- Vertical Time Grid -->
        @for (tk of timeTicks(); track $index) {
          <line
            [attr.x1]="tk.x"
            [attr.x2]="tk.x"
            [attr.y1]="padTop"
            [attr.y2]="svgH() - 24"
            [attr.stroke]="theme().grid"
            stroke-dasharray="3 3"
          />
          <text
            [attr.x]="tk.x"
            [attr.y]="svgH() - 8"
            text-anchor="middle"
            font-size="10.5"
            [attr.fill]="theme().subtext"
          >{{ tk.label }}</text>
        }

        <!-- Dependency Connector Arrows -->
        @for (dep of dependencyPaths(); track $index) {
          <path
            [attr.d]="dep"
            fill="none"
            [attr.stroke]="theme().subtext"
            stroke-width="1.5"
            opacity="0.75"
          />
        }

        <!-- Task Rows, Progress Fill & Milestones -->
        @for (bar of plottedTasks(); track bar.task.id) {
          <text
            [attr.x]="padLeft - 12"
            [attr.y]="bar.cy + 4"
            text-anchor="end"
            font-size="11.5"
            font-weight="600"
            [attr.fill]="theme().text"
          >{{ bar.label }}</text>

          @if (bar.task.milestone) {
            <polygon
              tabindex="0"
              [attr.points]="bar.diamondPoints"
              [attr.fill]="bar.color"
              class="oc-gantt-shape"
              (click)="taskClick.emit(bar.task)"
            />
          } @else {
            <!-- Full Task Span Track -->
            <rect
              tabindex="0"
              [attr.x]="bar.x"
              [attr.y]="bar.y"
              [attr.width]="bar.w"
              [attr.height]="bar.h"
              [attr.fill]="bar.color"
              fill-opacity="0.28"
              rx="5"
              class="oc-gantt-shape"
              (click)="taskClick.emit(bar.task)"
            />
            <!-- Completed Progress Fill -->
            @if (bar.progW > 0) {
              <rect
                [attr.x]="bar.x"
                [attr.y]="bar.y"
                [attr.width]="bar.progW"
                [attr.height]="bar.h"
                [attr.fill]="bar.color"
                rx="5"
                pointer-events="none"
              />
            }
            <text
              [attr.x]="bar.x + bar.w + 6"
              [attr.y]="bar.cy + 4"
              font-size="10.5"
              font-weight="600"
              [attr.fill]="theme().subtext"
            >{{ bar.progressPct }}%</text>
          }
        }
      </svg>
    </div>
  `,
  styles: [
    `
      :host { display: block; width: 100%; font-family: Inter, system-ui, sans-serif; }
      .oc-gantt-card { border: 1px solid; border-radius: 14px; padding: 16px 18px; box-sizing: border-box; }
      .oc-gantt-card.oc-frameless { border: none; padding: 0; border-radius: 0; }
      .oc-gantt-header { margin-bottom: 10px; }
      .oc-gantt-title { margin: 0; font-size: 16px; font-weight: 700; }
      .oc-gantt-sub { margin: 2px 0 0; font-size: 12px; }
      .oc-gantt-svg { width: 100%; height: auto; display: block; }
      .oc-gantt-shape { cursor: pointer; transition: opacity 0.15s ease; }
      .oc-gantt-shape:hover { opacity: 0.85; }
    `,
  ],
})
export class VectraGanttChartComponent {
  readonly config = input.required<GanttChartConfig>();
  readonly taskClick = output<GanttTaskItem>();

  readonly svgW = 780;
  readonly padLeft = 155;
  readonly padRight = 48;
  readonly padTop = 14;

  readonly theme = computed(() => CHART_THEMES[this.config().theme ?? 'slate-dark'] ?? CHART_THEMES['slate-dark']);
  readonly palette = computed(() => getPalette(this.config().palette));
  readonly svgH = computed(() => {
    const explicit = this.config().height;
    if (explicit) return Math.max(180, sanitizeNumericValue(explicit));
    return Math.max(220, (this.config().tasks?.length ?? 4) * 42 + 48);
  });

  private bounds = computed(() => {
    const tasks = this.config().tasks ?? [];
    if (!tasks.length) return { min: 0, max: 30, isDate: false };
    const isDate = typeof tasks[0].start === 'string' && tasks[0].start.includes('-');
    const starts = tasks.map((t) => parseGanttTime(t.start));
    const ends = tasks.map((t) => parseGanttTime(t.end));
    const min = Math.min(...starts);
    const max = Math.max(min + 1, ...ends);
    return { min, max, isDate };
  });

  readonly timeTicks = computed(() => {
    const { min, max, isDate } = this.bounds();
    const plotW = this.svgW - this.padLeft - this.padRight;
    return Array.from({ length: 6 }, (_, i) => {
      const frac = i / 5;
      const tVal = min + frac * (max - min);
      const label = isDate
        ? new Date(tVal * 86_400_000).toISOString().slice(5, 10)
        : `D${Math.round(tVal)}`;
      return { x: this.padLeft + frac * plotW, label };
    });
  });

  readonly plottedTasks = computed(() => {
    const tasks = this.config().tasks ?? [];
    if (!tasks.length) return [];
    const { min, max } = this.bounds();
    const span = Math.max(1e-6, max - min);
    const plotW = this.svgW - this.padLeft - this.padRight;
    const availH = this.svgH() - this.padTop - 28;
    const rowH = availH / tasks.length;
    const barH = Math.min(22, rowH * 0.58);
    const pal = this.palette();

    return tasks.map((task, idx) => {
      const s = parseGanttTime(task.start);
      const e = Math.max(s, parseGanttTime(task.end));
      const x = this.padLeft + ((s - min) / span) * plotW;
      const w = Math.max(6, ((e - s) / span) * plotW);
      const cy = this.padTop + idx * rowH + rowH / 2;
      const y = cy - barH / 2;
      const pct = Math.max(0, Math.min(100, sanitizeNumericValue(task.progress ?? 100)));
      const color = task.color ?? pal[idx % pal.length];
      const rDia = 8;
      return {
        task,
        label: truncateSvgLabel(task.name, this.padLeft - 20, 11.5),
        x,
        y,
        w,
        h: barH,
        cy,
        progW: (w * pct) / 100,
        progressPct: Math.round(pct),
        color,
        diamondPoints: `${x},${cy - rDia} ${x + rDia},${cy} ${x},${cy + rDia} ${x - rDia},${cy}`,
      };
    });
  });

  readonly dependencyPaths = computed(() => {
    const plotted = this.plottedTasks();
    const byId = new Map(plotted.map((p) => [p.task.id, p]));
    const paths: string[] = [];

    for (const target of plotted) {
      for (const depId of target.task.dependencies ?? []) {
        const src = byId.get(depId);
        if (!src) continue;
        const x1 = src.task.milestone ? src.x + 8 : src.x + src.w;
        const y1 = src.cy;
        const x2 = target.task.milestone ? target.x - 8 : target.x;
        const y2 = target.cy;
        const midX = x1 + 10;
        paths.push(
          `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2} M ${x2 - 4} ${y2 - 3} L ${x2} ${y2} L ${x2 - 4} ${y2 + 3}`
        );
      }
    }
    return paths;
  });
}

/** Backward-compatible class alias */
export { VectraGanttChartComponent as OpenGanttChartComponent };
