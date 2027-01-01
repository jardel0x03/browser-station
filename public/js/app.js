const {t,errorText,browserName}=StationLocale
function iconLabel(button,key){
  button.title=t(key)
  button.setAttribute('aria-label',button.title)
  button.setAttribute('data-i18n-title',key)
  button.setAttribute('data-i18n-aria-label',key)
}
function localized(el,key){
  el.dataset.i18n=key
  el.textContent=t(key)
}
function showError(el,message){
  el.dataset.error=message
  el.textContent=errorText(message)
}
const $=s=>document.querySelector(s)
const engine=$('#engine'), version=$('#version'), add=$('#add'), nav=$('nav')
const form=$('form'), input=$('main > form > input'), img=$('img'), footer=$('footer')
const tabs=[]
let persistence=false
let active,timer,RFB,connection,reconnect
const desktop=$('#desktop')
const loading=$('#tabLoading')
let loadingTab,viewRevision=0,streamRevision=0
function showLoading(tab,step){
  if(loadingTab && loadingTab!==tab)loadingTab.el.removeAttribute('aria-busy')
  loadingTab=tab
  loading.hidden=!tab
  if(!tab)return
  tab.el.setAttribute('aria-busy','true')
  $('#loadingTitle').textContent=tab.label.textContent
  localized($('#loadingStep'),step)
}
function pendingRestore(){
  if(active)return
  const tab=tabs.find(t=>t.lifecycle==='starting'&&!t.hidden)
  showLoading(tab,'restoreTab')
}
const sound=$('#sound')
let playDesktop,video,stopVideo,videoRetry
const quality=$('#quality'),streamMode=$('#streamMode')
const useImages=()=>streamMode.value==='mjpeg'
let imageStream,soundRequest=0
try{if(localStorage.getItem('station.stream')==='mjpeg')streamMode.value='mjpeg'}catch{}
const sizes={low:'768 × 480',normal:'1152 × 720',high:'1440 × 900'}
function mute(){
  soundRequest++
  if(video)video.muted=true
  if(imageStream)stopSound()
  iconLabel(sound,'unmute')
  sound.classList.remove('enabled')
}
function stopSound(){
  video.onerror=null
  video.pause()
  video.removeAttribute('src')
  video.load()
}
sound.onclick=async()=>{
  if(!video)return
  if(!video.muted)return mute()
  const request=++soundRequest
  if(imageStream){
    video.onerror=()=>{mute();warn(Error('audioFailed'))}
    video.src='/stream/'+active.id+'/audio/normal'
  }
  video.muted=false
  try{
    await video.play()
    if(request!==soundRequest)return
    iconLabel(sound,'mute')
    sound.classList.add('enabled')
  }catch{
    if(request!==soundRequest)return
    mute()
    warn(Error('audioFailed'))
  }
}
function resetStream(){
  streamRevision++
  soundRequest++
  clearTimeout(videoRetry)
  if(video)video.onplaying=null
  stopVideo?.()
  stopVideo=null
}
let footerMode='default'
function setFooter(mode){
  footerMode=mode
  if(!active){
    if(tabs.length && tabs.every(t=>t.lifecycle==='sleeping')){
      footer.textContent=t('allAsleep')
      return
    }
    const failed=tabs.find(t=>t.lifecycle==='failed')
    if(failed){
      footer.textContent=failed.label.textContent+' · '+errorText(failed.problem||'stalled')
      return
    }
    footer.textContent=t(tabs.some(t=>t.lifecycle==='starting')?'starting':tabs.length?'hiddenDesktop':'noBrowsers')
    return
  }
  const name=browserName(active.version)
  if(mode==='stream'){
    const profile=active.profile?t('groupProfile')+' '+active.profile:t('temporary')
    footer.textContent=[name,useImages()?'MJPEG':'H.264',sizes[quality.value||'normal'],profile].join(' · ')
  }else footer.textContent=name+' · '+(mode==='default'?'1280 × 800':t(mode))
}
function stream(tab){
  const audible=video && !video.muted
  resetStream()
  if(!video || !playDesktop || !tab)return
  const level=quality.value||'normal'
  const revision=streamRevision
  showLoading(tab,'firstFrame')
  const current=video
  const images=useImages()
  current.hidden=images
  const ready=()=>{
    if(current!==video || revision!==streamRevision || tab!==active)return
    showLoading(null)
    tab.broken=false
    state(tab,'running')
    setFooter('stream')
  }
  const retry=()=>{
    if(current!==video || revision!==streamRevision || tab!==active)return
    showLoading(tab,images?'imageReconnect':'videoReconnect')
    tab.broken=true
    state(tab,'stalled')
    setFooter(images?'imageReconnect':'videoReconnect')
    clearTimeout(videoRetry)
    videoRetry=setTimeout(()=>{if(tab===active && current===video)stream(tab)},3000)
  }
  if(images){
    const frame=imageStream=document.createElement('img')
    frame.className='stream'
    frame.alt='MJPEG'
    frame.onload=()=>{frame.onload=null;ready()}
    frame.onerror=retry
    desktop.append(frame)
    stopVideo=()=>{
      frame.onload=frame.onerror=null
      frame.removeAttribute('src')
      frame.remove()
      if(!current.muted)mute()
      imageStream=null
    }
    frame.src='/stream/'+tab.id+'/mjpeg/'+level
    current.onplaying=null
    current.muted=true
    if(audible)sound.onclick()
    return
  }
  current.muted=!audible
  if(audible){iconLabel(sound,'mute');sound.classList.add('enabled')}
  current.onplaying=ready
  stopVideo=playDesktop(video,'/stream/'+tab.id+'/'+level,retry)
}
quality.onchange=()=>{
  preferences(active,{quality:quality.value})
  stream(active)
}
streamMode.onchange=()=>{
  preferences(active,{streamMode:streamMode.value})
  try{localStorage.setItem('station.stream',streamMode.value)}catch{}
  stream(active)
  connection?.focus()
}
function display(tab,step='connecting'){
  mute()
  resetStream()
  video=null
  sound.hidden=!tab
  clearTimeout(reconnect)
  const old=connection
  connection=null
  old?.disconnect()
  desktop.replaceChildren()
  desktop.hidden=!tab
  if(!tab)return
  showLoading(tab,step)
  setFooter('connecting')
  const protocol=location.protocol==='https:'?'wss:':'ws:'
  const screen=document.createElement('div')
  desktop.append(screen)
  if(playDesktop){
    video=document.createElement('video')
    video.muted=true
    video.className='stream'
    screen.className='controlSurface'
    desktop.append(video)
  }
  const client=connection=new RFB(screen,protocol+'//'+location.host+'/desktop/'+tab.id)
  client.scaleViewport=true
  client.showDotCursor=true
  client.addEventListener('connect',()=>{
    if(connection!==client)return
    tab.broken=false
    stream(tab)
    client.focus()
  })
  client.addEventListener('disconnect',()=>{
    if(connection!==client)return
    mute()
    resetStream()
    tab.broken=true
    showLoading(tab,'reconnecting')
    setFooter('reconnecting')
    state(tab,'stalled')
    reconnect=setTimeout(()=>{if(active===tab)display(tab)},2500)
  })
}
function warn(e){
  const out=$('output')
  showError(out,e.message)
  out.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>out.hidden=true,6000)
}
async function api(action,data={}){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
    signal:action==='open'?AbortSignal.timeout(75000):['status','frame','resources'].includes(action)?AbortSignal.timeout(6000):undefined,
    body:JSON.stringify({...data,action}),keepalive:action==='close'})
  if(response.status===401){location.replace('/');throw Error('signInAgain')}
  const result=await response.json().catch(()=>{throw Error('requestFailed')})
  if(result.error) throw Error(result.error)
  return result
}
const menu=$('#tabMenu'),hide=$('#hideTab')
const names={starting:'starting',running:'running',sleeping:'sleeping',stalled:'stalled'}
let target,smtpEnabled=false
function state(tab,status){
  tab.el.dataset.state=status
  tab.el.title=[tab.customTitle,browserName(tab.version),t(names[status]||''),tab.problem?errorText(tab.problem):'',tab.hidden?t('hidden'):'',tab.url].filter(Boolean).join(' · ')
  tab.label.setAttribute('aria-label',tab.el.title)
}
function showClock(tab){
  const badge=$('#clockStatus')
  badge.hidden=!tab?.clock
  if(!tab?.clock)return
  badge.textContent=tab.clock.text
  badge.title=tab.clock.detail
  badge.classList.toggle('drift',tab.clock.drift)
}
function clockReading(result,start,end){
  const delta=result.now-(start+end)/2
  const uncertainty=(end-start)/2
  const drift=Math.abs(delta)>5000+uncertainty
  const diff=(delta/1000).toFixed(1)
  return {
    get text(){return result.zone+(drift?' · '+t('clockDrift',diff):'')},
    get detail(){return t('clockDetail',
      new Date(result.now).toLocaleString(StationLocale.lang,{timeZone:result.zone}),diff,Math.ceil(uncertainty))},
    drift
  }
}
async function updateResources(){
  const el=$('#resources')
  try{
    const {metrics:m,threshold,maxTabs}=await api('resources')
    const parts=[t('tabs')+' '+tabs.length+'/'+maxTabs]
    if(m){
      const gib=n=>(n/1024**3).toFixed(1)
      parts.push(t('host')+' CPU '+(m.cpu==null?'…':m.cpu+'%'),
        t('memory')+' '+gib(m.used)+'/'+gib(m.total)+' GiB ('+Math.floor(m.percent)+'%)')
    }
    el.textContent=parts.join(' · ')
    el.classList.toggle('pressure',!!m && threshold>0 && m.percent>=threshold)
    el.hidden=false
  }catch{el.hidden=true}
}
async function monitor(){
  if(persistence)void updateResources()
  const snapshot=tabs.slice(),changes=snapshot.map(t=>t.change)
  if(snapshot.length){
    try{
      const start=Date.now()
      const states=await api('status',{ids:snapshot.map(t=>t.id),clock:!!RFB,active:active?.id||null,broken:active?.broken?active.id:null})
      const end=Date.now()
      snapshot.forEach((t,i)=>{
        const result=states[i]
        if(t.busy||!tabs.includes(t)||t.change!==changes[i])return
        if(result?.lifecycle==='closed')return unmount(t)
        if(result?.lifecycle && result.lifecycle!==t.lifecycle){
          t.lifecycle=result.lifecycle
          t.problem=result.problem
          if(result.version)t.version=result.version
          updateTabTitle(t)
          if(active===t && !running(t))select(available())
          else if(!active && running(t) && !t.hidden)select(t)
          else if(!active){setFooter('default');pendingRestore()}
        }
        t.clock=Number.isFinite(result?.now)?clockReading(result,start,end):null
        state(t,result?.state||result)
      })
    }catch{snapshot.forEach(t=>{t.clock=null;state(t,'stalled')})}
    showClock(active)
  }
  setTimeout(monitor,5000)
}
function dismiss(){menu.hidden=true;target=null}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismiss()})
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()})
window.addEventListener('blur',dismiss)
nav.addEventListener('scroll',dismiss)
function showMenu(e,tab){
  e.preventDefault()
  if(tab.busy||['starting','stopping'].includes(tab.lifecycle))return dismiss()
  target=tab
  const persistent=persistence&&!tab.temporary
  $('#sleepTab').hidden=!persistent
  localized($('#sleepTab'),running(tab)?'sleep':'wake')
  $('#restartTab').hidden=!persistent||!running(tab)
  $('#autoTab').hidden=!persistent
  localized($('#autoTab'),tab.autoStart?'disableAutoStart':'enableAutoStart')
  $('#deleteTab').hidden=!persistent
  hide.hidden=!running(tab)
  $('#shareTab').hidden=!running(tab)
  $('#notify').hidden=!smtpEnabled||!running(tab)
  $('#menuRecord').hidden=!playDesktop||!running(tab)
  localized($('#menuRecord'),isRecording(tab.id)?'stopRecording':'startRecording')
  localized(hide,tab.hidden?'show':'hide')
  $('#notify').textContent=tab.email?t('notify')+' · '+tab.email:t('emailAlerts')
  menu.hidden=false
  menu.style.left=Math.min(e.clientX,innerWidth-menu.offsetWidth)+'px'
  menu.style.top=Math.min(e.clientY,innerHeight-menu.offsetHeight)+'px'
  if(!hide.hidden)hide.focus()
}
hide.onclick=()=>{
  const tab=target
  dismiss()
  if(!tab)return
  if(tab.hidden)return select(tab)
  preferences(tab,{hidden:true})
  tab.el.classList.add('background')
  state(tab,tab.el.dataset.state)
  if(tab===active) select(available())
  else saveLayout()
}
function select(tab){
  viewRevision++
  const switching=active && tab && active!==tab
  showLoading(null)
  if(editor.open)editor.close()
  closePicker()
  if(active!==tab && active)active.broken=false
  active=tab
  updateRecording()
  showClock(tab)
  if(tab){
    if(tab.hidden)preferences(tab,{hidden:false})
    if(tab.quality)quality.value=tab.quality
    if(tab.streamMode)streamMode.value=tab.streamMode
    tab.el.classList.remove('background')
    state(tab,tab.el.dataset.state)
  }
  saveLayout()
  for(const t of tabs) t.el.classList.toggle('active',t===tab)
  $('article').hidden=!!tabs.length
  form.hidden=!!RFB || !tab
  $("#closePopup").hidden=!(tab?.depth>1)
  img.onload=null
  img.hidden=true
  img.removeAttribute('src')
  input.value=tab?.url||''
  setFooter('default')
  if(!tab)pendingRestore()
  const step=switching?'switchTab':'connecting'
  if(RFB){
    tab?.el.scrollIntoView({block:'nearest'})
    display(tab,step)
    return
  }
  if(tab){showLoading(tab,step);tab.el.scrollIntoView({block:'nearest'}); input.focus();input.select()}
}
$('#start').onclick=()=>add.click()
add.onclick=()=>openTab()
function updateTabTitle(tab){
  tab.label.textContent=tab.customTitle||tab.pageTitle||browserName(tab.version)+(tab.profile?' · '+tab.profile:'')
}
async function openTab(){
  if(add.disabled)return
  const browser=engine.value,build=version.value
  add.disabled=true
  add.classList.add('busy')
  add.setAttribute('aria-busy','true')
  iconLabel(add,'starting')
  $('#start').disabled=true
  try{
    const temporary=persistence && $('#startup').value==='temporary'
    const profile=RFB&&!temporary?$('#profile').value.trim():''
    const titleInput=$('#tabTitle'),title=titleInput.value||''
    const tab=await api('open',{browser,version:build,profile,customTitle:title.trim(),temporary,
      autoStart:$('#startup').value!=='manual',quality:quality.value,streamMode:streamMode.value})
    tab.profile??=profile
    tab.customTitle=title.trim()
    if(titleInput.value===title)titleInput.value=''
    mountTab(tab)
    if(!active) select(tab)
    return tab
  } catch(e){
    warn(e.name==='TimeoutError'?Error('startupTimeout'):e)
  }
  finally{add.classList.remove('busy');add.removeAttribute('aria-busy');add.disabled=false;iconLabel(add,'addBrowser');$('#start').disabled=false}
}
async function refresh(){
  const tab=active,revision=viewRevision
  if(tab && !tab.answering && !editor.open && !document.hidden && !tab.fetching && tab.el.dataset.state!=='sleeping'){
    tab.fetching=true
    try{
      const frame=await api('frame',{id:tab.id,quality:quality.value})
      if(tab===active && revision===viewRevision && !frame.changed){
        const switched=frame.revision!==tab.revision
        tab.revision=frame.revision
        tab.depth=frame.depth
        $('#closePopup').hidden=!(tab.depth>1)
        if(switched){closePicker();input.blur()}
        if(frame.dialog){
          showLoading(null)
          closePicker()
          if(editor.open)editor.close()
          edit(frame.dialog,true)
          state(tab,'running')
          return
        }
        if(switched && editor.open)editor.close()
        if(loadingTab===tab){
          img.onload=()=>{
            if(tab===active && revision===viewRevision)showLoading(null)
            img.onload=null
          }
        }
        img.src='data:image/jpeg;base64,'+frame.image
        img.hidden=false
        if(switched) img.focus()
        tab.url=frame.url==='about:blank'?'':frame.url
        if(document.activeElement!==input) input.value=tab.url
        tab.pageTitle=frame.title
        updateTabTitle(tab)
        tab.failed=false
        state(tab,'running')
      }
    }catch(e){
      if(active===tab && revision===viewRevision && !tab.failed){showLoading(null);warn(e);tab.failed=true}
    } finally {tab.fetching=false}
  }
}
const picker=$('#picker')
let pickerRequest=0
function closePicker(){
  pickerRequest++
  picker.hidden=true
}
document.addEventListener('pointerdown',e=>{
  if(!picker.contains(e.target))closePicker()
})
window.addEventListener('resize',closePicker)
window.addEventListener('blur',closePicker)
const editor=$('#editor'), field=$('#field'), editForm=$('#editForm')
const titles={date:'chooseDate',time:'chooseTime','datetime-local':'chooseDateTime',
  color:'chooseColor',month:'chooseMonth',week:'chooseWeek',alert:'pageAlert',
  prompt:'pagePrompt',confirm:'pageConfirm',beforeunload:'leavePage'}
