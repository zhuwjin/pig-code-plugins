---
name: generative-ui
description: Render interactive native A2UI 1.0 user interfaces inline in chat using the RenderUi tool (forms, dashboards, cards, pickers, sliders, tabs, confirmation controls). Use when an interactive widget communicates or collects structured user input better than plain Markdown.
---

# Generative UI (A2UI 1.0)

When the `RenderUi` tool is available, you can render rich, native, interactive interfaces directly inside the conversation instead of asking the user to type structured replies by hand.

## Quick Pattern

Pass `title`, `components` (flat array with one `id: "root"`), and optional `data`:

```json
{
  "title": "Deploy Settings",
  "data": {
    "env": "staging",
    "replicas": 2,
    "notify": true,
    "note": ""
  },
  "components": [
    { "id": "root", "component": "Column", "children": ["intro", "env", "replicas", "notify", "note", "actions"] },
    { "id": "intro", "component": "Text", "text": "Review deployment options before running.", "variant": "body" },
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
    { "id": "note", "component": "TextField", "label": "Release note", "value": { "@path": "/note" } },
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
            "notify": { "@path": "/notify" },
            "note": { "@path": "/note" }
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
- Actions: `Button` (`child`, `variant`: `primary` | `default` | `borderless`, `action: { event: { name, context } }`)

## Guidelines

1. Always include a component with `"id": "root"`.
2. Keep `components` flat and reference children by component `id` (use `snake_case` or `camelCase` identifiers without hyphens).
3. Bind editable inputs with `{ "@path": "/key" }` and initialize keys in `data`.
4. Include bound `{ "@path": "/key" }` values inside `Button.action.event.context` so the user's selections are sent back to you when clicked.
