# #378: bounded ASTRA candidate handoff into the existing paper Gatekeeper

Base: #376. This is not a new paper ledger, a new strategy activation system,
or a claim of market outperformance.

- The existing authenticated daily ASTRA request can return zero to two
  allow-listed hypothesis IDs. Invalid/missing IDs do not invalidate the prose
  review. The daily lock and AI budget are unchanged; ASTRA sees only bounded
  TRAIN aggregates, not raw records or HOLDOUT/MONITOR metrics.
- Minute collection reads the already stored private daily result at most
  once per hour, after paper execution, with a 1.2 second wait limit. A valid
  result is queued; no existing epoch is changed. A prospective TRAIN
  generation may freeze up to two hypotheses alongside the five existing
  #363 comparators. No arbitrary hyperparameters, Maker fills or risk changes.
- A candidate uses the exact existing #363 dynamic portfolio kernel. The longer
  entry-delay hypotheses still use the existing anchor-relative bracket
  horizon; this is intentionally **not** a #370 actual-fill exit-horizon change.
  All arms in a candidate generation have the same conservative end-of-window
  seed cutoff. The legacy in-progress generation keeps its existing cutoff.
- The existing 7-day TRAIN, independent 7-day HOLDOUT and 7-day MONITOR gates
  remain. New candidates also require adequate baseline samples and contiguous
  frozen phase provenance. A failed extra hypothesis does not block the original
  comparators. Selection is from the preceding persisted cycle only. Existing
  flat-only switching, pending cancellation, risk halt and rollback continue.
- The offline converter consumes a complete #370 Optuna TRAIN report with
  verified-window metadata format and source digest:
  `node scripts/weex-optuna-candidate-plan-378.mjs nomination.json candidate-plan.json`.
  It translates only the shared chase/room and retest concepts into *new*
  prospective hypotheses. It is not a #370 portfolio-parity claim, does not
  publish privately collected data, and does not upload to or schedule runtime
  ingestion. A trusted offline scheduling/intake route is separate work.
- No reset, account access, actual fills, real orders, notifications, new cron,
  or additional paid model requests. Market performance, actual fees/funding
  and independent Optuna source replay remain unverified by synthetic tests.

Verification: unit tests cover allowlist, stale/future data, missing or rejected
HOLDOUT evidence, frozen cohorts, unchanged legacy comparators, actual modeled
pending-entry schedule, rollback, no leakage, one daily attempt, and offline
report rejection. A deployed checkpoint, successful hourly intake and the
prospective evidence are necessary before claiming live research is running.
