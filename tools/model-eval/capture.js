// 실제 index.html 이 보내는 지시문(system)과 대화(messages)를 그대로 뽑아 cases.json 으로 저장한다.
// 가상의 인물 10명만 쓴다(실제 고객 정보 없음). Firebase·AI 서버는 가짜로 막아 두므로 외부 호출 없음.
// 실행: node tools/model-eval/capture.js   (Playwright 필요)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const PEOPLE = [ // 가상 인물: 생년월일·시간·성별·MBTI
  ['19711116', '09:30', 'M', 'ENTJ'], ['19850315', '12:00', 'F', 'INFP'], ['19920708', '23:40', 'M', ''],
  ['19680221', '05:10', 'F', 'ISTJ'], ['20000101', '14:20', 'F', 'ENFP'], ['19790930', '18:00', 'M', 'ISTP'],
  ['19951225', '03:00', 'M', 'INTJ'], ['19880512', '10:50', 'F', ''], ['19740804', '07:15', 'M', 'ESFJ'],
  ['19990617', '21:30', 'F', 'INFJ'],
];
const PARTNERS = ['19900602', '19830911', '19940120', '19700505', '19980330', '19811212', '19930707', '19860228', '19761018', '20010909'];
const RELS = ['연인', '부부', '사업 파트너', '결혼을 생각하는 상대', '친구·지인', '직장 동료·상사', '연인', '대표와 함께 일할 사람', '부부', '연인'];
const QUESTIONS = ['올해 이직해도 괜찮을까요?', '요즘 돈이 자꾸 새는데 어떻게 해야 할까요?', '연애를 시작하기 좋은 시기는 언제인가요?',
  '부모님과 자꾸 부딪히는데 왜 그럴까요?', '창업을 생각 중인데 맞는 길일까요?', '건강 때문에 걱정이 많아요.', '지금 하는 공부를 계속해도 될까요?',
  '결혼은 언제쯤 하게 될까요?', '사람에게 자꾸 상처받아요.', '내년에 이사 가도 될까요?'];
const STUB = `
window.__store={}; const FV={serverTimestamp:()=>({__ts:1}),delete:()=>({__del:1})};
function ref(path){return {id:path.split('/').pop(),path,collection:n=>ref(path+'/'+n),doc:n=>ref(path+'/'+n),orderBy:()=>ref(path),limit:()=>ref(path),where:()=>ref(path),
 get:async()=>({exists:false,empty:true,docs:[],size:0,data:()=>undefined}),add:async()=>ref(path+'/x'),set:async()=>{},update:async()=>{},delete:async()=>{}};}
const user={uid:'U1',displayName:'테스터',emailVerified:true,providerData:[{providerId:'oidc.kakao'}],getIdToken:async()=>'fake'};
window.firebase={initializeApp(){},auth:Object.assign(()=>({onAuthStateChanged(cb){setTimeout(()=>cb(user),50)},signOut(){}}),{OAuthProvider:function(){},EmailAuthProvider:{credential(){}}}),
 firestore:Object.assign(()=>({collection:n=>ref(n),batch:()=>({update(){},commit:async()=>{}})}),{FieldValue:FV})};`;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const sent = [];
  await ctx.route('**/*', r => { const u = r.request().url();
    if (u.includes('firebase-app-compat.js')) return r.fulfill({ contentType: 'application/javascript', body: STUB });
    if (u.includes('gstatic.com/firebasejs')) return r.fulfill({ contentType: 'application/javascript', body: '' });
    if (u.startsWith('https://jujudosa-api.jinjjabg.workers.dev')) { try { sent.push(JSON.parse(r.request().postData() || '{}')); } catch (e) {}
      return r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"capture"}' }); }
    if (u.startsWith('https://local.test/')) { const p = path.join(ROOT, new URL(u).pathname.slice(1) || 'index.html');
      return fs.existsSync(p) ? r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.html') ? 'text/html' : p.endsWith('.js') ? 'application/javascript' : 'image/webp' }) : r.fulfill({ status: 404, body: '' }); }
    return r.abort(); });
  const page = await ctx.newPage(); await page.goto('https://local.test/index.html'); await page.waitForTimeout(1000);
  const cases = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    const [bd, bt, g, mbti] = PEOPLE[i]; const id = 'p' + String(i + 1).padStart(2, '0');
    const prof = { id: 'P' + i, label: '가상' + (i + 1), bdate: bd.slice(0, 4) + '-' + bd.slice(4, 6) + '-' + bd.slice(6), btime: bt, gender: g, region: '126.98', mbti, calType: 'solar', isLeap: false, isSelf: true };
    for (const [kind, personaId] of [['reading_general', 'general'], ['reading_jaecheon', 'jaecheon']]) {
      const c = await page.evaluate(({ prof, personaId }) => { savedProfiles = [prof]; startFromProfile(prof, personaId);
        return { system: persona, messages: JSON.parse(JSON.stringify(history)), slim: slimSystem(), remind: SAJU_REMIND }; }, { prof, personaId });
      cases.push({ id: id + '_' + kind, person: id, kind, system: c.system, messages: c.messages, max_tokens: 7600 });
      if (personaId === 'general') // 후속 상담: 첫 풀이(assistant)는 실행 때 Sonnet 종합 풀이로 채운다(두 모델 같은 대화)
        cases.push({ id: id + '_consult', person: id, kind: 'consult', system: c.slim, needs: id + '_reading_general',
          messages: [...c.messages, { role: 'assistant', content: '{{READING}}' }, { role: 'user', content: QUESTIONS[i] + c.remind }], max_tokens: 2000 });
      await page.waitForTimeout(150);
    }
    const gh = await page.evaluate(({ prof, p2, rel }) => { savedProfiles = [prof]; switchTab('match'); const f = document.getElementById('partnerForm'); if (f && f.style.display === 'none') togglePartnerForm();
      const s = document.getElementById('relType'); s.value = rel; onRelChange(); try { setG2(prof.gender === 'M' ? 'F' : 'M'); } catch (e) {}
      document.getElementById('bdate2').value = p2; const c = document.getElementById('companyName'); if (c) c.value = '가상상사';
      submitMatch(); return { system: persona, messages: JSON.parse(JSON.stringify(history)) }; }, { prof, p2: PARTNERS[i], rel: RELS[i] });
    cases.push({ id: id + '_gunghap', person: id, kind: 'gunghap', rel: RELS[i], system: gh.system, messages: gh.messages, max_tokens: 7600 });
    sent.length = 0;
    await page.evaluate(async (prof) => { await getOrGenerateFortune(prof, prof.id).catch(() => {}); }, prof).catch(() => {});
    await page.waitForTimeout(300);
    const d = sent.find(x => x.kind === 'daily');
    if (d) cases.push({ id: id + '_daily', person: id, kind: 'daily', system: d.system, messages: d.messages, max_tokens: 800 });
  }
  fs.writeFileSync(path.join(__dirname, 'cases.json'), JSON.stringify(cases, null, 1));
  const n = {}; cases.forEach(c => n[c.kind] = (n[c.kind] || 0) + 1); console.log('cases', cases.length, n); await b.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
