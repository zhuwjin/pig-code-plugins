---
name: generative-ui
description: Render interactive native A2UI 1.0 user interfaces inline in chat using the RenderUi tool (interactive Flow architecture/flowcharts, Graph network explorer, Plot charts, Canvas drawings, DataTable, Code, DiffView, Progress, Badge/Callout, Tree, forms, dashboards, step-by-step algorithm visualizers with auto-play). Use when an interactive widget communicates or collects structured user input better than plain Markdown.
---

# Generative UI (A2UI 1.0 + Native Extensions)

When the `RenderUi` tool is available, you can render rich, native, interactive interfaces directly inside the conversation instead of ASCII charts or asking the user to type structured replies by hand.

## Choosing Local Logic vs. Sending Back to Chat

1. **In-place interactive controls (zero LLM round-trip, instant response)** — Use `handlers` (or built-in `action.functionCall`) whenever a control should update the card locally:
   - Algorithm visualizers (`next_step`, `reset`, `shuffle` + `toggleAutoPlay`)
   - Interactive charts, canvas simulations, calculators, live config/SQL generators, filters, quiz graders
   - Pass `"handlers": { "<actionName>": "<pure JS body>" }` alongside `components` and `data`.
   - Each handler runs inside an isolated QuickJS sandbox with arguments `(data, context, initialData, action)`. Mutate `data` directly or return a new `data` object (or `{ data, notice?, replyToAgent?, stopAutoPlay? }`).
2. **Built-in `action.functionCall` helpers (zero-code local mutations & auto-play)**:
   - `setData`: `{ "action": { "functionCall": { "@call": "setData", "args": { "path": "/tab", "value": "detail" } } } }`
   - `toggle`: `{ "action": { "functionCall": { "@call": "toggle", "args": { "path": "/showHint" } } } }`
   - `increment`: `{ "action": { "functionCall": { "@call": "increment", "args": { "path": "/count", "by": 1, "min": 0, "max": 10 } } } }`
   - `resetData`: `{ "action": { "functionCall": { "@call": "resetData", "args": {} } } }` (also stops auto-play)
   - `stepTo`: `{ "action": { "functionCall": { "@call": "stepTo", "args": { "delta": 1, "stepsPath": "/steps", "indexPath": "/stepIndex", "targetPath": "/current" } } } }`
   - `toggleAutoPlay`: `{ "action": { "functionCall": { "@call": "toggleAutoPlay", "args": { "action": "next_step", "intervalMs": 450, "runningPath": "/playing" } } } }` — toggles a periodic timer calling `handlers["next_step"]` (or stepping `stepsPath`) until paused, reset, unmounted, or the handler sets `data.done = true` / returns `{ data, stopAutoPlay: true }`.
   - `setAutoPlay`: `{ "action": { "functionCall": { "@call": "setAutoPlay", "args": { "running": false, "runningPath": "/playing" } } } }`
3. **Submitting back to the Agent** — Omit the action name from `handlers` (or return `{ data, replyToAgent: "..." }`).

## Native Extended Components (Recommended!)

All 10 native components work seamlessly alongside Basic Catalog components on both Desktop and Mobile and support `{ "@path": "/..." }` bindings:

