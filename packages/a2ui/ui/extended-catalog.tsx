import {
  BASIC_CATALOG_V1_ID,
  Catalog,
  CatalogRegistry,
  ComponentRegistry,
  createBasicCatalogRegistry,
  unwrapBinding,
  unwrapBoolean,
  unwrapNumber,
  unwrapOptionalString,
  weightStyle,
  type A2uiComponentProps,
  type A2uiComponentRenderer,
  type JsonObject,
} from "a2ui-nsh";
import {
  Canvas,
  Clipboard,
  Path2D,
  Scroll,
  Text,
  View,
  computed,
  signal,
  token,
  type CanvasRenderingContext2D,
  type JSX,
} from "nsh";
import {
  Button,
  DiffView,
  Editor,
  Progress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tree,
  type TreeItem,
} from "nsh/base";
import {
  Area,
  Bar,
  Dot,
  Grid,
  Line,
  Pie,
  Plot,
  PlotAxis,
  type ColorScale,
  type Curve,
} from "nsh/base/plot";

export const PIG_EXTENDED_CATALOG_ID = "https://pigcode.dev/a2ui/catalog/v1" as const;

export interface ExtendedCatalogOptions {
  readonly host: "desktop" | "mobile";
  readonly locale: () => string;
  readonly onCustomAction: (name: string, context: Record<string, unknown>, sourceId: string) => void;
}

const BASIC_COMPONENT_NAMES = [
  "Column",
  "Row",
  "Card",
  "List",
  "Tabs",
  "Modal",
  "Divider",
  "Text",
  "Icon",
  "Image",
  "Video",
  "AudioPlayer",
  "Button",
  "TextField",
  "CheckBox",
  "ChoicePicker",
  "Slider",
  "DateTimeInput",
] as const;

const DYN: JsonObject = { $ref: "common_types.json#/$defs/DynamicValue" };

function dynamicComponentSchema(propNames: readonly string[]): JsonObject {
  const properties: Record<string, JsonObject> = {
    weight: DYN,
  };
  for (const name of propNames) {
    properties[name] = DYN;
  }
  return {
    type: "object",
    properties,
    additionalProperties: true,
  };
}

const EXTENDED_COMPONENT_SCHEMAS: Readonly<Record<string, JsonObject>> = {
  Plot: dynamicComponentSchema([
    "kind",
    "data",
    "xField",
    "yField",
    "colorField",
    "rField",
    "height",
    "title",
    "showGrid",
    "showAxes",
    "showLabels",
    "horizontal",
    "curve",
    "yDomain",
    "interactive",
  ]),
  Canvas: dynamicComponentSchema([
    "shapes",
    "width",
    "height",
    "background",
    "showGrid",
    "caption",
  ]),
  DataTable: dynamicComponentSchema([
    "columns",
    "rows",
    "caption",
    "striped",
    "maxRows",
    "rowAction",
  ]),
  Code: dynamicComponentSchema([
    "code",
    "value",
    "language",
    "filename",
    "lineNumbers",
    "maxHeight",
  ]),
  DiffView: dynamicComponentSchema([
    "oldValue",
    "before",
    "newValue",
    "after",
    "patch",
    "language",
    "layout",
    "filename",
    "height",
  ]),
  Progress: dynamicComponentSchema([
    "value",
    "max",
    "label",
    "valueText",
    "tone",
    "indeterminate",
  ]),
  Badge: dynamicComponentSchema([
    "text",
    "label",
    "description",
    "tone",
    "variant",
  ]),
  Tree: dynamicComponentSchema([
    "items",
    "defaultExpanded",
    "expandAll",
    "selected",
    "height",
    "selectAction",
  ]),
};

export const EXTENDED_COMPONENT_NAMES = [
  "Plot",
  "Canvas",
  "DataTable",
  "Code",
  "DiffView",
  "Progress",
  "Badge",
  "Tree",
] as const;

export function createExtendedCatalogRegistry(): CatalogRegistry {
  const basic = Catalog.basicV1();
  const componentEntries: (string | Record<string, JsonObject>)[] = [
    ...BASIC_COMPONENT_NAMES,
    ...EXTENDED_COMPONENT_NAMES.map((name) => ({ [name]: EXTENDED_COMPONENT_SCHEMAS[name]! })),
  ];
  const extended = basic.derive({
    catalogId: BASIC_CATALOG_V1_ID,
    components: componentEntries,
  });
  const registry = new CatalogRegistry();
  registry.register(extended, [PIG_EXTENDED_CATALOG_ID]);
  return registry;
}

// ---------------------------------------------------------------------------
// Shared color & formatting helpers
// ---------------------------------------------------------------------------

const SEMANTIC_COLORS: Record<string, () => string> = {
  primary: () => String(token("primary")),
  accent: () => String(token("chart-1")),
  info: () => String(token("chart-1")),
  active: () => String(token("chart-1")),
  compare: () => String(token("chart-4")),
  warning: () => String(token("chart-4")),
  swap: () => String(token("destructive")),
  danger: () => String(token("destructive")),
  destructive: () => String(token("destructive")),
  error: () => String(token("destructive")),
  sorted: () => String(token("chart-2")),
  success: () => String(token("chart-2")),
  muted: () => String(token("muted-foreground")),
  default: () => String(token("chart-1")),
  foreground: () => String(token("foreground")),
  background: () => String(token("background")),
  card: () => String(token("card")),
  border: () => String(token("border")),
  "chart-1": () => String(token("chart-1")),
  "chart-2": () => String(token("chart-2")),
  "chart-3": () => String(token("chart-3")),
  "chart-4": () => String(token("chart-4")),
  "chart-5": () => String(token("chart-5")),
};

const PLOT_PALETTE = [
  () => String(token("chart-1")),
  () => String(token("chart-2")),
  () => String(token("chart-3")),
  () => String(token("chart-4")),
  () => String(token("chart-5")),
];

function resolveColor(raw: unknown, fallback?: string): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed) {
      const semantic = SEMANTIC_COLORS[trimmed.toLowerCase()];
      if (semantic) return semantic();
      return trimmed;
    }
  }
  return fallback ?? String(token("chart-1"));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function isZh(locale: string): boolean {
  return locale.toLowerCase().startsWith("zh");
}

function formatNumber(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
  }
  return value === undefined || value === null ? "" : String(value);
}

// ---------------------------------------------------------------------------
// 1. Plot (Native nsh/base/plot)
// ---------------------------------------------------------------------------

