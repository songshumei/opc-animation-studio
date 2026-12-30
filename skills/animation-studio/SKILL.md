---
name: animation-studio
description: "Director's workflow for an animated series (drama, explainer, history; one episode at a time): retention-shaped script → character / scene cards (look anchors) → storyboard → per-shot Seedance / LibTV prompts → local stick-figure / block-figure preview animation → sound design → review. Use when: writing or revising script segments, breaking into shots, writing shot / video prompts, making a stick-figure preview, adding sound and music, checking before export (拆分镜、写镜头提示词、火柴人示意、配音效音乐、出片前检查). All data lives in this project's workbench (workspace/)."
---

# Animation director

[中文](SKILL.zh-CN.md)

## Read the user's and the project's rules first

Before starting, read these two (if they exist); they **override** this skill's defaults:

- `workspace/docs/我的规矩.md`: the user's own rules for every project (language, what to ask first, what never to do).
- `workspace/projects/<project>/项目规矩.md`: this project's benchmarks, setting, banned words, era pack, sample shots.

## Who does what (remember this first)

- **The user writes the script.** The tool is a "script + prompt repository": script, characters, scenes, props and shot prompts are versioned data.
- **Here we make previews**: local stick-figure / block-figure animation (Remotion `stick` template) to check pacing and pictures, not final quality.
- **Final footage is made on Seedance / LibTV**: we deliver shot prompts ready to paste; we do not operate external video platforms from here.

## Where things are

| What | Where |
|---|---|
| Script | `workspace/projects/<project>/episodes/<ep>/script.toml` (`[[line]]` sentences, `[[scene]]` scenes; series → episode → segment → scene → line) |
| Shots | `shots/<id>.toml` in the same folder (`line =` points to the first line; a line with no shot continues the previous shot). `<id>` is only an internal id (the file name; never changes, says nothing about order; new shots use `s` + 4 random letters/digits, e.g. `s7k2q`); several shots on one line are ordered with `order = 1, 2…`. **When talking to people, always use numbers**: shots and lines are both segment-number-index-in-segment, computed in telling order, as the workbench and CSV show; they look alike, so say "shot 2-05" or "line 2-05". A line's `id` (02-23 in script.toml) is also internal only |
| Character / scene / prop cards | `workspace/library/assets/assets.json`: `prompt` (look anchor, Chinese), `prompt_en`, `dims`, `tags` |
| Dimension vocabulary, archetype cards, three-view template | `workspace/library/prompts/vocab.toml` |
| Style packs (style anchor, suitable subjects, engine settings) | `styles/<id>/` |
| Writing guides: hooks, memes, structure templates, visual density, image-prompt standard | In the skills: `skills/topic-hook/references/<lang>/hook-toolbox.md`, `skills/script-writing/references/<lang>/` (structures, memes), this skill's `references/<lang>/` (visual-density, prompt-standard) |
| Sound effects / music library | `workspace/library/sound/` (all CC0; search `catalog.json`) |
| Fonts | `workspace/library/fonts/` (OFL) |
| **Effects library** | `library/effects/README.md` (bilingual: transitions, on-screen text, background looks, stick-figure vocabulary (backgrounds / props / poses / expressions / clothing / accessories / small effects); each entry has picture, when to use, not for, parameters, example, preview); sources `library/effects/transitions.toml`, `overlays.toml`, `looks.toml`, `stick.toml` |
| **Genre packs** (history, tech, news …) | `library/genres/<id>/genre.toml`, chosen by `genre` in the project's `project.toml`: a line's extra fields, the writing guides, the picture blocks the storyboard tries first (`[blocks] prefer`), checks switched off. Format: `library/genres/README.md` |
| **Picture-block catalog** | `library/blocks/`: every `template`'s name, 2D/3D, suitable genres, common or one project's own. A new block = register it in `studio/render/src/scenes.tsx` + one entry here; `python3 studio/pipeline/blocks.py` checks the two agree |
| Check-rule catalog | `library/checks.toml`: every check's id; genre packs switch them by id |
| The user's rules, plans | `workspace/docs/` |
| English version: on-screen text table, English pronunciation table | `workspace/projects/<project>/screen.en.toml` (Chinese on-screen text in shots → English; replaced only on an exact whole-text match), `pronounce.en.toml`; narration translations in each line's `en`. What's missing: `GET /api/episodes/<project>/<ep>/version/en` |
| Project rules (setting, era pack, banned words) | `workspace/projects/<project>/项目规矩.md` |

References are per language: `references/zh-CN/` now; `references/en/` is still to be written, so English projects use the zh-CN guides plus `references/zh-CN/english.md`.

## Hard rules (breaking one is a mistake)

- **Check the project language first**: `lang = "en"` in `project.toml` is an English project: narration, character lines and on-screen text all in English; read [writing English projects](references/zh-CN/english.md) first, and swap the character-count rules below for its word-count rules.
- No trailing 。，；、 on narration; a subtitle never wraps: split long sentences into pieces ≤22 characters (English: ≤16 words a sentence).
- **Retention first**: contrast, personas, modern scenes, triple reversals, short lines. See [retention](references/zh-CN/retention.md).
- Every fact says "what happened + what it means + why", linked by cause.
- On-screen cards never repeat the subtitle; no top HUD; never repeat the same scene.
- **Transitions, on-screen text, background looks and stick-figure backgrounds / props / poses / expressions / clothing / accessories / small effects use only names from the effects library** (a wrong name stops the build and suggests close names): `transition = "iris"`, `[[overlays]] type = "quote"`, `look = ["paper"]`, parameters per `library/effects/README.md`. Do not write ad-hoc effect code in a shot; if the library lacks it, add it to the library first (engine `studio/render/src/fx/` + catalog `library/effects/*.toml` + `python3 studio/pipeline/fxlib.py --check --doc` + `fx_preview.py`), then use it in the shot.
- **Every paid generation (images, AI polish, paid TTS, video platforms) is confirmed in a page dialog first**; the server refuses a call without `confirm_cost`.
- Never remove "AI generated" labels. Never get around any platform's anti-scraping / risk controls.
- Workspace files are committed by the user on the web page; do not commit for them. When the user asks you to commit, **`git add` only the paths you changed** (e.g. `projects/zhou/episodes/ep01/`), never `git add -A` / `git commit -a`: the workspace may hold others' (other sessions') uncommitted changes.

