# B5 · Avatar explainer · Production spec

Read `_common/en/production-spec.md` first. B5's caption exception: a semantic caption block of up to three lines in the top right.

## Two separate roles
- **The presenter, bottom right**: a recognizable abstract cartoon head + a simple stick body, talking (mouth shapes, nods, gestures). Reuse an approved design if there is one; a new real person or complex design must use generated or existing artwork, never a face pieced together in code.
- **The stage, on the left**: where the explaining happens. A crowd of anonymous, lively stick figures + oversized props + visual metaphors one after another + shape morphs + physical comedy with cause and effect.

## Picture
- Warm paper, dark ink lines, restrained red accents, large editorial headline type.
- Stage actions are "draw the objects, states and contact poses you need first, then tween": draw whatever pose is needed, don't force a rig.
- Animals move as a whole in cartoon fashion (the whole animal hops, the whole animal shrinks); don't simulate animal joints.

## Rhythm
- Main visuals follow one another with clear hand-overs: the previous metaphor finishes and makes way, then the next comes in.
- The ending follows the last line; no forced "side by side summary".
- Actions are motivated: pushed, smashed, sucked away, each with a cause and a consequence.

## In the studio
- Template `layers`: the presenter is a `puppet` (`head` + expressions in `heads`, `talk = true` opens and closes the mouth), fixed bottom right, `depth = 0`.
- Stage: `puppet` / full-pose `image` + `prop` (passed around with `hold`) + `fx` (`impact`, `speed`, `sparks`) + camera `shake`.
- Captions: a three-line block in the top right (this needs a change to the caption component; see the merge plan).
