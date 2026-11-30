/* 주주도사 이용 흐름 측정 (Google Analytics 4)
 * 목적: 방문 → 로그인 → 사주 등록 → 풀이 → 결제 중 어디서 사람이 빠지는지 숫자로 본다.
 * 사용법: 아래 GA_ID 에 측정 ID(G-로 시작) 한 줄만 넣으면 켜진다. 비어 있으면 아무것도 보내지 않는다.
 * 원칙: 이름·생년월일·이메일·상담 내용 같은 개인정보는 절대 보내지 않는다. (행동 이름과 요금제·도사 종류만)
 * 확인: 주소 끝에 ?trackdebug=1 을 붙이면 보내는 이벤트가 브라우저 콘솔에 찍힌다.
 */
(function (root) {
  var GA_ID = 'G-YL8RTX5800'; // GA4 웹 스트림(juju.bizmy.net) 측정 ID — 공개돼도 되는 값

  var debug = false;
  try { debug = /[?&]trackdebug=1/.test(location.search); } catch (e) {}

  root.dataLayer = root.dataLayer || [];
  function gtag() { root.dataLayer.push(arguments); }

  if (GA_ID) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    gtag('js', new Date());
    // 광고 개인화 신호는 끈다. 주소의 쿼리(결제 복귀 값 등)는 보내지 않도록 경로만 기록한다.
    gtag('config', GA_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: location.origin + location.pathname
    });
  }

  // 허용된 값만 통과: 짧은 문자열·숫자·불리언 (실수로 긴 글이나 개인정보가 섞이는 것을 막는다)
  function clean(params) {
    var out = {};
    for (var k in (params || {})) {
      var v = params[k];
      if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'string') out[k] = v.slice(0, 40);
    }
    return out;
  }

  root.track = function (name, params) {
    try {
      var p = clean(params);
      if (debug) console.log('[track]', name, p, GA_ID ? '' : '(GA_ID 없음 — 전송 안 함)');
      if (GA_ID) gtag('event', name, p);
    } catch (e) {}
  };
  // 요금제 등급처럼 사람 단위로 나눠 볼 값
  root.trackUser = function (props) {
    try {
      var p = clean(props);
      if (debug) console.log('[track:user]', p);
      if (GA_ID) gtag('set', 'user_properties', p);
    } catch (e) {}
  };

  // 화면 오류 자동 수집: 오류 종류·파일·줄 번호만 보낸다(오류 문장은 사용자 입력이 섞일 수 있어 보내지 않음).
  // 같은 오류는 한 페이지에서 한 번만, 전체 최대 5건까지만 보낸다.
  var errSent = {}, errCount = 0;
  function reportError(kind, err, file, line) {
    try {
      var name = (err && err.name) || kind;
      var f = String(file || '').split('/').pop().split('?')[0] || '-';
      var key = name + '|' + f + '|' + (line || 0);
      if (errSent[key] || errCount >= 5) return;
      errSent[key] = 1; errCount++;
      root.track('js_error', { kind: kind, name: name, file: f, line: Number(line) || 0, page: location.pathname.split('/').pop() || 'index.html' });
    } catch (e) {}
  }
  root.addEventListener('error', function (ev) {
    if (!ev || !ev.message) return; // 이미지 등 리소스 로딩 실패는 제외
    reportError('error', ev.error, ev.filename, ev.lineno);
  });
  root.addEventListener('unhandledrejection', function (ev) {
    var r = ev && ev.reason;
    reportError('promise', r instanceof Error ? r : null, '', 0);
  });
})(window);
