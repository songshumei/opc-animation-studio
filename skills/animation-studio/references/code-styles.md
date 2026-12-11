# 本地代码引擎画风（B1–B9）：怎么写镜头

项目设置 `[defaults]` 里写了 `style_pack = "<画风包 id>"`（如 `b9-whiteboard`），这个项目的分镜就按下面的模板写。写之前先读：

1. `styles/_common/zh-CN/production-spec.md`、`styles/_common/zh-CN/acceptance.md`
2. `styles/<id>/zh-CN/production-spec.md`、`styles/<id>/zh-CN/acceptance.md`、`styles/<id>/engine.toml`

（英文项目读同名的 `en/` 目录。）
3. 要生图的画风再读 `styles/<id>/anchor.md`：出图提示词原样带上锚点；画风包里有 `ref/` 参考图的，出图时一定当图片附上（只靠文字会画偏）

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

**这部片子自己的图放在项目的 `art/` 文件夹里**（工作区里，跟着项目走、进版本管理），镜头里写 `src = "art/duke-eat.png"`；构建时自动拷到渲染用的位置，图重画了对应镜头会自动重渲。其他路径相对 `studio/render/public/`。图片还不存在的镜头不能渲染，静帧和导出都会先报出缺哪几张；没出图之前先用 `shape`、`puppet` 占位。

**出图流程**（B1、B8 这类画好的素材）：
1. 在项目里写 `art.toml`：角色（长相、定稿的参考图）和每张要画的图（kind：sheet 设定图 / cel 全身整姿势 / bust 半身 / hand 手部特写 / prop 道具 / bg 背景）。格式看 `python3 studio/tools/drawing_jobs.py example`。
2. `python3 studio/tools/drawing_jobs.py <项目>` 列出待画的图，`--todo` 导出每张图的完整提示词和要附的参考图（画风包的参考图 + 角色定稿图）。用能附图的生图工具一张张画，存到 `out` 写的位置。**先画设定图，定稿后写进角色的 refs**，之后每张都附上。
3. `python3 studio/tools/drawing_jobs.py <项目> post`：把画成棋盘格的假透明背景变成真透明（`clear_bg.py`），并打印每张脸的 `face = {…}`（`find_face.py`），贴进镜头就能眨眼、看、说话。
4. `python3 studio/tools/cast_board.py <项目>` 把所有角色和画风参考拼成一张（`art/_cast-board.jpg`），看线条粗细、脸和手的画法、头身比例有没有画偏。新画了角色图就重拼一张；质检会提醒。

分层镜头默认叠一层电影调色（暗角、暖色漏光、颗粒）。纸面和扁平画风（B1、B2、B3、B5、B6）的画风包 `engine.toml` 写了 `grade = false`，自动不叠；单个镜头也可以在镜头文件顶层写 `grade = false` 关掉。

同一个角色换姿势、但两张图画布大小不同时，不要用 `states`（它沿用同一个宽度），改成两层：第一层 `until = 换的时刻`，第二层 `at = 换的时刻`，各自按人物实际高度设 `w`。注意 TOML 的 `{…}` 行内表格**不能换行**，一层写一行。人物换姿势用 `states`，物质变化用 `material`，揭开用 `reveal`。

**让画好的角色活起来**（不用多画图）：
- `idle = true`：轻轻呼吸，有 `face` 时自动眨眼。角色静着的镜头都加上，不会像贴纸。
- `face = {…}`（白面具脸：纯白脸 + 黑椭圆眼，B8 / B1）：`blink = true` 自动眨眼或 `[0.4, 0.8]` 指定时刻；`look = [{at = 0.3, x = 0.35}]` 眼珠往右看（单位是眼睛宽度）；`talk = [[0.2, 0.9]]` 说话嘴一张一合（要有 `mouth`）。位置用 `find_face.py` 从图里找，别手量。
- `moves = [{kind, at, until?, amp?}]`：`breathe` 呼吸、`hop` 跳一下、`nod` 点头 / 欠身、`shake` 摇晃、`tremble` 发抖（门被敲也用它）、`lean` 前倾、`recoil` 吓得一缩、`pop` 弹一下（强调）、`sink` 泄气一沉。`nod`、`lean` 可以给 `pivot = [u, v]`（绕哪一点转）。
- 换姿势要有劲：`states = [{at = 0.4, src = "…", pop = true}]`，或两层衔接时下一层加 `moves = [{kind = "pop", at = …}]`。

