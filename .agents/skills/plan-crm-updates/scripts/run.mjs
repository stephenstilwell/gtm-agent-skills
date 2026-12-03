import { readFileSync } from 'node:fs';

function scalar(value) {
  return typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
}

function run({ target, ownedFields, snapshot, proposals }) {
  if (!target?.system || !target.portalId || !target.objectType || !Array.isArray(ownedFields) || !ownedFields.length
      || ownedFields.some(field => typeof field !== 'string' || !field.trim())) throw new Error('Supply a CRM target and owned fields');
  const owned = new Set(ownedFields);
  const records = new Map(snapshot.map(record => [record.recordId, record.values]));
  if (records.size !== snapshot.length || snapshot.some(record => !record.recordId || !record.values
      || typeof record.values !== 'object' || Array.isArray(record.values))) throw new Error('Supply unique snapshot record IDs and field values');

  const grouped = new Map();
  for (const proposal of proposals) {
    const { recordId, field } = proposal;
    if (!recordId || !field) throw new Error('Proposals need record IDs and field names');
    if (!grouped.has(recordId)) grouped.set(recordId, new Map());
    const fields = grouped.get(recordId);
    if (!fields.has(field)) fields.set(field, []);
    fields.get(field).push(proposal);
  }

  const updates = [];
  const skipped = [];
  let blockedRecords = 0;
  for (const [recordId, fields] of grouped) {
    const current = records.get(recordId);
    const changes = [];
    let blocked = false;
    for (const [field, fieldProposals] of fields) {
      const { before, after } = fieldProposals[0];
      let reason;
      if (!current) reason = 'missing_record';
      else if (!owned.has(field)) reason = 'field_outside_scope';
      else if (!Object.hasOwn(current, field)) reason = 'missing_snapshot_field';
      else if (fieldProposals.some(item => item.before !== before || item.after !== after)) reason = 'conflicting_proposals';
      else if (!scalar(after) || (typeof after === 'string' && !after.trim()) || (before !== null && !scalar(before))
          || fieldProposals.some(item => typeof item.sourceRef !== 'string' || !item.sourceRef.trim())) reason = 'invalid_or_unsourced_change';
      else if (current[field] === after) reason = 'already_current';
      else if (current[field] !== before) reason = 'expected_value_conflict';
      if (reason) {
        skipped.push({ recordId, field, reason });
        if (reason !== 'already_current') blocked = true;
      } else changes.push({ field, before, after, sourceRefs: [...new Set(fieldProposals.map(item => item.sourceRef))].sort() });
    }
    if (blocked) {
      blockedRecords++;
      for (const { field } of changes) skipped.push({ recordId, field, reason: 'record_has_conflict' });
    } else if (changes.length) updates.push({ recordId, changes: changes.sort((a, b) => a.field.localeCompare(b.field)) });
  }
  return {
    target, updates: updates.sort((a, b) => a.recordId.localeCompare(b.recordId)),
    skipped: skipped.sort((a, b) => a.recordId.localeCompare(b.recordId) || a.field.localeCompare(b.field)),
    metrics: { proposedRecords: grouped.size, plannedRecords: updates.length, blockedRecords,
      unchangedRecords: grouped.size - updates.length - blockedRecords },
  };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`plan-crm-updates: ${error.message}`);
  process.exitCode = 1;
}
