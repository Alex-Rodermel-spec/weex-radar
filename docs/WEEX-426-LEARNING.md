# WEEX #426 — paper-only repair and opportunity evidence
Base: #425 `615a14bbe829e8da24854aba6007be2ad47368a0`.

This branch is not an active release. Automatic Git deployment is disabled for this particular branch in vercel.json. Main, portfolio, active settings, and protected history are unchanged. No real orders or notification changes.

## Implemented
- Repair missing Python smoke dependency in the existing worker package. Local package smoke tests load the actual packaged Node and Python modules.
- Freeze canonical origin, sources and lineage from timing through pending, entry, refusal and closure. Existing stored historical rows are never rewritten.
- Optional bounded private opportunity journal in the existing market-memory minute cycle. It captures canonical refusals, lifecycle transitions, timing decisions, paper pending/retries, entries, exits and risk halts. Writer runs only after the successful immutable checkpoint, with an explicit size/event/time bound; failure does not alter the paper wallet. Missing minute journals remain visible as gaps.
- Optional hourly maturation in the existing Optuna route. Reads 60 minute journals and two existing overlapping archive snapshots; exact closed 240-minute path or explicit MISSING/NO_PLAN; movement, MFE and MAE at 5/15/30/60/120/240 only, not executable fill PnL. Repeated source observations preserve IDs. Deduplication across a complete experiment manifest and actual independent block accounting remain required.
- One guarded setup retry on a new package hash for the same eligible TRAIN, absent result/report, verified stopped sandbox and immutable attempt-2 claim. Legacy claims with no original package hash remain blocked. This does not start a paid sandbox by itself.
- Fixed policy catalog A (existing), B (structure exit only), C (reclaim entry only), D (both). No forced horizon introduced. Freeze policy ID on admission; original positions without new metadata continue using A. Offline replay uses step420; A/A compares complete ledger/event digest. No policy selection from sampled historical fills.
- Explicit offline managed-study runner selects a fixed B/C/D grid with Optuna only on TRAIN, freezes a hash-bound manifest and five disjoint predeclared HOLDOUT windows (240m embargo); local manifest claim is immutable. It is not a production evaluator and does not establish independent opportunities, costs or promotion. Replay denominator currently covers planned seeds only.
- EUR-only active evidence with currency, time bounds, models, fees, open risk and history. Legacy USD evidence stays labeled and separate. No new ASTRA model trigger/quota. Incident monitoring remains on the existing active account.

## Flags (all disabled unless separately authorized)
- `WEEX_LEARN_426_RECORD_WINDOW=<epoch-ms-start>:<epoch-ms-end>`: immutable journal in production only, exact minute-aligned owner-approved period, at most seven days. The legacy boolean alone cannot enable recording; `WEEX_LEARN_426_RECORD=false` disables even a valid window on a new deployment. Missing, malformed, future and expired windows fail closed. No more than 10,080 unique minute objects or 5,160,960,000 bytes for a seven-day window; no catch-up writes or new schedules. `opportunityRecord426` in evolution status shows the window and configured bounds, not actual storage utilization. Actual bytes and coverage are checked against runtime logs and the private store.
  Journal writes occur only after a successful immutable minute checkpoint. A late invocation retains that checkpoint's original slot even across a minute boundary, with a deadline of the earlier of invocation start + 34s and the approved window end. No writes are started with less than 500ms remaining; no retries, catch-up, or changed trading limits.
- `WEEX_LEARN_426_EVALUATE=true`: requires RECORD. Hourly path diagnostics.
- `WEEX_LEARN_426_RETRY_SETUP=true`: opt-in bounded retry, exact eligibility and hash evidence mandatory.
- `WEEX_LEARN_426_PROMOTE`: intentionally not connected to production. No promotion or activation is implemented; owner authorization and hash-bound validation are required before wiring any change of active policy.

## Before rollout
1. Full existing test suite + new regressions; no environment credentials during tests.
2. Review branch, check default-parity and private checkpoint size. Verify existing archive backup before deploy; never clear balances or historical records.
3. With owner approval, deploy default-off code and confirm exact production commit, history, balance, protection, 30-market coverage and no orders.
4. Enable shadow journal only with a documented storage/read budget. Verify seven days of coverage (100% decisions, >=99% matured outcomes including explicit missing states, no duplicate event IDs, minute duration <40s). At maximum, 1440 new minute objects/day, 512KB object cap; actual size and cost must be monitored. Hourly maturation requires a separate explicit opt-in; its per-hour output covers price-path evidence only.
5. The legacy blocked worker requires verifiable provenance of the original package, stopped worker and an eligible exact TRAIN. Current archive gaps may prevent qualification; do not fabricate them.
6. Compare A/A then B/C/D on matched opportunities, complete contiguous archive frames and predeclared protocol. Separate direction/time/fill/exit/cost effects; no forced close; unresolved positions remain unresolved. Long history, funding, actual fee and maker fill evidence are required before any economic claim.
7. Only TRAIN can nominate. HOLDOUT is locked, disjoint with purge/embargo, and evaluated once. At least 200 independent OOS observations, four of five positive windows, positive net under 1.5x costs, acceptable equity drawdown and no worsening relative to baseline. A failed gate does not promote. Existing seen history is TRAIN diagnostic only. No strategy switch, rollback implementation or promotion until validated and explicitly authorized.

No changes to instrument selection, leverage cap, nominal balance, risk thresholds, historical archive or notifications. News freshness, FX/session changes, actual WEEX fees/funding, maker execution, complete causal replay, independent qualification, UI parity and periodic reporting UI verification remain separate work; do not infer them from synthetic tests.
