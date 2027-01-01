import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'

export function platformFor(arch){
  if(arch==='arm64')return 'linux/arm64'
  if(arch==='x64')return 'linux/amd64'
  throw Error('Unsupported Docker architecture: '+arch)
}

function packageVersion(name){
  return execFileSync('dpkg-query',['-W','-f=${Version}',name],{encoding:'utf8'})
    .trim().replace(/^\d+:/,'').split('-')[0]
}

export function catalog(arm,read=packageVersion){
  if(arm)return {
    chrome:{label:'Chromium',path:'/usr/bin/chromium',versions:[read('chromium')]},
    firefox:{label:'Firefox ESR',path:'/usr/bin/firefox-esr',versions:[read('firefox-esr')]}
  }
  return {
    chrome:{label:'Chrome',versions:['138.0.7204.168','137.0.7151.119']},
    firefox:{label:'Firefox',versions:['141.0','140.0']}
  }
}
const systemArm=process.env.STATION_CONTAINER==='1' && process.platform==='linux' && process.arch==='arm64'
export const browsers=catalog(systemArm)
export function releaseBrowser(ini){
  const version=ini.match(/^Version=(\d+(?:\.\d+)+)\s*$/m)?.[1]
  if(!version)throw Error('Could not detect the Firefox Stable version.')
  return {label:'Firefox Stable',path:'/opt/firefox/firefox',versions:[version]}
}
if(process.env.STATION_FIREFOX_RELEASE==='1'){
  browsers.release=releaseBrowser(readFileSync('/opt/firefox/application.ini','utf8'))
}
export function systemCatalog(arm,read=packageVersion){
  const base=catalog(arm,read)
  const debian=catalog(true,read)
  return {
    google:{label:'Google Chrome',path:'/usr/bin/google-chrome-stable',versions:[read('google-chrome-stable')]},
    ...(arm?base:{chromium:debian.chrome,esr:debian.firefox,
      chrome:{...base.chrome,label:'Chrome for Testing'},firefox:{...base.firefox,label:'Firefox (pinned)'}})
  }
}
export const isChromium=browser=>['chrome','google','chromium'].includes(browser)
if(process.env.STATION_SYSTEM_BROWSERS==='1')Object.assign(browsers,systemCatalog(systemArm))
export const versions=Object.fromEntries(Object.entries(browsers).map(([k,v])=>[k,v.versions]))
export const labels=Object.fromEntries(Object.entries(browsers).map(([k,v])=>[k,v.label]))
export function options(browser,version,available=browsers){
  if(typeof browser!=='string'|| !Object.hasOwn(available,browser) || !available[browser].versions.includes(version))
    throw Error('Unsupported browser version.')
  if(available[browser].path)return {executablePath:available[browser].path}
  return {browser,buildId:browser==='firefox'?'stable_'+version:version,cacheDir:resolve('.browsers')}
}
