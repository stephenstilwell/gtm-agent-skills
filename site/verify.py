"""Test each published archive against a clean extraction of the GitHub fixtures."""
import io, json, subprocess, sys, tempfile, urllib.request, zipfile
from pathlib import Path

repo=Path(__file__).resolve().parents[1]
public=repo.parent/'vercel-migration/gtm-agent-skills/public'
def asset(path):
    data=(public/path).read_bytes()
    if len(sys.argv)>1:
        with urllib.request.urlopen(sys.argv[1].rstrip('/')+'/'+path,timeout=30) as reply:
            assert reply.read()==data, path
    return data

meta=json.loads(asset('manifest.json'))
with tempfile.TemporaryDirectory() as folder:
    base=Path(folder)
    fixtures=subprocess.check_output(['git','archive','--format=zip',meta['commit'],'examples'],cwd=repo)
    with zipfile.ZipFile(io.BytesIO(fixtures)) as z:
        z.extractall(base)
    dest=base/'.agents/skills'
    with zipfile.ZipFile(io.BytesIO(asset('downloads/all.zip'))) as all_skills:
        expected={slug+'/'+name for slug,files in meta['skills'].items() for name in files}
        assert set(all_skills.namelist())==expected
        for slug in meta['skills']:
            with zipfile.ZipFile(io.BytesIO(asset('downloads/'+slug+'.zip'))) as one:
                assert set(one.namelist())=={k for k in expected if k.startswith(slug+'/')}
                for k in one.namelist():
                    assert all_skills.read(k)==one.read(k)
                one.extractall(dest)
    def run(*args):
        return json.loads(subprocess.check_output(['node',*args],cwd=base))
    assert run('examples/demo.mjs')['synthetic']
    for slug,file in [('benchmark-clay-waterfalls','clay-waterfall/benchmark'),('stage-apollo-enrollment','apollo-enrollment'),
        ('match-hubspot-records','hubspot-identities'),('backtest-buying-signals','buying-signal-backtest'),
        ('trace-gtm-handoffs','gtm-handoff-trace'),('preflight-outbound-activation','outbound-activation')]:
        assert run('.agents/skills/'+slug+'/scripts/run.mjs','examples/'+file+'.json')
    print('Verified 14 archives and executed all 13 extracted runners on synthetic fixtures.')

