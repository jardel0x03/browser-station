import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pipeline,Transform} from 'node:stream'
import {streamFrom} from './media.js'

// HTTP may end halfway through a fragment. Only send complete moof/mdat pairs
// to the remuxer so an interrupted final frame cannot corrupt earlier segments.
export function completeFragments(){
  let pending=Buffer.alloc(0),moof
  return new Transform({
    transform(chunk,encoding,done){
      pending=pending.length?Buffer.concat([pending,chunk]):chunk
      while(pending.length>=8){
        const size=pending.readUInt32BE(0)
        if(size<8 || size>16*1024*1024)return done(Error('Invalid MP4 fragment.'))
        if(pending.length<size)break
        const type=pending.toString('ascii',4,8)
        const box=pending.subarray(0,size)
        pending=pending.subarray(size)
        if(type==='moof')moof=box
        if(type==='ftyp'||type==='moov')this.push(box)
        if(type==='mdat'&&moof){
          this.push(moof)
          this.push(box)
          moof=null
        }
      }
      done()
    }
  })
}

function ffmpeg(cwd,args){
  const child=spawn('ffmpeg',['-loglevel','error','-y',...args],{
    cwd,env:{PATH:process.env.PATH},stdio:['pipe','ignore','inherit']
  })
  const done=new Promise((resolve,reject)=>{
    child.on('error',reject)
    child.stdin.on('error',()=>{})
    child.on('close',code=>code===0?resolve():reject(Error('FFmpeg failed. Check free space and logs.')))
  })
  return {child,done}
}

export function recordingStore(root,connect=streamFrom,segmentSeconds=120){
  const jobs=new Map()
  mkdirSync(root,{recursive:true,mode:0o700})
  function update(job,state){
    job.info.state=state
    const temp=join(job.dir,'info.tmp')
    writeFileSync(temp,JSON.stringify(job.info),{mode:0o600})
    renameSync(temp,join(job.dir,'info.json'))
    return {...job.info}
  }
  function failed(job,error){
    console.error('Recording failed',job.info.id,error.message)
    job.info.state='error'
    try{update(job,'error')}catch{}
  }
  async function merge(job){
    const {dir}=job
    update(job,'merging')
    const parts=readdirSync(dir).filter(f=>/^part-\d+\.mkv$/.test(f)&&statSync(join(dir,f)).size).sort()
    if(!parts.length)throw Error('No video segments available.')
    writeFileSync(join(dir,'parts.txt'),parts.map(f=>'file '+f+'\n').join(''))
    const task=ffmpeg(dir,['-f','concat','-safe','1','-i','parts.txt','-c','copy','-movflags','+faststart','building.mp4'])
    task.child.stdin.end()
    await task.done
    renameSync(join(dir,'building.mp4'),join(dir,'video.mp4'))
    job.info.bytes=statSync(join(dir,'video.mp4')).size
    update(job,'ready')
    for(const f of parts)rmSync(join(dir,f),{force:true})
  }
  for(const id of readdirSync(root)){
    if(!/^[a-f0-9-]{36}$/.test(id))continue
    const dir=join(root,id)
    try{
      const info=JSON.parse(readFileSync(join(dir,'info.json'),'utf8'))
      const job={dir,info:{...info,id}}
      jobs.set(id,job)
      if(existsSync(join(dir,'video.mp4')))job.info.state='ready'
      else if(info.state!=='error'){
        job.info.interrupted=true
        job.completion=merge(job).catch(error=>failed(job,error))
      }
    }catch(error){console.error('Could not read recording metadata',id,error.message)}
  }
  const active=tab=>[...jobs.values()].find(j=>j.info.tab===tab&&['starting','recording'].includes(j.info.state))
  async function start(tab,target,label){
    if(!target || active(tab))throw Error('Tab closed or already recording.')
    const id=randomUUID(),dir=join(root,id)
    mkdirSync(dir,{mode:0o700})
    const job={dir,info:{id,tab,label,started:Date.now()},abort:new AbortController()}
    update(job,'starting')
    jobs.set(id,job)
    try{
      const source=await connect(target,'high',job.abort.signal)
      job.source=source
      source.on('error',()=>{})
      if(job.abort.signal.aborted){source.destroy();throw Error('Recording canceled.')}
      job.info.started=Date.now()
      const info=update(job,'recording')
      const {child,done}=ffmpeg(dir,['-analyzeduration','300000','-probesize','512k','-f','mp4','-i','pipe:0',
        '-map','0:v','-map','0:a?','-c','copy','-f','segment','-segment_time',String(segmentSeconds),
        '-reset_timestamps','1','-segment_format','matroska','part-%08d.mkv'])
      const fragments=completeFragments()
      const end=()=>{if(!fragments.writableEnded)fragments.end()}
      fragments.on('error',()=>{job.info.interrupted=true;source.destroy();child.stdin.end()})
      source.once('error',end)
      source.once('close',end)
      source.pipe(fragments).pipe(child.stdin)
      job.completion=done.then(async()=>{
        if(!job.info.ended){job.info.interrupted=true;job.info.ended=Date.now()}
        await merge(job)
      }).catch(error=>failed(job,error)).finally(()=>{source.destroy();delete job.source})
      return info
    }catch(error){job.abort.abort();failed(job,error);throw error}
  }
  function stop(tab){
    const job=active(tab)
    if(!job)return
    job.info.ended=Date.now()
    job.abort.abort()
    job.source?.destroy()
    return update(job,'merging')
  }
  function list(){
    return [...jobs.values()].map(j=>({...j.info})).sort((a,b)=>b.started-a.started)
  }
  function download(id,res){
    const job=jobs.get(id)
    if(job?.info.state!=='ready')return res.writeHead(404).end()
    const file=join(job.dir,'video.mp4')
    res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':statSync(file).size,
      'Content-Disposition':'attachment; filename="station-'+job.info.started+'.mp4"'})
    pipeline(createReadStream(file),res,()=>{})
  }
  function remove(id){
    const job=jobs.get(id)
    if(!job || !['ready','error'].includes(job.info.state))throw Error('Wait for processing to finish before deleting.')
    rmSync(job.dir,{recursive:true,force:true})
    jobs.delete(id)
  }
  async function finish(){
    for(const job of jobs.values())stop(job.info.tab)
    await Promise.allSettled([...jobs.values()].map(j=>j.completion))
  }
  return {start,stop,list,download,remove,finish}
}
