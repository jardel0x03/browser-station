import test from 'node:test'
import assert from 'node:assert/strict'
import {createPool} from '../src/docker/containers.js'

const open={action:'open',browser:'firefox',version:'141.0'}
async function fixture(fail=false){
  const specs=[],removed=[],requests=[]
  const pool=createPool({
    image:'fixed',network:'private',timeZone:'Asia/Shanghai',
    async engine(method,path,spec){
      if(path==='/version')return {ApiVersion:'1.45'}
      if(path.endsWith('/worker2/json'))return {NetworkSettings:{Networks:{private:{IPAddress:'172.18.0.3'}}}}
      if(method==='GET')return [
        {Id:'old',Labels:{'station.browser.network':'private'},Names:['/station-tab-old']},
        {Id:'other',Labels:{'station.browser.network':'other'},Names:['/station-tab-other']},
        {Id:'foreign',Labels:{},Names:['/station-tab-foreign']}
      ]
      if(method==='DELETE'){removed.push(path);return}
      if(spec){specs.push(spec);return {Id:'worker'+specs.length}}
      if(fail)throw Error('start failed')
    },
    async call(worker,data){
      requests.push(data)
      if(data.action==='open')return {id:'inner-'+worker.container,version:data.version,revision:0}
      if(data.action==='status')return ['running']
      return {}
    }
  })
  await pool.init()
  return {pool,specs,removed,requests}
}
test('only approved images, versions and worker parameters can be used',async()=>{
  const {pool,specs,requests,removed}=await fixture()
  await assert.rejects(pool.dispatch({...open,version:'local'}))
  assert.equal(specs.length,0)
  const a=await pool.dispatch({...open,Image:'other',HostConfig:{Privileged:true}})
  const b=await pool.dispatch({...open,browser:'chrome',version:'137.0.7151.119'})
  assert.ok(specs[0].Env.includes('TZ=Asia/Shanghai'))
  assert.equal(specs[0].Image,'fixed')
  assert.equal(specs[0].HostConfig.NetworkMode,'private')
  assert.equal(specs[0].HostConfig.Binds,undefined)
  assert.equal(specs[0].HostConfig.Privileged,undefined)
  assert.equal(specs[0].HostConfig.PortBindings,undefined)
  assert.notEqual(specs[0].Env[1],specs[1].Env[1])
  assert.equal(pool.endpoint(a.id).name,'station-tab-'+a.id)
  assert.equal(pool.endpoint(b.id).name,'172.18.0.3')
  assert.equal(pool.endpoint('unknown'),null)
  await pool.dispatch({action:'close',id:a.id})
  assert.deepEqual(await pool.dispatch({action:'status',ids:[a.id,b.id]}),['stalled','running'])
  await pool.cleanup(true)
  assert.deepEqual(removed.map(p=>p.split('/').pop().split('?')[0]),['old','worker1','worker2'])
})
test('failed startup frees the reserved slot and removes the worker',async()=>{
  const {pool,removed}=await fixture(true)
  await assert.rejects(pool.dispatch(open),/start failed/)
  assert.match(removed.at(-1),/worker1/)
  await pool.cleanup(true)
  assert.equal(removed.length,2)
})

test('named profiles are isolated by version, exclusive and reusable after closing',async()=>{
  const {pool,specs}=await fixture()
  await assert.rejects(pool.dispatch({...open,profile:'../data'}))
  const a=await pool.dispatch({...open,profile:'work'})
  await assert.rejects(pool.dispatch({...open,profile:'work'}))
  await pool.dispatch({...open,profile:'work',version:'140.0'})
  assert.notDeepEqual(specs[0].HostConfig.Mounts,specs[1].HostConfig.Mounts)
  await pool.dispatch({action:'close',id:a.id})
  assert.equal(pool.endpoint(a.id),null)
  await pool.dispatch({...open,profile:'work'})
  assert.deepEqual(specs[0].HostConfig.Mounts,specs[2].HostConfig.Mounts)
  await pool.cleanup(true)
})

