# 特效库 · Effects library

> 由 `studio/pipeline/fxlib.py --doc` 从 `transitions.toml` 生成，不要手改。
> Generated from `transitions.toml` by `studio/pipeline/fxlib.py --doc`; do not edit by hand.

## 怎么用 · How to use

在镜头文件（`shots/*.toml`）里写一行 · Write one line in the shot file:

```toml
transition = "iris"                              # 用默认参数 · defaults
transition = {kind = "iris", x = 1180, y = 420}  # 带参数 · with parameters
```

- 转场在**写它的那个镜头的开头**播放 · A transition plays at the **start of the shot it is written in**.
- 「带前镜」= 过渡中能看到上一个镜头（定格在最后一帧），构建时自动接上 · "Shows previous" = the previous shot is visible (frozen on its last frame); the build wires it up.
- 坐标是画面像素：横屏 1920×1080，竖屏 1080×1920 · Coordinates are frame pixels.
- 每个转场都可以加 `len`（帧数，30 帧 = 1 秒）· Every transition also takes `len` (frames, 30 = 1 s).
- 名字或参数写错，构建会停下并提示 · A wrong name or parameter stops the build with a hint.

## 一览 · Overview

| 名字 name | 中文 | English | 能量 energy | 带前镜 prev | 默认帧 len |
|---|---|---|---|---|---|
| `cut` | 硬切 | Cut | 低 low |  | 0 |
| `fade` | 黑场淡入 | Fade from black | 低 low |  | 14 |
| `flash` | 白闪 | White flash | 高 high |  | 9 |
| `zoom` | 冲入 | Zoom in | 中 mid |  | 9 |
| `whip` | 甩入（单边） | Whip in (one-sided) | 中 mid |  | 9 |
| `dissolve` | 叠化 | Dissolve | 低 low | ✓ | 14 |
| `push` | 推屏 | Push | 中 mid | ✓ | 16 |
| `whip-pan` | 甩镜（急刹） | Whip pan (brake) | 高 high | ✓ | 14 |
| `iris` | 圆形扩开 | Iris | 中 mid | ✓ | 20 |
| `ink` | 墨渗 | Ink bleed | 中 mid | ✓ | 30 |
| `barn-door` | 对开门 | Barn door | 高 high | ✓ | 24 |
| `blinds` | 百叶窗 | Blinds | 中 mid | ✓ | 22 |
| `slice` | 切片故障 | Glitch slice | 高 high | ✓ | 14 |
| `hex` | 六边形拼合 | Hex tiles | 中 mid | ✓ | 22 |
| `leak` | 暖光漏光 | Light leak | 中 mid | ✓ | 16 |
| `sweep` | 前景扫过 | Foreground sweep | 中 mid | ✓ | 12 |
| `blade` | 刀光 | Blade slash | 高 high | ✓ | 14 |
| `glyph` | 字中穿越 | Through the glyph | 高 high | ✓ | 22 |
| `burst` | 光爆 | Light burst | 高 high | ✓ | 14 |
| `flip` | 翻牌 | Card flip | 中 mid | ✓ | 18 |
| `line` | 画线开幕 | Line opens | 中 mid | ✓ | 22 |

## `cut` — 硬切 · Cut

![cut](previews/cut.png)

- **画面**：直接换到下一镜，没有过渡
- **What**: Straight cut to the next shot, no transition
- **何时用**：默认。同一场景内的连续镜头、快节奏对话
- **Use**: The default. Shots within the same place, quick dialogue
- **别用于**：换场景、换时间、换段落时连续硬切会显得跳
- **Avoid**: Several cuts in a row across a change of place, time or section feel jumpy

```toml
transition = "cut"
```

<sub>来源 source: built-in</sub>

## `fade` — 黑场淡入 · Fade from black

![fade](previews/fade.png)

