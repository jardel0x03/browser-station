import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

export function validEmail(email){
  return typeof email==='string' && email.length<=254 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
}
export function configured(env=process.env){
  return Boolean(env.SMTP_HOST && validEmail(env.SMTP_FROM||env.SMTP_USER) &&
    (!env.SMTP_USER || env.SMTP_PASSWORD))
}
function sendMail(message){
  return new Promise((resolve,reject)=>{
    const env={PATH:process.env.PATH}
    for(const [key,value] of Object.entries(process.env))if(key.startsWith('SMTP_'))env[key]=value
    const child=spawn('python3',[fileURLToPath(new URL('./mail.py',import.meta.url))],{
      env,timeout:25000,stdio:['pipe','ignore','inherit']
    })
    child.on('error',reject)
    child.stdin.on('error',reject)
    child.on('close',code=>code===0?resolve():reject(Error('SMTP 邮件发送失败')))
    child.stdin.end(JSON.stringify(message))
  })
}

export function createMonitor(probe,send=sendMail,now=Date.now){
  const entries=new Map()
  function subscribe(id,email,label,lang='en'){
    if(email===''){entries.delete(id);return}
    if(!validEmail(email))throw Error('请填写有效的收件邮箱')
    entries.set(id,{email,label,lang:['ja','zh-CN'].includes(lang)?lang:'en',last:now(),failures:0,notified:false})
  }
  function heartbeat(ids,broken){
    for(const id of ids){
      const item=entries.get(id)
      if(item){item.last=now();item.broken=broken===id}
    }
  }
  async function check(){
    await Promise.all([...entries].map(async ([id,item])=>{
      if(item.busy)return
      item.busy=true
      try{
        const state=await probe(id).catch(()=>'stalled')
        if(entries.get(id)!==item)return
        const reason=state==='stalled'?'浏览器服务无响应':item.broken?'桌面连接中断':
          now()-item.last>120000?'工作台连接中断':''
        if(!reason){item.failures=0;item.notified=false;return}
        if(++item.failures<2 || item.notified || now()<(item.retry||0))return
        item.retry=now()+300000
        await send({email:item.email,label:item.label,lang:item.lang,reason})
        item.notified=true
      }catch(error){console.error('通知失败',error.message)}
      finally{item.busy=false}
    }))
  }
  return {subscribe,heartbeat,check,remove:id=>entries.delete(id)}
}
