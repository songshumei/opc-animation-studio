# Notices / 第三方说明

Animation Studio is MIT-licensed (see `LICENSE`). It builds on, adapts or bundles the following.
本项目采用 MIT 许可；以下部分来自第三方，各自保留原有许可。

## Sound library / 音效音乐库

- `library/sound/sources.toml` lists every source pack with its author, original page and license — all **CC0 1.0** (public domain dedication: free for commercial use, no attribution required). Mostly OpenGameArt.org and Kenney (kenney.nl). `studio/tools/fetch-sound.sh` downloads the audio from those pages; `sound_library.py verify` re-checks each page's license. The audio is not stored in this repository.
  音频全部是 CC0，从原始出处下载，不存在本仓库里；使用时不需要署名。

## Fonts / 字体

- Noto Sans SC, Noto Serif SC — SIL Open Font License (`studio/render/public/fonts/OFL.txt`).
- Anton, Archivo Black, Caveat, Noto Sans, Nunito — SIL Open Font License (`library/fonts/OFL-*.txt`).
- LXGW WenKai Lite 霞鹜文楷 Lite (https://github.com/lxgw/LxgwWenKai-Lite) — SIL Open Font License (`studio/render/public/fonts/OFL-LXGWWenKai.txt`). Whiteboard handwriting / 白板手写字.
- Fusion Pixel Font 缝合像素字体, 12px proportional zh_hans (https://github.com/TakWolf/fusion-pixel-font) — SIL Open Font License (`studio/render/public/fonts/OFL-FusionPixel.txt`). Pixel theater / 像素剧场.

## Code-engine styles / 本地代码引擎画风

- The B-mode styles (`studio/render/src/motion/`, `styles/b1-*` … `styles/b9-*`, `styles/_common/`, `studio/pipeline/qc.py`) are our own rewrite of ideas from **stickman-video-director** by kaomei (https://github.com/kaomei/stickman-video-director, MIT). No code or assets are copied from it.
  B 类画风的引擎、规范和质检参考了 stickman-video-director（MIT）的 B 模式，代码和文字都是我们重写的，没有复制其代码或素材。

## Transition library / 转场库

- Several transitions in `studio/render/src/fx/transitions.tsx` (catalog `library/effects/transitions.toml`: push, whip-pan, iris, ink, barn-door, blinds, slice, leak, sweep, glyph, burst, flip, line) follow techniques described in **video-shotcraft** by Vincentwei1021 (https://github.com/Vincentwei1021/video-shotcraft, Apache License 2.0, `references/shots/transition/`). They are re-implemented for whole shots; no code or assets are copied. Each catalog entry names its source.
  转场库里的多个转场参考了 video-shotcraft（Apache 2.0）的转场卡，按整镜重新实现，没有复制其代码或素材；目录里每条都写了来源。

## Rendering / 渲染

- **Remotion** (https://remotion.dev) is used to render previews and videos. Remotion has its own license: free for individuals and companies of up to 3 people; larger companies need a company license — https://remotion.dev/license . Animation Studio's MIT license does not change that.
  Remotion 不是 MIT：个人和 3 人以内的团队免费，更大的公司要购买授权。

## Map data / 地图

- Natural Earth (public domain) — `studio/render/public/geo/north-china.json`.
- Natural Earth 10m land, countries and populated places (public domain) — `studio/render/public/geo/nightmap-*.json`.
- NASA Earth Observatory, Black Marble 2016 night lights (public domain; Wikimedia Commons copy "The earth at night") — `studio/render/public/geo/nightmap-*-lights-*.png`.
- Terrain relief from Jiangshan Atlas (https://github.com/DeanChensj/jiangshan-map, GPL-3.0) is **not** included; `studio/pipeline/relief.py` can build it locally. Credit it wherever it is shown.

## Motion data / 动作数据

- Carnegie Mellon University Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu, funded by NSF EIA-0196217; no restrictions on use), BVH conversion by Bruce Hahne — joint angles of a few clips in `studio/render/src/actor-motions.json` and `studio/render/src/three/army-motions.json`, listed in `library/motions/motions.toml`.
