import {readAsset} from './web/assets.js'
import {hostSampler} from './docker/resources.js'
import {createWorkspace} from './workspace/workspace.js'
import {createShares,viewerHandler} from './web/share.js'
import {recordingStore} from './media/recordings.js'
import {capture,relay} from './media/media.js'
import {audioReady} from './browser/desktop.js'
import {createAuth,bookmarkStore} from './web/admin.js'
import {configured,createMonitor} from './notifications/notify.js'
import {attachDesktop,sameOrigin} from './web/bridge.js'
import {startDesktop,desktopStatus,stopDesktop,visit} from './browser/desktop.js'
import {createPool} from './docker/containers.js'
import {pathToFileURL} from "node:url"
import http from 'node:http'
import {readFileSync,existsSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {versions,options,labels} from './browser/versions.js'
import {trackWindows,windowAction,health} from './browser/session.js'

const port = Number(process.env.PORT || 3210)
const container = process.env.STATION_CONTAINER === '1'
const worker=process.env.STATION_ROLE==='worker'
const pool=process.env.STATION_ROLE==='manager'?createPool({
  image:process.env.STATION_IMAGE,network:process.env.STATION_NETWORK
}):null
const sampleHost=hostSampler()
let metrics=pool?sampleHost():null
if(pool)setInterval(()=>{metrics=sampleHost()},5000).unref()
let lastContact=Date.now()
const sessions = new Map()
const auth=createAuth()
const books=bookmarkStore(process.env.STATION_DATA||'.station-data')
const recordings=pool?recordingStore((process.env.STATION_DATA||'.station-data')+'/recordings'):null
const live=new Map()
const shares=createShares()
const sharePort=Number(process.env.SHARE_PORT||3211)
const shareOrigin=process.env.SHARE_ORIGIN?new URL(process.env.SHARE_ORIGIN).origin:''
if(shareOrigin && !/^https?:/.test(shareOrigin))throw Error('Invalid SHARE_ORIGIN')
const viewer=worker?null:viewerHandler(shares,pool?{
  stream:(res,entry)=>relay(res,pool.endpoint(entry.tab),'view',entry)
}:{
  async frame(id){
    const s=sessions.get(id)
    if(!s?.page)throw Error('Session ended')
    const result=await windowAction(s,{action:'frame',quality:'normal'})
    return Buffer.from(result.image,'base64')
  }
})
const smtp=!worker && configured()
const alerts=createMonitor(async id=>{
  if(pool)return pool.probe(id)
  return health(sessions.get(id))
})
const workspace=pool?createWorkspace(process.env.STATION_DATA||'.station-data',pool,live,{
  idleMinutes:Number(process.env.AUTO_SLEEP_MINUTES||0),
  stop(id){shares.revoke(id);recordings.stop(id);alerts.remove(id)},
  started({tab,config,name}){
    if(smtp && config.email)alerts.subscribe(tab.id,config.email,name,config.lang)
  },
  protectedTab:id=>live.get(id)?.viewers>0 || !!shares.describe(id).token || recordings.list().some(item=>
    item.tab===id && ['starting','recording'].includes(item.state))
}):null
if(smtp)setInterval(()=>alerts.check(),15000).unref()
const loginPage=readAsset('login.html')

const assets = new Map(['index.html','app.js','style.css','player.js','i18n.js','theme.js'].map((file,i)=>
  [i?'/'+file:'/', [ ['text/html','text/javascript','text/css','text/javascript','text/javascript','text/javascript'][i],readAsset(file) ]]))
async function open({browser,version}) {

  if(sessions.size>=8) throw Error('You can open up to 8 tabs.')
  const id=randomUUID()
  const session={time:Date.now()}
  sessions.set(id,session)
  try {
    const local=!container && browser==='chrome' && version==='local'
    const config=local?null:options(browser,version)
    const {default:puppeteer}=await import('puppeteer-core')
    const executablePath=local?undefined:config.executablePath??(await import('@puppeteer/browsers')).computeExecutablePath(config)
    if(!local && !existsSync(executablePath)) throw Error('Run npm run browsers -- '+browser+' to install the browser.')
    const env={...process.env}
    for(const key of Object.keys(env))if(/^(ADMIN_|SMTP_|STATION_)/.test(key))delete env[key]
    const instance=session.instance=await puppeteer.launch({browser,executablePath,env,
      channel:local?'chrome':undefined,headless:true,defaultViewport:{width:1280,height:800}})
    instance.on('disconnected',()=>{
      sessions.delete(id)
      live.delete(id)
      alerts.remove(id)
      shares.revoke(id)
      if(worker)process.exit(0)
    })
    session.page=(await instance.pages())[0] || await instance.newPage()
    trackWindows(session)
    return {id,version:await instance.version(),revision:0}
  } catch(e) {
    await close(id)
    if(e.code==='ERR_MODULE_NOT_FOUND') throw Error('Run npm install to install dependencies.')
    throw e
  }
}
async function close(id) {
  const session=sessions.get(id)
  sessions.delete(id)
  await session?.instance?.close()
}
setInterval(()=>{
  auth.expire()
  if(workspace)return void workspace.maintain(metrics).catch(console.error)
  for(const [id,last] of live)if(Date.now()-last.time>1800000){live.delete(id);alerts.remove(id);shares.revoke(id)}
  if(worker && Date.now()-lastContact>1800000)stopDesktop()
  for(const [id,s] of sessions) if(Date.now()-s.time>30*60000) close(id).catch(console.error)
},60000).unref()

export async function handle(req,res) {
  const internal=worker && process.env.STATION_TOKEN &&
    req.headers.authorization==='Bearer '+process.env.STATION_TOKEN
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  if(req.url==='/health' && req.method==='GET')return res.end('ok')
  const imageCapture=internal && req.method==='GET' && /^\/capture\/mjpeg\/(low|normal|high)$/.exec(req.url)
  if(imageCapture)return capture(res,imageCapture[1],false,'mjpeg')
  if(internal && req.method==='GET' && /^\/capture\/(low|normal|high|view)$/.test(req.url))
    return capture(res,req.url==='/capture/view'?'normal':req.url.split('/')[2],audioReady && req.url!=='/capture/view')
  if(req.method==='GET' && !['/style.css','/i18n.js','/theme.js'].includes(req.url) && (worker || !auth.get(req))){
    if(req.url==='/' && !worker)return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(loginPage)
    return res.writeHead(401,{'Content-Type':'application/json'}).end('{"error":"Please sign in first."}')
  }
  if(pool && req.method==='GET'){
    const stream=/^\/stream\/([a-f0-9-]{36})\/(?:(mjpeg)\/)?(low|normal|high)$/.exec(req.url)
    if(stream){
      const entry=live.get(stream[1])
      if(entry){
        entry.viewers=(entry.viewers||0)+1
        res.once('close',()=>{entry.viewers--;entry.lastViewed=Date.now()})
      }
      return relay(res,pool.endpoint(stream[1]),stream[3],auth.get(req),stream[2])
    }
    const download=/^\/download\/([a-f0-9-]{36})$/.exec(req.url)
    if(download)return recordings.download(download[1],res)
  }
  if(pool && req.method==='GET' && /^\/novnc\/(core|vendor)\/[a-zA-Z0-9_./-]+\.js$/.test(req.url) && !req.url.includes('..')){
    try {
      const script=readFileSync('/usr/share'+req.url)
      return res.writeHead(200,{'Content-Type':'text/javascript'}).end(script)
    }catch{return res.writeHead(404).end()}
  }
  const asset=assets.get(req.url)
  if(asset && req.method==='GET') return res.writeHead(200,{'Content-Type':asset[0]+'; charset=utf-8'}).end(asset[1])
  res.setHeader('Content-Type','application/json')
  if(req.url==='/versions' && req.method==='GET'){
    const owner=auth.get(req)
    const tabs=[]
    for(const entry of live.values()){
      if(owner && (workspace || entry.owner===owner))tabs.push(entry.tab)
    }
    return res.end(JSON.stringify({...versions,labels,smtp,h264:!!pool,bookmarks:books.list(),localChrome:!container,desktop:!!pool,persistence:!!workspace,tabs}))
  }
  if(req.url!=='/api' || req.method!=='POST' || (worker?!internal:!sameOrigin(req)) ||
    req.headers['content-type']!=='application/json') return res.writeHead(403).end()
  try {
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req) {
      raw+=chunk
      if(raw.length>65536) throw Error('Input is too long.')
    }
    const data=JSON.parse(raw)
    if(!worker){
      if(data.action==='login'){auth.login(req,res,data);return res.end('{}')}
      const owner=auth.get(req)
      if(!owner)return res.writeHead(401).end('{"error":"Please sign in first."}')
      if(data.action==='logout'){auth.logout(req,res);return res.end('{}')}
      if(workspace){
        if(data.action==='resources')return res.end(JSON.stringify({
          metrics,threshold:pool.limits.threshold,maxTabs:pool.limits.maxTabs
        }))
        if(['open','sleep','wake','restart','close','preferences'].includes(data.action))
          return res.end(JSON.stringify(await workspace.action(data)))
        if(['share','notify','record'].includes(data.action) && live.get(data.id)?.tab.lifecycle!=='running')
          throw Error('Tab is not running')
        if(data.action==='status'){
          const ids=data.ids.slice(0,Math.max(live.size,pool.limits.maxTabs))
          const running=ids.filter(id=>live.get(id)?.tab.lifecycle==='running')
          alerts.heartbeat(running,data.broken)
          workspace.heartbeat(running,data.active)
          const states=await pool.dispatch({...data,ids:running})
          const results=new Map(running.map((id,i)=>[id,states[i]]))
          return res.end(JSON.stringify(ids.map(id=>{
            const tab=live.get(id)?.tab
            const result=results.get(id)
            const lifecycle=tab?.lifecycle||'closed'
            const state=result?.state||result||({sleeping:'sleeping',starting:'starting',stopping:'starting'}[lifecycle]||'stalled')
            return {...(result?.state?result:{}),state,lifecycle,version:tab?.version,problem:tab?.problem}
          })))
        }
      }
      if(['share','shareInfo','revokeShare'].includes(data.action)){
        if(!live.has(data.id))throw Error('Tab closed.')
        if(data.action==='share')shares.create(data.id,data.minutes)
        if(data.action==='revokeShare')shares.revoke(data.id)
        const viewerUrl=new URL(req.headers.origin)
        viewerUrl.port=String(sharePort)
        const origin=shareOrigin||viewerUrl.origin
        return res.end(JSON.stringify({origin,...shares.describe(data.id)}))
      }
      if(recordings){
        if(data.action==='records')return res.end(JSON.stringify(recordings.list()))
        if(data.action==='record'){
          const entry=live.get(data.id)
          if(!entry)throw Error('Tab closed.')
          return res.end(JSON.stringify(await recordings.start(data.id,pool.endpoint(data.id),entry.name)))
        }
        if(data.action==='stopRecord')return res.end(JSON.stringify(recordings.stop(data.id)||{}))
        if(data.action==='deleteRecord'){recordings.remove(data.recordId);return res.end('{}')}
      }
      if(data.action==='bookmark')return res.end(JSON.stringify(books.save(data)))
      if(data.action==='notify'){
        if(!smtp || !live.has(data.id))throw Error('Email is unavailable or the session has ended.')
        alerts.subscribe(data.id,data.email,live.get(data.id).name,data.lang)
        if(workspace)workspace.configure(live.get(data.id),{email:data.email,lang:data.lang})
        else live.get(data.id).tab.email=data.email
        return res.end('{}')
      }
      if(data.action==='status'){
        alerts.heartbeat(data.ids,data.broken)
        for(const id of data.ids)if(live.has(id))live.get(id).time=Date.now()
      }
      if(data.action==='close'){shares.revoke(data.id);recordings?.stop(data.id);alerts.remove(data.id);live.delete(data.id)}
      if(data.action==='open'){
        const result=await open(data)
        const tab={id:result.id,version:result.version,revision:result.revision,
          profile:data.profile||'',customTitle:typeof data.customTitle==='string'?data.customTitle.trim():''}
        live.set(result.id,{owner,tab,name:result.version+' · '+(tab.profile||result.id.slice(0,8)),time:Date.now()})
        return res.end(JSON.stringify(result))
      }
      if(pool)return res.end(JSON.stringify(await pool.dispatch(data)))
    }
    if(worker){
      lastContact=Date.now()
      if(data.action==='ready')return res.end('{}')
      if(data.action==='open')return res.end(JSON.stringify(await startDesktop(data.browser,data.version,data.restore)))
      if(data.action==='go'){await visit(data.value);return res.end('{}')}
      if(data.action==='status'){
        const state=await desktopStatus()
        const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
        return res.end(JSON.stringify(data.clock?{state,zone,now:Date.now()}:[state]))
      }
      throw Error('Unknown desktop action.')
    }

    if(data.action==='close') {await close(data.id); return res.end('{}')}
    if(data.action==='status') {
      const states=await Promise.all(data.ids.slice(0,8).map(id=>{
        const s=sessions.get(id)
        if(s) s.time=Date.now()
        return health(s)
      }))
      return res.end(JSON.stringify(states))
    }
    const session=sessions.get(data.id)
    if(!session?.page) throw Error('Session ended. Open a new tab.')
    session.time=Date.now()
    res.end(JSON.stringify(await windowAction(session,data)))
  } catch(e) {res.writeHead(400).end(JSON.stringify({error:e.message.slice(0,300)}))}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  if(pool){await pool.init();void workspace.restore().catch(console.error)}
  const server=http.createServer(handle)
  if(viewer)http.createServer(viewer).listen(sharePort,container?'0.0.0.0':'127.0.0.1')
  if(pool || worker)attachDesktop(server,pool,process.env.STATION_TOKEN,auth)
  if(worker)process.once('SIGTERM',stopDesktop)
  if(pool){
    let stopping=false
    async function shutdown(){
      if(stopping)return
      stopping=true
      server.close()
      await Promise.all([recordings.finish(),pool.cleanup(true)])
      process.exit(0)
    }
    process.once('SIGINT',shutdown)
    process.once('SIGTERM',shutdown)
  }
  server.listen(port,container?'0.0.0.0':'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
}
