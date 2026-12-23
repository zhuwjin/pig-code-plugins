import {
  BASIC_CATALOG_V1_ID,
  BasicText,
  Catalog,
  CatalogRegistry,
  ComponentRegistry,
  createBasicCatalogRegistry,
  extractChildNodes,
  mapAlign,
  mapJustify,
  parseA2uiMarkdown,
  unwrapBinding,
  unwrapBoolean,
  unwrapNumber,
  unwrapOptionalString,
  unwrapString,
  weightStyle,
  type A2uiComponentProps,
  type A2uiComponentRenderer,
  type JsonObject,
} from "a2ui-nsh";
import {
  Canvas,
  Clipboard,
  OffscreenCanvas,
  Path2D,
  Scroll,
  Text,
  View,
  cleanup,
  computed,
  effect,
  signal,
  token,
  type CanvasRenderingContext2D,
  type JSX,
  type ViewStyle,
} from "nsh";
import {
  Controller as FlowController,
  NshFlowBackground,
  NshFlowControls,
  NshFlowHandle,
  NshFlowMiniMap,
  NshFlowView,
  type BackgroundVariant,
  type ControllerEdge,
  type ControllerNode,
  type EdgeKind,
  type NodeRender,
} from "nsh-flow";
import {
  GraphLegend,
  GraphView,
  createGraphController,
  type ColorBy,
  type GraphData,
  type GraphEdge,
  type GraphNode,
  type HierarchicalConfig,
  type LabelMode,
  type LayoutKind,
  type NodeSizing,
  type Selection,
} from "nsh-graph";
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
  TextView,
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
  readonly expanded?: boolean;
  readonly onCustomAction: (name: string, context: Record<string, unknown>, sourceId: string) => void;
  readonly onNotice?: (message: string, kind?: "info" | "success" | "error") => void;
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
  Graph: dynamicComponentSchema([
    "nodes",
    "edges",
    "layout",
    "direction",
    "title",
    "height",
    "colorBy",
    "labelMode",
    "arrows",
    "edgeLabels",
    "groupHulls",
    "stickyDrag",
    "showLegend",
    "showToolbar",
    "nodeSizing",
    "nodeAction",
    "selectAction",
  ]),
  Flow: dynamicComponentSchema([
    "nodes",
    "edges",
    "direction",
    "edgeKind",
    "title",
    "height",
    "background",
    "showMiniMap",
    "showControls",
    "showToolbar",
    "animated",
    "nodeAction",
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
  "Graph",
  "Flow",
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
    const height = computed(() => {
      const explicit = unwrapNumber(heightProp());
      const fallback = options.expanded ? 320 : 220;
      return clamp(explicit ?? fallback, 100, options.expanded ? 640 : 480);
    });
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

    const titleMarkdown = computed(() => {
      const raw = title();
      return raw ? parseA2uiMarkdown(raw) : undefined;
    });

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="min-w-0 w-full gap-1.5 rounded-lg border border-border/60 bg-background/40 p-3"
      >
        <If when={Boolean(title())}>
          <If
            when={Boolean(titleMarkdown()?.hasFormatting)}
            else={<Text class="text-xs font-medium text-foreground">{title()}</Text>}
          >
            <TextView
              document={titleMarkdown()?.document ?? { blocks: [] }}
              links="report"
              class="text-xs font-medium text-foreground"
            />
          </If>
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

function measureCanvasBounds(
  shapes: readonly CanvasShape[],
  baseWidth: number,
  baseHeight: number,
): { vw: number; vh: number } {
  let maxX = baseWidth;
  let maxY = baseHeight;
  for (let i = 0; i < shapes.length; i += 1) {
    const s = shapes[i]!;
    const type = (s.type ?? "").toLowerCase();
    let right = 0;
    let bottom = 0;
    switch (type) {
      case "rect":
      case "roundrect": {
        const x = Number(s.x ?? 0);
        const y = Number(s.y ?? 0);
        const w = Number(s.width ?? 0);
        const h = Number(s.height ?? 0);
        if (Number.isFinite(x) && Number.isFinite(w)) right = x + Math.max(0, w);
        if (Number.isFinite(y) && Number.isFinite(h)) bottom = y + Math.max(0, h);
        break;
      }
      case "circle":
      case "arc": {
        const x = Number(s.x ?? 0);
        const y = Number(s.y ?? 0);
        const r = Math.max(0, Number(s.r ?? s.radius ?? 0));
        if (Number.isFinite(x) && Number.isFinite(r)) right = x + r;
        if (Number.isFinite(y) && Number.isFinite(r)) bottom = y + r;
        break;
      }
      case "ellipse": {
        const x = Number(s.x ?? 0);
        const y = Number(s.y ?? 0);
        const rx = Math.max(0, Number(s.rx ?? s.r ?? 0));
        const ry = Math.max(0, Number(s.ry ?? s.r ?? 0));
        if (Number.isFinite(x) && Number.isFinite(rx)) right = x + rx;
        if (Number.isFinite(y) && Number.isFinite(ry)) bottom = y + ry;
        break;
      }
      case "line": {
        const x1 = Number(s.x1 ?? 0);
        const y1 = Number(s.y1 ?? 0);
        const x2 = Number(s.x2 ?? 0);
        const y2 = Number(s.y2 ?? 0);
        if (Number.isFinite(x1) && Number.isFinite(x2)) right = Math.max(x1, x2);
        if (Number.isFinite(y1) && Number.isFinite(y2)) bottom = Math.max(y1, y2);
        break;
      }
      case "polyline":
      case "polygon": {
        const pts = parsePoints(s.points);
        for (let j = 0; j < pts.length; j += 1) {
          if (pts[j]![0] > right) right = pts[j]![0];
          if (pts[j]![1] > bottom) bottom = pts[j]![1];
        }
        break;
      }
      case "text": {
        const x = Number(s.x ?? 0);
        const y = Number(s.y ?? 0);
        const fontSize = clamp(Number(s.fontSize ?? 12), 8, 64);
        if (Number.isFinite(x)) right = x + fontSize;
        if (Number.isFinite(y)) bottom = y + fontSize;
        break;
      }
    }
    if (right > maxX) maxX = right + 12;
    if (bottom > maxY) maxY = bottom + 12;
  }
  return {
    vw: clamp(Math.ceil(maxX), 100, 2400),
    vh: clamp(Math.ceil(maxY), 80, 2400),
  };
}

function paintCanvasScene(
  cx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vw: number,
  vh: number,
  bg: string | undefined,
  showGrid: boolean,
  shapes: readonly CanvasShape[],
): void {
  cx.clearRect(0, 0, w, h);
  if (bg && bg !== "transparent") {
    cx.fillStyle = resolveColor(bg);
    cx.fillRect(0, 0, w, h);
  }

  // Uniform aspect-preserving fit centered inside the canvas so diagrams never distort or clip.
  const scale = Math.min(w / vw, h / vh);
  const offsetX = (w - vw * scale) / 2;
  const offsetY = (h - vh * scale) / 2;

  cx.save();
  cx.translate(offsetX, offsetY);
  cx.scale(scale, scale);

  if (showGrid) {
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

  for (let i = 0; i < shapes.length; i += 1) {
    drawShape(cx, shapes[i]!);
  }
  cx.restore();
}

async function copyBlobToClipboard(
  blob: Blob,
  locale: string,
  onNotice?: (message: string, kind?: "info" | "success" | "error") => void,
): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  try {
    await Clipboard.writeImage(url);
    onNotice?.(isZh(locale) ? "已复制 PNG 图片到剪贴板" : "Copied PNG image to clipboard", "success");
    return true;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function createCanvasRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigCanvas(props: A2uiComponentProps): JSX.Element {
    const shapesProp = props.bridge.prop("shapes");
    const widthProp = props.bridge.prop("width");
    const heightProp = props.bridge.prop("height");
    const backgroundProp = props.bridge.prop("background");
    const showGridProp = props.bridge.prop("showGrid");
    const captionProp = props.bridge.prop("caption");
    const weightProp = props.bridge.prop("weight");

    const measuredWidth = signal(0);
    const copied = signal(false);

    const logicalWidth = computed(() => clamp(unwrapNumber(widthProp()) ?? 400, 100, 2400));
    const logicalHeight = computed(() => clamp(unwrapNumber(heightProp()) ?? 220, 80, 2400));
    const showGrid = computed(() => unwrapBoolean(showGridProp()) ?? false);
    const caption = computed(() => unwrapOptionalString(captionProp()) ?? "");
    const shapes = computed<CanvasShape[]>(() => {
      const raw = unwrapBinding(shapesProp());
      if (!Array.isArray(raw)) return [];
      return raw.filter((item): item is CanvasShape => Boolean(item && typeof item === "object" && !Array.isArray(item)));
    });
    const bounds = computed(() =>
      measureCanvasBounds(shapes(), logicalWidth(), logicalHeight()),
    );
    const displayHeight = computed(() => {
      const { vw, vh } = bounds();
      const cw = measuredWidth();
      const maxH = options.expanded ? 980 : 860;
      if (cw > 0) {
        const aspectHeight = Math.round((cw * vh) / vw);
        return clamp(aspectHeight, 100, maxH);
      }
      return clamp(vh, 100, options.expanded ? 880 : 760);
    });

    const handleCopyImage = async () => {
      try {
        const { vw, vh } = bounds();
        const offscreen = new OffscreenCanvas(vw, vh);
        const cx = offscreen.getContext("2d");
        if (!cx) return;
        const bg = unwrapOptionalString(backgroundProp()) ?? String(token("background"));
        paintCanvasScene(cx, vw, vh, vw, vh, bg, showGrid(), shapes());
        const blob = await offscreen.convertToBlob({ type: "image/png", scale: 2 });
        await copyBlobToClipboard(blob, options.locale(), options.onNotice);
        copied.set(true);
        setTimeout(() => copied.set(false), 1800);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        options.onNotice?.(
          isZh(options.locale()) ? `导出图片失败：${msg}` : `Export PNG failed: ${msg}`,
          "error",
        );
      }
    };

    const zh = () => isZh(options.locale());

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-1.5 rounded-lg border border-border/60 bg-background/40 p-2.5"
      >
        <View
          class="w-full overflow-hidden rounded-md"
          onLayout={(e) => {
            const w = e.bounds.size.width;
            if (w > 0 && Math.abs(w - measuredWidth()) >= 2) {
              measuredWidth.set(w);
            }
          }}
        >
          <Canvas
            testID={`${props.testId}:canvas`}
            role="image"
            accessibilityLabel={caption() || "Canvas"}
            style={{ width: "100%", height: displayHeight() }}
            draw={(cx, size) => {
              const { vw, vh } = bounds();
              const w = size.width > 0 ? size.width : vw;
              const h = size.height > 0 ? size.height : vh;
              paintCanvasScene(
                cx,
                w,
                h,
                vw,
                vh,
                unwrapOptionalString(backgroundProp()),
                showGrid(),
                shapes(),
              );
            }}
          />
        </View>
        <If when={Boolean(caption()) || shapes().length > 0}>
          <View class="flex-row items-center justify-between gap-2">
            <Text class="min-w-0 flex-1 text-[11px] text-muted-foreground">{caption()}</Text>
            <If when={shapes().length > 0}>
              <View
                role="button"
                testID={`${props.testId}:copy-image`}
                onPress={() => void handleCopyImage()}
                class="shrink-0 rounded border border-border/60 bg-background/60 px-2 py-0.5 hover:bg-accent/60"
              >
                <Text class="text-[10px] text-muted-foreground">
                  {copied() ? (zh() ? "已复制" : "Copied") : (zh() ? "复制图片" : "Copy PNG")}
                </Text>
              </View>
            </If>
          </View>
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
      <View testID={props.testId} class="min-w-0 max-w-full" style={weightStyle(weightProp())}>
        <If when={Boolean(description())}>
          <View class={`min-w-0 w-full gap-1 rounded-lg border px-3 py-2 ${styles().box}`}>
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
// 9. Graph (Native interactive network / architecture / flowchart graph via nsh-graph)
// ---------------------------------------------------------------------------

function normalizeLayoutKind(raw: unknown, hasDirection: boolean): LayoutKind {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "force" || lower === "physics" || lower === "network") return "force";
    if (
      lower === "hierarchical" ||
      lower === "hierarchy" ||
      lower === "dag" ||
      lower === "tree" ||
      lower === "layered" ||
      lower === "flowchart"
    ) {
      return "hierarchical";
    }
    if (lower === "circular" || lower === "circle" || lower === "ring") return "circular";
    if (lower === "grid" || lower === "matrix") return "grid";
  }
  return hasDirection ? "hierarchical" : "force";
}

function normalizeHierarchicalDirection(raw: unknown): HierarchicalConfig["direction"] {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "down" || lower === "tb" || lower === "td" || lower === "top-to-bottom") {
      return "down";
    }
    if (lower === "up" || lower === "bt" || lower === "bottom-to-top") return "up";
    if (lower === "right" || lower === "lr" || lower === "left-to-right") return "right";
    if (lower === "left" || lower === "rl" || lower === "right-to-left") return "left";
  }
  return "down";
}

function normalizeActionName(raw: unknown): string {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const name = (raw as Record<string, unknown>).name;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return "";
}

function normalizeGraphData(
  rawNodes: unknown,
  rawEdges: unknown,
): {
  data: GraphData;
  hasCategories: boolean;
  hasGroups: boolean;
  hasEdgeCaptions: boolean;
} {
  const nodes: GraphNode[] = [];
  const seenIds = new Set<string>();
  let hasCategories = false;
  let hasGroups = false;
  let hasEdgeCaptions = false;

  if (Array.isArray(rawNodes)) {
    for (let i = 0; i < rawNodes.length; i += 1) {
      const entry = rawNodes[i];
      if (typeof entry === "string" && entry.trim()) {
        const id = entry.trim();
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        nodes.push({ id, caption: id });
        continue;
      }
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const rawId = rec.id ?? rec.key ?? rec.name ?? rec.label ?? rec.caption;
      const id = rawId !== undefined && rawId !== null ? String(rawId).trim() : "";
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);

      const rawCaption = rec.caption ?? rec.label ?? rec.name ?? rec.title;
      const caption =
        rawCaption !== undefined && rawCaption !== null && String(rawCaption).trim()
          ? String(rawCaption).trim()
          : id;

      const rawCategory = rec.category ?? rec.type ?? rec.role ?? rec.kind;
      const category =
        typeof rawCategory === "string" && rawCategory.trim() ? rawCategory.trim() : undefined;
      if (category) hasCategories = true;

      const rawGroup = rec.group ?? rec.cluster ?? rec.layer;
      const group =
        typeof rawGroup === "string" && rawGroup.trim() ? rawGroup.trim() : undefined;
      if (group) hasGroups = true;

      const rawColor = rec.color ?? rec.fill ?? rec.tone;
      const color =
        typeof rawColor === "string" && rawColor.trim() ? resolveColor(rawColor) : undefined;

      const rawSize = rec.size ?? rec.radius ?? rec.r;
      const size =
        typeof rawSize === "number" && Number.isFinite(rawSize)
          ? clamp(rawSize, 8, 48)
          : undefined;

      const x = typeof rec.x === "number" && Number.isFinite(rec.x) ? rec.x : undefined;
      const y = typeof rec.y === "number" && Number.isFinite(rec.y) ? rec.y : undefined;
      const pinned = typeof rec.pinned === "boolean" ? rec.pinned : undefined;

      nodes.push({
        id,
        caption,
        ...(category !== undefined ? { category } : {}),
        ...(group !== undefined ? { group } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(size !== undefined ? { size } : {}),
        ...(pinned !== undefined ? { pinned } : {}),
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        ...(rec.data !== undefined ? { data: rec.data } : {}),
      });
    }
  }

  const edges: GraphEdge[] = [];
  if (Array.isArray(rawEdges)) {
    for (let i = 0; i < rawEdges.length; i += 1) {
      const entry = rawEdges[i];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const rawFrom = rec.from ?? rec.source ?? rec.src;
      const rawTo = rec.to ?? rec.target ?? rec.dst;
      const from = rawFrom !== undefined && rawFrom !== null ? String(rawFrom).trim() : "";
      const to = rawTo !== undefined && rawTo !== null ? String(rawTo).trim() : "";
      if (!from || !to) continue;

      // Auto-materialize endpoint nodes referenced only in edges so graphs never break.
      if (!seenIds.has(from)) {
        seenIds.add(from);
        nodes.push({ id: from, caption: from });
      }
      if (!seenIds.has(to)) {
        seenIds.add(to);
        nodes.push({ id: to, caption: to });
      }

      const rawId = rec.id;
      const id = typeof rawId === "string" && rawId.trim() ? rawId.trim() : undefined;
      const rawCaption = rec.caption ?? rec.label ?? rec.relation ?? rec.type;
      const caption =
        rawCaption !== undefined && rawCaption !== null && String(rawCaption).trim()
          ? String(rawCaption).trim()
          : undefined;
      if (caption) hasEdgeCaptions = true;

      const rawColor = rec.color ?? rec.stroke;
      const color =
        typeof rawColor === "string" && rawColor.trim() ? resolveColor(rawColor) : undefined;
      const rawWidth = rec.width ?? rec.weight;
      const width =
        typeof rawWidth === "number" && Number.isFinite(rawWidth)
          ? clamp(rawWidth, 0.5, 8)
          : undefined;

      edges.push({
        ...(id !== undefined ? { id } : {}),
        from,
        to,
        ...(caption !== undefined ? { caption } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(rec.data !== undefined ? { data: rec.data } : {}),
      });
    }
  }

  return { data: { nodes, edges }, hasCategories, hasGroups, hasEdgeCaptions };
}

const GRAPH_LAYOUTS: readonly LayoutKind[] = ["force", "hierarchical", "circular", "grid"];

function graphLayoutLabel(kind: LayoutKind, zh: boolean): string {
  switch (kind) {
    case "force":
      return zh ? "力导向" : "Force";
    case "hierarchical":
      return zh ? "层级" : "Hierarchy";
    case "circular":
      return zh ? "环形" : "Circular";
    case "grid":
      return zh ? "网格" : "Grid";
  }
}

function createGraphRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigGraph(props: A2uiComponentProps): JSX.Element {
    const nodesProp = props.bridge.prop("nodes");
    const edgesProp = props.bridge.prop("edges");
    const layoutProp = props.bridge.prop("layout");
    const directionProp = props.bridge.prop("direction");
    const titleProp = props.bridge.prop("title");
    const heightProp = props.bridge.prop("height");
    const colorByProp = props.bridge.prop("colorBy");
    const labelModeProp = props.bridge.prop("labelMode");
    const arrowsProp = props.bridge.prop("arrows");
    const edgeLabelsProp = props.bridge.prop("edgeLabels");
    const groupHullsProp = props.bridge.prop("groupHulls");
    const stickyDragProp = props.bridge.prop("stickyDrag");
    const showLegendProp = props.bridge.prop("showLegend");
    const showToolbarProp = props.bridge.prop("showToolbar");
    const nodeSizingProp = props.bridge.prop("nodeSizing");
    const nodeActionProp = props.bridge.prop("nodeAction");
    const selectActionProp = props.bridge.prop("selectAction");
    const weightProp = props.bridge.prop("weight");

    const controller = createGraphController();
    const layoutOverride = signal<LayoutKind | null>(null);
    const selectedSummary = signal<string>("");

    const normalized = computed(() =>
      normalizeGraphData(unwrapBinding(nodesProp()), unwrapBinding(edgesProp())),
    );
    const title = computed(() => unwrapOptionalString(titleProp()) ?? "");
    const rawDirection = computed(() => unwrapOptionalString(directionProp()));
    const propLayout = computed<LayoutKind>(() =>
      normalizeLayoutKind(unwrapOptionalString(layoutProp()), Boolean(rawDirection())),
    );

    // Reset local toolbar layout override whenever the bound layout prop changes.
    let lastPropLayout: LayoutKind | null = null;
    effect(() => {
      const next = propLayout();
      if (lastPropLayout !== null && lastPropLayout !== next) {
        layoutOverride.set(null);
      }
      lastPropLayout = next;
    });

    const activeLayout = computed<LayoutKind>(() => layoutOverride() ?? propLayout());
    const hierarchicalConfig = computed<Partial<HierarchicalConfig>>(() => ({
      direction: normalizeHierarchicalDirection(rawDirection()),
      layerGap: 135,
      nodeGap: 145,
    }));
    const forceConfig = {
      linkDistance: 120,
      charge: -420,
      collidePadding: 24,
    };

    const edgeLabelsOverride = signal<boolean | null>(null);
    const groupHullsOverride = signal<boolean | null>(null);
    const copiedImage = signal(false);

    const handleCopyGraphImage = async () => {
      try {
        const blob = await controller.toImage({
          scale: 2,
          padding: 36,
          background: String(token("background")),
        });
        await copyBlobToClipboard(blob, options.locale(), options.onNotice);
        copiedImage.set(true);
        setTimeout(() => copiedImage.set(false), 1800);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        options.onNotice?.(
          isZh(options.locale()) ? `导出图片失败：${msg}` : `Export PNG failed: ${msg}`,
          "error",
        );
      }
    };

    const height = computed(() => {
      const explicit = unwrapNumber(heightProp());
      if (options.expanded) {
        const fallback = options.host === "mobile" ? 460 : 580;
        return clamp(Math.max(explicit ?? 0, fallback), 360, 820);
      }
      const fallback = options.host === "mobile" ? 280 : 360;
      return clamp(explicit ?? fallback, 200, 680);
    });

    const colorBy = computed<ColorBy>(() => {
      const raw = (unwrapOptionalString(colorByProp()) ?? "").trim().toLowerCase();
      if (raw === "group") return "group";
      if (raw === "category") return "category";
      const info = normalized();
      return !info.hasCategories && info.hasGroups ? "group" : "category";
    });

    const labelMode = computed<LabelMode>(() => {
      const raw = (unwrapOptionalString(labelModeProp()) ?? "").trim().toLowerCase();
      if (raw === "always" || raw === "never" || raw === "auto") return raw;
      return normalized().data.nodes.length <= 28 ? "always" : "auto";
    });

    const arrows = computed(() => unwrapBoolean(arrowsProp()) ?? true);
    const edgeLabels = computed(
      () => edgeLabelsOverride() ?? (unwrapBoolean(edgeLabelsProp()) ?? false),
    );
    const groupHulls = computed(() => {
      const override = groupHullsOverride();
      if (override !== null) return override;
      const explicit = unwrapBoolean(groupHullsProp());
      if (explicit !== undefined) return explicit;
      return activeLayout() === "force" && normalized().hasGroups;
    });
    const stickyDrag = computed(() => unwrapBoolean(stickyDragProp()) ?? false);
    const showLegend = computed(() => unwrapBoolean(showLegendProp()) ?? true);
    const showToolbar = computed(() => unwrapBoolean(showToolbarProp()) ?? true);

    const nodeSizing = computed<NodeSizing>(() => {
      const raw = unwrapBinding(nodeSizingProp());
      if (typeof raw === "string") {
        const lower = raw.trim().toLowerCase();
        if (lower === "fixed") return { kind: "fixed", radius: 20 };
      } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const rec = raw as Record<string, unknown>;
        if (rec.kind === "fixed") {
          const radius = clamp(Number(rec.radius ?? 20), 8, 48);
          return { kind: "fixed", radius };
        }
        if (rec.kind === "degree") {
          const min = clamp(Number(rec.min ?? 14), 8, 40);
          const max = clamp(Number(rec.max ?? 30), min, 48);
          return { kind: "degree", min, max };
        }
      }
      return { kind: "degree", min: 14, max: 28 };
    });

    const nodeActionName = computed(() => normalizeActionName(unwrapBinding(nodeActionProp())));
    const selectActionName = computed(() => normalizeActionName(unwrapBinding(selectActionProp())));

    const hasNamedLegend = computed(() => controller.legend().some((entry) => entry.key !== ""));
    const nodeCaptionById = computed(() => {
      const map: Record<string, string> = {};
      for (const n of normalized().data.nodes) {
        map[n.id] = n.caption ?? n.id;
      }
      return map;
    });

    const handleSelectionChange = (sel: Selection) => {
      const zh = isZh(options.locale());
      if (!sel) {
        selectedSummary.set("");
      } else if (sel.kind === "node") {
        const primary = sel.node;
        const label = primary.caption ?? primary.id;
        const tag = primary.category ?? primary.group;
        if (sel.nodes.length > 1) {
          selectedSummary.set(
            zh ? `已选 ${sel.nodes.length} 个节点（${label}）` : `${sel.nodes.length} nodes (${label})`,
          );
        } else {
          selectedSummary.set(
            tag ? `${label} · ${tag}` : label,
          );
        }
      } else if (sel.kind === "edge") {
        const captions = nodeCaptionById();
        const fromLabel = captions[sel.edge.from] ?? sel.edge.from;
        const toLabel = captions[sel.edge.to] ?? sel.edge.to;
        selectedSummary.set(
          sel.edge.caption
            ? `${fromLabel} → ${toLabel} (${sel.edge.caption})`
            : `${fromLabel} → ${toLabel}`,
        );
      } else if (sel.kind === "group") {
        selectedSummary.set(
          zh
            ? `分组 ${sel.group.label}（${sel.group.nodes.length} 个节点）`
            : `Group ${sel.group.label} (${sel.group.nodes.length} nodes)`,
        );
      } else if (sel.kind === "bundle") {
        selectedSummary.set(
          zh ? `${sel.edges.length} 条合并边` : `${sel.edges.length} bundled edges`,
        );
      }

      const actionName = selectActionName();
      if (!actionName || !sel) return;
      if (sel.kind === "node") {
        options.onCustomAction(
          actionName,
          {
            kind: "node",
            id: sel.node.id,
            caption: sel.node.caption ?? sel.node.id,
            category: sel.node.category ?? null,
            group: sel.node.group ?? null,
            selectedIds: sel.nodes.map((n) => n.id),
          },
          props.node.id,
        );
      } else if (sel.kind === "edge") {
        options.onCustomAction(
          actionName,
          {
            kind: "edge",
            id: sel.edge.id,
            from: sel.edge.from,
            to: sel.edge.to,
            caption: sel.edge.caption ?? null,
          },
          props.node.id,
        );
      } else if (sel.kind === "group") {
        options.onCustomAction(
          actionName,
          {
            kind: "group",
            id: sel.group.id,
            label: sel.group.label,
            count: sel.group.nodes.length,
          },
          props.node.id,
        );
      }
    };

    const handleNodeActivate = (node: GraphNode) => {
      const actionName = nodeActionName();
      if (!actionName) return;
      options.onCustomAction(
        actionName,
        {
          id: node.id,
          caption: node.caption ?? node.id,
          category: node.category ?? null,
          group: node.group ?? null,
          ...(node.data !== undefined ? { data: node.data } : {}),
        },
        props.node.id,
      );
    };

    const zh = () => isZh(options.locale());
    const statsLabel = computed(() => {
      const { nodes, edges } = normalized().data;
      return zh()
        ? `${nodes.length} 节点 · ${edges.length} 边`
        : `${nodes.length} nodes · ${edges.length} edges`;
    });

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-2 overflow-hidden rounded-lg border border-border/60 bg-background/40 p-2.5"
      >
        <If when={Boolean(title()) || showToolbar()}>
          <View class="flex-row flex-wrap items-center justify-between gap-2">
            <View class="min-w-0 flex-row items-center gap-2">
              <If when={Boolean(title())}>
                <Text class="text-xs font-medium text-foreground">{title()}</Text>
              </If>
              <Text class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                {statsLabel()}
              </Text>
            </View>
            <If when={showToolbar() && normalized().data.nodes.length > 0}>
              <View class="flex-row flex-wrap items-center gap-1">
                <View class="flex-row items-center rounded-md border border-border/60 bg-background/60 p-0.5">
                  <Each of={GRAPH_LAYOUTS} key={(k) => k}>
                    {(kind) => {
                      const active = () => activeLayout() === kind();
                      return (
                        <View
                          role="button"
                          testID={`${props.testId}:layout:${kind()}`}
                          onPress={() => {
                            layoutOverride.set(kind());
                            controller.fit();
                          }}
                          class={
                            active()
                              ? "rounded px-1.5 py-0.5 bg-primary"
                              : "rounded px-1.5 py-0.5 hover:bg-accent/60"
                          }
                        >
                          <Text
                            class={
                              active()
                                ? "text-[10px] font-medium text-primary-foreground"
                                : "text-[10px] text-muted-foreground"
                            }
                          >
                            {graphLayoutLabel(kind(), zh())}
                          </Text>
                        </View>
                      );
                    }}
                  </Each>
                </View>
                <View class="flex-row items-center gap-0.5">
                  <View
                    role="button"
                    testID={`${props.testId}:zoom-out`}
                    onPress={() => controller.zoomOut()}
                    class="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                  >
                    <Text class="font-mono text-[10px] text-foreground">−</Text>
                  </View>
                  <View
                    role="button"
                    testID={`${props.testId}:zoom-in`}
                    onPress={() => controller.zoomIn()}
                    class="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                  >
                    <Text class="font-mono text-[10px] text-foreground">+</Text>
                  </View>
                  <View
                    role="button"
                    testID={`${props.testId}:fit`}
                    onPress={() => controller.fit()}
                    class="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                  >
                    <Text class="text-[10px] text-foreground">{zh() ? "适应" : "Fit"}</Text>
                  </View>
                  <If when={normalized().hasEdgeCaptions}>
                    <View
                      role="button"
                      testID={`${props.testId}:toggle-edge-labels`}
                      onPress={() => edgeLabelsOverride.set(!edgeLabels())}
                      class={
                        edgeLabels()
                          ? "rounded border border-primary/50 bg-primary/15 px-1.5 py-0.5"
                          : "rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                      }
                    >
                      <Text class={edgeLabels() ? "text-[10px] text-primary" : "text-[10px] text-muted-foreground"}>
                        {zh() ? "边标签" : "Edges"}
                      </Text>
                    </View>
                  </If>
                  <If when={normalized().hasGroups}>
                    <View
                      role="button"
                      testID={`${props.testId}:toggle-hulls`}
                      onPress={() => groupHullsOverride.set(!groupHulls())}
                      class={
                        groupHulls()
                          ? "rounded border border-primary/50 bg-primary/15 px-1.5 py-0.5"
                          : "rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                      }
                    >
                      <Text class={groupHulls() ? "text-[10px] text-primary" : "text-[10px] text-muted-foreground"}>
                        {zh() ? "分组框" : "Hulls"}
                      </Text>
                    </View>
                  </If>
                  <View
                    role="button"
                    testID={`${props.testId}:copy-image`}
                    onPress={() => void handleCopyGraphImage()}
                    class="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                  >
                    <Text class="text-[10px] text-foreground">
                      {copiedImage() ? (zh() ? "已复制" : "Copied") : (zh() ? "复制图片" : "Copy PNG")}
                    </Text>
                  </View>
                </View>
              </View>
            </If>
          </View>
        </If>

        <If when={normalized().data.nodes.length === 0}>
          <Text class="py-8 text-center text-xs text-muted-foreground">
            {zh() ? "暂无关系图节点" : "No graph nodes"}
          </Text>
        </If>

        <If when={normalized().data.nodes.length > 0}>
          <View
            style={{ height: height() }}
            class="w-full overflow-hidden rounded-md border border-border/50 bg-card/40"
          >
            <GraphView
              testID={`${props.testId}:graph`}
              data={normalized().data}
              controller={controller}
              layout={activeLayout()}
              force={forceConfig}
              hierarchical={hierarchicalConfig()}
              colorBy={colorBy()}
              labelMode={labelMode()}
              nodeSizing={nodeSizing()}
              arrows={arrows()}
              edgeLabels={edgeLabels()}
              groupHulls={groupHulls()}
              stickyDrag={stickyDrag()}
              tooltips={options.host === "desktop"}
              onSelectionChange={handleSelectionChange}
              onNodeActivate={handleNodeActivate}
              accessibilityLabel={title() || "Graph"}
            />
          </View>

          <If when={(showLegend() && hasNamedLegend()) || Boolean(selectedSummary())}>
            <View class="flex-row flex-wrap items-center justify-between gap-2 px-0.5">
              <If when={showLegend() && hasNamedLegend()}>
                <GraphLegend
                  controller={controller}
                  maxItems={8}
                  emptyLabel={zh() ? "其他" : "Other"}
                />
              </If>
              <If when={Boolean(selectedSummary())}>
                <Text
                  testID={`${props.testId}:selected`}
                  class="rounded bg-accent/60 px-2 py-0.5 text-[11px] text-foreground"
                >
                  {selectedSummary()}
                </Text>
              </If>
            </View>
          </If>
        </If>
      </View>
    );
  };
}

// ---------------------------------------------------------------------------
// 10. Flow (Native interactive architecture / layered / flowchart diagram via nsh-flow)
// ---------------------------------------------------------------------------

interface FlowInputNode {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
  readonly badge?: string;
  readonly group?: string;
  readonly color?: string;
  readonly kind?: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly parentId?: string;
  readonly data?: unknown;
}

interface FlowInputEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly kind?: EdgeKind;
  readonly animated?: boolean;
  readonly arrow: boolean;
  readonly color?: string;
  readonly data?: unknown;
}