- **`Flow`** (Interactive node-and-edge canvas powered by `nsh-flow` — **STRONGLY PREFERRED for layered architecture diagrams, system diagrams, flowcharts, workflows, CI/CD pipelines, and state machines**! Renders crisp rectangular rounded cards with colored accent bars, automatic layer bands when nodes set `group`, orthogonal `smoothStep` or `bezier` arrows with background-pill edge labels, drag/pan/zoom, vertical/horizontal toggle, and zero manual `(x, y)` coordinates required):
  - Props:
    - `nodes`: `[{ id, label, subtitle?, badge?, group?, color?, x?, y?, width?, height? }]` (assign `group` such as `"Client Layer"`, `"Gateway"`, `"Services"`, `"Data"` in top-to-bottom order to auto-generate clean horizontal layer bands!)
    - `edges`: `[{ source, target, label?, kind?: "smoothStep"|"bezier"|"step"|"straight", animated?, color?, arrow? }]` (aliases `from`/`to` -> `source`/`target`, `caption` -> `label`)
    - `direction?`: `"TB"` (default, top-to-bottom layers) | `"LR"` (left-to-right pipeline)
    - `edgeKind?`: `"smoothStep"` (default) | `"bezier"` | `"step"` | `"straight"`
    - `title?`, `height?`, `background?` (`"dots"` | `"lines"` | `"cross"` | `"none"`), `animated?`, `showMiniMap?`, `showControls?`, `showToolbar?`, `nodeAction?` (`{ name }` on double-click), `selectAction?` (`{ name }` on click).
- **`Graph`** (Interactive circle-node network / knowledge graph powered by `nsh-graph` — best for dense entity relationships, social/citation/dependency networks, and cluster exploration; for boxy architecture diagrams or flowcharts, prefer **`Flow`**):
  - Props:
    - `nodes`: `[{ id, caption?, category?, group?, color?, size?, pinned? }]` (aliases `label`/`name` -> `caption`, `type` -> `category`)
    - `edges`: `[{ from, to, caption?, color?, width? }]` (aliases `source`/`target` -> `from`/`to`, `label` -> `caption`)
    - `layout?`: `"force"` (default, best for networks) | `"hierarchical"` | `"circular"` | `"grid"`
    - `direction?`: `"down"` (`"TB"`) | `"right"` (`"LR"`) | `"up"` (`"BT"`) | `"left"` (`"RL"`) (for hierarchical layout)
    - `title?`, `height?` (default `360` desktop / `280` mobile), `colorBy?` (`"category"` | `"group"`), `labelMode?` (`"always"` | `"auto"` | `"never"`), `arrows?` (default `true`), `edgeLabels?` (default `false`, toggleable in toolbar), `groupHulls?` (auto-enabled in force layout when nodes have `group`, toggleable in toolbar), `showLegend?` (default `true`), `showToolbar?` (default `true`), `nodeAction?` (`{ name }` fired on double-click/Enter), `selectAction?` (`{ name }` fired when selecting a node/edge/group).
- **`Plot`** (Native GPU-accelerated charts — prefer this over ASCII bars!):
  - Props: `kind` (`"bar"` | `"line"` | `"area"` | `"scatter"` | `"pie"` | `"donut"`), `data` (`[{ label, value, color?, x?, r? }]` or `number[]`), `xField?`, `yField?`, `colorField?`, `height?` (default `220`), `title?`, `showGrid?`, `showAxes?`, `showLabels?`, `horizontal?`, `curve?` (`"natural"` | `"linear"` | `"stepAfter"`), `yDomain?` (`[min, max]`, great for keeping sorting bars steady!), `interactive?` (default `true`, shows hover tooltip).
  - Semantic `color` names: `"default"`, `"primary"`, `"compare"` (amber), `"swap"` / `"danger"` (red), `"sorted"` / `"success"` (green), `"muted"`, `"chart-1"`..`"chart-5"`, or any CSS `#hex` color.