function renderOrigin(){
  const el=$('#origin')
  el.textContent=el.dataset.source?t('currentPage')+' · '+el.dataset.source:''
}
function edit(info,remote=false){
  const tab=active,revision=tab.revision
  const kind=remote?info.type:info.kind
  const hasField=!remote || kind==='prompt'
  localized($('#editorTitle'),titles[kind]||'typeSuggestion')
  $('#origin').dataset.source=info.source||''
  renderOrigin()
  $('#message').textContent=info.message||''
  $('#cancel').hidden=kind==='alert'
  localized($('#confirm'),kind==='beforeunload'?'leave':'ok')
  field.hidden=!hasField
  field.disabled=!hasField
  field.type=remote?'text':kind
  field.min=info.min||''
  field.max=info.max||''
  field.step=info.step||''
  field.required=!!info.required
  field.value=info.value||''
  field.removeAttribute('list')
  const list=$('#suggestions'),choices=$('#choices')
  list.replaceChildren()
  choices.replaceChildren()
  if(info.suggestions?.length){
    field.setAttribute('list','suggestions')
    for(const item of info.suggestions){
      list.append(new Option(item.label,item.value))
      const button=document.createElement('button')
      button.type='button'
      button.textContent=item.label && item.label!==item.value?item.value+' · '+item.label:item.value
      button.onclick=()=>{field.value=item.value;field.focus()}
      choices.append(button)
    }
  }
  function finish(accept){
    const value=field.value
    editor.close()
    if(active!==tab || revision!==tab.revision)return
    img.focus()
    if(remote){
      // A dialog can block the click or navigation currently in the input queue.
      tab.answering=true
      api('answer',{id:tab.id,revision,token:info.token,accept,value:kind==='prompt'?value:undefined})
        .catch(warn).finally(()=>{tab.answering=false})
    }else if(accept)send('choose',{token:info.token,value})
  }
  editForm.onsubmit=e=>{e.preventDefault();finish(true)}
  $('#cancel').onclick=()=>finish(false)
  editor.oncancel=e=>{e.preventDefault();finish(kind==='alert')}
  editor.showModal()
  if(hasField){
    field.focus()
    if(!remote && titles[kind]){
      try{field.showPicker?.()}catch{/* Some browsers require another click. */}
    }
  }else (kind==='alert'?$('#confirm'):$('#cancel')).focus()
}
function showPicker(info){
  if(info.kind)return edit(info)
  picker.replaceChildren()
  let group
  for(const [index,item] of info.options.entries()){
    if(item.hidden)continue
    const option=new Option(item.label,String(index))
    option.disabled=item.disabled
    if(item.group){
      if(group?.label!==item.group){
        group=document.createElement('optgroup')
        group.label=item.group
        picker.append(group)
      }
      group.append(option)
    }else{
      group=null
      picker.append(option)
    }
  }
  if(!picker.options.length)return
  picker.size=Math.min(10,Math.max(2,picker.options.length))
  picker.value=String(info.index)
  const r=img.getBoundingClientRect()
  const x=r.left+info.left*r.width/1280
  const y=r.top+info.top*r.height/800
  const bottom=y+info.height*r.height/800
  const above=y>innerHeight-bottom && innerHeight-bottom<310
  picker.style.maxHeight=Math.max(60,(above?y:innerHeight-bottom)-8)+'px'
  picker.style.minWidth=Math.min(innerWidth-12,Math.max(120,info.width*r.width/1280))+'px'
  picker.hidden=false
  picker.style.left=Math.max(6,Math.min(x,innerWidth-picker.offsetWidth-6))+'px'
  picker.style.top=Math.max(6,above?y-picker.offsetHeight-2:bottom+2)+'px'
  picker.focus({preventScroll:true})
  picker.selectedOptions[0]?.scrollIntoView({block:'nearest'})
  function commit(){
    if(picker.hidden || picker.selectedIndex<0)return
    const index=Number(picker.value)
    if(info.options[index].disabled)return
    closePicker()
    img.focus()
    send('choose',{token:info.token,index})
  }
  let pointer=false
  picker.onpointerdown=()=>{pointer=true}
  picker.onchange=()=>{if(pointer)commit()}
  picker.onclick=e=>{if(e.target.tagName==='OPTION')commit()}
  picker.onkeydown=e=>{
    pointer=false
    if(e.key==='Escape'){e.preventDefault();closePicker();img.focus()}
    if(e.key==='Enter'){e.preventDefault();commit()}
  }
  picker.onblur=closePicker
}
function send(action,data={}){
  const tab=active
  const revision=tab.revision
  const request=++pickerRequest
  tab.queue=(tab.queue||Promise.resolve())
    .then(()=>api(action,{...data,id:tab.id,revision}))
    .then(result=>{
      if(result?.picker && !editor.open && request===pickerRequest && tab===active && revision===tab.revision)
        showPicker(result.picker)
    }).catch(warn)
}
form.onsubmit=e=>{
  e.preventDefault()
  send('go',{value:input.value})
  input.blur()
  img.focus()
}
for(const b of form.querySelectorAll('[data-act]')) b.onclick=()=>send(b.dataset.act)
function point(e){
  const r=img.getBoundingClientRect()
  return {x:Math.floor((e.clientX-r.left)*1280/r.width),y:Math.floor((e.clientY-r.top)*800/r.height)}
}
img.onclick=e=>{img.focus();send('click',point(e))}
img.onwheel=e=>{e.preventDefault();send('wheel',{...point(e),dx:e.deltaX,dy:e.deltaY})}
img.onkeydown=e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return
  e.preventDefault()
  if(e.key.length===1)send('text',{value:e.key})
  else if(!['Shift','CapsLock'].includes(e.key))send('key',{key:e.key})
}
img.onpaste=e=>{e.preventDefault();send('text',{value:e.clipboardData.getData('text')})}
function running(tab){return !tab.lifecycle||tab.lifecycle==='running'}
function available(){return tabs.findLast(t=>running(t)&&!t.busy&&!t.hidden)}
function lifecycleState(tab){
  if(running(tab))return 'running'
  if(tab.lifecycle==='failed')return 'stalled'
  return tab.lifecycle==='sleeping'?'sleeping':'starting'
}
function preferences(tab,patch){
  if(!tab)return
  Object.assign(tab,patch)
  if(persistence)api('preferences',{id:tab.id,...patch}).catch(warn)
}
function unmount(tab){
  const index=tabs.indexOf(tab)
  if(index<0)return
  tabs.splice(index,1)
  tab.el.remove()
  if(active===tab || !active)select(available())
  else saveLayout()
}
async function changeTab(tab,action,purge=false){
  if(!tab || tab.busy)return
  if(['sleep','restart'].includes(action) && !window.confirm(t('stopSharingConfirm')))return
  const wasActive=active===tab
  const revision=action==='wake'?++viewRevision:viewRevision
  tab.busy=true
  tab.change=(tab.change||0)+1
  state(tab,'starting')
  if(wasActive && RFB){display(null);setFooter('tabBusy')}
  if(wasActive || (!active && action==='wake')){
    showLoading(tab,action==='wake'?'wakeTab':action==='restart'?'restartTab':'tabBusy')
  }
  try{
    const result=await api(action,{id:tab.id,purge})
    if(action==='close')return unmount(tab)
    delete tab.problem
    Object.assign(tab,result)
    updateTabTitle(tab)
    state(tab,lifecycleState(tab))
    if((action==='wake' && revision===viewRevision) || (active===tab && running(tab)))select(tab)
    else if(active===tab || (!active && action!=='wake'))select(available())
  }catch(error){
    state(tab,'stalled')
    if(loadingTab===tab)showLoading(null)
    if(active===tab && RFB)display(tab)
    warn(error)
  }finally{
    tab.busy=false
    tab.change++
    if(playDesktop)loadRecords()
  }
}
function menuAction(fn){
  return ()=>{
    const tab=target
    dismiss()
    if(tab)return fn(tab)
  }
}
$('#sleepTab').onclick=menuAction(tab=>changeTab(tab,running(tab)?'sleep':'wake'))
$('#restartTab').onclick=menuAction(tab=>changeTab(tab,'restart'))
$('#autoTab').onclick=menuAction(async tab=>{
  try{
    const result=await api('preferences',{id:tab.id,autoStart:!tab.autoStart})
    tab.autoStart=result.autoStart
  }catch(error){warn(error)}
})
let deleting
function renderDeleteName(tab){
  $('#deleteName').textContent=tab.label.textContent+' · '+browserName(tab.version)
}
function askDelete(tab){
  if(tab.busy)return
  if(!persistence||tab.temporary)return changeTab(tab,'close')
  deleting=tab
  renderDeleteName(tab)
  $('#deleteProfile').value=tab.profile
  $('#purge').checked=false
  $('#deleteDialog').showModal()
}
$('#deleteTab').onclick=menuAction(askDelete)
$('#cancelDelete').onclick=()=>$('#deleteDialog').close()
$('#deleteForm').onsubmit=e=>{
  e.preventDefault()
  $('#deleteDialog').close()
  changeTab(deleting,'close',$('#purge').checked)
}
// Store selection locally. Docker also persists the tab's visibility and stream settings.
function saveLayout(){
  try{
    sessionStorage.setItem('station.layout',JSON.stringify({
      active:active?.id,hidden:tabs.filter(tab=>tab.hidden).map(tab=>tab.id)
    }))
  }catch{}
}
function restoreTabs(items){
  if(!items?.length)return
  let layout
  try{layout=JSON.parse(sessionStorage.getItem('station.layout'))}catch{}
  const hidden=new Set(Array.isArray(layout?.hidden)?layout.hidden:[])
  for(const tab of items){
    tab.hidden??=hidden.has(tab.id)
    mountTab(tab)
  }
  select(tabs.find(tab=>running(tab)&&!tab.hidden && tab.id===layout?.active)||tabs.find(tab=>running(tab)&&!tab.hidden))
}
function mountTab(tab){
  tabs.push(tab)
  const el=tab.el=document.createElement('div')
  const label=tab.label=document.createElement('button')
  el.oncontextmenu=e=>showMenu(e,tab)
  state(tab,lifecycleState(tab))
  updateTabTitle(tab)
  el.classList.toggle('background',!!tab.hidden)
  el.classList.toggle('subscribed',!!tab.email)
  el.onclick=e=>{
    if(e.target===close||tab.busy)return
    if(running(tab)){
      if(tab!==active)select(tab)
      else viewRevision++
    }
    else if(['sleeping','failed'].includes(tab.lifecycle))changeTab(tab,'wake')
  }
  const close=document.createElement('button')
  close.textContent='×'
  tab.close=close
  iconLabel(close,persistence&&!tab.temporary?'delete':'closeTab')
  close.onclick=()=>askDelete(tab)
  el.append(label,close)
  nav.append(el)
}
fetch('/versions').then(r=>{
  if(r.status===401)location.replace('/')
  return r.json()
}).then(async versions=>{
  persistence=!!versions.persistence
  smtpEnabled=!!versions.smtp
  $('#notify').hidden=!smtpEnabled
  $('#startupLabel').hidden=!persistence
  $('#startup').onchange=()=>{$('#profileLabel').hidden=$('#startup').value==='temporary'}
  renderBooks(versions.bookmarks||[])
  if(versions.h264){
    playDesktop=(await import('/player.js')).playDesktop
    $('#streamLabel').hidden=false
    $('#library').hidden=false
    loadRecords()
    setInterval(updateRecording,1000)
  }
  if(versions.labels){
    for(const [key,label] of Object.entries(versions.labels)){
      if(!Array.from(engine.options).some(option=>option.value===key))engine.add(new Option(label,key))
    }
  }
  if(versions.desktop && versions.release?.length){
    engine.value='release'

  }
  if(versions.labels){
    for(const option of engine.options){
      option.dataset.label=versions.labels[option.value]||option.textContent
      option.textContent=t(option.dataset.label)
    }
  }
  if(versions.desktop){
    RFB=(await import('/novnc/core/rfb.js')).default
    $('#profileLabel').hidden=false

  }
  engine.onchange=()=>{
    version.replaceChildren(...versions[engine.value].map(v=>new Option(v,v)))
    if(versions.localChrome && engine.value==='chrome')version.add(new Option(t('localChrome'),'local'),0)
    version.selectedIndex=0
  }
  engine.onchange()
  restoreTabs(versions.tabs)
  add.disabled=false
  $('#start').disabled=false
  if(!RFB)setInterval(refresh,120)
  monitor()
}).catch(warn)

