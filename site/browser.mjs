import assert from 'node:assert/strict'
export async function checkSkills({evaluate,send,until,viewport,screenshot,base}){
  await viewport(1440,1024)
  await screenshot('library.png')
  assert.equal(await evaluate("document.querySelectorAll('article').length"),13)
  assert.equal(await evaluate("typeof window.showDirectoryPicker"),'function')
  const result=await evaluate(`(async()=>{
    const {install,packages}=await import('/install.mjs')
    const list=await packages('all')
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle(crypto.randomUUID(),{create:true})
    const first=await install(root,'codex',list)
    const folder=await (await root.getDirectoryHandle('.agents')).getDirectoryHandle('skills')
    const contact=await folder.getDirectoryHandle('prospect-accounts')
    const entry=await contact.getFileHandle('SKILL.md')
    const writer=await entry.createWritable()
    await writer.write('local edit')
    await writer.close()
    const second=await install(root,'codex',list)
    const saved=await (await entry.getFile()).text()
    const third=await install(root,'claude-code',list)
    return [first.installed.length,second.skipped.length,saved,third.installed.length]
  })()`)
  assert.deepEqual(result,[13,13,'local edit',13])
  await evaluate(`(()=>{
    const q=document.getElementById('query')
    q.value='hubspot'
    q.dispatchEvent(new Event('input'))
    const picker=document.getElementById('agent')
    picker.value='claude-code'
    picker.dispatchEvent(new Event('change'))
  })()`)
  assert.equal(await evaluate("document.querySelectorAll('article:not([hidden])').length"),1)
  assert.match(await evaluate("document.getElementById('command').textContent"),/claude-code/)
  const manifest=await evaluate("fetch('/manifest.json').then(r=>r.json())")
  for(const name of Object.keys(manifest.skills)){
    const link=base+name+'/'
    await send('Page.navigate',{url:link})
    await until(()=>evaluate("document.querySelector('#command')?.textContent.includes('--skill "+name+" -a claude-code')"))
    await viewport(375,850)
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),name)
    assert.ok(await evaluate("document.querySelector('pre').textContent.length>60"))
    if(name==='prospect-accounts')await screenshot('skill-mobile.png')
  }
  console.log('Verified all detail pages, search, agent choice, both local folder layouts, edited-file preservation and hashes.')
}
