import { readFileSync } from 'node:fs';

function scalar(value) {
  return typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
}

function validate(rule) {
  if (!rule.id || !rule.field) return false;
  if (rule.op === 'eq') return scalar(rule.value);
  if (rule.op === 'in') return Array.isArray(rule.value) && rule.value.length > 0 && rule.value.every(scalar);
  return ['gte', 'lte'].includes(rule.op) && Number.isFinite(rule.value);
}

function compare(fact, rule) {
  const actual = fact?.value;
  if (typeof fact?.evidenceRef !== 'string' || !fact.evidenceRef.trim() || !scalar(actual)) return 'unknown';
  let match;
  switch (rule.op) {
    case 'eq':
      if (typeof actual !== typeof rule.value) return 'unknown';
      match = actual === rule.value;
      break;
    case 'in':
      if (!rule.value.some(value => typeof actual === typeof value)) return 'unknown';
      match = rule.value.includes(actual);
      break;
    case 'gte':
    case 'lte':
      if (!Number.isFinite(actual)) return 'unknown';
      match = rule.op === 'gte' ? actual >= rule.value : actual <= rule.value;
      break;
  }
  return match ? 'matched' : 'failed';
}

function trace(account, rule) {
  const fact = Object.hasOwn(account.facts, rule.field) ? account.facts[rule.field] : undefined;
  return { id: rule.id, field: rule.field, status: compare(fact, rule), evidenceRef: fact?.evidenceRef ?? null };
}

function run({ policy, accounts }) {
  const { version, gates, weights, threshold } = policy;
  const rules = [...gates, ...weights];
  if (!version || !Number.isFinite(threshold) || threshold < 0 || threshold > 100
      || rules.some(rule => !validate(rule)) || new Set(rules.map(rule => rule.id)).size !== rules.length
      || weights.some(rule => !Number.isSafeInteger(rule.points) || rule.points <= 0)
      || weights.reduce((sum, rule) => sum + rule.points, 0) !== 100) throw new Error('Invalid scoring policy');
  if (accounts.some(account => !account.id) || new Set(accounts.map(account => account.id)).size !== accounts.length) {
    throw new Error('Accounts need unique IDs');
  }

  const metrics = { qualified: 0, disqualified: 0, needs_review: 0 };
  const decisions = accounts.map(account => {
    const gateTrace = gates.map(rule => trace(account, rule));
    const fitTrace = weights.map(rule => ({ ...trace(account, rule), points: rule.points }));
    const scoreMin = fitTrace.reduce((sum, item) => sum + (item.status === 'matched' ? item.points : 0), 0);
    const scoreMax = fitTrace.reduce((sum, item) => sum + (item.status !== 'failed' ? item.points : 0), 0);
    let decision = 'needs_review';
    if (gateTrace.some(item => item.status === 'failed') || scoreMax < threshold) decision = 'disqualified';
    else if (gateTrace.every(item => item.status === 'matched') && scoreMin >= threshold) decision = 'qualified';
    metrics[decision]++;
    return { accountId: account.id, decision, scoreMin, scoreMax, gates: gateTrace, fit: fitTrace };
  });
  return { policyVersion: version, decisions, metrics };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`qualify-accounts: ${error.message}`);
  process.exitCode = 1;
}
