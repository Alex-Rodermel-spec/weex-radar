# V110 per-symbol strong-move shadow

Status: research-only measurement; no live signal or notification change.

## Why this exists

The existing system-wide strong-move report could not answer the owner's predeclared exploratory questions separately for HYPE confirmed 5m, ZEC confirmed 15m, and SUI published FORECAST 30m. The new panels expose already-archived outcomes by system, symbol, and direction without fetching candles or adding a scheduled job.

## Fixed outcomes

- Published FORECAST and confirmed #108: 5, 10, 15, and 30 minutes after publication.
- FOLLOW and early/aligned research: only their existing 5, 10, and 15 minute horizons. A missing 30m source is not fabricated.
- Strong: signed future closed-1m close at least +50 bps from the frozen reference in the signal direction.
- Very strong: at least +100 bps.
- Adverse: signed close at or below -50 bps.
- The 22 bps round-trip cost proxy is 8+8 bps taker fees plus 3+3 bps slippage. It excludes the observed spread, funding, market impact and actual execution. It is not realized P&L.

The outcome is the close at a fixed horizon, not the first crossing, exact move onset, intrabar peak or executable fill. The separate `strongCloseMinuteStudy` continues to measure the first fully subsequent closed 1m checkpoint reaching +50/+100 bps; that checkpoint is not the true instant the move began.

## Reporting safeguards

Counts remain visible for every subgroup. Percentages and mean bps are withheld unless a subgroup has at least 30 observed outcomes across at least five distinct Europe/Berlin dates. Matured `NO_DATA`, `PENDING`, and absent/invalid `UNKNOWN` outcomes are reported separately and never treated as losses. Each source cohort remains separate; unsent FOLLOW/early research candidates are not published alerts.

## Preselected exploratory pairs

The owner named HYPE confirmed 5m, ZEC confirmed 15m, and SUI published FORECAST 30m for an initial exploratory review. These pairs were selected after inspecting the existing archive, so their historical results are not independent confirmation. The new per-symbol panels are a measurement aid, not a model, a prospective experiment, or proof of edge.

A future test must freeze the model/version and candidate decision before the relevant outcome, compare with a fixed pooled baseline on the same future candidates, retain all misses/unknowns, separate LONG/SHORT, and evaluate costs and adverse moves. Until that exists, keep #108 and FORECAST unchanged, FOLLOW paused, and all real orders disabled.
