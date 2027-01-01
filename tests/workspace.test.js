import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createWorkspace} from '../src/workspace/workspace.js'
import {createPool} from '../src/docker/containers.js'
import {firefoxRestore} from '../src/browser/desktop.js'

const open={action:'open',browser:'firefox',version:'141.0'}
function directory(t){
  const dir=mkdtempSync(join(tmpdir(),'station-tabs-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
async function fixture(dir,idleMinutes=0,limits){
  const specs=[],deleted=[],stopped=[],requests=[],live=new Map(),protectedIds=new Set()
  let active=0,peak=0
  const pool=createPool({
    network:'test_browsers',image:'local',limits,
    async engine(method,path,spec){
      if(path==='/version')return {ApiVersion:'1.45'}
      if(method==='GET')return []
      if(method==='DELETE')deleted.push(path)
      if(spec){specs.push(spec);return {Id:'container'+specs.length}}
    },
    async call(worker,request){
      requests.push(request)
      if(request.action==='status')return ['running']
      if(request.action==='open'){
        peak=Math.max(peak,++active)
        await new Promise(resolve=>setImmediate(resolve))
        active--
        return {id:'desktop',version:'Firefox '+request.version}
      }
    }
  })
  await pool.init()
  const workspace=createWorkspace(dir,pool,live,{
    idleMinutes,stop:id=>stopped.push(id),started(){},protectedTab:id=>protectedIds.has(id)
  })
  await workspace.restore()
  return {...workspace,live,pool,specs,deleted,stopped,requests,protectedIds,peak:()=>peak}
}

test('reload stable tab IDs and volumes before login, excluding temporary tabs',async t=>{
  const dir=directory(t)
  const first=await fixture(dir)
  const a=await first.action({...open,customTitle:'News',streamMode:'mjpeg'})
  assert.match(a.profile,/^auto_/)
  await first.action({action:'preferences',id:a.id,quality:'high',hidden:true})
  const manual=await first.action({...open,profile:'work',autoStart:false})
  const tmp=await first.action({...open,temporary:true,profile:'work'})
  assert.equal(first.specs[2].HostConfig.Mounts.length,0)
  assert.equal(first.requests.filter(r=>r.action==='open')[2].restore,false)
  for(let i=0;i<3;i++)await first.action(open)
  await first.pool.cleanup(true)
  const next=await fixture(dir)
  assert.equal(next.live.size,5)
  assert.equal(next.live.has(tmp.id),false)
  assert.equal(next.live.get(manual.id).tab.lifecycle,'sleeping')
  assert.equal(next.peak(),2)
  assert.equal(next.specs.length,4)
  assert.deepEqual(next.specs[0].HostConfig.Mounts,first.specs[0].HostConfig.Mounts)
  assert.equal(next.requests.find(r=>r.action==='open').restore,true)
  assert.deepEqual(next.live.get(a.id).tab,a)
  assert.ok(next.pool.endpoint(a.id))
  assert.ok(!readFileSync(join(dir,'tabs.json'),'utf8').includes('STATION_TOKEN'))
})

test('sleep, wake, restart and delete keep profile ownership and only purge explicitly',async t=>{
  const dir=directory(t)
  const first=await fixture(dir)
  const {id}=await first.action({...open,profile:'work'})
  await first.action({action:'sleep',id})
  assert.deepEqual(first.stopped,[id])
  const next=await fixture(dir)
  assert.equal(next.specs.length,0)
  await assert.rejects(next.action({...open,profile:'work'}),/profile is in use/)
  await next.action({action:'wake',id})
  const restarting=next.action({action:'restart',id})
  await assert.rejects(next.action({action:'close',id}),/Tab is busy/)
  await restarting
  assert.deepEqual(next.specs[0].HostConfig.Mounts,next.specs[1].HostConfig.Mounts)
  await next.action({action:'close',id})
  assert.ok(!next.deleted.some(p=>p.includes('/volumes/')))
  const b=await next.action({...open,profile:'work'})
  await next.action({action:'close',id:b.id,purge:true,profile:'other'})
  assert.match(next.deleted.at(-1),/volumes\/test_browsers-firefox-141.0-work$/)
  assert.equal((await fixture(dir)).live.size,0)
})

test('idle browser remains running by default, optional sleep exempts sharing and recording',async t=>{
  const dir=directory(t)
  const first=await fixture(dir)
  const {id}=await first.action(open)
  first.live.get(id).time=0
  await first.maintain()
  assert.ok(first.pool.endpoint(id))
  assert.ok(first.requests.some(r=>r.action==='status'))
  await first.pool.cleanup(true)
  const next=await fixture(dir,10)
  next.live.get(id).time=0
  next.protectedIds.add(id)
  await next.maintain()
  assert.equal(next.live.get(id).tab.lifecycle,'running')
  next.protectedIds.clear()
  await next.maintain()
  assert.equal(next.live.get(id).tab.lifecycle,'sleeping')
})

test('missing pinned version does not erase the workspace or block other tabs',async t=>{
  const dir=directory(t)
  const first=await fixture(dir)
  const a=await first.action(open),b=await first.action(open)
  const file=join(dir,'tabs.json')
  const data=JSON.parse(readFileSync(file))
  data.tabs[0].version='unavailable'
  writeFileSync(file,JSON.stringify(data))
  const next=await fixture(dir)
  assert.equal(next.live.get(a.id).tab.lifecycle,'failed')
  assert.equal(next.live.get(b.id).tab.lifecycle,'running')
  assert.equal(next.specs.length,1)
})

test('Firefox session restore preserves existing user preferences and is idempotent',async t=>{
  const dir=directory(t),file=join(dir,'user.js')
  writeFileSync(file,'user_pref("example", true);')
  await firefoxRestore(dir)
  await firefoxRestore(dir)
  const text=readFileSync(file,'utf8')
  assert.match(text,/example/)
  assert.equal(text.match(/browser.startup.page/g).length,1)
})

import {hostSampler,resourceLimits} from '../src/docker/resources.js'

test('apply worker limits and lower the limit without losing saved profiles',async t=>{
  const dir=directory(t)
  const first=await fixture(dir)
  for(let i=0;i<3;i++)await first.action(open)
  assert.equal(first.specs[0].HostConfig.Memory,2*1024**3)
  const limits=resourceLimits({MAX_BROWSER_TABS:'1',BROWSER_CPU_LIMIT:'1.5',BROWSER_MEMORY_LIMIT:'3G',BROWSER_SHM_SIZE:'768MiB'})
  const next=await fixture(dir,0,limits)
  const cfg=next.specs[0].HostConfig
  assert.equal(cfg.NanoCpus,1.5e9)
  assert.equal(cfg.Memory,3*1024**3)
  assert.equal(cfg.ShmSize,768*1024**2)
  assert.equal(next.specs.length,1)
  assert.equal(next.live.size,3)
  await assert.rejects(next.action(open),/tab limit reached/)
  assert.equal([...next.live.values()].filter(e=>e.tab.lifecycle==='sleeping').length,2)
  const more=await fixture(dir,0,resourceLimits({MAX_BROWSER_TABS:10}))
  while(more.live.size<10)await more.action(open)
  assert.equal((await more.pool.dispatch({action:'status',ids:[...more.live.keys()]})).length,10)
})
test('pressure sleeps only one idle persistent tab and respects active, protected and temporary tabs',async t=>{
  const dir=directory(t),ws=await fixture(dir)
  const ids=[]
  for(let i=0;i<5;i++){
    const {id}=await ws.action({...open,temporary:i===2})
    ws.live.get(id).lastViewed=i
    ids.push(id)
  }
  ws.heartbeat(ids,ids[0])
  ws.protectedIds.add(ids[1])
  await ws.maintain({percent:84.9})
  assert.deepEqual(ws.stopped,[])
  await ws.maintain({percent:85})
  assert.deepEqual(ws.stopped,[ids[3]])
  const off=await fixture(dir,0,resourceLimits({MEMORY_SLEEP_THRESHOLD:0}))
  for(const entry of off.live.values())entry.lastViewed=0
  await off.maintain({percent:99})
  assert.deepEqual(off.stopped,[])
})
test('host metrics use available memory and CPU deltas without guest double counting',()=>{
  let cpu='cpu 10 0 20 70 0 0 0 0 5 0'
  const sample=hostSampler(path=>path.endsWith('stat')?cpu:'MemTotal: 1000 kB\nMemAvailable: 150 kB')
  assert.equal(sample().cpu,null)
  cpu='cpu 30 0 30 140 0 0 0 0 15 0'
  assert.deepEqual(sample(),{cpu:30,total:1024000,used:870400,percent:85})
  assert.equal(hostSampler(()=>'')(),null)
  for(const bad of [{MAX_BROWSER_TABS:0},{BROWSER_CPU_LIMIT:'NaN'},{BROWSER_MEMORY_LIMIT:'2x'},{BROWSER_SHM_SIZE:'3g'},{MEMORY_SLEEP_THRESHOLD:101}])
    assert.throws(()=>resourceLimits(bad))
})
