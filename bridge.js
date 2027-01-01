import {connect} from 'node:net'
import {WebSocket,WebSocketServer,createWebSocketStream} from 'ws'

// Match the public authority, including any port remapped by Docker.
export function sameOrigin(req){
  const {host,origin}=req.headers
  if(!host || !origin)return false
  const scheme=req.socket?.encrypted || req.headers['x-forwarded-proto']==='https'?'https:':'http:'
  try{
    const url=new URL(scheme+'//'+host)
    return url.host && url.origin===origin && url.href===origin+'/'
  }catch{return false}
}

export function attachDesktop(server,pool,secret,auth){
  const ws=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:4*1024*1024})
  server.on('upgrade',(req,socket,head)=>{
    let target
    if(pool){
      const session=auth.get(req)
      if(!session)return socket.destroy()
      session.sockets.add(socket)
      socket.once('close',()=>session.sockets.delete(socket))
      const match=/^\/desktop\/([a-f0-9-]{36})$/.exec(req.url)
      if(!match || !sameOrigin(req))return socket.destroy()
      target=pool.endpoint(match[1])
      if(!target)return socket.destroy()
    }else if(!secret || req.url!=='/vnc' || req.headers.authorization!=='Bearer '+secret){
      return socket.destroy()
    }
    ws.handleUpgrade(req,socket,head,client=>{
      const local=createWebSocketStream(client)
      const remote=target?createWebSocketStream(new WebSocket('ws://'+target.name+':3210/vnc',{
        headers:{Authorization:'Bearer '+target.token},handshakeTimeout:7000,perMessageDeflate:false
      })):connect(5900,'127.0.0.1')
      const end=()=>{local.destroy();remote.destroy()}
      for(const stream of [local,remote]){
        stream.on('error',end)
        stream.once('close',end)
      }
      local.pipe(remote).pipe(local)
    })
  })
}
