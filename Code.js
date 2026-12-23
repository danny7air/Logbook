// ===== 공유 본 코드 (GitHub에서 받아 실행) =====
// 토큰·API 키 같은 개인 설정은 사용자별 연결 코드의 CFG에 있고, 이 코드는 그 값만 받아 씀 (이 파일에는 비밀을 넣지 말 것)
// 버전: 저장소의 version.txt 숫자를 올리면 GitHub Actions가 이 줄을 자동으로 고침 (이 줄 형식은 그대로 둘 것)
const CODE_VERSION = '1.0.10';
const LEGACY_TOKEN = CFG.TOKEN ? String(CFG.TOKEN) : '';   // (예전 방식) 연결 코드에 TOKEN이 있으면 처음 한 번 그 값으로 등록. 지금은 ADMIN 시트에 저장
const API_KEY      = CFG.API_KEY || '';
const SHEET        = CFG.SHEET || 'LOG';            // 기본 시트 탭 이름
const AIRPORTS_URL = CFG.AIRPORTS_URL || '';        // GitHub Pages의 airports.json 주소
const BASE    = 'https://prod.api.market/api/v1/aedbx/aerodatabox';
// 시트 컬럼 순서 (1행 헤더와 동일해야 함)
const K = ['no','date','flt','ac','reg','dep','arr','div','ro','ri','block','to','ld','air',
           'night','inst','pic','rwy','appr','ga','pfto','pfld','ma','duty','cmp','remark','id'];
// 열 순서: S=pfto, T=pfld, U=ma, V=Duty, W=Crew(cmp), X=PIC, Y=Remark, Z=ID(비행마다 고유 ID)
const TEXT_COLS = ['date','ro','ri','to','ld','pfto','pfld','pic','id'];
// 시트의 열 구성: 열 순서가 아니라 1행 제목 이름으로 찾음 (대소문자·띄어쓰기·_ 무시)
const ALIAS = {FLTNO:'flt',AIRCRAFT:'ac','A/C':'ac',DEPRWY:'rwy',ARRRWY:'appr',TOPF:'pfto',LDPF:'pfld',MANAUTO:'ma',CREW:'cmp'};
K.forEach(k=>ALIAS[k.toUpperCase()]=k);
let _cols = {};
function cols(sh){
  const name = sh.getName();
  if(_cols[name]) return _cols[name];
  const c = sh.getRange(1,1,1,Math.max(sh.getLastColumn(),1)).getDisplayValues()[0]
              .map(h=>ALIAS[String(h).toUpperCase().replace(/[\s_]/g,'')]||'');
  // 필요한 제목이 없으면 엉뚱한 칸에 쓰지 않도록 중단 (AIRCRAFT는 없어도 됨)
  const miss = K.filter(k=>!c.includes(k));
  if(miss.length) throw new Error(name+' 시트 1행에서 제목을 찾지 못함: '+miss.join(', '));
  return _cols[name] = c;
}
// DATA 시트 P열 = REG, Q열 = 기종 (1행부터)
const regKey = s => String(s||'').toUpperCase().replace(/\s/g,'');
function fleet(){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA'), o = {};
  if(!d || d.getLastRow()<1) return o;
  d.getRange(1,16,d.getLastRow(),2).getDisplayValues().forEach(r=>{ const k=regKey(r[0]); if(k) o[k]=String(r[1]).trim(); });
  return o;
}
// 목록에 없는 REG는 맨 아래에 추가. REG만 있고 기종이 비어 있으면 채움. 앱에서 기종을 직접 고친 경우(acSet)에는 새 값으로 바꿈
function saveFleet(e){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA'), reg = regKey(e.reg);
  if(!d || !reg || !e.ac) return;
  const v = d.getRange(1,16,Math.max(d.getLastRow(),1),2).getDisplayValues();
  let last = 0;
  for(let i=0;i<v.length;i++){
    const k = regKey(v[i][0]);
    if(k===reg){ if(!String(v[i][1]).trim() || (e.acSet && String(v[i][1]).trim()!==e.ac)) d.getRange(i+1,17).setValue(e.ac); return; }
    if(k) last = i+1;
  }
  d.getRange(last+1,16,1,2).setValues([[reg,e.ac]]);
}

