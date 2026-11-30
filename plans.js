/* 주주도사 요금제·한도 — 화면 표시(pricing.html, index.html)와 서버 강제(worker.js)가 같은 상수를 본다.
 * 숫자를 바꿀 때는 이 파일만 고치면 된다. (브라우저: 전역 PLANS / Worker: import)
 * 유료 상품은 이용 시작일부터 30일 동안만 유효하다(남은 횟수가 한 달을 넘겨 남아 환불 이슈가 되지 않게).
 *  - 월 이용권: 시작일부터 30일. 정기(자동)결제를 붙이면 결제 때마다 /admin/set-pass 로 새 30일을 시작한다.
 *  - 1회 이용권·상담팩: 구매일로부터 30일 안에 써야 하고, 지나면 소멸한다.
 * 무료 등급만 매월 1일 00:00(KST)에 초기화된다. */
(function (root) {
  var PASS_DAYS = 30; // 유료 이용 기간(일). 이 값을 넘기는 상품을 만들지 말 것
  var PLANS = {
    free:  { name: '무료',       price: 0,     limits: { reading: 1,  gunghap: 0,  consult: 3,   mbti: 0, daily: 4 } },
    // 1회성: 도사 1명 풀이 또는 궁합 1회 중 택1 (combined 로 합산 1회 제한)
    once:  { name: '1회 이용권', price: 1200,  limits: { reading: 1,  gunghap: 1,  consult: 6,   mbti: 0, daily: 4 },
             combined: { keys: ['reading', 'gunghap'], max: 1 } },
    basic: { name: '월 5,900',   price: 5900,  limits: { reading: 3,  gunghap: 2,  consult: 40,  mbti: 1, daily: 31 } },
    plus:  { name: '월 11,900',  price: 11900, limits: { reading: 6,  gunghap: 5,  consult: 90,  mbti: 1, daily: 62 }, hi: true },
    pro:   { name: '월 25,900',  price: 25900, limits: { reading: 11, gunghap: 10, consult: 200, mbti: 1, daily: 93 } }
  };
  // 예전 등급명 → 새 등급 (기존 회원 호환)
  var LEGACY = { lite: 'basic', standard: 'plus' };
  var PACK = { name: '상담팩', price: 9900, consult: 77, validDays: PASS_DAYS };
  // 사용자에게 직접 보이지 않는 내부 호출(요약·digest)의 1인 1일 남용 방지 한도.
  // summary: 상담 1회가 끝날 때 1번 / digest: 첫 풀이 1건당 1번(예전 풀이는 처음 열 때 1번) → 하루 이 정도면 충분
  var INTERNAL_DAILY = { summary: 20, digest: 12 };

  root.PASS_DAYS = PASS_DAYS;
  root.PLANS = PLANS;
  root.PLAN_LEGACY = LEGACY;
  root.CONSULT_PACK = PACK;
  root.INTERNAL_DAILY = INTERNAL_DAILY;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PASS_DAYS: PASS_DAYS, PLANS: PLANS, PLAN_LEGACY: LEGACY, CONSULT_PACK: PACK, INTERNAL_DAILY: INTERNAL_DAILY };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
