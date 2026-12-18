// Prepare isolated builds without putting account or service settings into Git.
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
export const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFileSync(file,'utf8');
const write=(f,v)=>writeFileSync(f,v,'utf8');
function replace(file,from,to){
  const before=read(file);
  if(!before.includes(from))throw Error('Unexpected input in '+file);
  write(file,before.replaceAll(from,()=>to));
}
export function originOf(value){
  if(!value)return '';
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)
    throw Error('지도 서버의 HTTPS 기본 주소만 입력하세요.');
  return u.origin;
}
export function prepare({port,project,email,endpoint=''}){
  const local=port!==undefined;
  if(local&&(!Number.isInteger(port)||port<1024||port>65535))throw Error('Invalid local port');
  if(!local){
    if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project||'')||project==='demo-jiguin')throw Error('Firebase 프로젝트 ID를 확인해 주세요.');
    if(typeof email!=='string'||email.length>254||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
      throw Error('소유자의 Google 계정 이메일을 확인해 주세요.');
  }
  const origin=local?'http://127.0.0.1:'+port:originOf(endpoint);
  const out=join(root,local?'build/device':'deploy-private');
  const dir=join(out,'public');
  const origins=local?[origin]:['https://'+project+'.web.app','https://'+project+'.firebaseapp.com'];
  // Copy the tracked application only. Do not accidentally publish user exports.
  const cloud=new Set(['firebase-transport.js','assets/firebase-sdk.js','family.js','offline-store.js']);
  const manifest=JSON.parse(read(join(root,'tools/public-files.json'))).filter(f=>!local||!cloud.has(f));
  for(const path of [out,dir]){
    if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw Error('Unexpected symbolic link in '+path);
  }
  if(existsSync(dir)){
    for(const item of readdirSync(dir,{recursive:true,withFileTypes:true})){
      const path=join(item.parentPath,item.name);
      const name=path.slice(dir.length+1).replaceAll('\\','/');
      if(!item.isDirectory()&&(!item.isFile()||!manifest.includes(name)))
        throw Error('배포 폴더 안에 다른 파일이 있어요. 별도 위치로 옮겨 주세요. '+path);
    }
  }
  mkdirSync(dir,{recursive:true});
  for(const file of manifest){
    if(!/^[\w.\/-]+$/.test(file)||file.includes('..')||file.startsWith('/'))throw Error('Invalid public path');
    cpSync(join(root,'public',file),join(dir,file));
  }
  replace(join(dir,'location.js'),"const resolverOrigin='';",'const resolverOrigin='+JSON.stringify(origin)+';');
  if(local){
    cpSync(join(root,'tools/local-gate.js'),join(dir,'firebase-gate.js'));
    replace(join(dir,'index.html'),'Google 계정으로 시작하기','지구인 시작하기');
    replace(join(dir,'index.html'),'로그인하려면','지구인을 사용하려면');
    replace(join(dir,'index.html'),'로그인 상태를 확인하고 있어요.','이 브라우저에 저장한 여행을 열고 있어요.');
  }else{
    const rules=read(join(root,'firestore.rules.template')).replace('GOOGLE_EMAIL_HERE',email.toLowerCase());
    write(join(out,'firestore.rules'),rules);
    cpSync(join(root,'firebase.json'),join(out,'firebase.json'));
    write(join(out,'wrangler.jsonc'),JSON.stringify({
      name:'jiguin-pin-'+project,main:'worker.mjs',compatibility_date:'2025-04-01',
      workers_dev:true,observability:{enabled:false}
    },null,2)+'\n');
    write(join(out,'.firebaserc'),JSON.stringify({projects:{default:project}},null,2)+'\n');
  }
  const run=(file,args=[])=>execFileSync(process.execPath,[join(root,'tools',file),...args],{cwd:root,stdio:'pipe'});
  run('refresh.mjs',[local?'--device':'--private']);
  run('bundle.mjs');
  const worker=read(join(root,'build/worker.mjs')).replaceAll(
    "['https://demo-jiguin.web.app','https://demo-jiguin.firebaseapp.com']",()=>JSON.stringify(origins));
  if(worker.includes('demo-jiguin.'))throw Error('Worker origin configuration failed.');
  write(join(out,'worker.mjs'),worker);
  return {out,dir,origin,manifest};
}
