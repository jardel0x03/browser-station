import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const script=readFileSync('public/js/theme.js','utf8')
function page(storage){
  const root={dataset:{}},selector={},events={}
  const addEventListener=(key,handler)=>{events[key]=handler}
  vm.runInNewContext(script,{localStorage:storage,window:{addEventListener},
    document:{documentElement:root,addEventListener,querySelector:()=>selector}})
  const initial=root.dataset.theme
  events.DOMContentLoaded()
  return {root,selector,initial,events}
}

test('themes apply before rendering, persist between pages and sync across tabs',()=>{
  const prefs=new Map([['station.language','ja']])
  const storage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)}
  const login=page(storage)
  assert.equal(login.initial,'purple')
  for(const value of ['contrast','purple','pink','dark']){
    login.selector.value=value
    login.selector.onchange()
    assert.equal(login.root.dataset.theme,value)
    const workspace=page(storage)
    assert.equal(workspace.initial,value)
    assert.equal(workspace.selector.value,value)
    assert.equal(prefs.get('station.language'),'ja')
  }
  login.events.storage({key:'station.theme',newValue:'pink'})
  assert.equal(login.selector.value,'pink')
  login.events.storage({key:'station.theme',newValue:'invalid'})
  assert.equal(login.selector.value,'purple')
  const privatePage=page({getItem(){throw Error()},setItem(){throw Error()}})
  privatePage.selector.value='dark'
  privatePage.selector.onchange()
  assert.equal(privatePage.root.dataset.theme,'dark')
})

test('login and workspace offer the same four translated themes',()=>{
  const translations=readFileSync('public/js/i18n.js','utf8')
  for(const name of ['login','index']){
    const html=readFileSync('public/'+name+'.html','utf8')
    const options=html.match(/<select id="theme"[\s\S]*?<\/select>/)[0]
    const keys=[...options.matchAll(/option value="(.*?)" data-i18n="(.*?)"/g)]
    assert.deepEqual(keys.map(m=>m[1]),['contrast','purple','pink','dark'])
    for(const [,value,key] of keys)assert.ok(translations.includes("'"+key+"':["),value)
  }
})

function luminance(hex){
  const [r,g,b]=hex.match(/../g).map(x=>parseInt(x,16)/255)
    .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b
}
test('text and action colors meet contrast targets in all palettes',()=>{
  const css=readFileSync('public/css/style.css','utf8')
  const palette={}
  for(const [,theme,body] of css.matchAll(/:root(?:\[data-theme=(\w+)\])?\{([^}]+)\}/g)){
    const colors=Object.fromEntries([...body.matchAll(/--([\w-]+):#([a-f0-9]{3,6})[;\n]/g)].map(([,key,hex])=>
      [key,luminance(hex.length===3?hex.replace(/./g,'$&$&'):hex)]))
    palette[theme||'purple']={...palette.purple,...colors}
  }
  assert.equal(Object.keys(palette).length,4)
  for(const [name,colors] of Object.entries(palette)){
    for(const [fg,bg] of [['ink','paper'],['soft','field'],['soft','selected'],['accent','tint'],['on-accent','accent'],['danger','danger-bg'],['on-danger','danger'],['warn','warn-bg']]){
      const ratio=(Math.max(colors[fg],colors[bg])+.05)/(Math.min(colors[fg],colors[bg])+.05)
      assert.ok(ratio>=(name==='contrast'?7:4.5),name+' '+fg+' / '+bg+': '+ratio)
    }
  }
})
