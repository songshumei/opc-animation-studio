#!/usr/bin/env python3
"""Check the agent skills in skills/: both languages present and in step, links resolve.

  python3 studio/tools/check_skills.py

For each skills/<name>/:
- SKILL.md (English, with name / description front matter, name = folder) and SKILL.zh-CN.md (Chinese, no front matter)
  both exist and have the same number of ## sections;
- every file in references/en/ also exists in references/zh-CN/ (zh-CN is complete; en may still be partial);
- every relative Markdown link in the skill's .md files points to a file that exists.
Exit code 0 when clean, 1 otherwise. Standard library only.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILLS = ROOT / "skills"
LINK = re.compile(r"\]\(([^)\s]+)\)")


def sections(text):
    return len(re.findall(r"^## ", text, re.M))


def check_skill(d):
    errs = []
    en, zh = d / "SKILL.md", d / "SKILL.zh-CN.md"
    if not en.exists() or not zh.exists():
        return [f"{d.name}: needs both SKILL.md and SKILL.zh-CN.md"]
    en_t, zh_t = en.read_text(encoding="utf-8"), zh.read_text(encoding="utf-8")
    m = re.match(r"\A---\n(.*?)\n---\n", en_t, re.S)
    if not m or not re.search(r"^description:", m.group(1), re.M):
        errs.append(f"{d.name}/SKILL.md: front matter with name and description missing")
    elif not re.search(rf"^name:\s*{re.escape(d.name)}\s*$", m.group(1), re.M):
        errs.append(f"{d.name}/SKILL.md: name must be {d.name}")
    if zh_t.startswith("---\n"):
        errs.append(f"{d.name}/SKILL.zh-CN.md: no front matter (agents load SKILL.md only)")
    if sections(en_t) != sections(zh_t):
        errs.append(f"{d.name}: SKILL.md has {sections(en_t)} ## sections, SKILL.zh-CN.md {sections(zh_t)}: update both")
    ref_en, ref_zh = d / "references" / "en", d / "references" / "zh-CN"
    if ref_en.exists():
        for f in sorted(ref_en.iterdir()):
            if not (ref_zh / f.name).exists():
                errs.append(f"{d.name}: references/en/{f.name} has no zh-CN counterpart")
    for md in sorted(d.rglob("*.md")):
        for target in LINK.findall(md.read_text(encoding="utf-8")):
            if re.match(r"^[a-z]+:", target) or target.startswith("#"):
                continue
            path = target.split("#")[0]
            if path and not (md.parent / path).exists():
                errs.append(f"{md.relative_to(ROOT)}: broken link {target}")
    return errs


def main():
    errs = []
    for d in sorted(p for p in SKILLS.iterdir() if p.is_dir()):
        errs += check_skill(d)
    for e in errs:
        print(e)
    print(f"{len(errs)} problem(s)" if errs else "skills OK")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
