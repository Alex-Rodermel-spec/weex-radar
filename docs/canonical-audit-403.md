# Canonical opportunity audit #403

Extends the existing canonical-timing journal, with the same frozen seeds and
closed minute paths. No extra market/API requests, paid AI calls, schedules,
orders, account changes, or promotion. Historical canonical group/source
aggregates are separate from newly frozen per-instrument/side cohorts.

- Existing 30 instruments, 60 separate symbol/side cohorts; absent cohort means
  no eligible observations, never a zero-return strategy. TRAIN/HOLDOUT/FORWARD
  phases start at first deployed observation; crossing-path phase boundaries
  excluded.
- Compare unfiltered valid path, economic RR1 control, full (RR1, chase <=8bps,
  ATR >=1.3x costs), removing each of those gates independently, and bounded
  ATR-dependent chase (0.25 ATR, clipped to 3–20bps). All economic arms maintain
  positive reward after costs, valid bracket, 250bps risk buffer and model session.
  Delay 5/10/15 and retest are compared to RR1; calendar H30, not equal hold duration.
- Metrics include expected, measured, skipped, missing, net and stress sums,
  wins. Unknown data are not zero results. All modeled costs are the original
  26bps plus observed spread, +10bps stress; account fills/funding not verified.
- Existing portfolio audit refusal codes joined by canonical ID, when present.
  Candidates refused before a valid frozen canonical plan cannot be replayed
  here; absence of refusal is not acceptance.
- Every complete non-overlapping 30-minute path records direction and strong
  moves >=50bps. Matching direction receipt within the window is not a trade.
  Missing receipt coverage stays unknown, not a confirmed missed signal.
- News context is frozen from existing rotating discovery feed with <=25-minute
  check age, <=60-minute first observation. Partial coverage is not news absence.
  Source lineage is descriptive, not independent votes; no new global-intelligence
  source subscriptions. ASTRA receives bounded TRAIN-only summaries under its
  existing daily request cap.
- Optuna mode --timing-403 screens existing public canonical TRAIN aggregates,
  then the new per-symbol TRAIN cells when available. It requires a complete
  shared denominator, enough measured observations, positive net & stress, and
  lift vs control. Never automatic promotion or independent validation.
- Existing #402 equal-hold entry/exit replay and #396–399 forward studies remain
  separate and unchanged. Existing hedge/funding investigation remains separate.
