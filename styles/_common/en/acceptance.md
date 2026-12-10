# Code-engine styles (B) · Common acceptance criteria

Each item is marked **[auto]** (the QC script can check it) or **[human]** (someone must watch the actual film and listen to the actual sound).
Passing the automatic checks only means nothing is technically broken, not that it looks good; a [human] item nobody has watched is "not checked", never "passed".

## 1. Content and picture match
- [ ] [human] Every shot's picture explains the action, quantity or relationship its line talks about.
- [ ] [human] The opening question is answered at the end; the middle has no pictures unrelated to the main line.
- [ ] [human] Icons, artifacts and map labels show the same thing the narration names; historical facts have sources.

## 2. The picture progresses
- [ ] [auto] Every stretch of 2.5 s or more where the main area (captions excluded) barely changes is listed for a human to look at (B4: 3 s, B9: 2 s).
- [ ] [human] Each listed stretch is a deliberate pause (reading, a reaction, a breath), not empty waiting.
- [ ] [auto] Shots far apart with overly similar compositions are listed.

## 3. Contact and continuity
- [ ] [human] Hands touch the objects they hold; feet don't slide or float.
- [ ] [human] Across shots, character position, held objects, gaze and direction of motion connect.
- [ ] [auto] Puppet IK: when a hand can't reach its target it is pulled back into reach (never stretched); the actions this happened to are recorded.

## 4. Captions
- [ ] [auto] At most one line at any moment (B5: three); captions inside the safe area; never too wide.
- [ ] [auto] The caption text matches the final narration word for word and in order: nothing missing, repeated or overlapping.
- [ ] [auto] The font covers every character used (no tofu boxes).
- [ ] [human] Lines break at meaning; names, numbers and phrases stay whole.

## 5. Sound
- [ ] [auto] Narration, sound effects and music are all in the final MP4; loudness is in range.
- [ ] [human] The narration is clear; sound effects are in sync with contact on screen; no cheap effect on every single tap.

## 6. Technical
- [ ] [auto] The film decodes completely, the duration is right, the 15-frame cover is at the start and there is no black tail.
- [ ] [auto] Cuts have no white flash, ghosting or cross-dissolve (whiteboard and pixel styles require hard cuts).
- [ ] [auto] Landscape / portrait are rendered separately, not cropped.

## 7. The whole film
- [ ] [human] Detail, motion and type in the middle and at the end are as good as the opening.
- [ ] [human] The last 6–8 seconds have been watched in full.

## Record
For each item write: the result (passed / failed / not checked), the time code, what was seen. For a failure, write what was fixed and the result of the re-check.
