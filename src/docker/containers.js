import {resourceLimits} from './resources.js'
import {isIPv4} from 'node:net'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {options,platformFor,isChromium} from '../browser/versions.js'

function socketRequest(method,path,body){
  return new Promise((resolve,reject)=>{
    const req=http.request({socketPath:'/var/run/docker.sock',method,path,
      headers:{'Content-Type':'application/json'}},res=>{
      let raw=''
      res.setEncoding('utf8')
      res.on('data',chunk=>{raw+=chunk})
      res.on('error',reject)
      res.on('end',()=>{
        try {
          if((method==='DELETE' || path.endsWith('/stop?t=6')) && [304,404].includes(res.statusCode))return resolve()
          const result=raw?JSON.parse(raw):null
          if(res.statusCode>=300)throw Error(result?.message||'Engine HTTP '+res.statusCode)
          resolve(result)
        }catch(error){reject(error)}
      })
    })
    const deadline=setTimeout(()=>req.destroy(Error('Docker Engine request timed out.')),10000)
    req.once('close',()=>clearTimeout(deadline))
    req.on('error',reject)
    req.end(body?JSON.stringify(body):undefined)
  })
}

async function contact(worker,data){
  const response=await fetch('http://'+(worker.address||worker.name)+':3210/api',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+worker.token},
    body:JSON.stringify(data),signal:AbortSignal.timeout(data.action==='ready'?1200:data.action==='status'?4500:35000)
  })
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Browser service unavailable.')
  return result
}

