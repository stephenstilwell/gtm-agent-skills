import { readFileSync } from 'node:fs';

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return NaN;
  return timestamp / 86_400_000;
}

function key({ pipelineId, stageId }) {
  return JSON.stringify([pipelineId, stageId]);
}

function run({ asOf, stages, deals }) {
  const cutoff = day(asOf);
  if (!Number.isFinite(cutoff)) throw new Error('asOf must be a valid UTC calendar date');
  const stageMap = new Map(stages.map(stage => [key(stage), stage]));
  if (stageMap.size !== stages.length || stages.some(stage => !stage.pipelineId || !stage.stageId
      || !['open', 'won', 'lost'].includes(stage.state)
      || (stage.state === 'open' && (!Number.isSafeInteger(stage.maxAgeDays) || stage.maxAgeDays < 0)))) {
    throw new Error('Supply unique stages with valid states and open stage age limits');
  }
  if (deals.some(deal => !deal.id) || new Set(deals.map(deal => deal.id)).size !== deals.length) throw new Error('Deals need unique IDs');

  const flagged = [];
  const unmapped = [];
  const byOwner = new Map();
  const totals = new Map();
  let openDeals = 0;
  let unknownAmountDeals = 0;
  for (const deal of [...deals].sort((a, b) => a.id.localeCompare(b.id))) {
    const stage = stageMap.get(key(deal));
    if (!stage) {
      unmapped.push({ dealId: deal.id, pipelineId: deal.pipelineId, stageId: deal.stageId });
      continue;
    }
    if (stage.state !== 'open') continue;
    openDeals++;
    const ownerId = deal.ownerId || null;
    const close = day(deal.closeOn);
    const entered = day(deal.stageEnteredOn);
    const ageDays = cutoff - entered;
    const knownAmount = Number.isSafeInteger(deal.amountMinor) && deal.amountMinor >= 0
      && typeof deal.currency === 'string' && /^[A-Z]{3}$/.test(deal.currency);
    const issues = [];
    if (!ownerId) issues.push('missing_owner');
    if (typeof deal.nextStep !== 'string' || !deal.nextStep.trim()) issues.push('missing_next_step');
    if (!Number.isFinite(close)) issues.push('unknown_close_date');
    else if (close < cutoff) issues.push('past_close_date');
    if (!Number.isFinite(ageDays) || ageDays < 0) issues.push('unknown_stage_age');
    else if (ageDays > stage.maxAgeDays) issues.push('stale_stage');
    if (!knownAmount) {
      issues.push('unknown_amount');
      unknownAmountDeals++;
    } else {
      if (!totals.has(deal.currency)) totals.set(deal.currency, { openMinor: 0, flaggedMinor: 0 });
      const total = totals.get(deal.currency);
      total.openMinor += deal.amountMinor;
      if (issues.length) total.flaggedMinor += deal.amountMinor;
      if (!Number.isSafeInteger(total.openMinor)) throw new Error(`Pipeline amount exceeds integer range for ${deal.currency}`);
    }
    if (issues.length) {
      flagged.push({ dealId: deal.id, ownerId, issues, stageId: deal.stageId, pipelineId: deal.pipelineId,
        closeOn: Number.isFinite(close) ? deal.closeOn : null,
        stageAgeDays: Number.isFinite(ageDays) && ageDays >= 0 ? ageDays : null,
        currency: knownAmount ? deal.currency : null, amountMinor: knownAmount ? deal.amountMinor : null });
      if (!byOwner.has(ownerId)) byOwner.set(ownerId, []);
      byOwner.get(ownerId).push(deal.id);
    }
  }
  return { asOf, flagged, unmapped, owners: [...byOwner].map(([ownerId, dealIds]) => ({ ownerId, dealIds })),
    totalsByCurrency: Object.fromEntries([...totals].sort(([a], [b]) => a.localeCompare(b))),
    metrics: { openDeals, flaggedDeals: flagged.length, unknownAmountDeals, unmappedDeals: unmapped.length } };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`audit-revenue-pipeline: ${error.message}`);
  process.exitCode = 1;
}
