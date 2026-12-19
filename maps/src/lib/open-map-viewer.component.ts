import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CHART_THEMES,
  ChartThemeKey,
  formatChartValue,
  getPalette,
  sanitizeNumericValue,
} from 'ngx-vectra-charts';

export type MapMode = 'choropleth' | 'orthographic-globe' | 'bubble-pins' | 'pixel-map' | 'honeycomb-tile' | 'route-lines';

export interface MapRegionDatum {
  /** ISO region/continent/country code (e.g. 'NA', 'SA', 'EU', 'AF', 'AS', 'OC' or custom id) */
  id: string;
  name: string;
  value: number;
  lat?: number;
  lon?: number;
  /** Optional custom SVG path override for custom GeoJSON regions */
  path?: string;
}

export interface MapRouteLine {
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
  label?: string;
}

export interface MapChartConfig {
  mode?: MapMode;
  title?: string;
  subtitle?: string;
  theme?: ChartThemeKey;
  palette?: string;
  colors?: readonly string[];
  prefix?: string;
  suffix?: string;
  compact?: boolean;
  height?: number;
  frameless?: boolean;
  /** Center longitude rotation for 'orthographic-globe' (-180..180, default 10) */
  globeRotationLon?: number;
  globeRotationLat?: number;
  routes?: MapRouteLine[];
  data: MapRegionDatum[];
}

export interface MapRegionClickEvent {
  region: MapRegionDatum;
  formattedValue: string;
}

/** Built-in simplified world continent/macro-region lon/lat polygons for zero-bundle-bloat world maps */
const WORLD_MACRO_REGIONS: ReadonlyArray<{
  id: string;
  name: string;
  centerLat: number;
  centerLon: number;
  coords: ReadonlyArray<[number, number]>;
}> = Object.freeze([
  {
    id: 'NA',
    name: 'North America',
    centerLat: 44,
    centerLon: -100,
    coords: [[-165, 68], [-130, 70], [-75, 66], [-55, 48], [-80, 25], [-98, 16], [-118, 32], [-140, 58]],
  },
  {
    id: 'SA',
    name: 'South America',
    centerLat: -16,
    centerLon: -60,
    coords: [[-80, 10], [-50, 4], [-35, -8], [-42, -24], [-68, -54], [-75, -42], [-72, -18], [-81, -4]],
  },
  {
    id: 'EU',
    name: 'Europe',
    centerLat: 51,
    centerLon: 15,
    coords: [[-10, 36], [12, 38], [32, 42], [48, 56], [42, 68], [14, 70], [-6, 58], [-10, 44]],
  },
  {
    id: 'AF',
    name: 'Africa',
    centerLat: 6,
    centerLon: 20,
    coords: [[-17, 16], [-6, 35], [12, 34], [34, 30], [50, 12], [40, -16], [20, -34], [12, -18], [-8, 5]],
  },
  {
    id: 'AS',
    name: 'Asia',
    centerLat: 38,
    centerLon: 92,
    coords: [[34, 34], [48, 56], [85, 72], [145, 66], [142, 36], [120, 20], [102, 4], [76, 8], [56, 22]],
  },
  {
    id: 'OC',
    name: 'Oceania',
    centerLat: -25,
    centerLon: 135,
    coords: [[114, -22], [132, -12], [150, -18], [153, -30], [142, -38], [116, -34]],
  },
]);

/** Projects (lon, lat) in equirectangular or orthographic 3D globe coordinates */
export function projectGeoPoint(
  lon: number,
  lat: number,
  width: number,
  height: number,
  orthographic = false,
  rotLon = 10,
  rotLat = 15
): { x: number; y: number; visible: boolean } {
  const sLon = sanitizeNumericValue(lon);
  const sLat = sanitizeNumericValue(lat);

  if (!orthographic) {
    const x = ((sLon + 180) / 360) * (width - 40) + 20;
    const y = ((90 - sLat) / 180) * (height - 32) + 16;
    return { x, y, visible: true };
  }

  const r = Math.min(width, height) * 0.43;
  const cx = width / 2;
  const cy = height / 2;
  const lam = ((sLon - rotLon) * Math.PI) / 180;
  const phi = (sLat * Math.PI) / 180;
  const phi0 = (rotLat * Math.PI) / 180;

  const cosC = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
  const x = cx + r * Math.cos(phi) * Math.sin(lam);
  const y = cy - r * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam));
  return { x, y, visible: cosC >= -0.05 };
}

