#!/usr/bin/env python3
"""Script engine: one topic -> knowledge map -> series plan -> per-episode script.

  python3 pipeline/engine.py new zhou --topic "周朝历史" --lang zh --minutes 6 --episodes 5
  python3 pipeline/engine.py run zhou --ep 1              # manual backend (default, no API cost)
  python3 pipeline/engine.py run zhou --ep 1 --backend api
  python3 pipeline/engine.py approve zhou plan            # sign off a gate
  python3 pipeline/engine.py redo zhou draft --ep 1       # throw away a step and everything after it
  python3 pipeline/engine.py check zhou --ep 1            # re-run local checks only
  python3 pipeline/engine.py status zhou

Every step writes a file. A step whose file exists is skipped, so you can edit any
output by hand and re-run: later steps pick up your edit.
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import checks  # noqa: E402
import llm  # noqa: E402
import schemas  # noqa: E402

from paths import PROJECTS, SKILLS, ROOT as ANIM  # noqa: E402  (ANIM = project root, used for relative printing)
import project  # noqa: E402
PROMPTS = Path(__file__).parent / "prompts"
SERIES = PROJECTS

# (step, scope, output file, effort, web search)
STEPS = [
    ("explore", "series", "knowledge.md", "high", True),        # 知识地图 (the workbench's file)
    ("plan", "series", "02-plan.json", "high", False),
    ("outline", "episode", "03-outline.json", "high", False),
    ("draft", "episode", "04-draft.json", "xhigh", False),
    ("review", "episode", "05-review.json", "high", False),
    ("revise", "episode", "06-script.json", "xhigh", False),
]
NAMES = [s[0] for s in STEPS]


def guide(path):
    """A writing guide from the skills (the same files agents read): skills/<skill>/references/<lang>/<file>."""
    return (SKILLS / path).read_text(encoding="utf-8")


def system_prompt():
    # Kept byte-identical across steps and series so the API can cache it.
    return (PROMPTS / "system.md").read_text(encoding="utf-8") \
        .replace("{{hook_toolbox}}", guide("topic-hook/references/zh-CN/hook-toolbox.md")) \
        .replace("{{templates}}", guide("script-writing/references/zh-CN/structures.md"))


def fill(name, **vals):
    text = (PROMPTS / f"{name}.md").read_text(encoding="utf-8")
    for k, v in vals.items():
        text = text.replace("{{" + k + "}}", str(v))
    left = re.findall(r"{{(\w+)}}", text)
    if left:
        raise SystemExit(f"prompt {name}: unfilled {left}")
    return text


def parse_json(text):
    t = text.strip()
    m = re.match(r"^```(?:json)?\s*(.*?)\s*```$", t, re.S)
    return json.loads(m.group(1) if m else t)


class Series:
    def __init__(self, slug):
        self.slug, self.dir = slug, SERIES / slug
        if not (self.dir / "project.toml").exists() and not (self.dir / "topic.json").exists():
            raise SystemExit(f"没有这个系列：{slug}（先运行 new）")
        self.pcfg = project.load(slug)
        c = self.pcfg
        self.cfg = {"topic": c["title"], "lang": c["lang"], "audience": c["audience"], "minutes": c["minutes"],
                    "episodes": c["episodes"], "gates": c["generate"].get("gates", [])}

    def epdir(self, ep):
        return self.dir / "episodes" / f"ep{ep:02d}"

    def path(self, step, ep):
        _, scope, fname, *_ = STEPS[NAMES.index(step)]
        return (self.dir if scope == "series" else self.epdir(ep)) / fname

    def story(self):
        """系列主线 + 衔接与伏笔 + each episode's chapter (story.md, edited in the workbench), or None."""
        f = self.dir / "story.md"
        if not f.exists():
            return None
        t = f.read_text(encoding="utf-8")
        return t if re.search(r"^##\s*[一1][、.]?\s*系列主线", t, re.M) else None

    def read(self, step, ep=None):
        if step == "plan" and self.story():
            return self.story()  # the plan is the series story now; 02-plan.json is only for old series
        p = self.path(step, ep)
        if step == "explore" and not p.exists():
            p = self.dir / "research" / "01-knowledge-map.md"  # (old layout)
        return p.read_text(encoding="utf-8") if p.exists() else None

    def done(self, step, ep=None):
        return self.read(step, ep) is not None

    def length_hint(self):
        m = self.cfg["minutes"]
        return f"{int(m * 60 * 3.2)} 字" if self.cfg["lang"].startswith("zh") else f"{int(m * 130)} words"

    def base(self):
        c = self.cfg
        return dict(topic=c["topic"], lang=c["lang"], audience=c["audience"],
                    episodes=c["episodes"], minutes=c["minutes"])


def build(s: Series, step, ep):
    return _build(s, step, ep) + project.brief(s.pcfg)


