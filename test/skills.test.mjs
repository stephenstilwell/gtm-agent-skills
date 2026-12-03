import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { search } from '../.agents/skills/prospect-accounts/scripts/apollo-search.mjs';

const scripts = new URL('../.agents/skills/', import.meta.url);
const fixture = name => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));

function run(skill, input, failure) {
  const directory = mkdtempSync(join(tmpdir(), 'gtm-agent-skills-test-'));
  try {
    const inputPath = join(directory, 'input.json');
    writeFileSync(inputPath, `\uFEFF${JSON.stringify(input)}`);
    const path = fileURLToPath(new URL(`${skill}/scripts/run.mjs`, scripts));
    const result = spawnSync(process.execPath, [path, inputPath], { encoding: 'utf8', cwd: directory });
    if (failure) {
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, failure);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('skills are discoverable and their local references exist', () => {
  const folders = readdirSync(scripts, { withFileTypes: true }).filter(item => item.isDirectory());
  assert.ok(folders.length >= 7);
  for (const { name } of folders) {
    const directory = new URL(`${name}/`, scripts);
    const skill = readFileSync(new URL('SKILL.md', directory), 'utf8').replace(/\r\n/g, '\n');
    const frontmatter = /^---\n([\s\S]+?)\n---\n/.exec(skill)?.[1];
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(name.length <= 64);
    assert.match(frontmatter, new RegExp(`^name: ${name}$`, 'm'));
    const description = /^description: (.+)$/m.exec(frontmatter)?.[1];
    assert.ok(description && description.length <= 1024);
    for (const [, path] of skill.matchAll(/\]\((references\/[^)#]+)\)/g)) assert.ok(existsSync(new URL(path, directory)));
  }
});

test('prospecting prioritizes roles and preserves uncovered accounts', () => {
  const prospect = fixture('prospect');
  prospect.candidates.push({ ...prospect.candidates[1], accountDomain: 'elm.example' });
  const result = run('prospect-accounts', prospect);
  assert.deepEqual(result.selected.map(record => record.id), ['p1', 'p3']);
  assert.deepEqual(result.uncoveredAccountIds, ['birch', 'elm']);
  assert.ok(result.rejected.some(item => item.id === 'p2' && item.reason === 'identity_conflict'));
  assert.equal(result.metrics.rejectionCounts.account_limit, 1);
});

test('Apollo acquisition enforces page bounds and resolves only mapped current employers', async () => {
  const prospect = fixture('prospect');
  const accounts = prospect.accounts.map(account => ({ ...account, apolloEmployerNames: [account.id] }));
  const config = { ...prospect, accounts, maxPages: 1, perPage: 2 };
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url: new URL(url), options });
    return Response.json({ total_entries: 3, people: [
      { id: 'one', title: 'VP Revenue Operations', organization: { name: ' Alder ' } },
      { id: 'two', title: 'VP Revenue Operations', organization: { name: 'Unknown' } },
    ] });
  };
  const input = await search(config, 'synthetic-key', request);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers['x-api-key'], 'synthetic-key');
  assert.deepEqual(calls[0].url.searchParams.getAll('q_organization_domains_list[]'), accounts.map(account => account.domain));
  assert.equal(input.acquisition.complete, false);
  assert.equal(input.acquisition.unresolved[0].reason, 'unresolved_employer');
  assert.equal(run('prospect-accounts', input).selected[0].sourceRef, 'apollo:one');
  await assert.rejects(search(config, 'synthetic-key', async () => new Response(null,
    { status: 429, headers: { 'retry-after': '60' } })), /HTTP 429.*Retry-After: 60/);
});

test('enrichment protects outstanding reservations and sends conflicts to review', () => {
  const contacts = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, accountId: id, accountDomain: 'fixture.example' }));
  const providers = [{ id: 'one', maxCostMinor: 10 }, { id: 'two', maxCostMinor: 20 }];
  const attempt = (id, contactId, provider, status, costMinor, email) => ({
    id, contactId, provider, status, costMinor, email, evidenceRef: id,
  });
  const attempts = [attempt('a1', 'a', 'one', 'miss', 10), attempt('b1', 'b', 'one', 'pending', 10),
    attempt('c1', 'c', 'one', 'verified', 5, 'e@fixture.example'), attempt('c2', 'c', 'two', 'verified', 10, 'f@fixture.example'),
    attempt('d1', 'd', 'one', 'verified', 5, 'g@wrong.example')];
  const result = run('enrich-contacts', { contacts, providers, attempts, budgetMinor: 60 });
  assert.deepEqual(result.next, [{ contactId: 'a', provider: 'two', reserveMinor: 20 }]);
  assert.deepEqual(result.unresolved.map(item => item.reason), ['lookup_planned', 'lookup_pending', 'conflicting_verified_emails', 'invalid_or_wrong_domain', 'budget_limit']);
  assert.equal(result.metrics.spentMinor, 30);
  assert.equal(result.metrics.pendingMinor, 10);
  assert.equal(result.metrics.availableAfterPlanMinor, 0);
  assert.equal(run('enrich-contacts', { contacts, providers, attempts, budgetMinor: 20 }).metrics.budgetExceeded, true);
});

