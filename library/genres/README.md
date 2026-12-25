# 题材包 · Genres

一个项目做哪类视频（历史、科技、时事……），由 `project.toml` 的 `genre` 决定：

```toml
genre = "news"                 # 一个题材
genre = ["tech", "history"]    # 叠加：科技史。字段、参考、积木、检查取并集，冲突时前面的说了算
```

不写 `genre` 就是 `history`（2026-12-25 以前的项目都是历史）。

每个题材是 `library/genres/<id>/genre.toml`。工作区 `workspace/library/genres/<id>/` 里有同名的包时用工作区的，所以加新题材（财经、科普、人物……）不用改代码：复制一个包，改字段就行。

引擎只读题材包声明的东西，代码里不出现题材名字：

| 段 | 管什么 | 谁读 |
|---|---|---|
| `[line.fields]` `[scene.fields]` | 每句、每场多出来的栏：`kind` = `year` 年份 / `date` 日期 / `text` 文字 / `source` 原话 + 出处 / `enum` 选项（`values`）；`hud = true` 画到画面角上；`required = true` 稿子检查查漏 | 工作台、build、稿子检查 |
| `[defaults]` | 新建项目时的默认设置（画风、字幕字体、配乐……） | 新建项目 |
| `[writing]` | 写稿、分镜时读哪些参考：`<技能> = [文件]`，文件在 `skills/<技能>/references/<语言>/` | 技能包 |
| `[blocks]` | `prefer` 分镜时优先推荐的画面积木（`library/blocks.toml` 的模板或画面文字的编号；只是排序，不是限制）；`planned` 这类题材以后要做的积木，做好登记后挪进 prefer | 工作台、技能包 |
| `[checks]` | `off` 关掉的检查规则、`on` 叠加题材时强制打开的规则。规则编号 = 检查报出来的类别，都登记在 `library/checks.toml`；`required = true` 的栏自动多一条「缺<栏名>」 | 稿子检查、镜头检查 |
| `[workflow]` | `gates` 停下等人确认的步骤；题材自己的步骤和提醒（如时事的 `expires_days`） | 工作台 |

`python3 studio/pipeline/genres.py` 列出所有题材并校验题材包；`python3 studio/pipeline/genres.py tech,history` 看叠加后的结果。
