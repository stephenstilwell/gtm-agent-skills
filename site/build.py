"""Build the directory and portable packages from one committed source tree."""
import hashlib, io, json, re, subprocess, sys, zipfile
from pathlib import Path
from html import escape as esc

here = Path(__file__).resolve().parent
repo = here.parent
out = repo.parent / 'vercel-migration/gtm-agent-skills/public'
source = 'https://github.com/stephenstilwell/gtm-agent-skills'
def git(*args):
    return subprocess.check_output(['git', *args], cwd=repo)
sha = git('rev-parse', '--verify', (sys.argv[1] if len(sys.argv)>1 else 'origin/main')+'^{commit}').decode().strip()
tree = source+'/tree/'+sha+'/.agents/skills/'
archive = zipfile.ZipFile(io.BytesIO(git('archive','--format=zip',sha,'.agents/skills','README.md','LICENSE')))
def write(path, value):
    path = out/path
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(value if isinstance(value,bytes) else value.encode())
def package(name, files):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for path,data in files.items():
            z.writestr(zipfile.ZipInfo(path),data,compress_type=zipfile.ZIP_DEFLATED)
    write('downloads/'+name+'.zip',buf.getvalue())
    with zipfile.ZipFile(buf) as z:
        assert z.testzip() is None and all(z.read(k)==v for k,v in files.items())

prompts={
'prospect-accounts':('Prospecting','Rank the contacts in my candidate export by account and target role. Flag missing roles and uncertain matches.'),
'enrich-contacts':('Prospecting','Review my contacts and verification evidence. Show verified records and the next lookup queue without making paid requests.'),
'detect-account-signals':('Signals','Deduplicate my account events, remove expired signals and show the source behind each remaining event.'),
'qualify-accounts':('Signals','Apply my qualification criteria to this account list. Explain each decision and separate missing evidence from disqualification.'),
'prepare-outbound':('Outbound','Draft outreach for eligible contacts. Keep account holdouts separate, explain exclusions and do not send anything.'),
'plan-crm-updates':('CRM','Compare the proposed changes with my CRM snapshot. Show before and after values and flag conflicts without writing records.'),
'audit-revenue-pipeline':('Revenue ops','Audit this deal export, group exceptions by owner and total the affected amounts separately for each currency.'),
'benchmark-clay-waterfalls':('Prospecting','Compare my Clay waterfall exports on matched rows. Show coverage, credits and actions per verified result.'),
'stage-apollo-enrollment':('Outbound','Prepare a paused Apollo enrollment proposal from my reviewed contacts. Flag duplicates and do not activate a sequence.'),
'match-hubspot-records':('CRM','Match my Clay export to HubSpot contact and company snapshots. Hold ambiguous identities for review.'),
'backtest-buying-signals':('Signals','Compare historical meetings and opportunities for accounts with and without each buying signal in the same ICP segment.'),
'trace-gtm-handoffs':('Revenue ops','Trace my workflow receipts across tools. Find duplicate or missing handoffs and charges outside the planned route.'),
'preflight-outbound-activation':('Outbound','Check suppression, verification and mailbox evidence for my proposed campaign. List held contacts by reason. Do not send.')}
readme=archive.read('README.md').decode()
entries=re.findall(r'^\| \[(.+?)\]\(\.agents/skills/([a-z0-9-]+)/SKILL.md\) \| (.*?) \| (.*?) \|',readme,re.M)
assert len(entries)==len(prompts) and set(row[1] for row in entries)==set(prompts)
assert {p.split('/')[2] for p in archive.namelist() if p.endswith('/SKILL.md')}==set(prompts)
for filename in ('style.css','app.mjs','install.mjs'):
    write(filename,(here/filename).read_bytes())
write('LICENSE.txt',archive.read('LICENSE'))
count=len(entries)
def page(title,description,body):
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} · Stephen Stilwell</title><meta name="description" content="{esc(description)}">
<link rel="stylesheet" href="/style.css"><script type="module" src="/app.mjs"></script></head>
<body><header><div class="wrap head"><a href="/" class="brand"><span aria-hidden="true">↳</span> GTM Agent Skills</a><nav><a href="/#library">Library</a><a href="/#setup">Install guide</a><a href="{source}">Source ↗</a></nav></div></header>
<main class="wrap">{body}</main>
<footer class="wrap"><a href="/LICENSE.txt">MIT license</a> · <a href="{source}/tree/{sha}">Source {sha[:7]} ↗</a> · <a href="https://gtm-workbench-beta.vercel.app/">Explore GTM Workbench ↗</a></footer></body></html>'''
def controls(slug):
    return f'''<div class="buttons"><button data-install="{slug}">Install {'all '+str(count) if slug=='all' else 'to project'} ↗</button>
