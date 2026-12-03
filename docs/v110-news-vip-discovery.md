# NEWS RADAR: VIP and whale discovery

New GET /api/signals?mode=v110-news-discovery reads public RSS on demand, separate from the existing issue #62 study and forecast join. It reports source failures, deduplicates identical URLs, and returns candidate headlines only. Feed publication time is not primary event time; observation is request time, not first detection. All candidates have UNKNOWN market impact, primaryTimeVerified=false. No automatic annotations, no trading calls, no notification, no extra cron, no private keys or paid provider.

Coverage: Fed and SEC official RSS plus media search groups for Saylor, Buffett, Fink, Wood, Dalio, Burry, Ackman, Soros, Musk, Garlinghouse, Buterin, Yakovenko, CZ, Hayes, Sun, Armstrong, Hyperliquid/Jeff Yan, whale transfers and ETF flows. Media discovery is not direct X monitoring or verified on-chain data. Sources may fail or lag; no seconds-level guarantee.

Existing news-to-published-forecast association adds observed 1/5/10/15/30-minute windows, while preserving the original 5-minute decision criterion. Missing data remains missing. This measures subsequent forecast outcomes, NOT market reaction measured from original headline publication. Only BTC, XRP and XAUT proxy are supported in the existing chronological join. No changes to live 108/V4 thresholds or orders.

Next research step: independent verification of primary source and actual event time, persistent first-detection receipts, direct on-chain/public social sources, event-aligned price windows and a frozen prospective sample. Do not automatically promote discovery into live signals.