interface NormalizedPlotRow {
  readonly index: number;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly colorKey: string;
  readonly r?: number;
  readonly raw: Record<string, unknown>;
}

function createPlotRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigPlot(props: A2uiComponentProps): JSX.Element {
    const kindProp = props.bridge.prop("kind");
    const dataProp = props.bridge.prop("data");
    const xFieldProp = props.bridge.prop("xField");
    const yFieldProp = props.bridge.prop("yField");
    const colorFieldProp = props.bridge.prop("colorField");
    const rFieldProp = props.bridge.prop("rField");
    const heightProp = props.bridge.prop("height");
    const titleProp = props.bridge.prop("title");
    const showGridProp = props.bridge.prop("showGrid");
    const showAxesProp = props.bridge.prop("showAxes");
    const showLabelsProp = props.bridge.prop("showLabels");
    const horizontalProp = props.bridge.prop("horizontal");
    const curveProp = props.bridge.prop("curve");
    const yDomainProp = props.bridge.prop("yDomain");
    const interactiveProp = props.bridge.prop("interactive");
    const weightProp = props.bridge.prop("weight");

    const hoveredIndex = signal<number | null>(null);

    const kind = computed(() => {
      const raw = (unwrapOptionalString(kindProp()) ?? "bar").trim().toLowerCase();
      if (raw === "line" || raw === "area" || raw === "scatter" || raw === "pie" || raw === "donut") {
        return raw;
      }
      return "bar";
    });

    const title = computed(() => unwrapOptionalString(titleProp()) ?? "");
    const height = computed(() => clamp(unwrapNumber(heightProp()) ?? 220, 100, 480));
    const showGrid = computed(() => unwrapBoolean(showGridProp()) ?? true);
    const showAxes = computed(() => unwrapBoolean(showAxesProp()) ?? true);
    const showLabels = computed(() => unwrapBoolean(showLabelsProp()) ?? false);
    const horizontal = computed(() => unwrapBoolean(horizontalProp()) ?? false);
    const interactive = computed(() => unwrapBoolean(interactiveProp()) ?? true);
    const curve = computed<Curve>(() => {
      const raw = (unwrapOptionalString(curveProp()) ?? "natural").trim();
      if (raw === "linear" || raw === "stepAfter") return raw;
      return "natural";
    });

    const rows = computed<NormalizedPlotRow[]>(() => {
      const raw = unwrapBinding(dataProp());
      if (!Array.isArray(raw)) return [];
      const xField = unwrapOptionalString(xFieldProp());
      const yField = unwrapOptionalString(yFieldProp());
      const colorField = unwrapOptionalString(colorFieldProp()) ?? "color";
      const rField = unwrapOptionalString(rFieldProp()) ?? "r";
      const out: NormalizedPlotRow[] = [];
      for (let i = 0; i < raw.length; i += 1) {
        const entry = raw[i];
        if (typeof entry === "number" && Number.isFinite(entry)) {
          out.push({
            index: i,
            label: String(i + 1),
            x: i,
            y: entry,
            colorKey: "default",
            raw: { label: String(i + 1), value: entry },
          });
          continue;
        }
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const rec = entry as Record<string, unknown>;
        const rawY = yField ? rec[yField] : (rec.value ?? rec.y ?? rec.count);
        const y = typeof rawY === "number" ? rawY : Number(rawY);
        if (!Number.isFinite(y)) continue;
        const rawX = xField ? rec[xField] : (rec.x ?? rec.label ?? rec.name ?? i);
        const x = typeof rawX === "number" && Number.isFinite(rawX) ? rawX : i;
        const labelCandidate = rec.label ?? rec.name ?? (xField ? rec[xField] : undefined) ?? rec.x ?? String(i + 1);
        const label = String(labelCandidate);
        const rawColor = rec[colorField] ?? rec.state ?? rec.tone ?? rec.category;
        const colorKey = typeof rawColor === "string" && rawColor.trim() ? rawColor.trim() : `__idx_${i % PLOT_PALETTE.length}`;
        const rawR = rec[rField];
        const r = typeof rawR === "number" && Number.isFinite(rawR) ? rawR : undefined;
        out.push({ index: i, label, x, y, colorKey, r, raw: rec });
      }
      return out;
    });

    const colorScale = computed<ColorScale>(() => {
      const domain: string[] = [];
      const range: string[] = [];
      const seen = new Set<string>();
      const list = rows();
      for (let i = 0; i < list.length; i += 1) {
        const key = list[i]!.colorKey;
        if (seen.has(key)) continue;
        seen.add(key);
        domain.push(key);
        if (key.startsWith("__idx_")) {
          const idx = Number(key.slice(6)) || 0;
          range.push(PLOT_PALETTE[idx % PLOT_PALETTE.length]!());
        } else {
          range.push(resolveColor(key, PLOT_PALETTE[domain.length % PLOT_PALETTE.length]!()));
        }
      }
      if (domain.length === 0) {
        domain.push("default");
        range.push(String(token("chart-1")));
      }
      return {
        type: "ordinal",
        domain,
        range,
        unknown: String(token("chart-1")),
      };
    });

    const yDomain = computed<[number, number] | undefined>(() => {
      const raw = unwrapBinding(yDomainProp());
      if (Array.isArray(raw) && raw.length >= 2) {
        const a = Number(raw[0]);
        const b = Number(raw[1]);
        if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return [a, b];
      }
      return undefined;
    });

    const hoveredRow = computed(() => {
      const idx = hoveredIndex();
      if (idx === null) return null;
      return rows()[idx] ?? null;
    });

    const isPie = () => kind() === "pie" || kind() === "donut";
    const isScatter = () => kind() === "scatter";
    const isBar = () => kind() === "bar";
    const isHorizontalBar = () => isBar() && horizontal();
    const hasCustomColors = computed(() => rows().some((r) => !r.colorKey.startsWith("__idx_")));

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-1.5 rounded-lg border border-border/60 bg-background/40 p-3"
      >
        <If when={Boolean(title())}>
          <Text class="text-xs font-medium text-foreground">{title()}</Text>
        </If>
        <If when={rows().length === 0}>
          <Text class="py-6 text-center text-xs text-muted-foreground">
            {isZh(options.locale()) ? "暂无图表数据" : "No chart data"}
          </Text>
        </If>
        <If when={rows().length > 0}>
          <View
            class={showAxes() && !isPie() ? "w-full pb-5 pl-9 pr-2 pt-2" : "w-full p-2"}
          >
            <Plot
              testID={`${props.testId}:plot`}
              data={rows()}
              x={(d) => (isScatter() ? d.x : d.index)}
              y="y"
              xScale={
                isPie()
                  ? undefined
                  : isHorizontalBar()
                    ? { type: "linear", domain: yDomain() }
                    : isBar()
                      ? { type: "band", paddingInner: 0.25, paddingOuter: 0.15 }
                      : isScatter()
                        ? { type: "linear" }
                        : { type: "point" }
              }
              yScale={
                isPie()
                  ? undefined
                  : isHorizontalBar()
                    ? { type: "band", paddingInner: 0.25, paddingOuter: 0.15 }
                    : { type: "linear", domain: yDomain() }
              }
              colorScale={colorScale()}
              interactive={interactive()}
              onHoverChange={({ index }) => hoveredIndex.set(index)}
              crossLineClass={!isPie() && !isScatter() ? "w-px bg-border/80" : undefined}
              dotClass="h-2.5 w-2.5 rounded-full border-2 border-background bg-primary"
              tooltipPlacement={isPie() ? "pointer" : "top"}
              tooltipOffset={6}
              tooltipContent={
                <If when={Boolean(hoveredRow())}>
                  <View class="rounded-md border border-border bg-popover px-2 py-1 shadow-sm">
                    <Text class="text-[11px] font-medium text-popover-foreground">
                      {`${hoveredRow()?.label ?? ""}: ${formatNumber(hoveredRow()?.y)}`}
                    </Text>
                  </View>
                </If>
              }
              style={{ height: height() }}
              class="w-full text-primary"
            >
              <If when={!isPie() && showGrid()}>
                <Grid class="stroke-border/40" />
              </If>
              <If when={isBar()}>
                <Bar
                  value="y"
                  color={hasCustomColors() ? "colorKey" : undefined}
                  cornerRadii={4}
                  inactiveOpacity={0.65}
                  label={showLabels() ? (d) => formatNumber(d.y) : undefined}
                  labelClass="text-[10px] font-mono text-muted-foreground"
                />
              </If>
              <If when={kind() === "line"}>
                <Line
                  y="y"
                  curve={curve()}
                  dot={rows().length <= 24}
                  dotClass="h-1.5 w-1.5 rounded-full bg-primary"
                  class="stroke-primary"
                  style={{ strokeWidth: 2 }}
                />
              </If>
              <If when={kind() === "area"}>
                <Area
                  y1="y"
                  curve={curve()}
                  class="fill-primary/20 stroke-primary"
                  style={{ strokeWidth: 2 }}
                />
              </If>
              <If when={isScatter()}>
                <Dot<NormalizedPlotRow>
                  value="y"
                  color="colorKey"
                  r={(d) => d.r ?? 5}
                  inactiveOpacity={0.5}
                />
              </If>
              <If when={isPie()}>
                <Pie<NormalizedPlotRow>
                  value="y"
                  color="colorKey"
                  innerRadius={kind() === "donut" ? "55%" : 0}
                  outerRadius="85%"
                  padAngle={0.02}
                  cornerRadius={3}
                  hoverLift={5}
                  hoverDim={0.35}
                  label={showLabels() ? (d) => `${d.label} (${formatNumber(d.y)})` : undefined}
                  labelClass="text-[10px] text-muted-foreground"
                  labelLineClass="stroke-border"
                />
              </If>
              <If when={!isPie() && showAxes()}>
                <PlotAxis
                  placement="bottom"
                  ticks={Math.min(rows().length, 8)}
                  format={(v) => {
                    if (isHorizontalBar() || isScatter()) return formatNumber(v);
                    const row = rows()[Math.round(v)];
                    return row ? row.label : "";
                  }}
                  labelClass="pt-1.5 text-[10px] text-muted-foreground"
                  lineClass="h-px bg-border"
                />
              </If>
              <If when={!isPie() && showAxes()}>
                <PlotAxis
                  placement="left"
                  ticks={5}
                  format={(v) => {
                    if (isHorizontalBar()) {
                      const row = rows()[Math.round(v)];
                      return row ? row.label : "";
                    }
                    return formatNumber(v);
                  }}
                  labelClass="pr-2 text-[10px] font-mono text-muted-foreground"
                  lineClass="w-px bg-border"
                />
              </If>
            </Plot>
          </View>
          <If when={isPie()}>
            <View class="flex-row flex-wrap gap-x-3 gap-y-1 px-1">
              <Each of={rows()} key={(r) => `${r.index}:${r.label}`}>
                {(row) => (
                  <View class="flex-row items-center gap-1.5">
                    <View
                      class="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: row().colorKey.startsWith("__idx_")
                          ? PLOT_PALETTE[row().index % PLOT_PALETTE.length]!()
                          : resolveColor(row().colorKey),
                      }}
                    />
                    <Text class="text-[11px] text-muted-foreground">
                      {`${row().label}: ${formatNumber(row().y)}`}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </If>
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 2. Canvas (Native nsh Canvas with declarative shape primitives)
// ---------------------------------------------------------------------------

interface CanvasShape {
  readonly type?: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly radius?: number;
  readonly r?: number;
  readonly rx?: number;
  readonly ry?: number;
  readonly x1?: number;
  readonly y1?: number;
  readonly x2?: number;
  readonly y2?: number;
  readonly startAngle?: number;
  readonly endAngle?: number;
  readonly points?: readonly unknown[];
  readonly close?: boolean;
  readonly d?: string;
  readonly text?: string;
  readonly fontSize?: number;
  readonly fontWeight?: string;
  readonly align?: "left" | "center" | "right" | "start" | "end";
  readonly baseline?: "top" | "middle" | "bottom" | "alphabetic" | "hanging" | "ideographic";
  readonly fill?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly dash?: readonly number[];
  readonly opacity?: number;
}

function parsePoints(raw: unknown): [number, number][] {
  if (!Array.isArray(raw)) return [];
  const out: [number, number][] = [];
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const x = Number(item[0]);
      const y = Number(item[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const x = Number(rec.x);
      const y = Number(rec.y);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    }
  }
  return out;
}

function drawRoundedRect(
  cx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  cx.beginPath();
  cx.moveTo(x + rad, y);
  cx.lineTo(x + w - rad, y);
  cx.quadraticCurveTo(x + w, y, x + w, y + rad);
  cx.lineTo(x + w, y + h - rad);
  cx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  cx.lineTo(x + rad, y + h);
  cx.quadraticCurveTo(x, y + h, x, y + h - rad);
  cx.lineTo(x, y + rad);
  cx.quadraticCurveTo(x, y, x + rad, y);
  cx.closePath();
}

function drawShape(cx: CanvasRenderingContext2D, shape: CanvasShape): void {
  const type = (shape.type ?? "").toLowerCase();
  if (!type) return;
  cx.save();
  if (typeof shape.opacity === "number" && Number.isFinite(shape.opacity)) {
    cx.globalAlpha = clamp(shape.opacity, 0, 1);
  }
  if (Array.isArray(shape.dash)) {
    const nums = shape.dash.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
    if (nums.length > 0) cx.setLineDash(nums);
  }
  const hasFill = typeof shape.fill === "string" && shape.fill.trim() !== "" && shape.fill !== "none";
  const hasStroke = typeof shape.stroke === "string" && shape.stroke.trim() !== "" && shape.stroke !== "none";
  if (hasFill) cx.fillStyle = resolveColor(shape.fill);
  if (hasStroke) {
    cx.strokeStyle = resolveColor(shape.stroke);
    cx.lineWidth = typeof shape.lineWidth === "number" && Number.isFinite(shape.lineWidth) ? shape.lineWidth : 1.5;
  }

  switch (type) {
    case "rect":
    case "roundrect": {
      const x = Number(shape.x ?? 0);
      const y = Number(shape.y ?? 0);
      const w = Number(shape.width ?? 0);
      const h = Number(shape.height ?? 0);
      const r = Number(shape.radius ?? 0);
      if (r > 0) {
        drawRoundedRect(cx, x, y, w, h, r);
        if (hasFill) cx.fill();
        if (hasStroke) cx.stroke();
      } else {
        if (hasFill) cx.fillRect(x, y, w, h);
        if (hasStroke) cx.strokeRect(x, y, w, h);
      }
      break;
    }
    case "circle": {
      const x = Number(shape.x ?? 0);
      const y = Number(shape.y ?? 0);
      const r = Math.max(0, Number(shape.r ?? shape.radius ?? 0));
      cx.beginPath();
      cx.arc(x, y, r, 0, Math.PI * 2);
      if (hasFill) cx.fill();
      if (hasStroke) cx.stroke();
      break;
    }
    case "ellipse": {
      const x = Number(shape.x ?? 0);
      const y = Number(shape.y ?? 0);
      const rx = Math.max(0, Number(shape.rx ?? shape.r ?? 0));
      const ry = Math.max(0, Number(shape.ry ?? shape.r ?? 0));
      cx.beginPath();
      cx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      if (hasFill) cx.fill();
      if (hasStroke) cx.stroke();
      break;
    }
    case "arc": {
      const x = Number(shape.x ?? 0);
      const y = Number(shape.y ?? 0);
      const r = Math.max(0, Number(shape.r ?? shape.radius ?? 0));
      const start = Number(shape.startAngle ?? 0);
      const end = Number(shape.endAngle ?? Math.PI * 2);
      cx.beginPath();
      cx.arc(x, y, r, start, end);
      if (hasFill) cx.fill();
      if (hasStroke) cx.stroke();
      break;
    }
    case "line": {
      const x1 = Number(shape.x1 ?? 0);
      const y1 = Number(shape.y1 ?? 0);
      const x2 = Number(shape.x2 ?? 0);
      const y2 = Number(shape.y2 ?? 0);
      cx.beginPath();
      cx.moveTo(x1, y1);
      cx.lineTo(x2, y2);
      if (!hasStroke) {
        cx.strokeStyle = resolveColor(shape.fill ?? "foreground");
        cx.lineWidth = typeof shape.lineWidth === "number" ? shape.lineWidth : 1.5;
      }
      cx.stroke();
      break;
    }
    case "polyline":
    case "polygon": {
      const pts = parsePoints(shape.points);
      if (pts.length >= 2) {
        cx.beginPath();
        cx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length; i += 1) {
          cx.lineTo(pts[i]![0], pts[i]![1]);
        }
        if (type === "polygon" || shape.close) cx.closePath();
        if (hasFill) cx.fill();
        if (hasStroke) cx.stroke();
      }
      break;
    }
    case "path": {
      if (typeof shape.d === "string" && shape.d.trim()) {
        try {
          const p = new Path2D(shape.d);
          if (hasFill) cx.fill(p);
          if (hasStroke) cx.stroke(p);
        } catch {
          // Ignore malformed SVG path strings cleanly.
        }
      }
      break;
    }
    case "text": {
      const text = shape.text !== undefined && shape.text !== null ? String(shape.text) : "";
      if (text) {
        const size = clamp(Number(shape.fontSize ?? 12), 8, 64);
        const weight = shape.fontWeight ? `${shape.fontWeight} ` : "";
        cx.font = `${weight}${size}px sans-serif`;
        cx.textAlign = shape.align ?? "left";
        cx.textBaseline = shape.baseline ?? "middle";
        cx.fillStyle = resolveColor(shape.fill ?? "foreground");
        cx.fillText(text, Number(shape.x ?? 0), Number(shape.y ?? 0));
      }
      break;
    }
  }
  cx.restore();
}

