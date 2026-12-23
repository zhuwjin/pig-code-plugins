# Provider Quotas & Balances (`com.pigcode.ext.provider-quotas`)

Official hybrid Pig Code plugin that fetches real-time provider balances and rolling window quotas (5-hour, weekly, monthly) using `pig-daemon`'s host-signed same-domain HTTP proxy—without ever duplicating API keys or exposing plaintext keys to plugin JavaScript.

## Supported Providers (First Wave)

- **DeepSeek** (`api.deepseek.com`): account balance (`GET /user/balance`)
- **OpenRouter** (`openrouter.ai`): key usage/limit and account credits (`GET /api/v1/key`, `GET /api/v1/credits`)
- **Moonshot / Kimi API** (`api.moonshot.cn`, `api.moonshot.ai`): available/cash/voucher balance (`GET /v1/users/me/balance`)
- **SiliconFlow** (`api.siliconflow.cn`, `api.siliconflow.com`): total/charge balance (`GET /v1/user/info`)
- **Zhipu BigModel / Z.ai Coding Plan** (`open.bigmodel.cn`, `api.z.ai`): 5-hour & weekly rolling token windows and MCP quota (`GET /api/monitor/usage/quota/limit`)
- **Kimi Code** (`api.kimi.com`, `api.kimi.ai`): 5-hour & weekly rolling windows (`GET /coding/v1/usages`)
- **OpenCode Go** (`opencode.ai/inference/go`): 5-hour rolling, weekly & monthly usage windows (`GET /inference/go/v1/usage`)
- **OneAPI / NewAPI relays**: best-effort billing subscription & monthly usage (`GET /v1/dashboard/billing/subscription` + `/v1/dashboard/billing/usage`)

## Architecture

- **Backend (`.pigpkg`)**: requests the `provider.quota` capability, queries configured providers via `provider_http_request`, normalizes responses into `ProviderQuotaSnapshot`s, persists them to SQLite via `quota_upsert`, and exposes `getQuotas` / `refreshQuotas` UI methods.
- **Desktop UI Extension (`.nshpkg`)**: registers a compact `status_bar` widget next to `token-stats` that follows the active provider, shows live balance or rolling window percentages, opens a detailed Popover with progress bars, reset countdowns, other providers' cached quotas, and a manual Refresh button.