- **画面**：从黑场渐亮进入新镜头
- **What**: The new shot fades up from black
- **何时用**：段落开头、时间大跳跃（几百年后）、沉重的情绪之后
- **Use**: Start of a section, a big time jump, after a heavy moment
- **别用于**：连续使用会拖慢节奏
- **Avoid**: Slows the pace when used often

```toml
transition = "fade"
```

<sub>来源 source: built-in</sub>

## `flash` — 白闪 · White flash

![flash](previews/flash.png)

- **画面**：画面先全白，迅速退去露出新镜头
- **What**: The frame starts white and quickly clears to the new shot
- **何时用**：卡在重音/节拍上：反转、真相揭晓、打击动作
- **Use**: On a beat or accent: a twist, a reveal, an impact
- **别用于**：不在节拍上的白闪显得像故障（QC 会报白闪）
- **Avoid**: Off-beat flashes read as glitches (QC flags them)

```toml
transition = "flash"
```

<sub>来源 source: built-in; 剑修 reference (beat flashes)</sub>

## `zoom` — 冲入 · Zoom in

![zoom](previews/zoom.png)

- **画面**：新镜头从放大模糊、带黑冲进来定住
- **What**: The new shot rushes in from a blurred close scale and settles
- **何时用**：强调、惊讶、拉近到某个细节
- **Use**: Emphasis, surprise, pushing in on a detail
- **别用于**：平静叙述
- **Avoid**: Calm narration

```toml
transition = "zoom"
```

<sub>来源 source: built-in</sub>

## `whip` — 甩入（单边） · Whip in (one-sided)

![whip](previews/whip.png)

- **画面**：新镜头带横向模糊从右侧甩入，前一镜不动
- **What**: The new shot whips in from the right with motion blur; the previous shot does not move
- **何时用**：轻快的话题切换
- **Use**: Quick, light change of topic
- **别用于**：想要两镜都动的真甩镜，用 whip-pan
- **Avoid**: For a real pan where both shots move, use whip-pan

```toml
transition = "whip"
```

<sub>来源 source: built-in</sub>

## `dissolve` — 叠化 · Dissolve

![dissolve](previews/dissolve.png)

- **画面**：前一镜和新镜头交叠渐变，新镜头带一点推近
- **What**: The previous shot cross-fades into the new one, which pushes in slightly
- **何时用**：同一话题内换景、回忆、时间流逝、柔和过渡
- **Use**: Change of scene within a topic, memory, passing time, any soft change
- **别用于**：打击、反转（太软）
- **Avoid**: Impacts and twists (too soft)

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `push` | number 0–0.3 | 0.04 | 新镜头推近幅度（0 = 不推） | How much the new shot pushes in (0 = none) |

```toml
transition = {kind = "dissolve", push = 0.04}
```

<sub>来源 source: 史阁「门阀三国」 reference</sub>

## `push` — 推屏 · Push

![push](previews/push.png)

- **画面**：新镜头整屏推入，把前一镜顶出画面，像翻到下一页
- **What**: The new shot slides in as a whole and pushes the previous one off screen, like turning to the next page
- **何时用**：并列的几点（第一、第二、第三）、换章节、地图到场景的横移
- **Use**: Parallel points (first, second, third), a new chapter, a sideways move from map to scene
- **别用于**：情绪强烈的时刻
- **Avoid**: Highly emotional moments

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `dir` | enum (left / right / up / down) | left | 新镜头运动方向（left = 从右往左推） | Direction the new shot moves (left = enters from the right) |

```toml
transition = {kind = "push", dir = "up"}
```

<sub>来源 source: video-shotcraft bottom-push-stack-wipe; 史阁 reference (horizontal push)</sub>

## `whip-pan` — 甩镜（急刹） · Whip pan (brake)

![whip-pan](previews/whip-pan.png)

