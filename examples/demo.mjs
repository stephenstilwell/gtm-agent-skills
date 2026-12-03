import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const { qualification, enrichment, signals, outbound, crm, pipeline } = fixture('./campaign.json');
const prospect = fixture('./prospect.json');
const work = mkdtempSync(join(tmpdir(), 'gtm-agent-skills-demo-'));

function run(skill, input) {
  const file = join(work, `${skill}.json`);
  writeFileSync(file, JSON.stringify(input));
  const script = fileURLToPath(new URL(`../.agents/skills/${skill}/scripts/run.mjs`, import.meta.url));
  return JSON.parse(execFileSync(process.execPath, [script, file], { encoding: 'utf8' }));
}

try {
  const prospects = run('prospect-accounts', prospect);
  const fit = run('qualify-accounts', qualification);
  const qualified = new Set(fit.decisions.filter(item => item.decision === 'qualified').map(item => item.accountId));
  const contacts = prospects.selected.filter(item => qualified.has(item.accountId));
  const enriched = run('enrich-contacts', { ...enrichment, contacts });
  const detected = run('detect-account-signals', { ...signals, accountIds: [...qualified] });
  const signalByAccount = new Map(detected.accepted.map(event => [event.accountId, event.sources[0]]));
  const drafts = run('prepare-outbound', { ...outbound, contacts: enriched.verified.map(contact => {
    const source = signalByAccount.get(contact.accountId);
    const { policyEligible, ...fields } = outbound.fields[contact.id];
    return { ...contact, qualified: true, verified: true, policyEligible,
      evidenceRef: source?.sourceUrl, fields: { ...fields, personalization: source?.evidence } };
  }) });

  const proposals = contacts.filter(contact => crm.contactRecords[contact.id]).map(contact => ({
    recordId: crm.contactRecords[contact.id], field: 'jobtitle', before: crm.expectedTitles[contact.id],
    after: contact.title, sourceRef: contact.sourceUrl,
  }));
  const planInput = { target: crm.target, ownedFields: crm.ownedFields, snapshot: crm.snapshot, proposals };
  const plan = run('plan-crm-updates', planInput);
  const updatesById = new Map(plan.updates.map(update => [update.recordId, update]));
  const simulatedSnapshot = crm.snapshot.map(record => {
    const updates = updatesById.get(record.recordId)?.changes ?? [];
    return { recordId: record.recordId, values: { ...record.values, ...Object.fromEntries(updates.map(change => [change.field, change.after])) } };
  });
  const replay = run('plan-crm-updates', { ...planInput, snapshot: simulatedSnapshot });
  const audit = run('audit-revenue-pipeline', pipeline);

  console.log(JSON.stringify({ synthetic: true, prospecting: prospects.metrics, qualification: fit.metrics,
    enrichment: enriched.metrics, signals: detected.metrics, outbound: drafts.metrics,
    crm: { plan: plan.metrics, replay: replay.metrics }, pipeline: { ...audit.metrics, totalsByCurrency: audit.totalsByCurrency } }, null, 2));
} finally {
  rmSync(work, { recursive: true, force: true });
}
