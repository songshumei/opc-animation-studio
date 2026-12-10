# B6 · Dynamic meme · Production spec

Read `_common/en/production-spec.md` first. B6 **works best in portrait**; landscape and portrait each get their own storyboard, blocking, contact paths and caption layout.

## Picture
- Deliberately imperfect hand-drawn meme characters: head and body in the same stroke, meme-style expressions (not round emoji faces).
- Soft painterly light (gouache, matte); no tidy vector outlines, no glossy 3D.
- **A big world**: one continuous wide scene with clear left / center / right areas, enough height and edge margin for the most extreme camera position. Ground, horizon, scale and wall–floor relations are clear; foreground / middle / background layers are separate.
- When a period and place are given: silhouettes of clothing, hairstyles and headwear, accessories, buildings, shop signs, transport, furniture and background crowds all follow that period and place. Labels, filters or one old prop are not enough.

## Characters and action
- Limb line weight matches the reference (never thinner and thinner); heads and necks are supported; check every character.
- New characters: calibrate on real cuffs, hips, shoe soles and furniture contact points first, then block; don't "guess" a skeleton from a flat image.
- Every beat: cause → action / information → reaction / payoff.

## Camera
- Motivated lateral reveals, foreground wipes, depth push-ins, reaction cuts, following an object, readable settles.
- Camera motion and independent background motion may happen together.
- Never stretch a face or body non-uniformly.

## Captions
- Portrait at 720×1280: Archivo Black 47 px, pure white, 4 px `#171319` outline, fixed in the bottom caption band; switch immediately at meaning, no shadow, bounce or box. Chinese uses a heavy sans with the same look.

## In the studio
- Template `layers`: the wide scene as one big image (`w` wider than the frame, panned with camera `keys`), foreground layers with `depth > 1` for wipes.
- Characters: `puppet` (drawn body and head, limbs as code lines, `lw` matching the reference) or full-pose `image` + `states`.
- Background crowds: several small `puppet`s, each walking with its own `acts`.
- First make a 5–20 second representative preview (with contact, emotional reaction, big-world camera moves, real captions and sound); expand only after it has been reviewed.
