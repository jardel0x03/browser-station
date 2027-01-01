export function address(input) {
  const value = input.trim()
  if (!value) throw Error('Enter a URL.')
  const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : 'https://'+value)
  if (!['https:', 'http:'].includes(url.protocol)) throw Error('Only HTTP and HTTPS are supported.')
  return url.href
}

export async function operate(page, data) {
  const {action, x, y, key, value} = data
  const nav = {waitUntil:'domcontentloaded',timeout:20000}
  switch(action) {
    case 'go': await page.goto(address(value),nav); break
    case 'back': await page.goBack(nav); break
    case 'forward': await page.goForward(nav); break
    case 'reload': await page.reload(nav); break
    case 'choose': await choose(page,data); break
    case 'click': {
      const result=page.mainFrame && await openPicker(page,x,y)
      if(result)return result
      await page.mouse.click(x,y)
      break
    }
    case 'wheel':
      await page.mouse.move(x,y)
      await page.mouse.wheel({deltaY:data.dy,deltaX:data.dx})
      break
    case 'key': await page.keyboard.press(key); break
    case 'text': await page.keyboard.sendCharacter(value); break
    case 'frame': {
      const image = await page.screenshot({type:'jpeg', quality:({low:32,high:90})[data.quality]||68,encoding:'base64'})
      return {image,url:page.url(),title:await page.title()}
    }
    default: throw Error('Unknown action.')
  }
  return {}
}

