# 画风包

[English](README.md)

一个画风一个文件夹，文件夹名是英文 id（如 `history-q`、`b9-whiteboard`）。

```
<id>/
  style.toml     名字（中/英）、一句话介绍、适合题材、路线（video 视频模型 / local 本地引擎）
  anchor.md      画风锚点（每条镜头提示词原样复制；代码画的画风写画面要点）、「不要什么」、角色卡写法
  preview.png    我们自己的样片截图
  engine.toml    只有本地引擎画风才有：模板、线条、纸张、配色、角色画法、转场、字幕样式、停滞上限等参数
  zh-CN/         中文文档
    production-spec.md   制作规范：这个画风的画面、角色、节奏、字幕，以及在工作室里用哪个模板、哪些参数
    acceptance.md        验收标准：逐条标〔自动〕（质检能查）或〔人看〕（必须看成片、听声音）
  en/            同样的文档，英文版
```

`_common/` 是 B 类（本地代码引擎）九个画风共用的《通用规范》和《通用验收》，各画风的文档只写和它不同或更严的地方。

剧集或项目 `[defaults]` 里写 `style_pack = "<id>"`，成片质检（`studio/pipeline/qc.py`）就按这个画风包 `engine.toml` 的 `[cut]` 取阈值（停滞上限、单镜上限）。

画风包的文字和参数都是我们自己写的。B1–B9 的方法参考了 stickman-video-director（MIT）的 B 模式文档，按我们的流程重写。