<a class="zip" href="/downloads/{slug}.zip" download>Download ZIP ↓</a></div>'''
def setup(slug):
    return f'''<div class="setup" id="setup"><label>Install for <select id="agent"><option value="codex">Codex</option><option value="claude-code">Claude Code</option></select></label>
{controls(slug)}<small id="support"></small>
<p class="eyebrow">TERMINAL OPTION</p>
<div class="copyline"><code id="command" data-skill="{slug}"></code><button data-copy="command">Copy</button></div>
<small>Run in the project root with Node.js 22.20+ and Git. The CLI installs the latest GitHub version and may replace existing skills.</small>
<details><summary>Install guide and permissions</summary>
<p>Choose a trusted project root. Your browser asks for write access. The installer creates folders under <code class="destination"></code>, skips existing skill folders and runs no scripts.</p>
<p>For manual setup, extract the ZIP and place each named folder directly in <code class="destination"></code>. Keep the scripts and references together.</p>
<p>Open a fresh agent session and ask for a skill by name. Review the source before use. Runners need Node.js 22 or later. Live integrations may require separate credentials or provider credits.</p></details></div>'''
cards=[]
allfiles={}
manifest={}
for title,slug,deliverable,measure in entries:
    category,prompt=prompts[slug]
    prefix='.agents/skills/'+slug+'/'
    files={p[len(prefix):]:archive.read(p) for p in archive.namelist() if p.startswith(prefix) and not p.endswith('/')}
    assert {'SKILL.md','scripts/run.mjs','references/input.md'}<=files.keys()
    assert all(re.fullmatch(r'SKILL\.md|references/[a-z0-9-]+\.md|scripts/[a-z0-9-]+\.mjs',k) for k in files)
    files['LICENSE']=archive.read('LICENSE')
    entries_for_zip={slug+'/'+k:v for k,v in files.items()}
    package(slug,entries_for_zip)
    allfiles.update(entries_for_zip)
    manifest[slug]={name:hashlib.sha256(data).hexdigest() for name,data in files.items()}
    write('packages/'+slug+'.json',json.dumps({k:v.decode() for k,v in files.items()},ensure_ascii=False))
    instructions=files['SKILL.md'].decode().split('---',2)[2].strip()
    cards.append(f'''<article data-category="{category}" data-name="{slug}"><div class="eyebrow">{category}</div><h2><a href="/{slug}/">{esc(title)} ↗</a></h2><p>{esc(deliverable)}</p>
<div class="buttons"><button data-install="{slug}" aria-label="Install {esc(title)}">Install</button><a href="/{slug}/">Details</a><a href="/downloads/{slug}.zip" download aria-label="Download {esc(title)} ZIP">ZIP ↓</a></div></article>''')
    body=f'''<a class="back" href="/#library">← All skills</a><section class="feature">
<div><p class="eyebrow">{category} / FREE SKILL</p><h1>{esc(title)}</h1><p class="lede">{esc(deliverable)}.</p>
<h2>Try this prompt</h2><div class="prompt" id="prompt">Use {slug}. {esc(prompt)}</div><button class="quiet" data-copy="prompt">Copy prompt</button>
<p><strong>What to measure</strong><br>{esc(measure)}</p></div>{setup(slug)}</section>
<section class="reference"><h2>Inside this skill</h2><p><a href="{tree}{slug}/references/input.md">Input reference ↗</a> · <a href="{tree}{slug}/scripts/run.mjs">Node.js runner ↗</a></p>
<pre>{esc(instructions)}</pre></section>'''
    write(slug+'/index.html',page(title,deliverable,body))
write('manifest.json',json.dumps({'commit':sha,'skills':manifest}))
package('all',allfiles)
filters=''.join(f'<button aria-pressed="false">{c}</button>' for c in dict.fromkeys(v[0] for v in prompts.values()))
home=f'''<section class="feature"><div><p class="eyebrow">OPEN SOURCE &nbsp; / &nbsp; MIT LICENSE</p>
<h1>Free GTM<br>agent skills<em>.</em></h1><p class="lede">Give your agent a repeatable way to qualify accounts, check outbound campaigns and audit pipeline. Pick one skill or install all {count}.</p>
<a class="browse" href="#library">Browse the library ↓</a></div>{setup('all')}</section>
<section id="library"><div class="search"><h2>Skill library <span id="count">{count}</span></h2><input id="query" type="search" placeholder="Search skills, tools or tasks" aria-label="Search skills"></div>
<div id="filters"><button aria-pressed="true">All</button>{filters}</div><div class="grid">{''.join(cards)}</div><p hidden id="empty">No matches. Try another term or choose All.</p></section>'''
write('index.html',page('Free GTM Agent Skills','Open-source go-to-market skills for Codex and Claude Code.',home))
print('Packaged',count,'skills from',sha)

