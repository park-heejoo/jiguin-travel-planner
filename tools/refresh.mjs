// Node.js built-ins only. Generate content hashes in the same order as the client loads its dependencies.
import {readFileSync as read, writeFileSync as write, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const mode=process.argv[2]||'';
if(!['','--private','--device'].includes(mode))throw Error('Invalid build target');
const site=new URL(mode==='--private'?'../deploy-private/public/':mode==='--device'?'../build/device/public/':'../public/',import.meta.url);
const asset=name=>new URL(name,site);
const hash=file=>createHash('sha256').update(read(asset(file))).digest('hex').slice(0,12);
const files=new Set(['/','/manifest.webmanifest','/assets/fonts/SUIT.woff2','/assets/font.woff2']);
for(const file of readdirSync(asset('assets/')))if(/^jiguin.*\.png$/.test(file))files.add('/assets/'+file);
for(const file of mode==='--device'?['firebase-gate.js','index.html']:['firebase-transport.js','firebase-gate.js','index.html']){
  const text=read(asset(file),'utf8').replace(/\r\n/g,'\n').replace("./family.js';","./family.js?v=000000000000';")
    .replace(/((?:assets\/)?[A-Za-z0-9_.-]+\.(?:js|css))\?v=[a-f0-9]+/g,(_,path)=>path+'?v='+hash(path));
  for(const m of text.matchAll(/(?:assets\/)?[A-Za-z0-9_.-]+\.(?:js|css)\?v=[a-f0-9]+/g))files.add('/'+m[0]);
  write(asset(file),text);
}
const list=[...files].sort(),gate=list.find(f=>f.startsWith('/firebase-gate.js?'));
if(!gate)throw Error('Missing Firebase gate');
const sw=read(new URL('./sw-template.txt',import.meta.url),'utf8').replace(/\r\n/g,'\n').replaceAll('__GATE__',gate).replaceAll('__FILES__',JSON.stringify(list,null,2));
const digest=createHash('sha256').update(sw);
for(const item of list)digest.update(read(asset(item.slice(1).split('?')[0]||'index.html')));
const version=digest.digest('hex').slice(0,16);
write(asset('sw.js'),sw.replaceAll('__VERSION__',version));
console.log('Offline cache',version,'files',list.length);
