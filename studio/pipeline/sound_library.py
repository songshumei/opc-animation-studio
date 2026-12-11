"""音效 / 音乐素材库：从原始出处核对授权、下载、生成目录和署名。

数据都在 workspace/library/sound/：
  sources.toml   出处清单（我们维护）：每个原始出处的作者、授权、页面、下载地址、中文分类
  verified.json  verify 的结果：每个页面实际写的授权、核对日期
  audio/<id>/    下载下来的原始音频（不进版本库）
  catalog.json   catalog 生成：每个音频文件一行（id、文件、出处、授权、作者、类型、时长、标签）
  CREDITS.md     catalog 生成：出处列表（全是 CC0，不用署名）

  python3 studio/pipeline/sound_library.py verify    # 打开每个原始页面核对授权（不下载音频）
  python3 studio/pipeline/sound_library.py fetch     # 下载缺的出处（已下载的跳过）
  python3 studio/pipeline/sound_library.py catalog   # 扫描 audio/，生成 catalog.json 和 CREDITS.md
  python3 studio/pipeline/sound_library.py all       # verify + fetch + catalog
"""
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import FFMPEG, LIBRARY  # noqa: E402

SOUND = LIBRARY / "sound"
SOURCES = SOUND / "sources.toml"
AUDIO = SOUND / "audio"
AUDIO_EXT = {".wav", ".ogg", ".mp3", ".flac", ".m4a", ".aiff", ".aif"}
UA = {"User-Agent": "Mozilla/5.0 (animation-studio sound library)"}
LICENSE_URL = {
    "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
    "CC-BY-3.0": "https://creativecommons.org/licenses/by/3.0/",
    "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/",
}
KIND_ZH = {"sfx": "音效", "ambience": "环境声", "stinger": "音乐短句", "music": "背景音乐"}


def sources() -> list[dict]:
    """Only CC0 sources: no attribution needed anywhere the sounds are used."""
    out = tomllib.loads(SOURCES.read_text(encoding="utf-8"))["source"]
    bad = [s["id"] for s in out if s["license"] != "CC0-1.0"]
    if bad:
        sys.exit(f"sources.toml 只收 CC0，这些不是：{', '.join(bad)}")
    return out


def get(url: str, timeout=60) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


# ---------------- verify ----------------

def page_licenses(html: str) -> list[str]:
    """The licenses a source page declares, as SPDX-like ids."""
    found = []
    i = html.find("License(s)")  # OpenGameArt: a License(s) field with license links
    part = html[i:i + 4000] if i >= 0 else html
    if i >= 0:
        part = part.split("Collections")[0]
    for m in re.finditer(r"creativecommons\.org/(publicdomain/zero/1\.0|licenses/by/(3\.0|4\.0))", part):
        lic = "CC0-1.0" if m.group(1).startswith("publicdomain") else f"CC-BY-{m.group(2)}"
        if lic not in found:
            found.append(lic)
    return found


