// version.txt의 숫자를 app.js / Code.js / sw.js 의 버전 줄에 적어 넣음 (GitHub Actions가 실행)
// 직접 실행: node scripts/stamp-version.cjs
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const v = fs.readFileSync(path.join(root, 'version.txt'), 'utf8').trim();
if (!/^\d+(\.\d+)*$/.test(v)) { console.error('version.txt 형식 오류: "' + v + '" (예: 1.2.0)'); process.exit(1); }
const T = [
  ['app.js',  /const APP_VERSION\s*=\s*'[^']*'/,   `const APP_VERSION='${v}'`],
  ['Code.js', /const CODE_VERSION\s*=\s*'[^']*'/,  `const CODE_VERSION = '${v}'`],
  ['sw.js',   /const C\s*=\s*'logbook-[^']*'/,      `const C='logbook-${v}'`],
];
let bad = 0;
for (const [f, re, rep] of T) {
  const p = path.join(root, f), s = fs.readFileSync(p, 'utf8');
  if (!re.test(s)) { console.error(f + ': 버전 줄을 찾지 못했습니다 (형식이 바뀌었는지 확인)'); bad = 1; continue; }
  const n = s.replace(re, rep);
  if (n !== s) { fs.writeFileSync(p, n); console.log(f + ' → ' + v); } else console.log(f + ' 이미 ' + v);
}
process.exit(bad);
