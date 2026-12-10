# B1 · Minimal line · Production spec

Read `_common/en/production-spec.md` first. This page only lists what is specific to B1.

## Picture
- Paper: near-white warm paper `#FDFDFC`, optionally a very faint grid (64 px spacing, opacity about 0.04); no beige parchment, no visible texture. The caption band stays plain paper.
- Lines: thin black pen lines, slightly irregular, as if drawn by hand.
- Color: only a little warm yellow, red, green and ink blue as accents; props are hand-colored and recognizable at a glance.
- Text: big short phrases in the picture are a visual focus (handwritten; LXGW WenKai for Chinese).
- Real screenshots or artifact photos may appear briefly: in a thin rounded frame with a light shadow, never stealing the scene.

## Characters
- **Slender**: a small round head, single-line body and limbs, small ovals for hands and feet. About 4–4.5 heads tall standing. No big-headed chibi, short limbs, glove hands or filled triangle clothes.
- **Expressions are exaggerated and change**: black oval eyes + clear brows (raised, frowning, tilted) + a mouth that clearly changes (wide open, gritted, grinning, drooping). Not one worried face for the whole film.
- **Whole-body acting**: emotion drives gaze, head tilt, leaning, reaching and stance together; side, 3/4, sitting and standing views. Hands really press on keyboards / paper / objects; feet are on the ground.
- Draw the new poses and expressions each story needs; don't reuse three fixed poses from another film.

## Rhythm
- Narration at its natural speed. Shots with characters take about 60–70% of the time; the rest is close-ups of objects and pauses for reading.
- Information appears in order of meaning (words, diagram parts, prop states), but not every shot runs the same "title → icon → underline" routine.
- Use match cuts on meaning, props passed between two ideas, close-ups, settling after an action. The camera doesn't move all the time.
- Local animation (hands, head, the held object) has contact and weight; full-frame push and pull alone doesn't count.

## In the studio
- Template `layers`, the paper as background (`bg = "#FDFDFC"`).
- **Characters: prefer the `puppet`**: AI-drawn heads (several expressions in `heads`, see `anchor.md`) + a single-line body and limbs drawn by code (`lw` about 3.5, `hand = "round"`, `handR` about 6). About 4–4.5 heads tall: at `s = 2.6` a head picture `w` of about 64. Whole-pose PNGs (`image` layers) only for actions code cannot draw: swapping pictures and sliding them does not make a person move.
- Big text with a `text` layer (`font = "LXGW WenKai"` is the handwriting font, `write = true` writes it character by character).
- Arrows and circles of emphasis with `shape` (`draw` draws them out bit by bit).
