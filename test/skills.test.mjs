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

function run(skill, input, failure, files = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'gtm-agent-skills-test-'));
  try {
    const inputPath = join(directory, 'input.json');
    writeFileSync(inputPath, `\uFEFF${JSON.stringify(input)}`);
    for (const [name, contents] of Object.entries(files)) writeFileSync(join(directory, name), contents);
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
  assert.ok(folders.length >= 13);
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

test('the campaign demo joins synthetic inputs and reconciles CRM replay', () => {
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

test('the Clay benchmark reports paired gains, losses, and separate usage metrics', () => {
  const directory = new URL('../examples/clay-waterfall/', import.meta.url);
  const assets = Object.fromEntries(['current.csv', 'candidate.csv'].map(name => [name, readFileSync(new URL(name, directory))]));
  const result = run('benchmark-clay-waterfalls', fixture('clay-waterfall/benchmark'), undefined, assets);
  assert.deepEqual(result.comparisons[0], {
    id: 'candidate', gainedVerified: ['lead-03', 'lead-04'], lostVerified: ['lead-02'], unresolvedPairs: [], comparableRows: 4,
  });
  assert.equal(result.variants[0].coverage.decision, 'missed');
  assert.equal(result.variants[1].coverage.decision, 'met');
  assert.equal(result.variants[1].dataCreditsPerVerified, 3);
  assert.equal(result.variants[1].actionsPerVerified, 10 / 3);
});

test('Clay export blanks and missing rows preserve coverage uncertainty', () => {
  const directory = new URL('../examples/clay-waterfall/', import.meta.url);
  const current = readFileSync(new URL('current.csv', directory));
  const candidate = '\uFEFFrow_id,outcome,notes\r\nlead-01,verified,"a, b\r\nc ""quoted"""\r\nlead-03,,blank\r\nlead-04,verified,ok';
  const config = fixture('clay-waterfall/benchmark');
  const files = { 'current.csv': current, 'candidate.csv': candidate };
  const result = run('benchmark-clay-waterfalls', config, undefined, files);
  assert.deepEqual(result.variants[1].coverage, { lower: 0.5, upper: 1, decision: 'inconclusive' });
  assert.equal(result.variants[1].missingRows, 1);
  assert.equal(result.variants[1].dataCreditsPerVerified, null);
  assert.deepEqual(result.comparisons[0].gainedVerified, ['lead-04']);
  assert.deepEqual(result.comparisons[0].unresolvedPairs, ['lead-02', 'lead-03']);
  run('benchmark-clay-waterfalls', config, /Duplicate CSV row ID/, { ...files, 'candidate.csv': `${candidate}\r\nlead-04,no_match,repeat` });
  run('benchmark-clay-waterfalls', config, /outside the cohort/, { ...files, 'candidate.csv': `${candidate}\r\nextra,no_match,extra` });
});

test('Apollo stages only a treatment draft with a clear, verified saved-contact match', () => {
  const input = fixture('apollo-enrollment');
  const result = run('stage-apollo-enrollment', input);
  assert.deepEqual(result.metrics, { drafts: 4, ready: 1, skipped: 3 });
  assert.deepEqual(result.skipped.map(item => item.reason), ['holdout', 'suppressed', 'already_in_target_sequence']);
  assert.deepEqual(result.batches[0].request, {
    method: 'POST', path: '/api/v1/emailer_campaigns/sequence-1/add_contact_ids',
    query: { emailer_campaign_id: 'sequence-1', contact_ids: ['apollo-1'], send_email_from_email_account_id: 'sender-1', status: 'paused' },
  });
  run('stage-apollo-enrollment', { ...input, asOf: '2026-12-03T16:00:00Z' }, /current Apollo and suppression/);
  run('stage-apollo-enrollment', { ...input, target: { ...input.target, workspaceId: 'another' } }, /does not match target/);
  input.snapshot.contacts[0].memberships = [{ sequenceId: 'another', status: 'paused' }];
  assert.equal(run('stage-apollo-enrollment', input).skipped[0].reason, 'other_membership_requires_review');
  input.snapshot.contacts[0].memberships = [];
  input.snapshot.contacts.push({ ...input.snapshot.contacts[0], id: 'duplicate' });
  assert.equal(run('stage-apollo-enrollment', input).skipped[0].reason, 'ambiguous_apollo_contact');
});

test('Apollo reconciles partial batch results and refuses an unrelated sequence', () => {
  const membership = (id, sequenceId, status) => ({ id, emailer_campaign_id: sequenceId, status });
  const receipt = { mode: 'reconcile', sequenceId: 'sequence-1', attemptedContactIds: ['a', 'b', 'c', 'd', 'e'], response: {
    emailer_campaign: { id: 'sequence-1' }, skipped_contact_ids: { b: 'contact_not_found', d: 'provider_conflict', outside: 'unknown' },
    contacts: [{ id: 'a', contact_campaign_statuses: [membership('m-a', 'sequence-1', 'paused')] },
      { id: 'c', contact_campaign_statuses: [membership('m-c', 'other-sequence', 'paused')] },
      { id: 'd', contact_campaign_statuses: [membership('m-d', 'sequence-1', 'paused')] },
      { id: 'e', contact_campaign_statuses: [membership('m-e', 'sequence-1', 'active')] }],
  } };
  const result = run('stage-apollo-enrollment', receipt);
  assert.deepEqual(result.outcomes.map(item => item.outcome), ['confirmed', 'skipped', 'unresolved', 'unresolved', 'unresolved']);
  assert.deepEqual(result.outcomes.slice(2).map(item => item.reason), ['missing_provider_outcome', 'conflicting_provider_response', 'unexpected_membership']);
  assert.deepEqual(result.unexpectedContactIds, ['outside']);
  assert.equal(run('stage-apollo-enrollment', { ...receipt, response: null }).metrics.unresolved, 5);
  run('stage-apollo-enrollment', { ...receipt, sequenceId: 'unrelated' }, /different sequence/);
});

test('Apollo consumes a frozen outbound runner result and skips a confirmed membership on replay', () => {
  const { outbound } = fixture('campaign');
  const input = fixture('apollo-enrollment');
  input.target.campaignId = outbound.campaign.id;
  input.outbound = run('prepare-outbound', { ...outbound, campaign: { ...outbound.campaign, holdoutPercent: 0 }, contacts: [
    { id: 'p1', email: 'ava@alder.example', accountId: 'alder', qualified: true, verified: true, policyEligible: true,
      fields: { firstName: 'Ava', company: 'Alder', personalization: 'Your team is hiring in RevOps.' }, evidenceRef: 'fixture/alder' },
  ] });
  assert.equal(run('stage-apollo-enrollment', input).batches[0].members[0].apolloContactId, 'apollo-1');
  input.snapshot.contacts[0].memberships.push({ sequenceId: 'sequence-1', status: 'paused' });
  const replay = run('stage-apollo-enrollment', input);
  assert.deepEqual(replay.batches, []);
  assert.equal(replay.skipped[0].reason, 'already_in_target_sequence');
});

test('HubSpot resolves aliases while surfacing ambiguous identities and wrong primary companies', () => {
  const input = fixture('hubspot-identities');
  const result = run('match-hubspot-records', input);
  assert.deepEqual(result.metrics, { rows: 4, ready: 1, review: 2, unmatched: 1 });
  const [ready, ambiguous, conflict, unmatched] = result.rows;
  assert.equal(ready.hubspotContactId, 'contact-1');
  assert.equal(ready.hubspotCompanyId, 'company-1');
  assert.deepEqual(ambiguous.candidateContactIds, ['contact-2', 'contact-3']);
  assert.deepEqual(conflict.reasons, ['primary_company_conflict']);
  assert.deepEqual(unmatched.reasons, ['contact_unmatched', 'company_unmatched']);
  run('match-hubspot-records', { ...input, snapshot: { ...input.snapshot, complete: false } }, /complete snapshot/);
  run('match-hubspot-records', { ...input, portalId: 'unrelated' }, /intended HubSpot portal/);
});

test('HubSpot blocks writes when multiple source rows touch a contact or a cached ID is stale', () => {
  const input = fixture('hubspot-identities');
  input.rows = [input.rows[0], { rowId: 'second', email: 'ava@alder.example', hubspotContactId: 'contact-1' },
    { rowId: 'stale', email: 'cam@cedar.example', hubspotContactId: 'retired-contact' },
    { rowId: 'mismatch', email: 'someone-else@cedar.example', hubspotContactId: 'contact-4' }];
  const result = run('match-hubspot-records', input);
  assert.deepEqual(result.rows.map(row => row.reasons), [
    ['repeated_source_contact'], ['repeated_source_contact'], ['contact_id_not_found'], ['contact_id_key_conflict'],
  ]);
  assert.equal(result.metrics.ready, 0);
});

test('handoff tracing separates missing receipts from incomplete exports and totals spend by unit', () => {
  const result = run('trace-gtm-handoffs', fixture('gtm-handoff-trace'));
  const [finished, missing, incomplete, excluded] = result.rows;
  assert.equal(finished.firstIssueStage, null);
  assert.equal(finished.steps[2].late, true);
  assert.deepEqual(missing.steps.map(step => step.outcome), ['confirmed', 'missing_receipt', 'blocked_by_upstream']);
  assert.equal(incomplete.steps[1].outcome, 'incomplete_snapshot');
  assert.deepEqual(excluded.steps, []);
  assert.deepEqual(result.metrics, { plannedRows: 3, completedRows: 1, excludedRows: 1, unexpectedReceipts: 1, sharedReceipts: 0 });
  assert.deepEqual(result.charges.totalsByUnit, {
    clay_data_credit: { planned: 3, unplanned: 5, unattributed: 0 }, USD_minor: { planned: 0, unplanned: 0, unattributed: 11 },
  });
});

test('handoff tracing flags bypasses and shared identities while deduplicating repeated observations', () => {
  const input = fixture('gtm-handoff-trace');
  input.receipts.push({ ...input.receipts[0] },
    { rowId: 'missing-crm', stage: 'sequence', status: 'confirmed', receiptId: 'premature', at: '2026-12-03T14:30:00Z' },
    { rowId: 'missing-crm', stage: 'crm', status: 'confirmed', receiptId: 'future', at: '2026-12-03T15:30:00Z' },
    { ...input.receipts[1], rowId: 'newer-crm', at: '2026-12-03T14:35:00Z' },
    { ...input.receipts[2], receiptId: 's2' });
  const result = run('trace-gtm-handoffs', input);
  assert.equal(result.rows[0].steps[0].duplicate, false);
  assert.equal(result.rows[0].steps[1].sharedReceipt, true);
  assert.equal(result.rows[0].steps[2].duplicate, true);
  assert.equal(result.rows[1].steps[1].outcome, 'missing_receipt');
  assert.equal(result.rows[1].steps[2].outcome, 'confirmed_without_prerequisite');
  assert.deepEqual(result.sharedReceipts[0].rowIds, ['finished', 'newer-crm']);
});

test('signal backtests use only observed signals, mature outcomes, and covered accounts', () => {
  const result = run('backtest-buying-signals', fixture('buying-signal-backtest'));
  const [hiring, funding] = result.signals.map(signal => signal.segments[0]);
  assert.equal(result.outcomeThrough, '2026-10-31');
  assert.deepEqual(hiring.withSignal, { accounts: 2, meeting: 2, opportunity: 1 });
  assert.deepEqual(hiring.withoutSignal, { accounts: 2, meeting: 1, opportunity: 0 });
  assert.deepEqual(hiring.excluded, { incompleteOutcomes: 1, incompleteSignalCoverage: 1 });
  assert.deepEqual(hiring.outcomes.meeting, { signalRate: 1, baselineRate: 0.5, differencePercentagePoints: 50, relativeLift: 1 });
  assert.equal(hiring.outcomes.opportunity.relativeLift, null);
  assert.equal(funding.comparable, false);
  assert.equal(funding.outcomes.meeting.differencePercentagePoints, null);
});

test('signal backtests exclude immature global cohorts and reject reversed observation dates', () => {
  const input = fixture('buying-signal-backtest');
  const immature = run('backtest-buying-signals', { ...input, evaluatedOn: '2026-10-30' });
  const result = immature.signals[0].segments[0];
  assert.equal(result.withSignal.accounts, 0);
  assert.equal(result.excluded.incompleteOutcomes, 6);
  input.observations[0].observedOn = '2026-09-28';
  run('backtest-buying-signals', input, /Invalid signal observation/);
});

test('activation preflight holds stale verification, failed sender health, and recent opt-outs', () => {
  const input = fixture('outbound-activation');
  const result = run('preflight-outbound-activation', input);
  assert.deepEqual(result.ready.map(row => row.contactId), ['p1']);
  assert.deepEqual(result.held.map(row => row.reasons), [['verification_stale'], ['mailbox_on_hold'], ['holdout'], ['suppressed']]);
  assert.deepEqual(result.mailboxes.map(report => report.finalized), [2, 2]);
  assert.equal(result.mailboxes[1].hardBounceRate, 0.5);
  assert.deepEqual(result.mailboxes[1].reasons, ['hard_bounce_rate_exceeded']);
  assert.equal(result.mailboxes[0].unresolved, 0);
});

test('activation preflight requires a fresh suppression snapshot and fails closed on conflicting verifier results', () => {
  const input = fixture('outbound-activation');
  input.verifications.push({ ...input.verifications[0], status: 'catch_all' },
    { ...input.verifications[1], observedAt: '2026-12-03T15:10:00Z' });
  input.messages[0].status = 'unresolved';
  const result = run('preflight-outbound-activation', input);
  assert.deepEqual(result.held[0].reasons, ['verification_unconfirmed', 'mailbox_on_hold']);
  assert.deepEqual(result.held[1].reasons, ['verification_stale', 'mailbox_on_hold']);
  assert.deepEqual(result.mailboxes[0].reasons, ['unresolved_message_history', 'insufficient_mailbox_sample']);
  assert.deepEqual(result.ready, []);
  input.suppression.observedAt = '2026-12-03T14:30:00Z';
  run('preflight-outbound-activation', input, /Current suppression snapshot required/);
});
