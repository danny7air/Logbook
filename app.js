const $=s=>document.querySelector(s);
const L=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},S=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const DEF={vro:10,vto:100,vair:200,vld:150,vri:10,hold:7};
// 앱 버전. 저장소의 version.txt 숫자를 올리면 GitHub Actions가 이 줄을 자동으로 고침 (이 줄 형식은 그대로 둘 것)
const APP_VERSION='1.0.10';
let sver=L('sver','');   // 서버 본 코드 버전. Sync 때 서버가 알려 줌(Code.js의 CODE_VERSION)
// 버전 비교: a가 크면 1, 같으면 0, 작으면 -1 (점으로 나눠 숫자로 비교하므로 1.10.0 > 1.9.0)
const cmpVer=(a,b)=>{const x=String(a||'').split('.').map(Number),y=String(b||'').split('.').map(Number);
 for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d>0?1:-1}return 0};
const verText=()=>APP_VERSION;
let cfg={...DEF,...L('cfg',{url:'',token:''})},books=L('books',['LOG']),book=L('book','LOG'),logs=L('logs',null)||{[L('book','LOG')]:L('log',[])},log,pend=L('pend',[]),last=L('last',''),theme=L('theme','dark'),cur={},busy=false;
log=logs[book]||[];
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
let ym=today().slice(0,7);
// 시트 컬럼과 같은 이름의 입력칸 (#f_키). pfto/pfld 값: ''=없음, '1'=주간, '1n'=야간
const TIMEK=['ro','ri','to','ld'],tv=v=>{const m=/^(\d+):(\d+)/.exec(v||'');return m?m[1].padStart(2,'0')+':'+m[2]:''};
let rwy={},aptver=L('aptver',''),apts=L('apts',[]);   // 공항 목록: airports.json (GitHub) 에서 받아 폰에 저장
let sel=new Set(),selMode=false,Q='',curItem=null,curMap=new Map();
const ikey=r=>r.pid?'p'+r.pid:(r.id?'i'+r.id:'r'+r.row);
const TK=['flt','date','reg','ac','dep','arr','div','duty','cmp','ro','ri','to','ld','night','inst','rwy','ga','pfto','pfld','ma','remark'];
// Duty: DATA 시트 K열(직책), L열(승무 구성), M열(PIC 비율). 동기화하면 시트 값으로 갱신됨 (기본값은 시트와 동일)
let duty=L('duty2',{pos:['CAP','F/O'],crew:[{n:'C+F',r:1},{n:'2C+1F',r:'2/3'},{n:'2C+2F',r:'1/2'}]});
const rat=v=>{if(typeof v=='number')return v;const m=/^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(v||'');return m?+m[1]/+m[2]:(parseFloat(v)||0)};
// PIC = Block × 비율, Duty가 CAP이고 Crew가 선택됐을 때만 (분 단위 반올림). 아니면 null
const zeroCrew=c=>{const x=duty.crew.find(z=>z.n==c);return !!x&&String(x.r).trim()!==''&&rat(x.r)===0};
function picMin(block,d,c){
 const b=mins(block),x=duty.crew.find(z=>z.n==c);
 if(b!=null&&zeroCrew(c))return 0;
 if(b==null||d!=='CAP'||!x)return null;
 return Math.round(b*rat(x.r));
}
const picOf=r=>picMin(r.block,r.duty,r.cmp);
function fillDuty(){
 const c=$('#f_cmp').value;
 $('#f_cmp').innerHTML='<option value="">선택</option>'+duty.crew.map(x=>`<option>${esc(x.n)}</option>`).join('');
 $('#f_cmp').value=c;
 renderDuty();
}
// Duty는 선택창 대신 버튼(CAP, F/O). 같은 버튼을 다시 누르면 선택 해제
function renderDuty(){
 const v=$('#f_duty').value;
 $('#dutyBtns').innerHTML=duty.pos.map(x=>`<button type="button" data-d="${esc(x)}" class="${v==x?'on':''}">${esc(x)}</button>`).join('');
}
$('#dutyBtns').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const h=$('#f_duty');h.value=h.value==b.dataset.d?'':b.dataset.d;
 renderDuty();updDur();
};
let types=L('types2',{main:['ILS','RNP','VISUAL'],etc:['ILS_PRM','LOC','VOR','LDA','CIRCLING']}),apprSel='',etcOpen=false,routes=L('routes',{}),fleet=L('fleet',{});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const uid=()=>Math.random().toString(36).slice(2);
// 비행 한 건마다 붙는 고유 ID (시트 Z열). 수정/삭제는 행 번호가 아니라 이 ID로 찾음
// 12자리(영소문자+숫자) 무작위 ID. 36^12 ≈ 4.7×10^18 가지라서 1만 건이어도 겹칠 확률은 사실상 0
// 시트 Z열에는 "ID_01", "ID_02"처럼 수정할 때마다 번호가 하나씩 올라가는 형태로 저장됨
const nid=()=>{const A='0123456789abcdefghijklmnopqrstuvwxyz',b=new Uint8Array(12);
 if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(b);else b.forEach((_,i)=>b[i]=Math.random()*256);
 return [...b].map(x=>A[x%36]).join('')};
