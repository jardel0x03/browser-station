import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import vm from 'node:vm'
import {readAsset} from '../src/web/assets.js'

function page(){
  const selector={},events={},error={dataset:{error:'启动桌面失败：VNC 握手未就绪 握手超时'}}
  const document={documentElement:{},querySelector:()=>selector,
    querySelectorAll:key=>key==='[data-error]'?[error]:[],
    addEventListener(name,cb){events[name]=cb},dispatchEvent(){}}
  const ctx={document,Event}
  vm.runInNewContext(readAsset('i18n.js').toString(),ctx)
  return {locale:ctx.StationLocale,events,error,switchTo(code){selector.value=code;selector.onchange()}}
}

test('all HTML translation keys, attributes and script prompts have three translations',()=>{
  const {locale,switchTo}=page()
  const keys=new Set()
  for(const name of ['login.html','index.html','viewer.html']){
    const html=readAsset(name).toString()
    for(const [,key] of html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g))keys.add(key)
    for(const [,file] of html.matchAll(/(?:href|src)="\/([\w.]+)"/g))assert.ok(readAsset(file).length)
  }
  for(const file of ['app.js','viewer.js','player.js']){
    const source=readAsset(file).toString()
    assert.doesNotMatch(source,/\p{Script=Han}/u)
    for(const [,key] of source.matchAll(/\b(?:t|message|Error)\('([a-zA-Z]+)'/g))keys.add(key)
  }
  assert.ok(keys.size>90)
  for(const lang of ['en','ja','zh-CN']){
    switchTo(lang)
    for(const key of keys){
      assert.notEqual(locale.t(key),key,lang+' missing '+key)
      if(lang==='en')assert.doesNotMatch(locale.t(key),/\p{Script=Han}/u)
    }
  }
})

test('nested worker errors, existing alerts and input validation follow the selected language',()=>{
  const {locale,error,events,switchTo}=page()
  assert.match(error.textContent,/Start desktop failed: VNC handshake is not ready/)
  assert.equal(locale.errorText('启动桌面失败：Firefox 正式版 窗口未就绪'),'Start desktop failed: Firefox Stable window is not ready')
  assert.match(locale.errorText('请先运行 npm run browsers -- chrome 安装浏览器'),/^Run npm/)
  const field={tagName:'INPUT',type:'number',id:'shareMinutes',validity:{valid:false},setCustomValidity(text){this.message=text}}
  switchTo('ja')
  assert.match(error.textContent,/ハンドシェイク/)
  events.invalid({target:field})
  assert.match(field.message,/分の整数/)
  events.input({target:field})
  assert.equal(field.message,'')
  switchTo('zh-CN')
  assert.match(error.textContent,/启动桌面失败/)
  assert.equal(locale.errorText('optionsChanged'),'选项已变化，请重新选择')
  switchTo('en')
  assert.equal(locale.errorText('此配置正在使用'),'This profile is in use.')
  assert.equal(locale.errorText('Invalid URL'),'Enter a valid value.')
})

test('English service messages and legacy worker messages use the same translations',()=>{
  const {locale,switchTo}=page()
  for(const lang of ['ja','zh-CN']){
    switchTo(lang)
    for(const [english,legacy] of [
      ['Start desktop failed: VNC handshake is not ready · Handshake timed out.','启动桌面失败：VNC 握手未就绪 握手超时'],
      ['Firefox Stable window is not ready','Firefox 正式版 窗口未就绪'],
      ['Run npm run browsers -- chrome to install the browser.','请先运行 npm run browsers -- chrome 安装浏览器'],
      ['Xvfb exited (1)','Xvfb 已退出 1'],
      ['This profile is in use.','此配置正在使用']
    ]){
      assert.notEqual(locale.errorText(english),english)
      assert.equal(locale.errorText(english),locale.errorText(legacy))
    }
  }
})

test('scripts and server code keep Chinese and Japanese text in translations',()=>{
  for(const dir of ['scripts','src']){
    for(const file of readdirSync(dir,{recursive:true})){
      if(!/\.(js|sh)$/.test(file))continue
      const path=dir+'/'+file
      assert.doesNotMatch(readFileSync(path,'utf8'),/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,path)
    }
  }
})