- **画面**：镜头猛甩，两镜一起横移、中段糊成一片，落点急刹
- **What**: The camera whips: both shots move sideways, a blur in the middle, then a hard brake
- **何时用**：快节奏连打、"与此同时，另一边……"
- **Use**: Fast run of shots, "meanwhile, elsewhere…"
- **别用于**：需要观众看清前一镜结尾的时候
- **Avoid**: When the end of the previous shot must be read

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `dir` | enum (left / right) | left | 甩动方向 | Direction of the pan |

```toml
transition = {kind = "whip-pan", dir = "left"}
```

<sub>来源 source: video-shotcraft shot-transitions (B whip-pan)</sub>

## `iris` — 圆形扩开 · Iris

![iris](previews/iris.png)

- **画面**：新镜头从画面某一点以圆形扩开，圆边带一道金线
- **What**: The new shot opens as a circle from one point, with a thin gold ring on its edge
- **何时用**：从地图上一个点进入那里的场景；从一个圆形物（太阳、鼎口、玉璧、印章）接到下一镜
- **Use**: From a point on a map into the scene there; from a round object (sun, bronze vessel, jade disc, seal) to the next shot
- **别用于**：x、y 不对准画面里真实的点会显得随意
- **Avoid**: Looks arbitrary if x, y are not on something real in the frame

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `x` | number | frame centre | 圆心 x（像素） | Centre x (px) |
| `y` | number | frame centre | 圆心 y（像素） | Centre y (px) |
| `ring` | color|false | #f2c443 | 圆边线颜色，false = 不要 | Ring colour, false = none |

```toml
transition = {kind = "iris", x = 1180, y = 420}
```

<sub>来源 source: video-shotcraft circle-match-iris; 史阁 reference (map point → scene, used repeatedly)</sub>

## `ink` — 墨渗 · Ink bleed

![ink](previews/ink.png)

- **画面**：像一滴墨落在宣纸上洇开，墨边吃掉旧画面，露出新镜头
- **What**: Like a drop of ink spreading on rice paper: an inky edge eats the old picture and reveals the new one
- **何时用**：国风、纸墨调性的换景；讲史料、文献、书写相关的段落
- **Use**: Scene changes with a paper-and-ink feel; passages about sources, documents, writing
- **别用于**：快节奏（它是慢慢显形）
- **Avoid**: Fast passages (it reveals slowly)

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `x` | number | frame centre | 落墨点 x | Where the ink drops, x |
| `y` | number | frame centre | 落墨点 y | Where the ink drops, y |
| `color` | color | #2b2b33 | 墨边颜色 | Colour of the ink rim |
| `seed` | number | 3 | 墨迹形状（换个数换个形状） | Blot shape (another number, another shape) |

```toml
transition = {kind = "ink", x = 960, y = 500}
```

<sub>来源 source: video-shotcraft print-texture-transitions (ink-bleed-reveal)</sub>

## `barn-door` — 对开门 · Barn door

![barn-door](previews/barn-door.png)

- **画面**：中线先亮起一道光缝，旧画面从中间裂成两半向两边滑开，新镜头迎上来
- **What**: A line of light appears down the middle, the old picture splits in two and slides apart, the new shot comes forward
- **何时用**：旧的让位给新的：改朝换代、新时代开启、大段落翻篇
- **Use**: The old gives way to the new: a change of dynasty, a new era, turning a big page
- **别用于**：小的镜头衔接（仪式感太重）
- **Avoid**: Small shot-to-shot changes (too ceremonial)

```toml
transition = "barn-door"
```

<sub>来源 source: video-shotcraft page-turn-transitions (barn-door-split)</sub>

## `blinds` — 百叶窗 · Blinds

![blinds](previews/blinds.png)

- **画面**：画面切成竖条，一条接一条翻面成新镜头，像一道波扫过
- **What**: The frame is cut into vertical strips that flip one after another to the new shot, like a wave
- **何时用**：列举、对比、"另一种说法"；任何构图都能用的通用换页
- **Use**: Lists, comparisons, "another way to see it"; a general page change that fits any picture
- **别用于**：沉重、悲伤的时刻
- **Avoid**: Heavy or sad moments

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `n` | number 3–16 | 8 | 条数 | Number of strips |