```toml
{type = "image", id = "duke", src = "art/duke-shock.png", x = 860, y = 1110, w = 780, anchor = [0.5, 1], idle = true, moves = [{kind = "recoil", at = 0.08}], face = {eyes = [[0.53, 0.42], [0.68, 0.42]], eye = [0.038, 0.071], mouth = [0.63, 0.55], mouthW = 0.065, skin = "#ebe2dc", look = [{at = 0.25, x = 0}, {at = 0.35, x = 0.35}], blink = [0.6]}},
```

**手脚真的动：代码手脚**（B8 / B1 这种棍子手脚、白球手的角色）。整张画只能挪、晃，手脚不会动；要走路、跑、挥手、拱手、跳，就让手脚由代码画：
1. `art.toml` 里加一张 `kind = "rig"` 的图，写 `view = "front"`（正面）或 `"right"` / `"left"`（侧面朝右 / 朝左）。提示词会要求手脚伸开、不碰身子（走路的姿势最好拆）。
2. 画好后 `drawing_jobs.py <项目> post` 会用 `studio/tools/strip_limbs.py` 去掉手脚只留身子（存成 `…-body.webp`），量出肩、胯、手脚长短、线宽、球手、鞋，连同脸打出一行 `puppet`。手贴在身上、拿着东西、拄拐杖的图拆不了，工具会说找到几只手几条腿。
3. 把这一行贴进镜头，改 `x`（两脚中间）、`y`（地面）、`s`（1 = 600 像素高），加 `acts`：`{at, to, until}` 走到 x（`run = true` 跑），`{at, until, pose}` 比划（`wave` 挥手、`bow` 拱手、`cheer` 欢呼、`point` 指、`shrug` 摊手、`hips` 叉腰、`think` 托腮、`hold` 捧、`cross` 抱臂、`offer` 递），`lean` 躬身 / 前倾（度），`jump` 跳（像素），`dir` 转身，`talk = true` 说话嘴动（脸有 `mouth` 时）。

```toml
{type = "puppet", id = "guest", x = 300, y = 1000, s = 1.25, body = {src = "art/guest-walk-body.webp", w = 241, at = [0.57, 0.73], whole = true, facing = -1, face = {eyes = [[0.15, 0.32], [0.31, 0.32]], eye = [0.053, 0.11], blink = true}}, shoulder = [39, 329], arm = [42, 42], handR = 28, hip = [9, 114], leg = [52, 52], foot = {w = 53, h = 26, color = "#130d0c"}, ink = "#000000", lw = 9, acts = [{at = 0, to = 900, until = 0.5}, {at = 0.6, until = 0.85, pose = "bow", lean = 14}]},
```

**竖屏 9:16**：项目或剧集写 `aspect = "9:16"`，画面变成 1080×1920（目前只支持 layers 模板）。坐标按 1080 宽、1920 高写；字幕自动变短、往上挪（手机下方被按钮挡住）。**背景要另出竖的图**（横图放大铺满会糊，质检会提醒），人物图可以共用。从构图开始按竖屏设计：全身镜头头到脚、脚落地，近景用半身图并让它的底边在画外。

```toml
template = "layers"

[params]
bg = "#f6efe2"
camera = {keys = [{at = 0, zoom = 1}, {at = 0.7, zoom = 1.12, x = 80}]}
layers = [
  {type = "image", src = "art/hall-far.png", x = 960, y = 540, w = 2100, depth = 0.3},
  {type = "image", id = "king", src = "art/king-stand.png", x = 700, y = 980, w = 420, anchor = [0.5, 1], idle = true, states = [{at = 0.45, src = "art/king-point.png", pop = true}]},
  {type = "image", src = "art/ding.png", x = 1250, y = 960, w = 300, anchor = [0.5, 1], material = {src = "art/ding-gold.png", at = 0.5, until = 0.8, origin = [0.3, 0.6]}},
  {type = "fx", kind = "glitter", x = 1250, y = 800, at = 0.6},
  {type = "image", src = "art/lantern.png", x = 1700, y = 200, w = 160, depth = 1.3, sway = {amp = 4, pivot = [0.5, 0]}},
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