export function createPool({image,network,limits=resourceLimits(),engine=socketRequest,call=contact,timeZone=process.env.TZ||'Asia/Shanghai'}){
  if(!image || !network)throw Error('Browser image or network configuration is missing.')
  const zone=new Intl.DateTimeFormat('en',{timeZone}).resolvedOptions().timeZone
  const workers=new Map()
  const label='station.browser.network'
  let prefix,stopping=false
  const remove=id=>engine('DELETE',prefix+'/containers/'+id+'?force=true&v=true')
  async function init(){
    const {ApiVersion}=await engine('GET','/version')
    if(!/^\d+\.\d+$/.test(ApiVersion))throw Error('Invalid Docker Engine version.')
    prefix='/v'+ApiVersion
    const filters=encodeURIComponent(JSON.stringify({label:[label+'='+network]}))
    const old=await engine('GET',prefix+'/containers/json?all=1&filters='+filters)
    for(const item of old){
      if(item.Labels?.[label]===network && item.Names?.some(n=>n.startsWith('/station-tab-'))){
        if(item.State==='running')await engine('POST',prefix+'/containers/'+item.Id+'/stop?t=6')
        await remove(item.Id)
      }
    }
  }
  async function close(id){
    const worker=workers.get(id)
    if(!worker)return
    worker.closing=true
    try {await worker.created}
    catch {workers.delete(id);return}
    if(worker.container){
      if(worker.inner)await engine('POST',prefix+'/containers/'+worker.container+'/stop?t=6').catch(console.error)
      await remove(worker.container)
    }
    workers.delete(id)
  }
  function volumeName({browser,version,profile=""}){
    const config=options(browser,version)
    if(typeof profile!=='string'|| !/^[a-zA-Z0-9_-]{0,32}$/.test(profile))throw Error('Use up to 32 letters (A–Z), digits, underscores or hyphens.')
    const channel=['release','google','chromium','esr'].includes(browser)?'stable':config.executablePath?'arm64-system':version
    return profile && network+'-'+browser+'-'+channel+'-'+profile
  }
  async function removeProfile(config){
    const volume=volumeName(config)
    if(!volume || [...workers.values()].some(w=>w.volume===volume))throw Error('This profile is in use.')
    await engine('DELETE',prefix+'/volumes/'+encodeURIComponent(volume))
  }
  async function open({browser,version,profile=""},id=randomUUID()){
    if(stopping || !prefix)throw Error('Manager is not ready.')
    if(workers.size>=limits.maxTabs)throw Error('Browser tab limit reached')
    const volume=volumeName({browser,version,profile})
    if(workers.has(id) || (volume && [...workers.values()].some(w=>w.volume===volume)))throw Error('This profile is in use.')
    const worker={volume,name:'station-tab-'+id,token:randomUUID(),time:Date.now()}
    workers.set(id,worker)
    let stage="Create container"
    try {
      const spec={
        Image:image,User:'node',Labels:{[label]:network},
        Env:['STATION_ROLE=worker','STATION_TOKEN='+worker.token,'TZ='+zone],
        HostConfig:{Mounts:volume?[{Type:'volume',Source:volume,Target:'/home/node/profile'}]:[],
          NetworkMode:network,AutoRemove:true,Init:true,...limits.hostConfig,
          CapAdd:isChromium(browser)?['SYS_ADMIN']:[]}
      }
      worker.created=engine('POST',prefix+'/containers/create?platform='+encodeURIComponent(platformFor(process.arch))+'&name='+worker.name,spec)
        .then(result=>{worker.container=result.Id})
      await worker.created
      if(worker.closing)throw Error('Startup canceled.')
      stage='Start container'
      await engine('POST',prefix+'/containers/'+worker.container+'/start')
      stage='Get container address'
      const info=await engine('GET',prefix+'/containers/'+worker.container+'/json')
      const ip=info?.NetworkSettings?.Networks?.[network]?.IPAddress
      if(isIPv4(ip))worker.address=ip
      stage='Connect to browser'
      const deadline=Date.now()+10000
      while(true){
        if(worker.closing)throw Error('Startup canceled.')
        try {await call(worker,{action:'ready'});break}
        catch(error){
          if(Date.now()>=deadline || error.name==='AbortError')throw error
          await delay(250)
        }
      }
      stage="Start desktop"
      const opened=await call(worker,{action:'open',browser,version,restore:!!volume})
      if(opened.controlWarning)console.warn(worker.name,'Switched to',opened.controlServer,opened.controlWarning)
      worker.inner=opened.id
      return {id,version:opened.version,revision:opened.revision}
    }catch(error){
      const detail=error.cause?.code||error.message
      console.error(worker.name,stage,detail)
      await close(id).catch(console.error)
      throw Error(stage+' failed: '+detail)
    }
  }
  async function dispatch(data){
    if(data.action==='open')return open(data)
    if(data.action==='close'){await close(data.id);return {}}
    if(data.action==='status'){
      return Promise.all(data.ids.slice(0,limits.maxTabs).map(async id=>{
        const w=workers.get(id)
        if(!w?.inner)return 'stalled'
        w.time=Date.now()
        try{
          const result=await call(w,{action:'status',ids:[w.inner],clock:!!data.clock})
          return Array.isArray(result)?result[0]:result
        }
        catch{return 'stalled'}
      }))
    }
    if(data.action==='go'){
      const worker=workers.get(data.id)
      if(!worker?.inner || worker.closing)throw Error('Session ended.')
      return call(worker,{action:'go',value:data.value})
    }
    throw Error('Unknown management action.')
  }
  function endpoint(id){
    const worker=workers.get(id)
    if(!worker?.inner || worker.closing)return null
    worker.time=Date.now()
    return {name:worker.address||worker.name,token:worker.token}
  }
  async function cleanup(shutdown=false){
    if(shutdown)stopping=true
    await Promise.all([...workers].map(async ([id,w])=>{
      if(shutdown || w.closing || (!w.volume && Date.now()-w.time>1800000))await close(id).catch(console.error)
    }))
  }
  async function probe(id){
    const w=workers.get(id)
    if(!w?.inner || w.closing)return 'stalled'
    return (await call(w,{action:'status',ids:[w.inner]}))[0]
  }
  return {init,dispatch,cleanup,endpoint,probe,open,volumeName,removeProfile,limits}
}