```toml
transition = {kind = "blinds", n = 8}
```

<sub>来源 source: video-shotcraft wipe-transitions (blinds-slice)</sub>

## `slice` — 切片故障 · Glitch slice

![slice](previews/slice.png)

- **画面**：画面切成横条左右乱抖，抖到一半换成新镜头
- **What**: The frame breaks into horizontal strips that jitter sideways; mid-jitter it becomes the new shot
- **何时用**：反转、"然而"、局势突变、现代梗
- **Use**: A twist, "however", a sudden change of situation, modern jokes
- **别用于**：古朴庄重的段落
- **Avoid**: Solemn, old-world passages

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `n` | number 6–24 | 14 | 条数 | Number of strips |
| `amp` | number | 70 | 抖动幅度（像素） | Jitter amount (px) |

```toml
transition = {kind = "slice", amp = 70}
```

<sub>来源 source: video-shotcraft tear-streak-transitions (glitch-displace); 史阁 reference</sub>

## `hex` — 六边形拼合 · Hex tiles

![hex](previews/hex.png)

- **画面**：新镜头以六边形小格从一点向外逐格长出来
- **What**: The new shot grows in hexagon tiles, spreading outward from one point
- **何时用**：进入地图、沙盘、版图；势力扩张、"一块一块拿下"
- **Use**: Into a map, a sand table, territory; expansion, "taking it piece by piece"
- **别用于**：人物情绪镜头
- **Avoid**: Character emotion shots

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `x` | number | frame centre | 起点 x | Start point x |
| `y` | number | frame centre | 起点 y | Start point y |
| `size` | number | 90 | 格子大小（像素） | Tile size (px) |

```toml
transition = {kind = "hex", x = 960, y = 540, size = 90}
```

<sub>来源 source: 史阁「门阀三国」 reference (scene breaks into hex map)</sub>

## `leak` — 暖光漏光 · Light leak

![leak](previews/leak.png)

- **画面**：一道橙金色暖光斜扫过画面，光最亮时换成新镜头
- **What**: A warm orange-gold light sweeps across diagonally; at its brightest the shot changes
- **何时用**：温暖、怀旧、希望；比白闪柔和、有方向
- **Use**: Warmth, nostalgia, hope; softer than a white flash and with a direction
- **别用于**：冷峻、紧张的段落
- **Avoid**: Cold or tense passages

```toml
transition = "leak"
```

<sub>来源 source: video-shotcraft transition-hidden-cut (C light-leak-burn)</sub>

## `sweep` — 前景扫过 · Foreground sweep

![sweep](previews/sweep.png)

- **画面**：一大片深色墨影贴着镜头扫过，遮满时偷偷换镜，观众看不出剪刀
- **What**: A large dark shape sweeps past the lens; while it covers the frame the shot changes unseen
- **何时用**：想让换景无痕：同一人物从一个地方到另一个地方、伪一镜到底
- **Use**: An invisible change: the same character moving from one place to another, a fake single take
- **别用于**：需要强调"换了"的时候
- **Avoid**: When the change itself should be noticed

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `dir` | enum (left / right) | left | 扫过方向 | Sweep direction |
| `color` | color | #2b2b33 | 遮挡物颜色 | Colour of the shape |

```toml
transition = {kind = "sweep", dir = "left"}
```

<sub>来源 source: video-shotcraft transition-hidden-cut (A invisible-cut)</sub>

## `blade` — 刀光 · Blade slash

![blade](previews/blade.png)

