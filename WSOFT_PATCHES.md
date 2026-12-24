# Fork Maintenance

Branch `wsoft/3.8.56` = upstream `v3.8.56` (`1644dcc888`) plus the wsoft patches below.
Rule for every upgrade: when upstream solves the same problem, take upstream and drop our
patch; otherwise carry the patch and keep its regression test.

## Carried patches

| Patch | Why it is still needed on 3.8.56 |
|---|---|
| Cursor usage: Auto + Composer and API only, no Total (from d0332502af) | upstream still emits Total from plan usage |
| Kimi: 403 "subscription does not have access to <model>" is MODEL_NOT_FOUND (from 14896543a0) | upstream would treat it as an account problem |
| Kimi Coding `k3-256k` in the stable catalog (from abade0bd3b) | upstream ships K3.1 Pro/Highspeed but not k3-256k; LiteLLM routes `omni-kimi-k3-256k` to it |
| Quota overview: Codex `unauthorized`/`account_deactivated`/`oauth_invalid_token` is an expired token (from a737b3dfdd) | upstream only reads testStatus/expiry |
| ru.json: real "Вкл."/"Выкл." provider toggle labels (from 6838ae4460) | upstream still has "Toggle On/Off Short" |
| Regression test: cold-cache web_search replay keeps numeric cached_tokens | guards the 2026-12-23 production case (upstream already passes) |

TokenGateway also filters the Cursor Total window client-side.

## Dropped because upstream 3.8.56 solves the same problem

Claude Opus 5.5 registry entry; Kimi monthly membership quota; turn guard reentry; Codex quota
exhaustion vs cutoff; model scope for transient cooldowns; OpenCode free-tier compatibility;
client abort listener release (upstream `releaseClientAbortListener`); Codex web_search replay
action sanitizing (upstream also drops `sources`); Responses usage `cached_tokens` and id-less
`function_call_output` (upstream terminal usage guard, #23329 thread handoffs and pending-call
pairing; arbitrary orphan outputs stay dropped by upstream design #2893); provider row layout;
the 401 short-circuit on the per-connection usage route (upstream refreshes rotating Codex
tokens there). The eight upstream PRs we had backported (#15357, #16269, #16752, #17269,
#16262, #15277, #17103, #16380) are part of 3.8.56.

## Upgrade Checks

- Run the carried patches' tests and the neighbouring upstream tests before building.
- Build and validate the package separately before deployment; source publication
  does not prove package readiness.
- Verify model identity, streaming, structured tools and conversation replay.
- Never commit credentials, account state, environment files or generated bundles.