function doGet(e){ return run(e.parameter, e.parameter); }
function doPost(e){ const b = JSON.parse(e.postData.contents); return run(b, b); }

function run(p){
  try{
    const au = auth(p.token);
    if(au==='bad') return out({ok:false,error:'토큰 불일치'});
    if(au==='short') return out({ok:false,error:'토큰은 20자 이상이어야 합니다 (처음 Sync할 때 입력한 토큰이 시트에 등록됩니다)'});
    if(p.action==='ping'){ recordVer_(p.app); return out({ok:true,ver:CODE_VERSION}); }
    // 여러 기기가 동시에 동기화해도 한 번에 하나씩만 처리
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try{
      if(p.action==='settoken') return out(setToken(p.newtoken));   // 토큰 변경 (현재 토큰으로 인증된 뒤에만 여기에 옴)
      const sh = getSheet(p.sheet);
      if(p.action==='list'){
        // list는 대기열 전송이 모두 끝난 뒤에 오므로, 여기서 기록하면 "Sync가 끝까지 성공한 시각"이 됨
        setAdmin_('LAST_SYNC', Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd HH:mm:ss'));
        return out({ok:true,rows:list(sh),types:types(),duty:duties(),routes:routes(),fleet:fleet(),books:logSheets(),book:sh.getName()});
      }
      if(p.action==='add')    return out({ok:true,row:add(sh,p.entry)});
      if(p.action==='update'){
        if(p.rid){                                   // ID로 찾기
          const r = findRow(sh,p.rid);
          if(!r) return out({ok:true,missing:true}); // 시트에 없음 (다른 기기에서 삭제됨)
          const cur = sh.getRange(r,cols(sh).indexOf('id')+1).getValue(), cv = verOf(cur);
          // 기기가 수정을 시작한 번호(bv)와 시트의 현재 번호가 다르면, 그 사이 다른 기기에서 먼저 수정된 것 → 반영하지 않음
          if(p.bv && +p.bv!==cv) return out({ok:true,conflict:true,ver:cv});
          p.entry.id = baseId(p.rid)+'_'+pad2(cv+1);
          return out({ok:true,row:update(sh,r,p.entry,p.refill)});
        }
        return out({ok:true,row:update(sh,p.row,p.entry,p.refill)});   // 아직 ID가 없던 옛 행 (행 번호)
      }
      if(p.action==='addtype') return out({ok:true,added:addType(p.name)});
      if(p.action==='delete') return out(Object.assign({ok:true}, p.ids ? delIds(sh,p.ids) : del(sh,p.rows)));
      return out({ok:false,error:'알 수 없는 action'});
    } finally { lock.releaseLock(); }
  }catch(err){ return out({ok:false,error:String(err)}); }
}
// ===== 토큰: ADMIN 시트에서 A열이 'TOKEN'인 행의 B열 (일반 텍스트 칸) =====
// 처음에는 비어 있고, 앱이 처음 Sync할 때 보낸 토큰(20자 이상)이 그대로 여기에 등록됨. 그 뒤로는 이 값과 같은 토큰만 통과.
// 토큰을 바꾸려면 앱 Setting에서 새 토큰을 입력하고 Save (현재 토큰으로 확인한 뒤 시트에 기록). 칸을 비우면 처음 상태로 돌아가 다음 Sync 때 다시 등록됨.
// 이 시트를 다른 사람과 공유하면 토큰이 보이므로 공유하지 말 것.
// ADMIN 시트에서 A열이 name인 행 찾기 (create면 없을 때 맨 아래에 만듦, B열은 일반 텍스트)
function adminRow_(name,create){
  const ss = SpreadsheetApp.getActive();
  let a = ss.getSheetByName('ADMIN');
  if(!a){ if(!create) return null; a = ss.insertSheet('ADMIN'); }
  if(create && a.getLastRow()===0) a.getRange(1,1,1,2).setValues([['LOG시트',SHEET]]);
  const n = a.getLastRow();
  const v = n ? a.getRange(1,1,n,1).getValues() : [];
  for(let i=0;i<v.length;i++) if(String(v[i][0]).replace(/\s/g,'').toUpperCase()===name) return {sh:a,row:i+1};
  if(!create) return null;
  const r = n+1;
  a.getRange(r,1).setValue(name);
  a.getRange(r,2).setNumberFormat('@');
  return {sh:a,row:r};
}
const tokenRow_ = create => adminRow_('TOKEN',create);
// Sync 시작(ping) 때 ADMIN 시트에 CODE_VERSION(서버)과 APP_VERSION(마지막으로 Sync한 기기의 앱) 기록
// 두 값이 다르면 한쪽이 아직 최신이 아니라는 뜻. 값이 바뀔 때만 씀. 기록에 실패해도 Sync는 계속됨
// ADMIN 시트에서 A열이 k인 행의 B열에 v를 기록 (없으면 행을 만들고, 값이 바뀔 때만 씀)
function setAdmin_(k,v){
  if(!v) return;
  const t = adminRow_(k,true), c = t.sh.getRange(t.row,2);
  if(String(c.getValue()).trim()!==v){ c.setNumberFormat('@'); c.setValue(v); }
}
function recordVer_(app){
  const lock = LockService.getScriptLock();
  if(!lock.tryLock(5000)) return;
  try{
    setAdmin_('CODE_VERSION', CODE_VERSION);
    app = String(app||'').trim();
    if(/^\d+(\.\d+)*$/.test(app)) setAdmin_('APP_VERSION', app);
  }catch(err){}
  finally{ lock.releaseLock(); }
}
function readToken(){
  const t = tokenRow_(false);
  return t ? String(t.sh.getRange(t.row,2).getValue()).trim() : '';
}
function writeToken(tok){
  const t = tokenRow_(true), c = t.sh.getRange(t.row,2);
  c.setNumberFormat('@'); c.setValue(tok);
}
// 'ok' | 'bad' | 'short'
function auth(tok){
  tok = String(tok||'').trim();
  const saved = readToken();
  if(saved) return tok===saved ? 'ok' : 'bad';
  if(!tok) return 'bad';
  if(LEGACY_TOKEN ? tok!==LEGACY_TOKEN : tok.length<20) return LEGACY_TOKEN ? 'bad' : 'short';
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try{
    const again = readToken();
    if(again) return tok===again ? 'ok' : 'bad';
    writeToken(tok);
    return 'ok';
  } finally { lock.releaseLock(); }
}
function setToken(n){
  n = String(n||'').trim();
  if(n.length<20) return {ok:false,error:'토큰은 20자 이상이어야 합니다'};
  writeToken(n);
  return {ok:true};
}
// ADMIN 시트에서 A열이 'LOG시트'인 행의 B열~ 에 적힌 시트 이름들(쉼표로 구분 가능)
function logSheets(){
  const a = SpreadsheetApp.getActive().getSheetByName('ADMIN');
  if(a){
    const v = a.getDataRange().getDisplayValues();
    for(const r of v){
      if(String(r[0]).replace(/\s/g,'')==='LOG시트'){
        const n = r.slice(1).join(',').split(',').map(s=>s.trim()).filter(Boolean);
        if(n.length) return n;
      }
    }
  }
  return [SHEET];
}
function getSheet(name){
  const list = logSheets(), n = list.includes(name) ? name : list[0];
  const sh = SpreadsheetApp.getActive().getSheetByName(n);
  if(!sh) throw new Error('시트를 찾을 수 없음: '+n);
  return sh;
}
const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function rowObj(sh,r){
  const C = cols(sh), v = sh.getRange(r,1,1,C.length).getDisplayValues()[0], o={row:r};
  C.forEach((k,i)=>o[k]=v[i]); return o;
}
function list(sh){
  const n = sh.getLastRow()-1; if(n<1) return [];
  const C = cols(sh), v = sh.getRange(2,1,n,C.length).getDisplayValues();
  const ii = C.indexOf('id'), fi = C.indexOf('flt'), di = C.indexOf('date');
  // ID가 없는 기존 행에는 ID를 새로 달아 줌
  let miss = 0;
  const used = {}; v.forEach(x=>{ if(x[ii]) used[baseId(x[ii])]=1; });
  const ids = v.map(x=>{
    if(x[ii]) return [x[ii]];
    if(x[fi]||x[di]){ miss++; const b=newId(used); used[b]=1; x[ii]=b+'_01'; return [x[ii]]; }
    return [''];
  });
  if(miss){ const c=sh.getRange(2,ii+1,n,1); c.setNumberFormat('@'); c.setValues(ids); }
  return v.map((x,i)=>{const o={row:i+2}; C.forEach((k,j)=>o[k]=x[j]); return o;})
          .filter(o=>o.flt||o.date);
}
// ----- ID: "무작위12자리_번호" (예: k3f9a2x7q1b4_01). 수정할 때마다 번호가 하나씩 올라감 -----
const baseId = s => String(s||'').replace(/_\d+$/,'');
const verOf  = s => { const m=/_(\d+)$/.exec(String(s||'')); return m ? +m[1] : 1; };
const pad2   = n => n<10 ? '0'+n : String(n);
function newId(used){
  const A='0123456789abcdefghijklmnopqrstuvwxyz';
  for(;;){
    const h = Utilities.getUuid().replace(/-/g,'');
    let s=''; for(let i=0;i<12;i++) s += A[parseInt(h.substr(i*2,2),16)%36];
    if(!used || !used[s]) return s;
  }
}
// ID로 행 찾기 (번호는 무시하고 앞의 ID 부분만 비교, 없으면 0)
function findRow(sh,id){
  const n = sh.getLastRow()-1, b = baseId(id); if(n<1||!b) return 0;
  const v = sh.getRange(2,cols(sh).indexOf('id')+1,n,1).getValues();
  for(let i=0;i<n;i++) if(baseId(v[i][0])===b) return i+2;
  return 0;
}
// DATA 시트 G열 = 자주 쓰는 방식(버튼), H열 = etc 목록 (1행부터)
function types(){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA');
  if(!d || d.getLastRow()<1) return {main:[],etc:[]};
  const v = d.getRange(1,7,d.getLastRow(),2).getDisplayValues();
  const col = i => v.map(r=>String(r[i]).trim()).filter(Boolean);
  return {main:col(0), etc:col(1)};
}
// DATA 시트 K열 = 직책(CAP, F/O), L열 = 승무 구성, M열 = PIC 비율 (1행부터)
// M이 날짜로 바뀌어 저장된 경우(2/3 → 2월 3일)도 "2/3"으로 되돌려 읽음
function ratioStr(x){
  if(x instanceof Date) return (x.getMonth()+1)+'/'+x.getDate();
  return String(x).trim();
}
function ratioNum(x){
  const t = ratioStr(x), m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(t);
  return m ? +m[1]/+m[2] : (parseFloat(t)||0);
}
function dutyRows(){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA');
  if(!d || d.getLastRow()<1) return [];
  return d.getRange(1,11,d.getLastRow(),3).getValues();
}
function duties(){
  const v = dutyRows();
  return {
    pos: v.map(r=>String(r[0]).trim()).filter(Boolean),
    crew: v.filter(r=>String(r[1]).trim()).map(r=>({n:String(r[1]).trim(), r:ratioStr(r[2])}))
  };
}
// PIC = (R/O~R/I 블록 시간) × 비율. Duty가 CAP이고 Crew가 있을 때만
function picVal(e){
  if(e.duty!=='CAP' || !e.ro || !e.ri) return '';
  const c = dutyRows().find(r=>String(r[1]).trim()===e.cmp);
  if(!c) return '';
  const t = x=>{const m=/^(\d+):(\d+)/.exec(x); return m?+m[1]*60 + +m[2]:null};
  const a=t(e.ro), b=t(e.ri); if(a==null||b==null) return '';
  const v = Math.round((((b-a)%1440+1440)%1440) * ratioNum(c[2]));
  return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
}
// 앱에서 직접 입력한 접근 방식을 DATA 시트 H열(etc 목록) 맨 아래에 추가. 이미 G/H열에 있으면 추가하지 않음
function addType(name){
  name = String(name||'').trim().toUpperCase().replace(/\s+/g,'_');
  const d = SpreadsheetApp.getActive().getSheetByName('DATA');
  if(!name || !d) return false;
  const v = d.getRange(1,7,Math.max(d.getLastRow(),1),2).getDisplayValues();
  if(v.some(r=>String(r[0]).trim().toUpperCase()===name || String(r[1]).trim().toUpperCase()===name)) return false;
  let last = 0; v.forEach((r,i)=>{ if(String(r[1]).trim()) last=i+1; });
  d.getRange(last+1,8).setValue(name);
  return true;
}
// DATA 시트 A~C열 = 편명/출발/도착 (1행 헤더, 2행부터 데이터)
function routes(){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA');
  if(!d || d.getLastRow()<2) return {};
  const v = d.getRange(2,1,d.getLastRow()-1,3).getDisplayValues(), o={};
  v.forEach(r=>{ const k=String(r[0]).trim().toUpperCase(); if(k) o[k]={dep:r[1],arr:r[2]}; });
  return o;
}
// 편명이 이미 있으면 노선을 덮어쓰고, 없으면 A열 맨 아래에 추가
function saveRoute(e){
  const d = SpreadsheetApp.getActive().getSheetByName('DATA');
  const f = String(e.flt||'').toUpperCase().replace(/\s/g,'');
  if(!d || !f || !e.dep || !e.arr) return;
  const v = d.getRange(1,1,d.getLastRow(),1).getDisplayValues();
  let r=0, last=1;
  v.forEach((x,i)=>{ const k=String(x[0]).trim().toUpperCase();
    if(k){ last=i+1; if(i>0 && k===f) r=i+1; } });
  d.getRange(r||last+1,1,1,3).setValues([[f,e.dep,e.arr]]);
}
// DATA 시트 M열 값이 0인 Crew(예: EXTRA)는 Block, Air, Night, Inst, PIC를 00:00으로 기록 (M이 빈칸이면 해당 없음)
function zeroCrew(n){
  const c = n && dutyRows().find(r=>String(r[1]).trim()===n);
  return !!c && ratioStr(c[2])!=='' && ratioNum(c[2])===0;
}
function formulas(sh,r,C,zero){
  const a1=k=>sh.getRange(r,C.indexOf(k)+1).getA1Notation().replace(/\d+/g,'');
  const f=(a,b)=>`=IF(OR(${a}${r}="",${b}${r}=""),"",TEXT(MOD(TIMEVALUE(SUBSTITUTE(${b}${r},"z",""))-TIMEVALUE(SUBSTITUTE(${a}${r},"z","")),1),"HH:mm"))`;
  const z=(a,b)=>`=IF(OR(${a}${r}="",${b}${r}=""),"","00:00")`, g = zero?z:f;
  return {block:g(a1('ro'),a1('ri')), air:g(a1('to'),a1('ld'))};
}
function write(sh,r,e){
  const zero = zeroCrew(e.cmp);
  e.pic = picVal(e);
  if(zero){
    e.pic = (e.ro && e.ri) ? '00:00' : '';
    ['night','inst'].forEach(k=>{ if(e[k]) e[k]='00:00'; });
  }
  const C = cols(sh);
  TEXT_COLS.forEach(k=>sh.getRange(r,C.indexOf(k)+1).setNumberFormat('@'));
  C.forEach((k,i)=>{
    if(k==='no'||k==='block'||k==='air'||e[k]===undefined) return;
    sh.getRange(r,i+1).setValue(e[k]);
  });
  const f = formulas(sh,r,C,zero);
  sh.getRange(r,C.indexOf('block')+1).setFormula(f.block);
  sh.getRange(r,C.indexOf('air')+1).setFormula(f.air);
  saveFleet(e);
}
function add(sh,e){
  if(!e.id) e.id = newId();
  const ex = findRow(sh,e.id);                 // 같은 ID가 이미 있으면 새 줄을 만들지 않고 그대로 돌려줌 (재전송 안전)
  if(ex) return rowObj(sh,ex);
  if(!/_\d+$/.test(e.id)) e.id = e.id+'_01';
  const r = sh.getLastRow()+1;
  e = fill(e,true);
  sh.getRange(r,1).setValue(r-1);
  write(sh,r,e);
  saveRoute(e);
  return rowObj(sh,r);
}
function update(sh,r,e,refill){
  e = fill(e,!!refill);
  write(sh,r,e);
  saveRoute(e);
  return rowObj(sh,r);
}

// ID로 행 삭제. 시트에 이미 없는 ID는 이미 삭제된 것으로 보고 넘어감. 삭제 후 no 열 다시 매김
function delIds(sh,ids){
  const n = sh.getLastRow()-1, rows = [], done = [];
  if(n>=1){
    const col = sh.getRange(2,cols(sh).indexOf('id')+1,n,1).getValues().map(r=>baseId(r[0]));
    const seen = {};
    (ids||[]).forEach(x=>{
      const i = x&&x.id ? col.indexOf(baseId(x.id)) : -1;
      if(i>=0 && !seen[i]){ seen[i]=1; rows.push(i+2); done.push(x.id); }
    });
  }
  rows.sort((a,b)=>b-a).forEach(r=>sh.deleteRow(r));
  const m = sh.getLastRow()-1;
  if(rows.length && m>0) sh.getRange(2,1,m,1).setValues(Array.from({length:m},(_,i)=>[i+1]));
  return {done:done, rows:rows, skipped:[]};
}
// (옛 방식) 행 삭제: 앱이 보낸 편명/날짜가 시트의 그 행과 같을 때만 삭제 (다르면 건너뜀). 삭제 후 no 열 다시 매김
function del(sh,rows){
  const seen={}, list=(rows||[]).filter(x=>x&&x.row>=2&&!seen[x.row]&&(seen[x.row]=1)).sort((a,b)=>b.row-a.row);
  const done=[], skipped=[], C=cols(sh), fi=C.indexOf('flt'), di=C.indexOf('date');
  list.forEach(x=>{
    if(x.row>sh.getLastRow()){ skipped.push(x.row); return; }
    const v = sh.getRange(x.row,1,1,C.length).getDisplayValues()[0];
    if(String(v[fi])!==String(x.flt) || String(v[di])!==String(x.date)){ skipped.push(x.row); return; }
    sh.deleteRow(x.row); done.push(x.row);
  });
  const n = sh.getLastRow()-1;
  if(done.length && n>0) sh.getRange(2,1,n,1).setValues(Array.from({length:n},(_,i)=>[i+1]));
  return {done:done, skipped:skipped};
}

// ===== ICAO(4글자) → IATA(3글자) =====
// GitHub의 airports.json에서 찾음 (시트는 만들지 않음). IATA가 없는 공항은 4글자 그대로
function iataOf(code){
  const c = String(code).trim().toUpperCase();
  return remoteAirport(c).iata || c;
}
// GitHub의 airports.json(공항 한 줄: [IATA, ICAO, 활주로], 예전 형식은 이름 포함 4칸)에서 ICAO로 찾음. 한 번 받으면 이번 실행 동안 재사용
let _apj = null;
function remoteAirport(c){
  const none = {iata:''};
  try{
    if(_apj===null){
      const res = AIRPORTS_URL ? UrlFetchApp.fetch(AIRPORTS_URL,{muteHttpExceptions:true}) : null;
      _apj = (res && res.getResponseCode()===200) ? (JSON.parse(res.getContentText()).a || []) : [];
    }
    const r = _apj.find(x=>x[1]===c);
    return r ? {iata:String(r[0]||'').trim().toUpperCase()} : none;
  }catch(err){}
  return none;
}

// 사용자가 입력한 값이 우선, 빈 칸만 API/규칙으로 채움
function shift(t,m){
  const x=/^(\d+):(\d+)/.exec(t||''); if(!x) return '';
  const v=((+x[1]*60 + +x[2] + m)%1440+1440)%1440;
  return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0')+'z';
}
function fill(e,useApi){
  // 공항 코드 4글자(ICAO)는 3글자(IATA)로 바꿔 저장 (DIV에 여러 개면 각각 변환)
  const AP=/\b[A-Za-z]{4}\b/g, KEYS=['dep','arr','div'];
  KEYS.forEach(k=>{ if(e[k]) e[k]=String(e[k]).replace(AP,m=>iataOf(m)); });
  const a = useApi ? (lookup(e.flt,e.date)||{}) : {};
  Object.keys(a).forEach(k=>{ if(!e[k]) e[k]=a[k]; });
  if(!e.ac && e.reg) e.ac = fleet()[regKey(e.reg)] || e.ac;
  if(!e.ro && e.to) e.ro = shift(e.to,-10);   // 임시: T/O -10분
  if(!e.ri && e.ld) e.ri = shift(e.ld, 10);   // 임시: L/D +10분
  return e;
}
function lookup(flt,date){
  if(!flt||!date||!API_KEY||API_KEY==='YOUR_API_MARKET_KEY') return null;
  const url = `${BASE}/flights/number/${encodeURIComponent(flt.replace(/\s/g,''))}/${date}?dateLocalRole=Departure`;
  const res = UrlFetchApp.fetch(url,{headers:{'x-api-market-key':API_KEY},muteHttpExceptions:true});
  if(res.getResponseCode()!==200) return null;
  let d = JSON.parse(res.getContentText()); if(Array.isArray(d)) d=d[0]; if(!d) return null;
  const dp=d.departure||{}, ar=d.arrival||{};
  const t = m => (m&&m.utc) ? m.utc.slice(11,16)+'z' : '';
  return {
    reg:(d.aircraft||{}).reg||'',
    dep:(dp.airport||{}).iata||'', arr:(ar.airport||{}).iata||'',
    ro:t(dp.revisedTime), to:t(dp.runwayTime),
    ld:t(ar.runwayTime),  ri:t(ar.revisedTime),
    rwy:dp.runway||'',
    appr:ar.runway||''          // 활주로만 채움 (앱에서 방식을 고르면 "방식 활주로"로 저장)
  };
}

// ===== 처음 한 번: 빈 구글 시트에 필요한 시트와 헤더 만들기 (이미 내용이 있는 시트는 건드리지 않음) =====
function setup(){
  const ss = SpreadsheetApp.getActive();
  const mk = n => ss.getSheetByName(n) || ss.insertSheet(n);
  const made = [];
  const lg = mk(SHEET);
  if(lg.getLastRow()===0){
    lg.getRange(1,1,1,K.length+1).setValues([K.concat('AIRCRAFT')]);
    lg.setFrozenRows(1);
    TEXT_COLS.forEach(k=>lg.getRange(2,K.indexOf(k)+1,Math.max(lg.getMaxRows()-1,1),1).setNumberFormat('@'));
    made.push(SHEET);
  }
  const ad = mk('ADMIN');
  if(ad.getLastRow()===0){ ad.getRange(1,1,1,2).setValues([['LOG시트',SHEET]]); made.push('ADMIN'); }
  tokenRow_(true);                                                                 // ADMIN 시트에 TOKEN 칸 만들기 (앱이 처음 Sync할 때 토큰이 여기에 기록됨)
  const d = mk('DATA');
  if(d.getLastRow()===0){
    d.getRange(1,1,1,3).setValues([['CALLSIGN','DEP','ARR']]);                   // A~C: 편명 → 출발/도착 (자동으로 쌓임)
    d.getRange(1,7,3,1).setValues([['ILS'],['RNP'],['VISUAL']]);                   // G: 자주 쓰는 접근 방식 (버튼)
    d.getRange(1,8,5,1).setValues([['ILS_PRM'],['LOC'],['VOR'],['LDA'],['CIRCLING']]);  // H: etc 목록
    d.getRange(1,11,2,1).setValues([['CAP'],['F/O']]);                             // K: 직책 (L: 승무 구성, M: PIC 비율은 직접 입력)
    made.push('DATA');
  }
  SpreadsheetApp.flush();
  return made.length ? '만든 시트: '+made.join(', ') : '이미 준비되어 있습니다';
}

return { doGet:doGet, doPost:doPost, setup:setup, version:CODE_VERSION };
