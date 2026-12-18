const PLACES = Object.create(null);
const LODGING_GUIDE = [];
const KIND = {rail:['기차','TrainFront'],flight:['항공','Plane'],stay:['숙소','Bed']};
const NAV = {home:['내 여행','Luggage'],plan:['일정','Map'],saved:['보관함','Bookmark'],bookings:['예약','NotebookTabs']};

// Single-venue reservations use the existing name, location and time fields.
const VISIT_TYPES={
 show: {label:'공연',icon:'MusicNotes',name:'공연명',place:'공연장',time:'공연 시작'},
 dining: {label:'식당',icon:'Utensils',name:'식당 이름',place:'지점 · 위치',time:'예약 시각'},
 entry: {label:'입장권',icon:'Admission',name:'입장권 이름',place:'장소',time:'입장 시각'},
 tour: {label:'투어·체험',icon:'Compass',name:'투어·체험 이름',place:'집합 장소',time:'시작 시각'},
 other: {label:'기타',icon:'Bookmark',name:'예약명',place:'장소',time:'예약 시각'}
};
for(const [key,v] of Object.entries(VISIT_TYPES))KIND[key]=[v.label,v.icon];
function visitMeta(b){
 return [b.guests?b.guests+'명':'',b.kind==='show'?b.seat:''].filter(Boolean).join(' · ');
}
function visitTime(b){
 if(b.at && b.end)return b.at+' – '+b.end;
 return b.at||(b.end?'종료 '+b.end:'');
}
