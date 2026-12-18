import {createInterface} from 'node:readline/promises';
import {prepare} from './prepare.mjs';
const rl=createInterface({input:process.stdin,output:process.stdout});
try{
  const lines=rl[Symbol.asyncIterator]();
  async function ask(q){
    process.stdout.write(q+' ');
    const input=await lines.next();
    if(input.done)throw Error('입력이 중단되어 배포 폴더를 만들지 않았어요.');
    return input.value.trim();
  }
  const project=await ask('본인 Firebase 프로젝트 ID');
  const email=await ask('소유자의 Google 계정 이메일');
  const endpoint=await ask('직접 운영하는 지도 변환 서버의 HTTPS 기본 주소 (없으면 Enter)');
  prepare({project,email,endpoint});
  console.log('배포 파일을 deploy-private 폴더에 준비했어요. 이 폴더는 Git에 올리지 마세요.');
  console.log('아직 배포되지 않았어요. README의 Firebase 배포 절차를 따라 주세요.');
}catch(e){console.error(e.message);process.exitCode=1}finally{rl.close()}
