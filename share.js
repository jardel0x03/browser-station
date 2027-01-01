import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'

export function createShares(now=Date.now){
  const byTab=new Map(),byToken=new Map()
  function revoke(tab){
    const entry=byTab.get(tab)
    if(!entry)return
    byTab.delete(tab)
    byToken.delete(entry.token)
    clearTimeout(entry.timer)
    for(const res of entry.sockets)res.destroy()
    entry.sockets.clear()
  }
  function current(tab){
    const entry=byTab.get(tab)
    if(entry && entry.expires<=now()){revoke(tab);return}
    return entry
  }
  function create(tab,minutes=10){
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('有效期必须为 1 到 1440 分钟')
    revoke(tab)
    const token=randomBytes(32).toString('hex')
    const entry={tab,token,minutes,expires:now()+minutes*60000,sockets:new Set()}
    entry.timer=setTimeout(()=>{if(byTab.get(tab)===entry)revoke(tab)},minutes*60000)
    entry.timer.unref()
    byTab.set(tab,entry)
    byToken.set(token,entry)
    return entry
  }
  function lookup(token){
    const entry=byToken.get(token)
    return entry && current(entry.tab)
  }
  function describe(tab){
    const entry=current(tab)
    if(!entry)return {}
    const {token,minutes,expires}=entry
    return {token,minutes,expires,remaining:Math.max(0,expires-now())}
  }
  return {create,revoke,lookup,describe}
}

// No admin routes, session cookies, audio, or WebSocket input on this listener.
export function viewerHandler(shares,{stream,frame}){
  const files=new Map(['viewer.html','viewer.js','style.css','theme.js','i18n.js','player.js'].map(file=>[
    file==='viewer.html'?'/':'/'+file,readFileSync(new URL('./public/'+file,import.meta.url))
  ]))
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; media-src 'self' blob:; img-src 'self' blob:")
    if(req.method!=='GET')return res.writeHead(405).end()
    if(files.has(req.url)){
      const type=req.url==='/'?'text/html':req.url.endsWith('.js')?'text/javascript':'text/css'
      return res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(files.get(req.url))
    }
    const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]
    const entry=shares.lookup(token)
    if(!entry)return res.writeHead(410).end()
    try{
      if(req.url==='/info'){
        return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({
          remaining:shares.describe(entry.tab).remaining??0,video:!!stream
        }))
      }
      if(req.url==='/live' && stream){
        if(entry.sockets.size>=4)return res.writeHead(429).end()
        return await stream(res,entry)
      }
      if(req.url==='/frame' && frame){
        const image=await frame(entry.tab)
        if(!shares.lookup(token))return res.writeHead(410).end()
        return res.writeHead(200,{'Content-Type':'image/jpeg'}).end(image)
      }
      res.writeHead(404).end()
    }catch{if(!res.headersSent)res.writeHead(503).end();else res.destroy()}
  }
}
