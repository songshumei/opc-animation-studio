# B9 · Whiteboard · Acceptance criteria

First pass `_common/en/acceptance.md` (with a stall check of about 2 seconds). All six gates must pass; no averaging.

## 1. The drawing process
- [ ] [auto] Stroke ledger: at any moment exactly 1 stroke is growing (finished strokes and static captions excluded).
- [ ] [human] Watch one continuous stretch early and one late: one writing front, with pen lifts, moves and changes of speed; you can see how the text was written.
- [ ] [human] No scanning reveal of a whole drawing, no finished object carried over posing as new drawing, no erasing and redrawing to fill time.

## 2. Picture and meaning
- [ ] [human] The picture explains the action, quantity or relationship being said; action / contact is established in time; starting state, relationship and result are clear.

## 3. Composition and richness
- [ ] [human] Subject, support, background and cause and effect are complete; the later part doesn't degrade into isolated small icons.

## 4. Figures and line
- [ ] [human] Faces, outlines, pen tips and visual line weight stay consistent throughout.

## 5. Contact and editing
- [ ] [human] Holding, supporting and landing are plausible; before and after states make sense.
- [ ] [auto] At least one `drag` operation, whose target was fully drawn before the operation starts.
- [ ] [human] The drag is visible: select → the same object moves continuously → snaps into place → release; the pen stops during the operation; the UI follows the object; no leftover copy, no teleporting, no covering text.

## 6. Technical
- [ ] [auto] Picture changes are hard cuts with no dissolve or black tail; the film ends on the finished whiteboard.
- [ ] [auto] Captions are gray handwriting, one line, static.

## Send straight back
- Two or more pens drawing at once; objects, labels and arrows popping up at the same time.
- A new film without a real drag, or a selection flash, in-place straightening or teleport passed off as one.
- The later part reduced to unrelated small icons, static waiting or changing numbers.
