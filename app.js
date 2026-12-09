const $=s=>document.querySelector(s);
const L=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},S=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const DEF={vro:10,vto:60,vld:150,vri:10,hold:3};
let cfg={...DEF,...L('cfg',{url:'',token:''})},log=L('log',[]),pend=L('pend',[]),last=L('last',''),theme=L('theme','dark'),cur={},busy=false;
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
let ym=today().slice(0,7);
// 시트 컬럼과 같은 이름의 입력칸 (#f_키). pfto/pfld 값: ''=없음, '1'=주간, '1n'=야간
const TIMEK=['ro','ri','to','ld'],tv=v=>{const m=/^(\d+):(\d+)/.exec(v||'');return m?m[1].padStart(2,'0')+':'+m[2]:''};
let rwy={};
const TK=['flt','date','reg','dep','arr','div','ro','ri','to','ld','night','inst','rwy','ga','pfto','pfld','ma','crew'];
let types=L('types2',{main:['ILS','RNP','VISUAL'],etc:['ILS_PRM','LOC','VOR','LDA','CIRCLING']}),apprSel='',etcOpen=false,routes=L('routes',{});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const uid=()=>Math.random().toString(36).slice(2);
const mins=t=>{const m=/^(\d+):(\d+)/.exec(t||'');return m?+m[1]*60+ +m[2]:null};
const hm=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
function diff(a,b){const x=mins(a),y=mins(b);if(x==null||y==null)return'';return hm(((y-x)%1440+1440)%1440)}
const sum=a=>hm(a.reduce((s,t)=>s+(mins(t)||0),0));
// appr "방식 활주로" 분리: 목록에서 가장 긴 방식 이름부터 맞춤 ("ILS PRM 33L" 지원)
// 예전 "활주로 방식" 순서나 활주로만 있는 값도 허용
function parseAppr(s){
 s=(s||'').trim();const up=s.toUpperCase();
 const ts=[...types.main,...types.etc].sort((a,b)=>b.length-a.length);
 const f=ts.find(x=>up==x.toUpperCase()||up.startsWith(x.toUpperCase()+' '));
 if(f)return{type:f,rwy:s.slice(f.length).trim()};
 const e=ts.find(x=>up.endsWith(' '+x.toUpperCase()));
 if(e)return{type:e,rwy:s.slice(0,-e.length).trim()};
 return{type:'',rwy:s};
}
function renderAppr(){
 const b=t=>`<button type="button" data-t="${esc(t)}" class="${apprSel==t?'on':''}">${esc(t)}</button>`;
 $('#apprBtns').innerHTML=types.main.map(b).join('')+`<button type="button" data-etc="1" class="${types.etc.includes(apprSel)?'on':''}">etc</button>`;
 $('#apprEtc').innerHTML=types.etc.map(b).join('');
 $('#apprEtc').classList.toggle('hide',!etcOpen);
}
$('#apprBox').onclick=e=>{
 const t=e.target.closest('button');if(!t)return;
 if(t.dataset.etc)etcOpen=!etcOpen;else apprSel=apprSel==t.dataset.t?'':t.dataset.t;
 renderAppr();
};
function applyTheme(){
 document.documentElement.dataset.theme=theme;
 $('#btheme').textContent=theme=='dark'?'☀':'☾';
 $('meta[name=theme-color]').content=theme=='dark'?'#0d1620':'#f3f5f7';
}
function show(v){['vlist','vform','vcfg'].forEach(x=>$('#'+x).classList.toggle('hide',x!==v));scrollTo(0,0)}
function status(extra){$('#st').textContent=extra||`대기 ${pend.length}건 · 마지막 동기화 ${last||'없음'}`}
function items(){
 const a=pend.filter(p=>p.type=='add').map(p=>({...p.entry,block:diff(p.entry.ro,p.entry.ri),air:diff(p.entry.to,p.entry.ld),pid:p.id,wait:1}));
 const b=[...log].reverse().map(r=>({...r,wait:pend.some(p=>p.type=='update'&&p.row==r.row)}));
 return [...a.reverse(),...b];
}
const pfTag=(l,v)=>v?`<span class="pf">${l} <i class="chip${v=='1n'?' n':''}">PF</i></span>`:'';
function render(){
 const [y,m]=ym.split('-');
 $('#mlabel').textContent=`${y}년 ${+m}월`;
 const it=items().filter(r=>(r.date||'').slice(0,7)==ym);
 $('#msum').textContent=`${it.length}편 · Block ${sum(it.map(r=>r.block))} · Air ${sum(it.map(r=>r.air))} · 야간 ${sum(it.map(r=>r.night))}`;
 const el=$('#list');
 el.innerHTML=it.length?'':'<p class="empty">이 달의 기록이 없습니다.</p>';
 it.forEach(r=>{
  const d=document.createElement('div');d.className='card'+(r.wait?' pend':'');
  const ap=parseAppr(r.appr);
  d.innerHTML=`<div class="t"><b>${esc(r.flt)}</b><span>${esc(r.dep||'---')}→${esc(r.arr||'---')}</span><small>${esc(r.date.slice(5))}</small><span class="sp"></span>${pfTag('T/O',r.pfto)}${pfTag('L/D',r.pfld)}</div>
  <div class="tg"><div>R/O<b>${esc((r.ro||'--:--').replace('Z',''))}</b></div><div>T/O<b>${esc((r.to||'--:--').replace('Z',''))}</b></div><div>L/D<b>${esc((r.ld||'--:--').replace('Z',''))}</b></div><div>R/I<b>${esc((r.ri||'--:--').replace('Z',''))}</b></div></div>
  <div class="sub"><span>Block ${esc(r.block||'-')}</span><span>Air ${esc(r.air||'-')}</span><span>${esc(r.reg||'')}</span><span>${esc((ap.type+' '+ap.rwy).trim()||'-')}</span>${r.wait?'<span class="badge">전송 대기</span>':''}</div>`;
  d.onclick=()=>openForm(r);el.appendChild(d);
 });
 status();
}
function updDur(){
 $('#fblock').textContent=diff($('#f_ro').value,$('#f_ri').value)||'--:--';
 $('#fair').textContent=diff($('#f_to').value,$('#f_ld').value)||'--:--';
}
function openForm(r){
 cur=r?{pid:r.pid,row:r.pid?null:r.row}:{};
 $('#ftitle').textContent=r?(r.flt+' 수정'):'새 비행';
 TK.forEach(k=>{let v=r?r[k]||'':'';if(TIMEK.includes(k)||k=='night'||k=='inst')v=tv(v);$('#f_'+k).value=v});
 const ap=parseAppr(r&&r.appr);apprSel=ap.type;etcOpen=types.etc.includes(apprSel);renderAppr();$('#f_apprRwy').value=ap.rwy;
 if(!r)$('#f_date').value=today();
 $('#gpxr').textContent='';
 $('#brefill').classList.toggle('hide',!(r&&cur.row));
 updDur();sugRw();show('vform');grow();
}
function readForm(){
 const e={};TK.forEach(k=>e[k]=$('#f_'+k).value.trim());
 TIMEK.forEach(k=>{if(e[k])e[k]+='Z'});
 e.flt=e.flt.toUpperCase().replace(/\s/g,'');e.dep=e.dep.toUpperCase();e.arr=e.arr.toUpperCase();
 e.appr=(apprSel+' '+$('#f_apprRwy').value.trim().toUpperCase()).trim();
 return e;
}
function save(refill){
 const e=readForm();if(!e.flt||!e.date)return alert('편명과 날짜를 입력하세요');
 if(cur.pid){pend.find(p=>p.id==cur.pid).entry=e}
 else if(cur.row){
  pend=pend.filter(p=>!(p.type=='update'&&p.row==cur.row));pend.push({id:uid(),type:'update',row:cur.row,entry:e,refill:!!refill});
  const r=log.find(x=>x.row==cur.row);Object.assign(r,e,{block:diff(e.ro,e.ri),air:diff(e.to,e.ld)});
 }else pend.push({id:uid(),type:'add',entry:e});
 if(e.flt&&e.dep&&e.arr){routes[e.flt]={dep:e.dep,arr:e.arr};S('routes',routes)}
 S('pend',pend);S('log',log);ym=e.date.slice(0,7);render();show('vlist');
}
async function call(action,body,ms){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
 try{
  const q=action=='ping'||action=='list';
  const r=q?await fetch(`${cfg.url}?token=${encodeURIComponent(cfg.token)}&action=${action}`,{signal:c.signal})
          :await fetch(cfg.url,{method:'POST',signal:c.signal,body:JSON.stringify({token:cfg.token,action,...body})});
  const j=await r.json();if(!j.ok)throw new Error(j.error);return j;
 }finally{clearTimeout(t)}
}
async function sync(){
 if(busy)return;if(!cfg.url||!cfg.token)return openCfg();
 busy=true;$('#bsync').disabled=true;
 try{
  status('통신 확인 중…');
  try{await call('ping',{},8000)}catch(e){throw new Error('통신 안 됨 (비행기 모드/신호 확인 후 다시 누르세요)')}
  const list=[...pend];let i=0;
  for(const p of list){
   status(`전송 중 ${++i}/${list.length} (항공 데이터 조회 포함)`);
   await call(p.type,p.type=='add'?{entry:p.entry}:{row:p.row,entry:p.entry,refill:p.refill},45000);
   pend=pend.filter(x=>x.id!=p.id);S('pend',pend);
  }
  status('기록 불러오는 중…');
  const lr=await call('list',{},20000);log=lr.rows;S('log',log);
  if(lr.routes){routes=lr.routes;S('routes',routes)}
  if(lr.types&&lr.types.main&&lr.types.main.length){types=lr.types;S('types2',types);renderAppr()}
  last=new Date().toLocaleString('ko-KR',{hour12:false});S('last',last);render();
 }catch(e){status('⚠ '+e.message)}
 finally{busy=false;$('#bsync').disabled=false}
}
//<GPX>
function parseGpx(txt){
 const d=new DOMParser().parseFromString(txt,'application/xml');
 if(d.querySelector('parsererror'))throw new Error('GPX 형식 오류');
 const P=[];
 for(const n of d.getElementsByTagNameNS('*','trkpt')){
  const tm=n.getElementsByTagNameNS('*','time')[0];if(!tm)continue;
  const t=Date.parse(tm.textContent.trim());if(isNaN(t))continue;
  const sp=n.getElementsByTagNameNS('*','speed')[0];
  P.push({t,lat:+n.getAttribute('lat'),lon:+n.getAttribute('lon'),s:sp?+sp.textContent*3.6:NaN});
 }
 if(P.length<10)throw new Error('시간 정보가 있는 좌표가 부족합니다');
 return P.sort((a,b)=>a.t-b.t);
}
function buildSpeed(P){
 const R=6371000,rad=Math.PI/180;
 P.forEach((p,i)=>{
  if(Number.isFinite(p.s)){p.v=p.s;return}
  if(!i){p.v=0;return}
  const q=P[i-1],dt=(p.t-q.t)/1000;if(dt<=0){p.v=q.v;return}
  const a=Math.sin((p.lat-q.lat)*rad/2)**2+Math.cos(q.lat*rad)*Math.cos(p.lat*rad)*Math.sin((p.lon-q.lon)*rad/2)**2;
  p.v=2*R*Math.asin(Math.sqrt(a))/dt*3.6;
 });
 const s=P.map(p=>p.v);
 P.forEach((p,i)=>{const w=s.slice(Math.max(0,i-2),i+3).sort((x,y)=>x-y);p.v=w[w.length>>1]});
 return P;
}
function findRun(p,from,cond,minSec){
 let i=from;
 while(i<p.length){
  if(!cond(p[i].v)){i++;continue}
  let j=i;while(j<p.length&&cond(p[j].v))j++;
  if(p[j-1].t-p[i].t>=minSec*1000)return{i,j};
  i=j;
 }
 return null;
}
const zt=t=>new Date(t).toISOString().slice(11,16)+'Z';
function analyze(P,th){
 const p=buildSpeed(P),r={},n=[];
 const ro=findRun(p,0,v=>v>=th.vro,10);
 if(!ro)return{msg:'R/O를 찾지 못했습니다 (속도 '+th.vro+'km/h 이상 10초 지속 구간 없음)'};
 r.ro=zt(p[ro.i].t);
 const to=findRun(p,ro.i,v=>v>=th.vto,5);
 if(!to)n.push('T/O: '+th.vto+'km/h 이상 구간 없음');
 else{
  r.to=zt(p[to.i].t);
  const air=findRun(p,to.i,v=>v>=th.vld+50,5);
  const ld=air&&findRun(p,air.j,v=>v<th.vld,5);
  if(!ld)n.push('L/D: 착륙 후 '+th.vld+'km/h 미만 구간 없음 (기록이 착륙 전에 끝났을 수 있음)');
  else{
   r.ld=zt(p[ld.i].t);
   // R/I는 착륙 이후에만 탐색: 정지 구간이 hold분 이상 이어질 때, 그 시작 시각
   const ri=findRun(p,ld.i,v=>v<th.vri,th.hold*60);
   if(ri)r.ri=zt(p[ri.i].t);else n.push('R/I: '+th.hold+'분 이상 정지한 구간 없음');
  }
 }
 r.msg=['R/O '+r.ro,'T/O '+(r.to||'-'),'L/D '+(r.ld||'-'),'R/I '+(r.ri||'-')].join(' · ')+(n.length?'\n⚠ '+n.join('\n⚠ '):'')+'\n(좌표 '+P.length+'개, '+zt(P[0].t)+'~'+zt(P[P.length-1].t)+')';
 return r;
}
//</GPX>
function openCfg(){
 $('#c_url').value=cfg.url;$('#c_tok').value=cfg.token;
 Object.keys(DEF).forEach(k=>$('#c_'+k).value=cfg[k]);show('vcfg');
}
$('#bgpx').onclick=()=>$('#gpxf').click();
$('#gpxf').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{
  const r=analyze(parseGpx(await f.text()),cfg);
  ['ro','to','ld','ri'].forEach(k=>{if(r[k])$('#f_'+k).value=r[k].replace('Z','')});
  $('#gpxr').textContent=r.msg;updDur();
 }catch(err){$('#gpxr').textContent='⚠ '+err.message}
 e.target.value='';
};
['ro','ri','to','ld'].forEach(k=>$('#f_'+k).addEventListener('input',updDur));
$('#f_flt').addEventListener('change',()=>{
 const r=routes[$('#f_flt').value.trim().toUpperCase().replace(/\s/g,'')];
 if(r&&!$('#f_dep').value&&!$('#f_arr').value){$('#f_dep').value=r.dep;$('#f_arr').value=r.arr;sugRw()}
});
function grow(){const t=$('#f_crew');t.style.height='auto';t.style.height=t.scrollHeight+'px'}
$('#f_crew').addEventListener('input',grow);
// 공항 코드(IATA/ICAO)로 활주로 후보 표시: runways.json (OurAirports, 공개 데이터)
function sugRw(){
 [['TO','dep','rwy'],['LD','arr','apprRwy']].forEach(([id,ap,inp])=>{
  const list=rwy[$('#f_'+ap).value.trim().toUpperCase()]||[],cur=$('#f_'+inp).value.trim().toUpperCase(),el=$('#sug'+id);
  el.innerHTML=list.length?`<span class="cap">${id=='TO'?'T/O':'L/D'}</span>`+list.map(x=>`<button type="button" data-v="${x}" class="${x==cur?'on':''}">${x}</button>`).join(''):'';
  el.classList.toggle('hide',!list.length);
 });
}
[['sugTO','rwy'],['sugLD','apprRwy']].forEach(([id,inp])=>$('#'+id).onclick=e=>{
 const b=e.target.closest('button');if(!b)return;const i=$('#f_'+inp);
 i.value=i.value.trim().toUpperCase()==b.dataset.v?'':b.dataset.v;sugRw();
});
['dep','arr','rwy','apprRwy'].forEach(k=>$('#f_'+k).addEventListener('input',sugRw));
fetch('runways.json').then(r=>r.json()).then(j=>{rwy=j;sugRw()}).catch(()=>{});
$('#bfr').onclick=()=>{
 const f=$('#f_flt').value.trim().toUpperCase().replace(/\s/g,'');
 if(!f)return alert('편명을 먼저 입력하세요');
 navigator.clipboard&&navigator.clipboard.writeText(f).catch(()=>{});
 const web='https://www.flightradar24.com/data/flights/'+f.toLowerCase();
 if(/Android/i.test(navigator.userAgent)){
  location.href='intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.flightradar24free;S.browser_fallback_url='+encodeURIComponent(web)+';end';
 }else{
  location.href='flightradar24://';
  setTimeout(()=>{if(!document.hidden)open(web,'_blank')},1500);
 }
 $('#gpxr').textContent='편명 '+f+' 복사됨 — FR24 검색창에 붙여넣으세요';
};
function moveMonth(d){const[y,m]=ym.split('-').map(Number),x=new Date(y,m-1+d,1);ym=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0');render()}
$('#bprev').onclick=()=>moveMonth(-1);$('#bnext').onclick=()=>moveMonth(1);
$('#btheme').onclick=()=>{theme=theme=='dark'?'light':'dark';S('theme',theme);applyTheme()};
$('#bsync').onclick=sync;$('#bnew').onclick=()=>openForm();$('#bcancel').onclick=()=>show('vlist');
$('#bsave').onclick=()=>save(false);$('#brefill').onclick=()=>save(true);
$('#bcfg').onclick=openCfg;$('#bcb').onclick=()=>show('vlist');
$('#bcs').onclick=()=>{
 cfg={url:$('#c_url').value.trim(),token:$('#c_tok').value.trim()};
 Object.keys(DEF).forEach(k=>cfg[k]=+$('#c_'+k).value||DEF[k]);
 S('cfg',cfg);show('vlist');
};
addEventListener('online',()=>status('신호 감지됨 — 연결이 안정되면 동기화를 누르세요'));
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
applyTheme();renderAppr();render();if(!cfg.url)openCfg();
