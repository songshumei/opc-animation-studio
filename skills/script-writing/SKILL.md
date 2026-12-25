---
name: script-writing
description: "Final voice-over scripts (口播文案定稿) for history and real-person story videos: turn a chosen topic into narration ready for voicing, subtitles and storyboards. Covers fact modes (verified skeleton + dramatized details), voice (animated storytelling / history talk), anti-AI-flavour rules with a checker, a fact table, matching information to length, and writing into script.toml. Use when: writing a segment or episode, revising, shortening or expanding, removing AI flavour, checking facts or subtitle length (写稿、改稿、缩写扩写、去 AI 味、核史实). For topic and opening hook use topic-hook first."
---

# Final voice-over scripts

[中文](SKILL.zh-CN.md)

Turn a chosen topic into narration that is **easy to listen to, trustworthy and free of AI flavour**, and that drops straight onto the timeline: one sentence a line, every subtitle on one row.

## Read first

1. **Find the project and the draft folder**: if the user names a folder, read and write the drafts, `facts.md` and `hooks.md` there; otherwise find the project by `title` in `workspace/projects/*/project.toml` and keep drafts in `episodes/<ep>/drafts/`. Even with a folder given, find the matching project for its voice settings; if it does not match what the user said (title, length, segment count), use the closest one and say so when delivering. No project yet: see the last section of output.md.
2. **What the episode already has**: `hooks.md` (main question, segments, cliffhangers), `facts.md` and the segments already written. A segment the user approved is the model for voice, sentence length and joke density: new segments follow it.
3. `workspace/docs/我的规矩.md` and `workspace/projects/<project>/项目规矩.md`: they override this skill.
4. `project.toml` `[generate]`: `tone`, `humor`, `memes`, `writing_voice`, `fact_mode`; plus `minutes` and `lang`.
5. **References by language**: `lang = "zh"` → `references/zh-CN/`; `lang = "en"` → `references/en/`. A file missing from `en/` means: use the method in `zh-CN/`, with English examples and English length units. English projects also read `../animation-studio/references/zh-CN/english.md` (names, pronunciation, on-screen text).

**When rules conflict**: the user's words this turn > what the user approved (segments, voice, length) > 我的规矩 and 项目规矩 > the project's older plans (`story.md`, old outlines, director drafts) > `project.toml` > this skill's defaults. Follow the higher one; when delivering, list the outdated rules you found and ask the user to update them.

## Entry points

| The user wants | Do | Stop at |
|---|---|---|
| No topic yet / an opening | Use the topic-hook skill first | Hook options; wait for the pick |
| A segment / an episode | The full flow below | Draft + fact table; write into script.toml only after a yes |
| Revise, shorten, expand, new angle | Keep the user's intent and checked content; for a new length, re-pick events instead of padding | Revised draft + what changed |
| Remove AI flavour | Only the anti-ai.md clean-up, then run the checker | No new facts |
| Check facts | Only fact-check.md | Fact table: wrong / disputed / unchecked, listed apart |

## Full flow

0. **Genre**: `genre` in the project's `project.toml` says what kind of video this is (none written = history). Open `library/genres/<genre>/genre.toml`: the guides under `[writing] script-writing` are this kind's way of writing and its fact standard; wherever this page says history-narrative or fact-check, use the files listed there. Rules it switches off under `[checks]`, and its `required` fields, are applied by the checker per project. With several genres stacked (e.g. history of tech) read them all; the first named wins. A genre whose guides are not written yet (tech, news): follow the hard rules here and the notes at the top of the genre pack, and say so on delivery.
1. **Settle three things**: the **one question** this segment answers; the length (seconds or characters/words; length.md converts it into how much content; **the budget is a ceiling: aim at 90%**, 120 s → about 360 Chinese characters / 270 words); the fact mode and voice (default if the project is silent: verified skeleton + dramatization, animated storytelling).
2. **Fact table**: list the core facts (people, dates, outcomes, key events, numbers, quotes), find a source for each, and write them into `facts.md` next to the draft (fact-check.md; number on from the highest ID in the table; information found later goes back into the original row). A core fact with no source is not used: pick another angle that can be sourced. **Check the segment table's and the hook's claims for this segment too** (relationships, roles, order, places); fix what does not hold and tell the user. A good fact found in the sources but not in the segment table may be used once verified; mention it on delivery. **Dramatized parts (scenes, dialogue, gestures) do not go into the table, but must not contradict a core fact.**
3. **Structure**: pick one of the genre's structures (history: the six in history-narrative.md) and outline: question → evidence events → turn → answer. **Give every scene its seconds in the outline**: at most three scenes and two or three evidence events a segment; facts that do not fit go under "not used" in the fact table and are mentioned on delivery, not squeezed in. Real-person topics (modern figures, above all living ones): `references/<lang>/real-person.md` (until it exists, follow history-narrative; living people are never dramatized); figures from antiquity always follow history-narrative.
4. **Draft**: write in the voice from voices.md and follow its "show it" section: one scene you can draw in every part, sources put into spoken language, relationships and shocking acts explained. **segment openers**: the first segment opens with the hook picked in topic-hook; later segments use the opener in the segment table, or, if there is none, one written by topic-hook's hooks.md section 3, flagged on delivery. **The last segment** pays off the opening and answers the main question, with no teaser for a next episode (hook-toolbox's "doubles as the next episode's hook" does not apply to stand-alone episodes). Make every abstract word concrete (anti-ai.md, section 1). Save as `<seg>-v<N>.md` in the draft folder from step 1, in output.md's draft format: the plan as `>` lines under the title, and under every scene heading its role, point and **visual** (the storyboard is drawn from it).
5. **Self-check**: run the checker and handle every item. Run it from the animation-studio repo root with full paths to the drafts:
   ```bash
   python3 studio/tools/script_check.py <draft-folder>/seg1-v1.md --secs 100   # draft (one sentence a line), 100-second budget
   python3 studio/tools/script_check.py <project>/episodes/ep01/script.toml   # final script
   ```
   It picks `references/<lang>/checklist.toml` by the text's language (`--lang zh|en` to force). Then check the final text back against the fact table: title, hook, every number and date; time words ("by then", "later", "thirteen years on") match the real order of events; **the first line of segment one is the chosen opening hook** (if the body was written before the hook was picked, add the hook to segment one and run the checker again).
