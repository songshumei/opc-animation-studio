# 让人物用动作演戏

讲哲理、讲具体故事时，情绪靠身体，不靠台词和表情。先想清楚「这一刻他身体在做什么」，再写镜头。

## 一、一个人、两个人：template = "actor"

| 要演什么 | 动作（`do`） | 加什么更像 |
|---|---|---|
| 打斗 | guard 摆架势、lunge 弓步冲拳、punch、combo、kick、block | 对手 `hit` 后仰；`hits` 落点火花；输的一方 `collapse` |
| 争吵 | quarrel（两人一起录的）、argue、pull 拉扯 | `arms = "akimbo"` 叉腰、`"point"` 指着人 |
| 和睦 | talk、handshake、shoulder 扶肩、help-up 拉起来 | 站近一点：`gap` 180 以内 |
| 相爱 | 跑过去（run）再 `stand` + `arms = "hug"` | 停够 3 秒，镜头慢慢推近 |
| 恭敬 | `bow` + `arms = "cup"`（作揖）、kneel 单膝跪 | 对方要还礼；受礼的先 `arms = "behind"` |
| 安慰、保护 | comfort 跪下安慰、shelter 挡在身前 | 被安慰的人 `seat = true` + `arms = "weep"` |
| 疲惫、崩溃 | walk-sad、collapse、cry、rise | `load` 越大越弯、越慢 |

- `<id>.a` 和 `<id>.b` 是两个真人一起录的，成对用，距离按录的走；其他动作自己写 `gap`。
- 一拍只演一件事。反应比动作重要：打中之后留 0.5 秒给挨打的人，听完话留 1 秒给听的人。
- 两个人都有事做。一个在演，另一个至少在听（stand、`look`、`arms`）。

## 二、一支军队：template = "army3d"

| 要讲什么 | 怎么写 |
|---|---|
| 操练、军纪 | `do = "lunge"`；先整齐一次，再加 `wave = 0.16` 一排接一排 |
| 行军 | `form = "column"`、`go = [0, 12]`，低机位 |
| 变阵 | 每段换一个 `form`，`move` 4 秒以上，别让人跑成一团 |
| 八卦阵 | `form = "bagua"`、`n = 416`、`view = "reveal"`：从地面升到头顶才看得出卦象 |
| 冲锋 | 两支 `armies` 面对面，`gait = "run"` |

阵形要从高处看，气势要从低处看：讲阵法用 reveal / top，讲军威用 drill / front。
诸葛亮的八阵图史书有记载，「八卦阵困住陆逊」是《三国演义》的情节；写进历史片时按「核心事实要有出处」处理。

## 三、自查

- 关掉声音看一遍：看得出这两个人是什么关系、谁占上风吗？
- 有没有人穿过别人、背对着人说话、脚在地上滑？
- 拳脚落点和对方的反应是不是同一刻？