type FlowDirection = "TB" | "LR";

function normalizeFlowDirection(raw: unknown): FlowDirection {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "lr" || lower === "right" || lower === "horizontal" || lower === "left-to-right") {
      return "LR";
    }
  }
  return "TB";
}

function normalizeFlowEdgeKind(raw: unknown): EdgeKind {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "bezier") return "bezier";
    if (lower === "simplebezier" || lower === "simple-bezier") return "simpleBezier";
    if (lower === "step") return "step";
    if (lower === "straight") return "straight";
    if (lower === "smoothstep" || lower === "smooth-step" || lower === "orthogonal") {
      return "smoothStep";
    }
  }
  return "smoothStep";
}

function normalizeFlowBackground(raw: unknown): BackgroundVariant | "none" {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "none" || lower === "off" || lower === "false") return "none";
    if (lower === "lines" || lower === "grid") return "lines";
    if (lower === "cross") return "cross";
  }
  return "dots";
}

function normalizeFlowInputs(
  rawNodes: unknown,
  rawEdges: unknown,
  defaultEdgeKind: EdgeKind,
  defaultAnimated: boolean,
): { nodes: FlowInputNode[]; edges: FlowInputEdge[] } {
  const nodes: FlowInputNode[] = [];
  const seenIds = new Set<string>();

  if (Array.isArray(rawNodes)) {
    for (let i = 0; i < rawNodes.length; i += 1) {
      const entry = rawNodes[i];
      if (typeof entry === "string" && entry.trim()) {
        const id = entry.trim();
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        nodes.push({ id, label: id });
        continue;
      }
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const rawId = rec.id ?? rec.key ?? rec.name ?? rec.label ?? rec.caption;
      const id = rawId !== undefined && rawId !== null ? String(rawId).trim() : "";
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);

      const rawLabel = rec.label ?? rec.caption ?? rec.title ?? rec.name;
      const label =
        rawLabel !== undefined && rawLabel !== null && String(rawLabel).trim()
          ? String(rawLabel).trim()
          : id;
      const rawSub = rec.subtitle ?? rec.description ?? rec.detail;
      const subtitle =
        typeof rawSub === "string" && rawSub.trim() ? rawSub.trim() : undefined;
      const rawBadge = rec.badge ?? rec.tag ?? rec.category ?? rec.role;
      const badge =
        typeof rawBadge === "string" && rawBadge.trim() ? rawBadge.trim() : undefined;
      const rawGroup = rec.group ?? rec.layer ?? rec.cluster ?? rec.lane;
      const group =
        typeof rawGroup === "string" && rawGroup.trim() ? rawGroup.trim() : undefined;
      const rawColor = rec.color ?? rec.tone ?? rec.fill;
      const color =
        typeof rawColor === "string" && rawColor.trim() ? rawColor.trim() : undefined;
      const rawKind = rec.kind ?? rec.type;
      const kind =
        typeof rawKind === "string" && rawKind.trim() ? rawKind.trim() : undefined;
      const rawParent = rec.parentId ?? rec.parent;
      const parentId =
        typeof rawParent === "string" && rawParent.trim() ? rawParent.trim() : undefined;

      const x = typeof rec.x === "number" && Number.isFinite(rec.x) ? rec.x : undefined;
      const y = typeof rec.y === "number" && Number.isFinite(rec.y) ? rec.y : undefined;
      const width =
        typeof rec.width === "number" && Number.isFinite(rec.width)
          ? clamp(rec.width, 80, 900)
          : undefined;
      const height =
        typeof rec.height === "number" && Number.isFinite(rec.height)
          ? clamp(rec.height, 36, 600)
          : undefined;

      nodes.push({
        id,
        label,
        ...(subtitle !== undefined ? { subtitle } : {}),
        ...(badge !== undefined ? { badge } : {}),
        ...(group !== undefined ? { group } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(kind !== undefined ? { kind } : {}),
        ...(parentId !== undefined ? { parentId } : {}),
        ...(x !== undefined ? { x } : {}),
        ...(y !== undefined ? { y } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(rec.data !== undefined ? { data: rec.data } : {}),
      });
    }
  }

  const edges: FlowInputEdge[] = [];
  const edgeIds = new Set<string>();
  if (Array.isArray(rawEdges)) {
    for (let i = 0; i < rawEdges.length; i += 1) {
      const entry = rawEdges[i];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const rawSource = rec.source ?? rec.from ?? rec.src;
      const rawTarget = rec.target ?? rec.to ?? rec.dst;
      const source = rawSource !== undefined && rawSource !== null ? String(rawSource).trim() : "";
      const target = rawTarget !== undefined && rawTarget !== null ? String(rawTarget).trim() : "";
      if (!source || !target) continue;

      if (!seenIds.has(source)) {
        seenIds.add(source);
        nodes.push({ id: source, label: source });
      }
      if (!seenIds.has(target)) {
        seenIds.add(target);
        nodes.push({ id: target, label: target });
      }

      const baseId =
        typeof rec.id === "string" && rec.id.trim()
          ? rec.id.trim()
          : `e_${source}_${target}_${i}`;
      let id = baseId;
      let suffix = 1;
      while (edgeIds.has(id)) {
        id = `${baseId}_${suffix++}`;
      }
      edgeIds.add(id);

      const rawLabel = rec.label ?? rec.caption ?? rec.relation;
      const label =
        rawLabel !== undefined && rawLabel !== null && String(rawLabel).trim()
          ? String(rawLabel).trim()
          : undefined;
      const kind =
        typeof rec.kind === "string" || typeof rec.type === "string"
          ? normalizeFlowEdgeKind(rec.kind ?? rec.type)
          : defaultEdgeKind;
      const animated = typeof rec.animated === "boolean" ? rec.animated : defaultAnimated;
      const arrow = typeof rec.arrow === "boolean" ? rec.arrow : true;
      const rawColor = rec.color ?? rec.stroke;
      const color =
        typeof rawColor === "string" && rawColor.trim() ? resolveColor(rawColor) : undefined;

      edges.push({
        id,
        source,
        target,
        ...(label !== undefined ? { label } : {}),
        kind,
        animated,
        arrow,
        ...(color !== undefined ? { color } : {}),
        ...(rec.data !== undefined ? { data: rec.data } : {}),
      });
    }
  }

  return { nodes, edges };
}

function estimateFlowNodeSize(node: FlowInputNode): { width: number; height: number } {
  const textLen = Math.max(node.label.length, node.subtitle ? Math.min(28, node.subtitle.length) : 0);
  // Wide characters (CJK) occupy roughly 1.6x Latin width.
  let visualChars = 0;
  for (let i = 0; i < node.label.length; i += 1) {
    visualChars += node.label.charCodeAt(i) > 255 ? 1.65 : 1;
  }
  const computedW = clamp(Math.round(Math.max(visualChars, textLen * 0.9) * 8.5 + 48), 144, 240);
  const computedH = node.subtitle ? 68 : node.badge ? 62 : 50;
  return {
    width: node.width ?? computedW,
    height: node.height ?? computedH,
  };
}

const FLOW_ACCENT_PALETTE: readonly string[] = [
  "#3b82f6", // Blue
  "#14b8a6", // Teal
  "#8b5cf6", // Violet
  "#f59e0b", // Amber
  "#10b981", // Emerald
  "#f43f5e", // Rose
];

const FLOW_SEMANTIC_HEX: Record<string, string> = {
  "chart-1": "#3b82f6",
  "chart-2": "#14b8a6",
  "chart-3": "#8b5cf6",
  "chart-4": "#f59e0b",
  "chart-5": "#10b981",
  primary: "#3b82f6",
  accent: "#3b82f6",
  info: "#38bdf8",
  active: "#3b82f6",
  success: "#10b981",
  sorted: "#10b981",
  warning: "#f59e0b",
  compare: "#f59e0b",
  danger: "#f43f5e",
  destructive: "#f43f5e",
  error: "#f43f5e",
  swap: "#f43f5e",
  blue: "#3b82f6",
  cyan: "#06b6d4",
  teal: "#14b8a6",
  purple: "#8b5cf6",
  violet: "#8b5cf6",
  indigo: "#6366f1",
  amber: "#f59e0b",
  orange: "#f97316",
  green: "#10b981",
  emerald: "#10b981",
  pink: "#ec4899",
  rose: "#f43f5e",
  red: "#ef4444",
  muted: "#64748b",
  default: "#3b82f6",
};

function resolveFlowColor(raw: string): string {
  const trimmed = raw.trim();
  const mapped = FLOW_SEMANTIC_HEX[trimmed.toLowerCase()];
  if (mapped) return mapped;
  return resolveColor(trimmed, FLOW_ACCENT_PALETTE[0]!);
}

function withFlowAlpha(color: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const r = Number.parseInt(trimmed.slice(1, 3), 16);
    const g = Number.parseInt(trimmed.slice(3, 5), 16);
    const b = Number.parseInt(trimmed.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = Number.parseInt(trimmed[1]! + trimmed[1]!, 16);
    const g = Number.parseInt(trimmed[2]! + trimmed[2]!, 16);
    const b = Number.parseInt(trimmed[3]! + trimmed[3]!, 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i.exec(trimmed);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a})`;
  }
  // Safe translucent fallback so non-hex CSS strings never render as solid opaque blocks.
  return `rgba(59, 130, 246, ${a})`;
}

function buildFlowLayout(
  inputNodes: readonly FlowInputNode[],
  inputEdges: readonly FlowInputEdge[],
  direction: FlowDirection,
): { nodes: ControllerNode[]; edges: ControllerEdge[] } {
  const isLR = direction === "LR";
  const sourcePos = isLR ? ("right" as const) : ("bottom" as const);
  const targetPos = isLR ? ("left" as const) : ("top" as const);

  // Assign stable palette colors per group / badge so layers look cohesive.
  const bucketColor = new Map<string, string>();
  const colorForNode = (node: FlowInputNode, fallbackIndex: number): string => {
    if (node.color) return resolveFlowColor(node.color);
    const bucket = node.group ?? node.badge ?? "";
    if (bucket) {
      let existing = bucketColor.get(bucket);
      if (!existing) {
        existing = FLOW_ACCENT_PALETTE[bucketColor.size % FLOW_ACCENT_PALETTE.length]!;
        bucketColor.set(bucket, existing);
      }
      return existing;
    }
    return FLOW_ACCENT_PALETTE[fallbackIndex % FLOW_ACCENT_PALETTE.length]!;
  };

  const allExplicit =
    inputNodes.length > 0 &&
    inputNodes.every((n) => typeof n.x === "number" && typeof n.y === "number");

  const controllerNodes: ControllerNode[] = [];

  if (allExplicit) {
    for (let i = 0; i < inputNodes.length; i += 1) {
      const n = inputNodes[i]!;
      const sz = estimateFlowNodeSize(n);
      const accent = colorForNode(n, i);
      const isGroup = n.kind === "group";
      controllerNodes.push({
        id: n.id,
        x: n.x!,
        y: n.y!,
        width: sz.width,
        height: sz.height,
        selected: false,
        label: n.label,
        kind: isGroup ? "group" : "card",
        sourcePosition: sourcePos,
        targetPosition: targetPos,
        ...(n.parentId ? { parentId: n.parentId, extent: "parent" as const } : {}),
        ...(isGroup ? { zIndex: 0, selectable: false } : { zIndex: 10 }),
        data: {
          label: n.label,
          subtitle: n.subtitle ?? "",
          badge: n.badge ?? "",
          group: n.group ?? "",
          accent,
          direction,
          isGroup,
          userData: n.data ?? null,
        },
      });
    }
  } else {
    const hasGroups = inputNodes.some((n) => Boolean(n.group) && n.kind !== "group");

    if (hasGroups) {
      // Layered architecture auto-layout: preserve the order groups appear in `nodes`.
      const groupOrder: string[] = [];
      const byGroup = new Map<string, FlowInputNode[]>();
      const ungrouped: FlowInputNode[] = [];

      for (const n of inputNodes) {
        if (n.kind === "group") continue;
        if (n.group) {
          let list = byGroup.get(n.group);
          if (!list) {
            list = [];
            byGroup.set(n.group, list);
            groupOrder.push(n.group);
          }
          list.push(n);
        } else {
          ungrouped.push(n);
        }
      }
      if (ungrouped.length > 0) {
        const key = "__other__";
        groupOrder.push(key);
        byGroup.set(key, ungrouped);
      }

      const cardGapX = 28;
      const cardGapY = 24;
      const padX = 26;
      const padBottom = 24;
      const headerH = 44;
      const layerGapTB = 72;
      const layerGapLR = 120;

      // Uniform card size per diagram for crisp visual alignment.
      let maxCardW = 156;
      let maxCardH = 52;
      for (const n of inputNodes) {
        if (n.kind === "group") continue;
        const sz = estimateFlowNodeSize(n);
        if (sz.width > maxCardW) maxCardW = sz.width;
        if (sz.height > maxCardH) maxCardH = sz.height;
      }

      if (!isLR) {
        // Top-to-bottom horizontal layer bands.
        let maxBandWidth = 0;
        for (const g of groupOrder) {
          const members = byGroup.get(g)!;
          const rowW = members.length * maxCardW + Math.max(0, members.length - 1) * cardGapX + padX * 2;
          if (rowW > maxBandWidth) maxBandWidth = rowW;
        }
        maxBandWidth = Math.max(maxBandWidth, 340);

        let cursorY = 16;
        for (let gi = 0; gi < groupOrder.length; gi += 1) {
          const g = groupOrder[gi]!;
          const members = byGroup.get(g)!;
          const bandH = headerH + maxCardH + padBottom;
          const isRealGroup = g !== "__other__";
          const groupId = `__layer_${gi}`;
          const layerAccent = colorForNode(members[0]!, gi);

          if (isRealGroup) {
            controllerNodes.push({
              id: groupId,
              x: 16,
              y: cursorY,
              width: maxBandWidth,
              height: bandH,
              selected: false,
              label: g,
              kind: "group",
              selectable: false,
              connectable: false,
              zIndex: 0,
              data: {
                label: g,
                accent: layerAccent,
                direction,
                isGroup: true,
              },
            });
          }

          const contentW = members.length * maxCardW + Math.max(0, members.length - 1) * cardGapX;
          const startX = (maxBandWidth - contentW) / 2;

          for (let mi = 0; mi < members.length; mi += 1) {
            const n = members[mi]!;
            const accent = colorForNode(n, gi);
            const relX = startX + mi * (maxCardW + cardGapX);
            controllerNodes.push({
              id: n.id,
              x: isRealGroup ? relX : 16 + relX,
              y: isRealGroup ? headerH : cursorY + headerH,
              width: maxCardW,
              height: maxCardH,
              selected: false,
              label: n.label,
              kind: "card",
              sourcePosition: sourcePos,
              targetPosition: targetPos,
              ...(isRealGroup ? { parentId: groupId, extent: "parent" as const } : {}),
              zIndex: 10,
              data: {
                label: n.label,
                subtitle: n.subtitle ?? "",
                badge: n.badge ?? "",
                group: n.group ?? "",
                accent,
                direction,
                isGroup: false,
                userData: n.data ?? null,
              },
            });
          }
          cursorY += bandH + layerGapTB;
        }
      } else {
        // Left-to-right vertical layer columns.
        let maxColHeight = 0;
        for (const g of groupOrder) {
          const members = byGroup.get(g)!;
          const colH =
            headerH + members.length * maxCardH + Math.max(0, members.length - 1) * cardGapY + padBottom;
          if (colH > maxColHeight) maxColHeight = colH;
        }
        maxColHeight = Math.max(maxColHeight, 180);

        let cursorX = 16;
        const colW = maxCardW + padX * 2;
        for (let gi = 0; gi < groupOrder.length; gi += 1) {
          const g = groupOrder[gi]!;
          const members = byGroup.get(g)!;
          const isRealGroup = g !== "__other__";
          const groupId = `__layer_${gi}`;
          const layerAccent = colorForNode(members[0]!, gi);

          if (isRealGroup) {
            controllerNodes.push({
              id: groupId,
              x: cursorX,
              y: 16,
              width: colW,
              height: maxColHeight,
              selected: false,
              label: g,
              kind: "group",
              selectable: false,
              connectable: false,
              zIndex: 0,
              data: {
                label: g,
                accent: layerAccent,
                direction,
                isGroup: true,
              },
            });
          }

          const contentH = members.length * maxCardH + Math.max(0, members.length - 1) * cardGapY;
          const availH = maxColHeight - headerH - padBottom;
          const startY = headerH + Math.max(0, (availH - contentH) / 2);

          for (let mi = 0; mi < members.length; mi += 1) {
            const n = members[mi]!;
            const accent = colorForNode(n, gi);
            const relY = startY + mi * (maxCardH + cardGapY);
            controllerNodes.push({
              id: n.id,
              x: isRealGroup ? padX : cursorX + padX,
              y: isRealGroup ? relY : 16 + relY,
              width: maxCardW,
              height: maxCardH,
              selected: false,
              label: n.label,
              kind: "card",
              sourcePosition: sourcePos,
              targetPosition: targetPos,
              ...(isRealGroup ? { parentId: groupId, extent: "parent" as const } : {}),
              zIndex: 10,
              data: {
                label: n.label,
                subtitle: n.subtitle ?? "",
                badge: n.badge ?? "",
                group: n.group ?? "",
                accent,
                direction,
                isGroup: false,
                userData: n.data ?? null,
              },
            });
          }
          cursorX += colW + layerGapLR;
        }
      }
    } else {
      // Ungrouped DAG / flowchart topological layered layout.
      const regularNodes = inputNodes.filter((n) => n.kind !== "group");
      const outMap = new Map<string, string[]>();
      const inDeg = new Map<string, number>();
      for (const n of regularNodes) {
        outMap.set(n.id, []);
        inDeg.set(n.id, 0);
      }
      for (const e of inputEdges) {
        if (outMap.has(e.source) && inDeg.has(e.target) && e.source !== e.target) {
          outMap.get(e.source)!.push(e.target);
          inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
        }
      }

      const rank = new Map<string, number>();
      const queue: string[] = [];
      for (const n of regularNodes) {
        if ((inDeg.get(n.id) ?? 0) === 0) {
          rank.set(n.id, 0);
          queue.push(n.id);
        }
      }
      if (queue.length === 0 && regularNodes.length > 0) {
        rank.set(regularNodes[0]!.id, 0);
        queue.push(regularNodes[0]!.id);
      }

      let steps = 0;
      const maxSteps = regularNodes.length * Math.max(1, inputEdges.length + 1) * 2;
      while (queue.length > 0 && steps < maxSteps) {
        steps += 1;
        const curr = queue.shift()!;
        const currRank = rank.get(curr) ?? 0;
        for (const next of outMap.get(curr) ?? []) {
          const candidate = currRank + 1;
          const prev = rank.get(next);
          if (prev === undefined || (candidate > prev && candidate < regularNodes.length)) {
            rank.set(next, candidate);
            queue.push(next);
          }
        }
      }

      const layers = new Map<number, FlowInputNode[]>();
      let maxRank = 0;
      for (const n of regularNodes) {
        const r = rank.get(n.id) ?? 0;
        if (r > maxRank) maxRank = r;
        let bucket = layers.get(r);
        if (!bucket) {
          bucket = [];
          layers.set(r, bucket);
        }
        bucket.push(n);
      }

      let maxCardW = 156;
      let maxCardH = 52;
      for (const n of regularNodes) {
        const sz = estimateFlowNodeSize(n);
        if (sz.width > maxCardW) maxCardW = sz.width;
        if (sz.height > maxCardH) maxCardH = sz.height;
      }

      const gapCross = isLR ? 28 : 36;
      const gapMain = isLR ? 88 : 76;

      for (let r = 0; r <= maxRank; r += 1) {
        const bucket = layers.get(r);
        if (!bucket || bucket.length === 0) continue;
        const span =
          bucket.length * (isLR ? maxCardH : maxCardW) + Math.max(0, bucket.length - 1) * gapCross;
        const startCross = -span / 2;

        for (let i = 0; i < bucket.length; i += 1) {
          const n = bucket[i]!;
          const accent = colorForNode(n, r);
          const mainCoord = r * ((isLR ? maxCardW : maxCardH) + gapMain);
          const crossCoord = startCross + i * ((isLR ? maxCardH : maxCardW) + gapCross);
          controllerNodes.push({
            id: n.id,
            x: isLR ? mainCoord : crossCoord,
            y: isLR ? crossCoord : mainCoord,
            width: maxCardW,
            height: maxCardH,
            selected: false,
            label: n.label,
            kind: "card",
            sourcePosition: sourcePos,
            targetPosition: targetPos,
            zIndex: 10,
            data: {
              label: n.label,
              subtitle: n.subtitle ?? "",
              badge: n.badge ?? "",
              group: n.group ?? "",
              accent,
              direction,
              isGroup: false,
              userData: n.data ?? null,
            },
          });
        }
      }
    }
  }

  const controllerEdges: ControllerEdge[] = inputEdges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    selected: false,
    kind: e.kind,
    animated: e.animated ?? false,
    ...(e.label
      ? {
          label: e.label,
          labelShowBg: true,
          labelBgPadding: 4,
          labelBgRadius: 4,
        }
      : {}),
    ...(e.arrow
      ? {
          markerEnd: {
            kind: "arrowClosed" as const,
            ...(e.color ? { color: e.color } : {}),
          },
        }
      : {}),
    data: e.data ?? null,
  }));

  return { nodes: controllerNodes, edges: controllerEdges };
}

function createFlowRenderer(options: ExtendedCatalogOptions): A2uiComponentRenderer {
  return function PigFlow(props: A2uiComponentProps): JSX.Element {
    const nodesProp = props.bridge.prop("nodes");
    const edgesProp = props.bridge.prop("edges");
    const directionProp = props.bridge.prop("direction");
    const edgeKindProp = props.bridge.prop("edgeKind");
    const titleProp = props.bridge.prop("title");
    const heightProp = props.bridge.prop("height");
    const backgroundProp = props.bridge.prop("background");
    const showMiniMapProp = props.bridge.prop("showMiniMap");
    const showControlsProp = props.bridge.prop("showControls");
    const showToolbarProp = props.bridge.prop("showToolbar");
    const animatedProp = props.bridge.prop("animated");
    const nodeActionProp = props.bridge.prop("nodeAction");
    const selectActionProp = props.bridge.prop("selectAction");
    const weightProp = props.bridge.prop("weight");

    const controller = new FlowController({
      minZoom: 0.25,
      maxZoom: 2.2,
    });
    cleanup(() => {
      try {
        controller.dispose();
      } catch {
        // Ignore double dispose.
      }
    });

    const directionOverride = signal<FlowDirection | null>(null);
    const edgeKindOverride = signal<EdgeKind | null>(null);
    const selectedSummary = signal<string>("");

    const propDirection = computed<FlowDirection>(() =>
      normalizeFlowDirection(unwrapOptionalString(directionProp())),
    );
    const propEdgeKind = computed<EdgeKind>(() =>
      normalizeFlowEdgeKind(unwrapOptionalString(edgeKindProp())),
    );
    const activeDirection = computed<FlowDirection>(() => directionOverride() ?? propDirection());
    const activeEdgeKind = computed<EdgeKind>(() => edgeKindOverride() ?? propEdgeKind());
    const defaultAnimated = computed(() => unwrapBoolean(animatedProp()) ?? false);

    const parsed = computed(() =>
      normalizeFlowInputs(
        unwrapBinding(nodesProp()),
        unwrapBinding(edgesProp()),
        activeEdgeKind(),
        defaultAnimated(),
      ),
    );
    const layout = computed(() =>
      buildFlowLayout(parsed().nodes, parsed().edges, activeDirection()),
    );

    effect(() => {
      const next = layout();
      controller.setNodes(next.nodes);
      controller.setEdges(next.edges);
      if (next.nodes.length > 0) {
        controller.fitView({ padding: 0.1, minZoom: 0.28, maxZoom: 1.25 });
      }
    });

    const title = computed(() => unwrapOptionalString(titleProp()) ?? "");
    const bgVariant = computed(() => normalizeFlowBackground(unwrapOptionalString(backgroundProp())));
    const showControls = computed(() => unwrapBoolean(showControlsProp()) ?? true);
    const showToolbar = computed(() => unwrapBoolean(showToolbarProp()) ?? true);
    const showMiniMap = computed(() => {
      const explicit = unwrapBoolean(showMiniMapProp());
      if (explicit !== undefined) return explicit;
      return options.host === "desktop" && parsed().nodes.length >= 12;
    });
    const height = computed(() => {
      const explicit = unwrapNumber(heightProp());
      if (options.expanded) {
        const fallback = options.host === "mobile" ? 500 : 640;
        return clamp(Math.max(explicit ?? 0, fallback), 420, 900);
      }
      const groupCount = new Set(parsed().nodes.map((n) => n.group).filter(Boolean)).size;
      const autoDesktop = groupCount >= 4 ? 520 : groupCount >= 2 ? 420 : 380;
      const fallback = options.host === "mobile" ? 320 : autoDesktop;
      return clamp(explicit ?? fallback, 220, 760);
    });

    const nodeActionName = computed(() => normalizeActionName(unwrapBinding(nodeActionProp())));
    const selectActionName = computed(() => normalizeActionName(unwrapBinding(selectActionProp())));
    const zh = () => isZh(options.locale());

    const statsLabel = computed(() => {
      const regularCount = parsed().nodes.filter((n) => n.kind !== "group").length;
      const edgeCount = parsed().edges.length;
      return zh()
        ? `${regularCount} 节点 · ${edgeCount} 连线`
        : `${regularCount} nodes · ${edgeCount} edges`;
    });

    const renderNode = (node: NodeRender): JSX.Element => {
      const d = (node.data && typeof node.data === "object" ? node.data : {}) as {
        label?: string;
        subtitle?: string;
        badge?: string;
        accent?: string;
        direction?: FlowDirection;
        isGroup?: boolean;
      };
      const accent = d.accent || FLOW_ACCENT_PALETTE[0]!;
      const label = d.label || node.label || node.id;

      // `nsh-flow` wraps every node's content inside a 1px border + 8px padded box
      // (`NODE_CHROME_PADDING = 8`), and for regular nodes already paints the card
      // background, border, and selection ring. Only `group` nodes have a transparent
      // outer wrapper, so groups paint their own translucent inner frame sized to the
      // inner area (`width - 18`, `height - 18`), while regular nodes render pure content
      // inside the built-in card with zero double borders.
      if (node.kind === "group" || d.isGroup) {
        const innerW = typeof node.width === "number" ? Math.max(40, node.width - 18) : undefined;
        const innerH = typeof node.height === "number" ? Math.max(40, node.height - 18) : undefined;
        return (
          <View
            class="rounded-xl border px-3 py-2"
            style={{
              ...(innerW !== undefined ? { width: innerW } : {}),
              ...(innerH !== undefined ? { height: innerH } : {}),
              borderColor: withFlowAlpha(accent, 0.42),
              backgroundColor: withFlowAlpha(accent, 0.08),
            }}
          >
            <View class="flex-row items-center gap-2">
              <View class="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
              <Text
                style={{ numberOfLines: 1, color: accent }}
                class="text-[11px] font-semibold"
              >
                {label}
              </Text>
            </View>
          </View>
        );
      }

      const isLR = (d.direction ?? activeDirection()) === "LR";
      const subtitle = d.subtitle ?? "";
      const badge = d.badge ?? "";

      return (
        <View class="flex-1 flex-row items-center gap-2">
          <View
            class="w-1 self-stretch rounded-full"
            style={{ backgroundColor: accent }}
          />
          <View class="min-w-0 flex-1 justify-center gap-0.5">
            <View class="flex-row items-center justify-between gap-1.5">
              <Text style={{ numberOfLines: 1 }} class="min-w-0 shrink text-xs font-semibold text-foreground">
                {label}
              </Text>
              <If when={Boolean(badge)}>
                <View
                  class="rounded px-1.5 py-0.5"
                  style={{ backgroundColor: withFlowAlpha(accent, 0.16) }}
                >
                  <Text style={{ color: accent }} class="text-[9px] font-medium">
                    {badge}
                  </Text>
                </View>
              </If>
            </View>
            <If when={Boolean(subtitle)}>
              <Text style={{ numberOfLines: 1 }} class="text-[10px] text-muted-foreground">
                {subtitle}
              </Text>
            </If>
          </View>
          <NshFlowHandle
            node={node.id}
            kind="target"
            position={isLR ? "left" : "top"}
            connectable={false}
          />
          <NshFlowHandle
            node={node.id}
            kind="source"
            position={isLR ? "right" : "bottom"}
            connectable={false}
          />
        </View>
      );
    };

    return (
      <View
        testID={props.testId}
        style={weightStyle(weightProp())}
        class="w-full gap-2 overflow-hidden rounded-lg border border-border/60 bg-background/40 p-2.5"
      >
        <If when={Boolean(title()) || showToolbar()}>
          <View class="flex-row flex-wrap items-center justify-between gap-2">
            <View class="min-w-0 flex-row items-center gap-2">
              <If when={Boolean(title())}>
                <Text class="text-xs font-medium text-foreground">{title()}</Text>
              </If>
              <Text class="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                {statsLabel()}
              </Text>
            </View>
            <If when={showToolbar() && parsed().nodes.length > 0}>
              <View class="flex-row flex-wrap items-center gap-1">
                <View class="flex-row items-center rounded-md border border-border/60 bg-background/60 p-0.5">
                  <View
                    role="button"
                    testID={`${props.testId}:dir:TB`}
                    onPress={() => directionOverride.set("TB")}
                    class={
                      activeDirection() === "TB"
                        ? "rounded bg-primary px-1.5 py-0.5"
                        : "rounded px-1.5 py-0.5 hover:bg-accent/60"
                    }
                  >
                    <Text
                      class={
                        activeDirection() === "TB"
                          ? "text-[10px] font-medium text-primary-foreground"
                          : "text-[10px] text-muted-foreground"
                      }
                    >
                      {zh() ? "纵向" : "Vertical"}
                    </Text>
                  </View>
                  <View
                    role="button"
                    testID={`${props.testId}:dir:LR`}
                    onPress={() => directionOverride.set("LR")}
                    class={
                      activeDirection() === "LR"
                        ? "rounded bg-primary px-1.5 py-0.5"
                        : "rounded px-1.5 py-0.5 hover:bg-accent/60"
                    }
                  >
                    <Text
                      class={
                        activeDirection() === "LR"
                          ? "text-[10px] font-medium text-primary-foreground"
                          : "text-[10px] text-muted-foreground"
                      }
                    >
                      {zh() ? "横向" : "Horizontal"}
                    </Text>
                  </View>
                </View>
                <View class="flex-row items-center rounded-md border border-border/60 bg-background/60 p-0.5">
                  <View
                    role="button"
                    testID={`${props.testId}:edge:smoothStep`}
                    onPress={() => edgeKindOverride.set("smoothStep")}
                    class={
                      activeEdgeKind() === "smoothStep"
                        ? "rounded bg-accent px-1.5 py-0.5"
                        : "rounded px-1.5 py-0.5 hover:bg-accent/60"
                    }
                  >
                    <Text class="text-[10px] text-foreground">{zh() ? "折线" : "Step"}</Text>
                  </View>
                  <View
                    role="button"
                    testID={`${props.testId}:edge:bezier`}
                    onPress={() => edgeKindOverride.set("bezier")}
                    class={
                      activeEdgeKind() === "bezier"
                        ? "rounded bg-accent px-1.5 py-0.5"
                        : "rounded px-1.5 py-0.5 hover:bg-accent/60"
                    }
                  >
                    <Text class="text-[10px] text-foreground">{zh() ? "曲线" : "Curve"}</Text>
                  </View>
                </View>
                <View
                  role="button"
                  testID={`${props.testId}:fit`}
                  onPress={() => controller.fitView({ padding: 0.1, minZoom: 0.28, maxZoom: 1.25 })}
                  class="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 hover:bg-accent/60"
                >
                  <Text class="text-[10px] text-foreground">{zh() ? "适应" : "Fit"}</Text>
                </View>
              </View>
            </If>
          </View>
        </If>

        <If when={parsed().nodes.length === 0}>
          <Text class="py-8 text-center text-xs text-muted-foreground">
            {zh() ? "暂无流程图节点" : "No flow nodes"}
          </Text>
        </If>

        <If when={parsed().nodes.length > 0}>
          <View
            style={{ height: height() }}
            class="w-full overflow-hidden rounded-md border border-border/50 bg-card/30"
          >
            <NshFlowView
              testID={`${props.testId}:flow`}
              controller={controller}
              fitView
              fitViewOptions={{ padding: 0.1, minZoom: 0.28, maxZoom: 1.25 }}
              minZoom={0.25}
              maxZoom={2.2}
              nodesDraggable
              nodesConnectable={false}
              edgesReconnectable={false}
              elementsSelectable
              deleteKeyCode={null}
              attribution={false}
              defaultEdgeOptions={{
                kind: activeEdgeKind(),
                markerEnd: { kind: "arrowClosed" },
              }}
              renderNode={renderNode}
              onNodeClick={({ node }) => {
                if (node.kind === "group") return;
                const d = (node.data && typeof node.data === "object" ? node.data : {}) as {
                  subtitle?: string;
                  group?: string;
                };
                selectedSummary.set(
                  [node.label, d.group, d.subtitle].filter(Boolean).join(" · "),
                );
                const actionName = selectActionName();
                if (actionName) {
                  options.onCustomAction(
                    actionName,
                    {
                      kind: "node",
                      id: node.id,
                      label: node.label,
                      group: d.group ?? null,
                      subtitle: d.subtitle ?? null,
                    },
                    props.node.id,
                  );
                }
              }}
              onNodeDoubleClick={({ node }) => {
                if (node.kind === "group") return;
                const actionName = nodeActionName();
                if (!actionName) return;
                const d = (node.data && typeof node.data === "object" ? node.data : {}) as {
                  subtitle?: string;
                  group?: string;
                  userData?: unknown;
                };
                options.onCustomAction(
                  actionName,
                  {
                    id: node.id,
                    label: node.label,
                    group: d.group ?? null,
                    subtitle: d.subtitle ?? null,
                    ...(d.userData !== undefined ? { data: d.userData } : {}),
                  },
                  props.node.id,
                );
              }}
              onSelectionChange={({ nodes, edges }) => {
                if (nodes.length === 0 && edges.length === 0) {
                  selectedSummary.set("");
                } else if (nodes.length === 0 && edges.length > 0) {
                  const first = edges[0]!;
                  selectedSummary.set(
                    first.label
                      ? `${first.source} → ${first.target} (${first.label})`
                      : `${first.source} → ${first.target}`,
                  );
                }
              }}
            >
              <If when={bgVariant() !== "none"}>
                <NshFlowBackground variant={bgVariant() as BackgroundVariant} gap={22} />
              </If>
              <If when={showControls()}>
                <NshFlowControls position="bottomLeft" showInteractive={false} />
              </If>
              <If when={showMiniMap()}>
                <NshFlowMiniMap position="bottomRight" width={148} height={96} showEdges />
              </If>
            </NshFlowView>
          </View>
          <If when={Boolean(selectedSummary())}>
            <Text
              testID={`${props.testId}:selected`}
              class="self-start rounded bg-accent/60 px-2 py-0.5 text-[11px] text-foreground"
            >
              {selectedSummary()}
            </Text>
          </If>
        </If>
      </View>
    );
  };
}

function createRowRenderer(): A2uiComponentRenderer {
  return function PigRow(props: A2uiComponentProps): JSX.Element {
    const childrenProp = props.bridge.prop("children");
    const justifyProp = props.bridge.prop<string | undefined>("justify");
    const alignProp = props.bridge.prop<string | undefined>("align");
    const weightProp = props.bridge.prop<number | undefined>("weight");

    const children = computed(() => extractChildNodes(childrenProp()));
    const containerStyle = computed<ViewStyle>(() => ({
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: mapJustify(justifyProp()),
      alignItems: mapAlign(alignProp()),
      gap: 8,
      width: "100%",
      minWidth: 0,
      ...weightStyle(weightProp()),
    }));

    return (
      <View testID={props.testId} style={containerStyle()}>
        <Each of={children()} key={(child) => child.id}>
          {(child) => props.renderNode(child())}
        </Each>
      </View>
    );
  };
}

function createTextRenderer(): A2uiComponentRenderer {
  return function PigText(props: A2uiComponentProps): JSX.Element {
    const textProp = props.bridge.prop("text");
    const variantProp = props.bridge.prop<string | undefined>("variant");
    const weightProp = props.bridge.prop<number | undefined>("weight");

    const isCaption = computed(() => variantProp() === "caption");
    const parsedCaption = computed(() =>
      isCaption() ? parseA2uiMarkdown(unwrapString(textProp())) : undefined,
    );
    const useFormattedCaption = computed(() => {
      const parsed = parsedCaption();
      return parsed !== undefined && parsed.hasFormatting;
    });

    return (
      <If when={useFormattedCaption()} else={<BasicText {...props} />}>
        <View
          testID={props.testId}
          class="min-w-0 max-w-full"
          style={weightStyle(weightProp())}
        >
          <TextView
            document={parsedCaption()?.document ?? { blocks: [] }}
            links="report"
            class="text-xs text-muted-foreground"
          />
        </View>
      </If>
    );
  };
}

// ---------------------------------------------------------------------------
// Unified ComponentRegistry builder (Basic 18 + Extended 10 on both catalog IDs)
// ---------------------------------------------------------------------------

export function createExtendedComponentRegistry(
  options: ExtendedCatalogOptions,
): ComponentRegistry {
  const registry = createBasicCatalogRegistry();
  const extendedRenderers: Record<string, A2uiComponentRenderer> = {
    Row: createRowRenderer(),
    Text: createTextRenderer(),
    Plot: createPlotRenderer(options),
    Canvas: createCanvasRenderer(options),
    DataTable: createDataTableRenderer(options),
    Code: createCodeRenderer(options),
    DiffView: createDiffViewRenderer(options),
    Progress: createProgressRenderer(),
    Badge: createBadgeRenderer(),
    Tree: createTreeRenderer(options),
    Graph: createGraphRenderer(options),
    Flow: createFlowRenderer(options),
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