function createCanvasRenderer(): A2uiComponentRenderer {
  return function PigCanvas(props: A2uiComponentProps): JSX.Element {
    const shapesProp = props.bridge.prop("shapes");
    const widthProp = props.bridge.prop("width");
    const heightProp = props.bridge.prop("height");
    const backgroundProp = props.bridge.prop("background");
    const showGridProp = props.bridge.prop("showGrid");
    const captionProp = props.bridge.prop("caption");
    const weightProp = props.bridge.prop("weight");

    const logicalWidth = computed(() => clamp(unwrapNumber(widthProp()) ?? 400, 100, 2000));
    const logicalHeight = computed(() => clamp(unwrapNumber(heightProp()) ?? 220, 80, 520));
    const showGrid = computed(() => unwrapBoolean(showGridProp()) ?? false);
    const caption = computed(() => unwrapOptionalString(captionProp()) ?? "");
    const shapes = computed<CanvasShape[]>(() => {
      const raw = unwrapBinding(shapesProp());
      if (!Array.isArray(raw)) return [];
      return raw.filter((item): item is CanvasShape => Boolean(item && typeof item === "object" && !Array.isArray(item)));
    });

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-1.5 rounded-lg border border-border/60 bg-background/40 p-2.5"
      >
        <Canvas
          testID={`${props.testId}:canvas`}
          role="image"
          accessibilityLabel={caption() || "Canvas"}
          style={{ width: "100%", height: logicalHeight() }}
          draw={(cx, size) => {
            const w = size.width > 0 ? size.width : logicalWidth();
            const h = size.height > 0 ? size.height : logicalHeight();
            cx.clearRect(0, 0, w, h);

            const bg = unwrapOptionalString(backgroundProp());
            if (bg && bg !== "transparent") {
              cx.fillStyle = resolveColor(bg);
              cx.fillRect(0, 0, w, h);
            }

            const vw = logicalWidth();
            const vh = logicalHeight();
            const sx = w / vw;
            const sy = h / vh;

            cx.save();
            cx.scale(sx, sy);

            if (showGrid()) {
              cx.save();
              cx.strokeStyle = String(token("border"));
              cx.globalAlpha = 0.35;
              cx.lineWidth = 1;
              const step = 40;
              for (let x = step; x < vw; x += step) {
                cx.beginPath();
                cx.moveTo(x, 0);
                cx.lineTo(x, vh);
                cx.stroke();
              }
              for (let y = step; y < vh; y += step) {
                cx.beginPath();
                cx.moveTo(0, y);
                cx.lineTo(vw, y);
                cx.stroke();
              }
              cx.restore();
            }

            const list = shapes();
            for (let i = 0; i < list.length; i += 1) {
              drawShape(cx, list[i]!);
            }
            cx.restore();
          }}
        />
        <If when={Boolean(caption())}>
          <Text class="text-[11px] text-muted-foreground">{caption()}</Text>
        </If>
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 3. DataTable (Native nsh/base Table with sorting & optional row action)
// ---------------------------------------------------------------------------

interface TableColumnSpec {
  readonly key: string;
  readonly label: string;
  readonly align: "left" | "center" | "right";
  readonly sortable: boolean;
}

function createDataTableRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigDataTable(props: A2uiComponentProps): JSX.Element {
    const columnsProp = props.bridge.prop("columns");
    const rowsProp = props.bridge.prop("rows");
    const captionProp = props.bridge.prop("caption");
    const stripedProp = props.bridge.prop("striped");
    const maxRowsProp = props.bridge.prop("maxRows");
    const rowActionProp = props.bridge.prop("rowAction");
    const weightProp = props.bridge.prop("weight");

    const sortState = signal<{ key: string; dir: "asc" | "desc" } | null>(null);

    const columns = computed<TableColumnSpec[]>(() => {
      const rawCols = unwrapBinding(columnsProp());
      if (Array.isArray(rawCols) && rawCols.length > 0) {
        return rawCols.map((col, idx) => {
          if (typeof col === "string") {
            return { key: col, label: col, align: "left" as const, sortable: true };
          }
          if (col && typeof col === "object" && !Array.isArray(col)) {
            const rec = col as Record<string, unknown>;
            const key = String(rec.key ?? rec.field ?? rec.label ?? idx);
            const label = String(rec.label ?? rec.title ?? key);
            const alignRaw = String(rec.align ?? "left").toLowerCase();
            const align = alignRaw === "right" || alignRaw === "center" ? alignRaw : "left";
            const sortable = rec.sortable !== false;
            return { key, label, align, sortable };
          }
          return { key: String(idx), label: String(idx), align: "left" as const, sortable: true };
        });
      }
      const rawRows = unwrapBinding(rowsProp());
      if (Array.isArray(rawRows) && rawRows.length > 0) {
        const first = rawRows[0];
        if (first && typeof first === "object" && !Array.isArray(first)) {
          return Object.keys(first as Record<string, unknown>).map((key) => ({
            key,
            label: key,
            align: "left" as const,
            sortable: true,
          }));
        }
      }
      return [];
    });

    const normalizedRows = computed<Record<string, unknown>[]>(() => {
      const raw = unwrapBinding(rowsProp());
      if (!Array.isArray(raw)) return [];
      const cols = columns();
      const cap = clamp(unwrapNumber(maxRowsProp()) ?? 100, 1, 500);
      const list: Record<string, unknown>[] = raw.slice(0, cap).map((entry): Record<string, unknown> => {
        if (Array.isArray(entry)) {
          const obj: Record<string, unknown> = {};
          for (let i = 0; i < cols.length; i += 1) {
            obj[cols[i]!.key] = entry[i];
          }
          return obj;
        }
        if (entry && typeof entry === "object") {
          return entry as Record<string, unknown>;
        }
        return { value: entry };
      });

      const currentSort = sortState();
      if (!currentSort) return list;
      const dir = currentSort.dir === "asc" ? 1 : -1;
      const key = currentSort.key;
      return [...list].sort((a, b) => {
        const va = a[key];
        const vb = b[key];
        const na = typeof va === "number" ? va : Number(va);
        const nb = typeof vb === "number" ? vb : Number(vb);
        if (Number.isFinite(na) && Number.isFinite(nb) && va !== "" && vb !== "") {
          return (na - nb) * dir;
        }
        return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
      });
    });

    const caption = computed(() => unwrapOptionalString(captionProp()) ?? "");
    const striped = computed(() => unwrapBoolean(stripedProp()) ?? true);
    const rowActionName = computed(() => {
      const raw = unwrapBinding(rowActionProp());
      if (typeof raw === "string" && raw.trim()) return raw.trim();
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const name = (raw as Record<string, unknown>).name;
        if (typeof name === "string" && name.trim()) return name.trim();
      }
      return "";
    });

    const toggleSort = (col: TableColumnSpec) => {
      if (!col.sortable) return;
      const cur = sortState();
      if (!cur || cur.key !== col.key) {
        sortState.set({ key: col.key, dir: "asc" });
      } else if (cur.dir === "asc") {
        sortState.set({ key: col.key, dir: "desc" });
      } else {
        sortState.set(null);
      }
    };

    const alignClass = (align: "left" | "center" | "right") =>
      align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-1.5 rounded-lg border border-border/60 bg-background/40"
      >
        <If when={Boolean(caption())}>
          <View class="border-b border-border/50 px-3 py-2">
            <Text class="text-xs font-medium text-foreground">{caption()}</Text>
          </View>
        </If>
        <Scroll horizontal class="w-full">
          <Table testID={`${props.testId}:table`} class="w-full">
            <If when={columns().length > 0}>
              <TableHeader class="border-b border-border/70 bg-muted/40">
                <TableRow class="flex-row">
                  <Each of={columns()} key={(c) => c.key}>
                    {(col) => {
                      const indicator = () => {
                        const cur = sortState();
                        if (!cur || cur.key !== col().key) return "";
                        return cur.dir === "asc" ? " ▲" : " ▼";
                      };
                      return (
                        <TableHead class="min-w-[84px] flex-1 px-3 py-2">
                          <Button
                            testID={`${props.testId}:sort:${col().key}`}
                            disabled={!col().sortable}
                            class="w-full"
                            onPress={() => toggleSort(col())}
                          >
                            <Text class={`text-[11px] font-semibold text-muted-foreground ${alignClass(col().align)}`}>
                              {`${col().label}${indicator()}`}
                            </Text>
                          </Button>
                        </TableHead>
                      );
                    }}
                  </Each>
                </TableRow>
              </TableHeader>
            </If>
            <TableBody>
              <If when={normalizedRows().length === 0}>
                <TableRow class="px-3 py-4">
                  <TableCell class="w-full">
                    <Text class="text-center text-xs text-muted-foreground">
                      {isZh(options.locale()) ? "暂无数据" : "No rows"}
                    </Text>
                  </TableCell>
                </TableRow>
              </If>
              <Each of={normalizedRows()} key={(_, idx) => String(idx)}>
                {(row, idx) => {
                  const actionName = () => rowActionName();
                  const rowBg = () => (striped() && idx() % 2 === 1 ? "bg-muted/20" : "");
                  return (
                    <TableRow class={`flex-row border-b border-border/40 last:border-b-0 ${rowBg()}`}>
                      <If when={Boolean(actionName())}>
                        <Button
                          testID={`${props.testId}:row:${idx()}`}
                          class="w-full flex-row hover:bg-accent/50"
                          onPress={() =>
                            options.onCustomAction(
                              actionName(),
                              { rowIndex: idx(), row: row() },
                              props.node.id,
                            )
                          }
                        >
                          <Each of={columns()} key={(c) => c.key}>
                            {(col) => (
                              <TableCell class="min-w-[84px] flex-1 px-3 py-2">
                                <Text class={`text-xs text-foreground ${alignClass(col().align)}`}>
                                  {formatNumber(row()[col().key])}
                                </Text>
                              </TableCell>
                            )}
                          </Each>
                        </Button>
                      </If>
                      <If when={!actionName()}>
                        <Each of={columns()} key={(c) => c.key}>
                          {(col) => (
                            <TableCell class="min-w-[84px] flex-1 px-3 py-2">
                              <Text style={{ userSelect: "text" }} class={`text-xs text-foreground ${alignClass(col().align)}`}>
                                {formatNumber(row()[col().key])}
                              </Text>
                            </TableCell>
                          )}
                        </Each>
                      </If>
                    </TableRow>
                  );
                }}
              </Each>
            </TableBody>
          </Table>
        </Scroll>
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 4. Code (Native syntax-highlighted read-only Editor + Copy button)
// ---------------------------------------------------------------------------

function createCodeRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigCode(props: A2uiComponentProps): JSX.Element {
    const codeProp = props.bridge.prop("code");
    const valueProp = props.bridge.prop("value");
    const languageProp = props.bridge.prop("language");
    const filenameProp = props.bridge.prop("filename");
    const lineNumbersProp = props.bridge.prop("lineNumbers");
    const maxHeightProp = props.bridge.prop("maxHeight");
    const weightProp = props.bridge.prop("weight");

    const copied = signal(false);

    const code = computed(() => {
      const a = unwrapBinding(codeProp());
      const b = unwrapBinding(valueProp());
      const raw = a !== undefined ? a : b;
      return raw === undefined || raw === null ? "" : String(raw);
    });
    const language = computed(() => unwrapOptionalString(languageProp()) ?? "text");
    const filename = computed(() => unwrapOptionalString(filenameProp()) ?? "");
    const lineNumbers = computed(() => unwrapBoolean(lineNumbersProp()) ?? true);
    const height = computed(() => {
      const cap = clamp(unwrapNumber(maxHeightProp()) ?? 300, 80, 600);
      const lines = Math.max(1, code().split("\n").length);
      return clamp(lines * 20 + 24, 64, cap);
    });

    const copyCode = () => {
      void Clipboard.writeText(code()).then(() => {
        copied.set(true);
        setTimeout(() => copied.set(false), 1600);
      }).catch(() => {});
    };

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full overflow-hidden rounded-lg border border-border/70 bg-background/60"
      >
        <View class="flex-row items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-3 py-1.5">
          <View class="min-w-0 flex-1 flex-row items-center gap-2">
            <If when={Boolean(filename())}>
              <Text style={{ numberOfLines: 1 }} class="font-mono text-[11px] font-medium text-foreground">
                {filename()}
              </Text>
            </If>
            <Text class="rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {language()}
            </Text>
          </View>
          <Button
            testID={`${props.testId}:copy`}
            class="rounded border border-border px-2 py-0.5 hover:bg-accent"
            onPress={copyCode}
          >
            <Text class="text-[10px] text-muted-foreground">
              {copied()
                ? (isZh(options.locale()) ? "已复制" : "Copied")
                : (isZh(options.locale()) ? "复制" : "Copy")}
            </Text>
          </Button>
        </View>
        <Editor
          testID={`${props.testId}:editor`}
          value={code()}
          language={language()}
          readOnly
          lineNumbers={lineNumbers()}
          softWrap
          folding={false}
          activeLine={false}
          scrollBeyondLastLine={false}
          fontSize={12}
          style={{ height: height() }}
          class="w-full"
        />
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 5. DiffView (Native nsh/base DiffView)
// ---------------------------------------------------------------------------

function createDiffViewRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigDiffView(props: A2uiComponentProps): JSX.Element {
    const oldValueProp = props.bridge.prop("oldValue");
    const beforeProp = props.bridge.prop("before");
    const newValueProp = props.bridge.prop("newValue");
    const afterProp = props.bridge.prop("after");
    const patchProp = props.bridge.prop("patch");
    const languageProp = props.bridge.prop("language");
    const layoutProp = props.bridge.prop("layout");
    const filenameProp = props.bridge.prop("filename");
    const heightProp = props.bridge.prop("height");
    const weightProp = props.bridge.prop("weight");

    const oldValue = computed(() => {
      const a = unwrapBinding(oldValueProp());
      const b = unwrapBinding(beforeProp());
      const v = a !== undefined ? a : b;
      return v === undefined || v === null ? undefined : String(v);
    });
    const newValue = computed(() => {
      const a = unwrapBinding(newValueProp());
      const b = unwrapBinding(afterProp());
      const v = a !== undefined ? a : b;
      return v === undefined || v === null ? undefined : String(v);
    });
    const patch = computed(() => unwrapOptionalString(patchProp()));
    const language = computed(() => unwrapOptionalString(languageProp()) ?? undefined);
    const filename = computed(() => unwrapOptionalString(filenameProp()) ?? "");
    const layout = computed<"split" | "unified">(() => {
      const raw = (unwrapOptionalString(layoutProp()) ?? "").trim().toLowerCase();
      if (raw === "split") return options.host === "mobile" ? "unified" : "split";
      if (raw === "unified") return "unified";
      return options.host === "mobile" ? "unified" : "split";
    });
    const height = computed(() => {
      const explicit = unwrapNumber(heightProp());
      if (explicit !== undefined) return clamp(explicit, 100, 560);
      const sample = patch() ?? `${oldValue() ?? ""}\n${newValue() ?? ""}`;
      const lines = Math.max(4, sample.split("\n").length);
      return clamp(lines * 21 + 28, 120, 340);
    });

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full overflow-hidden rounded-lg border border-border/70 bg-background/60"
      >
        <If when={Boolean(filename())}>
          <View class="border-b border-border/60 bg-muted/40 px-3 py-1.5">
            <Text style={{ numberOfLines: 1 }} class="font-mono text-[11px] font-medium text-foreground">
              {filename()}
            </Text>
          </View>
        </If>
        <DiffView
          testID={`${props.testId}:diff`}
          oldValue={oldValue()}
          newValue={newValue()}
          patch={oldValue() === undefined && newValue() === undefined ? patch() : undefined}
          language={language()}
          layout={layout()}
          lineNumbers
          softWrap
          fontSize={12}
          style={{ height: height() }}
          class="w-full"
        />
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 6. Progress (Native nsh/base Progress + optional label/valueText/tone)
// ---------------------------------------------------------------------------

function createProgressRenderer(): A2uiComponentRenderer {
  return function PigProgress(props: A2uiComponentProps): JSX.Element {
    const valueProp = props.bridge.prop("value");
    const maxProp = props.bridge.prop("max");
    const labelProp = props.bridge.prop("label");
    const valueTextProp = props.bridge.prop("valueText");
    const toneProp = props.bridge.prop("tone");
    const indeterminateProp = props.bridge.prop("indeterminate");
    const weightProp = props.bridge.prop("weight");

    const max = computed(() => {
      const m = unwrapNumber(maxProp());
      return m !== undefined && m > 0 ? m : 100;
    });
    const percent = computed(() => {
      const v = unwrapNumber(valueProp()) ?? 0;
      return clamp((v / max()) * 100, 0, 100);
    });
    const label = computed(() => unwrapOptionalString(labelProp()) ?? "");
    const valueText = computed(() => {
      const custom = unwrapOptionalString(valueTextProp());
      if (custom !== undefined) return custom;
      if (unwrapBoolean(indeterminateProp())) return "";
      return `${Math.round(percent())}%`;
    });
    const indeterminate = computed(() => unwrapBoolean(indeterminateProp()) ?? false);
    const indicatorColor = computed(() => {
      const tone = (unwrapOptionalString(toneProp()) ?? "primary").trim().toLowerCase();
      return resolveColor(tone, String(token("primary")));
    });

    return (
      <View testID={props.testId} style={weightStyle(weightProp())} class="w-full gap-1.5">
        <If when={Boolean(label()) || Boolean(valueText())}>
          <View class="flex-row items-center justify-between gap-2">
            <Text class="text-xs font-medium text-foreground">{label()}</Text>
            <If when={Boolean(valueText())}>
              <Text class="font-mono text-xs text-muted-foreground">{valueText()}</Text>
            </If>
          </View>
        </If>
        <Progress
          testID={`${props.testId}:bar`}
          value={percent()}
          indeterminate={indeterminate()}
          accessibilityLabel={label() || "Progress"}
          class="w-full"
          trackClass="h-2 w-full overflow-hidden rounded-full bg-muted"
          indicatorClass="h-full rounded-full"
          indicatorStyle={{ backgroundColor: indicatorColor() }}
        />
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 7. Badge (Inline status pill OR full-width Callout banner when description set)
// ---------------------------------------------------------------------------

const BADGE_TONE_CLASSES: Record<string, { box: string; text: string }> = {
  neutral: {
    box: "border-border bg-muted/60",
    text: "text-muted-foreground",
  },
  info: {
    box: "border-primary/30 bg-primary/10",
    text: "text-primary",
  },
  success: {
    box: "border-chart-2/40 bg-chart-2/15",
    text: "text-chart-2",
  },
  warning: {
    box: "border-chart-4/40 bg-chart-4/15",
    text: "text-chart-4",
  },
  danger: {
    box: "border-destructive/35 bg-destructive/10",
    text: "text-destructive",
  },
};

function createBadgeRenderer(): A2uiComponentRenderer {
  return function PigBadge(props: A2uiComponentProps): JSX.Element {
    const textProp = props.bridge.prop("text");
    const labelProp = props.bridge.prop("label");
    const descriptionProp = props.bridge.prop("description");
    const toneProp = props.bridge.prop("tone");
    const variantProp = props.bridge.prop("variant");
    const weightProp = props.bridge.prop("weight");

    const title = computed(() => {
      const a = unwrapOptionalString(textProp());
      const b = unwrapOptionalString(labelProp());
      return a ?? b ?? "";
    });
    const description = computed(() => unwrapOptionalString(descriptionProp()) ?? "");
    const toneKey = computed(() => {
      const raw = (unwrapOptionalString(toneProp()) ?? unwrapOptionalString(variantProp()) ?? "neutral")
        .trim()
        .toLowerCase();
      if (raw === "error" || raw === "destructive") return "danger";
      if (raw === "primary") return "info";
      return BADGE_TONE_CLASSES[raw] ? raw : "neutral";
    });
    const styles = computed(() => BADGE_TONE_CLASSES[toneKey()] ?? BADGE_TONE_CLASSES.neutral!);

    return (
      <View testID={props.testId} style={weightStyle(weightProp())}>
        <If when={Boolean(description())}>
          <View class={`w-full gap-1 rounded-lg border px-3 py-2 ${styles().box}`}>
            <If when={Boolean(title())}>
              <Text class={`text-xs font-semibold ${styles().text}`}>{title()}</Text>
            </If>
            <Text class="text-xs leading-5 text-foreground">{description()}</Text>
          </View>
        </If>
        <If when={!description()}>
          <View class={`self-start rounded-full border px-2.5 py-0.5 ${styles().box}`}>
            <Text class={`text-[11px] font-medium ${styles().text}`}>{title()}</Text>
          </View>
        </If>
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 8. Tree (Native nsh/base Tree)
// ---------------------------------------------------------------------------

interface NormalizedTreeData {
  readonly items: TreeItem[];
  readonly allIds: string[];
  readonly badges: Record<string, string>;
  readonly labels: Record<string, string>;
}

function normalizeTreeItems(raw: unknown): NormalizedTreeData {
  const allIds: string[] = [];
  const badges: Record<string, string> = {};
  const labels: Record<string, string> = {};

  const walk = (list: unknown, prefix: string): TreeItem[] => {
    if (!Array.isArray(list)) return [];
    const out: TreeItem[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : `${prefix}_${i}`;
      const label = String(rec.label ?? rec.name ?? id);
      allIds.push(id);
      labels[id] = label;
      if (typeof rec.badge === "string" && rec.badge.trim()) {
        badges[id] = rec.badge.trim();
      }
      const children = walk(rec.children, id);
      out.push({
        id,
        label,
        ...(children.length > 0 ? { children } : {}),
        ...(rec.expandable === true ? { expandable: true } : {}),
        ...(rec.disabled === true ? { disabled: true } : {}),
      });
    }
    return out;
  };

  return { items: walk(raw, "n"), allIds, badges, labels };
}

function createTreeRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigTree(props: A2uiComponentProps): JSX.Element {
    const itemsProp = props.bridge.prop("items");
    const defaultExpandedProp = props.bridge.prop("defaultExpanded");
    const expandAllProp = props.bridge.prop("expandAll");
    const selectedProp = props.bridge.prop("selected");
    const heightProp = props.bridge.prop("height");
    const selectActionProp = props.bridge.prop("selectAction");
    const weightProp = props.bridge.prop("weight");

    const treeData = computed(() => normalizeTreeItems(unwrapBinding(itemsProp())));
    const defaultExpanded = computed<string[]>(() => {
      if (unwrapBoolean(expandAllProp())) return treeData().allIds;
      const raw = unwrapBinding(defaultExpandedProp());
      if (Array.isArray(raw)) return raw.map((v) => String(v));
      return treeData().items.map((item) => item.id);
    });
    const controlledSelected = computed(() => unwrapOptionalString(selectedProp()));
    const localSelected = signal<string | null>(null);
    const activeSelected = computed(() => controlledSelected() ?? localSelected());
    const height = computed(() => {
      const explicit = unwrapNumber(heightProp());
      if (explicit !== undefined) return clamp(explicit, 100, 480);
      const count = Math.max(3, treeData().allIds.length);
      return clamp(count * 30 + 16, 120, 280);
    });

    const selectActionName = computed(() => {
      const raw = unwrapBinding(selectActionProp());
      if (typeof raw === "string" && raw.trim()) return raw.trim();
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const name = (raw as Record<string, unknown>).name;
        if (typeof name === "string" && name.trim()) return name.trim();
      }
      return "";
    });

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full overflow-hidden rounded-lg border border-border/60 bg-background/40 p-1.5"
      >
        <Tree
          testID={`${props.testId}:tree`}
          items={treeData().items}
          defaultExpanded={defaultExpanded()}
          selected={activeSelected()}
          reveal
          style={{ height: height() }}
          class="w-full"
          listClass="gap-0.5"
          itemClass="group flex-row items-center rounded-md px-2 py-1 hover:bg-accent/60 selected:bg-accent"
          renderItem={(entry) => {
            const badge = () => treeData().badges[entry.id] ?? "";
            return (
              <View
                style={{ paddingLeft: entry.depth * 16 }}
                class="min-w-0 flex-1 flex-row items-center justify-between gap-2"
              >
                <View class="min-w-0 flex-1 flex-row items-center gap-1.5">
                  <Text class="w-3 text-center text-[10px] text-muted-foreground">
                    {entry.folder ? "▸" : "•"}
                  </Text>
                  <Text style={{ numberOfLines: 1 }} class="min-w-0 flex-1 text-xs text-foreground">
                    {entry.label}
                  </Text>
                </View>
                <If when={Boolean(badge())}>
                  <Text class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {badge()}
                  </Text>
                </If>
              </View>
            );
          }}
          onSelectedChange={({ selected }) => {
            localSelected.set(selected);
            const actionName = selectActionName();
            if (actionName) {
              options.onCustomAction(
                actionName,
                { id: selected, label: treeData().labels[selected] ?? selected },
                props.node.id,
              );
            }
          }}
        />
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// Unified ComponentRegistry builder (Basic 18 + Extended 8 on both catalog IDs)
// ---------------------------------------------------------------------------

export function createExtendedComponentRegistry(
  options: ExtendedCatalogOptions,
): ComponentRegistry {
  const registry = createBasicCatalogRegistry();
  const extendedRenderers: Record<string, A2uiComponentRenderer> = {
    Plot: createPlotRenderer(options),
    Canvas: createCanvasRenderer(),
    DataTable: createDataTableRenderer(options),
    Code: createCodeRenderer(options),
    DiffView: createDiffViewRenderer(options),
    Progress: createProgressRenderer(),
    Badge: createBadgeRenderer(),
    Tree: createTreeRenderer(options),
  };

  // Register extended components directly on BASIC_CATALOG_V1_ID so any surface
  // using the default Basic Catalog ID can seamlessly mix basic + extended nodes.
  registry.registerCatalog(BASIC_CATALOG_V1_ID, extendedRenderers);

  // Mirror all basic + extended renderers onto PIG_EXTENDED_CATALOG_ID as well.
  for (const typeName of registry.componentTypes(BASIC_CATALOG_V1_ID)) {
    const renderer = registry.resolve(BASIC_CATALOG_V1_ID, typeName);
    if (renderer) {
      registry.register(PIG_EXTENDED_CATALOG_ID, typeName, renderer);
    }
  }

  return registry;
}