import {readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

async function paused(pid) {
  if (!pid) return false
  if (process.platform==='linux') {
    const status=await readFile('/proc/'+pid+'/status','utf8')
    return /^State:\s+[Tt]/m.test(status)
  }
  if (process.platform==='darwin') {
    const {stdout}=await promisify(execFile)('/bin/ps',['-o','state=','-p',String(pid)])
    return stdout.trim().startsWith('T')
  }
  return false
}

// Keep at most one outstanding renderer check per browser.
export async function health(session,timeout=3000,isPaused=paused) {
  if (!session?.page || session.page.isClosed()) return 'stalled'
  let timer
  try {
    if (dialogs.has(session.page)) return 'running'
    if (await isPaused(session.instance.process()?.pid)) return 'sleeping'
    session.probe ??= session.page.evaluate(()=>1)
      .then(()=> 'running',()=> 'stalled')
      .finally(()=>{session.probe=null})
    return await Promise.race([session.probe,new Promise(resolve=>{
      timer=setTimeout(()=>resolve('stalled'),timeout)
    })])
  } catch {return 'stalled'}
  finally {clearTimeout(timer)}
}

// Each browser has its own window stack. Browser events also cover noopener links.
export function trackWindows(session) {
  const {instance,page:root}=session
  const windows=[root]
  session.windows=windows
  session.revision=0
  function activate() {
    session.interrupt?.()
    session.page=windows.at(-1)
    session.revision++
    session.frame=null
    session.probe=null
    session.page?.bringToFront().catch(()=>{})
  }
  function watch(page) {
    page.on('dialog',dialog=>{
      const info={token:randomUUID(),type:dialog.type(),message:dialog.message(),
        value:dialog.defaultValue(),source:URL.parse(page.url())?.origin||''}
      dialogs.set(page,{dialog,info})
      if(page===session.page)session.interrupt?.()
    })
    page.once('close',()=>{
      const index=windows.indexOf(page)
      if(index<0)return
      windows.splice(index,1)
      if(!windows.length) {
        instance.close().catch(()=>{})
      } else if(session.page===page) activate()
      else session.revision++
    })
  }
  watch(root)
  instance.on('targetcreated',async target=>{
    if(target.type()!=='page')return
    try {
      const page=await target.page()
      if(!page || page.isClosed() || windows.includes(page))return
      windows.push(page)
      watch(page)
      activate()
    } catch(error) {
      if(instance.connected) console.warn('Could not open a new window',error.message)
    }
  })
}

const dialogs=new WeakMap()
export async function windowAction(session,data) {
  const {page,revision}=session
  const pending=dialogs.get(page)
  if(data.action==='answer'){
    if(!pending || pending.info.token!==data.token || data.revision!==revision)
      throw Error('The dialog has closed.')
    if(data.accept===true) await pending.dialog.accept(data.value)
    else await pending.dialog.dismiss()
    if(dialogs.get(page)===pending)dialogs.delete(page)
    return {}
  }
  if(data.action==='frame') {
    if(pending)return {dialog:pending.info,revision,depth:session.windows.length}
    if(!session.frame){
      // A modal dialog can block the renderer and the original screenshot.
      const interrupted=new Promise(resolve=>{session.interrupt=()=>resolve(null)})
      const frame=Promise.race([operate(page,data),interrupted]).finally(()=>{
        if(session.frame===frame)session.frame=null
      })
      session.frame=frame
    }
    try {
      const result=await session.frame
      if(!result)return {changed:true}
      if(session.revision===revision)return {...result,revision,depth:session.windows.length}
    } catch(error) {
      if(session.revision===revision)throw error
    }
    return {changed:true}
  }
  if(data.revision!==undefined && data.revision!==revision)return {changed:true}
  if(data.action==='closePopup'){
    if(session.windows.length>1)await page.close()
    return {}
  }
  return operate(page,data)
}

import {randomUUID} from 'node:crypto'
const pickers=new WeakMap()

// The browser's native popup lives outside the screenshot surface.
async function openPicker(page,x,y) {
  const previous=pickers.get(page)
  pickers.delete(page)
  await previous?.handle.dispose().catch(()=>{})
  let frame=page.mainFrame(),left=0,top=0
  while(frame){
    const handle=await frame.evaluateHandle((x,y)=>{
      let node=document.elementFromPoint(x,y)
      while(node?.shadowRoot){
        const inner=node.shadowRoot.elementFromPoint(x,y)
        if(!inner || inner===node)break
        node=inner
      }
      if(node instanceof HTMLIFrameElement)return node
      if(node instanceof HTMLLabelElement)node=node.control
      if(node instanceof HTMLInputElement && !node.readOnly && !node.matches(':disabled')){
        if(['date','datetime-local','time','week','month','color'].includes(node.type) ||
          (node.list && ['text','search','tel','url','email','number'].includes(node.type)))return node
      }
      return node instanceof HTMLSelectElement && !node.multiple && node.size<=1 &&
        !node.matches(':disabled') ? node : null
    },x-left,y-top)
    try {
      if(!handle.asElement())return
      const info=await handle.evaluate(node=>{
        const {left,top,width,height}=node.getBoundingClientRect()
        if(node instanceof HTMLIFrameElement)
          return {iframe:true,left:left+node.clientLeft,top:top+node.clientTop}
        node.focus({preventScroll:true})
        if(node instanceof HTMLInputElement){
          return {left,top,width,height,kind:node.type,value:node.value,min:node.min,max:node.max,
            step:node.step,required:node.required,suggestions:Array.from(node.list?.options||[])
              .filter(o=>!o.disabled && !o.hidden).map(o=>({value:o.value,label:o.label}))}
        }
        return {left,top,width,height,index:node.selectedIndex,
          options:Array.from(node.options,o=>({
            label:o.label,value:o.value,disabled:o.matches(':disabled'),hidden:o.hidden||o.parentElement.hidden,
            group:o.parentElement.tagName==='OPTGROUP'?o.parentElement.label:''
          }))}
      })
      if(info.iframe){
        frame=await handle.asElement().contentFrame()
        left+=info.left
        top+=info.top
        continue
      }
      const token=randomUUID()
      pickers.set(page,{token,handle,kind:info.kind,options:info.options})
      return {picker:{...info,token,left:left+info.left,top:top+info.top}}
    } finally {
      if(pickers.get(page)?.handle!==handle)await handle.dispose().catch(()=>{})
    }
  }
}

export function applyChoice(node,index,expected){
  const option=node.options[index]
  if(!node.isConnected || node.matches(':disabled') || !option || option.matches(':disabled') ||
     option.value!==expected.value || option.label!==expected.label)return false
  if(node.selectedIndex!==index){
    node.selectedIndex=index
    node.dispatchEvent(new Event('input',{bubbles:true,composed:true}))
    node.dispatchEvent(new Event('change',{bubbles:true}))
  }
  return true
}

export function applyInput(node,kind,value){
  if(!node.isConnected || node.type!==kind || node.readOnly || node.matches(':disabled'))return false
  const check=node.cloneNode(false)
  check.value=value
  if(check.value!==value || !check.validity.valid)return false
  if(node.value!==value){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value)
    node.dispatchEvent(new Event('input',{bubbles:true,composed:true}))
    node.dispatchEvent(new Event('change',{bubbles:true}))
  }
  return true
}

async function choose(page,{token,index,value}){
  const picker=pickers.get(page)
  if(!picker || picker.token!==token || (!picker.kind && (!Number.isInteger(index) || !picker.options[index])))
    throw Error('Open the dropdown again.')
  pickers.delete(page)
  try {
    if(picker.kind){
      if(typeof value!=='string' || !await picker.handle.evaluate(applyInput,picker.kind,value))
        throw Error('Invalid input or changed control. Please try again.')
      return
    }
    if(!await picker.handle.evaluate(applyChoice,index,picker.options[index]))
      throw Error('The options changed. Please select again.')
  } finally {await picker.handle.dispose().catch(()=>{})}
}
