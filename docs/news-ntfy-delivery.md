# NEWS RADAR VIP phone delivery

Isolated GitHub workflow and authenticated Vercel POST endpoint. Reads only public issue #62 owner-authored annotations, uses existing server-side NTFY_TOPIC, never returns it. No change to live scanner or forecast notifications. No new paid service. Only fresh (90 minutes), independently researched, material events with verified original timestamps. The endpoint trusts the owner's research annotation; it cannot independently verify the source itself. The scheduled job is an hourly fallback; owner comment triggers an earlier run if GitHub delivers the event. Delivery fails closed when history is unavailable; ntfy history is not durable storage or proof of phone receipt. Stable event IDs are mandatory; reuse across repeated coverage. First 100 comments only; when full, fails closed.

Write one line in public issue #62 after independent verification, never include credentials or private data:
NEWS_RADAR_NTFY_V1 {"eventId":"example-unique-001","primaryTimeVerified":true,"material":true,"publishedAt":"2026-12-03T07:00:00Z","sourceUrl":"https://www.sec.gov/example","summaryRu":"Пример формата, не реальная новость.","assets":["BTC"]}

Example only, do not publish this as a real event. Never infer publication time from feed or current request. No chat report on no update. No signal or orders. Existing research archive remains separate.
