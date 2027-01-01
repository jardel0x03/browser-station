import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

function locale(saved){
  const select={}
  const storage=new Map([['station.language',saved]])
  const context={document:{querySelector:()=>select,querySelectorAll:()=>[],documentElement:{},dispatchEvent(){}},
    Event,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}}
  vm.runInNewContext(readFileSync('public/js/i18n.js','utf8'),context)
  return {lang:context.StationLocale,select,storage}
}
test('language defaults to English and saves Japanese and Chinese without reloading',()=>{
  const {lang,select,storage}=locale()
  assert.equal(lang.t('开始录制'),'Start recording')
  for(const [code,expected] of [['ja','録画を開始'],['zh-CN','开始录制'],['en','Start recording']]){
    select.value=code
    select.onchange()
    assert.equal(lang.t('开始录制'),expected)
    assert.equal(locale(storage.get('station.language')).lang.lang,code)
  }
})
test('opening in background, hiding and restoring tabs',async()=>{
  const elements=new Map()
  function element(){
    return {style:{},children:[],classList:{add(){},remove(){},toggle(){}},dataset:{},
      append(...nodes){this.children.push(...nodes)},querySelectorAll:()=>[],
      setAttribute(){},removeAttribute(){},addEventListener(){},replaceChildren(){},
      showModal(){this.open=true},close(){this.open=false},focus(){},blur(){},select(){},scrollIntoView(){}}
  }
  function $(key){
    if(!elements.has(key))elements.set(key,element())
    return elements.get(key)
  }
  $('#engine').value='chrome'
  let refresh,count=0,frames=0,revision=0,depth=1
  let dialog,reply,choice,shared
  const fetch=async(url,opts)=>({json:async()=>{
    if(url==='/versions')return {chrome:['137']}
    const {action,id}=JSON.parse(opts.body)
    if(['shareInfo','share','revokeShare'].includes(action)){
      shared=JSON.parse(opts.body)
      return {origin:'https://watch.example.com',...(action==='share'?{token:'test',remaining:600000,expires:Date.now()+600000,minutes:10}:{})}
    }
    if(action==='click')return {picker:{kind:'date',token:'date',value:'2026-01-01'}}
    if(action==='choose'){choice=JSON.parse(opts.body);return {}}
    if(action==='answer'){reply=JSON.parse(opts.body);dialog=null;return {}}
    if(action==='frame' && dialog)return {revision,depth,dialog}
    if(action==='open')return {id:++count,version:'Chrome',revision:0}
    if(action==='closePopup'){depth--;revision++}
    if(action==='frame'){frames++;return {revision,depth,image:String(id),url:'about:blank'}}
  }})
  vm.runInNewContext(readFileSync('public/js/app.js','utf8'),{
    StationLocale:locale().lang,document:{querySelector:$,createElement:element,addEventListener(){}},
    window:element(),fetch,Option:class{constructor(label,value){this.dataset={};this.value=value;this.textContent=label}},innerWidth:1000,innerHeight:800,
    URL,clearTimeout,AbortSignal,setInterval:fn=>{refresh=fn},setTimeout(){}
  })
  await new Promise(resolve=>setImmediate(resolve))
  const add=$('#add'),img=$('img')
  $('#tabTitle').value='  直播频道 · 第一组  '
  await add.onclick()
  assert.equal($('#tabTitle').value,'')
  await refresh()
  assert.equal($('#tabLoading').hidden,false)
  img.onload()
  assert.equal($('#tabLoading').hidden,true)
  const original=img.src
  const opening=add.onclick()
  assert.equal(add.disabled,true)
  assert.equal($('#tabLoading').hidden,true)
  assert.equal(img.hidden,false)
  await opening
  await refresh()
  assert.equal(img.src,original)
  const [a,b]=$('nav').children
  assert.equal(a.children[0].textContent,'直播频道 · 第一组')
  assert.match(a.title,/直播频道 · 第一组/)
  assert.equal(b.children[0].textContent,'Chrome')
  function hide(tab){
    tab.oncontextmenu({preventDefault(){}})
    $('#hideTab').onclick()
  }
  b.oncontextmenu({preventDefault(){}})
  $('#shareTab').onclick()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal($('#shareMinutes').value,10)
  $('#shareMinutes').valueAsNumber=10
  $('#shareForm').onsubmit({preventDefault(){}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(shared,{action:'share',id:2,minutes:10})
  assert.equal($('#shareUrl').value,'https://watch.example.com/#test')
  assert.equal(img.src,original)
  await $('#revoke').onclick()
  assert.equal(shared.action,'revokeShare')
  assert.equal($('#shareUrl').value,'')
  $('#shareDialog').onclose()
  hide(b)
  assert.equal(img.hidden,false)
  hide(a)
  assert.equal(img.hidden,true)
  await refresh()
  assert.equal(frames,2)
  b.onclick({target:b})
  await refresh()
  assert.equal(img.hidden,false)
  assert.ok(img.src.endsWith(',2'))
  const button=$('#closePopup')
  assert.equal(button.hidden,true)
  revision++
  depth++
  await refresh()
  assert.equal(button.hidden,false)
  depth--
  revision++
  await refresh()
  assert.equal(button.hidden,true)

  img.getBoundingClientRect=()=>({left:0,top:0,width:1280,height:800})
  img.onclick({clientX:100,clientY:20})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal($('#editor').open,true)
  assert.equal($('#field').type,'date')
  $('#field').value='2026-12-30'
  $('#editForm').onsubmit({preventDefault(){}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(choice.value,'2026-12-30')
  assert.equal(choice.id,2)
  dialog={type:'prompt',token:'prompt',message:'请输入'}
  await refresh()
  assert.equal($('#message').textContent,'请输入')
  $('#field').value='测试'
  $('#editForm').onsubmit({preventDefault(){}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(reply.id,2)
  assert.equal(reply.value,'测试')
  assert.equal(reply.accept,true)
})

test('desktop mode preserves tabs, selection and recording across reloads and stream changes',async()=>{
  const elements=new Map(),clients=[],streams=[],opened=[]
  const element=()=>({style:{},children:[],dataset:{},value:'',
    classList:{add(){},remove(){},toggle(){}},append(...items){this.children.push(...items)},
    setAttribute(){},removeAttribute(){},replaceChildren(){this.children=[]},addEventListener(){},
    showModal(){this.open=true},close(){this.open=false},play(){},pause(){},load(){},remove(){this.removed=true},scrollIntoView(){},focus(){},querySelectorAll:()=>[]})
  const $=key=>{
    if(!elements.has(key))elements.set(key,element())
    return elements.get(key)
  }
  class RFB {
    constructor(screen,url){this.url=url;clients.push(this)}
    focus(){}
    addEventListener(name,cb){if(name==="connect")cb()}
    disconnect(){this.closed=true}
  }
  const actions=[]
  let id=0,record,restoring=false,finishRestore
  const fetch=async(url,init)=>({json:async()=>{
    if(url==='/versions')return {chrome:['137'],release:['151.0'],labels:{release:'Firefox 正式版'},desktop:true,h264:true,persistence:true,
      tabs:restoring?[{id:1,customTitle:'Live',version:'Firefox',lifecycle:'starting'}]:opened.map(({profile,customTitle},index)=>({profile,customTitle,id:index+1,version:'Firefox'}))}
    const request=JSON.parse(init.body)
    if(request.action==='resources')return {maxTabs:10,threshold:85,metrics:{cpu:30,used:2**30,total:2**31,percent:50}}
    actions.push(request)
    if(request.action==='preferences'){
      Object.assign(opened[request.id-1],request)
      return request
    }
    if(request.action==='sleep')return {lifecycle:'sleeping'}
    if(request.action==='wake')return {lifecycle:'running'}
    if(['close','logout'].includes(request.action))return {}
    if(request.action==='status' && restoring)return new Promise(resolve=>{
      finishRestore=()=>resolve([{lifecycle:'running',state:'running'}])
    })
    if(request.action==='status')return request.ids.map(()=>'running')
    if(request.action==='records')return record?[{...record}]:[]
    if(request.action==='record')return record={id:'clip',label:'Demo',tab:request.id,state:'recording',started:Date.now()-75000}
    if(request.action==='stopRecord'){record.state='merging';return record}
    opened.push(JSON.parse(init.body))
    return {id:++id,version:'Firefox'}
  }})
  $('#engine').options=[]
  $('#engine').add=option=>$('#engine').options.push(option)
  $('#engine').value='chrome'
  const script=readFileSync('public/js/app.js','utf8')
    .replace("await import('/player.js')","{playDesktop:fakePlayer}")
    .replace("await import('/novnc/core/rfb.js')","{default:FakeRFB}")
  const language=locale(),listeners={}
  $('#version').options=[]
  const storage=new Map()
  const sessionStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)}
  const load=()=>vm.runInNewContext(script,{
    sessionStorage,StationLocale:language.lang,document:{querySelectorAll:()=>[],querySelector:$,createElement:element,addEventListener(name,fn){listeners[name]=fn}},
    innerWidth:1000,innerHeight:800,window:{...element(),confirm:()=>true},location:{protocol:'http:',host:'localhost:3210',replace(){}},FakeRFB:RFB,
    fakePlayer(video,url){const item={video,url};streams.push(item);return ()=>{item.closed=true}},
    Option:class{constructor(label,value){this.dataset={};this.value=value;this.textContent=label}},fetch,AbortSignal,setTimeout(){},clearTimeout(){},setInterval(fn,ms){assert.equal(ms,1000)}
  })
  load()
  await new Promise(resolve=>setImmediate(resolve))
  $('#tabTitle').value='Live'
  $('#profile').value='stream'
  await $('#add').onclick()
  assert.equal(opened[0].browser,'release')
  assert.equal(opened[0].profile,'stream')
  assert.equal(streams[0].url,'/stream/1/normal')
  assert.equal($('#tabLoading').hidden,false)
  assert.equal($('#loadingTitle').textContent,'Live')
  assert.equal($('#loadingStep').textContent,'Waiting for the first frame…')
  const previousReady=streams[0].video.onplaying
  $('#quality').value='low'
  $('#quality').onchange()
  assert.ok(streams[0].closed)
  assert.equal(streams[1].url,'/stream/1/low')
  previousReady()
  assert.equal($('#tabLoading').hidden,false)
  streams[1].video.onplaying()
  assert.equal($('#tabLoading').hidden,true)
  await $('#sound').onclick()
  assert.equal(streams[1].video.muted,false)
  $('#profile').value=''
  await $('#add').onclick()
  assert.equal(clients.length,1)
  assert.equal($('#tabLoading').hidden,true)
  assert.equal(clients[0].url,'ws://localhost:3210/desktop/1')
  assert.ok(!clients[0].closed)
  await $('#record').onclick()
  assert.match($('#elapsed').textContent,/00:01:15/)
  for(const [code,label] of [['ja','録画を停止'],['zh-CN','停止录制'],['en','Stop recording']]){
    language.select.value=code
    language.select.onchange()
    listeners.languagechange()
    assert.equal($('#record').title,label)
    assert.equal(record.state,'recording')
    assert.equal(clients.length,1)
    assert.ok(!streams[1].closed)
  }
  const mode=$('#streamMode')
  mode.value='mjpeg'
  mode.onchange()
  // Changing the muted preference cannot split an active A/V session.
  assert.ok(!streams[1].closed)
  assert.match($('footer').textContent,/H.264/)
  await $('#sound').onclick()
  assert.ok(streams[1].closed)
  const frame=$('#desktop').children.at(-1)
  assert.equal(frame.src,'/stream/1/mjpeg/low')
  assert.equal(streams[1].video.muted,true)
  assert.equal($('#tabLoading').hidden,false)
  frame.onload()
  assert.equal($('#tabLoading').hidden,true)
  assert.match($('footer').textContent,/MJPEG/)
  $('#quality').value='high'
  $('#quality').onchange()
  assert.ok(frame.removed)
  assert.equal($('#desktop').children.at(-1).src,'/stream/1/mjpeg/high')
  const mutedPreview=$('#desktop').children.at(-1)
  await $('#sound').onclick()
  assert.ok(mutedPreview.removed)
  assert.equal(mode.value,'mjpeg')
  streams[2].video.onplaying()
  assert.match($('footer').textContent,/H.264/)
  mode.value='h264'
  mode.onchange()
  assert.equal(streams[2].url,'/stream/1/high')
  assert.equal(streams[2].video.muted,false)
  assert.equal(clients.length,1)
  assert.equal(record.state,'recording')
  const [first]=$('nav').children
  first.oncontextmenu({preventDefault(){}})
  $('#hideTab').onclick()
  assert.ok(clients[0].closed)
  assert.ok(streams[1].closed)
  assert.match(clients[1].url,/desktop\/2$/)
  const staleReady=streams.at(-1).video.onplaying
  first.onclick({target:first})
  staleReady()
  assert.equal($('#tabLoading').hidden,false)
  assert.equal($('#loadingTitle').textContent,'Live')
  streams.at(-1).video.onplaying()
  assert.equal($('#tabLoading').hidden,true)
  assert.ok(clients[1].closed)
  assert.equal(clients[2].url,clients[0].url)
  first.oncontextmenu({preventDefault(){}})
  $('#hideTab').onclick()
  elements.clear()
  $('#engine').options=[]
  $('#engine').add=option=>$('#engine').options.push(option)
  $('#version').options=[]
  load()
  await new Promise(resolve=>setImmediate(resolve))
  assert.match($('#resources').textContent,/2\/10.*30%.*1.0\/2.0 GiB/)
  assert.equal(opened.length,2)
  assert.equal($('nav').children.length,2)
  const restored=$('nav').children[0]
  assert.equal(restored.children[0].textContent,'Live')
  assert.match(restored.title,/Hidden/i)
  assert.match(clients.at(-1).url,/desktop\/2$/)
  restored.onclick({target:restored})
  assert.equal(clients.at(-1).url,clients[0].url)
  assert.match($('#record').title,/Stop recording/)
  await $('#record').onclick()
  assert.equal($('#files').open,true)
  assert.equal(record.state,'merging')
  assert.match($('#fileList').children.at(-1).children[2].children[0].textContent,/Merging video/)
  record.state='ready'
  record.bytes=12345
  $('#library').onclick()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal($('#fileList').children.at(-1).children[2].children[1].href,'/download/clip')
  restored.oncontextmenu({preventDefault(){}})
  await $('#sleepTab').onclick()
  assert.equal(restored.dataset.state,'sleeping')
  assert.match(clients.at(-1).url,/desktop\/2$/)
  streams.at(-1).video.onplaying()
  restored.oncontextmenu({preventDefault(){}})
  const waking=$('#sleepTab').onclick()
  assert.equal(restored.dataset.state,'starting')
  assert.equal($('#tabLoading').hidden,true)
  await waking
  assert.equal($('#tabLoading').hidden,false)
  streams.at(-1).video.onplaying()
  assert.equal($('#tabLoading').hidden,true)
  assert.equal(restored.dataset.state,'running')
  assert.match(clients.at(-1).url,/desktop\/1$/)
  restored.children[1].onclick()
  assert.equal($('#deleteDialog').open,true)
  assert.equal($('#purge').checked,false)
  assert.equal($('#deleteProfile').value,'stream')
  $('#deleteForm').onsubmit({preventDefault(){}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(restored.removed)
  await $('#logout').onclick()
  assert.deepEqual(actions.filter(item=>item.action==='close'),[{id:1,purge:false,action:'close'}])
  assert.equal(actions.at(-1).action,'logout')

  restoring=true
  elements.clear()
  $('#engine').options=[]
  $('#engine').add=option=>$('#engine').options.push(option)
  $('#version').options=[]
  load()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal($('#loadingStep').textContent,'Restoring browser session…')
  assert.equal($('#tabLoading').hidden,false)
  finishRestore()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal($('#loadingStep').textContent,'Waiting for the first frame…')
  streams.at(-1).video.onplaying()
  assert.equal($('#tabLoading').hidden,true)
})

test('clock warning accounts for request delay and detects positive and negative drift',()=>{
  const script=readFileSync('public/js/app.js','utf8')
  const clock=vm.runInNewContext('('+script.slice(script.indexOf('function clockReading'),script.indexOf('async function updateResources'))+')',{StationLocale:locale().lang,t:locale().lang.t})
  const result=now=>clock({zone:'Asia/Shanghai',now},10000,13000)
  assert.equal(result(11500).text,'Asia/Shanghai')
  assert.equal(result(17500).drift,false)
  assert.equal(result(19500).drift,true)
  assert.equal(result(1000).drift,true)
})
