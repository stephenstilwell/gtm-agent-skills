import {install,packages,targets} from './install.mjs'
const $=id=>document.getElementById(id)
const support=typeof window.showDirectoryPicker==='function'&&window.isSecureContext
const agent=$('agent')
try{const value=localStorage.getItem('gtm-skill-agent');if(Object.hasOwn(targets,value))agent.value=value}catch{}
const buttons=[...document.querySelectorAll('[data-install]')]
const slug=$('command').dataset.skill
function command(skill){
  return 'npx --yes skills@1.11.0 add stephenstilwell/gtm-agent-skills --skill '+(skill==='all'?'"*"':skill)+' -a '+agent.value+' -y --copy'
}
function update(){
  const dest=targets[agent.value]+'/skills/'
  for(const el of document.querySelectorAll('.destination'))el.textContent=dest
  $('command').textContent=command(slug)
  $('support').textContent=support?'Choose your project root. Writes to '+dest+' and skips existing folders. No scripts run during installation.':'Folder access is unavailable here. Use the ZIP or copy the terminal command. Extract the ZIP into '+dest
  for(const b of buttons){
    const name=b.dataset.install
    b.title='Install '+(name==='all'?'all skills':name)+' for '+agent.selectedOptions[0].text
    if(!support)b.textContent='Copy install command'
    else if(name!==slug)b.textContent='Install · '+agent.selectedOptions[0].text
    b.setAttribute('aria-label',b.textContent+' · '+name)
  }
  try{localStorage.setItem('gtm-skill-agent',agent.value)}catch{}
}
agent.onchange=update
update()
const notice=document.createElement('div')
notice.id='feedback'
notice.setAttribute('role','status')
document.body.append(notice)
function notify(button,message){
  button.closest('article,.setup,.feature').append(notice)
  notice.textContent=message
}
async function copy(button,text){
  try{await navigator.clipboard.writeText(text);notify(button,'Copied. '+(text.startsWith('npx')?'Run in the project root. Existing skills may be replaced.':'Paste into your agent.'))}
  catch{notify(button,'Select and copy the text below.');const manual=document.createElement('textarea');manual.readOnly=true;manual.value=text;notice.append(manual);manual.select()}
}
for(const b of document.querySelectorAll('[data-copy]'))b.onclick=()=>copy(b,$(b.dataset.copy).textContent)
for(const b of buttons)b.onclick=async()=>{
  const name=b.dataset.install
  if(!support)return copy(b,command(name))
  const target=agent.value
  try{
    const root=await window.showDirectoryPicker({mode:'readwrite',id:'gtm-project'})
    agent.disabled=true
    for(const button of buttons)button.disabled=true
    notify(b,'Verifying files…')
    const data=await packages(name)
    const {installed,skipped}=await install(root,target,data)
    notify(b,installed.length+' installed in '+root.name+'/'+targets[target]+'/skills/. '+
      (skipped.length?skipped.length+' existing folders skipped. ':'')+
      (installed.length?'Open a fresh agent session.':''))
  }catch(e){
    notify(b,e.name==='AbortError'?'Folder selection canceled.':e.name==='NotAllowedError'?'Write access was denied. Try the ZIP.':e.message+' Check for partial files before retrying, or use the ZIP.')
  }finally{
    agent.disabled=false
    for(const button of buttons)button.disabled=false
  }
}
if($('query')){
  const cards=[...document.querySelectorAll('article')]
  const filters=[...$('filters').children]
  function filter(){
    const category=filters.find(b=>b.getAttribute('aria-pressed')==='true').textContent
    const terms=$('query').value.trim().toLowerCase().split(/\s+/)
    let count=0
    for(const card of cards){
      const text=card.querySelector('h2').textContent+' '+card.querySelector('p').textContent+' '+card.dataset.name
      card.hidden=(category!=='All'&&category!==card.dataset.category)||!terms.every(t=>text.toLowerCase().includes(t))
      if(!card.hidden)count++
    }
    $('count').textContent=count
    $('empty').hidden=count>0
  }
  $('query').oninput=filter
  for(const b of filters)b.onclick=()=>{for(const f of filters)f.setAttribute('aria-pressed',String(f===b));filter()}
}