def verify():
    out, bad = {}, []
    for s in sources():
        try:
            lic = page_licenses(get(s["page"]).decode("utf-8", "replace"))
        except Exception as e:  # noqa: BLE001
            lic, err = [], str(e)
        else:
            err = ""
        ok = s["license"] in lic
        out[s["id"]] = {"page": s["page"], "page_says": lic, "listed": s["license"], "ok": ok, "checked": time.strftime("%Y-%m-%d"), **({"error": err} if err else {})}
        if not ok:
            bad.append(f'{s["id"]}: 清单写 {s["license"]}，页面上是 {lic or err or "（没找到）"}')
        time.sleep(0.5)
    (SOUND / "verified.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"核对了 {len(out)} 个出处，{len(out) - len(bad)} 个一致")
    for b in bad:
        print("  ✗", b)
    return not bad


# ---------------- fetch ----------------

def extract(data: bytes, name: str, dest: Path) -> int:
    """Save the audio files in a download (a single file, .zip or .7z) under dest/. Returns how many."""
    dest.mkdir(parents=True, exist_ok=True)
    n = 0
    low = name.lower()
    if low.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for info in z.infolist():
                p = Path(info.filename)
                if info.is_dir() or p.suffix.lower() not in AUDIO_EXT or "__MACOSX" in p.parts or p.name.startswith("._"):
                    continue
                target = dest / p.name
                if target.exists():  # same name in two folders: keep both
                    target = dest / f"{p.parent.name}-{p.name}"
                target.write_bytes(z.read(info))
                n += 1
    elif low.endswith(".7z"):
        try:
            import py7zr  # optional: only two sources are .7z
        except ImportError:
            print(f"    跳过 {name}：解 .7z 需要 py7zr（.venv/bin/pip install py7zr）")
            return 0
        with tempfile.TemporaryDirectory() as tmp, py7zr.SevenZipFile(io.BytesIO(data)) as z:
            z.extractall(tmp)
            for p in Path(tmp).rglob("*"):
                if p.is_file() and p.suffix.lower() in AUDIO_EXT:
                    shutil.copy2(p, dest / p.name)
                    n += 1
    elif Path(low).suffix in AUDIO_EXT:
        (dest / urllib.parse.unquote(Path(name).name)).write_bytes(data)
        n = 1
    return n


def fetch():
    total = 0
    for s in sources():
        dest = AUDIO / s["id"]
        if dest.exists() and any(dest.iterdir()):
            continue
        name = urllib.parse.urlparse(s["download"]).path
        try:
            n = extract(get(s["download"], timeout=300), name, dest)
            print(f"  ✓ {s['id']}: {n} 个文件")
            total += n
        except Exception as e:  # noqa: BLE001
            print(f"  ✗ {s['id']}: {e}（原始页面 {s['page']}）")
            shutil.rmtree(dest, ignore_errors=True)
        time.sleep(0.5)
    print(f"新下载 {total} 个文件")


# ---------------- catalog ----------------

def duration(p: Path) -> float | None:
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", str(p)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    return round(int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), 2) if m else None


def words(name: str) -> list[str]:
    stem = re.sub(r"([a-z])([A-Z])", r"\1 \2", Path(name).stem)
    return [w for w in re.split(r"[^A-Za-z]+", stem.lower()) if len(w) > 1]


def catalog():
    items = []
    by_id = {s["id"]: s for s in sources()}
    for sid, s in by_id.items():
        d = AUDIO / sid
        if not d.exists():
            continue
        for p in sorted(d.iterdir()):
            if p.suffix.lower() not in AUDIO_EXT:
                continue
            items.append({
                "id": f"{sid}/{p.stem}", "file": f"audio/{sid}/{p.name}", "source": sid,
                "kind": s["kind"], "zh": s["zh"], "tags": sorted(set(words(p.name) + [w for w in re.split(r"[、，,\s]+", s.get("use", "")) if w])),
                "license": s["license"], "author": s["author"], "title": s["title"], "page": s["page"], "seconds": duration(p),
            })
    (SOUND / "catalog.json").write_text(json.dumps({"generated": time.strftime("%Y-%m-%d"), "count": len(items), "items": items},
                                                   ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    lines = ["# 出处", "", "全部是 CC0（公共领域）：可商用、可修改，不需要署名。下面列出原始出处供查阅。", ""]
    used = {i["source"] for i in items}
    for s in by_id.values():
        if s["id"] in used:
            lines.append(f'- {s["title"]} — {s["author"]} — {s["page"]}')
    (SOUND / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    kinds = {}
    for i in items:
        kinds[i["kind"]] = kinds.get(i["kind"], 0) + 1
    print(f"目录：{len(items)} 个文件，" + "、".join(f"{KIND_ZH[k]} {n}" for k, n in kinds.items()))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd in ("verify", "all"):
        verify()
    if cmd in ("fetch", "all"):
        fetch()
    if cmd in ("catalog", "all"):
        catalog()
