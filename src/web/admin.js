import {randomBytes,timingSafeEqual,createHash,randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {address} from '../browser/session.js'

const digest=value=>createHash('sha256').update(value).digest()
const lifetime=12*3600

export function createAuth(env=process.env){
  const expected=digest(JSON.stringify([env.ADMIN_USER||'jardel',env.ADMIN_PASSWORD||'mjardel']))
  const sessions=new Map(),attempts=new Map()
  function revoke(token){
    const entry=sessions.get(token)
    if(!entry)return
    sessions.delete(token)
    for(const socket of entry.sockets)socket.destroy()
  }
  function get(req){
    const token=req.headers.cookie?.match(/(?:^|;\s*)station_sid=([a-f0-9]{64})(?:;|$)/)?.[1]
    if(!token)return
    if(sessions.get(token)?.expires<=Date.now())revoke(token)
    return sessions.get(token)
  }
  function login(req,res,data){
    const ip=req.socket?.remoteAddress||'local'
    const now=Date.now()
    const failures=(attempts.get(ip)||[]).filter(t=>now-t<60000)
    if(failures.length>=8)throw Error('Too many attempts. Try again in a minute.')
    if(!timingSafeEqual(expected,digest(JSON.stringify([data.user,data.password])))){
      attempts.set(ip,[...failures,now])
      throw Error('Incorrect username or password.')
    }
    attempts.delete(ip)
    const token=randomBytes(32).toString('hex')
    sessions.set(token,{token,expires:now+lifetime*1000,sockets:new Set()})
    res.setHeader('Set-Cookie','station_sid='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+lifetime)
  }
  function logout(req,res){
    revoke(get(req)?.token)
    res.setHeader('Set-Cookie','station_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
  }
  function expire(){
    for(const [token,s] of sessions)if(s.expires<=Date.now())revoke(token)
    for(const [ip,failures] of attempts)if(Date.now()-failures.at(-1)>60000)attempts.delete(ip)
  }
  return {get,login,logout,expire}
}

export function bookmarkStore(dir){
  const file=join(dir,'bookmarks.json')
  function list(){
    try{return JSON.parse(readFileSync(file,'utf8'))}
    catch(error){if(error.code==='ENOENT')return [];throw error}
  }
  function save({id,name,url,remove}){
    const items=list()
    const index=items.findIndex(item=>item.id===id)
    if((id||remove) && index<0)throw Error('Bookmark removed. Reload the page.')
    if(remove)items.splice(index,1)
    else{
      if(typeof url!=='string'||url.length>4096||typeof name!=='string'||name.length>60)throw Error('Check the name and URL.')
      const parsed=new URL(address(url))
      if(parsed.username||parsed.password)throw Error('URLs must not contain credentials.')
      const entry={id:id||randomUUID(),name:name.trim()||parsed.hostname,url:parsed.href}
      if(index<0)items.push(entry)
      else items[index]=entry
    }
    mkdirSync(dir,{recursive:true,mode:0o700})
    writeFileSync(file+'.tmp',JSON.stringify(items),{mode:0o600})
    renameSync(file+'.tmp',file)
    return items
  }
  return {list,save}
}
