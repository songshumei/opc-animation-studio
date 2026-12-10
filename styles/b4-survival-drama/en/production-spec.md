# B4 · Survival drama · Production spec

Read `_common/en/production-spec.md` first. B4's stall rule is stricter: **no shot longer than 3 seconds**, and one picture state may not last more than 3 seconds across cuts either.

## Picture
- Clean black outlines with a slightly organic feel, big flat color areas, restrained cel shading, full-color 2D environments with readable detail. People, buildings and props in one drawing style.
- **Don't** read "refined", "night" or "cinematic" as: glossy concept art, realistic skin and materials, volumetric light, strong bloom, reflective 3D desks, backgrounds too dark to see. Night scenes keep the environment visible.
- Foreground / middle / background in layers; story props clear and uncluttered.

## Characters
- Default: white round head, minimal black features, black stick body (no clothes), rounded white cartoon gloves (round palm, simplified fingers, a visible thumb).
- Identity comes from hairstyle, a work hat or one prop; don't put everyone in the same outfit.
- **Check limb proportions on their own**: shoulder–elbow–wrist form a plausible pose, lengths stay the same across shots; arms never stretch to reach a phone. Sitting, both legs come from the same pelvis.
- When expression / threat states change, keep body structure, proportions, contact and position; if cross-fading two expressions shows double eyes or mouths, use a hard cut instead.

## Horror you can see (required for horror stories)
- Before generating images, write down: what is wrong, where the viewer sees it, when it becomes clear.
- The threat must be **drawn**: darkness, fog, explanatory text and scary sounds cannot replace visual evidence.
- First watch muted, ignoring captions: can you tell "who is where, and what is wrong"? Then watch with sound for rhythm.

## Opening and text
- The picture escalates in the first 3 seconds (not one still image hanging there); the rules and the threat are established within 10 seconds.
- Opening / rule / warning / choice text has hierarchy and texture, with local entrance, emphasis and settling animation.
- Captions: one line, rounded bold, warm white with a dark gray outline and a light shadow, no box.

## In the studio
- Template `layers`. Each picture state is one image, switched with `states` by hard cut (`blend = 0`) or revealed locally with `reveal`.
- Local changes: `material` (an object gradually changing color / substance), `reveal` with `radial` / `wipe`, `fx` `impact` / `ring`, camera `shake`.
- Every shot ≤ 3 seconds: the shot list states each shot's "before / middle / after / hold".
