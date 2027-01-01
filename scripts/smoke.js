import WebSocket from 'ws'
import { versions } from '../src/browser/versions.js'
const origin='http://127.0.0.1:3210'
let cookie=''
async function api(data) {
  const response=await fetch(origin+'/api',{
    method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)
  })
  if(data.action==='login')cookie=response.headers.get('set-cookie')?.split(';')[0]
  const body=await response.json()
  if(!response.ok) throw Error(body.error||response.statusText)
  return body
}
await api({action:'login',user:process.env.ADMIN_USER||'jardel',password:process.env.ADMIN_PASSWORD||'mjardel'})
for(const [browser,list] of Object.entries(versions)){
  for(const version of list){
    let id
    try {
      const session=await api({action:'open',browser,version,temporary:true})
      id=session.id
      await new Promise((resolve,reject)=>{
        const ws=new WebSocket('ws://127.0.0.1:3210/desktop/'+id,{origin,headers:{cookie}})
        const timer=setTimeout(()=>{ws.terminate();reject(Error('Timed out waiting for the VNC handshake.'))},10000)
        let banner=''
        ws.on('error',reject)
        ws.on('close',()=>{clearTimeout(timer);reject(Error('Desktop connection closed.'))})
        ws.on('message',bytes=>{
          banner+=bytes.toString('ascii')
          if(banner.length<12)return
          clearTimeout(timer)
          if(/^RFB 003\.\d{3}\n/.test(banner))resolve()
          else reject(Error('Unexpected VNC response.'))
          ws.close()
        })
      })
      const stream=await fetch(origin+'/stream/'+id+'/low',{headers:{cookie},signal:AbortSignal.timeout(20000)})
      if(!stream.ok)throw Error('Video stream unavailable.')
      const reader=stream.body.getReader()
      let header=Buffer.alloc(0)
      try{
        while(header.length<2048000 && !header.includes('mdat')){
          const {done,value}=await reader.read()
          if(done)break
          header=Buffer.concat([header,value])
        }
        for(const marker of ['ftyp','avcC','mp4a','moof','mdat']){
          if(!header.includes(marker))throw Error('Video stream is missing '+marker)
        }
      }finally{await reader.cancel()}
      console.log('Passed',session.version,'H.264 + AAC')
    } catch(error) {
      console.error(browser,version,error.message)
      process.exitCode=1
    } finally {
      if(id) await api({action:'close',id})
    }
  }
}
await api({action:'logout'})
