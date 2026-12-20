'use strict';
// All eight kinds can create stops without an API key or network access.
// Store only normal places and scalar link metadata, compatible with JSON backups.
const flightItinerary=(()=>{
 const dbAir=JIGUIN_AIRPORTS, ko=JIGUIN_AIRPORT_KO;
 const normalize=s=>String(s||'').normalize('NFKC').toLowerCase()
  .replace(/(?:국제|international|intl[.]?)?\s*(?:공항|airport)/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
 const canonical=s=>String(s||'').trim().normalize('NFKC').toUpperCase();
 const isCode=v=>/^[A-Z]{3}$/.test(v)&&Object.hasOwn(dbAir,v);
 const aliases=new Map();
 let indexed=false;
 function alias(s,code){
   const label=normalize(s);
   if(label.length<2)return;
   if(!aliases.has(label))aliases.set(label,code);
   else if(aliases.get(label)!==code)aliases.set(label,'');
 }
 function index(){
   if(indexed)return;
   for(const [code,names] of Object.entries(ko)){
     if(isCode(code))for(const name of names)alias(name,code);
   }
   for(const [code,a] of Object.entries(dbAir)){
     alias(a[3],code);
     if(!['PNH','REP'].includes(code))alias(a[4],code);
   }
   indexed=true;
 }
 function resolve(text,sub){
   const value=canonical(text),code=canonical(sub);
   if(code&&isCode(code))return code;
   if(isCode(value))return value;
   const embedded=value.match(/[([]\s*([A-Z]{3})\s*[\])]/);
   if(embedded&&isCode(embedded[1]))return embedded[1];
   index();
   return aliases.get(normalize(value))||'';
 }
 function endpoint(b,arriving){
   const label=arriving?b.to:b.from;
   const code=resolve(label,arriving?b.subto:b.subfrom);
   if(!code)return null;
   const [country,lat,lon,name,city]=dbAir[code];
   return {code,arriving,country,name:ko[code]?.[0]||name,city:ko[code]?.[1]||city,
    xy:[lat,lon],day:arriving?(b.until??b.day):b.day,time:(arriving?b.end:b.at)||''};
 }
 function resolvedFlights(t,b){
   const dep=endpoint(b,false),arr=endpoint(b,true);
   const route=[dep,arr].filter(Boolean);
   if(!route.length||dep&&dep.code===arr?.code)return [];
   const country=countryOf(t);
   const match=route.filter(a=>country&&a.country===country);
   if(match.length===1 && (route.length===2||country!=='KR'))return match;
   const labels=[...String(t.name||'').split(/[,，、·ㆍ・/]+/u),...String(t.cities||'').split(/[,，、·ㆍ・/]+/u)].map(normalize).filter(Boolean);
   const local=route.filter(a=>[a.city,dbAir[a.code][4],...(ko[a.code]||[])].some(s=>labels.includes(normalize(s))));
   if(local.length===1)return local;
   // For an international round trip starting in Korea, use the overseas end.
   if(dep&&arr&&((dep.country==='KR')!==(arr.country==='KR')))return [dep.country==='KR'?arr:dep];
   if(route.length===1&&route[0].country!=='KR'&&(!country||country===route[0].country))return route;
   if(local.length===2||match.length===2&&country!=='KR')return route;
   return [];
 }
 // The destination airport is normally unambiguous for an international trip.
 // If no airport can be verified, keep the reservation in the timeline without
 // guessing coordinates or dropping it. The user can choose either end instead.
 function selection(t,b){
   const mode=b.airportMode||'auto';
   if(mode==='off')return [];
   const named=arriving=>{
     const known=endpoint(b,arriving);
     if(known)return known;
     const name=(arriving?b.to:b.from)?.trim();
     return name?{name,arriving,day:arriving?(b.until??b.day):b.day,time:(arriving?b.end:b.at)||''}:null;
   };
   if(mode==='both')return [named(false),named(true)].filter(Boolean);
   if(mode==='from'||mode==='to')return [named(mode==='to')].filter(Boolean);
   const airports=resolvedFlights(t,b);
   if(airports.length)return airports;
   if(!b.from||!b.to)return [];
   const dep=named(false),arr=named(true);
   if(!dep||!arr)return [];
   if((dep.country==='KR')!==(arr.country==='KR'))return [dep.country==='KR'?arr:dep];
   const labels=String(t.name||'').split(/[,，、·ㆍ・/]+/u).map(normalize).filter(Boolean);
   const local=[dep,arr].filter(a=>labels.some(label=>label===normalize(a.name)));
   if(local.length===1)return local;
   return [{name:b.from+' → '+b.to,day:b.day,time:b.at||'',route:true}];
 }
 const locate=(t,id)=>t.custom[id]||PLACES[id];
 function sameAirport(p,a){
   if(!p?.xy)return false;
   if(p.airportCode===a.code||canonical(p.name)===a.code)return true;
   const near=Math.hypot(p.xy[0]-a.xy[0],p.xy[1]-a.xy[1])<0.025;
   const marked=/공항|airport/i.test([p.name,p.tag].join(' '))||p.ic==='Plane';
   return (near||marked)&&resolve(p.name,p.iata)===a.code || (marked&&near);
 }
 function bookingTargets(t,b){
   if(b.kind==='flight'){
     const airports=selection(t,b);
     return airports.map(a=>{
       const role=a.route?'route':a.arriving?'arrival':'departure';
       const tag=a.route?'항공':!a.country||a.country==='KR'||airports.length===2?
         (a.arriving?'도착 공항':'출발 공항'):(a.arriving?'입국 공항':'출국 공항');
       const p={name:a.name,city:a.city||'',category:'교통',tag,ic:'Plane'};
       if(a.code)Object.assign(p,{xy:a.xy.slice(),cn:a.code,airportCode:a.code});
       return {day:a.day,time:a.time,role,p,airport:a};
     });
   }
   const stay=b.kind==='stay',rail=b.kind==='rail',visit=!!VISIT_TYPES[b.kind];
   const [label,ic]=KIND[b.kind];
   const category=({stay:'숙소',rail:'교통',dining:'음식점',entry:'관광지',tour:'관광지',show:'관광지'})[b.kind]||'기타';
   const target=last=>{
     const to=last&&rail;
     const role=stay?(last?'checkout':'checkin'):rail?(last?'arrival':'departure'):'visit';
     const tag=stay?(last?'체크아웃':'체크인'):rail?(last?'도착역':'출발역'):label;
     const name=to?b.to:b.from;
     const ref=to?b.placeTo:b.placeFrom;
     const saved=ref?locate(t,ref):null;
     const coords=to?[b.toLat,b.toLon]:[b.fromLat,b.fromLon];
     const xy=saved?.xy||coords;
     const caption=to?b.toPinName:b.fromPinName;
     const city=(rail?'':visit?b.city:b.subfrom)||saved?.city||
       (b.kind==='dining'?b.subfrom:'')||
       (typeof caption==='string'&&caption!==name?caption:'');
     const p={name,ic,category,tag,city};
     if(rail)p.cn=(to?b.subto:b.subfrom)||saved?.cn||'';
     if(xy.every(Number.isFinite)&&Math.abs(xy[0])<=85.051129&&Math.abs(xy[1])<=180)p.xy=xy.slice();
     const googleRef=saved?saved.googleRef:(to?b.toGoogleRef:b.fromGoogleRef);
     if(p.xy&&googleRef)p.googleRef=googleRef;
     const address=to?b.toAddress:b.fromAddress;
     if(!p.xy&&address)p.address=address;
     return {p,role,day:last?(b.until??b.day):b.day,time:(last?b.end:b.at)||''};
   };
   const targets=[target(false)];
   if(stay||rail&&b.to)targets.push(target(true));
   return targets;
 }
 // Keep stable IDs so independent devices repairing the same old ticket normally
 // produce the same trip. Never replace a user's pre-existing place by ID.
 function freshId(t,b,role){
   const id='bk_'+b.id+'_'+role;
   return id.length<=128&&!locate(t,id)?id:uid();
 }
 function original(t,id,b){
   const p=t.custom[id];
   if(!p||!b)return null;
   const legacy=p.flightOwner===b.id&&b.kind==='flight';
   if(p.bookingOwner!==b.id&&!legacy)return null;
   const day=p.bookingDay??p.flightDay,time=p.bookingTime??p.flightTime;
   const d=Number.isInteger(day)&&t.days[day];
   if(!d)return null;
   const index=d.stops.findIndex(s=>s[0]===id&&s[1]===time);
   if(index<0)return null;
   return {d,index,day,time,role:p.bookingRole||(p.isArrival?'arrival':'departure')};
 }
 const hasOther=(t,id,b)=>t.bookings.some(other=>other.id!==b.id&&other.point?.includes(id));
 function remove(t,b,keep=[]){
   for(const id of b?.point||[]){
     const auto=original(t,id,b);
     if(!auto||keep.includes(id)||hasOther(t,id,b))continue;
     auto.d.stops.splice(auto.index,1);
     if(!t.saved.includes(id)&&!t.days.some(d=>d.stops.some(s=>s[0]===id)))delete t.custom[id];
   }
 }
 function equivalent(t,id,at,a){
   const p=locate(t,id);
   if(!p||p.bookingOwner||p.flightOwner)return false;
   if(a.airport?.code)return sameAirport(p,a.airport);
   if(at&&a.time&&at!==a.time)return false;
   if(a.p.address&&a.p.address!==p.address)return false;
   if(a.p.xy&&(!p.xy||p.xy.some((n,i)=>Math.abs(n-a.p.xy[i])>0.00001)))return false;
   return canonical(p.name)===canonical(a.p.name);
 }
 // A direct edit to an automatic stop (for example, adding a memo) removes its
 // owner. Keep those changes through a subsequent reservation edit. A new date,
 // time or location changes only the corresponding fields of this linked stop.
 function manualLink(t,b,old,previous,a){
   for(const id of previous){
     const p=t.custom[id];
     if(!p||p.bookingOwner||p.flightOwner||p.bookingRole!==a.role||p.bookingKind!==b.kind)continue;
     if(hasOther(t,id,old)||t.saved.includes(id))continue;
     const last=a.role==='checkout'||a.role==='arrival',to=last&&b.kind!=='stay';
     const subject=to?'to':'from';
     if(old[subject]!==b[subject]||a.role==='route'&&old.to!==b.to)continue;
     const days=t.days.filter(d=>d.stops.some(s=>s[0]===id));
     if(days.length!==1)continue;
     const current=days[0],i=current.stops.findIndex(s=>s[0]===id),time=current.stops[i][1];
     const sameDay=a.day===(last?(old.until??old.day):old.day);
     const sameTime=a.time===((last?old.end:old.at)||'');
     if(!sameDay||!sameTime){
       current.stops.splice(i,1);
       insertStop(sameDay?current:t.days[a.day],id,sameTime?time:a.time);
     }
     const positionKeys=to?['placeTo','toLat','toLon','subto']:['placeFrom','fromLat','fromLon','subfrom'];
     positionKeys.push(to?'toGoogleRef':'fromGoogleRef');
     if(a.p.xy&&positionKeys.some(k=>(old[k]??'')!==(b[k]??''))){
       if(a.p.googleRef)p.googleRef=a.p.googleRef;else delete p.googleRef;
       p.xy=a.p.xy.slice();delete p.unlocated;delete p.address;
     }else if(!p.xy&&p.address===old[subject+'Address']){
       if(a.p.address)p.address=a.p.address;else delete p.address;
     }
     if(!to&&VISIT_TYPES[b.kind]&&(old.city??'')!==(b.city??'')&&(!p.city||p.city===old.city)){
       p.city=b.city||'';
     }
     return id;
   }
 }
 function attach(t,b,old){
   const targets=bookingTargets(t,b),flight=b.kind==='flight';
   const points=[],linked=[];
   if(flight)b.flightPlanRev=2;
   else{delete b.airportMode;delete b.flightPlanRev}
   delete b.airportDay;
   b.bookingPlanRev=1;
   const previous=old?.kind===b.kind?(old.point||[]):[];
   for(const a of targets){
     const d=t.days[a.day];
     if(!d)continue;
     const reusable=previous.find(id=>{
       const auto=original(t,id,old);
       return auto?.role===a.role&&!hasOther(t,id,old)&&!t.saved.includes(id)&&
         !t.days.some(day=>day!==auto.d&&day.stops.some(s=>s[0]===id));
     });
     // Reuse equivalent manual stops, including a place edited after linking.
     // A manually moved, renamed or annotated stop is never removed with a ticket.
     const retained=manualLink(t,b,old,previous,a);
     const existing=d.stops.find(([id,time])=>!points.includes(id)&&equivalent(t,id,time,a));
     let id=retained||existing?.[0];
     if(!id){
       id=reusable||freshId(t,b,a.role);
       const prior=reusable&&original(t,id,old);
       const moved=!prior||prior.day!==a.day||prior.time!==a.time;
       if(prior&&moved)prior.d.stops.splice(prior.index,1);
       const p={...a.p,bookingOwner:b.id,bookingKind:b.kind,bookingRole:a.role,bookingDay:a.day,bookingTime:a.time};
       if(!p.xy)p.unlocated=true;
       if(flight)Object.assign(p,{flightOwner:b.id,flightDay:a.day,flightTime:a.time,isArrival:a.role==='arrival'});
       t.custom[id]=p;
       if(moved){
         if(flight&&a.role==='arrival'&&!a.time&&targets.length===1)d.stops.unshift([id,'']);
         else insertStop(d,id,a.time);
       }
     }else if(!retained&&!existing[1]&&a.time)existing[1]=a.time;
     points.push(id);
     if(flight&&b.airportDay==null)b.airportDay=a.day;
     linked.push((a.day+1)+'일차'+(a.airport?.code?' '+a.airport.code:''));
   }
   remove(t,old,points);
   b.point=points;
   if(!points.length)return '예약을 저장했어요.';
   return [...new Set(linked)].join(' · ')+' 일정에 연결했어요.';
 }
 function repair(t){
   let count=0;
   if(!t||t.demo||window.jiguinFirebase?.family?.received(t.id))return count;
   for(const b of t.bookings){
     if(b.bookingPlanRev||b.example||b.point?.length||b.kind==='flight'&&b.airportMode==='off')continue;
     attach(t,b);
     count+=b.point.length;
   }
   return count;
 }
 function options(b){
   const options={auto:'여행지 공항 자동 선택',to:'도착 공항만',from:'출발 공항만',both:'출발 · 도착 공항 모두',off:'일정에 추가 안 함'};
   return '<div class="air-plan" hidden><label>일정에 추가<select name="airportMode">'+
    Object.entries(options).map(([k,v])=>'<option value="'+k+'" '+(k===b.airportMode?'selected':'')+'>'+v+'</option>').join('')+
    '</select></label><p class="air-hint" role="status"></p></div>';
 }
 function preview(form){
   const box=form.querySelector('.air-plan'),f=form.elements;
   box.hidden=f.kind.value!=='flight';
   if(box.hidden)return;
   const b={};
   for(const key of ['from','subfrom','to','subto','at','end','airportMode'])b[key]=f[key].value.trim();
   b.day=Number(f.day.value);b.until=Number(f.until.value);
   const targets=selection(trip(),b);
   const out=box.querySelector('p');
   out.textContent=b.airportMode==='off'?'예약에만 저장해요.':targets.length?
    targets.map(a=>(a.day+1)+'일차 · '+a.name+(a.code?' ('+a.code+')':' (위치 미지정)')+' · '+(a.time||'시각 미정')).join(' / '):
    '공항 이름만 입력해도 일정에 추가돼요. 공항이 확인되면 지도에도 표시해요.';
 }
 function bind(form){
   const update=()=>preview(form);
   form.addEventListener('input',e=>{if(['from','to','subfrom','subto','at','end'].includes(e.target.name))update()});
   form.addEventListener('change',update);
   form.addEventListener('flightlookup',update);
   update();
 }
 const visitDay=b=>b.kind==='flight'&&Number.isInteger(b.airportDay)&&trip().days[b.airportDay]?b.airportDay:b.day;
 return {selection,attach,remove,repair,options,bind,visitDay,resolve};
})();
