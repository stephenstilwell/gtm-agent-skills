# GTM Agent Skills

**[Browse and install the free skills](https://gtm-agent-skills-nu.vercel.app/)** · [Download all 13 skills as a ZIP](https://gtm-agent-skills-nu.vercel.app/downloads/all.zip)

Choose Codex or Claude Code, then install one skill or the full library. In supported browsers, select your project root and grant write access. The browser installer skips existing skill folders. You can also download a ZIP or copy a terminal command.

A library of executable Agent Skills for prospecting, enrichment, signal detection, qualification, outbound campaigns, CRM automation, and revenue operations. Each skill ships as a portable directory containing a `SKILL.md` entry point and a Node.js runner. Use a single skill on an existing export or chain the stages for a campaign.

| Skill | Deliverable | Outcome to measure |
| --- | --- | --- |
| [Prospect accounts](.agents/skills/prospect-accounts/SKILL.md) | Ranked contacts against named accounts and buyer roles | Target-account coverage and sampled role precision |
| [Enrich contacts](.agents/skills/enrich-contacts/SKILL.md) | Verified work contacts, paid lookup queue, and attempt ledger | Verified coverage and cost per verified contact |
| [Detect account signals](.agents/skills/detect-account-signals/SKILL.md) | Fresh, deduplicated events with source evidence | Actionable event precision and detection latency |
| [Qualify accounts](.agents/skills/qualify-accounts/SKILL.md) | Explainable account decisions with missing evidence surfaced | Qualification precision and pipeline per account worked |
| [Prepare outbound](.agents/skills/prepare-outbound/SKILL.md) | Drafts, suppression reasons, and account-level holdouts | Positive replies per eligible account and incremental meeting rate |
| [Plan CRM updates](.agents/skills/plan-crm-updates/SKILL.md) | Reviewed updates for existing CRM records with expected-before values | Applied changes, conflicts, and replay no-ops |
| [Audit revenue pipeline](.agents/skills/audit-revenue-pipeline/SKILL.md) | Deal exceptions grouped by owner, with exposure by currency | Exception resolution and exposed open pipeline by currency |
| [Benchmark Clay waterfalls](.agents/skills/benchmark-clay-waterfalls/SKILL.md) | Paired coverage and actual usage comparison from Clay CSV exports | Data credits and actions per verified row |
| [Stage Apollo enrollment](.agents/skills/stage-apollo-enrollment/SKILL.md) | Paused batch proposals and per-contact enrollment reconciliation | Confirmed enrollments per attempted contact |
| [Match HubSpot records](.agents/skills/match-hubspot-records/SKILL.md) | Contact and company IDs for Clay or Apollo rows, with identity conflicts flagged | Ready rows and sampled match precision |
| [Backtest buying signals](.agents/skills/backtest-buying-signals/SKILL.md) | Point-in-time comparison of accounts with and without each trigger within an ICP segment | Meetings and opportunities per account |
| [Trace GTM handoffs](.agents/skills/trace-gtm-handoffs/SKILL.md) | Missing and duplicate receipts, route bypasses, and out-of-route charges | Confirmed routes and unplanned spend |
| [Preflight outbound activation](.agents/skills/preflight-outbound-activation/SKILL.md) | Current suppression, verification, and mailbox checks | Contacts held by reason and hard bounces per finalized message |

## Run the library

Requires Node.js 22 or later. From this directory, run the synthetic demo and tests. Both run offline without credentials or dependencies.

```sh
npm run demo
npm test
```

To use a skill in another project, copy its entire directory into the agent's skills directory. Codex uses `.agents/skills/` in the target project. Start a fresh session and ask it to use the skill by name. For other runtimes, register or copy the same folder following the runtime's discovery instructions. [Agent Skills specification](https://agentskills.io/specification) · [Codex skill locations](https://developers.openai.com/api/reference/cli)

Each runner reads one UTF-8 JSON file and writes a JSON result to stdout. Read the skill's input reference before mapping provider fields. For example, run the prospecting fixture directly:

```sh
node .agents/skills/prospect-accounts/scripts/run.mjs examples/prospect.json
```

Try the provider workflows with the synthetic exports:

```sh
node .agents/skills/benchmark-clay-waterfalls/scripts/run.mjs examples/clay-waterfall/benchmark.json
node .agents/skills/stage-apollo-enrollment/scripts/run.mjs examples/apollo-enrollment.json
node .agents/skills/match-hubspot-records/scripts/run.mjs examples/hubspot-identities.json
```

The three [workflows inspired by r/gtmengineering](docs/reddit-workflow-research.md) also run from local fixtures:

```sh
node .agents/skills/backtest-buying-signals/scripts/run.mjs examples/buying-signal-backtest.json
node .agents/skills/trace-gtm-handoffs/scripts/run.mjs examples/gtm-handoff-trace.json
node .agents/skills/preflight-outbound-activation/scripts/run.mjs examples/outbound-activation.json
```

The [Apollo adapter](.agents/skills/prospect-accounts/references/input.md) can collect candidates directly. For other live operations, use the connector or API described by the relevant skill and normalize its response at the boundary. Keep private exports under `private/`, generated reports under `out/`, and secrets in the runtime's credential store. Campaign drafts and CRM plans are reviewable artifacts. Provider sends and updates use separately authorized connectors and the execution steps in each skill.

See [research and roadmap](docs/research.md) for the tool survey and proposed live pilots, and [contributing](CONTRIBUTING.md) for packaging, contracts, and verification. MIT licensed.

---

**Built by Stephen Stilwell**

GTM Engineering · Product Storytelling · Commercial Systems

[Website](https://stephenstilwell.com/) · [LinkedIn](https://www.linkedin.com/in/stilwellstephen/) · [GitHub](https://github.com/stephenstilwell) · [GTM Workbench](https://gtm-workbench-beta.vercel.app/)
