import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {freshMulti} from '../src/multi-learning.js';

const identity=`const listeners=new Set();window.changeUser=user=>{window.identity=user;listeners.forEach(fn=>fn(user?'login':'logout',user));};export const getUser=async()=>window.identity,refreshSession=async()=>{},getSettings=async()=>({}),handleAuthCallback=async()=>null,onAuthChange=fn=>{listeners.add(fn);return()=>listeners.delete(fn)};`;
const ui=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {useMultiLearning} from './src/useMultiLearning.js';function App(){window.learning=useMultiLearning();return null;}const root=createRoot(document.getElementById('root'));window.unmount=()=>root.unmount();root.render(<App/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser',logLevel:'silent',plugins:[{name:'pull-fixture',setup(b){
 b.onResolve({filter:/(^|\/)supabase-identity\.js$/},()=>({path:'identity',namespace:'mock'}));
 b.onResolve({filter:/(^|\/)api-fetch\.js$/},()=>({path:'api',namespace:'mock'}));
 b.onResolve({filter:/(^|\/)supabase-client\.js$/},()=>({path:'backend',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({loader:'js',contents:a.path==='identity'?identity:a.path==='api'?'export const apiFetch=(...args)=>window.fetch(...args);':'export const backendConfigured=false;'}));
}}]});
const pause=()=>new Promise(r=>setTimeout(r,20));
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const response=(data,etag='cloud')=>({ok:true,status:200,json:async()=>({data,etag})});
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await pause();}assert.fail('Fixture did not settle');}
async function boot(){
 // Three synthetic account snapshots exceed jsdom's default quota; this suite
 // tests request ownership, while storage failures have separate coverage.
 const dom=new JSDOM('<div id="root"></div>',{url:'https://pull.example.test',runScripts:'dangerously',pretendToBeVisual:true,storageQuota:30_000_000}),w=dom.window;
 w.structuredClone=structuredClone;w.identity={id:'a'};const a=freshMulti(),b=freshMulti(),guest=freshMulti();
 a.theme='dark';b.settings.shuffle=true;
 for(const [scope,bundle] of [['user:a',a],['user:b',b],['guest',guest]])w.localStorage.setItem('franmo-atelier:v2:'+scope,JSON.stringify({bundle,dirty:false,etag:scope}));
 w.reads=[];w.writes=[];w.queue=[];
 w.fetch=async(_url,options={})=>{
  if(options.method==='PUT'){w.writes.push(options);return w.writeResponse?await w.writeResponse():{ok:true,json:async()=>({etag:'saved'})};}
  w.reads.push(options);
  if(w.queue.length)return w.queue.shift().promise;
  return response(w.identity?.id==='b'?b:a,'user:'+w.identity?.id);
 };
 w.eval(ui.outputFiles[0].text);await waitFor(()=>w.learning?.sync==='cloud');
 const enqueue=()=>{const deferred=gate();w.queue.push(deferred);return deferred;};
 const cache=scope=>JSON.parse(w.localStorage.getItem('franmo-atelier:v2:'+scope));
 return {dom,w,a,b,guest,enqueue,cache};
}
for(const target of [null,{id:'b'},{id:'a'}])test('late manual pull cannot cross logout/account generation: '+(target?.id||'guest'),async()=>{
 const f=await boot();try{
  const delayed=f.enqueue(),pending=f.w.learning.pull();
  const signal=f.w.reads.at(-1).signal;
  f.w.changeUser(null);await waitFor(()=>f.w.learning.user===null);
  if(target){f.w.changeUser(target);await waitFor(()=>f.w.learning.user?.id===target.id&&f.w.learning.sync==='cloud');}
  const current=f.w.learning.bundle.generation,scope=target?'user:'+target.id:'guest',before=f.cache(scope).bundle.generation;
  const stale=freshMulti();stale.generation='stale-response';delayed.resolve(response(stale));
  assert.equal(await pending,false);await pause();assert.equal(signal.aborted,true);
  assert.equal(f.w.learning.bundle.generation,current);assert.equal(f.cache(scope).bundle.generation,before);
 }finally{f.dom.window.close();}
});
test('newest manual pull wins even when the older JSON body arrives last',async()=>{
 const f=await boot();try{
  const body=gate(),first=f.enqueue();first.resolve({ok:true,json:()=>body.promise});
  const old=f.w.learning.pull();await pause();
  const second=f.enqueue(),fresh=freshMulti();fresh.generation='newest';const next=f.w.learning.pull();second.resolve(response(fresh));
  assert.equal(await next,true);body.resolve({data:f.a,etag:'stale'});assert.equal(await old,false);await pause();
  assert.equal(f.w.learning.bundle.generation,'newest');assert.equal(f.cache('user:a').etag,'cloud');
 }finally{f.dom.window.close();}
});
test('edits made while manual pull is pending are preserved and a retry is required',async()=>{
 const f=await boot();try{
  const pendingResponse=f.enqueue(),pending=f.w.learning.pull();
  f.w.learning.update(s=>({...s,generation:'edited',settings:{...s.settings,shuffle:true}}));await pause();
  pendingResponse.resolve(response(freshMulti()));await assert.rejects(pending,/产生了新的本机记录/);await pause();
  assert.equal(f.w.learning.bundle.generation,'edited');assert.equal(f.cache('user:a').bundle.generation,'edited');
  assert.equal(f.cache('user:a').dirty,true);assert.equal(f.cache('user:a').etag,'user:a');
 }finally{f.dom.window.close();}
});
test('unmount aborts manual pull and ignores late JSON without touching storage',async()=>{
 const f=await boot();try{
  const delayed=f.enqueue(),pending=f.w.learning.pull(),signal=f.w.reads.at(-1).signal;
  const before=f.w.localStorage.getItem('franmo-atelier:v2:user:a');f.w.unmount();
  delayed.resolve(response(freshMulti()));assert.equal(await pending,false);assert.equal(signal.aborted,true);
  assert.equal(f.w.localStorage.getItem('franmo-atelier:v2:user:a'),before);
 }finally{f.dom.window.close();}
});
test('slow save response JSON cannot overwrite the new account ETag',async()=>{
 const f=await boot();try{
  const body=gate();f.w.writeResponse=()=>({ok:true,json:()=>body.promise});
  f.w.learning.update(s=>({...s,generation:'edited'}));await pause();const saving=f.w.learning.saveCloud();await pause();
  f.w.changeUser({id:'b'});await waitFor(()=>f.w.learning.user?.id==='b'&&f.w.learning.sync==='cloud');
  const before=f.cache('user:b');body.resolve({etag:'stale-save'});await saving;await pause();
  assert.equal(f.cache('user:b').etag,before.etag);assert.equal(f.cache('user:b').bundle.generation,before.bundle.generation);
 }finally{f.dom.window.close();}
});
test('manual pull timeout aborts the request and leaves current records available for retry',async()=>{
 const f=await boot();try{
  const nativeSet=f.w.setTimeout.bind(f.w);let expire;
  f.w.setTimeout=(fn,ms,...args)=>ms===20000?(expire=fn,0):nativeSet(fn,ms,...args);
  const before=f.cache('user:a');
  f.w.fetch=()=>new Promise(()=>{}); // Auth or transport ignores AbortSignal.
  const pending=f.w.learning.pull();expire();await assert.rejects(pending,/超时/);await pause();
  assert.equal(f.cache('user:a').bundle.generation,before.bundle.generation);assert.equal(f.cache('user:a').etag,before.etag);
  f.w.fetch=async()=>response(f.a,'retry');assert.equal(await f.w.learning.pull(),true);assert.equal(f.cache('user:a').etag,'retry');
 }finally{f.dom.window.close();}
});
