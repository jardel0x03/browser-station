import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createAuth,bookmarkStore} from '../src/web/admin.js'
import {createMonitor,configured,validEmail} from '../src/notifications/notify.js'
import {handle} from '../src/server.js'
import {EventEmitter} from 'node:events'
import {attachDesktop} from '../src/web/bridge.js'

test('login uses configured credentials and revokes active connections on logout',()=>{
  const auth=createAuth({ADMIN_USER:'custom',ADMIN_PASSWORD:'test'})
  const req={headers:{}}
  const res={setHeader(name,value){this.value=value}}
  assert.throws(()=>auth.login(req,res,{user:'jardel',password:'mjardel'}))
  auth.login(req,res,{user:'custom',password:'test'})
  assert.match(res.value,/HttpOnly; SameSite=Strict/)
  req.headers.cookie=res.value.split(';')[0]
  let destroyed=false
  auth.get(req).sockets.add({destroy(){destroyed=true}})
  auth.logout(req,res)
  assert.ok(destroyed)
  assert.equal(auth.get(req),undefined)
})
test('unauthenticated users cannot access data, manager calls, desktop or audio',async()=>{
  const headers={host:'localhost:3210',origin:'http://localhost:3210','content-type':'application/json'}
  for(const path of ['/versions','/api','/app.js']){
    const res={setHeader(){},writeHead(code){this.code=code;return this},end(){}}
    await handle({headers,url:path,method:path==='/api'?'POST':'GET',setEncoding(){},
      async *[Symbol.asyncIterator](){yield '{"action":"open"}'}},res)
    assert.equal(res.code,401)
  }
  const server=new EventEmitter()
  attachDesktop(server,{},null,createAuth())
  for(const path of ['/desktop/','/audio/']){
    let closed=false
    server.emit('upgrade',{headers,url:path+'a'.repeat(36)},{destroy(){closed=true}})
    assert.ok(closed)
  }
})
test('bookmarks survive reopening, reject unsafe links, and support edit and removal',()=>{
  const dir=mkdtempSync(join(tmpdir(),'station-test-'))
  try{
    const store=bookmarkStore(dir)
    const [a]=store.save({name:'',url:'example.com'})
    assert.equal(a.url,'https://example.com/')
    assert.throws(()=>store.save({name:'bad',url:'file:///etc/passwd'}))
    assert.throws(()=>store.save({name:'bad',url:'https://user:pwd@example.com'}))
    store.save({...a,name:'Edited'})
    assert.equal(bookmarkStore(dir).list()[0].name,'Edited')
    assert.deepEqual(store.save({id:a.id,remove:true}),[])
  }finally{rmSync(dir,{recursive:true,force:true})}
})
test('SMTP availability and one recipient only',()=>{
  assert.equal(configured({}),false)
  assert.equal(configured({SMTP_HOST:'smtp.test',SMTP_USER:'test@example.com',SMTP_PASSWORD:'test'}),true)
  assert.equal(validEmail('test@example.com\nBcc: x@y.com'),false)
  assert.equal(validEmail('a@b.co,x@y.net'),false)
})
test('monitor suppresses transient errors, alerts on sustained failure and ignores closed sessions',async()=>{
  let time=0,state='running'
  const sent=[]
  const m=createMonitor(async()=>state,async msg=>sent.push(msg),()=>time)
  m.subscribe('x','test@example.com','Firefox')
  async function tick(broken){
    time+=15000
    m.heartbeat(['x'],broken)
    await m.check()
  }
  await tick('x');await tick()
  assert.equal(sent.length,0)
  await tick('x');await tick('x');await tick('x')
  assert.equal(sent.length,1)
  await tick()
  time+=300000
  state='stalled'
  await tick();await tick()
  assert.equal(sent.length,2)
  m.remove('x')
  await tick();await tick()
  assert.equal(sent.length,2)
})

test('signed-out visitors can load the login translations but not the workspace script',async()=>{
  const res={setHeader(){},writeHead(code){this.code=code;return this},end(value){this.body=String(value)}}
  for(const url of ['/','/i18n.js','/theme.js','/app.js']){
    await handle({headers:{host:'localhost:3210'},method:'GET',url},res)
    assert.equal(res.code,url==='/app.js'?401:200)
    if(url==='/')assert.match(res.body,/src="\/i18n.js"/)
    if(url==='/i18n.js')assert.match(res.body,/StationLocale/)
  }
})
