import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepare} from './prepare.mjs';

const port=Number(process.env.PORT||4173);
const {out,dir,origin,manifest}=prepare({port});
const allowed=new Set(manifest);
const {default:resolver}=await import(pathToFileURL(join(out,'worker.mjs')));
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8',
  '.css':'text/css;charset=utf-8','.png':'image/png','.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json','.woff2':'font/woff2','.txt':'text/plain;charset=utf-8'};
const server=createServer(async(req,res)=>{
  const end=(status,data='')=>{res.statusCode=status;res.end(data)};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  if(req.headers.host!=='127.0.0.1:'+port)return end(403);
  try{
    const url=new URL(req.url,origin);
    if(url.origin!==origin)return end(403);
    if(['/v2/pin','/v2/amap'].includes(url.pathname)){
      if(req.method!=='POST'||req.headers.origin!==origin||url.search)return end(403);
      const chunks=[];let size=0;
      for await(const chunk of req){
        size+=chunk.length;if(size>170)return end(413);chunks.push(chunk);
      }
      const answer=await resolver.fetch(new Request(url,{method:'POST',
        headers:{'Origin':origin,'Content-Type':req.headers['content-type']||''},body:Buffer.concat(chunks)}));
      for(const [k,v] of answer.headers)res.setHeader(k,v);
      return end(answer.status,Buffer.from(await answer.arrayBuffer()));
    }
    if(!['GET','HEAD'].includes(req.method))return end(405);
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!allowed.has(name)||!mime[extname(name)])return end(404);
    const bytes=await readFile(join(dir,name));
    res.setHeader('Content-Type',mime[extname(name)]);
    return end(200,req.method==='HEAD'?undefined:bytes);
  }catch(e){return end(e.code==='ENOENT'?404:500)}
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'이미 실행 중이에요. '+origin+' 에서 확인해 주세요.':e.message);process.exitCode=1});
server.listen(port,'127.0.0.1',()=>console.log('지구인  '+origin+'/  ·  종료하려면 Ctrl+C'));