test('signal replay keeps only available evidence and drops acknowledged events', () => {
  const { signals } = fixture('campaign');
  const input = { ...signals, accountIds: ['alder', 'birch', 'cedar'], asOf: '2026-11-26' };
  const first = run('detect-account-signals', input);
  assert.equal(first.accepted.length, 1);
  assert.equal(first.accepted[0].sources.length, 1);
  assert.equal(first.accepted[0].detectionLatencyDays, 1);
  assert.equal(first.rejected.filter(row => row.reason === 'not_yet_observed').length, 3);
  const latest = run('detect-account-signals', { ...input, asOf: signals.asOf, acknowledgedIds: [first.accepted[0].id] });
  assert.deepEqual(latest.accepted.map(item => item.accountId), ['birch', 'cedar']);
  assert.equal(latest.rejected.filter(row => row.reason === 'already_acknowledged').length, 2);
  const conflicting = { ...signals.events[1], happenedOn: '2026-11-23' };
  const review = run('detect-account-signals', { ...input, asOf: signals.asOf, events: [...signals.events, conflicting] });
  assert.ok(review.rejected.some(row => row.reason === 'conflicting_event_dates'));
});

test('qualification distinguishes a failed hard gate, known fit, and missing evidence', () => {
  const { qualification } = fixture('campaign');
  qualification.accounts[1].facts.market.value = 'CA';
  delete qualification.accounts[2].facts.market.evidenceRef;
  const result = run('qualify-accounts', qualification);
  assert.deepEqual(result.decisions.map(r => r.decision), ['qualified', 'disqualified', 'needs_review', 'needs_review']);
  assert.deepEqual(result.decisions.map(r => [r.scoreMin, r.scoreMax]), [[70, 100], [70, 100], [70, 100], [30, 100]]);
});

test('outbound suppresses duplicate identities and keeps stable account assignments', () => {
  const { outbound } = fixture('campaign');
  const contact = (id, accountId, email) => ({ id, accountId, email, qualified: true, verified: true,
    policyEligible: true, fields: { firstName: 'Ava', company: 'Alder', personalization: 'You are hiring in RevOps.' }, evidenceRef: 'fixture' });
  const contacts = [contact('1', 'alder', 'a@alder.example'), contact('2', 'alder', 'b@alder.example'),
    contact('3', 'birch', 'c@birch.example'), contact('4', 'birch', 'C@birch.example'),
    contact('5', 'cedar', 'cam@cedar.example')];
  const input = { ...outbound, contacts,
    campaign: { ...outbound.campaign, perAccount: 2 }, suppression: { ...outbound.suppression, contactIds: ['3'] } };
  const result = run('prepare-outbound', input);
  assert.equal(result.assignments.length, 1);
  assert.equal(result.assignments[0].eligibleContacts, 2);
  assert.deepEqual(result.excluded.map(item => item.reason), ['suppressed', 'suppressed', 'suppressed']);
  assert.deepEqual(run('prepare-outbound', { ...input, contacts: [...contacts].reverse() }), result);
  assert.equal(run('prepare-outbound', { ...input, campaign: { ...input.campaign, holdoutPercent: 100 } }).drafts.length, 0);
  assert.equal(run('prepare-outbound', { ...input, campaign: { ...input.campaign, holdoutPercent: 0 } }).drafts.length, 2);
  run('prepare-outbound', { ...input, asOf: '2026-12-05' }, /current suppression snapshot/);
});

