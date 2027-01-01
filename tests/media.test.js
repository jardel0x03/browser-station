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
    const args=encodeArgs('low',true,['-f','lavfi','-i','testsrc2=size=768x480:rate=10:duration=6',
      '-f','lavfi','-i','sine=frequency=300:duration=6'])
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

test('MJPEG emits separate JPEG frames and independent MP3 audio',{skip:!installed},async()=>{
  const {imageArgs,soundArgs}=await import('../src/media/media.js')
  for(const [level,width] of [['low',768],['normal',1152],['high',1440]]){
    const result=spawnSync('ffmpeg',imageArgs(level,['-f','lavfi','-i','testsrc2=size=320x200:rate=10:duration=0.2']))
    assert.equal(result.status,0,result.stderr.toString())
    const frames=result.stdout.toString('latin1').split('--stationframe\r\n').filter(part=>part.startsWith('Content-type: image/jpeg'))
    assert.equal(frames.length,2)
    const data=Buffer.from(frames[0].split('\r\n\r\n')[1],'latin1')
    assert.equal(data.readUInt16BE(0),0xffd8)
    assert.equal(data.readUInt16BE(data.indexOf(Buffer.from([255,192]))+7),width)
  }
  const audio=spawnSync('ffmpeg',soundArgs(['-f','lavfi','-i','sine=duration=0.2']))
  assert.equal(audio.status,0,audio.stderr.toString())
  assert.ok(audio.stdout.length>1000)
})
