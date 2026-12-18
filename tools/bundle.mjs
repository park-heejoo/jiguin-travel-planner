// Produces the site worker without writing to Firebase Hosting.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
function wrap(name,file){
 let content=readFileSync(new URL('../resolver/'+file,import.meta.url),'utf8').replace(/\r\n/g,'\n');
 if(file==='direct.mjs')content=content.replace("import '../public/mainland.js';",()=>readFileSync(new URL('../public/mainland.js',import.meta.url),'utf8'));
 if(file==='direct.mjs')content=content.replace("import '../public/amap.js';",()=>readFileSync(new URL('../public/amap.js',import.meta.url),'utf8'));
 if(!content.includes('export default {async fetch(request) {'))throw Error('Unexpected entrypoint in '+file);
 return 'const '+name+'=(()=>{\n'+content.replace('export default {async fetch(request) {','return {async fetch(request) {')+'\n})();\n';
}
// Only the independent v2 implementation is shipped. The legacy adapter
// stays in the test suite to compare the two response formats.
const result=wrap('resolver','direct.mjs')+'export default resolver;\n';
const dir=new URL('../build/',import.meta.url);
mkdirSync(dir,{recursive:true});
writeFileSync(new URL('worker.mjs',dir),result);
console.log('Local output only: build/worker.mjs');
