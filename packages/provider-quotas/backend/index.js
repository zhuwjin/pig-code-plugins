(function () {
  const PLUGIN_ID = "com.pigcode.ext.provider-quotas";
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 20 * 1000;

  const SKIP_GENERIC_RELAY_HOSTS = {
    "api.openai.com": true,
    "api.anthropic.com": true,
    "generativelanguage.googleapis.com": true,
    "api.groq.com": true,
    "api.x.ai": true,
    "api.mistral.ai": true,
    "api.cohere.com": true,
    "api.cohere.ai": true,
    "api.perplexity.ai": true,
    "api.together.xyz": true,
    "api.fireworks.ai": true,
    "api.ollama.com": true,
    "ollama.com": true,
  };

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function toNumber(v) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v.trim());
      if (Number.isFinite(n)) return n;
    }
    return null;
  }

  function clampPercent(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
  }

  function currencySymbol(code, host) {
    const upper = typeof code === "string" ? code.trim().toUpperCase() : "";
    if (upper === "CNY" || upper === "RMB") return "¥";
    if (upper === "USD") return "$";
    if (upper === "EUR") return "€";
    if (upper) return upper + " ";
    if (host && /\.cn$/i.test(host)) return "¥";
    return "$";
  }

  function formatMoney(amount, symbol) {
    if (amount === null || !Number.isFinite(amount)) return null;
    const abs = Math.abs(amount);
    const digits = abs > 0 && abs < 0.01 ? 4 : 2;
    const sign = amount < 0 ? "-" : "";
    return sign + symbol + abs.toFixed(digits);
  }

  function normalizeIsoTime(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      // Values < 1e12 are Unix seconds; >= 1e12 are Unix milliseconds.
      const ms = value < 1e12 ? value * 1000 : value;
      try {
        return new Date(ms).toISOString();
      } catch (_err) {
        return null;
      }
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric) && /^\d+(\.\d+)?$/.test(trimmed)) {
        return normalizeIsoTime(numeric);
      }
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) {
        return new Date(parsed).toISOString();
      }
      return trimmed;
    }
    return null;
  }

  function parseBaseUrl(baseUrl) {
    if (typeof baseUrl !== "string") return null;
    const match = /^(https?):\/\/([^\/?#]+)([^?#]*)/i.exec(baseUrl.trim());
    if (!match) return null;
    const scheme = match[1].toLowerCase();
    const authority = match[2];
    const host = authority.replace(/:\d+$/, "").toLowerCase();
    const path = (match[3] || "").replace(/\/+$/, "");
    return {
      scheme: scheme,
      authority: authority,
      host: host,
      origin: scheme + "://" + authority,
      path: path,
    };
  }

  function hostMatches(host, suffix) {
    return host === suffix || host.endsWith("." + suffix);
  }

  function detectAdapter(provider) {
    const parsed = parseBaseUrl(provider && provider.baseUrl);
    if (!parsed) return null;
    const host = parsed.host;
    const path = parsed.path.toLowerCase();
    if (hostMatches(host, "deepseek.com")) return "deepseek";
    if (hostMatches(host, "openrouter.ai")) return "openrouter";
    if (hostMatches(host, "moonshot.cn") || hostMatches(host, "moonshot.ai")) return "moonshot";
    if (hostMatches(host, "siliconflow.cn") || hostMatches(host, "siliconflow.com")) return "siliconflow";
    if (hostMatches(host, "bigmodel.cn") || hostMatches(host, "z.ai")) return "zhipu";
    if (hostMatches(host, "kimi.com") || hostMatches(host, "kimi.ai")) return "kimi_code";
    if (path.indexOf("/coding") >= 0 && host.indexOf("kimi") >= 0) return "kimi_code";
    if (hostMatches(host, "opencode.ai")) {
      if (path.indexOf("/inference/go") >= 0 || (provider && provider.billingMode === "plan")) {
        return "opencode_go";
      }
      return null;
    }
    if (SKIP_GENERIC_RELAY_HOSTS[host]) return null;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
      // Allow local test servers or local relays only if provider requires an API key.
      return provider && provider.requiresApiKey ? "oneapi" : null;
    }
    if (provider && provider.requiresApiKey) return "oneapi";
    return null;
  }

  function safeJsonParse(body) {
    if (typeof body !== "string" || !body.trim()) return null;
    try {
      return JSON.parse(body);
    } catch (_err) {
      return null;
    }
  }

  // --- Vendor response parsers -----------------------------------------------

  function parseDeepSeekBalance(json, provider) {
    if (!isPlainObject(json)) return null;
    const infos = Array.isArray(json.balance_infos) ? json.balance_infos : [];
    const parts = [];
    for (let i = 0; i < infos.length; i += 1) {
      const info = infos[i];
      if (!isPlainObject(info)) continue;
      const total = toNumber(info.total_balance);
      if (total === null) continue;
      const sym = currencySymbol(info.currency, "api.deepseek.com");
      const formatted = formatMoney(total, sym);
      if (formatted) {
        if (infos.length === 1 || total > 0 || parts.length === 0) {
          parts.push(formatted);
        }
      }
    }
    if (parts.length === 0 && json.is_available === false) {
      parts.push("¥0.00");
    }
    if (parts.length === 0) return null;
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || null,
      balance_text: parts.join(" · "),
      windows: [],
    };
  }

  function parseOpenRouterQuota(keyJson, creditsJson, provider) {
    const keyData = isPlainObject(keyJson) && isPlainObject(keyJson.data) ? keyJson.data : null;
    const creditData =
      isPlainObject(creditsJson) && isPlainObject(creditsJson.data) ? creditsJson.data : null;
    if (!keyData && !creditData) return null;

    let balanceText = null;
    const windows = [];

    if (creditData) {
      const totalCredits = toNumber(creditData.total_credits);
      const totalUsage = toNumber(creditData.total_usage);
      if (totalCredits !== null && totalUsage !== null) {
        const remaining = Math.max(0, totalCredits - totalUsage);
        balanceText = formatMoney(remaining, "$");
        if (totalCredits > 0) {
          windows.push({
            label: "Credits",
            used_percent: clampPercent((totalUsage / totalCredits) * 100),
            remaining: Math.round(remaining * 100) / 100 >= 1 ? Math.round(remaining) : null,
            limit: totalCredits >= 1 ? Math.round(totalCredits) : null,
            reset_at: null,
          });
        }
      }
    }

    if (keyData) {
      const limit = toNumber(keyData.limit);
      const limitRemaining = toNumber(keyData.limit_remaining);
      const usage = toNumber(keyData.usage);
      if (limit !== null && limit > 0) {
        const used = usage !== null ? usage : limitRemaining !== null ? Math.max(0, limit - limitRemaining) : 0;
        const rem = limitRemaining !== null ? Math.max(0, limitRemaining) : Math.max(0, limit - used);
        if (!balanceText) {
          balanceText = formatMoney(rem, "$");
        }
        windows.push({
          label: "Key Limit",
          used_percent: clampPercent((used / limit) * 100),
          remaining: null,
          limit: null,
          reset_at: null,
        });
      } else if (!balanceText && usage !== null) {
        balanceText = "Used " + formatMoney(usage, "$");
      }
    }

    if (!balanceText && windows.length === 0) return null;
    const planName =
      provider.planName ||
      (keyData && keyData.is_free_tier === true ? "Free Tier" : null);
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: planName,
      balance_text: balanceText,
      windows: windows,
    };
  }

  function parseMoonshotBalance(json, provider, host) {
    if (!isPlainObject(json)) return null;
    const data = isPlainObject(json.data) ? json.data : json;
    const available = toNumber(data.available_balance);
    if (available === null) return null;
    const sym = currencySymbol(null, host);
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || null,
      balance_text: formatMoney(available, sym),
      windows: [],
    };
  }

  function parseSiliconFlowBalance(json, provider, host) {
    if (!isPlainObject(json)) return null;
    const data = isPlainObject(json.data) ? json.data : json;
    const total = toNumber(data.totalBalance);
    const balance = toNumber(data.balance);
    const charge = toNumber(data.chargeBalance);
    const value =
      total !== null
        ? total
        : balance !== null && charge !== null
          ? balance + charge
          : balance !== null
            ? balance
            : charge;
    if (value === null) return null;
    const sym = currencySymbol(null, host);
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || null,
      balance_text: formatMoney(value, sym),
      windows: [],
    };
  }

  function zhipuWindowLabel(entry) {
    const type = typeof entry.type === "string" ? entry.type.toUpperCase() : "";
    const unit = toNumber(entry.unit);
    const num = toNumber(entry.number);
    if (type === "TIME_LIMIT") {
      if (unit === 5 && num) return "MCP (" + num + "m)";
      return "MCP";
    }
    // BigModel / Z.ai documented units: 3 = hours (usually 5h), 6 = weekly/days (usually 7d or 1w)
    if (unit === 3) {
      return (num && num > 0 ? num : 5) + "h";
    }
    if (unit === 6) {
      if (num === 1 || num === 7 || !num) return "7d";
      return num + "d";
    }
    if (unit === 5) {
      return (num && num > 0 ? num : 1) + "m";
    }
    if (typeof entry.label === "string" && entry.label.trim()) {
      return entry.label.trim();
    }
    if (type === "TOKENS_LIMIT") return "5h";
    return type || "Quota";
  }

  function parseZhipuQuota(json, provider) {
    if (!isPlainObject(json)) return null;
    const data = isPlainObject(json.data) ? json.data : json;
    const limits = Array.isArray(data.limits) ? data.limits : [];
    const windows = [];
    for (let i = 0; i < limits.length; i += 1) {
      const entry = limits[i];
      if (!isPlainObject(entry)) continue;
      let pct = toNumber(entry.percentage);
      const limit = toNumber(entry.usage);
      const currentValue = toNumber(entry.currentValue);
      const remainingRaw = toNumber(entry.remaining);
      let remaining = remainingRaw;
      if (remaining === null && limit !== null && currentValue !== null) {
        remaining = Math.max(0, limit - currentValue);
      }
      if (pct === null) {
        if (limit !== null && limit > 0 && currentValue !== null) {
          pct = (currentValue / limit) * 100;
        } else if (limit !== null && limit > 0 && remaining !== null) {
          pct = ((limit - remaining) / limit) * 100;
        } else {
          continue;
        }
      }
      const win = {
        label: zhipuWindowLabel(entry),
        used_percent: clampPercent(pct),
        remaining: remaining !== null && remaining >= 0 ? Math.round(remaining) : null,
        limit: limit !== null && limit > 0 ? Math.round(limit) : null,
        reset_at: normalizeIsoTime(entry.nextResetTime || entry.resetTime || entry.reset_at),
      };
      windows.push(win);
    }
    if (windows.length === 0) return null;
    const rawLevel = typeof data.level === "string" && data.level.trim() ? data.level.trim() : null;
    const planName =
      provider.planName ||
      (rawLevel ? "Coding Plan (" + rawLevel + ")" : "Coding Plan");
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: planName,
      balance_text: null,
      windows: windows,
    };
  }

  function kimiWindowLabel(win) {
    if (!isPlainObject(win)) return "Quota";
    const duration = toNumber(win.duration);
    const unit = typeof win.timeUnit === "string" ? win.timeUnit.toUpperCase() : "";
    if (unit.indexOf("MINUTE") >= 0 && duration) {
      if (duration >= 60 && duration % 60 === 0) return duration / 60 + "h";
      return duration + "m";
    }
    if (unit.indexOf("HOUR") >= 0 && duration) return duration + "h";
    if (unit.indexOf("DAY") >= 0 && duration) return duration + "d";
    if (unit.indexOf("WEEK") >= 0 && duration) return duration === 1 ? "7d" : duration + "w";
    if (unit.indexOf("MONTH") >= 0 && duration) return duration + "mo";
    return duration ? String(duration) : "Quota";
  }

  function buildKimiWindow(label, detail) {
    if (!isPlainObject(detail)) return null;
    const limit = toNumber(detail.limit);
    const used = toNumber(detail.used);
    const remainingRaw = toNumber(detail.remaining);
    let remaining = remainingRaw;
    if (remaining === null && limit !== null && used !== null) {
      remaining = Math.max(0, limit - used);
    }
    let pct = toNumber(detail.usedPercent || detail.percentage);
    if (pct === null) {
      if (limit !== null && limit > 0 && used !== null) {
        pct = (used / limit) * 100;
      } else if (limit !== null && limit > 0 && remaining !== null) {
        pct = ((limit - remaining) / limit) * 100;
      } else {
        return null;
      }
    }
    return {
      label: label,
      used_percent: clampPercent(pct),
      remaining: remaining !== null && remaining >= 0 ? Math.round(remaining) : null,
      limit: limit !== null && limit > 0 ? Math.round(limit) : null,
      reset_at: normalizeIsoTime(detail.resetTime || detail.reset_at),
    };
  }

  function formatKimiMembership(level) {
    if (typeof level !== "string" || !level.trim()) return null;
    const cleaned = level.trim().replace(/^LEVEL_/i, "");
    if (!cleaned) return null;
    return "Kimi Code " + cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
  }

  function parseKimiCodeQuota(json, provider) {
    if (!isPlainObject(json)) return null;
    const data = isPlainObject(json.data) ? json.data : json;
    const windows = [];
    const seenLabels = Object.create(null);

    const limits = Array.isArray(data.limits) ? data.limits : [];
    for (let i = 0; i < limits.length; i += 1) {
      const item = limits[i];
      if (!isPlainObject(item)) continue;
      const label = kimiWindowLabel(item.window);
      const win = buildKimiWindow(label, item.detail || item);
      if (win && !seenLabels[win.label]) {
        seenLabels[win.label] = true;
        windows.push(win);
      }
    }

    if (isPlainObject(data.usage)) {
      const weekly = buildKimiWindow("7d", data.usage);
      if (weekly && !seenLabels[weekly.label]) {
        seenLabels[weekly.label] = true;
        windows.push(weekly);
      }
    }

    if (windows.length === 0) return null;
    const membership =
      isPlainObject(data.user) && isPlainObject(data.user.membership)
        ? formatKimiMembership(data.user.membership.level)
        : null;
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || membership || "Kimi Code",
      balance_text: null,
      windows: windows,
    };
  }

  function parseOpenCodeGoQuota(json, provider) {
    if (!isPlainObject(json)) return null;
    const usage = isPlainObject(json.usage) ? json.usage : json;
    const specs = [
      { key: "rolling", label: "5h" },
      { key: "weekly", label: "7d" },
      { key: "monthly", label: "30d" },
    ];
    const windows = [];
    for (let i = 0; i < specs.length; i += 1) {
      const spec = specs[i];
      const entry = usage[spec.key];
      if (!isPlainObject(entry)) continue;
      const pct = toNumber(entry.percent);
      if (pct === null) continue;
      windows.push({
        label: spec.label,
        used_percent: clampPercent(pct),
        remaining: null,
        limit: null,
        reset_at: normalizeIsoTime(entry.resetsAt || entry.reset_at),
      });
    }
    if (windows.length === 0) return null;
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || "OpenCode Go",
      balance_text: null,
      windows: windows,
    };
  }

  function parseOneApiQuota(subJson, usageJson, provider) {
    if (!isPlainObject(subJson)) return null;
    const hardLimit = toNumber(subJson.hard_limit_usd);
    if (hardLimit === null || hardLimit <= 0) return null;

    // OneAPI / NewAPI `/v1/dashboard/billing/usage` returns `total_usage` in USD cents.
    const totalUsageCents = isPlainObject(usageJson) ? toNumber(usageJson.total_usage) : null;
    const usedUsd = totalUsageCents !== null ? totalUsageCents / 100 : null;
    const remainingUsd = usedUsd !== null ? Math.max(0, hardLimit - usedUsd) : hardLimit;

    const windows = [];
    if (usedUsd !== null) {
      windows.push({
        label: "Quota",
        used_percent: clampPercent((usedUsd / hardLimit) * 100),
        remaining: null,
        limit: null,
        reset_at: normalizeIsoTime(subJson.access_until),
      });
    }
    return {
      provider: provider.name || provider.id,
      source: "plugin:" + PLUGIN_ID,
      plan_name: provider.planName || null,
      balance_text: formatMoney(remainingUsd, "$"),
      windows: windows,
    };
  }

  function currentMonthDateRange() {
    const now = new Date();
    const pad = function (n) {
      return n < 10 ? "0" + n : String(n);
    };
    const year = now.getFullYear();
    const month = pad(now.getMonth() + 1);
    const day = pad(now.getDate());
    return {
      start_date: year + "-" + month + "-01",
      end_date: year + "-" + month + "-" + day,
    };
  }

  // Export pure parsers for automated tests outside QuickJS.
  const exported = {
    parseBaseUrl: parseBaseUrl,
    detectAdapter: detectAdapter,
    parseDeepSeekBalance: parseDeepSeekBalance,
    parseOpenRouterQuota: parseOpenRouterQuota,
    parseMoonshotBalance: parseMoonshotBalance,
    parseSiliconFlowBalance: parseSiliconFlowBalance,
    parseZhipuQuota: parseZhipuQuota,
    parseKimiCodeQuota: parseKimiCodeQuota,
    parseOpenCodeGoQuota: parseOpenCodeGoQuota,
    parseOneApiQuota: parseOneApiQuota,
  };
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = exported;
  }

  if (typeof __pigHost === "undefined" || !__pigHost || !__pigHost.params || !__pigHost.params.plugin) {
    return;
  }

  // --- Host Protocol Runtime -------------------------------------------------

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
  let ready = false;
  let requestCounter = 0;
  const pendingServices = Object.create(null);
  const queuedSends = [];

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

  function callService(service, payload) {
    if (disposed) return Promise.reject(new Error("plugin stopped"));
    const reqId = id.instance + "#pq-" + (++requestCounter);
    return new Promise(function (resolve, reject) {
      let timer = null;
      const entry = {
        resolve: function (v) {
          if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
          resolve(v);
        },
        reject: function (e) {
          if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
          reject(e);
        },
      };
      pendingServices[reqId] = entry;
      const send = function () {
        if (disposed || !pendingServices[reqId]) return;
        if (typeof setTimeout === "function") {
          timer = setTimeout(function () {
            if (!pendingServices[reqId]) return;
            delete pendingServices[reqId];
            reject(new Error(service + " timed out"));
          }, REQUEST_TIMEOUT_MS);
        }
        post(
          "service.request",
          "services",
          {
            service: service,
            payload: payload === undefined ? null : payload,
            sessionId: null,
            workspaceId: null,
          },
          reqId
        );
      };
      if (ready) send();
      else queuedSends.push(send);
    });
  }

  function settleService(msg) {
    const reqId = msg.requestId;
    if (!reqId || !pendingServices[reqId]) return;
    const entry = pendingServices[reqId];
    delete pendingServices[reqId];
    const body = msg.body || {};
    const res = body.result;
    if (res && typeof res === "object" && "Err" in res) {
      const errObj = res.Err || {};
      entry.reject(new Error(errObj.message || errObj.code || "service error"));
      return;
    }
    entry.resolve(res && typeof res === "object" && "Ok" in res ? res.Ok : res);
  }

  function providerGet(providerId, url, query, headers) {
    const payload = {
      providerId: providerId,
      url: url,
    };
    if (query) payload.query = query;
    if (headers) payload.headers = headers;
    return callService("provider_http_request", payload);
  }

  // --- Adapter Execution + Cache ---------------------------------------------

  const cacheByProviderId = Object.create(null);
  const inflightByProviderId = Object.create(null);

  async function fetchProviderAdapter(provider, adapter) {
    const parsed = parseBaseUrl(provider.baseUrl);
    if (!parsed) return { supported: false, snapshot: null, error: null };

    if (!provider.hasApiKey && provider.requiresApiKey) {
      return { supported: true, snapshot: null, error: "API key not configured" };
    }

    if (adapter === "deepseek") {
      const res = await providerGet(provider.id, parsed.origin + "/user/balance");
      if (res.status < 200 || res.status >= 300) {
        return { supported: true, snapshot: null, error: "HTTP " + res.status };
      }
      const snapshot = parseDeepSeekBalance(safeJsonParse(res.body), provider);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized balance response",
      };
    }

    if (adapter === "openrouter") {
      const keyRes = await providerGet(provider.id, parsed.origin + "/api/v1/key");
      let creditsJson = null;
      try {
        const credRes = await providerGet(provider.id, parsed.origin + "/api/v1/credits");
        if (credRes.status >= 200 && credRes.status < 300) {
          creditsJson = safeJsonParse(credRes.body);
        }
      } catch (_err) {
        // Optional endpoint; some OpenRouter keys only allow /api/v1/key.
      }
      const keyJson = keyRes.status >= 200 && keyRes.status < 300 ? safeJsonParse(keyRes.body) : null;
      if (!keyJson && !creditsJson) {
        return { supported: true, snapshot: null, error: "HTTP " + keyRes.status };
      }
      const snapshot = parseOpenRouterQuota(keyJson, creditsJson, provider);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized OpenRouter response",
      };
    }

    if (adapter === "moonshot") {
      const res = await providerGet(provider.id, parsed.origin + "/v1/users/me/balance");
      if (res.status < 200 || res.status >= 300) {
        return { supported: true, snapshot: null, error: "HTTP " + res.status };
      }
      const snapshot = parseMoonshotBalance(safeJsonParse(res.body), provider, parsed.host);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized balance response",
      };
    }

    if (adapter === "siliconflow") {
      const res = await providerGet(provider.id, parsed.origin + "/v1/user/info");
      if (res.status < 200 || res.status >= 300) {
        return { supported: true, snapshot: null, error: "HTTP " + res.status };
      }
      const snapshot = parseSiliconFlowBalance(safeJsonParse(res.body), provider, parsed.host);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized user info response",
      };
    }

    if (adapter === "zhipu") {
      const res = await providerGet(
        provider.id,
        parsed.origin + "/api/monitor/usage/quota/limit"
      );
      if (res.status < 200 || res.status >= 300) {
        return { supported: true, snapshot: null, error: "HTTP " + res.status };
      }
      const snapshot = parseZhipuQuota(safeJsonParse(res.body), provider);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "No rolling quota windows returned",
      };
    }

    if (adapter === "kimi_code") {
      const res = await providerGet(provider.id, parsed.origin + "/coding/v1/usages");
      if (res.status < 200 || res.status >= 300) {
        return { supported: true, snapshot: null, error: "HTTP " + res.status };
      }
      const snapshot = parseKimiCodeQuota(safeJsonParse(res.body), provider);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized Kimi Code usage response",
      };
    }

    if (adapter === "opencode_go") {
      const res = await providerGet(provider.id, parsed.origin + "/inference/go/v1/usage");
      if (res.status < 200 || res.status >= 300) {
        const errJson = safeJsonParse(res.body);
        const apiMsg =
          isPlainObject(errJson) &&
          isPlainObject(errJson.error) &&
          typeof errJson.error.message === "string" &&
          errJson.error.message.trim()
            ? errJson.error.message.trim()
            : null;
        return {
          supported: true,
          snapshot: null,
          error: apiMsg || "HTTP " + res.status,
        };
      }
      const snapshot = parseOpenCodeGoQuota(safeJsonParse(res.body), provider);
      return {
        supported: true,
        snapshot: snapshot,
        error: snapshot ? null : "Unrecognized OpenCode Go usage response",
      };
    }

    if (adapter === "oneapi") {
      const subRes = await providerGet(
        provider.id,
        parsed.origin + "/v1/dashboard/billing/subscription"
      );
      if (subRes.status < 200 || subRes.status >= 300) {
        // Generic relay probe: gracefully mark unsupported on 401/403/404/5xx.
        return { supported: false, snapshot: null, error: null };
      }
      const subJson = safeJsonParse(subRes.body);
      if (!isPlainObject(subJson) || toNumber(subJson.hard_limit_usd) === null) {
        return { supported: false, snapshot: null, error: null };
      }
      let usageJson = null;
      try {
        const range = currentMonthDateRange();
        const usageRes = await providerGet(
          provider.id,
          parsed.origin + "/v1/dashboard/billing/usage",
          range
        );
        if (usageRes.status >= 200 && usageRes.status < 300) {
          usageJson = safeJsonParse(usageRes.body);
        }
      } catch (_err) {
        // Subscription limit is still useful even if usage query fails.
      }
      const snapshot = parseOneApiQuota(subJson, usageJson, provider);
      return {
        supported: Boolean(snapshot),
        snapshot: snapshot,
        error: null,
      };
    }

    return { supported: false, snapshot: null, error: null };
  }

  function refreshOneProvider(provider, force) {
    const adapter = detectAdapter(provider);
    if (!adapter) {
      const unsupportedEntry = {
        providerId: provider.id,
        providerName: provider.name,
        billingMode: provider.billingMode || "api",
        planName: provider.planName || null,
        adapter: null,
        supported: false,
        snapshot: null,
        fetchedAtMs: Date.now(),
        error: null,
      };
      cacheByProviderId[provider.id] = unsupportedEntry;
      return Promise.resolve(unsupportedEntry);
    }

    const existing = cacheByProviderId[provider.id];
    const now = Date.now();
    if (!force && existing && now - existing.fetchedAtMs < CACHE_TTL_MS) {
      return Promise.resolve(existing);
    }
    if (inflightByProviderId[provider.id]) {
      return inflightByProviderId[provider.id];
    }

    const task = fetchProviderAdapter(provider, adapter)
      .then(function (outcome) {
        const ts = Date.now();
        let snap = outcome.snapshot;
        if (snap) {
          snap = Object.assign({}, snap, { updated_at_ms: ts });
        }
        const entry = {
          providerId: provider.id,
          providerName: provider.name,
          billingMode: provider.billingMode || "api",
          planName: (snap && snap.plan_name) || provider.planName || null,
          adapter: adapter,
          supported: outcome.supported,
          snapshot: snap,
          fetchedAtMs: ts,
          error: outcome.error,
        };
        cacheByProviderId[provider.id] = entry;
        if (snap) {
          return callService("quota_upsert", snap)
            .catch(function () {
              // Persist failure should not drop the freshly fetched UI snapshot.
            })
            .then(function () {
              return entry;
            });
        }
        return entry;
      })
      .catch(function (err) {
        const message = err && typeof err.message === "string" ? err.message : String(err);
        const entry = {
          providerId: provider.id,
          providerName: provider.name,
          billingMode: provider.billingMode || "api",
          planName: provider.planName || null,
          adapter: adapter,
          supported: adapter !== "oneapi",
          snapshot: existing ? existing.snapshot : null,
          fetchedAtMs: Date.now(),
          error: adapter === "oneapi" ? null : message,
        };
        cacheByProviderId[provider.id] = entry;
        return entry;
      })
      .finally(function () {
        delete inflightByProviderId[provider.id];
      });

    inflightByProviderId[provider.id] = task;
    return task;
  }

  async function handleQuery(params, force) {
    const req = isPlainObject(params) ? params : {};
    const targetProviderId =
      typeof req.providerId === "string" && req.providerId.trim() ? req.providerId.trim() : null;
    const refreshIfStale = force || req.refreshIfStale !== false;

    const providers = await callService("provider_list", null);
    const list = Array.isArray(providers) ? providers : [];

    // Drop stale cache entries for removed/disabled providers.
    const activeIds = Object.create(null);
    for (let i = 0; i < list.length; i += 1) {
      activeIds[list[i].id] = true;
    }
    const cachedKeys = Object.keys(cacheByProviderId);
    for (let i = 0; i < cachedKeys.length; i += 1) {
      if (!activeIds[cachedKeys[i]]) delete cacheByProviderId[cachedKeys[i]];
    }

    const targets = targetProviderId
      ? list.filter(function (p) {
          return p.id === targetProviderId || p.name === targetProviderId;
        })
      : list;

    if (refreshIfStale && targets.length > 0) {
      await Promise.all(
        targets.map(function (p) {
          return refreshOneProvider(p, force);
        })
      );
    }

    const results = list.map(function (p) {
      if (cacheByProviderId[p.id]) return cacheByProviderId[p.id];
      const adapter = detectAdapter(p);
      return {
        providerId: p.id,
        providerName: p.name,
        billingMode: p.billingMode || "api",
        planName: p.planName || null,
        adapter: adapter,
        supported: Boolean(adapter),
        snapshot: null,
        fetchedAtMs: 0,
        error: null,
      };
    });

    return {
      providers: results,
      updatedAtMs: Date.now(),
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
      ready = true;
      const pending = queuedSends.splice(0, queuedSends.length);
      for (let i = 0; i < pending.length; i += 1) {
        pending[i]();
      }
    } else if (msg.kind === "lifecycle.health") {
      const healthBody = msg.body || {};
      post("lifecycle.health", "lifecycle", {
        token: healthBody.token != null ? healthBody.token : 0,
      });
    } else if (msg.kind === "lifecycle.stop") {
      disposed = true;
      const keys = Object.keys(pendingServices);
      for (let i = 0; i < keys.length; i += 1) {
        const entry = pendingServices[keys[i]];
        delete pendingServices[keys[i]];
        entry.reject(new Error("plugin stopped"));
      }
    } else if (msg.kind === "service.response") {
      settleService(msg);
    } else if (msg.kind === "ui.invoke") {
      const invokeBody = msg.body || {};
      const requestId = msg.requestId || invokeBody.requestId || "";
      if (!requestId) return;
      const method = typeof invokeBody.method === "string" ? invokeBody.method.trim() : "";
      let promise;
      if (method === "getQuotas") {
        promise = handleQuery(invokeBody.params, false);
      } else if (method === "refreshQuotas") {
        const p = isPlainObject(invokeBody.params) ? invokeBody.params : {};
        promise = handleQuery(p, p.force !== false);
      } else {
        post(
          "ui.result",
          "services",
          {
            requestId: requestId,
            ok: false,
            error: {
              code: "not_found",
              message: "UI method `" + method + "` is not registered",
            },
          },
          requestId
        );
        return;
      }

      promise.then(
        function (result) {
          post(
            "ui.result",
            "services",
            {
              requestId: requestId,
              ok: true,
              result: result,
            },
            requestId
          );
        },
        function (err) {
          const message = err && typeof err.message === "string" ? err.message : String(err);
          post(
            "ui.result",
            "services",
            {
              requestId: requestId,
              ok: false,
              error: {
                code: "execution_error",
                message: message,
              },
            },
            requestId
          );
        }
      );
    }
  });

  post("lifecycle.hello", "lifecycle", {
    uiProtocol: id.protocol,
    servicesProtocol: id.servicesProtocol || 1,
  });
})();
