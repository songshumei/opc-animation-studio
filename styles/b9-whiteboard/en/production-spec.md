# B9 · Whiteboard · Production spec

Read `_common/en/production-spec.md` first. B9's stall check is about 2 seconds; strokes growing and meaningful edit operations count as progress.

## Picture
- A white background (`#fbfbf8`), organic thin black pen lines, round-headed stick figures (u-shaped eyes, a small smile), handwritten labels, restrained red / gray accents.
- **The drawing itself is the main action**: strokes grow along real paths, slow at the start, fast in the middle, slow at the end, with pen lifts, moves and pauses. No "scanning reveal of a finished drawing", no animating a finished icon as a whole and calling it drawing.
- One picture tells one thing coherently: keep useful earlier strokes, then add action, support, contrast, cause and result. New content explains something; it doesn't fill empty space.
- Every story and every shot draws new things; you may reuse the way of drawing, not the people and objects finished in another shot.

## One pen
- **Only one stroke grows anywhere in the picture at any moment**: people, props, text, arrows and boxes all go into the same queue. Finish a stroke, lift, move, then draw the next.
- Serial within a group but parallel between groups is also a failure.
- First order by meaning (the outline of the action / contact first → details → labels / relations), then allocate time.
- Text is written stroke by stroke (character by character); when short of time, simplify the drawing or change the order, never draw with several pens at once.

## Operate like an editing app
- When it helps the explanation: retype text (a cursor appears, backspaces, types new text), straighten a hand-drawn box, select, drag parts into alignment, release.
- **Every new film has at least one real drag**: a finished object → the cursor comes over and selects it → the same object moves continuously (intermediate positions visible) → it snaps into place → release, the UI disappears, the result stays.
- The pen stops during an operation; the selection box, handles and cursor move with the object; no copy left behind, no teleporting.
- Merely flashing a selection, straightening in place, a click or an erase does **not** count as a drag.

## Captions
- Gray handwriting, one line at a time, static; no box, outline, shadow, bounce or character-by-character jumps.
- Leave breathing room between captions and the picture.

## Sound
- Restrained light clicks, meaningful state cues, soft contact sounds; no scratchy pencil noise floor, no sound for every stroke.
- Change pictures with a clean hard cut (when the first stroke of the new picture appears), no cross-dissolve; end on the finished whiteboard, no automatic fade to black.

## In the studio
- Template `whiteboard`: `items` in writing order go into the one-pen queue automatically; match the narration with `at`, leave pauses with `pause`.
- Elements: `figure` (pose / face), `text` (written character by character, LXGW WenKai), `line` / `path` / `circle` / `rect` / `arrow`, icons (`star` `heart` `cloud` `bulb` `clock` `battery` `coin` `check` `cross` `underline`).
- Edit operations `ops`: `drag` (by = displacement), `resize`, `straighten`, `erase`, `retype`; the pen pauses automatically during an operation, and a half-drawn stroke continues afterwards.
- The scheduling function `schedule()` also produces a "stroke ledger" (start / end seconds of every stroke); QC uses it to check "only one stroke at a time".