- **`Canvas`** (Declarative 2D drawing surface with automatic aspect-preserving fit — ideal for custom geometry, physics simulations, game boards, coordinate diagrams; for architecture diagrams & flowcharts prefer **`Flow`**, and for network graphs prefer **`Graph`**):
  - Props: `width?` (virtual coordinate width, default `400`), `height?` (default `220`), `background?`, `showGrid?`, `caption?`, `shapes` (array bound to `{ "@path": "/shapes" }`).
  - Supported shape objects:
    - `{ "type": "rect", "x": 10, "y": 10, "width": 80, "height": 40, "radius": 8, "fill": "primary", "stroke": "border", "lineWidth": 1.5, "opacity": 0.9 }`
    - `{ "type": "circle", "x": 120, "y": 80, "r": 22, "fill": "chart-2", "stroke": "foreground" }`
    - `{ "type": "ellipse", "x": 200, "y": 80, "rx": 30, "ry": 18, "fill": "chart-3" }`
    - `{ "type": "line", "x1": 10, "y1": 10, "x2": 120, "y2": 80, "stroke": "muted", "lineWidth": 2, "dash": [4, 4] }`
    - `{ "type": "polyline" | "polygon", "points": [[0, 0], [50, 20], [100, 0]], "fill": "chart-1", "stroke": "primary", "close": true }`
    - `{ "type": "arc", "x": 100, "y": 100, "r": 40, "startAngle": 0, "endAngle": 3.14, "stroke": "warning", "lineWidth": 3 }`
    - `{ "type": "path", "d": "M 10 10 L 90 10 L 50 70 Z", "fill": "chart-4" }`
    - `{ "type": "text", "x": 120, "y": 80, "text": "42", "fill": "background", "fontSize": 13, "fontWeight": "bold", "align": "center" }`
- **`DataTable`** (Sortable structured table):
  - Props: `columns` (`[{ key, label, align?: "left"|"center"|"right", sortable?: true }]` or `string[]`), `rows` (`Record<string, unknown>[]` or `unknown[][]`), `caption?`, `striped?`, `rowAction?` (`{ name: "select_row" }` — dispatches `{ rowIndex, row }`).
- **`Code`** (Syntax-highlighted read-only editor with built-in Copy button):
  - Props: `code` (string or `{ "@path": "/generated" }`), `language` (`"typescript"`, `"rust"`, `"python"`, `"sql"`, `"yaml"`, `"json"`, `"bash"`, etc.), `filename?`, `lineNumbers?`, `maxHeight?`.
- **`DiffView`** (Native side-by-side / unified diff):
  - Props: `oldValue` (or `before`), `newValue` (or `after`), or `patch`, plus `language?`, `layout?` (`"split"` | `"unified"`), `filename?`, `height?`.
- **`Progress`** (Native progress bar):
  - Props: `value`, `max?` (default `100`), `label?`, `valueText?`, `tone?` (`"primary"` | `"success"` | `"warning"` | `"danger"`), `indeterminate?`.
- **`Badge`** (Compact status pill OR full-width Callout banner when `description` is provided):
  - Props: `text` (or `label`), `tone?` (`"neutral"` | `"info"` | `"success"` | `"warning"` | `"danger"`), `description?` (renders as tinted Callout box if set).
- **`Tree`** (Collapsible native tree view):
  - Props: `items` (`[{ id, label, badge?, children?, disabled? }]`), `defaultExpanded?`, `expandAll?`, `selected?`, `height?`, `selectAction?` (`{ name: "inspect_node" }` — dispatches `{ id, label }`).

## Example: Native `Plot` Bubble Sort with Auto-Play