@Component({
  selector: 'oc-map-viewer',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="oc-map-card"
      [class.oc-frameless]="config().frameless"
      [style.background]="config().frameless ? 'transparent' : theme().bg"
      [style.color]="theme().text"
      [style.borderColor]="config().frameless ? 'transparent' : theme().border"
    >
      @if (config().title || config().subtitle) {
        <div class="oc-map-header">
          <div>
            @if (config().title) {
              <h3 class="oc-map-title">{{ config().title }}</h3>
            }
            @if (config().subtitle) {
              <p class="oc-map-sub" [style.color]="theme().subtext">{{ config().subtitle }}</p>
            }
          </div>

          <div class="oc-map-controls">
            <button type="button" class="oc-zoom-btn" aria-label="Zoom in" (click)="zoomBy(1.22)">+</button>
            <button type="button" class="oc-zoom-btn" aria-label="Zoom out" (click)="zoomBy(0.82)">−</button>
            <button type="button" class="oc-zoom-btn" aria-label="Reset view" (click)="resetView()">⟲</button>
          </div>
        </div>
      }

      <div class="oc-map-wrap" [style.height.px]="svgH()" (mouseleave)="hoveredRegion.set(null)">
        <svg
          role="img"
          [attr.aria-label]="config().title || 'Interactive Geographic Map'"
          [attr.viewBox]="'0 0 ' + svgW + ' ' + svgH()"
          class="oc-map-svg"
        >
          <g [attr.transform]="'translate(' + (svgW/2 * (1 - zoom())) + ' ' + (svgH()/2 * (1 - zoom())) + ') scale(' + zoom() + ')'">
            <!-- Orthographic 3D Globe Ocean Sphere & Graticules -->
            @if (mode() === 'orthographic-globe') {
              <circle
                [attr.cx]="svgW / 2"
                [attr.cy]="svgH() / 2"
                [attr.r]="globeRadius()"
                [attr.fill]="theme().panel"
                [attr.stroke]="theme().border"
                stroke-width="1.5"
              />
            } @else if (mode() !== 'honeycomb-tile') {
              <!-- Equirectangular lat/lon graticule lines -->
              @for (latLine of [-60, -30, 0, 30, 60]; track latLine) {
                <line
                  x1="20"
                  [attr.x2]="svgW - 20"
                  [attr.y1]="((90 - latLine) / 180) * (svgH() - 32) + 16"
                  [attr.y2]="((90 - latLine) / 180) * (svgH() - 32) + 16"
                  [attr.stroke]="theme().grid"
                  stroke-dasharray="3 3"
                  stroke-width="0.8"
                />
              }
            }

            <!-- HONEYCOMB TILE MAP ('honeycomb-tile') -->
            @if (mode() === 'honeycomb-tile') {
              @for (tile of honeycombTiles(); track tile.id) {
                <polygon
                  tabindex="0"
                  role="graphics-symbol"
                  [attr.aria-label]="tile.datum.name + ': ' + tile.formatted"
                  [attr.points]="tile.points"
                  [attr.fill]="tile.color"
                  [attr.fill-opacity]="tile.opacity"
                  [attr.stroke]="theme().bg"
                  stroke-width="2"
                  class="oc-map-shape"
                  (mouseenter)="hoveredRegion.set(tile)"
                  (click)="emitClick(tile.datum)"
                />
                <text
                  [attr.x]="tile.cx"
                  [attr.y]="tile.cy + 4"
                  text-anchor="middle"
                  font-size="11"
                  font-weight="700"
                  fill="#ffffff"
                  pointer-events="none"
                >{{ tile.datum.id }}</text>
              }
            } @else if (mode() === 'pixel-map') {
              <!-- PIXEL DOT MATRIX MAP ('pixel-map') -->
              @for (dot of pixelDots(); track $index) {
                <circle
                  [attr.cx]="dot.x"
                  [attr.cy]="dot.y"
                  r="3.2"
                  [attr.fill]="dot.color"
                  [attr.fill-opacity]="dot.opacity"
                />
              }
              @for (reg of projectedRegions(); track reg.id) {
                <circle
                  tabindex="0"
                  [attr.cx]="reg.cx"
                  [attr.cy]="reg.cy"
                  r="10"
                  [attr.fill]="reg.color"
                  stroke="#ffffff"
                  stroke-width="2"
                  class="oc-map-shape"
                  (mouseenter)="hoveredRegion.set(reg)"
                  (click)="emitClick(reg.datum)"
                />
              }
            } @else {
              <!-- CHOROPLETH, GLOBE, BUBBLE PINS, ROUTE LINES -->
              @for (reg of projectedRegions(); track reg.id) {
                @if (reg.path) {
                  <path
                    tabindex="0"
                    role="graphics-symbol"
                    [attr.aria-label]="reg.datum.name + ': ' + reg.formatted"
                    [attr.d]="reg.path"
                    [attr.fill]="mode() === 'bubble-pins' || mode() === 'route-lines' ? theme().grid : reg.color"
                    [attr.fill-opacity]="mode() === 'bubble-pins' || mode() === 'route-lines' ? 0.55 : reg.opacity"
                    [attr.stroke]="theme().bg"
                    stroke-width="1.5"
                    class="oc-map-shape"
                    (mouseenter)="hoveredRegion.set(reg)"
                    (click)="emitClick(reg.datum)"
                  />
                }
              }

              @if (mode() === 'route-lines') {
                @for (rt of projectedRoutes(); track $index) {
                  <path
                    [attr.d]="rt.d"
                    fill="none"
                    [attr.stroke]="palette()[1 % palette().length]"
                    stroke-width="2.2"
                    stroke-dasharray="5 3"
                  />
                }
              }

              @if (mode() === 'bubble-pins' || mode() === 'route-lines') {
                @for (reg of projectedRegions(); track reg.id) {
                  @if (reg.visible) {
                    <circle
                      tabindex="0"
                      [attr.cx]="reg.cx"
                      [attr.cy]="reg.cy"
                      [attr.r]="reg.pinRadius"
                      [attr.fill]="reg.color"
                      fill-opacity="0.78"
                      stroke="#ffffff"
                      stroke-width="2"
                      class="oc-map-shape"
                      (mouseenter)="hoveredRegion.set(reg)"
                      (click)="emitClick(reg.datum)"
                    />
                  }
                }
              }
            }
          </g>
        </svg>

        @if (hoveredRegion(); as hr) {
          <div
            class="oc-map-tooltip"
            role="status"
            [style.background]="theme().tooltipBg"
            [style.color]="theme().tooltipText"
            [style.borderColor]="theme().tooltipBorder"
          >
            <strong>{{ hr.datum.name }}</strong>: {{ hr.formatted }}
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; width: 100%; font-family: Inter, system-ui, sans-serif; }
      .oc-map-card { border: 1px solid; border-radius: 14px; padding: 16px 18px; box-sizing: border-box; }
      .oc-map-card.oc-frameless { border: none; padding: 0; border-radius: 0; }
      .oc-map-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
      .oc-map-title { margin: 0; font-size: 16px; font-weight: 700; }
      .oc-map-sub { margin: 2px 0 0; font-size: 12px; }
      .oc-map-controls { display: flex; gap: 4px; }
      .oc-zoom-btn { background: rgba(148,163,184,0.16); border: 1px solid rgba(148,163,184,0.3); color: inherit; border-radius: 6px; width: 26px; height: 26px; cursor: pointer; font-weight: 700; }
      .oc-map-wrap { position: relative; width: 100%; overflow: hidden; }
      .oc-map-svg { width: 100%; height: 100%; display: block; }
      .oc-map-shape { cursor: pointer; transition: opacity 0.15s ease, transform 0.15s ease; outline: none; }
      .oc-map-shape:hover, .oc-map-shape:focus-visible { opacity: 0.92; filter: brightness(1.08); }
      .oc-map-tooltip { position: absolute; left: 16px; bottom: 14px; padding: 7px 12px; border-radius: 8px; border: 1px solid; font-size: 12px; box-shadow: 0 6px 18px rgba(0,0,0,0.18); pointer-events: none; }
    `,
  ],
})
export class VectraMapViewerComponent {
  readonly config = input.required<MapChartConfig>();
  readonly regionClick = output<MapRegionClickEvent>();

  readonly svgW = 760;
  readonly zoom = signal<number>(1);
  readonly hoveredRegion = signal<{ datum: MapRegionDatum; formatted: string } | null>(null);

  readonly mode = computed<MapMode>(() => this.config().mode ?? 'choropleth');
  readonly svgH = computed(() => Math.max(200, sanitizeNumericValue(this.config().height ?? 360)));
  readonly theme = computed(() => CHART_THEMES[this.config().theme ?? 'slate-dark'] ?? CHART_THEMES['slate-dark']);
  readonly palette = computed(() =>
    this.config().colors?.length ? this.config().colors! : getPalette(this.config().palette)
  );
  readonly globeRadius = computed(() => Math.min(this.svgW, this.svgH()) * 0.43);

  readonly projectedRegions = computed(() => {
    const cfg = this.config();
    const isGlobe = this.mode() === 'orthographic-globe';
    const rotLon = cfg.globeRotationLon ?? 12;
    const rotLat = cfg.globeRotationLat ?? 18;
    const H = this.svgH();
    const pal = this.palette();
    const dataMap = new Map((cfg.data ?? []).map((d) => [d.id.toUpperCase(), d]));
    const vals = (cfg.data ?? []).map((d) => Math.max(0, sanitizeNumericValue(d.value)));
    const maxV = Math.max(1, ...vals);

    const baseRegions = WORLD_MACRO_REGIONS.map((macro, idx) => {
      const userDatum = dataMap.get(macro.id);
      const val = Math.max(0, sanitizeNumericValue(userDatum?.value ?? (idx + 1) * 25));
      const datum: MapRegionDatum = userDatum ?? {
        id: macro.id,
        name: macro.name,
        value: val,
        lat: macro.centerLat,
        lon: macro.centerLon,
      };
      const center = projectGeoPoint(
        datum.lon ?? macro.centerLon,
        datum.lat ?? macro.centerLat,
        this.svgW,
        H,
        isGlobe,
        rotLon,
        rotLat
      );
      const pts = macro.coords
        .map(([lon, lat]) => projectGeoPoint(lon, lat, this.svgW, H, isGlobe, rotLon, rotLat))
        .filter((p) => p.visible);

      const path =
        datum.path ??
        (pts.length >= 3
          ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z'
          : '');

      const ratio = Math.max(0.22, Math.min(1, val / maxV));
      return {
        id: `${idx}-${datum.id}`,
        datum,
        path,
        cx: center.x,
        cy: center.y,
        visible: center.visible,
        pinRadius: 6 + ratio * 16,
        color: pal[0],
        opacity: ratio,
        formatted: this.fmt(val),
      };
    });

    // Also append custom pin-only locations not matching macro-continents
    (cfg.data ?? []).forEach((d, di) => {
      if (!WORLD_MACRO_REGIONS.some((m) => m.id === d.id.toUpperCase()) && d.lat !== undefined && d.lon !== undefined) {
        const pt = projectGeoPoint(d.lon, d.lat, this.svgW, H, isGlobe, rotLon, rotLat);
        const val = Math.max(0, sanitizeNumericValue(d.value));
        const ratio = Math.max(0.25, Math.min(1, val / maxV));
        baseRegions.push({
          id: `pin-${di}-${d.id}`,
          datum: d,
          path: d.path ?? '',
          cx: pt.x,
          cy: pt.y,
          visible: pt.visible,
          pinRadius: 6 + ratio * 16,
          color: pal[(di + 1) % pal.length],
          opacity: ratio,
          formatted: this.fmt(val),
        });
      }
    });

    return baseRegions;
  });

  readonly pixelDots = computed(() => {
    const H = this.svgH();
    const color = this.palette()[0];
    const dots: Array<{ x: number; y: number; color: string; opacity: number }> = [];
    for (let lon = -155; lon <= 155; lon += 10) {
      for (let lat = -50; lat <= 68; lat += 9) {
        // Approximate landmass mask across macro continents
        const inNA = lon >= -145 && lon <= -65 && lat >= 18 && lat <= 65;
        const inSA = lon >= -78 && lon <= -38 && lat >= -48 && lat <= 10;
        const inEU = lon >= -8 && lon <= 42 && lat >= 36 && lat <= 66;
        const inAF = lon >= -15 && lon <= 46 && lat >= -32 && lat <= 32;
        const inAS = lon >= 44 && lon <= 142 && lat >= 10 && lat <= 66;
        const inOC = lon >= 115 && lon <= 152 && lat >= -36 && lat <= -14;
        if (inNA || inSA || inEU || inAF || inAS || inOC) {
          const p = projectGeoPoint(lon, lat, this.svgW, H, false);
          dots.push({ x: p.x, y: p.y, color, opacity: 0.35 });
        }
      }
    }
    return dots;
  });

  readonly honeycombTiles = computed(() => {
    const items = this.config().data ?? [];
    const H = this.svgH();
    const pal = this.palette();
    const maxV = Math.max(1, ...items.map((d) => Math.max(0, sanitizeNumericValue(d.value))));
    const cols = Math.max(2, Math.ceil(Math.sqrt(items.length * 1.4)));
    const r = Math.min(36, (this.svgW - 80) / (cols * 1.85));
    const dx = r * Math.sqrt(3);
    const dy = r * 1.5;
    const startX = this.svgW / 2 - ((cols - 1) * dx) / 2;
    const rowsCount = Math.ceil(items.length / cols);
    const startY = H / 2 - ((rowsCount - 1) * dy) / 2;

    return items.map((datum, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const cx = startX + col * dx + (row % 2 === 1 ? dx / 2 : 0);
      const cy = startY + row * dy;
      const hexPts = Array.from({ length: 6 }, (_, k) => {
        const ang = ((60 * k - 30) * Math.PI) / 180;
        return `${(cx + (r - 2) * Math.cos(ang)).toFixed(1)},${(cy + (r - 2) * Math.sin(ang)).toFixed(1)}`;
      }).join(' ');
      const val = Math.max(0, sanitizeNumericValue(datum.value));
      return {
        id: `hex-${idx}-${datum.id}`,
        datum,
        cx,
        cy,
        points: hexPts,
        color: pal[idx % pal.length],
        opacity: Math.max(0.35, Math.min(1, val / maxV)),
        formatted: this.fmt(val),
      };
    });
  });

  readonly projectedRoutes = computed(() => {
    const H = this.svgH();
    const isGlobe = this.mode() === 'orthographic-globe';
    const routes = this.config().routes ?? [
      { fromLat: 40.7, fromLon: -74, toLat: 51.5, toLon: -0.1 },
      { fromLat: 51.5, fromLon: -0.1, toLat: 12.9, toLon: 77.6 },
      { fromLat: 12.9, fromLon: 77.6, toLat: 35.6, toLon: 139.7 },
    ];
    return routes.map((rt) => {
      const p1 = projectGeoPoint(rt.fromLon, rt.fromLat, this.svgW, H, isGlobe);
      const p2 = projectGeoPoint(rt.toLon, rt.toLat, this.svgW, H, isGlobe);
      const midX = (p1.x + p2.x) / 2;
      const midY = Math.min(p1.y, p2.y) - Math.abs(p2.x - p1.x) * 0.18;
      return { d: `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}` };
    });
  });

  zoomBy(factor: number): void {
    this.zoom.update((z) => Math.max(0.75, Math.min(4, Number((z * factor).toFixed(2)))));
  }

  resetView(): void {
    this.zoom.set(1);
  }

  emitClick(datum: MapRegionDatum): void {
    this.regionClick.emit({ region: datum, formattedValue: this.fmt(datum.value) });
  }

  private fmt(val: number): string {
    const cfg = this.config();
    return formatChartValue(val, {
      prefix: cfg.prefix ?? '',
      suffix: cfg.suffix ?? '',
      compact: !!cfg.compact,
    });
  }
}

/** Backward-compatible class alias */
export { VectraMapViewerComponent as OpenMapViewerComponent };
