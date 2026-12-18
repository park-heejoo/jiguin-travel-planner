import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import api from '../resolver/external.mjs';
const real=globalThis.fetch;
const origin='https://demo-jiguin.web.app';
const share='https://maps.app.goo.gl/exampletestabc';
const prefix='https://www.google.com/maps/place/';
const feature='0x12345:0xabcdef';
const idLink=prefix+'data=!1s'+feature;
const payload={url:prefix+'Sample/data=!1s'+feature,lat:51.125,lng:11.0003};
const reply={lat:payload.lat,lng:payload.lng};
let calls=[];
let body=payload;
globalThis.fetch=async(url,cfg)=>{
 const dest=new URL(url);
 calls.push([dest.origin+dest.pathname,[...dest.searchParams.entries()],cfg.method,cfg.redirect]);
 return Response.json(body);
};
after(()=>{globalThis.fetch=real});
async function query(input=share,options={}){
 calls=[];body=options.data||payload;
 const res=await api.fetch(new Request('https://local.invalid/v1/pin',{method:'POST',headers:{'Origin':options.origin||origin,'Content-Type':'text/plain'},body:input}));
 if(options.local)assert.equal(calls.length,0);
 else assert.deepEqual(calls,[['https://maps2location.fyi/resolve.php',[['url',input===idLink?input:share]],'GET','manual']]);
 assert.equal(res.status,options.status??200);
 if(res.ok)assert.deepEqual(await res.json(),options.expected||reply);
}
test('short link stripped of attribution',()=>query(share+'?g_st=ac'));
test('canonical feature matches',()=>query(idLink));
test('canonical feature mismatch',()=>query(idLink,{data:{...payload,url:idLink+'2'},status:422}));
test('prefer exact marker to camera',()=>query(share,{data:{url:prefix+'Sample/@20,130,15z/data=!3d42.25!4d135.5'},expected:{lat:42.25,lng:135.5}}));
test('foreign caller',()=>query(share,{origin:'https://outside.invalid',status:403,local:true}));
for (const [i,url] of [idLink+'?private=text','https://invalid.com/maps/place/hi',share+'?foo=bar',share+'/other',share+'\nnew'].entries())test('unsupported input '+i,()=>query(url,{status:400,local:true}));
for (const [i,data] of [{...payload,approximate:true},{...payload,url:'https://www.google.com.evil.test/maps/place/foo/data=!1s'+feature},{...payload,lat:null},{...payload,lng:181},{url:prefix+'Test/@35,140,12z'},{url:prefix+'Test/data=!3d1!4d2!3d3!4d4'},{url:prefix+'Test/data=!3d1!4d2!3d4'},{...payload,url:payload.url+'!1s0x99:0xabc'}].entries())test('unverified response '+i,()=>query(share,{data,status:422}));
