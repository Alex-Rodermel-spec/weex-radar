# WEEX #391 — independent pullback experiment

This is **local research only**, based on the existing immutable WEEX minute
archive (the compact JSONL format of scripts/weex-private-export-370.mjs).
It does not modify production execution, #370, #377–390, the Optuna cloud
worker, live notification rules, scheduling, credentials, history or balances.
No additional API or storage requests are made by this replay.

The following fixed hypotheses compare on the same eligible canonical seeds:
- BREAKOUT_30: direct 30-minute bracket comparator, net reward/risk and
  leverage-buffer checks. This is **not** an exact account/pilot reconstruction.
- PULLBACK_30 and PULLBACK_120: frozen room, ATR/EMA overextension and closed
  retracement/retest confirmation; next minute open, with better valid quotes
  allowed. PULLBACK_ATR_120 adds the existing 1.3x ATR/cost screening hypothesis.
- STRUCTURE_120: cap target slightly before the next confirmed opposing level.
- PARTIAL_120: modeled 50% at 1R if reached before structural target; remaining
  leg protection only after a completed candle and on the next bar.
- FULL_60 / FULL_120 / FULL_240: structural/partial strategy plus closed 1m
  microstructure reversal or half-horizon stagnant trade exit, next open.
  Horizons count from actual modeled entry.

Room: 1.2 ATR or half initial stop distance, whichever is larger; extension
limit 1.75 ATR from frozen EMA21 and, if known, confirmed trend origin. Fib
0.382–0.618 from a confirmed higher low/lower high and already observed
opposing structure break; no future candles. Retest tolerance 0.15 ATR;
wick >= 40% of range or a confirmed local pivot break; 10 one-minute bars
maximum wait; target and initial stop invalidate stale entries. Missing
context or price paths are reported, not converted to zero-return skips.
All values are fixed **experimental** hypotheses, not live settings.

## Run locally with existing private batches

Use the authorized private export workflow; keep the private source files on
the authorized machine. Do not copy raw market memory into GitHub, external
AI calls or public artifacts. Provide contiguous JSONL files in chronological
order covering exactly seven days per phase. The first minute of each phase
is explicit. The command performs no network access; if the full archive is
not available, do not fabricate it. Existing export is bounded to 120 minutes
per invocation; do not launch bulk export unless its cost is independently
approved.

```sh
node scripts/weex-pullback-replay-391.mjs TRAIN <phase-start-UTC-ISO> <private-jsonl-files...> > train-report.json
node scripts/weex-pullback-replay-391.mjs HOLDOUT <next-phase-start-UTC-ISO> --prior train-report.json <private-jsonl-files...> > holdout-report.json
node scripts/weex-pullback-replay-391.mjs FORWARD <next-phase-start-UTC-ISO> --prior holdout-report.json <private-jsonl-files...> > forward-report.json
```

The phase runner rejects missing/duplicate minute slots, refuses qualification if any
configured market lacks its required closed minute, and requires a complete
previous phase for HOLDOUT/FORWARD, and evaluates only frozen selections plus
the comparator after TRAIN. A candidate that fails HOLDOUT cannot be evaluated
as a selected FORWARD candidate. Groups are CRYPTO/METALS/FX/EQUITY x LONG/SHORT.
Comparisons include skipped opportunities as zero, missing outcomes as missing,
net modeled round-trip costs from canonical seeds and an additional 10 bps
stress proxy. Qualification needs minimum 100/60/20 measured trades,
three dates, paired coverage >=95%, positive net/stress and paired lift,
and gain/loss ratio >=1.25. It is not a profit guarantee, independent actual
fills, portfolio allocation, verified funding or a deployment approval.

The compact snapshots do not establish funding settlement or account execution.
Reported P&L is **before unknown funding**; residual stop protection covers
modeled costs and 10 bps stress, not guaranteed final break-even. A further
funding-aware independent portfolio comparison and code review are mandatory
before any separate decision to activate a paper strategy. Nothing promotes
automatically. Never enable real orders based on this report.