test('CRM planning handles stale values, conflicting proposals, and replay', () => {
  const target = { system: 'hubspot', portalId: 'synthetic', objectType: 'contacts' };
  const snapshot = [{ recordId: 'one', values: { jobtitle: 'Director', fit: null } },
    { recordId: 'two', values: { jobtitle: 'Director' } }];
  const proposals = [{ recordId: 'one', field: 'jobtitle', before: 'Manager', after: 'VP', sourceRef: 'ref1' },
    { recordId: 'one', field: 'fit', before: null, after: 'qualified', sourceRef: 'ref2' },
    { recordId: 'two', field: 'jobtitle', before: 'Director', after: 'VP', sourceRef: 'ref3' }];
  const input = { target, ownedFields: ['jobtitle', 'fit'], snapshot, proposals };
  const result = run('plan-crm-updates', input);
  assert.deepEqual(result.updates.map(update => update.recordId), ['two']);
  assert.deepEqual(result.skipped.map(item => item.reason), ['record_has_conflict', 'expected_value_conflict']);
  snapshot[1].values.jobtitle = 'VP';
  assert.deepEqual(run('plan-crm-updates', input).metrics, { proposedRecords: 2, plannedRecords: 0, blockedRecords: 1, unchangedRecords: 1 });
  proposals.push({ ...proposals[2], after: 'Head' });
  assert.equal(run('plan-crm-updates', input).skipped.find(item => item.recordId === 'two').reason, 'conflicting_proposals');
});

test('pipeline auditing counts exposure once while preserving distinct currencies', () => {
  const { pipeline } = fixture('campaign');
  const result = run('audit-revenue-pipeline', pipeline);
  assert.deepEqual(result.metrics, { openDeals: 2, flaggedDeals: 1, unknownAmountDeals: 0, unmappedDeals: 1 });
  assert.deepEqual(result.flagged[0].issues, ['missing_next_step', 'past_close_date', 'stale_stage']);
  assert.deepEqual(result.totalsByCurrency, { EUR: { openMinor: 300000, flaggedMinor: 0 }, USD: { openMinor: 500000, flaggedMinor: 500000 } });
  assert.deepEqual(result.owners, [{ ownerId: 'seller-1', dealIds: ['d1'] }]);
});

test('the demo chains every skill with synthetic inputs and reconciles CRM replay', () => {
  const path = fileURLToPath(new URL('../examples/demo.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [path], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.synthetic, true);
  assert.equal(output.prospecting.coveredAccounts, 3);
  assert.equal(output.qualification.qualified, 3);
  assert.equal(output.enrichment.verified, 3);
  assert.equal(output.signals.duplicatesCollapsed, 1);
  assert.equal(output.outbound.excludedContacts, 1);
  assert.equal(output.outbound.eligibleAccounts, 2);
  assert.equal(output.outbound.holdoutAccounts, 1);
  assert.equal(output.outbound.drafts, 1);
  assert.equal(output.crm.plan.plannedRecords, 1);
  assert.equal(output.crm.replay.plannedRecords, 0);
  assert.equal(output.pipeline.flaggedDeals, 1);
});
