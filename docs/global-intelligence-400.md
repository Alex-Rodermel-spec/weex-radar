# Global Intelligence — isolated research candidate

## Audit of main at a95b831d6c4c87d891ed1d09ee13f683a8352523 (#399)
- Existing news: `lib/v110-news-discovery.mjs`, `lib/news-memory.mjs`, rotating feeds every 5m in the market memory cron; public headline candidates; publication metadata diagnostics; no verified market direction.
- Existing news outcomes: `lib/independent-review.mjs` measures 1/5/10/15/30m prospective association; paired pre-controls. Do not replace or reset it.
- Official market universe: `memory-universe.mjs`; equity list includes NVDA, AMD, MSFT, GOOGL, CSCO, MRNA, KO; does not include oil, Samsung, Apple, Anthropic, Broadcom or BlackRock.
- ASTRA and Optuna already have independently constrained training paths. No changes were made to these, production cron, current paper policy, UI, orders, capital or history.

## Additions
Separate, authenticated private endpoint: GET /api/global-intelligence-cron (Bearer CRON_SECRET). Default off; `GLOBAL_INTELLIGENCE_ENABLED=true` is required. No additional schedule. The existing market-memory cron invokes the observer only after a SAVED checkpoint, production only, on 5-minute boundaries with elapsed time at most 22 seconds; otherwise logs a skip. The bounded extra requests/storage may increase existing invocation duration and cost; the flag remains an explicit kill switch. The authenticated endpoint can also be used manually in the allowed slot window. GET ?mode=status is read only, GET ?mode=train returns bounded TRAIN-only observation data for future ASTRA/Optuna intake. Never give these endpoints public access. No alternative host or unverified market feed is used.

Data:
- Trump: independent Trumpstruth archive RSS (not prepublication or licensed direct Truth API); its timestamps are not independently verified. White House, geopolitics and oil topics are discovery feeds.
- Samsung and Apple/Broadcom publisher RSS candidates; NVIDIA and AI-sector discovery, and optional EDGAR submissions. NVIDIA's RSS terms limit use; no direct NVIDIA feed enabled.
- SEC corporate filings: optional `GLOBAL_SEC_CONTACT` descriptive User-Agent with contact email supplied by operator, dynamic ticker-to-CIK map, rotating one issuer per extra poll. EDGAR is public; no claim to parse actual earnings figures or consensus.
- BlackRock, RWA, BUIDL, Securitize, iShares, tokenized funds, stablecoins, infrastructure and ETF news are discovery and SEC filings, not verified on-chain amounts or fund flow data. Source: https://www.blackrock.com/cash/en-us/press-release-t3 ; https://securitize.io/blackrock/buidl ; https://www.sec.gov/search-filings/edgar-application-programming-interfaces .
- PortWatch: UN Global Platform / IMF PortWatch (https://portwatch.imf.org/), aggregate daily tanker counts, potentially delayed and revised. No individual vessel tracking or claim of cargo tonnage.
- EIA: optional free operator-supplied EIA_API_KEY; weekly US field production and commercial crude stocks, exact period and unit validation. https://www.eia.gov/opendata/documentation.php . OPEC/IEA/JODI reports discovered but their tables are not extracted yet.
- WEEX exchangeInfo: actual presence/status of proposed symbols is observational only; no automatic addition. Broadcom was announced delisted Dec 18, 2026: https://www.weex.com/help/articles/qjx4i9xeznrz7jpdrmouyx9q .
- Licensed Truth API / Kpler / VesselFinder / MarineTraffic / Vortexa not connected, no paid requests or secrets.

Safety & limits:
- 3 rotating news fetches + max 1 additional fetch/cycle; bounded per-request timeout/response size. Credentials never logged. Private storage namespace global-intelligence/400/. Immutable slot claim; state writes limited to the route and only after claim. Slot claims remain if failure, skip that cycle. No access to exchange order API. Core market snapshots are read only. Storage failures do not reset existing state.
- News research uses prospective observed first future minute and exact closed endpoints 1/5/10/15/30/60/240m. Endpoint moves are NOT path-wise TP/SL backtests or executable trades; no PnL/funding claims. Missing observations are counted; delayed observations cannot enter TRAIN after its end. Train 7d, four-hour embargo, subsequent holdout; grouped observations remain correlated. No automatic promotion.
- Before any future strategy trial: verify source terms/availability and latency from Vercel, reconcile independent actual events with existing memory, freeze hypotheses, deduplicate correlated events and match non-news control opportunities, use executable fill prices, fees/spread/slippage/funding, test chronological holdout with existing risk gate. No ASTRA paid call or Optuna run triggered by this module; train export is an intake format only.

Rollback: leave GLOBAL_INTELLIGENCE_ENABLED unset/false; don't delete prior research. Enable only after full CI and preview are successful; verify runtime logs and source availability.
