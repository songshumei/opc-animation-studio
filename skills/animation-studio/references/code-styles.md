# 本地代码引擎画风（B1–B9）：怎么写镜头

项目设置 `[defaults]` 里写了 `style_pack = "<画风包 id>"`（如 `b9-whiteboard`），这个项目的分镜就按下面的模板写。写之前先读：

1. `styles/_common/zh-CN/production-spec.md`、`styles/_common/zh-CN/acceptance.md`
2. `styles/<id>/zh-CN/production-spec.md`、`styles/<id>/zh-CN/acceptance.md`、`styles/<id>/engine.toml`

（英文项目读同名的 `en/` 目录。）
3. 要生图的画风再读 `styles/<id>/anchor.md`：出图提示词原样带上锚点

用户说「这个项目用 B9 白板画风」时：在 `project.toml` 的 `[defaults]` 写上 `style_pack = "b9-whiteboard"`，告诉用户以后的分镜按这个画风写。

| 画风包 | template | 要不要生图 |
|---|---|---|
| b1-minimal-line、b2-color-handdrawn、b4-survival-drama、b5-avatar-explainer、b6-dynamic-meme、b8-myth-cel | `layers` | 要：整姿势图、场景分层、道具（透明 PNG） |
| b3-retro-tv | `layers` + `tv` + `puppet` 的 `style = "pictogram"` | 不要 |
| b7-pixel-theater | `pixel` | 不要 |
| b9-whiteboard | `whiteboard` | 不要 |

## 共同约定

- 坐标：画面 1920×1080（`pixel` 是 320×180 的像素格）。
- 时间：`at` / `until` 都是**本镜时长的比例**（0–1），用来对上旁白里的字。
- 参数的完整说明在模板源码文件头：
  - `studio/render/src/motion/layers.tsx`
  - `studio/render/src/motion/puppet.tsx`
  - `studio/render/src/motion/fx.tsx`
  - `studio/render/src/motion/whiteboard.tsx`
  - `studio/render/src/motion/pixel.tsx`
- **一镜多长由旁白决定**：等于它那句旁白的长度（一句拆成几镜就分着用），不能另外“给时长”。动作排不下，就把句子拆短、拆成两镜，或者少画几样。
- 写完先出静帧看，再出草稿。静帧默认取镜头 65% 处；看结尾画没画完用
  `STILL_AT=0.99 python3 studio/pipeline/build.py <项目>/<集> --stills --only <镜头>`。整集导出后看「成片质检」：
  - 白板“一支笔”、画不完、操作时目标没画完，都会报出来；
  - 停滞上限按画风包 `engine.toml` 的 `[cut]` 来。

## whiteboard（B9 白板）

所有元素按书写顺序排进**一支笔**的队列。`at` 只是“最早开始”，笔忙时会顺延；编辑操作期间笔停下。每部新片至少一次 `drag`。

笔的速度（估一镜排不排得下）：线条每秒约 1300 像素，汉字每字 0.16 秒、英文字母 0.08 秒，每抬一次笔约 0.1–0.25 秒，每个元素画完再停 0.1 秒；`drag` 停笔 1.3 秒，`straighten` / `erase` / `resize` 0.9 秒。
下面这镜大约要 10 秒的旁白；用 7 秒的句子时，最后的「分封」写到一半就结束了。

```toml
template = "whiteboard"

[params]
items = [
  {id = "king", kind = "figure", x = 420, y = 760, pose = "point", face = "smile"},
  {kind = "text", text = "周王", x = 420, y = 470, size = 56},
  {id = "box", kind = "rect", x = 900, y = 300, w = 700, h = 420, at = 0.3},
  {id = "a", kind = "arrow", from = [520, 600], to = [900, 500], bend = -60, color = "red"},
  {id = "t", kind = "text", text = "分封", x = 1250, y = 520, size = 72, color = "red"},
]
ops = [
  {kind = "straighten", at = 0.62, target = "box"},
  {kind = "drag", at = 0.75, target = "t", by = [0, -120]},
]
```

## pixel（B7 像素剧场）

在 320×180 的格子上按顺序画：背景 → 物件 → 小人 → 字、按钮、光标。镜头 `zoom` 只用整数。

- `zoom = 2` 时只看得到以 (x, y) 为中心的 160×90 格：范围外的东西（比如顶上的字）看不见。要出字时先拉回 `zoom = 1`，或者把字放进范围里。
- 字幕盖住画面最下面约 1/6（`zoom = 1` 时是 y > 150 一带）。小人的脚踩在 150 左右没问题，脸和要看的字别放那么低。

