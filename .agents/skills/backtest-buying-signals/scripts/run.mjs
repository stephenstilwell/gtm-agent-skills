import { readFileSync } from 'node:fs';

const millisecondsPerDay = 86_400_000;
const text = value => typeof value === 'string' && value.trim() === value && value !== '';
const kinds = ['meeting', 'opportunity'];

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) throw new Error('Expected a UTC calendar date');
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) throw new Error('Invalid UTC calendar date');
  return timestamp / millisecondsPerDay;
}

function byId(rows) {
  const indexed = new Map(rows.map(row => [row.id, row]));
  if (indexed.size !== rows.length || [...indexed.keys()].some(id => !text(id))) throw new Error('Expected unique IDs');
  return indexed;
}

function add(index, id, value) {
  if (!index.has(id)) index.set(id, new Set());
  index.get(id).add(value);
}

function groupsForAccounts(accounts, signalId, positives, conversions, end, evaluated) {
  const segments = new Map();
  for (const account of accounts.values()) {
    if (!segments.has(account.segment)) segments.set(account.segment, {
      withSignal: { accounts: 0, meeting: 0, opportunity: 0 }, withoutSignal: { accounts: 0, meeting: 0, opportunity: 0 },
      excluded: { incompleteOutcomes: 0, incompleteSignalCoverage: 0 },
    });
    const segment = segments.get(account.segment);
    if (evaluated < end || account.followUp === null || account.followUp < end) segment.excluded.incompleteOutcomes++;
    else if (!account.coverage.has(signalId)) segment.excluded.incompleteSignalCoverage++;
    else {
      const group = positives.has(account.id) ? segment.withSignal : segment.withoutSignal;
      group.accounts++;
      const outcomes = conversions.get(account.id) ?? new Set();
      for (const kind of outcomes) group[kind]++;
    }
  }
  return segments;
}

function comparison(segment, { withSignal, withoutSignal, excluded }, minimum) {
  const comparable = withSignal.accounts >= minimum && withoutSignal.accounts >= minimum;
  const results = Object.fromEntries(kinds.map(kind => {
    const signalRate = withSignal.accounts ? withSignal[kind] / withSignal.accounts : null;
    const baselineRate = withoutSignal.accounts ? withoutSignal[kind] / withoutSignal.accounts : null;
    return [kind, { signalRate, baselineRate, differencePercentagePoints: comparable ? (signalRate - baselineRate) * 100 : null,
      relativeLift: comparable && baselineRate > 0 ? signalRate / baselineRate - 1 : null }];
  }));
  return { segment, withSignal, withoutSignal, excluded, comparable, outcomes: results };
}

function run({ asOf, evaluatedOn, outcomeDays, minAccountsPerGroup, signals, accounts, observations, outcomes }) {
  const start = day(asOf);
  const evaluated = day(evaluatedOn);
  if (evaluated < start || !Number.isInteger(outcomeDays) || outcomeDays < 1 || outcomeDays > 3650
      || !Number.isSafeInteger(minAccountsPerGroup) || minAccountsPerGroup < 1) throw new Error('Invalid backtest window or group threshold');
  const end = start + outcomeDays;
  const signalIndex = byId(signals);
  if (!signalIndex.size || signals.some(signal => !Number.isInteger(signal.lookbackDays) || signal.lookbackDays < 0 || signal.lookbackDays > 3650)) {
    throw new Error('Supply signal lookbacks from zero to 3650 days');
  }
  const cohort = byId(accounts.map(account => {
    if (!text(account.segment) || !Array.isArray(account.coveredSignals) || account.coveredSignals.some(id => !signalIndex.has(id))) {
      throw new Error('Supply known signal coverage and a segment for each account');
    }
    return { ...account, coverage: new Set(account.coveredSignals), followUp: account.outcomesThrough === null ? null : day(account.outcomesThrough) };
  }));

  const positives = new Map();
  for (const item of observations) {
    const signal = signalIndex.get(item.signalId);
    const occurred = day(item.happenedOn);
    const observed = day(item.observedOn);
    if (!cohort.has(item.accountId) || !signal || observed < occurred) throw new Error('Invalid signal observation');
    if (observed <= start && occurred >= start - signal.lookbackDays) add(positives, item.signalId, item.accountId);
  }

  const conversions = new Map();
  for (const item of outcomes) {
    const occurred = day(item.happenedOn);
    if (!cohort.has(item.accountId) || !kinds.includes(item.kind)) throw new Error('Invalid outcome');
    if (occurred > start && occurred <= Math.min(end, evaluated)) add(conversions, item.accountId, item.kind);
  }

  return { asOf, evaluatedOn, outcomeThrough: new Date(end * millisecondsPerDay).toISOString().slice(0, 10), cohortSize: cohort.size,
    signals: signals.map(signal => ({ id: signal.id, segments: [...groupsForAccounts(cohort, signal.id, positives.get(signal.id) ?? new Set(),
      conversions, end, evaluated)].sort(([a], [b]) => a.localeCompare(b)).map(([segment, groups]) => comparison(segment, groups, minAccountsPerGroup)) })),
  };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`backtest-buying-signals: ${error.message}`);
  process.exitCode = 1;
}
