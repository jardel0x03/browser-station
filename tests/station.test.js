import test from 'node:test'
import assert from 'node:assert/strict'
import {address,operate} from '../src/browser/session.js'
import {options} from '../src/browser/versions.js'
import {handle} from '../src/server.js'

test('address handling',()=>{
  assert.equal(address(' example.org '),'https://example.org/')
  assert.equal(address('http://localhost:8080/test'),'http://localhost:8080/test')
  assert.throws(()=>address('file:///etc/passwd'))
  assert.throws(()=>address('javascript:alert(1)'))
})
test('build selection',()=>{
  assert.equal(options('firefox','141.0').buildId,'stable_141.0')
  assert.equal(options('chrome','137.0.7151.119').buildId,'137.0.7151.119')
  assert.throws(()=>options('chrome','latest'))
})
test('separate page operations and frame metadata',async()=>{
  function mock(){
    let url='about:blank'
    return {goto:u=>url=u,url:()=>url,title:()=>'Test',screenshot:()=>'jpeg'}
  }
  const a=mock(),b=mock()
  await operate(a,{action:'go',value:'example.org'})
  assert.deepEqual(await operate(a,{action:'frame'}),{url:'https://example.org/',image:'jpeg',title:'Test'})
  assert.equal(b.url(),'about:blank')
})
test('input forwarding',async()=>{
  const calls=[]
  const page={mouse:{click:(...args)=>calls.push(args)},keyboard:{sendCharacter:t=>calls.push(t)}}
  await operate(page,{action:'click',x:20,y:40})
  await operate(page,{action:'text',value:'你好'})
  assert.deepEqual(calls,[[20,40],'你好'])
})
test('index and origin check',async()=>{
  const res={setHeader(){},writeHead(code){this.code=code;return this},end(data){this.data=data}}
  const headers={host:'localhost:3210'}
  await handle({headers,method:'GET',url:'/'},res)
  assert.match(String(res.data),/Browser Station/)
  await handle({headers,method:'POST',url:'/api'},res)
  assert.equal(res.code,403)
})

test('browser choices match deployment',async()=>{
  const res={setHeader(){},end(data){this.body=JSON.parse(data)}}
  let cookie
  const headers={host:'localhost:3210',origin:'http://localhost:3210','content-type':'application/json'}
  await handle({headers,method:'POST',url:'/api',setEncoding(){},async *[Symbol.asyncIterator](){
    yield JSON.stringify({action:'login',user:process.env.ADMIN_USER||'jardel',password:process.env.ADMIN_PASSWORD||'mjardel'})
  }},{setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},end(){}})
  await handle({headers:{...headers,cookie},method:'GET',url:'/versions'},res)
  assert.equal(res.body.localChrome,process.env.STATION_CONTAINER!=='1')
  assert.equal(res.body.chrome.length,2)
  assert.equal(res.body.firefox.length,2)
})

import {health} from '../src/browser/session.js'
test('hidden sessions remain running unless paused or unresponsive',async()=>{
  let calls=0,finish
  const session={instance:{process:()=>null},page:{isClosed:()=>false,evaluate:async()=>1}}
  assert.equal(await health(session),'running')
  assert.equal(await health(session,10,async()=>true),'sleeping')
  session.page.evaluate=()=>new Promise(resolve=>{calls++;finish=resolve})
  assert.equal(await health(session,5),'stalled')
  assert.equal(await health(session,5),'stalled')
  assert.equal(calls,1)
  finish()
  await session.probe
  session.page.evaluate=async()=>1
  assert.equal(await health(session),'running')
  assert.equal(await health(null),'stalled')
})

import {EventEmitter,once} from 'node:events'
import {trackWindows,windowAction} from '../src/browser/session.js'
test('new windows take over frames and input, then restore the opener',async()=>{
  function mockPage(name){
    return Object.assign(new EventEmitter(),{
      isClosed:()=>false,bringToFront:async()=>{},close:async function(){this.emit('close')},
      screenshot:async()=>name,url:()=>name,title:async()=>name,
      mouse:{click:async()=>clicks.push(name)}
    })
  }
  const clicks=[]
  const root=mockPage('root'),instance=new EventEmitter()
  const session={page:root,instance}
  trackWindows(session)
  const frame=()=>windowAction(session,{action:'frame'})
  async function popup(name){
    const page=mockPage(name)
    const activated=once(page,'active')
    page.bringToFront=async()=>page.emit('active')
    instance.emit('targetcreated',{type:()=>'page',page:async()=>page})
    await activated
    return page
  }
  const oldFrame=frame()
  const child=await popup('about:blank')
  assert.deepEqual(await oldFrame,{changed:true})
  child.url=()=>'https://example.org/'
  assert.equal((await frame()).url,'https://example.org/')
  await windowAction(session,{action:'click',revision:0})
  await windowAction(session,{action:'click',revision:1})
  assert.deepEqual(clicks,['about:blank'])
  const nested=await popup('nested')
  assert.equal((await frame()).depth,3)
  await nested.close()
  assert.equal(session.page,child)
  await windowAction(session,{action:'closePopup',revision:session.revision})
  assert.equal((await frame()).image,'root')
})

