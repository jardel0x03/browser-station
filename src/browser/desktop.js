import {address} from './session.js'
import {connect} from 'node:net'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,mkdir,rm,appendFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {computeExecutablePath} from '@puppeteer/browsers'
import {options,labels,isChromium} from './versions.js'

const run=promisify(execFile)
const profile='/home/node/profile'
const env={...process.env,DISPLAY:':99',XDG_RUNTIME_DIR:'/home/node/runtime',HOME:'/home/node'}
delete env.STATION_TOKEN
export let audioReady=false
let browserProcess
const children=[]
let stopping=false

let bootFailure,ready=false
function launch(command,args){
  console.log('Starting',command)
  const child=spawn(command,args,{env,stdio:['ignore','inherit','pipe']})
  children.push(child)
  let last=''
  child.stderr.on('data',chunk=>{
    if(!ready)last=(last+chunk.toString()).slice(-1024)
    process.stderr.write(chunk)
  })
  function failed(reason){
    if(stopping || child.killed)return
    if(ready)process.exit(1)
    bootFailure??=Error(command+' '+reason+' '+last.trim().slice(-180))
  }
  child.once('error',error=>failed(error.message))
  child.once('exit',(code,signal)=>failed('exited ('+(signal||code)+')'))
  return child
}

export async function waitFor(stage,probe,timeout){
  const deadline=Date.now()+timeout
  let detail=''
  while(Date.now()<deadline){
    if(bootFailure)throw bootFailure
    try {
      const result=await probe()
      if(result)return result
    } catch(error){detail=error.message.trim().slice(0,120)}
    await delay(150)
  }
  throw bootFailure||Error(stage+' is not ready'+(detail?' · '+detail:''))
}

export function vncReady(dial=connect){
  return new Promise((resolve,reject)=>{
    const socket=dial(5900,'127.0.0.1')
    let banner=''
    socket.setTimeout(2500,()=>socket.destroy(Error('Handshake timed out.')))
    socket.once('error',reject)
    socket.once('close',()=>reject(Error('VNC closed the connection before sending its greeting.')))
    socket.on('data',bytes=>{
      banner+=bytes.toString('ascii')
      if(banner.length>=12){
        if(/^RFB 003\.\d{3}\n/.test(banner))resolve(true)
        else reject(Error('Invalid VNC greeting.'))
        socket.destroy()
      }
    })
  })
}
export async function startControl(start=launch,wait=waitFor){
  // Both servers are private to the worker. Only one may own port 5900.
  const primary=start('x11vnc',['-display',':99','-listen','127.0.0.1','-no6','-nolookup','-rfbport','5900',
    '-forever','-shared','-nopw','-xkb','-nofb'])
  try{
    await wait('VNC handshake',vncReady,6000)
    return {controlServer:'x11vnc'}
  }catch(error){
    if(bootFailure || stopping)throw error
    // Wait for the listener to close before probing the replacement.
    await new Promise((resolve,reject)=>{
      primary.once('exit',resolve)
      if(!primary.kill('SIGKILL'))reject(error)
    })
    start('X0tigervnc',['-display',':99','-localhost','-UseIPv6=0','-rfbport','5900',
      '-SecurityTypes','None','-AlwaysShared','-FrameRate','1'])
    try{
      await wait('VNC handshake',vncReady,6000)
    }catch(fallback){
      throw Error('x11vnc: '+error.message+'; TigerVNC: '+fallback.message)
    }
    return {controlServer:'TigerVNC',controlWarning:error.message}
  }
}

const check=(cmd,...args)=>run(cmd,args,{env,timeout:900,killSignal:'SIGKILL'})
export function findWindow(list){
  // One browser per isolated X display. Match managed windows even if WM_CLASS differs.
  return list.split('\n').find(line=>/^0x[0-9a-f]+\s+\d+\s/i.test(line))?.split(/\s+/)[0]
}

let currentBrowser
export function launchArgs(browser,restore=false){
  restore=restore===true
  if(isChromium(browser))return ['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check',
    '--start-maximized',restore?'--restore-last-session':'about:blank']
  return ['-profile',profile,...(restore?[]:['about:blank'])]
}

export async function firefoxRestore(dir){
  const file=dir+'/user.js'
  const pref='user_pref("browser.startup.page", 3);'
  const existing=await readFile(file,'utf8').catch(error=>{
    if(error.code!=='ENOENT')throw error
    return ''
  })
  if(!existing.split(/\r?\n/).includes(pref))await appendFile(file,'\n'+pref+'\n')
}

export async function startDesktop(browser,version,restore=false){
  const config=options(browser,version)
  const executable=config.executablePath??computeExecutablePath(config)
  if(children.length)throw Error('Desktop already started.')
  await mkdir(env.XDG_RUNTIME_DIR,{recursive:true,mode:0o700})
  launch('Xvfb',[':99','-screen','0','1440x900x24','-nolisten','tcp','-noreset'])
  await waitFor('Xvfb',()=>check('xdpyinfo'),3500)
  launch('openbox',['--sm-disable'])
  await waitFor('Openbox',()=>check('wmctrl','-m'),3500)
  await mkdir(profile,{recursive:true})
  // The manager grants exclusive use of each named profile.
  for(const name of ['SingletonLock','SingletonSocket','SingletonCookie','.parentlock','lock'])
    await rm(profile+'/'+name,{force:true})
  // Audio is optional: desktop sessions can start even if PulseAudio is unavailable.
  try{
    await run('pulseaudio',['--start','--exit-idle-time=-1','--load=module-null-sink sink_name=station'],{env,timeout:3000})
    await check('pactl','set-default-sink','station')
    audioReady=true
  }catch(error){console.warn('Audio service is not ready',error.message)}
  currentBrowser={browser,executable}
  if(restore && !isChromium(browser))await firefoxRestore(profile)
  const control=startControl()
  browserProcess=launch(executable,launchArgs(browser,restore))
  const [window,controlInfo]=await Promise.all([
    waitFor(labels[browser]+' window',async()=>{
      const {stdout}=await check('wmctrl','-l')
      return findWindow(stdout)
    },15000),
    control
  ])
  await check('wmctrl','-i','-r',window,'-b','add,maximized_vert,maximized_horz').catch(()=>{})
  if(bootFailure)throw bootFailure
  ready=true
  return {id:'desktop',...controlInfo,version:labels[browser]+' '+version}
}

export async function visit(value){
  if(!ready || !currentBrowser)throw Error('Desktop is not ready yet.')
  const {browser,executable}=currentBrowser
  const url=address(value)
  const args=isChromium(browser)?['--user-data-dir='+profile,url]:['-profile',profile,'-new-tab',url]
  await run(executable,args,{env,timeout:6000})
}

export async function desktopStatus(){
  if(!browserProcess)return 'stalled'
  try {
    const status=await readFile('/proc/'+browserProcess.pid+'/status','utf8')
    if(/^State:\s+[Tt]/m.test(status))return 'sleeping'
    await run('xdotool',['getactivewindow'],{env,timeout:2000})
    return 'running'
  }catch{return 'stalled'}
}

export function stopDesktop(){
  stopping=true
  if(!browserProcess)return process.exit(0)
  browserProcess.once('exit',()=>process.exit(0))
  browserProcess.kill('SIGTERM')
  setTimeout(()=>process.exit(1),5000).unref()
}
