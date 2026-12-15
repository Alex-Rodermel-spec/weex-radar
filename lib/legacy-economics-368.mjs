// Frozen non-sensitive aggregates of 101 pre-#367 paper trades. No raw ledger or identifiers.
export const LEGACY_ECONOMICS = {
  "policy": "frozen-347-economics-101-v1",
  "purpose": "RETROSPECTIVE_DIAGNOSTIC_NOT_HOLDOUT",
  "cutoff": 1797308520000,
  "source": "production #367 / unifiedPilot.history; pre-profile closed trades",
  "archiveSlot": 1797304500000,
  "archiveReportedSha256": "bb62c84f6f5561772f2c6d3fe1ed581155d81858202584ec7a04531c0bb52758",
  "totals": {
    "n": 101,
    "wins": 29,
    "losses": 72,
    "netUSD": -5.248271,
    "grossUSD": 1.291695,
    "costUSD": 6.539966,
    "stressUSD": -7.60092,
    "notionalUSD": 2352.649061,
    "breakEvenBps": 5.490386
  },
  "groups": {
    "CRYPTO/LONG": {
      "n": 19,
      "wins": 5,
      "losses": 14,
      "netUSD": -1.782298,
      "grossUSD": -0.329255,
      "costUSD": 1.453043,
      "stressUSD": -2.311772,
      "notionalUSD": 529.474472,
      "breakEvenBps": -6.218532
    },
    "CRYPTO/SHORT": {
      "n": 40,
      "wins": 12,
      "losses": 28,
      "netUSD": -2.566582,
      "grossUSD": 0.798441,
      "costUSD": 3.365023,
      "stressUSD": -3.763069,
      "notionalUSD": 1196.487393,
      "breakEvenBps": 6.67321
    },
    "FX/LONG": {
      "n": 0,
      "wins": 0,
      "losses": 0,
      "netUSD": 0,
      "grossUSD": 0,
      "costUSD": 0,
      "stressUSD": 0,
      "notionalUSD": 0,
      "breakEvenBps": null
    },
    "FX/SHORT": {
      "n": 1,
      "wins": 0,
      "losses": 1,
      "netUSD": -0.060633,
      "grossUSD": 0.026801,
      "costUSD": 0.087434,
      "stressUSD": -0.085427,
      "notionalUSD": 24.79435,
      "breakEvenBps": 10.809141
    },
    "METALS/LONG": {
      "n": 2,
      "wins": 0,
      "losses": 2,
      "netUSD": -0.147433,
      "grossUSD": -0.026425,
      "costUSD": 0.121007,
      "stressUSD": -0.192558,
      "notionalUSD": 45.125339,
      "breakEvenBps": -5.855949
    },
    "METALS/SHORT": {
      "n": 5,
      "wins": 1,
      "losses": 4,
      "netUSD": -0.121825,
      "grossUSD": 0.183846,
      "costUSD": 0.305671,
      "stressUSD": -0.227845,
      "notionalUSD": 106.019678,
      "breakEvenBps": 17.340713
    },
    "EQUITY/LONG": {
      "n": 7,
      "wins": 1,
      "losses": 6,
      "netUSD": -0.275116,
      "grossUSD": 0.084569,
      "costUSD": 0.359685,
      "stressUSD": -0.408816,
      "notionalUSD": 133.699763,
      "breakEvenBps": 6.325256
    },
    "EQUITY/SHORT": {
      "n": 27,
      "wins": 10,
      "losses": 17,
      "netUSD": -0.294384,
      "grossUSD": 0.55372,
      "costUSD": 0.848104,
      "stressUSD": -0.611432,
      "notionalUSD": 317.048067,
      "breakEvenBps": 17.464854
    }
  },
  "exits": {
    "STOP": {
      "n": 14,
      "wins": 0,
      "losses": 14,
      "netUSD": -3.087948,
      "grossUSD": -2.052325,
      "costUSD": 1.035624,
      "stressUSD": -3.476655,
      "notionalUSD": 388.706811,
      "breakEvenBps": -52.798782
    },
    "TARGET": {
      "n": 14,
      "wins": 14,
      "losses": 0,
      "netUSD": 1.400794,
      "grossUSD": 2.412644,
      "costUSD": 1.011849,
      "stressUSD": 1.030658,
      "notionalUSD": 370.135984,
      "breakEvenBps": 65.182632
    },
    "TIME": {
      "n": 73,
      "wins": 15,
      "losses": 58,
      "netUSD": -3.561117,
      "grossUSD": 0.931376,
      "costUSD": 4.492493,
      "stressUSD": -5.154923,
      "notionalUSD": 1593.806266,
      "breakEvenBps": 5.843721
    }
  },
  "limits": "Model PnL before funding; changing risk regimes; realized-trade selection, no rejected opportunities, no counterfactual ATR or horizon evidence. No active settings or promotion."
};
