import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {PassThrough} from 'node:stream'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {encodeArgs} from '../src/media/media.js'
import {recordingStore} from '../src/media/recordings.js'
import {systemCatalog} from '../src/browser/versions.js'
import {launchArgs} from '../src/browser/desktop.js'

test('both architectures expose Google Chrome, Chromium and Firefox ESR separately',()=>{
  for(const arm of [true,false]){
    const items=Object.values(systemCatalog(arm,n=>n))
    for(const name of ['Google Chrome','Chromium','Firefox ESR'])assert.ok(items.some(b=>b.label===name))
  }
  for(const key of ['google','chromium','chrome'])assert.match(launchArgs(key)[0],/^--user-data-dir=/)
})

const installed=['ffmpeg','ffprobe'].every(cmd=>spawnSync(cmd,['-version']).status===0)
test('encode live H.264/AAC, write segments, stop, merge, reopen and delete', {skip:!installed},async()=>{
  const root=mkdtempSync(join(tmpdir(),'station-record-'))
  const source=new PassThrough()
  try{
    const args=encodeArgs('low',true,{videoInput:['-f','lavfi','-i','testsrc2=size=768x480:rate=10:duration=6'],
      audioInput:['-f','lavfi','-i','sine=frequency=300:duration=6']})
    const capture=spawnSync('ffmpeg',args,{maxBuffer:2000000})
    assert.equal(capture.status,0,capture.stderr.toString())
    const store=recordingStore(root,async()=>source,2)
    const {id}=await store.start('tab1',{},'Demo')
    await assert.rejects(store.start('tab1',{},'duplicate'))
    const bytes=capture.stdout
    for(let offset=0;offset<bytes.length;offset+=1131)source.write(bytes.subarray(offset,offset+1131))
    // Interrupted between header and body of the final media box.
    source.write(Buffer.from('000000086d6f6f66000100006d6461740012','hex'))
    const dir=join(root,id)
    for(let i=0;i<100 && readdirSync(dir).filter(f=>f.endsWith('.mkv')).length<2;i++)await delay(25)
    assert.ok(readdirSync(dir).filter(f=>f.endsWith('.mkv')).length>=2)
    assert.equal(store.stop('tab1').state,'merging')
    await store.finish()
    assert.equal(store.list()[0].state,'ready')
    const file=join(dir,'video.mp4')
    const info=JSON.parse(spawnSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]).stdout)
    assert.deepEqual(info.streams.map(s=>s.codec_name),['h264','aac'])
    assert.equal(info.streams[0].width,768)
    assert.ok(Math.abs(Number(info.format.duration)-6)<0.25)
    assert.equal(spawnSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-']).status,0)
    const reopened=recordingStore(root)
    assert.equal(reopened.list()[0].bytes,readFileSync(file).length)
    reopened.remove(id)
    assert.equal(reopened.list().length,0)
  }finally{source.destroy();rmSync(root,{recursive:true,force:true})}
})

test('MJPEG emits video-only JPEG frames',{skip:!installed},async()=>{
  const {imageArgs}=await import('../src/media/media.js')
  for(const [level,width] of [['low',768],['normal',1152],['high',1440]]){
    const result=spawnSync('ffmpeg',imageArgs(level,['-f','lavfi','-i','testsrc2=size=320x200:rate=10:duration=0.2']))
    assert.equal(result.status,0,result.stderr.toString())
    const frames=result.stdout.toString('latin1').split('--stationframe\r\n').filter(part=>part.startsWith('Content-type: image/jpeg'))
    assert.equal(frames.length,2)
    const data=Buffer.from(frames[0].split('\r\n\r\n')[1],'latin1')
    assert.equal(data.readUInt16BE(0),0xffd8)
    assert.equal(data.readUInt16BE(data.indexOf(Buffer.from([255,192]))+7),width)
  }
})

test('align delayed input with visible flashes in preview and server-side merged recording',{skip:!installed},async t=>{
  const root=mkdtempSync(join(tmpdir(),'station-sync-'))
  const source=new PassThrough()
  t.after(()=>{source.destroy();rmSync(root,{recursive:true,force:true})})
  // White flashes every two seconds starting at 0.5 s. The sound input starts
  // half a second later than the screen, with a beep on its first sample.
  assert.ok(!encodeArgs('low',false).includes('-isync'))
  const args=encodeArgs('low',true,{
    videoInput:['-f','lavfi','-i',"color=black:s=160x100:r=10:d=24,drawbox=color=white:t=fill:enable='between(mod(t,2),0.5,0.65)'"],
    audioInput:['-f','lavfi','-i',"aevalsrc='sin(2*PI*600*t)*lt(mod(t,2),0.15)':s=48000:d=23.5,asetpts=PTS+0.5/TB"]
  })
  const result=spawnSync('ffmpeg',args)
  assert.equal(result.status,0,result.stderr.toString())
  const store=recordingStore(root,async(target,level)=>{
    assert.equal(target.name,'worker')
    assert.equal(level,'high')
    return source
  },2)
  const {id}=await store.start('demo',{name:'worker'},'Sync')
  source.end(result.stdout)
  for(let i=0;i<200 && store.list()[0].state!=='ready';i++)await delay(20)
  assert.equal(store.list()[0].state,'ready')
  for(const [name,input] of [['preview',result.stdout],['merged',readFileSync(join(root,id,'video.mp4'))]]){
    function decode(...args){
      const run=spawnSync('ffmpeg',['-v','error','-i','pipe:0',...args,'pipe:1'],{input,maxBuffer:4000000})
      assert.equal(run.status,0,run.stderr.toString())
      return run.stdout
    }
    const frames=decode('-an','-vf','scale=1:1,format=gray','-fps_mode','passthrough','-f','rawvideo')
    const pcm=decode('-vn','-ac','1','-ar','48000','-f','s16le')
    const pts=spawnSync('ffprobe',['-v','error','-show_packets','-show_entries','packet=codec_type,pts_time','-of','json','pipe:0'],{input})
    const packets=JSON.parse(pts.stdout).packets
    const video=packets.filter(p=>p.codec_type==='video')
    // Raw PCM loses packet timestamps. Use each AAC frame's actual PTS
    // when comparing playback across Matroska segment boundaries.
    const audio=packets.filter(p=>p.codec_type==='audio')
    const errors=[]
    for(let time=0;time<24;time+=2){
      const flash=frames.findIndex((pixel,i)=>pixel>128 && Number(video[i].pts_time)>=time)
      assert.ok(flash>=0)
      let sample=time*48000
      while(2*sample<pcm.length && Math.abs(pcm.readInt16LE(2*sample))<2000)sample++
      assert.ok(2*sample<pcm.length)
      const beep=Number(audio[Math.floor(sample/1024)].pts_time)+(sample%1024)/48000
      const offset=beep-Number(video[flash].pts_time)
      errors.push(Math.round(offset*1000))
      assert.ok(Math.abs(offset)<0.04,name+' A/V offset: '+offset)
    }
    t.diagnostic(name+' A/V offsets (ms): '+errors.join(', '))
  }
})
