# B8 · Myth cel · Production spec

Read `_common/en/production-spec.md` first. The original told Greek myths; we use its method for Chinese myth and history (the Zhou dynasty is the first).

## The core: whole poses, choreographed by code
- **Layered animation in code, not video generation.** Characters, scenes and props are separate assets; code handles the camera, occlusion, position, expression and local action.
- Every action pose of a character is **drawn as a whole** (hand, wrist, forearm and held object together); arms are never assembled joint by joint in code.
- Pushing in and out on one finished image doesn't count as layering.

## Picture
- Consistent 2D cartoon characters: expressive cartoon faces, dark brown outlines, grouped light and shade with painterly texture, compact round hands with natural narrow wrists, simplified limbs.
- Leads, supporting characters and crowds share one style; skin tone, age, face shape, hair and beard and clothing follow each identity; the lead's design is not copied onto everyone.
- Scenes have foreground / middle / background, light has a direction, materials have texture; no gold filter over the whole film passing for texture.
- Before a character is used, make a **multi-view model sheet** (front / 3/4 / back); every later pose uses it as reference.

## Structure
1. The opening raises a question you can follow: the lead's choice, a strange state or a key object, in a space recognizable at a glance.
2. The body advances shot by shot: every cut or camera move adds one visible piece of information.
3. Key actions show the **contact and the first change** clearly: stable framing, with the hand, the grip and the prop's change all visible.
4. Follow how the effect reaches its target: carry the path with the same screen direction or a shared landmark; first show the target as it was, then watch it change.
5. The ending pays off the opening question, settles, and leaves enough time to take it in.

## Six kinds of shot (alternate them; don't let full-body standing shots take over)
| Shot | How | Roughly how much |
|---|---|---|
| 1 The place before the people | An opening shot with nobody in it: buildings, a map, the sky; a slow push, with small movement such as leaves or dust | the first shot |
| 2 Hand and prop close-up | No body: one drawn picture of "arm + small white fist + prop", the contact point lined up, the change starting from it (`material`) | 20% or more |
| 3 Face close-up | A bust picture with its bottom edge below the frame; blinking, glancing, talking (`face`), a startled flinch (`recoil`) | 30% or more |
| 4 Through the door | The door on its own layer, opened with `reveal` `doors`, the camera pushing into the doorway, then a cut inside | when the place changes |
| 5 The climax move | Hold a beat, then snap into a strong new pose (`pop`, `hop`) with speed lines and a sound, then cut straight to a face close-up | 1–2 shots at the climax |
| 6 Pull back to finish | From close to a wide shot, the people small, settle, leave room for the title | the last shot |

Full-body standing shots should stay under 60%. QC works out these shares from the pictures each shot uses (the kind in `art.toml`); a shot can also say `beat = "world" / "contact" / "close" / "full" / "portal"`.

## Shot list (one row per shot)
| Field | What to write |
|---|---|
| Range / text | The actual audio range and its text |
| What to see / new information | The subject; what the viewer knows after this shot |
| Asset / state | Which image, which view, expression, prop state |
| Depth / occlusion | Far, middle and near layers and the characters; who covers whom; how the occlusion order changes in a wipe |
| Camera / motivation / hold | Start and end framing, the motion window, what is revealed, when it settles |
| Ratio and visible action | The action / contact / result that must be readable at this ratio; feet complete in full shots; caption safe area |

## Which hand
- Write which of the character's **own** hands it is (not screen left or right), where the hand comes in from, which side of the body the elbow connects back to, the grip, the palm and thumb direction, front-to-back occlusion.
- Assets with asymmetric features (a sword, a hair bun on one side) must not simply be mirrored.

## In the studio
- Pictures live in the project's `art/` folder, listed in `art.toml`; `studio/tools/drawing_jobs.py` builds each picture's prompt and the reference images to attach, `post` fixes fake transparent backgrounds and finds the faces; `studio/tools/cast_board.py` puts the whole cast side by side. See the layers section of `skills/animation-studio/references/zh-CN/code-styles.md`.
- Characters stay alive when still: `idle = true` (breathing + blinking), `face` for blinking / glancing / talking, `moves` for nodding, hopping, trembling, flinching.
- Vertical video: `aspect = "9:16"`. Draw tall backgrounds; design for the tall frame from the start: full-body shots head to feet, busts with their bottom edge below the frame, captions sit above the bottom 30%.
- Template `layers`: scene foreground / middle / background as `image`s (`depth` 0.2 / 0.6 / 1 / 1.3), characters as full-pose `image` + `states` to change pose (4-frame cross-fade, no ghosting).
- Substance changes like "touching stone into gold": `material = {src, at, until, origin}`, spreading in rings from the point of contact.
- Pushing a door open, revealing: `reveal` with `doors` / `radial` / `wipe`.
- Leaves, flags, lanterns: their own layers with `sway` (with a pivot), never a sideways slide of the whole background.
- Camera: `camera.keys`, settle after the push; layers of one world share one parallax, and feet don't slip on the ground.
