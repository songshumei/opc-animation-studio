# 积木箱 · Block box

Every picture element the studio can put on screen, organised so a person or an agent can find the right one when there are hundreds.

## Three axes

**1. Layer: how big the piece is** (like bricks: baseplates, bricks, figures, stickers)

| Layer | What it is | Where it lives |
|---|---|---|
| ① scene 场景 | one whole picture; a shot picks one with `template = "…"` | `library/blocks/<id>/` (this folder) |
| ② part 部件 | a thing placed inside a scene (a person, an army, a wall, a chip, a battery) | not split out yet: still inside the scenes |
| ③ stage 舞台层 | added to any 3D scene: light, walking figures, ground marks | `library/blocks/_common3d.toml` |
| ④ overlay 叠加 | text and cards over the picture | `library/effects/overlays.toml` |
| ⑤ camera 镜头语言 | moves, framings, transitions | `library/camera.toml`, `library/effects/transitions.toml` |
| ⑥ sound 声音 | music, sound effects | `library/sound/` |

**2. Shelf: what the shot is for.** Scenes are shelved by the job they do in the story, because that is what a storyboard asks ("here I need to show where this is"). The shelves are listed in `_shelves.toml`; there will be more of them: add one there, no code changes. A block can sit on several shelves (`shelves`, the first is its main one).

**3. Tags, for filtering only:** `dim` (2d / 3d), `genres` (empty = any; only changes the order of suggestions, never forbids), `scope` (common = has parameters and a preview, anyone can use it; project = made for one episode).

## One folder per block

```
library/blocks/<id>/
  block.toml     name, layer, shelves, tags, parameters
  preview.png    three frames (1752x324), for the workbench
  example.toml   optional: a shot that uses it, ready to copy
```

`block.toml` fields: `zh` / `en` name; `layer = "scene"`; `shelves = [...]`; `dim`; `genres`; `scope = "common" | "project"`
(`project` = which project made it); `what` one sentence; optional `light` / `light_box` (3D: the light preset it opens with); `anchors` (3D: the named points a camera
move can aim at besides 中 左 右 上 下; a 3D block without it has only those).
`[params]`: the parameters a shot sets in `[params]`:
`name = {type = number | time | text | enum | bool | list | color, default, values (enum), group, zh, en}`;
`time` = a moment in the shot (0..1). Declared parameters show up in the workbench 「画面」 tab without any page code.
Every 3D block also has a stick-figure version `stick<id>` automatically.

## Adding a block

1. Write the render component and register its id in `studio/render/src/scenes.tsx` SCENES.
2. Make `library/blocks/<id>/block.toml` (and a preview).
3. `python3 studio/pipeline/blocks.py` checks the two agree, every shelf exists, and genre packs suggest only real blocks.

## Rule: the further down, the more general

A project block is a starting point. When a second project wants it, split it into a common scene + parts + parameters
(鹿台, 洛邑, 晋阳 are all terrain + walls + buildings + armies). The goal is a scene assembled from parts listed in the shot,
so most new scenes need no code.
