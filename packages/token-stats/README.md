# Token Stats (`com.pigcode.ext.token-stats`)

Native NSH UI extension for Pig Code Desktop (`com.pigcode.desktop`, UI API `1.0`).

Renders:
- Per-turn decode speed, timing breakdown, token count, and cache-hit Popovers in each turn's footer.
- Session activity, token usage, and context-window ring Popovers in the bottom status bar.

## Build & Sign (`.nshpkg`)

```bash
nsh publish Entry.tsx --extension \
  --host com.pigcode.desktop \
  --api 1.0 \
  --key /path/to/release.secret \
  --cert /path/to/release.cert \
  -o token-stats-1.0.0-build1.nshpkg
```
