import {readFileSync} from 'node:fs'

export function resourceLimits(env=process.env){
  function number(key,fallback,valid){
    const value=String(env[key]??fallback).trim()
    if(!/^\d+(\.\d+)?$/.test(value)||!valid(Number(value)))throw Error('Invalid '+key)
    return Number(value)
  }
  function bytes(key,fallback){
    const match=/^(\d+(?:\.\d+)?)\s*([kmgt])?(?:i?b)?$/i.exec(String(env[key]??fallback).trim())
    const size=match && Math.round(Number(match[1])*1024**['','k','m','g','t'].indexOf((match[2]||'').toLowerCase()))
    if(!Number.isSafeInteger(size)||size<1)throw Error('Invalid '+key)
    return size
  }
  const maxTabs=number('MAX_BROWSER_TABS',8,n=>Number.isSafeInteger(n)&&n>=1)
  const threshold=number('MEMORY_SLEEP_THRESHOLD',85,n=>n>=0&&n<=100)
  const cpu=number('BROWSER_CPU_LIMIT',2,n=>n>=0.001&&Number.isSafeInteger(Math.round(n*1e9)))
  const Memory=bytes('BROWSER_MEMORY_LIMIT','2g')
  const ShmSize=bytes('BROWSER_SHM_SIZE','512m')
  if(Memory<6*1024**2)throw Error('BROWSER_MEMORY_LIMIT must be at least 6 MiB')
  if(ShmSize>Memory)throw Error('BROWSER_SHM_SIZE exceeds BROWSER_MEMORY_LIMIT')
  return {maxTabs,threshold,hostConfig:{Memory,ShmSize,NanoCpus:Math.round(cpu*1e9)}}
}

// /proc exposes the Docker Linux host (the VM on Kiri), not a single worker.
export function hostSampler(read=path=>readFileSync(path,'utf8')){
  let previous
  return ()=>{
    try{
      const memory=read('/proc/meminfo')
      const total=Number(/^MemTotal:\s+(\d+)/m.exec(memory)?.[1])
      const available=Number(/^MemAvailable:\s+(\d+)/m.exec(memory)?.[1])
      if(!(total>0 && available>=0 && available<=total))return null
      const ticks=read('/proc/stat').split('\n',1)[0].trim().split(/\s+/).slice(1,9).map(Number)
      // Guest ticks are already included in user and nice.
      const sum=ticks.reduce((a,b)=>a+b,0),idle=ticks[3]+ticks[4]
      const cpu=previous && sum>previous.sum?
        Math.max(0,Math.min(100,Math.round(100*(1-(idle-previous.idle)/(sum-previous.sum))))):null
      previous={sum,idle}
      return {cpu,used:(total-available)*1024,total:total*1024,percent:100*(total-available)/total}
    }catch{return null}
  }
}