```toml
template = "pixel"

[params]
items = [
  {kind = "sky", top = "#1b1633", bottom = "#5a3f7a", y1 = 110},
  {kind = "bricks", x0 = 0, y0 = 60, x1 = 320, y1 = 140},
  {kind = "tiles", y0 = 140, y1 = 180},
  {kind = "button", x0 = 150, y0 = 82, x1 = 210, y1 = 104, label = "分封", mode = "coral", press = 0.55},
  {kind = "actor", id = "king", x = 60, y = 150, acc = ["crown"], acts = [{at = 0.1, to = 140}, {at = 0.5, pose = "reach", face = "happy"}]},
  {kind = "cursor", path = [{at = 0.3, x = 300, y = 170}, {at = 0.55, x = 180, y = 95, click = true}]},
  {kind = "text", text = "七十一国", x = 160, y = 30, align = "center", type = true, at = 0.6},
]
camera = {keys = [{at = 0, x = 160, y = 90, zoom = 1}, {at = 0.35, x = 175, y = 100, zoom = 2}, {at = 0.58, x = 160, y = 90, zoom = 1}]}
```

## layers（分层动画：B1/B2/B4/B5/B6/B8，以及 B3）

图片路径相对 `studio/render/public/`（生成的素材放进去）。图片还不存在的镜头不能渲染，静帧和导出都会先报出缺哪几张；没出图之前先用 `shape`、`puppet` 占位。

分层镜头默认叠一层电影调色（暗角、暖色漏光、颗粒）。纸面和扁平画风（B1、B2、B3、B5、B6）的画风包 `engine.toml` 写了 `grade = false`，自动不叠；单个镜头也可以在镜头文件顶层写 `grade = false` 关掉。

人物要真的动（走、弯腰、伸手），用 `puppet`：AI 只画头，一张图并排画几个表情，`python3 studio/tools/split_sheet.py 图.png studio/render/public/gen/<项目> calm laugh shock talk` 切成 `head-<表情>.png`，写进 `heads`；`acts` 里的 `face` 用这些名字，`talk = true` 时在 `talk` 头和当前头之间切换。

同一个角色换姿势、但两张图画布大小不同时，不要用 `states`（它沿用同一个宽度），改成两层：第一层 `until = 换的时刻`，第二层 `at = 换的时刻`，各自按人物实际高度设 `w`。注意 TOML 的 `{…}` 行内表格**不能换行**，一层写一行。人物换姿势用 `states`，物质变化用 `material`，揭开用 `reveal`。

```toml
template = "layers"

[params]
bg = "#f6efe2"
camera = {keys = [{at = 0, zoom = 1}, {at = 0.7, zoom = 1.12, x = 80}]}
layers = [
  {type = "image", src = "gen/p/hall-far.png", x = 960, y = 540, w = 2100, depth = 0.3},
  {type = "image", id = "king", src = "gen/p/king-stand.png", x = 700, y = 980, w = 420, anchor = [0.5, 1], states = [{at = 0.45, src = "gen/p/king-point.png"}]},
  {type = "image", src = "gen/p/ding.png", x = 1250, y = 960, w = 300, anchor = [0.5, 1], material = {src = "gen/p/ding-gold.png", at = 0.5, until = 0.8, origin = [0.3, 0.6]}},
  {type = "fx", kind = "glitter", x = 1250, y = 800, at = 0.6},
  {type = "image", src = "gen/p/lantern.png", x = 1700, y = 200, w = 160, depth = 1.3, sway = {amp = 4, pivot = [0.5, 0]}},
]
```

**B3 老电视**：深色底，加 `tv = {intensity = 1}`；人物用纸偶的图标小人，物件和连线用 `shape`。注意 `shape` 的 `x, y` 是**左上角**（线和箭头是起点），`to` 是**相对起点的偏移** `[dx, dy]`：

```toml
[params]
bg = "#040608"
tv = {intensity = 1, glitch = [{at = 0.62}]}
layers = [
  {type = "puppet", id = "man", style = "pictogram", x = 700, y = 860, s = 1.2, acts = [{at = 0.1, to = 900, walk = true}, {at = 0.5, pose = "point"}]},
  {type = "shape", shape = "rect", x = 1300, y = 440, w = 220, h = 380, stroke = "#e8e8e8", lw = 6},
  {type = "shape", shape = "arrow", x = 1020, y = 600, to = [240, 0], stroke = "#e03a3a", lw = 6, draw = {at = 0.55, until = 0.7}},
  {type = "text", text = "THE DOOR WAS OPEN", x = 960, y = 180, size = 54, color = "#f2f2ee"},
]
```

监控小窗用 `group`：

```toml
{type = "group", x = 1500, y = 300, clip = [480, 270], frame = {label = "CAM 02", time = true}, children = [ … ]}
```
