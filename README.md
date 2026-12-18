# Pig Code Plugins

Public source and distribution catalog for Pig Code plugins.

## Architecture

Pig Code uses a two-layer plugin model:

1. **Server / Declarative Plugins (`.pigpkg`)** — verified and executed by `pig-daemon` (`pig-plugin-host` QuickJS sandbox). They provide Agent tools, hooks, commands, model provider presets, MCP servers, skills, configuration schemas, and zero-restart declarative themes (`cssVars`, slot styles, static backgrounds).
2. **Client Native UI Extensions (`.nshpkg`)** — signed NSH `0.10+` extension packages (`nsh publish --extension --host com.pigcode.desktop|com.pigcode.mobile --api 1.0`) loaded directly into the Desktop or Mobile NSH shell. They register native UI slots (right-panel tabs, custom tool renderers, sidebar sections, status widgets, settings sections) and controlled visual overrides (dynamic shader/canvas backgrounds, custom empty-workspace heroes), and can call their paired server plugin via `api.invokeBackend(pluginId, method, params)`.

## Layout

- `index.json`: versioned marketplace catalog consumed by Pig Code.
- `root.pub`: Ed25519 trust root public key used to verify signed plugin packages and NSH UI extensions.
- `packages/<plugin-id>/`: source, manifest, and signed release artifacts for one plugin.

## Trust and publishing

Never commit private keys, `*.secret` files, test credentials, or host configuration. Production artifacts must be signed with a separately managed release key and certificate certified by `root.pub`.
