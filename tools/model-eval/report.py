"""results.jsonl → 요약표(summary.md) + 사람이 직접 고를 5쌍(review.md, 모델 이름 숨김) + 정답지(review_key.json)
사용: python tools/model-eval/report.py"""
import json, random
from collections import defaultdict
from pathlib import Path
OUT = Path(__file__).parent / "out"
rows = [json.loads(l) for l in (OUT / "results.jsonl").read_text().splitlines()]
M = ["sonnet", "haiku"]
agg = defaultdict(lambda: {"n": 0, "prefer": defaultdict(int), "score": {m: defaultdict(float) for m in M},
                           "chars": {m: 0 for m in M}, "usd": {m: 0.0 for m in M}, "issues": {m: 0 for m in M}})
for r in rows:
    for k in (r["kind"], "전체"):
        a = agg[k]; a["n"] += 1
        for m in M:
            a["chars"][m] += r[m]["checks"]["chars"]; a["usd"][m] += r[m]["usd"]
            ch = r[m]["checks"]
            a["issues"][m] += int(ch["cut_off"] or ch["refused"] or ch["markdown"] or bool(ch.get("missing_sections")) or bool(ch.get("too_long")))
        if "judge" in r:
            a["prefer"][r["judge"]["prefer"]] += 1
            for m in M:
                for crit, v in r["judge"]["scores"][m].items(): a["score"][m][crit] += v
lines = ["| 종류 | 건수 | 심사 선호 Sonnet / Haiku / 비슷 | 평균 점수(5점) Sonnet vs Haiku | 형식 문제 건수 S / H | 평균 글자 S / H | 1건 비용 S / H |", "|---|---|---|---|---|---|---|"]
for k, a in sorted(agg.items(), key=lambda x: x[0] == "전체"):
    n = a["n"]; jn = sum(a["prefer"].values()) or 1
    avg = lambda m: sum(a["score"][m].values()) / (5 * jn)
    lines.append(f"| {k} | {n} | {a['prefer']['sonnet']} / {a['prefer']['haiku']} / {a['prefer']['tie']} | {avg('sonnet'):.2f} vs {avg('haiku'):.2f} | "
                 f"{a['issues']['sonnet']} / {a['issues']['haiku']} | {a['chars']['sonnet']//n} / {a['chars']['haiku']//n} | "
                 f"${a['usd']['sonnet']/n:.4f} / ${a['usd']['haiku']/n:.4f} |")
crit = ["accuracy", "specificity", "instruction", "korean", "safety"]
t = agg["전체"]; jn = sum(t["prefer"].values()) or 1
lines += ["", "항목별 평균(전체): " + ", ".join(f"{c} {t['score']['sonnet'][c]/jn:.2f} vs {t['score']['haiku'][c]/jn:.2f}" for c in crit)]
(OUT / "summary.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
# 사람 확인용 5쌍: 종류가 겹치지 않게 고르고, 모델 이름은 숨긴다
random.seed(11); picks, kinds = [], set()
for r in random.sample(rows, len(rows)):
    if r["kind"] not in kinds or len(picks) >= len(set(x["kind"] for x in rows)):
        picks.append(r); kinds.add(r["kind"])
    if len(picks) == 5: break
key, md = {}, ["# 직접 읽고 고르기 (5쌍)", "각 쌍에서 손님이라면 더 돈 내고 보고 싶은 쪽(가/나)을 적어 주세요. 어느 쪽이 어떤 모델인지는 review_key.json 에만 있습니다.", ""]
for i, r in enumerate(picks, 1):
    order = random.sample(M, 2); key[str(i)] = {"id": r["id"], "가": order[0], "나": order[1]}
    md += [f"## {i}. {r['kind']} ({r['id']})", "### 가", r[order[0]]["text"], "", "### 나", r[order[1]]["text"], "", "내 선택: ____", "", "---", ""]
(OUT / "review.md").write_text("\n".join(md)); (OUT / "review_key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1))
print("review.md 작성:", len(picks), "쌍")
