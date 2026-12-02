# Confirmed per-symbol and strong-move research

This report extension is read-only and uses only the existing encrypted journal's actually published confirmed LONG/SHORT alerts.

- `confirmedDirectionStudy.windows[30|90].bySymbol` exposes signed 1m/5m/10m/15m/30m close outcomes and the first three aligned 5m closes for each symbol, with LONG and SHORT kept separate.
- `confirmedStrongCloseMinuteStudy` applies the existing first fully subsequent closed-1m path measurement to the confirmed-alert archive only. It reports first +50bps, +100bps and -50bps checkpoints, including per-symbol and per-direction coverage.
- The existing `strongCloseMinuteStudy` remains the separate published FORECAST cohort. The two sources are never merged.

Symbol-level directional percentages and means are suppressed until at least 20 observed rows per horizon; raw counts, pending and NO_DATA remain visible. A 1/1 or 2/2 subgroup is therefore explicitly INSUFFICIENT_N, not a 100% edge.

A missing contiguous path is UNKNOWN, not a miss. The first observed threshold close is not the exact intrabar onset, an executable fill, or realized P&L. These aggregates do not include an execution cost model and cannot establish net edge.

No new market requests, cron jobs, storage services, notifications, order routes, secrets, or live gates are added or changed. The new fields are derived from already stored closed-candle paths in the encrypted journal.
