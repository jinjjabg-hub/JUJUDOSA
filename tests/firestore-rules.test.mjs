// 주주도사 Firestore 규칙 테스트 — 통과해야만 자동 게시된다 (.github/workflows/deploy-firestore-rules.yml)
// 로컬 실행: cd tests && npm install && npm test
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'fs';

const env = await initializeTestEnvironment({ projectId: 'jujudosa-test',
  firestore: { rules: readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: 8080 } });
const db = (uid) => env.authenticatedContext(uid).firestore();
const anon = env.unauthenticatedContext().firestore();
const seed = async (path, data) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data));
let pass = 0, fail = 0;
async function t(name, p) { try { await p; pass++; console.log('  ✅', name); } catch (e) { fail++; console.log('  ❌', name, '-', (e.message||'').slice(0,160)); } }
const ok = (name, p) => t(name, assertSucceeds(p));
const no = (name, p) => t('[차단] ' + name, assertFails(p));
const today = new Date().toISOString().slice(0, 10);

console.log('== users (등급·사용 횟수)');
await seed('users/A', { tier:'free', chatUsed:3, dailyDate:today, dailyCount:2 });
await ok('본인 계정 읽기', getDoc(doc(db('A'), 'users/A')));
await no('남의 계정 읽기', getDoc(doc(db('B'), 'users/A')));
await no('로그인 없이 계정 읽기', getDoc(doc(anon, 'users/A')));
await ok('사용 횟수 늘리기', updateDoc(doc(db('A'), 'users/A'), { chatUsed:4, dailyCount:3 }));
await no('사용 횟수 줄이기', updateDoc(doc(db('A'), 'users/A'), { chatUsed:0 }));
await no('하루 횟수 줄이기', updateDoc(doc(db('A'), 'users/A'), { dailyCount:0 }));
await no('하루 날짜를 과거로 바꿔 초기화', updateDoc(doc(db('A'), 'users/A'), { dailyDate:'2000-01-01', dailyCount:0 }));
await no('본인 등급 올리기', updateDoc(doc(db('A'), 'users/A'), { tier:'premium' }));
await no('이용 시작일 바꾸기', updateDoc(doc(db('A'), 'users/A'), { tierStartedAt:'2099-01-01' }));
await no('계정 문서 지우기', deleteDoc(doc(db('A'), 'users/A')));

console.log('== profiles (사주·상담 기록)');
await seed('users/A/profiles/p1', { label:'본인', bdate:'1971-11-16', convoSummary:'상담 요약' });
await ok('본인 프로필 읽기', getDoc(doc(db('A'), 'users/A/profiles/p1')));
await ok('본인 프로필 저장', setDoc(doc(db('A'), 'users/A/profiles/p2'), { label:'x', bdate:'1990-01-01' }));
await no('남의 프로필 목록', getDocs(collection(db('B'), 'users/A/profiles')));
await no('로그인 없이 프로필 읽기', getDoc(doc(anon, 'users/A/profiles/p1')));
await no('남의 프로필 지우기', deleteDoc(doc(db('B'), 'users/A/profiles/p1')));

console.log('== 귀인지도 (지도)');
const mapP = 'users/O/gwiinMaps/m1';
await ok('주인이 지도 만들기', setDoc(doc(db('O'), mapP), { ownerName:'주인', bdate:'1971-11-16', calType:'solar', isLeap:false, createdAt:serverTimestamp() }));
await no('지도에 다른 칸 넣기', setDoc(doc(db('O'), 'users/O/gwiinMaps/m2'), { ownerName:'x', bdate:'1', calType:'solar', isLeap:false, createdAt:serverTimestamp(), evil:'<img>' }));
await no('지도 이름 13자 이상', setDoc(doc(db('O'), 'users/O/gwiinMaps/m3'), { ownerName:'가'.repeat(13), bdate:'1', calType:'solar', isLeap:false, createdAt:serverTimestamp() }));
await no('남의 계정에 지도 만들기', setDoc(doc(db('B'), 'users/O/gwiinMaps/m4'), { ownerName:'x', bdate:'1', calType:'solar', isLeap:false, createdAt:serverTimestamp() }));
await ok('링크로 지도 한 장 열기(로그인 없이)', getDoc(doc(anon, mapP)));
await no('남의 uid로 지도 목록 훑기', getDocs(collection(anon, 'users/O/gwiinMaps')));
await ok('주인이 내 지도 목록 보기', getDocs(collection(db('O'), 'users/O/gwiinMaps')));
await no('남이 지도 지우기', deleteDoc(doc(db('B'), mapP)));

console.log('== 귀인지도 (참여자)');
const E = mapP + '/entries/';
const entry = { name:'승훈', bdate:'1993-08-21', calType:'solar', relKey:'gwiin', relName:'귀인', score:88, element:1, createdAt:serverTimestamp() };
const hid = 'a'.repeat(40);
await ok('친구가 참여(해시 ID)', setDoc(doc(anon, E + hid), entry));
await no('같은 사람 두 번 참여(덮어쓰기)', setDoc(doc(anon, E + hid), { ...entry, score:99 }));
await ok('예전 화면에서 참여(자동 ID + desc)', setDoc(doc(anon, E + 'E'.repeat(20)), { ...entry, desc:'금이 목을 살려요' }));
await no("문서 ID에 코드 넣기 (x');alert(1)…)", setDoc(doc(anon, E + "x');alert(1);xxxxxxxxxxxxxx"), entry));
await no('문서 ID 19자 이하', setDoc(doc(anon, E + 'b'.repeat(19)), entry));
await no('관계 이름 조작', setDoc(doc(anon, E + 'c'.repeat(40)), { ...entry, relName:'<img src=x>' }));
await no('없는 관계 종류', setDoc(doc(anon, E + 'd'.repeat(40)), { ...entry, relKey:'vip' }));
await no('점수 101', setDoc(doc(anon, E + 'f'.repeat(40)), { ...entry, score:101 }));
await no('오행 5', setDoc(doc(anon, E + 'g'.repeat(40)), { ...entry, element:5 }));
await no('이름 13자 이상', setDoc(doc(anon, E + 'h'.repeat(40)), { ...entry, name:'가'.repeat(13) }));
await no('설명 200자 초과', setDoc(doc(anon, E + 'i'.repeat(40)), { ...entry, desc:'x'.repeat(201) }));
await no('다른 칸 넣기', setDoc(doc(anon, E + 'j'.repeat(40)), { ...entry, x:1 }));
await no('작성 시각 조작', setDoc(doc(anon, E + 'k'.repeat(40)), { ...entry, createdAt:new Date('2000-01-01') }));
await no('없는 지도에 참여', setDoc(doc(anon, 'users/O/gwiinMaps/none/entries/' + 'l'.repeat(40)), entry));
await no('친구가 참여자 명단 보기', getDocs(collection(anon, E.slice(0, -1))));
await no('친구가 참여자 한 명 읽기', getDoc(doc(anon, E + hid)));
await no('다른 회원이 참여자 명단 보기', getDocs(collection(db('B'), E.slice(0, -1))));
await no('친구가 참여 기록 지우기', deleteDoc(doc(anon, E + hid)));
await no('참여 기록 고치기(주인 포함)', updateDoc(doc(db('O'), E + hid), { score:10 }));
await ok('주인이 참여자 명단 보기', getDocs(collection(db('O'), E.slice(0, -1))));
await ok('주인이 참여자 지우기', deleteDoc(doc(db('O'), E + hid)));

console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
await env.cleanup();
process.exit(fail ? 1 : 0);