$('#logout').onclick=async()=>{
  try{
    if(!persistence)await Promise.allSettled(tabs.map(t=>api('close',{id:t.id})))
    tabs.length=0
    await api('logout')
    location.replace('/')
  }catch(error){warn(error)}
}

let notifying
$('#notify').onclick=()=>{
  notifying=target
  dismiss()
  if(!notifying)return
  $('#mailTab').textContent=notifying.label.textContent
  $('#recipient').value=notifying.email||''
  showError($('#mailError'),'')
  $('#mailDialog').showModal()
}
$('#mailCancel').onclick=()=>$('#mailDialog').close()
$('#mailForm').onsubmit=async e=>{
  e.preventDefault()
  const tab=notifying,email=$('#recipient').value.trim()
  try{
    await api('notify',{id:tab.id,email,lang:StationLocale.lang})
    tab.email=email
    tab.el.classList.toggle('subscribed',!!email)
    $('#mailDialog').close()
  }catch(error){showError($('#mailError'),error.message)}
}

const bookDialog=$('#bookDialog')
let editing
function editBook(book){
  editing=book?.id
  $('#bookUrl').setCustomValidity?.('')
  $('#bookName').value=book?.name||''
  $('#bookUrl').value=book?.url||(!RFB && active?.url)||''
  localized($('#bookSave'),editing?'saveChanges':'addBookmark')
  showError($('#bookError'),'')
}
$('#bookmarks').onclick=()=>{editBook();bookDialog.showModal()}
$('#bookClose').onclick=()=>bookDialog.close()
async function saveBook(data){
  try{
    renderBooks(await api('bookmark',data))
    editBook()
  }catch(error){showError($('#bookError'),error.message)}
}
$('#bookForm').onsubmit=e=>{
  e.preventDefault()
  saveBook({id:editing,name:$('#bookName').value,url:$('#bookUrl').value})
}
async function visitBook(book){
  const tab=active||await openTab()
  if(!tab)return
  try{
    await api('go',{id:tab.id,value:book.url})
    if(tab===active && !RFB)input.blur()
  }catch(error){warn(error)}
}
let savedBooks=[]
function renderBooks(items){
  savedBooks=items
  const links=$('#links'),list=$('#bookList')
  links.replaceChildren()
  list.replaceChildren()
  for(const book of items){
    const link=document.createElement('button')
    link.textContent=book.name
    link.title=book.url
    link.onclick=()=>visitBook(book)
    links.append(link)
    const row=document.createElement('div')
    row.className='row'
    const edit=document.createElement('button')
    edit.type='button'
    edit.textContent=book.name
    edit.title=book.url
    edit.onclick=()=>editBook(book)
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent=t('delete')
    remove.onclick=()=>{
      if(window.confirm(t('confirmDeleteBookmark',book.name)))saveBook({id:book.id,remove:true})
    }
    row.append(edit,remove)
    list.append(row)
  }
}

