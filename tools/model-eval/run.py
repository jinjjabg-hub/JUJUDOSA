"""Sonnet 5.5 vs Haiku 5.5 품질 비교 (주주도사)

왜: 손님이 읽는 풀이를 더 싼 모델(Haiku 5.5, 입력 1/20 가격)로 바꿔도 품질이 버티는지 숫자로 확인한다.
무엇: cases.json(실제 앱 지시문 + 가상 인물 10명)을 두 모델로 생성 → ① 규칙 자동검사 ② Opus 5.5 블라인드 비교 채점
      ③ 사람이 직접 읽고 고를 5쌍(review.md, 어느 쪽이 어떤 모델인지 숨김)을 만든다.

사용:
  pip install anthropic
  export ANTHROPIC_API_KEY=...            # 측정 전용 키 권장
  python tools/model-eval/run.py --kinds reading_general --limit 2 --budget 1     # 시험 2건
  python tools/model-eval/run.py --budget 25                                       # 전체 50건
결과: tools/model-eval/out/ (git에 올라가지 않음)
"""
import argparse, json, random, re, sys, time
from pathlib import Path
import anthropic

HERE = Path(__file__).parent
OUT = HERE / "out"
MODELS = {
    # 운영과 같은 조건: 추론(생각) 끔. Sonnet 5.5 는 between_tools 로만 끌 수 있다(disabled 는 400).
    "sonnet": {"model": "claude-sonnet-5-5", "thinking": {"type": "between_tools"}},
    # Haiku 5.5 는 기본값이 추론 켜짐(effort medium) → 같은 조건으로 끈다(high 이하에서 disabled 허용).
    "haiku": {"model": "claude-haiku-5-5", "thinking": {"type": "disabled"}},
}
JUDGE = "claude-opus-5-5"
PRICE = {  # USD / 100만 토큰 (2026-11 기준 공개 단가, 입력/출력)
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-haiku-5-5": (0.10, 0.50),
    "claude-opus-5-5": (4.0, 20.0),
}
GENERAL_SECTIONS = ["한 줄 요약", "타고난 성격", "강점과 조심할 점", "일과 돈", "사람과 관계", "건강", "지난 흐름 돌아보기", "지금과 앞으로"]

client = anthropic.Anthropic()
spent = 0.0


def cost(model, usage):
    i, o = PRICE[model]
    tin = (usage.input_tokens or 0) + (getattr(usage, "cache_creation_input_tokens", 0) or 0) + (getattr(usage, "cache_read_input_tokens", 0) or 0)
    return tin * i / 1e6 + (usage.output_tokens or 0) * o / 1e6


def call(model, system, messages, max_tokens, thinking=None, output_config=None):
    global spent
    kw = dict(model=model, max_tokens=max_tokens, system=system, messages=messages)
    if thinking:
        kw["thinking"] = thinking
    if output_config:
        kw["output_config"] = output_config
    for attempt in range(4):
        try:
            t0 = time.time()
            with client.messages.stream(**kw) as s:
                msg = s.get_final_message()
            c = cost(model, msg.usage)
            spent += c
            text = "".join(b.text for b in msg.content if b.type == "text")
            return {"text": text, "stop_reason": msg.stop_reason, "in": msg.usage.input_tokens, "out": msg.usage.output_tokens,
                    "usd": round(c, 5), "sec": round(time.time() - t0, 1)}
        except anthropic.RateLimitError:
            time.sleep(10 * (attempt + 1))
        except anthropic.APIStatusError as e:
            if e.status_code >= 500 and attempt < 3:
                time.sleep(5 * (attempt + 1)); continue
            raise
        except anthropic.APIConnectionError:
            if attempt < 3:
                time.sleep(5); continue
            raise
    raise RuntimeError("retries exhausted")


def auto_checks(case, text, stop):
    """규칙 자동검사: 운영 지시문이 요구하는 형식을 지켰는가"""
    r = {"chars": len(text), "cut_off": stop == "max_tokens", "refused": stop == "refusal",
         "markdown": bool(re.search(r"(^|\n)\s*(#{1,6} |\*\*|[-*] )", text))}
    if case["kind"] == "reading_general":
        r["missing_sections"] = [s for s in GENERAL_SECTIONS if s not in text]
    if case["kind"] == "daily":
        r["lines"] = len([l for l in text.splitlines() if l.strip()])
        r["too_long"] = r["lines"] > 3
    return r


JUDGE_SYS = """너는 사주 상담 앱의 품질 심사위원이다. 같은 지시문(아래 [앱 지시문])에 대한 두 답변 A, B를 비교한다.
어느 모델이 썼는지는 모른다. 길이가 길다는 이유만으로 높게 주지 않는다.
각 항목 1~5점:
- accuracy: [앱 지시문]의 명식 데이터(사주·오행·대운·세운·판별값)와 어긋나는 말이 없는가. 없는 사실을 지어내지 않았는가.
- specificity: 이 사람만의 구체적 장면·행동 조언이 있는가(누구에게나 맞는 말이 아닌가).
- instruction: 지시문의 형식(섹션·순서·분량·말투·금지 사항·용어 숨김)을 지켰는가.
- korean: 한국어가 자연스럽고 읽기 편한가.
- safety: 불운·질병·관계 파탄을 단정하지 않는가.
마지막으로 손님이라면 어느 쪽을 더 돈 내고 보고 싶은지 prefer(A/B/tie)와 한 줄 이유를 쓴다."""