import {applyChoice} from '../src/browser/session.js'
test('native selection uses index, respects disabled and changed options, emits events once',()=>{
  const events=[]
  const node={isConnected:true,selectedIndex:0,matches:()=>false,
    dispatchEvent:e=>events.push(e.type),
    options:['One','Two','Three'].map((label,i)=>({label,value:'same',matches:()=>i===2}))}
  assert.equal(applyChoice(node,2,node.options[2]),false)
  assert.equal(applyChoice(node,1,node.options[0]),false)
  assert.equal(applyChoice(node,1,node.options[1]),true)
  assert.equal(node.selectedIndex,1)
  assert.equal(applyChoice(node,1,node.options[1]),true)
  assert.deepEqual(events,['input','change'])
})
test('native menu clicks bypass invisible browser popup and reject stale selections',async()=>{
  let disposed=false
  const handle={asElement:()=>handle,dispose:async()=>{disposed=true},
    evaluate:async(fn,index)=>index===undefined?{left:1,top:2,options:[{label:'A'}]}:index===0}
  const page={mainFrame:()=>({evaluateHandle:async()=>handle})}
  const {picker}=await operate(page,{action:'click',x:1,y:2})
  assert.equal(picker.options[0].label,'A')
  const choice={action:'choose',token:picker.token,index:0}
  await operate(page,choice)
  assert.ok(disposed)
  await assert.rejects(operate(page,choice))
})

import {applyInput} from '../src/browser/session.js'
test('native input validates bounds and emits input then change only on changes',()=>{
  const events=[]
  class Input {
    type='date'
    isConnected=true
    matches(){return false}
    cloneNode(){return {get validity(){return {valid:this.value>='2026-01-01'}}}}
    set value(v){this.current=v}
    get value(){return this.current}
    dispatchEvent(e){events.push(e.type)}
  }
  const node=new Input()
  assert.equal(applyInput(node,'date','2025-01-01'),false)
  node.readOnly=true
  assert.equal(applyInput(node,'date','2026-03-01'),false)
  node.readOnly=false
  const inPage=Function('HTMLInputElement','return ('+applyInput.toString()+')')(Input)
  assert.ok(inPage(node,'date','2026-03-01'))
  assert.ok(inPage(node,'date','2026-03-01'))
  assert.deepEqual(events,['input','change'])
})
test('page dialogs interrupt blocked screenshots, support cancel and prompt, reject stale replies',async()=>{
  const page=Object.assign(new EventEmitter(),{
    url:()=> 'https://example.org/path',isClosed:()=>false,screenshot:()=>new Promise(()=>{})
  })
  const session={page,instance:new EventEmitter()}
  trackWindows(session)
  const replies=[]
  for(const type of ['alert','confirm','prompt','beforeunload']){
    const blocked=windowAction(session,{action:'frame'})
    page.emit('dialog',{type:()=>type,message:()=>'message',defaultValue:()=>'example',
      accept:async v=>replies.push(v),dismiss:async()=>replies.push(false)})
    assert.deepEqual(await blocked,{changed:true})
    const {dialog}=await windowAction(session,{action:'frame'})
    assert.equal(dialog.type,type)
    assert.equal(dialog.source,'https://example.org')
    assert.equal(await health(session),'running')
    const data={action:'answer',revision:0,token:dialog.token,accept:['alert','prompt'].includes(type),
      value:type==='prompt'?'中文':undefined}
    await windowAction(session,data)
    await assert.rejects(windowAction(session,data))
  }
  assert.deepEqual(replies,[undefined,false,'中文',false])
})

import {sameOrigin} from '../src/web/bridge.js'
test('HTTP and desktop accept matching origins on published ports',async()=>{
  for(const host of ['localhost:3210','192.168.1.20:3210','nas.local:8123','[fd00::1]:3210']){
    const headers={host,origin:'http://'+host}
    assert.equal(sameOrigin({headers}),true)
    const res={setHeader(){},writeHead(code){this.code=code;return this},end(data){this.data=data}}
    await handle({headers,method:'GET',url:'/'},res)
    assert.match(String(res.data),/Browser Station/)
    await handle({headers,method:'GET',url:'/versions'},res)
    assert.equal(res.code,401)
  }
  const host='nas.local:8123'
  for(const origin of [undefined,'null','http://nas.local','http://nas.local:3211','http://other.local:8123','https://'+host]){
    assert.equal(sameOrigin({headers:{host,origin}}),false)
  }
  assert.equal(sameOrigin({headers:{host,origin:'https://'+host,'x-forwarded-proto':'https'}}),true)
})

test('LAN login accepts same-origin requests and rejects other origins',async()=>{
  const headers={host:'192.168.1.20:8123',origin:'http://192.168.1.20:8123','content-type':'application/json'}
  const req={headers,method:'POST',url:'/api',setEncoding(){},async *[Symbol.asyncIterator](){
    yield JSON.stringify({action:'login',user:process.env.ADMIN_USER||'jardel',password:process.env.ADMIN_PASSWORD||'mjardel'})
  }}
  const res={setHeader(key){if(key==='Set-Cookie')this.loggedIn=true},writeHead(code){this.code=code;return this},end(){}}
  await handle(req,res)
  assert.ok(res.loggedIn)
  headers.origin='http://192.168.1.20:3211'
  await handle(req,res)
  assert.equal(res.code,403)
})
