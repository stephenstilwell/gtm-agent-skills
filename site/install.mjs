export const targets = {codex:'.agents','claude-code':'.claude'}
const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const validFile = /^(?:SKILL\.md|LICENSE|references\/[a-z0-9-]+\.md|scripts\/[a-z0-9-]+\.mjs)$/
async function read(path){
  const response=await fetch(path,{cache:'no-store'})
  if(!response.ok) throw Error('Could not download the package. Please try the ZIP.')
  return response.json()
}
export async function packages(slug){
  const {skills}=await read('/manifest.json')
  const names=slug==='all'?Object.keys(skills):[slug]
  return Promise.all(names.map(async name=>{
    if(!validName.test(name)||!Object.hasOwn(skills,name))throw Error('Unknown skill.')
    const files=await read('/packages/'+name+'.json')
    const keys=Object.keys(files)
    if(keys.length!==Object.keys(skills[name]).length||!['SKILL.md','scripts/run.mjs','references/input.md','LICENSE'].every(k=>keys.includes(k)))throw Error('Incomplete skill package.')
    for(const path of keys){
      if(!validFile.test(path)||typeof files[path]!=='string')throw Error('Unexpected package entry.')
      const bytes=new TextEncoder().encode(files[path])
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
      if([...hash].map(b=>b.toString(16).padStart(2,'0')).join('')!==skills[name][path])
        throw Error('Package verification failed. Reload the page to try again.')
    }
    return {name,files}
  }))
}
async function exists(dir,name){
  try {await dir.getDirectoryHandle(name);return true}
  catch(e){
    if(e.name==='NotFoundError')return false
    if(e.name==='TypeMismatchError')return true
    throw e
  }
}
export async function install(root,agent,items){
  if(!Object.hasOwn(targets,agent))throw Error('Unknown agent.')
  if(['.agents','.claude','skills'].includes(root.name))throw Error('Select the project root, not the skills folder.')
  const folder=(dir,name)=>dir.getDirectoryHandle(name,{create:true})
  const skills=await folder(await folder(root,targets[agent]),'skills')
  const installed=[],skipped=[]
  for(const {name,files} of items){
    if(!validName.test(name)||!Object.keys(files).every(k=>validFile.test(k)))throw Error('Unsafe package path.')
    if(await exists(skills,name)){skipped.push(name);continue}
    const dest=await folder(skills,name)
    // Write the discovery file last so a partial package is not loaded.
    const paths=Object.keys(files).sort((a,b)=>Number(a==='SKILL.md')-Number(b==='SKILL.md'))
    for(const path of paths){
      const parts=path.split('/')
      const parent=parts.length===1?dest:await folder(dest,parts[0])
      const filename=parts.at(-1)
      if(await exists(parent,filename))throw Error('File already exists. Stopped to preserve it.')
      const file=await parent.getFileHandle(filename,{create:true})
      const stream=await file.createWritable()
      await stream.write(files[path])
      await stream.close()
    }
    installed.push(name)
  }
  return {installed,skipped}
}
