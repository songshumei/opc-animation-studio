---
name: topic-hook
description: "Topics and opening hooks (选题与黄金钩子) for short history and real-person story videos: find topics, set an episode's main question and segments, write the opening hook (first 3 / 10 seconds), segment openers and cliffhangers, give several scored versions for the user to pick. Use when: no topic yet, planning a series, setting an episode's through-line, writing or changing an opening, asking for hook options (要选题、排系列、定主线、写开头、要几版钩子). Once a hook is picked, write the full script with script-writing."
---

# Topics and opening hooks

[中文](SKILL.zh-CN.md)

A viewer decides in one second. This step decides two things: **is this episode worth opening** (the topic) and **do the first seconds hold them** (the hook).

## Read first

1. `workspace/docs/我的规矩.md` (the user's rules) and `workspace/projects/<project>/项目规矩.md` (the project's rules). They override this skill.
2. `project.toml`: `pitch` (what the series gives the viewer), `audience`, `minutes`, `lang`; under `[generate]`: `hook_secs` (the hook must land within this many seconds), `hook_kinds`, `writing_voice`, `fact_mode`.
3. The series outline if there is one (e.g. `workspace/docs/系列大纲-*.md`), the project's knowledge map `knowledge.md`, and topics already done (the used-topic record in topics.md).
4. **References by language**: `lang = "zh"` → `references/zh-CN/`; `lang = "en"` → `references/en/`. A file missing from `en/` means: use the method in `zh-CN/`, with English examples and English length units.

## Entry points

| The user wants | Do | Stop at |
|---|---|---|
| No topic yet / plan a series | topics.md: 3–5 topic cards | Wait for the user to pick |
| An episode's through-line and segments | Main question + segment table (one question per segment, a cliffhanger at each end) | Wait for a yes |
| An opening / hook options | hooks.md: 3–5 versions from one fact pool, ranked with scoring.md, one recommended | **Hooks only, no full script**; wait for the pick |
| Change the opening | Keep the approved body, swap only the opening, check that it still connects | The new opening |

If the user says "just write it all", take the top-scored version and go on with script-writing.

## Flow (one episode)

1. **Main question**: one sentence the viewer understands, the body can answer and the sources can back. Example: "Wei had the most talent of any state; why was it the first to be broken?"
2. **Fact pool**: verify the episode's core facts first and write them into `facts.md` in the draft folder (the folder the user names, else `episodes/<ep>/drafts/`; format: script-writing's fact-check.md). **Hooks are picked only from verified facts.**
3. **Segments**: split by script-writing's length.md: about 2 minutes a segment (an 8-minute episode ≈ 4 segments), one small question each, with a seconds ceiling (words at 90% of it, per length.md); write an opener and a closing cliffhanger for **every** segment (hooks.md, section 3). **Check the time order across segments**: mark any flashback in the segment table, and make time words in cliffhangers ("by then", "later") match the real order.
4. **Opening hook**: 3–5 versions that differ in entry point and mechanism, not in synonyms; label each with its type, actual length, estimated seconds and where the body pays it off.
5. **Score and recommend**: score each version with scoring.md, recommend one and say why. Write it into `drafts/hooks.md`.
6. **Hand to the user**; after the pick, go to script-writing. If segment one is already written, put the chosen hook at its start.

## Hard rules

- **Facts in a hook are checked too**: the hook is the line people believe most. Changing a number, adding a conspiracy or inventing dialogue to make it punchier is wrong. A question must not imply something unsupported ("Was he poisoned?"). Call people by what they were called then: a title earned later is "the man later known as Lord Shang".
- **A hook must pay off**: what the opening asks, the body answers; what it promises, the body shows.
- **Each episode stands alone**: no "last episode" or "next episode"; an event may recur across episodes from different angles.
- **First 3 seconds ≈ 12 Chinese characters / 7 English words; first 10 seconds ≈ 40 characters / 25 words** (see hooks.md). The first line gives a concrete fact: no greeting, no résumé, no "did you know".
- **The voice follows the project**: hooks differ between `animation` (contrast, modern jokes) and `talk` (plain, suspense); see script-writing's voices.md.

## References

- topics.md: four conditions of a good topic, topic card, tags against repeats, series order, used-topic record
- hooks.md: nine opening mechanisms, writing the first 3 seconds, segment openers and cliffhangers, giving several versions
- scoring.md: seven-item score table, how to recommend
- hook-toolbox.md: the hook toolbox (cold open, paradox, mystery object, conflicting sources…; first 15 seconds, segment ends, parallel suspense, delayed reveal). The platform's script engine reads `zh-CN/hook-toolbox.md` too.
- Structures: script-writing's structures.md; narrative craft: script-writing's history-narrative.md
- Private corpus on this machine (if present): `python3 local/writing-corpus/history/scripts/history_tool.py hooks --type K1` shows real openings of one type (learn the mechanism only; never copy sentences or take facts from it)
