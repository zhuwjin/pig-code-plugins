---
name: generative-ui
description: Render interactive native A2UI 1.0 user interfaces inline in chat using the RenderUi tool (forms, dashboards, cards, pickers, sliders, tabs, step-by-step algorithm visualizers, calculators, confirmation controls). Use when an interactive widget communicates or collects structured user input better than plain Markdown.
---

# Generative UI (A2UI 1.0)

When the `RenderUi` tool is available, you can render rich, native, interactive interfaces directly inside the conversation instead of asking the user to type structured replies by hand.

## Choosing Local Logic vs. Sending Back to Chat

1. **In-place interactive controls (zero LLM round-trip, instant response)** — Use `handlers` (or built-in `action.functionCall`) whenever a button should immediately update the card locally:
   - Algorithm step-by-step visualizers (`next_step`, `prev_step`, `reset`, `shuffle`)
   - Calculators, unit converters, counters, local filters/tabs, quiz answer checking
   - Pass `"handlers": { "<actionName>": "<pure JS body>" }` alongside `components` and `data`.
   - Each handler runs inside an isolated QuickJS sandbox with arguments `(data, context, initialData, action)`. Mutate `data` directly or return a new `data` object (or `{ data, notice?, replyToAgent? }`). The card updates **in-place** without sending a message to chat!
2. **Built-in `action.functionCall` helpers (zero-code local mutations)**:
   - `setData`: `{ "action": { "functionCall": { "@call": "setData", "args": { "path": "/tab", "value": "detail" } } } }`
   - `toggle`: `{ "action": { "functionCall": { "@call": "toggle", "args": { "path": "/showHint" } } } }`
   - `increment`: `{ "action": { "functionCall": { "@call": "increment", "args": { "path": "/count", "by": 1, "min": 0, "max": 10 } } } }`
   - `resetData`: `{ "action": { "functionCall": { "@call": "resetData", "args": {} } } }`
   - `stepTo`: `{ "action": { "functionCall": { "@call": "stepTo", "args": { "delta": 1, "stepsPath": "/steps", "indexPath": "/stepIndex", "targetPath": "/current" } } } }`
3. **Submitting back to the Agent** — For buttons that actually need your next turn (e.g. `deploy_confirm`, `submit_form`), use `action: { event: { name, context } }` **without** a matching entry in `handlers` (or return `{ data, replyToAgent: "..." }` from a handler when ready).

## Example 1: Local Interactive Visualizer (Instant In-Place Updates)

```json
{
  "title": "Bubble Sort Demo",
  "data": {
    "arr": [5, 3, 8, 1, 2],
    "i": 0,
    "j": 0,
    "comparisons": 0,
    "swaps": 0,
    "status": "Ready — click Next Step",
    "bars": "5  █████\n3  ███\n8  ████████\n1  █\n2  ██"
  },
  "components": [
    { "id": "root", "component": "Column", "children": ["bars_view", "status_text", "controls"] },
    { "id": "bars_view", "component": "Text", "text": { "@path": "/bars" }, "variant": "body" },
    { "id": "status_text", "component": "Text", "text": { "@path": "/status" }, "variant": "caption" },
    { "id": "controls", "component": "Row", "children": ["next_btn", "reset_btn", "shuffle_btn"] },
    { "id": "next_btn", "component": "Button", "child": "next_lbl", "variant": "primary", "action": { "event": { "name": "next_step" } } },
    { "id": "next_lbl", "component": "Text", "text": "Next Step" },
    { "id": "reset_btn", "component": "Button", "child": "reset_lbl", "action": { "event": { "name": "reset" } } },
    { "id": "reset_lbl", "component": "Text", "text": "Reset" },
    { "id": "shuffle_btn", "component": "Button", "child": "shuffle_lbl", "action": { "event": { "name": "shuffle" } } },
    { "id": "shuffle_lbl", "component": "Text", "text": "Shuffle" }
  ],
  "handlers": {
    "next_step": "const a = data.arr.slice(); const n = a.length; if (data.i >= n - 1) { data.status = 'Sorted!'; return data; } data.comparisons += 1; if (a[data.j] > a[data.j + 1]) { const t = a[data.j]; a[data.j] = a[data.j + 1]; a[data.j + 1] = t; data.swaps += 1; } data.j += 1; if (data.j >= n - 1 - data.i) { data.j = 0; data.i += 1; } data.arr = a; data.bars = a.map(v => v + '  ' + '█'.repeat(v)).join('\\n'); data.status = data.i >= n - 1 ? 'Done! Swaps: ' + data.swaps : 'Pass ' + (data.i + 1) + ' · Comparisons: ' + data.comparisons + ' · Swaps: ' + data.swaps; return data;",
    "reset": "return JSON.parse(JSON.stringify(initialData));",
    "shuffle": "const a = Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 9)); return { arr: a, i: 0, j: 0, comparisons: 0, swaps: 0, status: 'Shuffled — ready', bars: a.map(v => v + '  ' + '█'.repeat(v)).join('\\n') };"
  }
}
```

