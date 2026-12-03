# Prospecting inputs and discovery

Supply `accounts`, `roles`, `candidates`, and positive integer `perAccount`.

| Field | Shape |
| --- | --- |
| `accounts[]` | `{id, domain}`. Provide unique IDs and domains. Include acquired brands as distinct accounts only when they have independent buying groups. |
| `roles[]` | `{id, titles}`. Use unique role IDs and exact current-title aliases in order of preference. An earlier configured role wins when a title appears in more than one role. |
| `candidates[]` | `{id, accountDomain, title, sourceUrl?, sourceRef?}`. Use stable source IDs and supply an HTTPS evidence URL or a provider record reference. Prefix IDs from independent providers and resolve cross-provider identity before combining exports. |
| `perAccount` | Maximum selected candidates per target account. |

The output contains `selected`, `uncoveredAccountIds`, `rejected`, and `metrics`. Titles are matched after lowercasing and collapsing whitespace. Domains have a leading `www.` and trailing dot removed. Multiple plausible records for the same identity go to review when account or title differs.

For Apollo, use `node <skill-dir>/scripts/apollo-search.mjs search.json` with an authorized `APOLLO_API_KEY` in the environment. Supply `accounts`, `roles`, `perAccount`, `maxPages`, and optional `perPage` (default 25). Include `apolloEmployerNames` on each account. These are exact employer names verified against that domain before the search. Apollo's documented response includes the current employer name, while its domain filter can match past employers. The adapter uses the name mapping to emit canonical candidates and retains unmatched people in `acquisition.unresolved` for review. An ambiguous mapping blocks the query. Review `acquisition.complete` before interpreting cohort coverage. Save this output as the runner's input. People Search has no credit charge under the documented terms, and requires endpoint access and rate-limit capacity. [Apollo People Search](https://docs.apollo.io/reference/people-api-search)

For Deepline, search its CLI for the specific input and required output, such as `deepline search "company domain and buyer titles -> current employees with person IDs"`. Inspect `deepline tools describe <tool-id>` for input fields, price, and connection. Start with a small account sample and record the provider query and pagination cutoff. [Deepline CLI concepts](https://deepline.com/docs/cli-concepts)
