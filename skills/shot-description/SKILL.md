---
name: shot-description
description: "Write shot descriptions and turn them into acting: one or two plain sentences per shot (who, because of what, does what, how it ends) → beats (who does what when, faces, camera) → motions and parameters of the 3D people → stills of every beat checked against the description. Use when: describing or directing a shot, making people act a scene, feelings, quarrels, comedy, changing a performance from a remark such as too fast or not angry enough (镜头描述、写镜头、拆动作、让人物演、情绪戏、打斗、搞笑、动作改快改慢). The user only describes; the AI picks and combines the motions."
---

# Shot description to acting

[中文](SKILL.zh-CN.md)

**Who does what: the user says what should be seen; you choose the motions, their timing, faces and camera, look at the result, and only then show it.** Never ask the user to pick motions or numbers.

## Read first

- `workspace/docs/我的规矩.md` and `workspace/projects/<project>/项目规矩.md`: they override this skill.
- The scene in `script.toml`: its `tone` and `tone_why`, what happened just before, who is there. Character cards of the people.
- [acting](../animation-studio/references/zh-CN/acting.md): the motions there are (table), how they combine, and every parameter.
- The references are in Chinese; for English projects use the same method and write descriptions in English.

## By request

| The user | Do | Stop at |
|---|---|---|
| gives a plot or a script, no descriptions | write one description per shot per [describing](references/zh-CN/describing.md) | show them as a list, wait for a yes |
| gives a description | make it: steps 1–6 below, no questions about motions | stills of the beats + one line per beat |
| changed a description, or pressed 「交给 AI 做动作」 | `act_sheet.py <project>/<ep> --todo` lists what is left; compare `desc` with `made_for`, change only the beats concerned | the same |
| makes a remark ("too fast", "not scared enough") | the remark table in [beats](references/zh-CN/beats.md); do not touch what was not mentioned | the changed beats |

## Steps for one shot

1. **Write the description** into the shot file as it was said: `[board] desc = "…"`. The user's words are never rewritten; if something is unclear, choose the likelier meaning and say so.
2. **Break it into beats** ([beats](references/zh-CN/beats.md)): 3–6 per shot, each with one thing to see, in cause and effect order. Write them as `[[board.beats]]` (`at`, `see`, `who`, `key`).
3. **Pick the motion of each beat** ([emotions](references/zh-CN/emotions.md)): recorded for two → one whole-body motion → an upper body on other legs → a motion with another speed or size. If nothing fits, choose the nearest one, **say what is missing**, and note it; do not pretend.
4. **Write the parameters**: `duos`, `leaders`, `armies`, `cams`, sounds on the moment of impact. Then make the line's pause long enough for all beats.
5. **Check it**: `$PY studio/pipeline/act_sheet.py <project>/<ep> --only <shot>`. It draws one still per beat, joins them and reports what can be measured. Mend everything it reports, or mark it as meant (`back`, `small`, `still`, `cut`).
6. **Look at the picture yourself**: cover the text and say what happens in each still. If that is not what the description says, change the motion, not the wording of the beat. Then set `made_for` to the text of `desc` and show the user.

## Hard rules

- Every part of the description is on the picture: nothing left out, nothing invented that changes the plot.
- A feeling is shown by the body first, the face second, words last.
- Cause comes before effect: whoever reacts starts 0.2–0.5 s after what they react to.
- Motions are played to their end (seconds in the motion table), unless only the beginning is wanted (`cut = true`).
- The tone of the scene decides how large everything is; dances and pratfalls only in festive scenes.
- Bodies of soldiers drill as one (no `wave`).
- Do not copy the characters or the plot of an existing work.
- No paid generation. The whole of this runs on this machine.

## References

- [Describing](references/zh-CN/describing.md): the sentence pattern, good and bad examples, what to leave out, length
- [Beats](references/zh-CN/beats.md): timing, reactions, camera, two people, table of remarks and what to change
- [Emotions](references/zh-CN/emotions.md): feeling and situation → motion, face, strength; what is missing and what stands in for it
- [Examples](references/zh-CN/examples.md): three shots from sentence to parameters, and what went wrong on the way
