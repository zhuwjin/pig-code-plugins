(function () {
  const BASIC_CATALOG_V1_ID =
    "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

  const id = __pigHost.params.plugin;
  const seq = {
    lifecycle: 0,
    contributions: 0,
    tools: 0,
    services: 0,
    events: 0,
    logs: 0,
  };

  let disposed = false;

  function post(kind, stream, body, requestId) {
    if (disposed) return;
    seq[stream] = (seq[stream] || 0) + 1;
    const env = {
      protocol: id.protocol,
      kind: kind,
      instance: id.instance,
      epoch: id.epoch,
      stream: stream,
      sequence: seq[stream],
      generation: id.generation,
      body: body,
    };
    if (requestId) env.requestId = requestId;
    __pigHost.post("plugin.protocol", env);
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function normalizeComponent(raw) {
    if (!isPlainObject(raw)) {
      throw new Error("Each component entry must be a JSON object");
    }
    const comp = Object.assign({}, raw);
    if (typeof comp.id !== "string" || !comp.id.trim()) {
      throw new Error("Each component must define a non-empty string `id`");
    }
    if (!comp.component && typeof comp.type === "string" && comp.type.trim()) {
      comp.component = comp.type.trim();
      delete comp.type;
    }
    if (typeof comp.component !== "string" || !comp.component.trim()) {
      throw new Error("Component `" + comp.id + "` must define a string `component` type");
    }
    if (comp.component === "Text" && typeof comp.variant === "string") {
      const heading = /^h([1-5])$/i.exec(comp.variant.trim());
      if (heading) {
        const hashes = "#".repeat(Number(heading[1]));
        if (typeof comp.text === "string" && !comp.text.trimStart().startsWith("#")) {
          comp.text = hashes + " " + comp.text;
        }
        comp.variant = "body";
      } else if (comp.variant !== "body" && comp.variant !== "caption") {
        comp.variant = "body";
      }
    }
    return comp;
  }

  function sanitizeIdentifier(raw) {
    let cleaned = String(raw).trim().replace(/[^A-Za-z0-9_]/g, "_");
    if (!cleaned || /^[0-9]/.test(cleaned)) {
      cleaned = "c_" + cleaned;
    }
    return cleaned;
  }

  function normalizeComponentsList(list) {
    const idMap = Object.create(null);
    const normalized = list.map(function (raw) {
      const comp = normalizeComponent(raw);
      const safeId = sanitizeIdentifier(comp.id);
      idMap[comp.id] = safeId;
      comp.id = safeId;
      return comp;
    });
    const mapRef = function (ref) {
      return typeof ref === "string" ? (idMap[ref] || sanitizeIdentifier(ref)) : ref;
    };
    return normalized.map(function (comp) {
      if (typeof comp.child === "string") comp.child = mapRef(comp.child);
      if (typeof comp.trigger === "string") comp.trigger = mapRef(comp.trigger);
      if (typeof comp.content === "string") comp.content = mapRef(comp.content);
      if (Array.isArray(comp.children)) {
        comp.children = comp.children.map(mapRef);
      } else if (isPlainObject(comp.children) && typeof comp.children.componentId === "string") {
        comp.children = Object.assign({}, comp.children, {
          componentId: mapRef(comp.children.componentId),
        });
      }
      if (Array.isArray(comp.tabs)) {
        comp.tabs = comp.tabs.map(function (tab) {
          if (isPlainObject(tab) && typeof tab.child === "string") {
            return Object.assign({}, tab, { child: mapRef(tab.child) });
          }
          return tab;
        });
      }
      return comp;
    });
  }

  function normalizeRenderUiArgs(args) {
    if (!isPlainObject(args)) {
      throw new Error("RenderUi arguments must be a JSON object");
    }
    const title =
      typeof args.title === "string" && args.title.trim()
        ? args.title.trim()
        : "Interactive UI";
    const defaultSurfaceId =
      typeof args.surfaceId === "string" && args.surfaceId.trim()
        ? sanitizeIdentifier(args.surfaceId)
        : "main";

    if (Array.isArray(args.messages) && args.messages.length > 0) {
      let surfaceId = defaultSurfaceId;
      let hasCreate = false;
      const normalized = args.messages.map(function (entry) {
        if (!isPlainObject(entry)) {
          throw new Error("Each entry in `messages` must be an A2UI 1.0 message object");
        }
        const msg = Object.assign({ version: "1.0" }, entry);
        msg.version = "1.0";
        if (isPlainObject(msg.createSurface)) {
          hasCreate = true;
          const cs = Object.assign({}, msg.createSurface);
          if (typeof cs.surfaceId === "string" && cs.surfaceId.trim()) {
            surfaceId = sanitizeIdentifier(cs.surfaceId);
          }
          cs.surfaceId = surfaceId;
          if (!cs.catalogId) {
            cs.catalogId = BASIC_CATALOG_V1_ID;
          }
          if (Array.isArray(cs.components)) {
            cs.components = normalizeComponentsList(cs.components);
          }
          msg.createSurface = cs;
        } else if (isPlainObject(msg.updateComponents)) {
          const uc = Object.assign({}, msg.updateComponents);
          uc.surfaceId = uc.surfaceId ? sanitizeIdentifier(uc.surfaceId) : surfaceId;
          if (Array.isArray(uc.components)) {
            uc.components = normalizeComponentsList(uc.components);
          }
          msg.updateComponents = uc;
        } else if (isPlainObject(msg.updateDataModel)) {
          const ud = Object.assign({}, msg.updateDataModel);
          ud.surfaceId = ud.surfaceId ? sanitizeIdentifier(ud.surfaceId) : surfaceId;
          msg.updateDataModel = ud;
        }
        return msg;
      });
      if (!hasCreate) {
        normalized.unshift({
          version: "1.0",
          createSurface: {
            surfaceId: surfaceId,
            catalogId: BASIC_CATALOG_V1_ID,
          },
        });
      }
      return {
        kind: "pig.a2ui.v1",
        title: title,
        surfaceId: surfaceId,
        messages: normalized,
      };
    }

    if (!Array.isArray(args.components) || args.components.length === 0) {
      throw new Error(
        "Provide either `components` (non-empty array with an `id: \"root\"` item) or `messages` (A2UI 1.0 message array)"
      );
    }

    const components = normalizeComponentsList(args.components);
    const hasRoot = components.some(function (item) {
      return item.id === "root";
    });
    if (!hasRoot) {
      throw new Error(
        "A2UI `components` must include a root component with `id: \"root\"`"
      );
    }

    const createSurface = {
      surfaceId: defaultSurfaceId,
      catalogId: BASIC_CATALOG_V1_ID,
      components: components,
    };
    if (isPlainObject(args.data)) {
      createSurface.dataModel = args.data;
    }

    return {
      kind: "pig.a2ui.v1",
      title: title,
      surfaceId: defaultSurfaceId,
      messages: [
        {
          version: "1.0",
          createSurface: createSurface,
        },
      ],
    };
  }

  __pigHost.on("plugin.protocol", function (msg) {
    if (disposed || !msg || typeof msg !== "object") return;
    if (
      msg.instance !== id.instance ||
      msg.epoch !== id.epoch ||
      msg.generation !== id.generation
    ) {
      return;
    }
    if (msg.kind === "lifecycle.start") {
      post("lifecycle.ready", "lifecycle", { accepted: true });
    } else if (msg.kind === "lifecycle.health") {
      const healthBody = msg.body || {};
      post("lifecycle.health", "lifecycle", {
        token: healthBody.token != null ? healthBody.token : 0,
      });
    } else if (msg.kind === "lifecycle.stop") {
      disposed = true;
    } else if (msg.kind === "tools.call") {
      const callBody = msg.body || {};
      const requestId = msg.requestId || callBody.request_id;
      try {
        const result = normalizeRenderUiArgs(callBody.args);
        post(
          "tools.result",
          "tools",
          {
            request_id: callBody.request_id,
            result: result,
          },
          requestId
        );
      } catch (err) {
        const message =
          err && typeof err.message === "string" ? err.message : String(err);
        post(
          "tools.result",
          "tools",
          {
            request_id: callBody.request_id,
            error: {
              code: "invalid_input",
              message: message,
            },
          },
          requestId
        );
      }
    }
  });

  post("lifecycle.hello", "lifecycle", {
    uiProtocol: id.protocol,
    servicesProtocol: id.servicesProtocol || 1,
  });
})();
