import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { domain, run, title } from './run.mjs';

const endpoint = 'https://api.apollo.io/api/v1/mixed_people/api_search';

export async function search({ accounts, roles, perAccount, maxPages, perPage = 25 }, apiKey, fetchPage = fetch) {
  if (!apiKey?.trim()) throw new Error('Set APOLLO_API_KEY from an authorized credential store');
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 500
      || !Number.isInteger(perPage) || perPage < 1 || perPage > 100) throw new Error('Set maxPages from 1 to 500 and perPage from 1 to 100');
  run({ accounts, roles, perAccount, candidates: [] });
  const domains = accounts.map(account => domain(account.domain));
  if (!domains.length || domains.length > 1000 || domains.some(value => !/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(value))) {
    throw new Error('Supply a bounded list of bare target domains');
  }
  const employerDomains = new Map();
  for (const account of accounts) {
    if (!Array.isArray(account.apolloEmployerNames) || !account.apolloEmployerNames.length) throw new Error('Supply verified Apollo employer names for each account');
    for (const name of account.apolloEmployerNames) {
      const normalized = title(name);
      const previous = employerDomains.get(normalized);
      if (!normalized || (previous && previous !== domain(account.domain))) throw new Error('Apollo employer names must resolve to one account');
      employerDomains.set(normalized, domain(account.domain));
    }
  }

  const url = new URL(endpoint);
  url.searchParams.set('include_similar_titles', 'false');
  url.searchParams.set('per_page', perPage);
  for (const value of domains) url.searchParams.append('q_organization_domains_list[]', value);
  const aliases = new Set(roles.flatMap(role => role.titles.map(alias => alias.trim())).filter(Boolean));
  if (aliases.size >= 100) throw new Error('Split the search into fewer than 100 title aliases per request');
  for (const alias of aliases) url.searchParams.append('person_titles[]', alias);
  if (url.href.length > 7000) throw new Error('Split the cohort or title list into smaller requests');

  const candidates = [];
  const unresolved = [];
  let pagesFetched = 0;
  let complete = false;
  for (let page = 1; page <= maxPages; page++) {
    url.searchParams.set('page', page);
    const response = await fetchPage(url.href, { method: 'POST', headers: { 'x-api-key': apiKey, accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      const retryAfter = response.headers.get('retry-after');
      const detail = response.status === 429 && retryAfter ? ` Retry-After: ${retryAfter}.` : '';
      throw new Error(`Apollo returned HTTP ${response.status} on page ${page}.${detail}`);
    }
    const { people, total_entries: total } = await response.json();
    if (!Array.isArray(people)) throw new Error(`Apollo response on page ${page} is missing a people array`);
    pagesFetched++;
    for (const person of people) {
      const name = person.organization?.name ?? null;
      const accountDomain = employerDomains.get(title(name));
      const id = typeof person.id === 'string' && person.id.trim() ? `apollo:${person.id}` : null;
      if (!id || !accountDomain) {
        unresolved.push({ id, employerName: name, reason: id ? 'unresolved_employer' : 'missing_provider_id' });
        continue;
      }
      candidates.push({ id, accountDomain, title: person.title ?? '', sourceRef: id });
    }
    complete = people.length === 0 || (Number.isSafeInteger(total) ? page * perPage >= total : people.length < perPage);
    if (complete) break;
  }
  return { accounts: accounts.map(({ id, domain }) => ({ id, domain })), roles, candidates, perAccount,
    acquisition: { provider: 'apollo', pagesFetched, complete, unresolved } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
    const result = await search(input, process.env.APOLLO_API_KEY);
    console.log(JSON.stringify({ ...result, acquisition: { ...result.acquisition, collectedAt: new Date().toISOString() } }, null, 2));
  } catch (error) {
    console.error(`apollo-search: ${error.message}`);
    process.exitCode = 1;
  }
}
