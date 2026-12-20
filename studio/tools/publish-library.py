#!/usr/bin/env python3
"""Copy the public parts of your workspace library into this repository's library/ (the defaults a new
workspace starts from). Run it when the vocab, sound list etc. changed and should be published;
then review `git diff library/` and commit.

  .venv/bin/python studio/tools/publish-library.py        # (or: python3 …)

Copied: prompts/ geo/ fonts/, the sound library's lists (not the audio), assets/README.md and the
image styles of assets/assets.json. Not copied: your asset cards and images, projects, media, docs.
Writing guides are not in the library: they live in skills/<skill>/references/<lang>/ and are edited there.
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
from paths import LIBRARY, PUBLIC_LIBRARY  # noqa: E402

DIRS = ["prompts", "geo", "fonts"]
SOUND = ["README.md", "sources.toml", "verified.json", "CREDITS.md", "catalog.json"]


def main():
    src, dst = LIBRARY, PUBLIC_LIBRARY
    if src.resolve() == dst.resolve():
        sys.exit("工作区的 library 就是本仓库的 library，不用复制")
    for d in DIRS:
        if (src / d).exists():
            shutil.rmtree(dst / d, ignore_errors=True)
            shutil.copytree(src / d, dst / d, ignore=shutil.ignore_patterns("__pycache__", ".DS_Store"))
    (dst / "sound").mkdir(parents=True, exist_ok=True)
    for f in SOUND:
        if (src / "sound" / f).exists():
            shutil.copy2(src / "sound" / f, dst / "sound" / f)
    (dst / "assets").mkdir(parents=True, exist_ok=True)
    if (src / "assets" / "README.md").exists():
        shutil.copy2(src / "assets" / "README.md", dst / "assets" / "README.md")
    styles = json.loads((src / "assets" / "assets.json").read_text(encoding="utf-8")).get("styles", {})
    (dst / "assets" / "assets.json").write_text(
        json.dumps({"styles": styles, "groups": [], "assets": {}}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"已复制到 {dst}，用 git diff library/ 看改了什么")


if __name__ == "__main__":
    main()
