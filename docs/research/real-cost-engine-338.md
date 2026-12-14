# WEEX #338 — REAL COST ENGINE / fixed-trade sensitivity

Snapshot: 2026-12-14 05:47:00 Europe/Berlin; production #337, f7280b59. Read-only evolution-status. 120 closed virtual account trades, 28 distinct signal entries; leverage accounts are correlated. No balances or order rules changed.

## Reconciliation

All 120 recorded trades replayed. Legacy gross minus modeled cost reproduced recorded net per trade to 0.00001 EUR. Aggregate gross -0.192305 EUR, old cost 15.295864 EUR, old net -15.488167 EUR. No baseline mismatches. Standard public taker rate 8 bps per side, calculated on respective simulated entry and exit notionals. Reference: https://www.weex.com/help/articles/4415852872601 . Public funding history matched all 120 account records, zero estimated funding conditional on completeness of the reported history. Funding boundary ambiguity excluded by supplied flags; underlying complete API coverage not independently established.

| Extra hypothetical round-trip execution cost | Net EUR | Net with extra 10 bps stress EUR |
| --- | ---: | ---: |
| 0 bps (optimistic fee-only floor) | -9.537672 | -15.377672 |
| 5 bps | -12.458099 | -18.298099 |
| 10 bps | -15.378527 | -21.218527 |
| 20 bps | -21.219381 | -27.059381 |

Extra execution cost is simulated as equal adverse one-way costs on entry and exit reference prices; it is NOT observed spread/slippage. Fees and funding use the same fixed trades; no re-selection, changed risk sizing, or recomputation of stop levels or account limits. This is a cost sensitivity, not a strategy backtest, out-of-sample test, or evidence of profit. Personal fee tier, historical order-book and fills are unverified. No new orders.

## Tests

11/11 new assertion bodies passed in an isolated JS harness using source read back from commit 17b6e531. This is not a full Node test suite or CI result; no GitHub Actions run returned at the time checked.

## Gate before promotion

- Retain original #337 portfolios, alerts, and rules; no reset.
- Obtain timestamped fee evidence, observed bid/ask and depth at entry and exit, mark-based funding coverage with explicit settlement boundaries and data gaps, and actual or explicitly simulated fill evidence.
- Freeze unique signal IDs, as-of timestamps, 1m OHLC, higher timeframe availability, spread and liquidity context, original structure/Fibonacci/CHoCH markers, strategy version, entry/exit decisions, gross and net results and rejected opportunities for Astra/backtest. Exclude credentials and account identifiers.
- Compare on matched inputs, report no fills and unknown data separately; time-block holdout and +10 bps stress. Never silently impute missing execution or funding as zero. Group by unique signal, not leverage replicas.
- No proof of profitability; do not merge or auto-promote this research module before integration tests and independent evaluation.
