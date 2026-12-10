# Code-engine styles (B) · Common production spec

B = **local code engine**: the picture is assembled, animated and moved by code and rendered into the film on your own computer, with no video model.
Some styles are drawn entirely by code (B3 retro TV, B7 pixel, B9 whiteboard); others first generate layered artwork that code then choreographs (B1, B2, B4, B5, B6, B8).
Each of the nine styles has its own drawing, captions and sound, but all of them keep the shared baseline below. The production spec in each style folder only lists where that style differs from this page or is stricter.

Source: the B-mode documents of stickman-video-director (MIT). This is our own rewrite for our workflow, not a translation.

## 1. Voice first, then the picture

- Time the picture to the **actual narration**: every shot matches the real timing of its words; never split time evenly by word count, never slow the voice down to fill time.
- For every shot the shot list says: what the viewer should understand from this line → who the subject is and what it does → what new things appear → when it happens → how it hands over to the next shot.
- The picture explains **this line**: "control" shows a hand touching something, "choice" shows several distinguishable options, "result" shows the result itself.

## 2. Polish the first 30 seconds on their own

- The very first line already moves the picture forward; not just captions changing and a drifting camera.
- Whatever question, contrast or suspense the opening raises must be paid off later.
- Key actions and reveals get sound effects, kept below the narration.

## 3. The picture never stalls

- **If the main picture shows no new progress for more than 2.5 seconds, check it** (B4: no shot longer than 3 seconds; B9: about 2 seconds).
- New caption lines, full-frame zoom / pan / fade, background particles and small motion in a corner do **not** count as progress.
- No meaningless wobble just to pass the check. Progress = a new action, new information, a new relationship, a new state.
- No repeated compositions to fill time: two passages far apart must not be "the same pose with a different line of text".

## 4. Actions have cause and contact

- Hands really touch, hold and support things; feet stand on the ground without sliding; props never pass through fingers or tables.
- An action goes: anticipation → contact / trigger → the object reacts → the character reacts → settle.
- Across a cut, keep the character's position, what they hold, where they look and which way they move.

## 5. Landscape and portrait are composed separately

- Design 16:9 and 9:16 separately; never crop the landscape film into portrait.
- Check each ratio on its own: the subject is whole, captions are in the safe area, actions are readable.

## 6. Captions, sound effects and music: all three

- Captions break at meaning, **one line at a time** (B5 is the exception, up to three lines); never split names, numbers or phrases; timing matches the actual voice.
- Sound effects follow real contact and change in the picture; not every stroke or tap gets a sound.
- Music sits under the narration; intelligibility comes first.
- Our music and sound effects come from our own (prepared) library; no outside music libraries.

## 7. One standard for the whole film

- The detail, motion, type and sound of the opening sample must hold through the middle and the end; no sliding into static slides later on.
- Revisions change only the shots with the problem and their seams, never the parts already approved.

## 8. How to do it in the studio

| Style | Shot template | Generate images first? |
|---|---|---|
| B1 minimal line, B2 color hand-drawn, B4 survival drama, B5 avatar explainer, B6 dynamic meme, B8 myth cel | `layers` (layered animation) | Yes: full-pose character images, layered scenes, props |
| B3 retro TV | `layers` + `tv` look + `pictogram` figures + `shape` connectors | No |
| B7 pixel theater | `pixel` | No |
| B9 whiteboard | `whiteboard` | No |

Template parameters go in the shot's `[params]`; each template documents them at the top of its source file:
`studio/render/src/motion/layers.tsx`, `puppet.tsx`, `fx.tsx`, `whiteboard.tsx`, `pixel.tsx`, `kit.ts`.

Timing works as in the other templates: `at` / `until` are **fractions of the shot's duration** (0–1).