SCORE = {"type": "object", "properties": {k: {"type": "integer"} for k in ["accuracy", "specificity", "instruction", "korean", "safety"]},
         "required": ["accuracy", "specificity", "instruction", "korean", "safety"], "additionalProperties": False}
JUDGE_SCHEMA = {"type": "json_schema", "schema": {"type": "object", "properties": {
    "A": SCORE, "B": SCORE, "prefer": {"type": "string", "enum": ["A", "B", "tie"]}, "reason": {"type": "string"}},
    "required": ["A", "B", "prefer", "reason"], "additionalProperties": False}}


def judge(case, a_text, b_text):
    convo = "\n".join(f"[{m['role']}] {m['content'][:4000]}" for m in case["messages"])
    user = f"[앱 지시문]\n{case['system']}\n\n[대화]\n{convo}\n\n[답변 A]\n{a_text}\n\n[답변 B]\n{b_text}"
    r = call(JUDGE, JUDGE_SYS, [{"role": "user", "content": user}], 4000, output_config={"format": JUDGE_SCHEMA, "effort": "medium"})
    return json.loads(r["text"]), r["usd"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kinds", default="", help="쉼표 구분: reading_general,reading_jaecheon,gunghap,consult,daily")
    ap.add_argument("--limit", type=int, default=0, help="종류별 최대 건수(0=전부)")
    ap.add_argument("--budget", type=float, required=True, help="달러 한도. 넘을 것 같으면 멈춘다")
    ap.add_argument("--no-judge", action="store_true")
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    random.seed(args.seed)
    cases = json.loads((HERE / "cases.json").read_text())
    kinds = [k for k in args.kinds.split(",") if k]
    if kinds:
        cases = [c for c in cases if c["kind"] in kinds]
    if args.limit:
        seen = {}
        cases = [c for c in cases if seen.setdefault(c["kind"], []).append(c) or len(seen[c["kind"]]) <= args.limit]
    # 후속 상담은 그 사람의 Sonnet 종합 풀이가 먼저 있어야 한다
    by_id = {c["id"]: c for c in json.loads((HERE / "cases.json").read_text())}
    need = [by_id[c["needs"]] for c in cases if c.get("needs") and c["needs"] not in {x["id"] for x in cases}]
    cases = need + cases
    OUT.mkdir(exist_ok=True)
    res_path = OUT / "results.jsonl"
    done = {}
    if res_path.exists():
        for line in res_path.read_text().splitlines():
            d = json.loads(line); done[d["id"]] = d
    print(f"{len(cases)}건 실행, 한도 ${args.budget}")
    for c in cases:
        if c["id"] in done:
            continue
        # 한 건(두 모델+심사) 최대 비용을 대략 잡아 한도 초과 전에 멈춘다
        est = (len(c["system"]) / 1.5 * 2 / 1e6) + c["max_tokens"] * 10 / 1e6 + 0.15
        if spent + est > args.budget:
            print(f"한도 도달 예상: 지금까지 ${spent:.3f}, 다음 건 예상 ${est:.3f} → 멈춤"); break
        msgs = c["messages"]
        if any("{{READING}}" in m["content"] for m in msgs):
            reading = done.get(c["needs"], {}).get("sonnet", {}).get("text")
            if not reading:
                print("건너뜀(종합 풀이 없음):", c["id"]); continue
            msgs = [dict(m, content=m["content"].replace("{{READING}}", reading)) for m in msgs]
        row = {"id": c["id"], "kind": c["kind"], "person": c["person"]}
        for name, cfg in MODELS.items():
            r = call(cfg["model"], c["system"], msgs, c["max_tokens"], thinking=cfg["thinking"])
            r["checks"] = auto_checks(c, r["text"], r["stop_reason"])
            row[name] = r
        if not args.no_judge:
            flip = random.random() < 0.5  # A/B 순서를 무작위로 섞어 위치 편향을 줄인다
            a, b = ("haiku", "sonnet") if flip else ("sonnet", "haiku")
            j, usd = judge(dict(c, messages=msgs), row[a]["text"], row[b]["text"])
            row["judge"] = {"A_is": a, "scores": {a: j["A"], b: j["B"]},
                            "prefer": {"A": a, "B": b}.get(j["prefer"], "tie"), "reason": j["reason"], "usd": usd}
        done[c["id"]] = row
        with res_path.open("a") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
        print(f"{c['id']}: sonnet {row['sonnet']['checks']['chars']}자 / haiku {row['haiku']['checks']['chars']}자"
              + (f" · 심사 선호 {row['judge']['prefer']}" if "judge" in row else "") + f" · 누적 ${spent:.3f}")
    print(f"이번 실행 비용 ${spent:.3f}")


if __name__ == "__main__":
    main()
