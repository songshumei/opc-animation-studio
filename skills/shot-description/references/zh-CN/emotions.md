# 情绪对动作

动作写 `do`（全身）或 `arms`（只换上身），走法写 `gait`。秒数和能不能搭，查 [动作表](../../../animation-studio/references/zh-CN/acting.md)。

## 情绪：轻、中、重

| 情绪 | 轻 | 中 | 重 | 表情 | 走开时 |
|---|---|---|---|---|---|
| 悲 | `sad` 垂头 | `sit` + `arms = "cry"` | `collapse` 撑不住跪倒 | 惊 → 哀 | `walk-sad` |
| 怒 | `stand`，停住瞪着 | `argue` 指手画脚 | 双人 `menace` 扬手要打、`pull` 拉扯 | 怒 | `angry-walk` |
| 怕 | `back-away` 往后退 | `scared` 发抖 | `startled` 吓得蹦开、`fall` | 惊 → 惧 | `scared-walk`、`run` |
| 惊 | `stand`，只换表情停 1 秒 | `startled` | `stumble` 踉跄 | 惊 | — |
| 喜 | `wave` 挥手 | `laugh`、`cheer` | `overjoyed`、`jump` | 喜 | `happy-walk`、`walk-light` |
| 得意 | `teach` 比划着说 | `gait = "swagger"` | 跳舞 | 喜、轻蔑 | `swagger` |
| 羞 | `bow` | `gait = "shy-walk"` | — | 平静 | `shy-walk` |
| 犹豫 | `wait` 来回等 | `think` 坐着托腮 | — | 平静 | `walk` 慢（`speed = 0.8`） |
| 坚定 | `stand` | `guard`、`salute` | `do = "command"` 举剑下令 | 坚定 | `march` |
| 累、伤 | `yawn` | `gait = "limp"` | `collapse` | 哀 | `limp`、`crawl` |

重的留给全片最要紧的一两处。先轻后重才有得升。

## 两个人

| 情境 | 用什么 | 谁写在前面 |
|---|---|---|
| 争吵 | `quarrel`，凶一点写 `size = 1.35` | 都可以 |
| 拦住不让走 | `pull` | 要走的人在前 |
| 威胁 | `menace`、`stare-down` | 威胁人的在前，坐着的在后 |
| 安慰 | `comfort`（跪到身边）、`shoulder`（扶肩） | 被安慰的在前，坐着 |
| 护着 | `shelter` | 挡在前面的人在前 |
| 扶起来 | `help-up` | 坐着的在前 |
| 搀着走 | `support` | 受伤的在前 |
| 递、接 | `hand-over` | 递的在前 |
| 拥抱 | `hug` | 主动抱的在前；反过来写 `swap = true` |
| 和好、谈成 | `talk` → `handshake`、`share-drink` | 都可以 |
| 打 | `spar` 拳脚、`duel` 比剑 | 都可以 |
| 撞上、抢座 | `bump`、`last-seat` | 喜庆场次用 |

## 群众的反应

- 吓一跳：`{do = "stand", face = "惊"}` 1–1.2 秒，再接下一个动作。
- 笑成一片：`laugh`，`wave = 0.3` 让笑声有先后；欢呼 `cheer`；跪下 `kneel`。
- 队列动作（刺、挡、射、架势）**不写 `wave`**。

## 反差笑点

一本正经的人做不该他做的事：板着脸（`face = "平静"`）跳 `moonwalk`、`ballet`、`breakdance`。脸越平静越好笑。先让他威风（`swagger`），再让他出丑（`slip`），最后让他装没事。

## 只动头

`head` 加在任何动作上：`nod` 点头（答应、听懂）、`shake` 摇头（不听、绝望）、`down` 低头（认错、难过）、`up` 抬头、`left` / `right` 转头看。和表情一起用，比换一个大动作更像真人。拍桌子用 `slam`，是「重」的怒。

## 还缺的，和拿什么顶

| 描述里写了 | 现在没有 | 先用 |
|---|---|---|
| 捂脸、抹泪 | 单独的捂脸 | `cry` |
| 摔东西、砸碎 | 摔和碎 | `slam` 拍桌，配音效 `boom`；没有东西碎 |
| 背人、抬人 | 都没有 | `support` 搀着走 |
| 骑马、上楼梯、爬梯子 | 都没有 | 换一种拍法，先告诉用户 |
| 耸肩 | 没有 | `head = "shake"` 加表情 |

用了顶替，就在回复里说一句「这里用了什么代替」，并把缺的动作记进交接文档，等着补。
