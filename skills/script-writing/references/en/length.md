# Length (English)

English narration runs at about 150 words a minute (2.5 a second); the checker estimates seconds with that and reports "over budget" only when the estimate is **more than 10% over** `--secs`; anything under that may be delivered, with a note.

## Time → words

| Length | Words | Lines (≤16 words) |
|---|---|---|
| 3 seconds (first line) | 7 | 1 |
| 10 seconds (the hook) | 25 | 2–3 |
| 30 seconds | 75 | 6–8 |
| One segment (1.5–2 minutes) | 220–300 | 20–28 |
| An 8-minute episode | about 1,200 | 4 segments |

## How much fits

| Length | Content |
|---|---|
| Under 30 seconds | One question, one action, one consequence |
| 30–60 seconds | One event, two steps of cause |
| 1.5–2 minutes (a segment) | One question, two or three events, each with why and so-what |
| 8–10 minutes (an episode) | 4–5 segments, one question each, one through-line question |

Set a seconds budget before writing (`script_check.py draft.md --secs 100`). Over budget: cut mood and commentary first, then merge actions; never cut the explanation a newcomer needs. Splitting an episode into segments follows `../zh-CN/length.md`.