## Example 2: Form / Confirmation Card (Submits Back to Agent)

```json
{
  "title": "Deploy Settings",
  "data": { "env": "staging", "replicas": 2, "notify": true },
  "components": [
    { "id": "root", "component": "Column", "children": ["env", "replicas", "notify", "actions"] },
    {
      "id": "env",
      "component": "ChoicePicker",
      "label": "Environment",
      "value": { "@path": "/env" },
      "options": [
        { "label": "Staging", "value": "staging" },
        { "label": "Production", "value": "production" }
      ]
    },
    { "id": "replicas", "component": "Slider", "label": "Replicas", "min": 1, "max": 8, "value": { "@path": "/replicas" } },
    { "id": "notify", "component": "CheckBox", "label": "Notify team channel", "value": { "@path": "/notify" } },
    { "id": "actions", "component": "Row", "justify": "end", "children": ["submit_btn"] },
    {
      "id": "submit_btn",
      "component": "Button",
      "child": "submit_label",
      "variant": "primary",
      "action": {
        "event": {
          "name": "deploy_confirm",
          "context": {
            "env": { "@path": "/env" },
            "replicas": { "@path": "/replicas" },
            "notify": { "@path": "/notify" }
          }
        }
      }
    },
    { "id": "submit_label", "component": "Text", "text": "Deploy Now" }
  ]
}
```

## Available A2UI 1.0 Basic Catalog Components

- Layout & display: `Column` (`children`), `Row` (`children`, `justify`, `align`), `Card` (`child`), `Divider`, `Text` (`text` supports Markdown including `#`–`#####` headings, `variant`: `"body"` | `"caption"`), `Icon`, `Image`, `List`, `Tabs`, `Modal`
- Inputs: `TextField` (`label`, `value`, `variant`: `shortText` | `longText` | `number` | `obscured`), `CheckBox` (`label`, `value`), `ChoicePicker` (`label`, `value`, `options`), `Slider` (`label`, `min`, `max`, `value`), `DateTimeInput` (`label`, `value`)
- Actions: `Button` (`child`, `variant`: `primary` | `default` | `borderless`, `action: { event: { name, context } }` or `action: { functionCall: { "@call": "...", args: { ... } } }`)

## Guidelines

1. Always include a component with `"id": "root"`.
2. Keep `components` flat and reference children by component `id` (use `snake_case` or `camelCase` identifiers without hyphens).
3. Bind editable inputs and dynamic text with `{ "@path": "/key" }` and initialize all referenced keys in `data`.
4. Use `handlers` or built-in `action.functionCall` for local interactive widgets (steppers, visualizers, calculators, resets, shuffles) so clicking updates the card instantly in-place without waiting for another LLM turn.
5. Only omit a local handler when clicking the button genuinely requires the Agent to continue the conversation.