const baseId=s=>String(s||'').replace(/_\d+$/,'');
const verOf=s=>{const m=/_(\d+)$/.exec(String(s||''));return m?+m[1]:1};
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
 $('#apprEtc').innerHTML=types.etc.map(b).join('')+'<button type="button" class="add" data-new="1">직접입력</button>';
 $('#apprEtc').classList.toggle('hide',!etcOpen);
}
$('#apprBox').onclick=e=>{
 const t=e.target.closest('button');if(!t||!(t.dataset.t||t.dataset.etc||t.dataset.new))return;
 if(t.dataset.new){$('#apprNew').classList.toggle('hide');$('#apprNewIn').focus();return}
 if(t.dataset.etc)etcOpen=!etcOpen;else apprSel=apprSel==t.dataset.t?'':t.dataset.t;
 renderAppr();
};
// Approach 직접입력: 목록에 없는 방식을 추가하면 etc 목록에 들어가고, 동기화 때 DATA 시트 H열에도 추가됨
function addApprType(){
 const inp=$('#apprNewIn'),n=inp.value.trim().toUpperCase().replace(/\s+/g,'_');
 if(!n)return;
 const ex=[...types.main,...types.etc].find(x=>x.toUpperCase()==n);
 if(!ex){types.etc.push(n);S('types2',types);pend.push({id:uid(),type:'addtype',book,name:n});S('pend',pend);status()}
 apprSel=ex||n;etcOpen=types.etc.includes(apprSel);
 inp.value='';$('#apprNew').classList.add('hide');renderAppr();
}
$('#apprNewAdd').onclick=addApprType;
$('#apprNewIn').addEventListener('keydown',e=>{if(e.key=='Enter'){e.preventDefault();addApprType()}});
// ---- 폰 연결 링크/QR: 앱주소#u=웹앱주소&t=토큰 → 설정 자동 입력 ----
function parseSetup(s){
 s=String(s||'');const i=s.indexOf('#');if(i<0)return null;
 const q=new URLSearchParams(s.slice(i+1)),u=(q.get('u')||'').trim(),t=(q.get('t')||'').trim();
 return u&&t&&/^https:\/\/script\.google\.com\//.test(u)?{url:u,token:t}:null;
}
function applySetup(){
 const p=parseSetup(location.hash);if(!p)return false;
 history.replaceState(null,'',location.pathname+location.search);   // 주소창에서 토큰 지우기
 if(cfg.url&&cfg.url!==p.url&&!confirm('다른 로그북으로 연결을 바꿉니다. 계속할까요?'))return false;
 cfg={...cfg,...p};S('cfg',cfg);show('vlist');status('연결되었습니다 — 동기화합니다');sync();
 return true;
}
addEventListener('hashchange',applySetup);
function applyTheme(){
 document.documentElement.dataset.theme=theme;
 $('#btheme').textContent=theme=='dark'?'☀':'☾';
 $('meta[name=theme-color]').content=theme=='dark'?'#0d1620':'#f3f5f7';
}
function show(v){if(v!=='vlist')exitSel();['vlist','vform','vcfg'].forEach(x=>$('#'+x).classList.toggle('hide',x!==v));scrollTo(0,0)}
const pb=p=>p.book||books[0];
const saveLog=()=>{logs[book]=log;S('logs',logs)};
function setBook(b){book=b;S('book',b);log=logs[b]||[];render();if(!logs[b])status('이 로그북은 아직 불러오지 않았습니다 — 동기화를 누르세요')}
function status(extra){
 const el=$('#st');
 if(extra){el.textContent=extra;return}
 el.innerHTML=(pend.length?`<span class="pendb">대기 ${pend.length}건</span> `:'대기 0건 ')+`· 마지막 동기화 ${esc(last||'없음')}`;
}
function items(){
 const a=pend.filter(p=>p.type=='add'&&pb(p)==book).map(p=>({...p.entry,block:diff(p.entry.ro,p.entry.ri),air:diff(p.entry.to,p.entry.ld),pid:p.id,wait:1}));
 const b=[...log].reverse().map(r=>({...r,wait:pend.some(p=>p.type=='update'&&pb(p)==book&&(r.id?p.rid==baseId(r.id):p.row==r.row))}));
 return [...a.reverse(),...b].map(r=>zeroCrew(r.cmp)?{...r,block:r.block&&'00:00',air:r.air&&'00:00'}:r);
}
const pfTag=(l,v)=>v?`<span class="pf">${l} <i class="chip${v=='1n'?' n':''}">${v=='1n'?'PF-N':'PF'}</i></span>`:'';
function render(){
 const [y,m]=ym.split('-');
 $('#bname').textContent=book;
 $('#mlabel').textContent=`${y}년 ${+m}월 ▾`;$('#mpick').value=ym;
 const all=items();all.forEach(r=>r.pic=picOf(r));
 const q=Q.toLowerCase(),dd=r=>r.date||'';
 const it=q?all.filter(r=>[r.flt,r.dep,r.arr,r.div,r.reg,r.remark].some(v=>String(v||'').toLowerCase().includes(q))).sort((a,b)=>dd(b)<dd(a)?-1:dd(b)>dd(a)?1:0):all.filter(r=>dd(r).slice(0,7)==ym);
 curMap=new Map(all.map(r=>[ikey(r),r]));
 $('#vlist').classList.toggle('srch',!!q);
 if(q)$('#mlabel').textContent='Search: '+Q;
 const cut=new Date(Date.now()-new Date().getTimezoneOffset()*6e4-90*864e5).toISOString().slice(0,10),td=today();
 let n1=0,n2=0;all.forEach(r=>{if(r.date>=cut&&r.date<=td){if(r.pfto)n1++;if(r.pfld)n2++}});
 $('#m90').textContent=`Last 90 days: TO ${n1}, LD ${n2}`;
 $('#mtot').innerHTML=`TOTAL PIC <b>${hm(all.reduce((s,r)=>s+(r.pic||0),0))}</b>`;
 $('#msum').innerHTML=`<b>${it.length}</b> FLT · BT <b>${sum(it.map(r=>r.block))}</b> AT <b>${sum(it.map(r=>r.air))}</b>`;
 const el=$('#list');
 el.innerHTML=it.length?'':`<p class="empty">${q?'검색 결과가 없습니다.':'이 달의 기록이 없습니다.'}</p>`;
 it.forEach(r=>{
  const d=document.createElement('div');d.className='card'+(r.wait?' pend':'');d.dataset.k=ikey(r);
  const ap=parseAppr(r.appr),apt=(ap.type+' '+ap.rwy).trim(),dt=r.date||'';
  d.innerHTML=`<i class="ck"></i><div class="t"><div class="dt"><span>${esc(dt.slice(5))}</span><span class="yr">(${esc(dt.slice(0,4))})</span><span class="rg">${esc(r.reg||'')}</span></div><b>${esc(r.flt)}</b><span class="rt"><span>${esc(r.dep||'---')}→${esc(r.arr||'---')}</span>${r.ga||r.div?`<span class="ev">${r.ga?'<i class="chip n">G/A</i>':''}${r.div?'<i class="chip n">DIV</i>':''}</span>`:''}</span><span class="sp"></span>${pfTag('TO',r.pfto)}${pfTag('LD',r.pfld)}</div>
  <div class="tg"><div>R/O<b>${esc((r.ro||'--:--').replace('z',''))}</b></div><div>T/O<b>${esc((r.to||'--:--').replace('z',''))}</b></div><div>L/D<b>${esc((r.ld||'--:--').replace('z',''))}</b></div><div>R/I<b>${esc((r.ri||'--:--').replace('z',''))}</b></div></div>
  <div class="sub"><span>Block <b>${esc(r.block||'-')}</b></span><span>Air <b>${esc(r.air||'-')}</b></span>${r.pic!=null?`<span>PIC <b>${hm(r.pic)}</b></span>`:''}</div>
  <div class="sub ap"><span>${esc(apt||'-')}</span>${r.wait?'<span class="badge">전송 대기</span>':''}</div>`;
  bindCard(d,r);el.appendChild(d);
 });
 applySel();
 status();
}
// ---- 선택/삭제 ----
function applySel(){
 sel.forEach(k=>{if(!curMap.has(k))sel.delete(k)});
 if(selMode&&!sel.size)selMode=false;
 $('#list').classList.toggle('selmode',selMode);
 $('#vlist').classList.toggle('selm',selMode);
 $('#selbar').classList.toggle('hide',!selMode);
 document.querySelectorAll('#list .card').forEach(c=>c.classList.toggle('sel',sel.has(c.dataset.k)));
 $('#seld').textContent='Delete ('+sel.size+')';
}
function exitSel(){selMode=false;sel.clear();applySel()}
// 카드 제스처: 왼쪽으로 스와이프 = 삭제 확인, 길게 누르기 = 선택 모드, 탭 = 열기/선택 토글
function bindCard(d,r){
 const k=ikey(r);let x0=0,y0=0,dx=0,id=null,tm=0,sw=false,sup=0;
 const reset=()=>{d.style.transition='transform .18s';d.style.transform='';setTimeout(()=>{d.style.transition=''},200)};
 d.addEventListener('pointerdown',e=>{
  if(!e.isPrimary){clearTimeout(tm);id=null;return}
  if(e.pointerType=='mouse'&&e.button!==0)return;
  x0=e.clientX;y0=e.clientY;dx=0;sw=false;id=e.pointerId;clearTimeout(tm);
  if(!selMode)tm=setTimeout(()=>{sup=Date.now()+600;id=null;selMode=true;sel.add(k);applySel();navigator.vibrate&&navigator.vibrate(30)},500);
 });
 d.addEventListener('pointermove',e=>{
  if(e.pointerId!==id)return;
  const mx=e.clientX-x0,my=e.clientY-y0;
  if(Math.abs(mx)>8||Math.abs(my)>8)clearTimeout(tm);
  if(selMode)return;
  if(!sw&&mx<-12&&Math.abs(mx)>Math.abs(my)*1.5){sw=true;try{d.setPointerCapture(e.pointerId)}catch{}}
  if(sw){dx=Math.min(0,mx);d.style.transform=`translateX(${dx}px)`}
 });
 const end=(e,cancel)=>{
  clearTimeout(tm);
  if(e.pointerId!==id)return;id=null;
  if(sw){sup=Date.now()+400;const go=!cancel&&dx<-90;sw=false;reset();if(go)askDelete([r])}
 };
 d.addEventListener('pointerup',e=>end(e,false));
 d.addEventListener('pointercancel',e=>end(e,true));
 d.addEventListener('contextmenu',e=>e.preventDefault());
 d.onclick=()=>{
  if(Date.now()<sup)return;
  if(selMode){sel.has(k)?sel.delete(k):sel.add(k);applySel()}else openForm(r);
 };
}
function ask(msg){
 return new Promise(res=>{
  $('#dmsg').textContent=msg;$('#dlg').classList.remove('hide');
  const f=v=>{$('#dlg').classList.add('hide');$('#dyes').onclick=$('#dno').onclick=$('#dlg').onclick=null;res(v)};
  $('#dyes').onclick=()=>f(true);$('#dno').onclick=()=>f(false);
  $('#dlg').onclick=e=>{if(e.target.id=='dlg')f(false)};
 });
}
async function askDelete(a){
 if(!a.length)return;
 const t=r=>`${r.flt} ${r.dep||'---'}→${r.arr||'---'} (${(r.date||'').slice(5)})`;
 if(await ask(a.length==1?`Delete ${t(a[0])}?`:`Delete ${a.length} flights?`))doDelete(a);
}
// 전송 전 입력(add)은 대기열에서 바로 제거, 시트에 있는 행은 삭제 요청을 대기열에 넣음 (동기화 때 전송)
// ID가 있는 행은 ID로, 아직 ID를 받지 못한 옛 행은 행 번호로 삭제
function doDelete(a){
 const ids=[],rows=[];
 a.forEach(r=>{
  if(r.pid)pend=pend.filter(p=>p.id!=r.pid);
  else if(r.id)ids.push({id:baseId(r.id),flt:r.flt,date:r.date});
  else if(r.row)rows.push({row:r.row,flt:r.flt,date:r.date});
 });
 if(ids.length){
  const is=new Set(ids.map(x=>x.id));
  log=log.filter(x=>!is.has(baseId(x.id)));
  pend=pend.filter(p=>!(p.type=='update'&&p.rid&&is.has(p.rid)));
  pend.push({id:uid(),type:'delete',book,ids});
 }
 if(rows.length){
  const rs=new Set(rows.map(x=>x.row));
  log=log.filter(x=>x.id||!rs.has(x.row));
  pend.push({id:uid(),type:'delete',book,rows});
 }
 S('pend',pend);saveLog();exitSel();render();
}
// 시트에서 행이 삭제되면 그 아래 행 번호가 당겨지므로, 대기 중인 수정/삭제의 행 번호도 맞춤
function shiftRows(b,done){
 if(!done.length)return;
 const adj=n=>n-done.filter(d=>d<n).length;
 pend.forEach(q=>{
  if(pb(q)!=b)return;
  if(q.type=='update')q.row=adj(q.row);
  else if(q.type=='delete'&&q.rows)q.rows.forEach(x=>x.row=adj(x.row));
 });
}
function updDur(){
 $('#fblock').textContent=diff($('#f_ro').value,$('#f_ri').value)||'--:--';
 $('#fair').textContent=diff($('#f_to').value,$('#f_ld').value)||'--:--';
if(zeroCrew($('#f_cmp').value))['fblock','fair'].forEach(i=>{const el=$('#'+i);if(el.textContent!='--:--')el.textContent='00:00'});
 const p=picMin(diff($('#f_ro').value,$('#f_ri').value),$('#f_duty').value,$('#f_cmp').value);
 $('#fpic').textContent=p==null?'--:--':hm(p);
}
function openForm(r){
 cur=r?{pid:r.pid,row:r.pid?null:r.row}:{};
 $('#ftitle').textContent=r?(r.flt+' 수정'):'새 비행';
 TK.forEach(k=>{let v=r?r[k]||'':'';if(TIMEK.includes(k)||k=='night'||k=='inst')v=tv(v);$('#f_'+k).value=v});
 $('#f_ac').dataset.auto=$('#f_ac').dataset.user='0';showDiv(!!(r&&(r.ga||r.div)));if(r&&!r.ac)fillAc();
 renderDuty();$('#apprNew').classList.add('hide');
 const ap=parseAppr(r&&r.appr);apprSel=ap.type;etcOpen=types.etc.includes(apprSel);renderAppr();$('#f_apprRwy').value=ap.rwy;
 if(!r)$('#f_date').value=today();
 $('#gpxr').textContent='';
 $('#brefill').classList.toggle('hide',!(r&&cur.row));
 curItem=r||null;$('#bdel').classList.toggle('hide',!r);
 ['rwy','apprRwy'].forEach(k=>$('#s_'+k).dataset.x='0');
 updDur();rwSync();show('vform');grow();
}
// REG가 목록에 있으면 기종 자동 입력. REG를 바꾸면 자동으로 넣었던 값은 지움
function fillAc(){
 const a=$('#f_ac'),t=fleet[$('#f_reg').value.toUpperCase().replace(/\s/g,'')];
 if(t){a.value=t;a.dataset.auto='1';a.dataset.user='0'}else if(a.dataset.auto=='1'){a.value='';a.dataset.auto='0'}
}
$('#f_reg').addEventListener('input',fillAc);
$('#f_ac').addEventListener('input',e=>{e.target.dataset.auto='0';e.target.dataset.user='1'});
// DIV, G/A 칸 열고 닫기
function showDiv(on){$('#divBox').classList.toggle('hide',!on);$('#bdiv').setAttribute('aria-expanded',on)}
$('#bdiv').onclick=()=>showDiv($('#divBox').classList.contains('hide'));
function readForm(){
 const e={};TK.forEach(k=>e[k]=$('#f_'+k).value.trim());
 TIMEK.forEach(k=>{if(e[k])e[k]+='z'});
 e.flt=e.flt.toUpperCase().replace(/\s/g,'');e.dep=e.dep.toUpperCase();e.arr=e.arr.toUpperCase();
 e.reg=e.reg.toUpperCase().replace(/\s/g,'');e.ac=e.ac.toUpperCase();e.rwy=e.rwy.toUpperCase();e.div=e.div.toUpperCase();
 e.appr=(apprSel+' '+$('#f_apprRwy').value.trim().toUpperCase()).trim();
 return e;
}
function save(refill){
 const e=readForm();if(!e.flt||!e.date)return alert('편명과 날짜를 입력하세요');
// 기종을 직접 고쳤으면 DATA 시트 목록도 바꾸도록 표시
 if(e.ac&&$('#f_ac').dataset.user=='1')e.acSet=1;
 const keepSet=o=>{if(o&&o.acSet&&o.reg==e.reg&&o.ac==e.ac)e.acSet=1};
  if(cur.pid){const p=pend.find(p=>p.id==cur.pid);keepSet(p.entry);e.id=p.entry.id||nid();p.entry=e}
 else if(cur.row){
  const r=log.find(x=>x.row==cur.row);
  pend.filter(p=>p.type=='update'&&pb(p)==book&&(r.id?p.rid==baseId(r.id):p.row==cur.row)).forEach(p=>keepSet(p.entry));
  pend=pend.filter(p=>!(p.type=='update'&&pb(p)==book&&(r.id?p.rid==baseId(r.id):p.row==cur.row)));
  pend.push({id:uid(),type:'update',book,row:cur.row,rid:baseId(r.id),bv:r.id?verOf(r.id):0,entry:e,refill:!!refill});
  Object.assign(r,e,{block:diff(e.ro,e.ri),air:diff(e.to,e.ld)});
 }else{e.id=nid();pend.push({id:uid(),type:'add',book,entry:e})}
 if(e.flt&&e.dep&&e.arr){routes[e.flt]={dep:e.dep,arr:e.arr};S('routes',routes)}
 if(e.reg&&e.ac&&(e.acSet||!fleet[e.reg])){fleet[e.reg]=e.ac;S('fleet',fleet)}
 S('pend',pend);saveLog();ym=e.date.slice(0,7);render();show('vlist');
}
async function call(action,body,ms){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
 try{
  const q=action=='ping'||action=='list'||action=='runways';
  const r=q?await fetch(`${cfg.url}?token=${encodeURIComponent(cfg.token)}&action=${action}&app=${encodeURIComponent(APP_VERSION)}&sheet=${encodeURIComponent((body&&body.sheet)||'')}`,{signal:c.signal})
          :await fetch(cfg.url,{method:'POST',signal:c.signal,body:JSON.stringify({token:cfg.token,action,...body})});
  let j;try{j=await r.json()}catch{throw Object.assign(new Error('서버 응답이 올바르지 않음 (웹앱 URL이 /exec 인지, 배포 액세스가 "모든 사용자"인지 확인)'),{server:1})}
  if(!j.ok)throw Object.assign(new Error('서버: '+j.error),{server:1});return j;
 }finally{clearTimeout(t)}
}
// ---- 버전 업데이트 ----
// 서버 버전이 앱보다 높을 때만 업데이트. 같거나 낮으면(서버 반영이 늦는 경우) 아무것도 안 함
// 같은 서버 버전으로는 한 번만 시도 (새로 불러온 뒤에도 앱이 옛 버전이면 반복하지 않음)
// 같은 서버 버전으로는 10분에 한 번까지만 다시 시도 (GitHub 반영이 늦은 경우 대비)
const needUpdate=()=>{if(!sver||cmpVer(sver,APP_VERSION)<=0)return false;const t=L('updTried',null);return !(t&&t.v===sver&&Date.now()-t.at<6e5)};
const onList=()=>$('#vform').classList.contains('hide')&&$('#vcfg').classList.contains('hide');
async function reloadApp(){
 if(!onList())return status('새 버전 '+sver+'이 있습니다 — 입력을 마치고 목록 화면에서 Sync하면 업데이트됩니다');
 S('updTried',{v:sver,at:Date.now()});
 try{const r=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration();if(r)await r.update()}catch{}
 location.reload();
}
async function sync(){
 if(busy)return;if(!cfg.url||!cfg.token)return openCfg();
 busy=true;$('#bsync').disabled=true;
 try{
  status('통신 확인 중…');
  try{const pj=await call('ping',{},15000);if(pj.ver){sver=String(pj.ver);S('sver',sver);$('#ver').textContent=verText()}}catch(e){throw new Error(e.server?e.message:'통신 실패: '+(e.name=='AbortError'?'시간 초과(15초)':e.message)+' — 웹앱 URL과 배포 설정을 확인하세요')}
  const list=[...pend];let i=0,skip=0;const conf=[];
  for(const p of list){
   status(`전송 중 ${++i}/${list.length} (항공 데이터 조회 포함)`);
   if(p.type=='delete'){
    const j=await call('delete',{sheet:pb(p),ids:p.ids,rows:p.rows},45000);
    skip+=(j.skipped||[]).length;shiftRows(pb(p),(p.ids?j.rows:j.done)||[]);
   }else if(p.type=='addtype'){
    await call('addtype',{sheet:pb(p),name:p.name},20000);
   }else{
    const j=await call(p.type,p.type=='add'?{sheet:pb(p),entry:p.entry}:{sheet:pb(p),row:p.row,rid:p.rid,bv:p.bv,entry:p.entry,refill:p.refill},45000);
    if(j.missing)skip++;
    if(j.conflict)conf.push((p.entry.flt||'')+' '+(p.entry.date||'').slice(5));
   }
   pend=pend.filter(x=>x.id!=p.id);S('pend',pend);
  }
  status('기록 불러오는 중…');
  const lr=await call('list',{sheet:book},20000);
  if(lr.books&&lr.books.length){books=lr.books;S('books',books)}
  if(lr.book)book=lr.book;S('book',book);log=lr.rows;saveLog();
  if(lr.fleet){fleet=lr.fleet;pend.forEach(p=>{const e=p.entry;if(e&&e.reg&&e.ac&&(e.acSet||!fleet[e.reg]))fleet[e.reg]=e.ac});S('fleet',fleet)}
  if(lr.routes){routes=lr.routes;S('routes',routes)}
  if(lr.duty&&lr.duty.pos&&lr.duty.crew&&lr.duty.crew.length){duty=lr.duty;S('duty2',duty);fillDuty()}
  status('공항 목록 확인 중…');await loadAirports();
  if(lr.types&&lr.types.main&&lr.types.main.length){types=lr.types;S('types2',types);renderAppr()}
  last=new Date().toLocaleString('ko-KR',{hour12:false});S('last',last);render();{const m=[];
   if(skip)m.push(skip+'건은 시트에서 찾지 못하거나 내용이 달라 반영하지 않았습니다');
   if(conf.length)m.push(conf.length+'건은 다른 기기에서 먼저 수정되어 반영하지 않았습니다 ('+conf.join(', ')+')');
   if(m.length)status('⚠ '+m.join(' / '));
   // 전송·불러오기가 모두 끝난 뒤에 업데이트 (대기열은 이미 비었거나 폰에 저장돼 있음)
   if(needUpdate()){
    if(onList()){status((m.length?'⚠ '+m.join(' / ')+' / ':'')+'새 버전 '+sver+'이 있어 업데이트합니다…');setTimeout(reloadApp,m.length?4000:1200)}
    else status('새 버전 '+sver+'이 있습니다 — 입력을 마치고 목록 화면에서 Sync하면 업데이트됩니다');
   }}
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
const zt=t=>new Date(t).toISOString().slice(11,16)+'z';
function analyze(P,th){
 const p=buildSpeed(P),r={},n=[];
 const ro=findRun(p,0,v=>v>=th.vro,10);
 if(!ro)return{msg:'R/O를 찾지 못했습니다 (속도 '+th.vro+'km/h 이상 10초 지속 구간 없음)'};
 r.ro=zt(p[ro.i].t);
 const to=findRun(p,ro.i,v=>v>=th.vto,5);
 if(!to)n.push('T/O: '+th.vto+'km/h 이상 구간 없음');
 else{
  r.to=zt(p[to.i].t);
  const air=findRun(p,to.i,v=>v>=th.vair,5);
  const ld=air&&findRun(p,air.j,v=>v<th.vld,5);
  if(!ld)n.push(!air?'L/D: '+th.vair+'km/h 이상으로 비행한 구간 없음':'L/D: 비행 후 '+th.vld+'km/h 미만 구간 없음 (기록이 착륙 전에 끝났을 수 있음)');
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
const WHEEL={vro:[1,30,1],vto:[10,250,10],vair:[10,400,10],vld:[5,250,10],vri:[1,30,1],hold:[1,15,1]};
function fillWheel(){
 Object.keys(WHEEL).forEach(k=>{
  const [a,b,s]=WHEEL[k],cur=+cfg[k],v=[];
  for(let x=a;x<=b;x+=s)v.push(x);
  if(!v.includes(cur)){v.push(cur);v.sort((x,y)=>x-y)}
  $('#c_'+k).innerHTML=v.map(x=>`<option>${x}</option>`).join('');
 });
}
function openCfg(){
 fillWheel();
 $('#c_url').value=cfg.url;$('#c_tok').value=cfg.token;
 Object.keys(DEF).forEach(k=>$('#c_'+k).value=cfg[k]);show('vcfg');
}
$('#bgpx').onclick=()=>$('#gpxf').click();
$('#gpxf').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{
  const r=analyze(parseGpx(await f.text()),cfg);
  ['ro','to','ld','ri'].forEach(k=>{if(r[k])$('#f_'+k).value=r[k].replace('z','')});
  $('#gpxr').textContent=r.msg;updDur();
 }catch(err){$('#gpxr').textContent='⚠ '+err.message}
 e.target.value='';
};
['ro','ri','to','ld'].forEach(k=>$('#f_'+k).addEventListener('input',updDur));
['duty','cmp'].forEach(k=>$('#f_'+k).addEventListener('change',updDur));
// 시간 칸: 비어 있을 때 시간 휠이 00:00부터 시작 (고르지 않고 닫으면 다시 빈칸)
['ro','to','ld','ri','night','inst'].forEach(k=>{const el=$('#f_'+k);
 el.addEventListener('focus',()=>{if(!el.value){el.value='00:00';el.dataset.e='1'}});
 el.addEventListener('input',()=>{el.dataset.e='0'});
 el.addEventListener('blur',()=>{if(el.dataset.e=='1'&&el.value=='00:00')el.value='';el.dataset.e='0'});
});
$('#f_flt').addEventListener('change',()=>{
 const r=routes[$('#f_flt').value.trim().toUpperCase().replace(/\s/g,'')];
 if(r&&!$('#f_dep').value&&!$('#f_arr').value){$('#f_dep').value=r.dep;$('#f_arr').value=r.arr}
});
function grow(){const t=$('#f_remark');t.style.height='auto';t.style.height=t.scrollHeight+'px'}
$('#f_remark').addEventListener('input',grow);
// 공항 코드(IATA/ICAO)로 활주로 드롭다운: runways.json (OurAirports, 공개 데이터). 마지막 항목 "직접입력"
const RW={rwy:'dep',apprRwy:'arr'};
// 활주로 칸은 DEP/ARR 입력과 연결하지 않고, 칸을 열거나 누를 때 그 시점의 공항 코드로 목록을 만듦
function rwOne(k){
 const s=$('#s_'+k),inp=$('#f_'+k),v=inp.value.trim().toUpperCase(),list=rwy[$('#f_'+RW[k]).value.trim().toUpperCase()]||[],key=list.join();
 s.classList.remove('hide');
 if(s.dataset.k!==key){s.dataset.k=key;s.innerHTML='<option value="">선택</option>'+list.map(x=>`<option>${x}</option>`).join('')+'<option value="__x">직접입력</option>'}
 s.value=list.includes(v)?v:((v||s.dataset.x=='1')?'__x':'');
 inp.classList.toggle('hide',s.value!='__x');
}
const rwSync=()=>Object.keys(RW).forEach(rwOne);
Object.keys(RW).forEach(k=>$('#s_'+k).addEventListener('pointerdown',()=>rwOne(k)));
['rwy','apprRwy'].forEach(k=>$('#s_'+k).onchange=e=>{
 const s=e.target,inp=$('#f_'+k);
 if(s.value=='__x'){s.dataset.x='1';inp.classList.remove('hide');inp.focus()}
 else{s.dataset.x='0';inp.value=s.value;inp.classList.add('hide')}
});
// 공항 목록: GitHub Pages의 airports.json  {updated, a:[[IATA, ICAO, "활주로,활주로"], …]}  (예전 형식 [IATA, ICAO, 이름, 활주로]도 읽음)
// Sync를 누를 때 갱신 날짜를 확인해 달라졌을 때만 새로 저장. 활주로는 IATA·ICAO 둘 다로 찾을 수 있게 만듦
function buildRw(rows){const m={};rows.forEach(r=>{const w=r[r.length-1];if(r.length>2&&w){const l=String(w).split(',');m[r[1]]=l;if(r[0])m[r[0]]=l}});return m}
async function loadAirports(){
 try{
  const r=await fetch('airports.json',{cache:'no-cache'});if(!r.ok)return;
  const j=await r.json();
  if(!j.a||j.a.length<1000||j.updated===aptver)return;
  apts=j.a;aptver=j.updated;S('apts',apts);S('aptver',aptver);rwy=buildRw(apts);rwSync();
 }catch(e){}
}
['rw2','rwver'].forEach(k=>localStorage.removeItem(k));   // 예전 방식(서버 활주로 목록) 저장값 정리
if(apts.length>1000){rwy=buildRw(apts);rwSync()}else loadAirports();   // 처음 한 번만 자동으로 받음
// 제목을 누르면 로그북(시트) 선택
$('#btitle').onclick=()=>{
 const m=$('#bookMenu');
 if(!m.classList.contains('hide')){m.classList.add('hide');return}
 m.innerHTML=books.map(b=>`<button data-b="${esc(b)}" class="${b==book?'on':''}">${esc(b)}</button>`).join('');
 m.classList.remove('hide');
};
$('#bookMenu').onclick=e=>{const b=e.target.closest('button');if(!b)return;$('#bookMenu').classList.add('hide');if(b.dataset.b!=book)setBook(b.dataset.b)};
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
function moveMonth(d){exitSel();const[y,m]=ym.split('-').map(Number),x=new Date(y,m-1+d,1);ym=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0');render()}
$('#mpick').addEventListener('change',e=>{if(e.target.value){exitSel();ym=e.target.value;render()}});
$('#bprev').onclick=()=>moveMonth(-1);$('#bnext').onclick=()=>moveMonth(1);
$('#btheme').onclick=()=>{theme=theme=='dark'?'light':'dark';S('theme',theme);applyTheme()};
$('#bsync').onclick=sync;$('#bnew').onclick=()=>openForm();$('#bcancel').onclick=()=>show('vlist');
$('#bsave').onclick=()=>save(false);$('#brefill').onclick=()=>save(true);
$('#bcfg').onclick=openCfg;$('#bcb').onclick=()=>show('vlist');
$('#bcs').onclick=async()=>{
 {const lk=parseSetup($('#c_url').value);if(lk){$('#c_url').value=lk.url;$('#c_tok').value=lk.token}}   // 연결 링크를 붙여 넣은 경우
 const old=cfg,n={url:$('#c_url').value.trim(),token:$('#c_tok').value.trim()};
 Object.keys(DEF).forEach(k=>n[k]=+$('#c_'+k).value||DEF[k]);
 if(n.token&&n.token!==old.token&&n.token.length<20)return alert('토큰은 20자 이상이어야 합니다');
 // 같은 서버에서 토큰만 바꾼 경우: 지금(옛) 토큰으로 확인받고 서버가 시트(ADMIN 탭)에 새 토큰을 기록. 옛 토큰이 틀렸던 경우(토큰 불일치)에는 입력한 토큰을 그냥 사용
 if(old.url&&old.token&&n.token&&n.url===old.url&&n.token!==old.token){
  const b=$('#bcs');b.disabled=true;
  try{await call('settoken',{token:old.token,newtoken:n.token},20000)}
  catch(e){if(!(e.server&&/토큰 불일치/.test(e.message))){b.disabled=false;return alert('토큰을 바꾸지 못했습니다: '+e.message)}}
  b.disabled=false;
 }
 cfg=n;S('cfg',cfg);show('vlist');
 // 처음 설정하거나 URL/토큰을 바꿨거나 활주로 목록이 아직 없으면, 저장 직후 자동으로 동기화 (기록 + 공항/활주로 정보를 받아 옴)
 if(cfg.url&&cfg.token&&(cfg.url!==old.url||cfg.token!==old.token||!apts.length))sync();
};
// 검색: 필터 버튼으로 검색창 열기/닫기. 편명·출발·도착·DIV·REG에 검색어가 포함된 비행을 전체 기간에서 표시
function doSearch(){Q=$('#q').value.trim();exitSel();render();$('#q').blur()}
$('#bsearch').onclick=()=>{
 const on=$('#sbar').classList.contains('hide');
 $('#sbar').classList.toggle('hide',!on);$('#bsearch').classList.toggle('on',on);
 if(on)$('#q').focus();else{Q='';$('#q').value='';exitSel();render()}
};
$('#bq').onclick=doSearch;
$('#q').addEventListener('keydown',e=>{if(e.key=='Enter')doSearch()});
$('#selc').onclick=exitSel;
$('#seld').onclick=()=>askDelete([...sel].map(k=>curMap.get(k)).filter(Boolean));
$('#bdel').onclick=async()=>{
 const r=curItem;if(!r)return;
 if(await ask(`Delete ${r.flt} ${r.dep||'---'}→${r.arr||'---'} (${(r.date||'').slice(5)})?`)){doDelete([r]);show('vlist')}
};
addEventListener('online',()=>status('신호 감지됨 — 연결이 안정되면 동기화를 누르세요'));
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
$('#ver').textContent=verText();applyTheme();renderAppr();fillDuty();render();if(!applySetup()&&!cfg.url)openCfg();