- **画面**：一道刀光斜劈过画面，劈到底一闪，换成新镜头
- **What**: A streak of light slashes across the frame; a flash as it lands and the shot changes
- **何时用**：打仗、斩断、决裂、"一刀两断"；配刀剑音效
- **Use**: Battle, cutting off, a break-up, "cut ties"; pair with a sword sound
- **别用于**：和平叙述
- **Avoid**: Peaceful narration

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `angle` | number | -24 | 刀光角度（度，负数 = 左下到右上） | Angle in degrees (negative = rising left to right) |
| `color` | color | #ffffff | 刀光颜色 | Colour of the streak |

```toml
transition = {kind = "blade", angle = -24}
```

<sub>来源 source: 「剑修」 reference (sword-light slashes)</sub>

## `glyph` — 字中穿越 · Through the glyph

![glyph](previews/glyph.png)

- **画面**：画面中央出现一个大字，新镜头透过字的笔画显出来，镜头冲进字里
- **What**: A huge character appears; the new shot shows through its strokes and the camera flies into it
- **何时用**：章节标题、点题字（周、礼、德、封）；字本身就是这一段的主题
- **Use**: A chapter title or theme character (周, 礼, 德, 封): the character is what the section is about
- **别用于**：每段都用（会腻）
- **Avoid**: Every section (wears thin)

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `char` | text | 周 | 用哪个字（1–2 个） | Which character (1–2) |
| `color` | color | #f2c443 | 字的描边颜色 | Outline colour of the character |

```toml
transition = {kind = "glyph", char = "礼"}
```

<sub>来源 source: video-shotcraft transition-travel (letterform-zoom)</sub>

## `burst` — 光爆 · Light burst

![burst](previews/burst.png)

- **画面**：从一点炸出强光吞满画面，白光退去时已是新镜头
- **What**: Light bursts from one point and fills the frame; as it fades the new shot is there
- **何时用**：顿悟、天命降临、神迹、爆点
- **Use**: A revelation, the Mandate of Heaven arriving, a miracle, a climax
- **别用于**：普通衔接
- **Avoid**: Ordinary changes

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `x` | number | frame centre | 光源 x | Light source x |
| `y` | number | frame centre | 光源 y | Light source y |

```toml
transition = {kind = "burst", x = 1300, y = 300}
```

<sub>来源 source: video-shotcraft white-flash-logo-simplify-cut</sub>

## `flip` — 翻牌 · Card flip

![flip](previews/flip.png)

- **画面**：整个画面像卡片一样翻过去，背面就是新镜头
- **What**: The whole picture flips over like a card; its back is the new shot
- **何时用**：正反、因果、"表面上……实际上……"、揭底
- **Use**: Two sides, cause and effect, "on the surface… in fact…", exposing the truth
- **别用于**：无对比关系的衔接
- **Avoid**: Changes with no contrast between the shots

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `axis` | enum (y / x) | y | 翻转轴（y = 左右翻，x = 上下翻） | Axis (y = sideways, x = top over bottom) |

```toml
transition = {kind = "flip", axis = "y"}
```

<sub>来源 source: video-shotcraft card-flip-reveal (adapted to the whole frame)</sub>

## `line` — 画线开幕 · Line opens

![line](previews/line.png)

- **画面**：一条红线从左画到右，然后从线的位置上下拉开，露出新镜头
- **What**: A red line draws across the frame, then opens up and down from it to reveal the new shot
- **何时用**：时间线、路线、"从这里开始"；接在讲进度、年代的镜头后
- **Use**: Timelines, routes, "it starts here"; after a shot about progress or dates
- **别用于**：画面里已经有很多线条时
- **Avoid**: When the picture is already full of lines

| 参数 param | 类型 type | 默认 default | 说明 | Meaning |
|---|---|---|---|---|
| `y` | number | frame middle | 线的高度 | Height of the line |
| `color` | color | #c8332b | 线的颜色 | Line colour |

```toml
transition = {kind = "line", y = 540, color = "#c8332b"}
```

<sub>来源 source: video-shotcraft line-carry-transition (adapted)</sub>
