# Signal inputs and replay

Supply `asOf` as a UTC calendar date (`YYYY-MM-DD`), unique `accountIds`, a `windowsDays` object keyed by event type, `events`, and optional `acknowledgedIds`. A window is inclusive of its final day.

Each event is `{accountId, type, eventKey, happenedOn, observedOn, sourceUrl, evidence}`. Store dates as UTC calendar dates. `observedOn` is when this source was captured, and `sourceUrl` must be HTTPS. `evidence` is a factual excerpt or concise observation. Use one `eventKey` for all sightings of an underlying event. For example, use a requisition ID for a hiring event or a curated company-and-round key for a funding announcement. Reuse that key across successive runs. Time-bucket aggregated intent measures explicitly.

The output contains `accepted`, `rejected`, and `metrics`. The stable `id` encodes the account ID, event type, and event key as JSON. Include only IDs whose downstream delivery is known to have succeeded in `acknowledgedIds`. Duplicate sightings available at the cutoff are collapsed with their evidence retained. Conflicting event dates for the same ID require review.

Map Clay event rows, ZoomInfo exports, internal events, and permitted company feeds to this shape. Preserve the first observation date in storage and capture the primary source when available. With historical bulk exports, use their real capture dates unless you have independent observation history. [Clay signal types](https://university.clay.com/lessons/types-of-signals-in-clay-signals-abm) · [ZoomInfo GTM CLI](https://github.com/Zoominfo/gtm-ai-cli#gtm-signals--per-company-intent--news--scoops)
