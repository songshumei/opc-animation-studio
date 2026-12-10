# B7 · Pixel theater · Production spec

Read `_common/en/production-spec.md` first.

## The fixed drawing
- **A low-resolution logical canvas**: 320×180 landscape, 180×320 portrait, drawn on whole pixels, scaled up 6× with nearest neighbor. No smooth edges, blurry scaling, smeared rotated pixels or pixels of different sizes.
- **Figures**: white 1-pixel line body and limbs, a round white head (outer radius 5, inner radius 4), black dot eyes; the far arm and leg light gray `#c7cbd2`, a 1-pixel shadow on the right.
  - Sizes: torso 12, shoulder to head 8, legs two segments of 9, arms two segments of 7.3; compute the continuous geometry first, then round.
  - At rest the feet are within ±2 of the hip, the ground 17.85 below the hip, knees slightly bent outward.
- **Each character has 1–2 meaningful small accessories**, attached to the right body part and moving with it (crown, official's hat, hair bun, cap, satchel, scarf, sword…). No big, exaggerated accessories.
- Scenes, characters, accessories, text and animation are **all drawn by code**; no generated images instead.
- Restrained pixel dithering, consistent shadows, a palette per scene. No old-TV scan lines (B3), no white gloves (B4).

## Text
- Pixel type on the same grid as the scene. Chinese uses Fusion Pixel 12px (OFL); a missing glyph is an error, never a box or a silent fallback to an ordinary font.
- Captions: one line in landscape, baseline at about y=165, total width including shadow ≤ 292; in portrait about 60% of the frame width, at most 65%, with ≥17.5% left free on each side.

## Story and action
- Goal → escalating obstacle / consequence → payoff or change of state.
- Every beat: line → main action → anticipation → contact / trigger → the object reacts → the character reacts → hold → the next state.
- Camera progression: establish the place → close-up of the important control / prop → trigger → back to the consequence and reaction. A cursor clicking a button in close-up has a reason.
- Walks are clear side views with alternating legs and a planted supporting foot; turning to the front is fine when stopping.
- Simultaneous choices are told apart as A / B / C, with only one main motion / emphasis at a time.
- The ending may be a small typewriter reflection.

## In the studio
- Template `pixel`: `items` are drawn in order (sky `sky` → wall `bricks` / `speckle` → ground `tiles` → objects → `actor` → `text` / `button` / `cursor`).
- Camera `camera.keys` `zoom` only takes whole numbers (1, 2, 3), so pixels stay square.
- Figure actions: in `acts` write `to` (walk to), `pose` (reach point shield brace sad wave cheer hold), `face` (neutral happy shock sad).
