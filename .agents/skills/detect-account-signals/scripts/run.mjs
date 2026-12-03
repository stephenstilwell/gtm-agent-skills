import { readFileSync } from 'node:fs';

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return NaN;
  return timestamp / 86_400_000;
}

function run({ asOf, accountIds, windowsDays, events, acknowledgedIds = [] }) {
  const cutoff = day(asOf);
  if (!Number.isFinite(cutoff)) throw new Error('asOf must be a valid UTC calendar date');
  const windows = new Map(Object.entries(windowsDays));
  if (!windows.size || [...windows.values()].some(window => !Number.isSafeInteger(window) || window < 0)) {
    throw new Error('Supply nonnegative integer freshness windows');
  }
  const cohort = new Set(accountIds);
  const acknowledged = new Set(acknowledgedIds);
  const groups = new Map();
  const rejected = [];
  for (const event of events) {
    const { accountId, type, eventKey, happenedOn, observedOn, sourceUrl, evidence } = event;
    const id = JSON.stringify([accountId, type, eventKey]);
    const happened = day(happenedOn);
    const observed = day(observedOn);
    let reason;
    if (!cohort.has(accountId) || !windows.has(type)) reason = 'outside_scope';
    else if (typeof eventKey !== 'string' || !eventKey.trim()) reason = 'missing_event_key';
    else if (!Number.isFinite(happened) || !Number.isFinite(observed) || observed < happened) reason = 'invalid_dates';
    else if (observed > cutoff) reason = 'not_yet_observed';
    else if (acknowledged.has(id)) reason = 'already_acknowledged';
    else if (typeof evidence !== 'string' || !evidence.trim() || typeof sourceUrl !== 'string'
        || !URL.canParse(sourceUrl) || new URL(sourceUrl).protocol !== 'https:') reason = 'missing_evidence';
    if (reason) rejected.push({ id, observedOn, reason });
    else {
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(event);
    }
  }

  const accepted = [];
  let duplicatesCollapsed = 0;
  for (const [id, observations] of groups) {
    observations.sort((a, b) => a.observedOn.localeCompare(b.observedOn)
      || a.sourceUrl.localeCompare(b.sourceUrl) || a.evidence.localeCompare(b.evidence));
    const first = observations[0];
    const ageDays = cutoff - day(first.happenedOn);
    if (observations.some(event => event.happenedOn !== first.happenedOn)) {
      rejected.push({ id, reason: 'conflicting_event_dates' });
    } else if (ageDays > windows.get(first.type)) {
      rejected.push({ id, reason: 'stale_event' });
    } else {
      const sources = new Map();
      for (const { sourceUrl, evidence, observedOn } of observations) {
        const key = JSON.stringify([sourceUrl, evidence]);
        if (!sources.has(key)) sources.set(key, { sourceUrl, evidence, observedOn });
      }
      accepted.push({ id, accountId: first.accountId, type: first.type, eventKey: first.eventKey,
        happenedOn: first.happenedOn, firstObservedOn: first.observedOn, ageDays,
        detectionLatencyDays: day(first.observedOn) - day(first.happenedOn), sources: [...sources.values()] });
      duplicatesCollapsed += observations.length - 1;
    }
  }
  return {
    asOf, accepted: accepted.sort((a, b) => a.id.localeCompare(b.id)),
    rejected: rejected.sort((a, b) => a.id.localeCompare(b.id) || a.reason.localeCompare(b.reason)),
    metrics: { inputEvents: events.length, acceptedEvents: accepted.length, duplicatesCollapsed },
  };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`detect-account-signals: ${error.message}`);
  process.exitCode = 1;
}
