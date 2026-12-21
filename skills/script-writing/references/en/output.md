# Into the script

## Draft format (`drafts/<seg>-v<N>.md`)

For people to read and for the checker to check; after the user says yes, `draft_to_toml.py` turns it into `script.toml` as it is. One sentence a line, one line per final `[[line]]`.

```markdown
# ① The Partition of Jin: Wei's birth certificate   ← segment title: ①②… is the segment number (or add "> seg: 01")
> Question: how did a family of ministers become a ruling house?
> Content: three families destroy the Zhi → the king makes them lords → Marquis Wen's people
> IDs: W01, W02, W06
> Visuals: opens on the Jinyang flood; bright and grand afterwards
> Cliffhanger: But Wu Qi later went over to Chu
> question q-water: How does a state born in a flood die in one?
> v3: cut to 110 s                     ← a > line with no known key is a note, not script

## Scene 1: An empty throne             ← scene (starts with ##)
> Role: setup
> Point: four ministers' families hollow out Jin; the Zhi move first
> Visual: map of Jin → four families around an empty throne
> Year: -453
> Assets: Zhi Bo, Duke of Jin, map
In 403 BC, the Zhou king signed three birth certificates
Wei was born in a flood〔opens q-water〕
Duke: ministers can be rulers?        ← character line: "who: line"
News: Qin would attack whoever helped〔narration〕  ← looks like a character line, is narration
```

- `#`, `##` and blank lines are not sentences; `>` lines are fields or notes.
- `who: line` is spoken by a character (`who`), at most 8 words; everything else is narration. The checker takes 1–5 characters with no space before a colon, not starting with a digit, as a name (for Chinese it also skips verbs such as 说/评/问; see the zh-CN page). So a longer English name ("Viewer:") is read as narration: give the speaker a short label and its voice in `[episode.voices]`. When narration looks like a character line, use a comma or end the line with 〔narration〕. The converter lists every character line it found: read the list before delivering.
- Mark words to highlight in the subtitles with 【】.
- No end punctuation; commas and colons inside a sentence are where subtitles break (≤16 words a sentence).
- End-of-line markers (not spoken, not in subtitles): `〔opens q-id〕` this line raises a question, `〔closes q-id〕` it answers it, `〔year -403〕` its year (a line saying "403 BC" is picked up by itself), `〔narration〕` as above. Define each question once under a segment title: `> question q-id: …`. Chinese markers 〔开 …〕〔收 …〕〔年 …〕〔旁白〕 work too.

### Segment fields (`>` lines under the title → `[[segment]]`)

| In the draft | In the script | What it is |
|---|---|---|
| Question | `question` | the small question this segment answers |
| Content | `content` | what it covers, a sentence or two, for the workbench and story.md |
| IDs | `ids` | fact-table IDs used |
| Visuals | `memes` | the segment's look and jokes |
| Cliffhanger | `cliffhanger` | the hook at its end; none in the last segment |
| Secs | `secs` | estimated from the length if left out (2.5 words / 3.3 Chinese characters a second) |

The title goes into `[segments]`: `"01" = "① The Partition of Jin"` (version tags like "(v3)" are dropped).

### Scene fields (`>` lines under a `##` → `[[scene]]`)

| In the draft | In the script | What it is |
|---|---|---|
| Role | `role` | one of hook, setup, explain, conflict, twist, cliffhanger, joke (stored as 钩子 铺垫 解释 冲突 反转 悬念 梗; the workbench takes nothing else). Left out: a heading with "hook" is a hook, one with "ending" or "cliffhanger" a cliffhanger, anything else setup |
| Point | `point` | the one thing the scene makes clear; the `##` heading if left out |
| Visual | `visual` | the pictures the storyboard should draw, joined with → |
| Year | `year` | for the timeline; the first dated line of the scene if left out |
| Assets | `assets` | people, maps, props it needs, comma-separated |

**Scenes drive the storyboard**: shots are made scene by scene, so the more concrete `Visual` is, the less the storyboard is redone. A scene you cannot picture usually means the draft tells instead of shows.

## Into script.toml

**Only after the user says yes.** Use the converter, do not copy by hand:

```bash
python3 studio/tools/draft_to_toml.py <project>/episodes/ep01/script.toml drafts/seg1-v3.md drafts/seg2-v2.md   # preview
python3 studio/tools/draft_to_toml.py <project>/episodes/ep01/script.toml drafts/seg1-v3.md drafts/seg2-v2.md --write
python3 studio/tools/script_check.py <project>/episodes/ep01/script.toml
```

What it does:

- It replaces only the segments the drafts give and keeps the rest; for a whole new episode add `--replace-all` (segments with no draft and questions nobody uses go too).
- **Line ids stay where they can**: an unchanged line and an edited line keep their id (their shots stay; only that line is voiced again); inserted lines get new numbers. Never edit an `id` by hand.
- A segment with `>` fields gets its plan from the draft alone; one with none keeps the plan in the script (fine when only a few lines changed). Scenes work the same way.
- `[episode]`, `[episode.voices]`, `[style]` and other tables are left alone. A new character with no voice of its own uses the "角色" voice; add a line to `[episode.voices]` for its own.
- Before writing it checks scene roles, undefined questions, and questions opened but never closed.

The fields it writes:

```toml
[[line]]
id = "01-1"          # segment-number; an internal id, not the order
seg = "01"
text = "In 403 BC, the Zhou king signed three birth certificates"
who = "Duke"         # character lines only; voices in [episode.voices]
year = -403
opens = ["q-water"]  # questions this line raises; closes = those it answers
scene = "s01"        # the scene it belongs to
```

### Replacing an old script: the old shots

Shots (`shots/*.toml`) hang on line ids. When a line is removed, its shots become orphans and no longer match anything in the workbench.

1. Preview first, without `--write`: it reports "old lines removed N; orphan shots M".
2. If M is not 0, **tell the user first**: how many shots stop working and why, and ask whether to move them away.
3. Once they agree, add `--move-orphans <backup-dir>` (for example `drafts/old-shots-<date>/`, not inside `shots/`): the shots are moved there and then the script is written. To keep them, add `--keep-orphans`. The tool will not write until you choose.
4. When delivering, say where the backup is and which scenes need new shots.

## New project

With no project yet, create one in the workbench first (it makes `project.toml` and `项目规矩.md`) and set `writing_voice` and `fact_mode` under `[generate]`. Drafts can wait in `workspace/docs/temp/` and move in once the project exists. A missing `script.toml` is fine: the converter creates one, and `[episode]` and the other tables are filled in later in the workbench.
