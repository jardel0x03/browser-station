import {playDesktop} from './player.js'
const video=document.querySelector('video'),image=document.querySelector('img')
const status=document.querySelector('#viewerStatus'),timer=document.querySelector('#remaining')
const {t}=StationLocale
let token,deadline=0,stop,frameUrl,interval,checking=false,started=false
function message(key){
  status.hidden=false
  status.dataset.i18n=key
  status.textContent=t(key)
}
function clear(){
  clearInterval(interval)
  token=null
  stop?.()
  stop=null
  video.hidden=image.hidden=true
  image.removeAttribute('src')
  if(frameUrl)URL.revokeObjectURL(frameUrl)
  timer.textContent=''
}
function end(key='linkExpired'){
  clear()
  message(key)
}
function tick(){
  if(!deadline)return
  const seconds=Math.ceil((deadline-Date.now())/1000)
  if(seconds<=0)return end()
  timer.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .map(value=>String(value).padStart(2,'0')).join(':')
}
function get(path){
  return fetch(path,{headers:{Authorization:'Bearer '+token},credentials:'omit',signal:AbortSignal.timeout(7000)})
}
async function frame(id){
  if(id!==token)return
  try{
    const res=await get('/frame')
    if(id!==token)return
    if(res.status===410)return end()
    if(res.ok){
      const blob=await res.blob()
      if(id!==token)return
      if(frameUrl)URL.revokeObjectURL(frameUrl)
      frameUrl=URL.createObjectURL(blob)
      image.src=frameUrl
      image.hidden=false
      status.hidden=true
    }
  }catch{}
  if(id===token)setTimeout(()=>frame(id),250)
}
async function check(id){
  if(id!==token||checking)return
  checking=true
  try{
    const res=await get('/info')
    if(id!==token)return
    if(res.status===410)return end()
    if(!res.ok)throw Error()
    const info=await res.json()
    if(id!==token)return
    if(!deadline)deadline=Date.now()+info.remaining
    tick()
    if(!token)return
    if(!started){
      started=true
      if(!info.video)return void frame(id)
      video.hidden=false
      video.onplaying=()=>{
        if(id===token){status.hidden=true;video.hidden=false}
      }
      try{
        stop=playDesktop(video,'/live',()=>{
          if(id!==token)return
          stop?.()
          stop=null
          started=false
          video.hidden=true
          message('videoReconnect')
        },id)
      }catch{return end('unsupportedVideo')}
    }
  }catch{
    if(id===token && !started)message('reconnecting')
  }finally{
    checking=false
    if(id===token)setTimeout(()=>check(id),3000)
  }
}
function begin(){
  clear()
  deadline=0
  started=checking=false
  token=location.hash.slice(1)
  if(!/^[a-f0-9]{64}$/.test(token))return end()
  message('connecting')
  interval=setInterval(tick,500)
  check(token)
}
window.addEventListener('hashchange',begin)
window.addEventListener('pagehide',clear)
window.addEventListener('pageshow',event=>{if(event.persisted)begin()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token)tick()})
begin()