6. **Deliver**: show the draft, a fact-table summary, the checker result and any rule conflicts you found. After a yes, write into `script.toml` with `studio/tools/draft_to_toml.py` (preview first, then `--write`); if it reports orphan shots, tell the user before moving them (output.md, last section but one).

## Hard rules

- **Core facts are never invented**: people, dates, outcomes, key events, numbers and direct quotes need a source. Changing a core fact for a stronger hook is wrong.
- **News has its own hard rules** (genre = news): every number and quote carries its source and date; living people's words, deeds and thoughts are never dramatized; on contested matters the sides are given side by side; the script and picture state an "as of" date. Citing a source ("Reuters reports") is not hedging. The "dramatize" rule below does not apply to news.
- **Dramatize, never hedge**: scenes, dialogue, expressions and thoughts may be dramatized; tell them straight, without "reportedly", "perhaps", "legend has it" (据说、可能、相传). When sources truly disagree and it changes the conclusion, say so ("The Shiji says… the Bamboo Annals say…"): that is information, not hedging.
- **Lines with a recorded original**: when the source records the words (遂成豎子之名 → "So the brat gets the fame after all"), copy the original into the fact table and note "plain rendering of the original". Lines with no original are dramatization: they stay out of the table and are never presented as quotes.
- **Living people**: only publicly reported words and deeds; no invented dialogue or thoughts.
- **Subtitles**: one sentence a line, no trailing 。，；、 or period/comma. A subtitle is always one row: long sentences are cut at punctuation, so **no more than 22 Chinese characters between two punctuation marks** (English: ≤16 words a sentence); a sentence is best ≤40 characters (one breath). Character lines ≤10 characters (English ≤8 words). A colon in narration may be read as a character line: output.md says how the checker decides.
- **No filler, but explain**: the viewer knows no history. Cut lines that only state an attitude, set a mood or repeat; but say "what is it / why / so what" behind every fact. **Budget the length**: set a seconds budget per segment and save words, not facts; a segment is usually 1.5–2 minutes, 350–460 Chinese characters (voices.md, last section).
- **Say who**: the viewer hears each line once and cannot go back. The first mention of a person in each scene uses the name, never a bare "he"; with two or more people in a scene, use the name whenever the person changes; "he" at most two lines in a row.
- **One fact, three parts**: what happened + what it means + why, linked by cause.
- **No copying**: reference scripts teach method only; do not paraphrase them into your own sentences. The private corpus (`local/writing-corpus/`) stays on this machine and never goes into the public repo.

## References

- modes.md: three fact modes and when to use which
- voices.md: animated storytelling / history talk; no filler but explained; budgeting length
- anti-ai.md: concreteness, banned words, sentence patterns, rhythm; what the checker finds and what it cannot
- history-narrative.md: six structures, five angles, craft
- fact-check.md: fact table, layers of sources, the final back-check
- length.md: seconds, characters/words, amount of content
- output.md: draft format, segment and scene fields, `draft_to_toml.py` → script.toml, old shots
- structures.md: structure templates (the platform's script engine reads `zh-CN/structures.md` too); memes.md: how and how often to use memes
- checklist.toml: the checker's word lists (clichés, hedges, sermons…), one per language
- Retention boosters (contrast, personas, modern scenes, triple reversals): `../animation-studio/references/zh-CN/retention.md`
- Hook toolbox: `../topic-hook/references/<lang>/hook-toolbox.md`
- Private corpus on this machine (if present): `local/writing-corpus/history/`; `python3 local/writing-corpus/history/scripts/history_tool.py search|hooks|read` finds comparable writing