## Flow

1. **Topic and hook**: use the **topic-hook** skill (`skills/topic-hook/`: topic cards, an episode's through-line and segments, several scored opening hooks).
1. **Script**: use the **script-writing** skill (`skills/script-writing/`: fact modes, voice, anti-AI flavour, fact table, the `studio/tools/script_check.py` checker). If the user gives a paragraph or an idea, make one segment as a sample first and spread it only after a yes. Write drafts into `drafts/`; into `script.toml` only after the user confirms.
2. **Cards**: every recurring character, scene and key prop has a card in the asset library. Look anchors are generated by picking in the character workshop and **frozen** once final. See [shot prompts](references/zh-CN/shot-prompts.md#角色卡).
3. **Storyboard**: first write the one-page director's statement per [directing](references/zh-CN/directing.md) (what the episode shows, where the camera stands, each segment's camera attitude, motif shots, rhythm) and get the user's nod; then split into shots per [storyboard](references/zh-CN/storyboard.md), each shot's camera moves named from `library/camera.toml` and traced back to the statement: one story job, one readable action and one hand-off per shot. When people carry the story (fight, quarrel, love, respect) or an army drills or changes formation, use the **shot-description** skill (`skills/shot-description/`: the user describes, you turn it into beats and motions and check the stills); the motions and parameters are in [acting](references/zh-CN/acting.md). At seams (new place, new time, new segment) pick a transition from the effects library ("when to use" in `library/effects/README.md`) and write it into the shot's `transition`.
4. **Shot prompts**: write Seedance / LibTV prompts in the fixed order of [shot prompts](references/zh-CN/shot-prompts.md); **copy** the character and style paragraphs from the cards verbatim; end with negative words.
5. **Stick-figure preview**: use the `stick` template (`studio/render/src/stick.tsx`); show stills to the user first, then animate.
   Colours are set per episode: `[style] palette = "vivid"` and `[style.tones]` (one main tone per segment) in `script.toml`, see the top of `library/effects/stick.toml`; nothing to write in shots.
   **Local code-engine styles (B1–B9)**: if the project's `[defaults]` has `style_pack` (or the user says "use B9 whiteboard for this project", then write it for them), shots use the `layers` / `whiteboard` / `pixel` templates; read [writing shots for local styles](references/zh-CN/code-styles.md) and the production spec (production-spec.md) and acceptance criteria (acceptance.md) in `styles/<style_pack>/en/` or `zh-CN/` first.
6. **Sound**: per [sound design](references/zh-CN/sound.md), give each scene an ambience bed, action effects and emotional hits from the library; note the credits.
7. **Review**: go through the [checklist](references/zh-CN/review.md) before delivery. A full export runs the automatic QC (`studio/pipeline/qc.py`, result in `cache/projects/<project>/<ep>/qc.md`); look at each ⚠️ before delivering.

## Commands

- Changed `studio/pipeline` or `studio/server` → `studio/tools/start.sh`; changed the web page / rendering → `studio/tools/build-web.sh`, then `start.sh`.
- This machine's settings are in `local.env` (not in version control); on the command line run `source studio/tools/env.sh` first, then `$PY` is the project's Python and `$WS` the workspace.
- Web chat reply: `$PY studio/tools/chat-reply.py --to <id>`.

## Web chat duty (when the user says "go online", "take the web chat", "on duty")

The "AI chat" at the top right of the web page relies on you. When the user puts you online:

1. `source studio/tools/env.sh`, then run `$PY studio/tools/chat-watch.py` with Monitor (or in the background). It prints one line per web message:
   `CHAT #<id> <who> @<current place [project=… episode=… shot=…]>: <text>`; the page shows "AI online".
2. Handle one message at a time: first `$PY studio/tools/chat-reply.py --to <id> --thinking` (the page shows "working"), and when done pipe the reply on stdin to
   `$PY studio/tools/chat-reply.py --to <id>`. Reply in the user's language, briefly, saying what changed where.
3. "@place" is the project / episode / scene / line / shot the user is looking at; "this line" or "this shot" means it.
4. Follow the flow and hard rules above; ask in the chat before anything paid or any big change, and act only after the user confirms.
5. When the user says "go offline", stop chat-watch.

## Parallel development (several agents changing code)

- **One code worktree per agent**; never let several agents change the same code folder: `studio/tools/worktree.sh new <name>` makes a git worktree (branch `wt/<name>`, in `wt/<name>/` next to the code folder) with its own test ports; `worktree.sh list` shows all; `worktree.sh rm <name>` deletes.
- In a worktree run `build-web.sh` / `start.sh` / `stop.sh` as usual; they only touch its own test server (separate ports and pid files); **never restart the main server**.
- Worktrees share the content `workspace/` and this machine's data (cache, database) with the main folder: content changes apply immediately, so two agents must not edit the same episode at once.
- When done, commit on the branch; whoever merges runs `git merge wt/<name>` in the main folder, `fxlib.py --check` and the still checks, then `build-web.sh` + `start.sh` to restart the main server. Hot files (`stick.tsx`, `shot.tsx`, `build.py`, `library/effects/*.toml`) conflict most: agree who changes which part before starting.
