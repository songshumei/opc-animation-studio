# B2 · Color hand-drawn · Production spec

Read `_common/en/production-spec.md` first.

## Picture
- Warm paper, irregular thin ink outlines, soft but varied colors; recognizable hand-drawn places (bedroom, street corner, kitchen…).
- Simple, flat space with plenty of white. No cold dashboards, glossy 3D or black-and-white grids (that is B1).

## Characters
- Ordinary round-headed figures with dot eyes and a short line for a mouth. Identity comes from pose, gaze, expression and situation, not a uniform outfit or mascot.
- A character stays the same within one film; different stories may cast different actors.
- No need to walk or wave all the time. Stable, readable poses + purposeful gaze + small reactions.

## Scenes
- **One drawing style, scenes that follow the story.** For a new story, first write a scene list: purpose, place and layout, viewpoint, where people stand, and how it differs from the opening composition of the previous film.
- If the new film still reads as "the same room, the same person standing and talking, only the props changed", redesign before rendering.

## Contact
- Hands holding a phone or keys must really touch them; objects never pass through fingers or tables; no lone thin-line arms instead of a close-up.
- Changing the viewpoint is fine; objects jumping around for no reason is not.

## Captions
- Handwritten titles; captions in dark-ink sans serif on a small ivory paper label. About 40 in landscape (on a 1280-wide design plane), about 72 in portrait.

## In the studio
- Template `layers`: the scene as a few foreground / middle / background images (`depth` for parallax), characters as full-pose images switched with `states`.
- Small reactions with `keys` (head tilt `rot`, nod `y`) and `sway`; prop state changes with `states` or `material`.
- Keep the layered originals, the shot list and coordinates, so a local fix doesn't mean redoing the whole film.
