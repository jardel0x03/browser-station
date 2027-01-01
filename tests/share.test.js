import test from 'node:test'
import assert from 'node:assert/strict'
import {createShares,viewerHandler} from '../src/web/share.js'

test('one link per tab, valid for 10 minutes by default and at most a day',()=>{
  const shares=createShares(()=>100)
  const a=shares.create('A'),b=shares.create('B',1440)
  assert.equal(a.expires,600100)
  assert.equal(b.expires,86400100)
  for(const value of [0,-1,1441,1.5,'10',null])assert.throws(()=>shares.create('A',value))
  assert.equal(shares.describe('A').token,a.token)
  let closed=false
  a.sockets.add({destroy(){closed=true}})
  const fresh=shares.create('A',1)
  assert.ok(closed)
  assert.equal(shares.lookup(a.token),undefined)
  assert.equal(shares.lookup(fresh.token).tab,'A')
  shares.revoke('A')
  assert.equal(shares.lookup(fresh.token),undefined)
  assert.equal(shares.lookup(b.token),b)
  shares.revoke('B')
})

test('expiry cuts off active streams without a new viewer request',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:100})
  const shares=createShares(),entry=shares.create('A')
  let closed=false
  entry.sockets.add({destroy(){closed=true}})
  t.mock.timers.tick(599999)
  assert.equal(closed,false)
  t.mock.timers.tick(1)
  assert.ok(closed)
  assert.equal(shares.lookup(entry.token),undefined)
})

async function request(handle,url,token,method='GET'){
  const res={
    setHeader(){},writeHead(code){this.code=code;return this},end(body){this.body=body}
  }
  await handle({url,method,headers:{authorization:'Bearer '+token}},res)
  return res
}
test('viewer is bound to its tab and has no management or input routes',async()=>{
  const shares=createShares(),{token}=shares.create('A')
  const handle=viewerHandler(shares,{stream:(res,entry)=>res.writeHead(200).end(entry.tab)})
  assert.equal((await request(handle,'/live','bad')).code,410)
  assert.equal((await request(handle,'/live',token)).body,'A')
  for(const path of ['/live?id=B','/api','/records','/desktop','/app.js'])
    assert.equal((await request(handle,path,token)).code,404)
  assert.equal((await request(handle,'/api',token,'POST')).code,405)
  shares.revoke('A')
  assert.equal((await request(handle,'/info',token)).code,410)
})
test('a frame completed after expiration is discarded',async()=>{
  let now=0
  const shares=createShares(()=>now),{token}=shares.create('A')
  const handle=viewerHandler(shares,{frame:async()=>{now=600000;return 'private'}})
  const res=await request(handle,'/frame',token)
  assert.equal(res.code,410)
  assert.equal(res.body,undefined)
})
