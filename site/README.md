# Skills directory release

The [live directory](https://gtm-agent-skills-nu.vercel.app/) is a static Vercel deployment. The site builds skill contents, individual ZIPs, a combined ZIP and file hashes from a single Git commit. It reads the README table for descriptions and metrics. Add a category and prompt in build.py for each new skill. The browser and ZIP installations reflect the deployed release. The optional npx command tracks the GitHub repository's default branch.

## Manual release from the shared workspace

Use Node.js 22+, Python 3.11+ and the Vercel CLI. The reviewed source is origin/main. Check the diff if the working tree contains edits before relying on its tests.

```powershell
git -C gtm-agent-skills fetch origin main
npm.cmd --prefix gtm-agent-skills test
npm.cmd --prefix gtm-agent-skills run demo
vercel-migration/venv/Scripts/python.exe gtm-agent-skills/site/build.py origin/main
vercel-migration/venv/Scripts/python.exe gtm-agent-skills/site/verify.py
node vercel-migration/branding/apply.mjs gtm-agent-skills
Push-Location vercel-migration/branding
$env:BRAND_SITE='gtm-agent-skills'
node check.mjs
node apply.mjs gtm-agent-skills
Pop-Location
vercel.cmd deploy vercel-migration/gtm-agent-skills --prod --scope stephenestilwell-4371s-projects
vercel-migration/venv/Scripts/python.exe gtm-agent-skills/site/verify.py https://gtm-agent-skills-nu.vercel.app/
Push-Location vercel-migration/branding
node check.mjs --production
Remove-Item Env:BRAND_SITE
Pop-Location
```

Review the staged public directory for retired files before publishing. Only deploy the staged project. The installer writes named skill folders into the selected project, never executes downloaded code and leaves existing directories alone. A failed write may leave partial files. Inspect those before retrying. The browser test uses an isolated temporary profile and origin-private storage, so the operating system's directory chooser remains a manual step.

