import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseCsv } from './csv.mjs';

const text = value => typeof value === 'string' && value.trim() === value && value !== '';

function outcomes(csv, cohort) {
  const [headers, ...rows] = parseCsv(readFileSync(csv, 'utf8').replace(/^\uFEFF/, ''));
  const header = headers?.map(value => value.trim());
  const idColumn = header?.indexOf('row_id') ?? -1;
  const outcomeColumn = header?.indexOf('outcome') ?? -1;
  if (idColumn < 0 || outcomeColumn < 0 || new Set(header).size !== header.length) throw new Error('CSV needs unique headers with row_id and outcome');
  const results = new Map();
  for (const [index, row] of rows.entries()) {
    if (row.length !== header.length) throw new Error(`CSV record ${index + 2} has an unexpected column count`);
    const id = row[idColumn].trim();
    const outcome = row[outcomeColumn].trim() || 'unresolved';
    if (!cohort.has(id)) throw new Error(`CSV record ${index + 2} is outside the cohort`);
    if (results.has(id)) throw new Error(`Duplicate CSV row ID at record ${index + 2}`);
    if (!['verified', 'no_match', 'unresolved'].includes(outcome)) throw new Error(`Unknown outcome at CSV record ${index + 2}`);
    results.set(id, outcome);
  }
  return results;
}

function summarize(variant, results, size, minimumCoverage) {
  const observed = [...results.values()];
  const verified = observed.filter(outcome => outcome === 'verified').length;
  const noMatch = observed.filter(outcome => outcome === 'no_match').length;
  const unresolved = size - verified - noMatch;
  const lower = verified / size;
  const upper = (verified + unresolved) / size;
  const unitCost = total => unresolved === 0 && verified > 0 && total !== null ? total / verified : null;
  const { id, dataCredits, actions, usageRef = null } = variant;
  return {
    id, usageRef, dataCredits, actions, verified, noMatch, unresolved, missingRows: size - results.size,
    coverage: { lower, upper, decision: lower >= minimumCoverage ? 'met' : upper < minimumCoverage ? 'missed' : 'inconclusive' },
    dataCreditsPerVerified: unitCost(dataCredits), actionsPerVerified: unitCost(actions),
  };
}

function compare(cohort, baseline, variant) {
  const gainedVerified = [];
  const lostVerified = [];
  const unresolvedPairs = [];
  for (const id of cohort) {
    const before = baseline.get(id) ?? 'unresolved';
    const after = variant.get(id) ?? 'unresolved';
    if (before === 'unresolved' || after === 'unresolved') unresolvedPairs.push(id);
    else if (before === 'no_match' && after === 'verified') gainedVerified.push(id);
    else if (before === 'verified' && after === 'no_match') lostVerified.push(id);
  }
  return { gainedVerified, lostVerified, unresolvedPairs, comparableRows: cohort.size - unresolvedPairs.length };
}

function run({ cohort, baselineId, minimumCoverage, variants }, directory) {
  const ids = new Set(cohort);
  if (!Array.isArray(cohort) || !ids.size || ids.size !== cohort.length || !cohort.every(text)) throw new Error('Supply a frozen cohort with unique row IDs');
  if (!Number.isFinite(minimumCoverage) || minimumCoverage < 0 || minimumCoverage > 1) throw new Error('minimumCoverage must be from 0 to 1');
  const byId = new Map(variants.map(variant => [variant.id, variant]));
  if (variants.length < 2 || byId.size !== variants.length || !byId.has(baselineId)) throw new Error('Supply unique variants including the baseline');

  const results = new Map();
  for (const variant of variants) {
    const costs = [variant.dataCredits, variant.actions];
    if (!text(variant.id) || !text(variant.csv) || costs.some(cost => cost !== null && (!Number.isFinite(cost) || cost < 0))
        || (costs.some(cost => cost !== null) && !text(variant.usageRef))) throw new Error('Supply a CSV and actual usage or null for each metric');
    results.set(variant.id, outcomes(resolve(directory, variant.csv), ids));
  }

  return {
    baselineId, cohortSize: ids.size, minimumCoverage,
    variants: variants.map(variant => summarize(variant, results.get(variant.id), ids.size, minimumCoverage)),
    comparisons: variants.filter(variant => variant.id !== baselineId).map(variant => ({
      id: variant.id, ...compare(ids, results.get(baselineId), results.get(variant.id)),
    })),
  };
}

try {
  const inputPath = resolve(process.argv[2]);
  const input = JSON.parse(readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input, dirname(inputPath)), null, 2));
} catch (error) {
  console.error(`benchmark-clay-waterfalls: ${error.message}`);
  process.exitCode = 1;
}
