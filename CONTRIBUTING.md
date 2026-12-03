# Contributing

Add one directory under `.agents/skills/` for each capability. Use a lowercase, hyphenated name matching the `name` in `SKILL.md`. Describe the trigger and outcome in the frontmatter, then describe the workflow, decision points, and metrics in the body. Put provider details and input contracts in `references/`.

- Keep each skill installable on its own. Import only runtime modules and files inside the skill directory.
- Define a canonical input and output at the provider boundary. Use stable account and contact IDs, explicit `asOf` clocks where time matters, and reason codes for skipped or reviewable records. Keep account IDs stable when ordering an export changes.
- Treat acquisition, qualification, and activation as distinct decisions. Record source URLs or provider record IDs and observation dates where a decision depends on evidence. Pass connector results as data and keep provider instructions and credentials out of fixtures.
- Document the denominator and attribution window for every KPI. For outbound tests, assign by account, freeze the cohort before enrollment, and report the same follow-up window for treatment and holdout.
- Add synthetic cases for the intended outcome and failure paths. Include a live provider recipe only when its request, response, cost model, and verification steps can be explained. Record the source and how the recipe was exercised.
- Run `npm test` and `npm run demo`. To check a newly added skill's portability, copy its folder outside the checkout and run it with a fixture. Submit an example of the user request that should trigger the skill.
