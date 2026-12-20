# Generative UI (A2UI) (`com.pigcode.ext.a2ui`)

Hybrid Pig Code plugin combining:
- **Backend QuickJS plugin (`.pigpkg`)**: registers the read-only `RenderUi` Agent tool and the `generative-ui` Skill so any LLM can emit validated A2UI 1.0 Basic Catalog surfaces.
- **Native NSH UI extensions (`.nshpkg`)**: powered by [`a2ui-nsh`](https://github.com/yerlytech/a2ui-nsh), rendering all 18 A2UI 1.0 Basic Catalog components natively inline on Desktop (`com.pigcode.desktop`) and Mobile (`com.pigcode.mobile`), and routing button actions back to the active Agent session.