def _build(s: Series, step, ep):
    b = s.base()
    if step == "explore":
        return fill("explore", **b)
    b["knowledge_map"] = s.read("explore")
    if step == "plan":
        return fill("plan", **{k: b[k] for k in ("topic", "lang", "episodes", "minutes", "knowledge_map")})
    if step == "outline":
        return fill("outline", ep=ep, plan=s.read("plan"), **{k: b[k] for k in ("topic", "lang", "minutes", "knowledge_map")})
    if step == "draft":
        return fill("draft", ep=ep, outline=s.read("outline", ep), length_hint=s.length_hint(),
                    **{k: b[k] for k in ("topic", "lang", "minutes", "knowledge_map")})
    draft_checks = (s.epdir(ep) / "04-draft-checks.md").read_text(encoding="utf-8")
    if step == "review":
        return fill("review", script=s.read("draft", ep), checks=draft_checks,
                    **{k: b[k] for k in ("lang", "minutes", "knowledge_map")})
    if step == "revise":
        return fill("revise", script=s.read("draft", ep), review=s.read("review", ep), checks=draft_checks,
                    length_hint=s.length_hint(), **{k: b[k] for k in ("topic", "lang", "minutes", "knowledge_map")})


def after(s: Series, step, ep):
    """Local post-processing: checks after draft, full export after revise."""
    if step not in ("draft", "revise"):
        return None
    script = json.loads(s.read(step, ep))
    data, out, metrics, segs = checks.analyze(script, s.cfg["lang"], s.cfg["minutes"])
    d = s.epdir(ep)
    if step == "draft":
        (d / "04-draft-checks.md").write_text(checks.checks_md(out, metrics), encoding="utf-8")
    else:
        (d / "06-checks.md").write_text(checks.checks_md(out, metrics), encoding="utf-8")
        (d / "06-script.md").write_text(checks.script_md(script, segs), encoding="utf-8")
        (d / "07-structure.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


# the workbench keeps approvals in workflow.json, named by level
WB_KEY = {"explore": lambda ep: "knowledge", "plan": lambda ep: "story",
          "outline": lambda ep: f"ep{ep:02d}.scenes", "draft": lambda ep: f"ep{ep:02d}.lines"}


def approved(s, step, ep):
    f = s.dir / "workflow.json"
    if step in WB_KEY and f.exists():
        try:
            if WB_KEY[step](ep) in json.loads(f.read_text(encoding="utf-8")).get("approved", {}):
                return True
        except (ValueError, TypeError):
            pass
    p = s.path(step, ep)
    return (p.parent / f".approved-{step}").exists()


def cmd_run(a):
    s = Series(a.series)
    backend = llm.make(a.backend)
    system = system_prompt()
    # project gates are named by workbench level; the engine's steps keep their old names
    to_step = {v: k for k, v in project.OLD_GATES.items()}
    gates = [] if a.auto else [to_step.get(g, g) for g in s.cfg.get("gates", [])]
    for step, scope, fname, effort, web in STEPS:
        ep = a.ep if scope == "episode" else None
        out_path = s.path(step, ep)
        if step == "plan" and s.story():
            out_path = s.dir / "story.md"
        if not s.done(step, ep):
            out_path.parent.mkdir(parents=True, exist_ok=True)
            schema = schemas.BY_STEP.get(step)
            print(f"▶ {step} …", flush=True)
            try:
                text = backend.call(step=step, system=system, user=build(s, step, ep), schema=schema,
                                    web=web, effort=effort, workdir=out_path.parent)
            except llm.Waiting as w:
                print(f"⏸ 等待回答：{w}\n  提示词：{Path(str(w)).with_name(step + '.prompt.md')}")
                return
            if schema:
                try:
                    data = parse_json(text)
                except json.JSONDecodeError as e:
                    raise SystemExit(f"{step}: 回答不是合法 JSON：{e}")
                errs = schemas.validate(data, schema)
                if errs:
                    raise SystemExit(f"{step}: 回答不符合 schema：\n  " + "\n  ".join(errs[:20]))
                text = json.dumps(data, ensure_ascii=False, indent=1)
            out_path.write_text(text, encoding="utf-8")
            print(f"✔ {step} → {out_path.relative_to(ANIM)}")
        res = after(s, step, ep)
        if res is not None:
            fails = sum(1 for l, *_ in res if l == "fail")
            print(f"  自动检查：{fails} 项不通过，{sum(1 for l, *_ in res if l == 'warn')} 项提醒")
        if step == a.until:
            print(f"■ 停在 {step}（--until）")
            return
        if step in gates and not approved(s, step, ep):
            print(f"■ 关卡：请检查 {out_path.relative_to(ANIM)}，可以直接改文件；"
                  f"确认后运行  engine.py approve {s.slug} {step}" + (f" --ep {ep}" if ep else ""))
            return
    final = s.epdir(a.ep) / "06-script.md"
    fails = [(r, m) for l, r, m in (res or []) if l == "fail"]
    if fails:
        print(f"■ 第 {a.ep} 集已成稿，但还有 {len(fails)} 项检查不通过：")
        for r, m in fails:
            print(f"    ❌ {r}：{m}")
        print(f"  可以手改 06-script.json 后运行  engine.py check {s.slug} --ep {a.ep}，"
              f"或运行  engine.py redo {s.slug} revise --ep {a.ep}  重写修改稿")
    else:
        print(f"■ 第 {a.ep} 集完成，检查全部通过：{final.relative_to(ANIM)}")


def cmd_new(a):
    d = SERIES / a.series
    if project.path(a.series).exists():
        raise SystemExit(f"系列已存在：{d}")
    gates = a.gates.split(",") if a.gates else []
    project.create(a.series, a.topic, lang=a.lang, audience=a.audience, minutes=a.minutes, episodes=a.episodes,
                   **{"generate.gates": gates})
    print(f"✔ 新系列 {a.series}；关卡：{gates or '无（全自动）'}")


def cmd_approve(a):
    s = Series(a.series)
    p = s.path(a.step, a.ep)
    if not p.exists():
        raise SystemExit(f"{a.step} 还没有输出，现在还签收不了。先运行  engine.py run {s.slug} --ep {a.ep}，"
                         f"等它停在 {a.step} 的关卡再签收（status 可以看进度）")
    (p.parent / f".approved-{a.step}").touch()
    print(f"✔ 已签收 {a.step}")


def cmd_redo(a):
    s = Series(a.series)
    i = NAMES.index(a.step)
    for step, scope, *_ in STEPS[i:]:
        ep = a.ep if scope == "episode" else None
        p = s.path(step, ep)
        extra = [p.parent / f".approved-{step}", p.parent / "_requests" / f"{step}.response.json",
                 p.parent / "_requests" / f"{step}.response.md"]
        if step == "draft":
            extra.append(p.parent / "04-draft-checks.md")
        if step == "revise":
            extra += [p.parent / n for n in ("06-checks.md", "06-script.md", "07-structure.json")]
        for f in [p] + extra:
            if f.exists():
                f.unlink()
                print(f"✗ {f.relative_to(ANIM)}")


def cmd_check(a):
    s = Series(a.series)
    for step in ("draft", "revise"):
        if s.read(step, a.ep):
            res = after(s, step, a.ep)
            print(f"{step}:\n" + checks.failures_text(res))


def cmd_status(a):
    s = Series(a.series)
    print(f"{s.slug}: {s.cfg['topic']}（{s.cfg['lang']}，{s.cfg['episodes']} 集 × {s.cfg['minutes']} 分钟）")
    eps = sorted(int(p.name[2:]) for p in (s.dir / "episodes").glob("ep[0-9][0-9]"))
    for step, scope, *_ in STEPS:
        for ep in ([None] if scope == "series" else eps or [1]):
            mark = "✔" if s.done(step, ep) else "·"
            gate = " [已签收]" if approved(s, step, ep) else (" [关卡]" if step in s.cfg.get("gates", []) else "")
            print(f"  {mark} {step}{'' if ep is None else f' ep{ep:02d}'}{gate}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("new")
    p.add_argument("series")
    p.add_argument("--topic", required=True)
    p.add_argument("--lang", default="zh")
    p.add_argument("--audience", default="对这个领域没有背景知识的国际观众")
    p.add_argument("--minutes", type=float, default=6)
    p.add_argument("--episodes", type=int, default=5)
    p.add_argument("--gates", default="plan,outline", help="逗号分隔；留空为全自动")
    p = sub.add_parser("run")
    p.add_argument("series")
    p.add_argument("--ep", type=int, default=1)
    p.add_argument("--backend", choices=["manual", "api"], default="manual")
    p.add_argument("--until", choices=NAMES)
    p.add_argument("--auto", action="store_true", help="忽略关卡，一路跑完")
    p = sub.add_parser("approve")
    p.add_argument("series")
    p.add_argument("step", choices=NAMES)
    p.add_argument("--ep", type=int, default=1)
    p = sub.add_parser("redo")
    p.add_argument("series")
    p.add_argument("step", choices=NAMES)
    p.add_argument("--ep", type=int, default=1)
    for n in ("check", "status"):
        p = sub.add_parser(n)
        p.add_argument("series")
        p.add_argument("--ep", type=int, default=1)
    a = ap.parse_args()
    {"run": cmd_run, "new": cmd_new, "approve": cmd_approve, "redo": cmd_redo,
     "check": cmd_check, "status": cmd_status}[a.cmd](a)


if __name__ == "__main__":
    main()
