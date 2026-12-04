import { readFileSync } from 'node:fs';

const id = value => typeof value === 'string' && value.trim() === value && value !== '';

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) throw new Error('Expected a UTC timestamp');
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new Error('Invalid UTC timestamp');
  return time;
}

function unique(rows, field) {
  const result = new Map(rows.map(row => [row[field], row]));
  if (result.size !== rows.length || [...result.keys()].some(value => !id(value))) throw new Error(`Expected unique ${field} values`);
  return result;
}

function collectReceipts(receipts, stages, cutoff) {
  const index = new Map();
  for (const receipt of receipts) {
    const { rowId, stage, receiptId, status } = receipt;
    const at = timestamp(receipt.at);
    if (!id(rowId) || !id(receiptId) || !stages.has(stage) || !['confirmed', 'failed'].includes(status)) throw new Error('Invalid receipt');
    if (at > cutoff) continue;
    if (!index.has(rowId)) index.set(rowId, new Map());
    const byStage = index.get(rowId);
    if (!byStage.has(stage)) byStage.set(stage, new Map());
    const group = byStage.get(stage);
    const key = JSON.stringify([status, receiptId]);
    if (!group.has(key) || at < group.get(key).at) group.set(key, { receiptId, status, at });
  }
  return index;
}

function trace(row, stages, proof, cutoff) {
  let priorAt = timestamp(row.startedAt);
  let priorConfirmed = true;
  return row.route.map(stage => {
    const { slaMinutes, watermark } = stages.get(stage);
    const entries = [...(proof?.get(stage)?.values() ?? [])];
    const confirmed = entries.filter(item => item.status === 'confirmed').sort((a, b) => a.at - b.at || a.receiptId.localeCompare(b.receiptId));
    const first = confirmed[0];
    const due = priorConfirmed ? priorAt + slaMinutes * 60_000 : null;
    let outcome;
    if (first && (!priorConfirmed || first.at < priorAt)) outcome = 'confirmed_without_prerequisite';
    else if (first) outcome = 'confirmed';
    else if (!priorConfirmed) outcome = 'blocked_by_upstream';
    else if (entries.length) outcome = 'failed_attempt';
    else if (cutoff < due) outcome = 'waiting';
    else if (watermark === null || watermark < due) outcome = 'incomplete_snapshot';
    else outcome = 'missing_receipt';
    priorConfirmed = outcome === 'confirmed';
    if (priorConfirmed) priorAt = first.at;
    return { stage, outcome, receiptIds: confirmed.map(item => item.receiptId),
      failedReceiptIds: entries.filter(item => item.status === 'failed').map(item => item.receiptId).sort(),
      duplicate: confirmed.length > 1, dueAt: due === null ? null : new Date(due).toISOString(),
      confirmedAt: first ? new Date(first.at).toISOString() : null, late: first && due !== null ? first.at > due : false };
  });
}

function summarizeCharges(charges, rows, stages, cutoff) {
  const details = [];
  const totals = new Map();
  for (const charge of unique(charges, 'id').values()) {
    if (!id(charge.rowId) || !stages.has(charge.stage) || !id(charge.unit) || !Number.isSafeInteger(charge.amount) || charge.amount < 0) {
      throw new Error('Invalid charge');
    }
    if (timestamp(charge.at) > cutoff) continue;
    const row = rows.get(charge.rowId);
    const category = !row ? 'unattributed' : row.route.includes(charge.stage) ? 'planned' : 'unplanned';
    if (!totals.has(charge.unit)) totals.set(charge.unit, { planned: 0, unplanned: 0, unattributed: 0 });
    const total = totals.get(charge.unit);
    total[category] += charge.amount;
    if (!Number.isSafeInteger(total[category])) throw new Error('Charge total exceeds integer range');
    if (category !== 'planned') details.push({ ...charge, category });
  }
  return { totalsByUnit: Object.fromEntries(totals), exceptions: details };
}

function run({ asOf, stages, rows, receipts, charges = [] }) {
  const cutoff = timestamp(asOf);
  const stageMap = unique(stages.map((stage, order) => ({ ...stage, order,
    watermark: stage.completeThrough === null ? null : Math.min(timestamp(stage.completeThrough), cutoff) })), 'id');
  if (!stageMap.size || stages.some(stage => !Number.isInteger(stage.slaMinutes) || stage.slaMinutes < 0 || stage.slaMinutes > 525_600)) {
    throw new Error('Supply stages with SLA durations from zero to 525600 minutes');
  }
  const rowMap = unique(rows, 'id');
  for (const row of rows) {
    if (timestamp(row.startedAt) > cutoff || !Array.isArray(row.route) || row.route.some((stage, index) => {
      return !stageMap.has(stage) || (index > 0 && stageMap.get(stage).order <= stageMap.get(row.route[index - 1])?.order);
    })) throw new Error(`Invalid route for row ${row.id}`);
  }
  const proof = collectReceipts(receipts, stageMap, cutoff);
  const unexpectedReceipts = [];
  const receiptOwners = new Map();
  for (const [rowId, byStage] of proof) {
    for (const [stage, entries] of byStage) {
      for (const { receiptId, status } of entries.values()) {
        if (!rowMap.get(rowId)?.route.includes(stage)) unexpectedReceipts.push({ rowId, stage, receiptId, status });
        if (status === 'confirmed') {
          const key = JSON.stringify([stage, receiptId]);
          if (!receiptOwners.has(key)) receiptOwners.set(key, { stage, receiptId, rowIds: [] });
          receiptOwners.get(key).rowIds.push(rowId);
        }
      }
    }
  }
  const sharedReceipts = [...receiptOwners.values()].filter(receipt => receipt.rowIds.length > 1);
  const shared = new Set(sharedReceipts.map(receipt => JSON.stringify([receipt.stage, receipt.receiptId])));
  const traced = rows.map(row => {
    const steps = trace(row, stageMap, proof.get(row.id), cutoff).map(step => ({ ...step,
      sharedReceipt: step.receiptIds.some(receiptId => shared.has(JSON.stringify([step.stage, receiptId]))) }));
    const firstIssue = steps.find(step => step.outcome !== 'confirmed' || step.duplicate || step.sharedReceipt);
    return { rowId: row.id, firstIssueStage: firstIssue?.stage ?? null, steps };
  });
  const plannedRows = traced.filter(row => row.steps.length > 0);
  return { asOf, rows: traced, unexpectedReceipts, sharedReceipts, charges: summarizeCharges(charges, rowMap, stageMap, cutoff), metrics: {
    plannedRows: plannedRows.length, completedRows: plannedRows.filter(row => row.firstIssueStage === null).length,
    excludedRows: rows.length - plannedRows.length, unexpectedReceipts: unexpectedReceipts.length, sharedReceipts: sharedReceipts.length,
  } };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`trace-gtm-handoffs: ${error.message}`);
  process.exitCode = 1;
}
