# B3 · Retro TV · Production spec

Read `_common/en/production-spec.md` first.

## Picture
- A dark background (around `#040608`), refined white / gray silhouettes, clear objects, lots of empty space.
- Text: uppercase, tight, bold (a heavy sans for Chinese), white.
- The TV look stays **restrained**: chromatic aberration (red right, blue left, about 2 px each), phosphor glow, interlaced scan lines, vignette, a curved screen frame; an occasional one-frame signal glitch.
- First render without the TV look (no `tv`) and get the hardest contact / occlusion / state changes clean; once approved, switch it on.

## Figures
- Blank round heads (**no facial features**) with a gap between head and body; limbs are thick round-capped lines, the far arm and leg gray; a background-colored gap between the front arm and the body.
- Facing is shown by body posture, never by noses or ears. No knee bars, thin-line arms or awkwardly broken limbs, and no costume for every story.
- Pets have their own features: a rounder head, a shorter snout, clear ears and tail; make a small pose / expression sheet.

## Action and editing
- Stable poses + bounded local actions: a head tilt, drooping ears, a shift of weight, a hand lowering, a latch turning, new information on a screen.
- Don't move every layer; don't give every word a gesture.
- Typical devices: a relationship diagram drawn step by step (a connector from object A to object B), object / screen state changes, a surveillance inset (viewfinder + running time code), purposeful reactions, a brief signal drop.
- Choose devices by the tone of the line: a gentle explanation doesn't get red warnings and surveillance shots forced in.
- **Connectors must be bound to real objects**: start, end and direction all right; decorative lines and TV noise don't count as "progress".

## In the studio
- Template `layers`, `bg = "#040608"`, `tv = {intensity = 1, glitch = [{at = 0.6}]}`.
- Figures: a `puppet` layer with `style = "pictogram"` (inside a surveillance inset set `field` = the inset's background color).
- Objects and connectors: `shape` layers (`rect` / `ellipse` / `line` / `arrow` / `path`), `draw = {at, until}` to draw the line out bit by bit.
- Surveillance inset: a `group` layer with `clip = [width, height]`, `frame = {label = "CAM 02", time = true}`, child layers inside.