import {catalog,options,platformFor} from '../src/browser/versions.js'
test('ARM64 uses installed Chromium and Firefox ESR, AMD64 retains the pinned builds',()=>{
  assert.equal(platformFor('arm64'),'linux/arm64')
  assert.equal(platformFor('x64'),'linux/amd64')
  assert.throws(()=>platformFor('arm'))
  const arm=catalog(true,pkg=>({'chromium':'140.0.0.1','firefox-esr':'140.2esr'})[pkg])
  assert.equal(arm.chrome.label,'Chromium')
  assert.equal(options('chrome','140.0.0.1',arm).executablePath,'/usr/bin/chromium')
  assert.equal(options('firefox','140.2esr',arm).executablePath,'/usr/bin/firefox-esr')
  assert.throws(()=>options('chrome','137.0.7151.119',arm))
  assert.equal(options('firefox','141.0',catalog(false)).buildId,'stable_141.0')
})

import {EventEmitter} from 'node:events'
import {findWindow,startControl,vncReady,waitFor} from '../src/browser/desktop.js'
test('desktop startup accepts a managed window regardless of its class',()=>{
  assert.equal(findWindow('0x0000123 -1 host desktop\n0x0000abc  0 host Chromium'),'0x0000abc')
  assert.equal(findWindow(''),undefined)
})
test('VNC startup checks fragmented RFB handshake without starting another process',async()=>{
  function dial(){
    const socket=new EventEmitter()
    socket.setTimeout=()=>{}
    socket.destroy=()=>socket.emit('close')
    queueMicrotask(()=>{
      socket.emit('data',Buffer.from('RFB '))
      socket.emit('data',Buffer.from('003.008\n'))
    })
    return socket
  }
  assert.equal(await vncReady(dial),true)
  await assert.rejects(waitFor('VNC handshake',async()=>false,1),/VNC handshake is not ready/)
})

test('VNC startup reports incomplete and invalid greetings and retries transient failures',async()=>{
  function probe(banner){
    return vncReady(()=>{
      const socket=new EventEmitter()
      socket.setTimeout=()=>{}
      socket.destroy=()=>socket.emit('close')
      queueMicrotask(()=>{
        socket.emit('data',Buffer.from(banner))
        socket.destroy()
      })
      return socket
    })
  }
  await assert.rejects(probe('RFB '),/closed the connection/)
  await assert.rejects(probe('not a greeting'),/Invalid VNC greeting/)
  let attempts=0
  assert.equal(await waitFor('VNC handshake',()=>probe(++attempts===1?'':'RFB 003.008\n'),2000),true)
  assert.equal(attempts,2)
})

import {releaseBrowser} from '../src/browser/versions.js'
import {launchArgs} from '../src/browser/desktop.js'
test('temporary desktops open blank and persistent desktops restore sessions',()=>{
  const release=releaseBrowser('[App]\nVersion=151.0.1\nBuildID=123')
  assert.equal(options('release','151.0.1',{release}).executablePath,'/opt/firefox/firefox')
  assert.throws(()=>releaseBrowser('Version=invalid'))
  assert.equal(launchArgs('release').at(-1),'about:blank')
  assert.ok(!launchArgs('firefox',true).includes('about:blank'))
  assert.ok(launchArgs('google',true).includes('--restore-last-session'))
  assert.equal(launchArgs('release','custom').at(-1),'about:blank')
})

test('VNC fallback waits for the old listener to exit and verifies the new greeting',async()=>{
  const calls=[]
  const start=(name,args)=>{
    calls.push(name)
    if(name==='X0tigervnc')assert.ok(args.includes('-localhost'))
    const child=new EventEmitter()
    child.kill=()=>{
      queueMicrotask(()=>{calls.push('exit');child.emit('exit')})
      return true
    }
    return child
  }
  const timeout=async()=>{throw Error('Handshake timed out.')}
  const primary=await startControl(start,async()=>true)
  assert.equal(primary.controlServer,'x11vnc')
  assert.deepEqual(calls,['x11vnc'])
  calls.length=0
  const backup=await startControl(start,async(stage,probe)=>{
    assert.equal(probe,vncReady)
    calls.push('probe')
    if(calls.length===2)await timeout()
  })
  assert.deepEqual(calls,['x11vnc','probe','exit','X0tigervnc','probe'])
  assert.equal(backup.controlServer,'TigerVNC')
  assert.equal(backup.controlWarning,'Handshake timed out.')
  await assert.rejects(startControl(start,timeout),/x11vnc: Handshake timed out.*TigerVNC: Handshake timed out/)
})
