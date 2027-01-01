// Fragmented MP4 over a single authenticated response. Never discard partial boxes.
export function playDesktop(video,url,onError,token){
  const controller=new AbortController()
  const type='video/mp4; codecs="avc1.4d4028, mp4a.40.2"'
  const Media=window.MediaSource||window.ManagedMediaSource
  let objectURL
  video.playsInline=true
  video.autoplay=true
  video.disableRemotePlayback=true
  const fail=()=>{if(!controller.signal.aborted)onError()}
  video.onerror=fail
  if(Media?.isTypeSupported(type)){
    const media=new Media()
    objectURL=URL.createObjectURL(media)
    media.addEventListener('sourceopen',async()=>{
      try{
        const response=await fetch(url,{signal:controller.signal,
          ...(token?{credentials:'omit',headers:{Authorization:'Bearer '+token}}:{})})
        if(!response.ok)throw Error('videoConnectFailed')
        const reader=response.body.getReader()
        const buffer=media.addSourceBuffer(type)
        function update(operation){
          return new Promise((resolve,reject)=>{
            const done=()=>{buffer.removeEventListener('error',error);resolve()}
            const error=()=>{buffer.removeEventListener('updateend',done);reject(Error('invalidVideo'))}
            buffer.addEventListener('updateend',done,{once:true})
            buffer.addEventListener('error',error,{once:true})
            operation()
          })
        }
        while(!controller.signal.aborted){
          const {value,done}=await reader.read()
          if(done){fail();break}
          await update(()=>buffer.appendBuffer(value))
          const ranges=buffer.buffered
          if(!ranges.length)continue
          const end=ranges.end(ranges.length-1)
          // Allow jitter in the muxed stream. Only seek after a long stall,
          // keeping both tracks on the same playhead with room to rebuffer.
          if(!video.seeking && end-video.currentTime>6)
            video.currentTime=Math.max(ranges.start(ranges.length-1),end-1.5)
          if(video.currentTime-ranges.start(0)>15)
            await update(()=>buffer.remove(0,video.currentTime-6))
        }
      }catch{fail()}
    },{once:true})
    video.src=objectURL
  }else if(token)throw Error('MSE unavailable')
  else video.src=url
  video.play().catch(()=>{})
  return ()=>{
    controller.abort()
    video.onerror=null
    video.pause()
    video.removeAttribute('src')
    video.load()
    if(objectURL)URL.revokeObjectURL(objectURL)
  }
}
