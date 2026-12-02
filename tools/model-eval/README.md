# 모델 품질 비교 (Sonnet 5.5 vs Haiku 5.5)

**왜**: 손님이 읽는 풀이를 더 싼 모델로 바꿔도 품질이 버티는지 숫자로 확인한다. Haiku 5.5는 Sonnet 5.5의 1/20 가격이다.

**무엇**: 실제 앱 지시문 + 가상 인물 10명 × 5종(종합 풀이, 재물 도사, 궁합, 후속 상담, 오늘의 운세) = 50건
1. 두 모델로 생성. 운영과 같게 추론은 끄고 생성한다.
2. 규칙 자동검사: 섹션 빠짐, 잘림, 마크다운, 운세 3줄 초과
3. Opus 5.5 블라인드 비교 채점: 정확성·구체성·지시 준수·한국어·안전, 선호
4. 사람이 직접 고를 5쌍(`out/review.md`)

**실행**
```bash
pip install anthropic
python tools/model-eval/run.py --kinds reading_general --limit 2 --budget 1   # 시험 2건
python tools/model-eval/run.py --budget 25                                     # 전체
python tools/model-eval/report.py                                              # 요약표 + 5쌍
```
`ANTHROPIC_API_KEY` 환경변수가 필요하다. 측정 전용 키를 쓰고, 끝나면 지운다.
지시문을 바꿨으면 `node tools/model-eval/capture.js`로 `cases.json`을 다시 만든다.