let records=[],pollTimer,sequence=0
const pendingRecords=new Set()
const recordingButton=$('#record')
function isRecording(id){
  return records.find(r=>r.tab===id && ['recording','starting'].includes(r.state))
}
function duration(entry){
  const seconds=Math.max(0,Math.floor(((entry.ended||Date.now())-entry.started)/1000))
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function updateRecording(){
  if(!playDesktop)return
  const entry=active&&isRecording(active.id)
  recordingButton.hidden=!active
  recordingButton.disabled=pendingRecords.has(active?.id)
  iconLabel(recordingButton,entry?'stopRecording':recordingButton.disabled?'preparing':'startRecording')
  $('#elapsed').textContent=entry?duration(entry):''
  recordingButton.classList.toggle('recording',!!entry)
  for(const tab of tabs)tab.el.classList.toggle('recording',!!isRecording(tab.id))
  for(const span of document.querySelectorAll('[data-duration]')){
    const item=records.find(r=>r.id===span.dataset.duration)
    if(item)span.textContent=duration(item)
  }
}
async function toggleRecord(tab){
  if(!tab||pendingRecords.has(tab.id))return
  const stop=!!isRecording(tab.id)
  pendingRecords.add(tab.id)
  updateRecording()
  try{
    await api(stop?'stopRecord':'record',{id:tab.id})
    if(stop){
      if(!$('#files').open)$('#files').showModal()
      $('#fileList').textContent=t('merging')
    }
    await loadRecords()
  }catch(error){warn(error)}
  finally{pendingRecords.delete(tab.id);updateRecording()}
}
recordingButton.onclick=()=>toggleRecord(active)
$('#menuRecord').onclick=()=>{const tab=target;dismiss();toggleRecord(tab)}
$('#library').onclick=()=>{$('#files').showModal();loadRecords()}
$('#filesClose').onclick=()=>$('#files').close()
async function loadRecords(){
  const ticket=++sequence
  clearTimeout(pollTimer)
  try{
    const latest=await api('records')
    if(ticket!==sequence)return
    const changed=JSON.stringify(records)!==JSON.stringify(latest)
    records=latest
    if(changed||$('#files').open)renderRecords()
    updateRecording()
  }catch(error){warn(error)}
  finally{
    if(ticket===sequence && (pendingRecords.size || records.some(r=>!['ready','error'].includes(r.state))))
      pollTimer=setTimeout(loadRecords,2000)
  }
}
function renderRecords(){
  const list=$('#fileList')
  list.replaceChildren()
  if(!records.length)list.textContent=t('noRecordings')
  for(const entry of records){
    const card=document.createElement('div')
    const name=document.createElement('b')
    name.textContent=browserName(entry.label)
    const date=document.createElement('small')
    date.textContent=new Date(entry.started).toLocaleString(StationLocale.lang)
    const row=document.createElement('div')
    row.className='row'
    const status=document.createElement('span')
    const action=document.createElement('button')
    row.append(status)
    if(entry.state==='ready'){
      status.textContent=(entry.interrupted?t('interrupted')+' · ':'')+(entry.bytes/1048576).toFixed(1)+' MB'
      const link=document.createElement('a')
      link.href='/download/'+entry.id
      link.textContent=t('downloadMp4')
      link.download=''
      row.append(link)
    }
    if(entry.state==='error')status.textContent=t('recordingFailed')
    if(['ready','error'].includes(entry.state)){
      action.textContent=t('delete')
      action.onclick=async()=>{
        if(!window.confirm(t('confirmDeleteRecording')))return
        try{await api('deleteRecord',{recordId:entry.id});await loadRecords()}
        catch(error){showError(status,error.message)}
      }
      row.append(action)
    }else if(entry.state==='merging')status.textContent=t('merging')
    else{
      status.dataset.duration=entry.id
      status.textContent=duration(entry)
      action.textContent=t('stopRecording')
      action.onclick=()=>toggleRecord({id:entry.tab})
      row.append(action)
    }
    card.append(name,date,row)
    list.append(card)
  }
}

document.addEventListener('languagechange',()=>{
  for(const option of engine.options)if(option.dataset.label)option.textContent=t(option.dataset.label)
  for(const option of version.options)if(option.value==='local')option.textContent=t('localChrome')
  for(const tab of tabs){
    updateTabTitle(tab)
    state(tab,tab.el.dataset.state)
  }
  dismiss()
  showClock(active)
  if(persistence)void updateResources()
  if(editor.open)renderOrigin()
  if($('#mailDialog').open && notifying)$('#mailTab').textContent=notifying.label.textContent
  if($('#deleteDialog').open && deleting)renderDeleteName(deleting)
  if(shareDialog.open && sharing){
    $('#shareName').textContent=sharing.label.textContent
    renderExpiry()
  }
  if(loadingTab)$('#loadingTitle').textContent=loadingTab.label.textContent
  setFooter(footerMode)
  renderBooks(savedBooks)
  updateRecording()
  if($('#files').open)renderRecords()
})
setFooter('default')

const shareDialog=$('#shareDialog'),minutesInput=$('#shareMinutes'),linkInput=$('#shareUrl')
let sharing,expiryTimer,expiresAt
function renderExpiry(){
  $('#expires').textContent=expiresAt?t('expires')+' · '+new Date(expiresAt).toLocaleString(StationLocale.lang):''
}
function displayShare(data){
  clearTimeout(expiryTimer)
  linkInput.value=data.token?data.origin+'/#'+data.token:''
  $('#linkDetails').hidden=!data.token
  expiresAt=data.token?data.expires:null
  renderExpiry()
  localized($('#generate'),data.token?'replaceLink':'createLink')
  localized($('#copyLink'),'copyLink')
  if(data.token){
    minutesInput.value=data.minutes
    expiryTimer=setTimeout(()=>displayShare({}),data.remaining)
  }
}
async function updateShare(action){
  const current=sharing
  if(!current||current.pending)return
  current.pending=true
  showError($('#shareError'),'')
  $('#generate').disabled=$('#revoke').disabled=true
  try{
    const data=await api(action,{id:current.id,minutes:minutesInput.valueAsNumber})
    if(current!==sharing)return
    $('#localOnly').hidden=!['localhost','127.0.0.1','[::1]'].includes(new URL(data.origin).hostname)
    displayShare(data)
  }catch(error){
    if(current===sharing)showError($('#shareError'),error.message)
  }finally{
    current.pending=false
    if(current===sharing)$('#generate').disabled=$('#revoke').disabled=false
  }
}
$('#shareTab').onclick=()=>{
  if(!target)return
  sharing={id:target.id,label:target.label}
  $('#shareName').textContent=target.label.textContent
  dismiss()
  minutesInput.value=10
  $('#localOnly').hidden=true
  displayShare({})
  shareDialog.showModal()
  updateShare('shareInfo')
}
shareDialog.onclose=()=>{sharing=null;displayShare({})}
$('#shareClose').onclick=()=>shareDialog.close()
$('#shareForm').onsubmit=e=>{e.preventDefault();updateShare('share')}
$('#revoke').onclick=()=>updateShare('revokeShare')
$('#copyLink').onclick=async()=>{
  const link=linkInput.value
  linkInput.select()
  try{
    await navigator.clipboard.writeText(link)
    if(linkInput.value===link)localized($('#copyLink'),'copied')
  }catch{
    if(linkInput.value===link)showError($('#shareError'),'copyManually')
  }
}