```json
{
  "title": "Bubble Sort Visualizer",
  "data": {
    "arr": [6, 3, 8, 2, 7, 4],
    "i": 0,
    "j": 0,
    "comparisons": 0,
    "swaps": 0,
    "done": false,
    "playing": false,
    "status": "Ready — click Play or Next Step",
    "bars": [
      { "label": "0", "value": 6, "color": "compare" },
      { "label": "1", "value": 3, "color": "compare" },
      { "label": "2", "value": 8, "color": "default" },
      { "label": "3", "value": 2, "color": "default" },
      { "label": "4", "value": 7, "color": "default" },
      { "label": "5", "value": 4, "color": "default" }
    ]
  },
  "components": [
    { "id": "root", "component": "Column", "children": ["chart", "status_badge", "controls"] },
    { "id": "chart", "component": "Plot", "kind": "bar", "data": { "@path": "/bars" }, "yDomain": [0, 10], "height": 200, "showLabels": true },
    { "id": "status_badge", "component": "Badge", "text": { "@path": "/status" }, "tone": "info" },
    { "id": "controls", "component": "Row", "children": ["play_btn", "next_btn", "reset_btn"] },
    { "id": "play_btn", "component": "Button", "child": "play_lbl", "variant": "primary", "action": { "functionCall": { "@call": "toggleAutoPlay", "args": { "action": "next_step", "intervalMs": 400, "runningPath": "/playing" } } } },
    { "id": "play_lbl", "component": "Text", "text": "Play / Pause" },
    { "id": "next_btn", "component": "Button", "child": "next_lbl", "action": { "event": { "name": "next_step" } } },
    { "id": "next_lbl", "component": "Text", "text": "Next Step" },
    { "id": "reset_btn", "component": "Button", "child": "reset_lbl", "action": { "functionCall": { "@call": "resetData", "args": {} } } },
    { "id": "reset_lbl", "component": "Text", "text": "Reset" }
  ],
  "handlers": {
    "next_step": "const a = data.arr.slice(); const n = a.length; if (data.done || data.i >= n - 1) { data.done = true; data.status = 'Sorted!'; data.bars = a.map((v, idx) => ({ label: String(idx), value: v, color: 'sorted' })); return { data, stopAutoPlay: true }; } const j = data.j; let swapped = false; data.comparisons += 1; if (a[j] > a[j + 1]) { const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; data.swaps += 1; swapped = true; } data.j += 1; if (data.j >= n - 1 - data.i) { data.j = 0; data.i += 1; } data.arr = a; data.done = data.i >= n - 1; data.bars = a.map((v, idx) => ({ label: String(idx), value: v, color: data.done || idx >= n - data.i ? 'sorted' : (idx === j || idx === j + 1 ? (swapped ? 'swap' : 'compare') : 'default') })); data.status = data.done ? 'Sorted! Comparisons: ' + data.comparisons + ' · Swaps: ' + data.swaps : 'Pass ' + (data.i + 1) + ' · Comparisons: ' + data.comparisons + ' · Swaps: ' + data.swaps; return data.done ? { data, stopAutoPlay: true } : data;"
  }
}
```

## Available A2UI 1.0 Basic Catalog Components

- Layout & display: `Column` (`children`), `Row` (`children`, `justify`, `align`), `Card` (`child`), `Divider`, `Text` (`text` supports Markdown including `#`–`#####` headings, `variant`: `"body"` | `"caption"`), `Icon`, `Image`, `List`, `Tabs`, `Modal`
- Inputs: `TextField` (`label`, `value`, `variant`: `shortText` | `longText` | `number` | `obscured`), `CheckBox` (`label`, `value`), `ChoicePicker` (`label`, `value`, `options`), `Slider` (`label`, `min`, `max`, `value`), `DateTimeInput` (`label`, `value`)
- Actions: `Button` (`child`, `variant`: `primary` | `default` | `borderless`, `action: { event: { name, context } }` or `action: { functionCall: { "@call": "...", args: { ... } } }`)

## Guidelines

1. Always include a component with `"id": "root"`.
2. Keep `components` flat and reference children by component `id` (`snake_case` or `camelCase`, no hyphens).
3. Bind dynamic values with `{ "@path": "/key" }` and initialize all referenced keys in `data`.
4. Prefer native `Flow`, `Graph`, `Plot`, `Canvas`, `DataTable`, `Code`, `DiffView`, `Progress`, `Badge`, and `Tree` over ASCII art, static Mermaid text blocks, or raw text tables. Use `Flow` for boxy layered architecture diagrams and flowcharts; use `Graph` for dense circle-node networks.
5. Use `handlers` and `toggleAutoPlay` for interactive demos and generators so users get instant in-place feedback without waiting for another LLM turn.
