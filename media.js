import http from 'node:http'
import {spawn} from 'node:child_process'
import {pipeline} from 'node:stream'

export const presets={
  low:[768,480,10,420,30],
  normal:[1152,720,16,1100,25],
  high:[1440,900,24,2600,21]
}

export function encodeArgs(quality,audio,source){
  const [width,height,fps,rate,crf]=presets[quality]
  return ['-nostdin','-loglevel','error',
    ...(source||['-thread_queue_size','64','-f','x11grab','-draw_mouse','1',
      '-video_size','1440x900','-framerate',String(fps),'-i',':99',
      ...(audio?['-thread_queue_size','256','-f','pulse','-i','station.monitor']:
        ['-re','-f','lavfi','-i','anullsrc=r=48000:cl=stereo'])]),
    '-map','0:v:0','-map','1:a:0','-vf','scale='+width+':'+height+':flags=fast_bilinear,format=yuv420p',
    '-c:v','libx264','-threads','2','-preset','veryfast','-tune','zerolatency',
    '-profile:v','main','-level:v','4.0','-g',String(fps*2),'-sc_threshold','0',
    '-crf',String(crf),'-maxrate',rate+'k','-bufsize',rate+'k',
    '-c:a','aac','-b:a','64k','-ac','2','-ar','48000','-af','aresample=async=1:first_pts=0',
    '-f','mp4','-movflags','empty_moov+default_base_moof+frag_keyframe',
    '-frag_duration','250000','-flush_packets','1','pipe:1']
}

function contentType(format){
  if(format==='mjpeg')return 'multipart/x-mixed-replace; boundary=stationframe'
  if(format==='audio')return 'audio/mpeg'
  return 'video/mp4'
}

export function imageArgs(quality,source){
  const [width,height]=presets[quality]
  const [fps,q]={low:[12,10],normal:[20,6],high:[30,3]}[quality]
  return ['-nostdin','-loglevel','error',
    ...(source||['-f','x11grab','-draw_mouse','1','-video_size','1440x900','-framerate',String(fps),'-i',':99']),
    '-an','-vf','scale='+width+':'+height+':flags=fast_bilinear,format=yuvj420p',
    '-c:v','mjpeg','-threads','2','-thread_type','slice','-q:v',String(q),
    '-f','mpjpeg','-boundary_tag','stationframe','-flush_packets','1','pipe:1']
}

export function soundArgs(source){
  return ['-nostdin','-loglevel','error',...(source||['-f','pulse','-i','station.monitor']),
    '-vn','-c:a','libmp3lame','-b:a','96k','-ar','48000','-ac','2','-f','mp3','-flush_packets','1','pipe:1']
}

export function capture(res,quality,audio,format='h264'){
  if(format==='audio'&&!audio)return res.writeHead(503).end()
  const args=format==='mjpeg'?imageArgs(quality):format==='audio'?soundArgs():encodeArgs(quality,audio)
  const encoder=spawn('ffmpeg',args,{
    env:{PATH:process.env.PATH,HOME:'/home/node',XDG_RUNTIME_DIR:'/home/node/runtime',DISPLAY:':99'},
    stdio:['ignore','pipe','inherit']
  })
  res.setHeader('Content-Type',contentType(format))
  encoder.on('error',()=>res.destroy())
  res.on('close',()=>encoder.kill('SIGTERM'))
  pipeline(encoder.stdout,res,()=>{})
}

export function streamFrom(target,quality,signal,format='h264'){
  return new Promise((resolve,reject)=>{
    const request=http.get({hostname:target.name,port:3210,path:'/capture/'+(format==='h264'?'':format+'/')+quality,
      headers:{Authorization:'Bearer '+target.token},signal},response=>{
      if(response.statusCode===200 && response.headers['content-type']===contentType(format))resolve(response)
      else {response.destroy();reject(Error('视频流不可用'))}
    })
    request.setTimeout(15000,()=>request.destroy(Error('视频流超时')))
    request.on('error',reject)
  })
}

export async function relay(res,target,quality,session,format='h264'){
  if(!target)return res.writeHead(404).end()
  const abort=new AbortController()
  session.sockets.add(res)
  res.once('close',()=>{session.sockets.delete(res);abort.abort()})
  try{
    const stream=await streamFrom(target,quality,abort.signal,format)
    res.writeHead(200,{'Content-Type':contentType(format),'X-Accel-Buffering':'no'})
    pipeline(stream,res,()=>{})
  }catch{if(!res.destroyed)res.writeHead(502).end()}
}
