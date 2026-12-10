# Style packs

[中文](README.zh-CN.md)

One folder per style; the folder name is an English id (e.g. `history-q`, `b9-whiteboard`).

```
<id>/
  style.toml     name (Chinese / English), one-line description, suitable subjects, route (video model / local engine)
  anchor.md      style anchor (copied verbatim into every shot prompt; for code-drawn styles, what the picture must show), "what not to do", how to write character cards
  preview.png    a frame from our own sample
  engine.toml    only for local-engine styles: template, lines, paper, palette, how characters are drawn, transitions, caption style, stall limits…
  en/            English documents
    production-spec.md   how to make it: picture, characters, rhythm, captions, and which template and parameters to use in the studio
    acceptance.md        how to check it: every item marked [auto] (QC can check it) or [human] (someone must watch the film and listen)
  zh-CN/         the same documents in Chinese
```

`_common/` holds the common production spec and acceptance criteria shared by the nine B styles (local code engine); each style's documents only list where it differs or is stricter.

Put `style_pack = "<id>"` in an episode's or project's `[defaults]` and the finished-film QC (`studio/pipeline/qc.py`) takes its thresholds (stall limit, longest shot) from the `[cut]` section of that pack's `engine.toml`.

The text and parameters of the style packs are our own. The B1–B9 method draws on the B-mode documents of stickman-video-director (MIT), rewritten for our workflow.
