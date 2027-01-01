import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {versions,browsers} from '../browser/versions.js'

const busy='Tab is busy. Try again shortly.'
export function createWorkspace(dir,pool,live,{stop,started,protectedTab,idleMinutes=0}){
  const {maxTabs,threshold}=pool.limits
  const file=join(dir,'tabs.json')
  mkdirSync(dir,{recursive:true})
  let saved=[]
  try{saved=JSON.parse(readFileSync(file,'utf8')).tabs}
  catch(error){if(error.code!=='ENOENT')throw error}
  if(!Array.isArray(saved))throw Error('Invalid tabs.json')
  function save(){
    const tabs=Array.from(live.values()).filter(e=>!e.tab.temporary && !e.creating).map(e=>e.config)
    writeFileSync(file+'.tmp',JSON.stringify({tabs},null,2),{mode:0o600,flush:true})
    renameSync(file+'.tmp',file)
  }
  function register(config,temporary=false){
    const {id,browser,version,profile,customTitle,autoStart,hidden,quality,streamMode,email}=config
    if(!/^[0-9a-f-]{36}$/.test(id)||live.has(id))throw Error('Invalid tab ID')
    const tab={id,profile,customTitle,autoStart,hidden,quality,streamMode,email,temporary,
      version:browser+' '+version,lifecycle:'sleeping'}
    const entry={tab,config,time:Date.now(),lastViewed:Date.now(),name:customTitle||tab.version}
    live.set(id,entry)
    return entry
  }
  let slots=maxTabs
  for(const config of saved){
    // System packages track their installed version. Never substitute a pinned build.
    if(Object.hasOwn(browsers,config.browser) && browsers[config.browser].path)
      config.version=versions[config.browser][0]
    const entry=register(config)
    if(config.autoStart && !config.sleeping && slots>0){
      entry.tab.lifecycle='starting'
      slots--
    }
  }
  function configure(entry,patch){
    const previous=entry.config
    entry.config={...previous,...patch}
    try{if(!entry.tab.temporary)save()}
    catch(error){entry.config=previous;throw error}
    Object.assign(entry.tab,patch)
    return entry.tab
  }
  async function start(entry){
    const {tab,config}=entry
    tab.lifecycle='starting'
    delete tab.problem
    try{
      const result=await pool.open(config,tab.id)
      tab.version=result.version
      entry.name=tab.customTitle||tab.version+' · '+(tab.profile||tab.id.slice(0,8))
      entry.lastViewed=entry.time=Date.now()
      tab.lifecycle='running'
      started(entry)
      return tab
    }catch(error){
      tab.lifecycle='failed'
      tab.problem=error.message
      throw error
    }
  }
  async function restore(){
    const queue=[...live.values()].filter(e=>e.tab.lifecycle==='starting')
    async function next(){
      while(queue.length){
        const entry=queue.shift()
        try{await start(entry)}
        catch(error){console.error('Failed to restore tab',entry.tab.id,error.message)}
      }
    }
    await Promise.all([next(),next()])
  }
  async function open(data){
    if(live.size>=maxTabs)throw Error('Browser tab limit reached')
    const id=randomUUID(),temporary=data.temporary===true
    const config={id,browser:data.browser,version:data.version,
      profile:temporary?'':data.profile||'auto_'+id.replaceAll('-','').slice(0,26),
      customTitle:typeof data.customTitle==='string'?data.customTitle.trim():'',
      autoStart:!temporary && data.autoStart!==false,hidden:false,sleeping:false,
      quality:['low','high'].includes(data.quality)?data.quality:'normal',
      streamMode:data.streamMode==='mjpeg'?'mjpeg':'h264'}
    const volume=pool.volumeName(config)
    for(const item of live.values()){
      if(volume && config.browser===item.config.browser && config.profile===item.config.profile &&
        config.version===item.config.version)throw Error('This profile is in use.')
    }
    const entry=register(config,temporary)
    entry.creating=true
    try{
      await start(entry)
      entry.creating=false
      if(!temporary)save()
      return entry.tab
    }catch(error){
      live.delete(id)
      if(entry.tab.lifecycle==='running')await pool.dispatch({action:'close',id})
      throw error
    }
  }
  async function action(data){
    if(data.action==='open')return open(data)
    const {id,action}=data
    const entry=live.get(id)
    if(!entry)throw Error('Tab closed.')
    const {tab}=entry
    if(action==='preferences'){
      const patch={}
      if(typeof data.hidden==='boolean')patch.hidden=data.hidden
      if(typeof data.autoStart==='boolean'&&!tab.temporary){
        patch.autoStart=data.autoStart
        if(data.autoStart)patch.sleeping=false
      }
      if(['low','normal','high'].includes(data.quality))patch.quality=data.quality
      if(['mjpeg','h264'].includes(data.streamMode))patch.streamMode=data.streamMode
      return Object.keys(patch).length?configure(entry,patch):tab
    }
    if(['starting','stopping'].includes(tab.lifecycle))throw Error(busy)
    if(action==='wake'){
      if(tab.lifecycle==='running')return tab
      const retry=tab.lifecycle==='failed'
      tab.lifecycle='starting'
      try{
        if(retry)await pool.dispatch({action:'close',id})
        configure(entry,{sleeping:false})
        return await start(entry)
      }catch(error){
        tab.lifecycle='failed'
        throw error
      }
    }
    if(tab.temporary && action!=='close')throw Error('Temporary session')
    if(!['close','sleep','restart'].includes(action))throw Error('Unknown management action.')
    tab.lifecycle='stopping'
    try{
      stop(id)
      await pool.dispatch({action:'close',id})
      if(action==='close'){
        if(data.purge===true && !tab.temporary)await pool.removeProfile(entry.config)
        live.delete(id)
        try{if(!tab.temporary)save()}catch(error){live.set(id,entry);throw error}
        return {}
      }
      configure(entry,{sleeping:action==='sleep'})
      if(action==='restart')return await start(entry)
      tab.lifecycle='sleeping'
      return tab
    }catch(error){
      tab.lifecycle='failed'
      tab.problem=error.message
      throw error
    }
  }
  function heartbeat(ids,active){
    const now=Date.now()
    for(const id of ids){
      const entry=live.get(id)
      if(!entry)continue
      entry.time=now
      if(active===id || active===undefined)entry.lastViewed=now
    }
  }
  async function maintain(metrics){
    if(threshold>0 && metrics?.percent>=threshold){
      const candidate=[...live.values()].filter(({tab,lastViewed})=>
        !tab.temporary && tab.lifecycle==='running' && Date.now()-lastViewed>=300000 && !protectedTab(tab.id)
      ).sort((a,b)=>a.lastViewed-b.lastViewed)[0]
      if(candidate){
        console.info('Memory pressure: sleeping tab',candidate.tab.id)
        await action({action:'sleep',id:candidate.tab.id}).catch(console.error)
      }
    }
    for(const [id,entry] of live){
      if(entry.tab.lifecycle!=='running')continue
      const minutes=entry.tab.temporary?30:idleMinutes
      if(minutes>0 && Date.now()-entry.time>minutes*60000 && !protectedTab(id)){
        await action({action:entry.tab.temporary?'close':'sleep',id}).catch(console.error)
      }else if(Date.now()-entry.time>60000){
        // Keep the worker watchdog alive even without an open management page.
        await pool.probe(id).catch(()=>{})
      }
    }
  }
  return {restore,action,maintain,configure,heartbeat}
}
