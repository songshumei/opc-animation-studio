# 动画导演

[English](SKILL.md) · 中文对照：内容和 SKILL.md 一致，改一份必须同时改另一份。

## 先读用户和项目的规矩

开工前先读这两份（有的话），它们**优先于**本技能的默认做法：

- `workspace/docs/我的规矩.md`：用户自己的规矩，所有项目通用（语言、哪些事要先问、哪些不能做）。
- `workspace/projects/<项目>/项目规矩.md`：这个项目的标杆、设定、禁用词、时代包、示例镜头。


## 分工（先记住这个）

- **用户写剧本**。工具是「剧本 + 提示词仓库」：剧本、角色、场景、道具、镜头提示词都是带版本的数据。
- **这里做示意**：本地用火柴人/方块人动画（Remotion `stick` 模板）验证节奏和画面，不追求成片质量。
- **成片去 Seedance / LibTV**：我们交付能直接粘贴的镜头提示词，不在这里操作外部视频平台。

## 数据在哪

| 东西 | 位置 |
|---|---|
| 剧本 | `workspace/projects/<项目>/episodes/<集>/script.toml`（`[[line]]` 句，`[[scene]]` 场；系列→集→段→场→句） |
| 镜头 | 同目录 `shots/<id>.toml`（`line =` 指向起始句；没有镜头的句子延续上一个镜头）。`<id>` 只是内部 ID（文件名，永远不变，不表示顺序；新镜头用 `s` + 4 位随机字母数字，如 `s7k2q`）；同一句里多个镜头的先后用 `order = 1, 2…`。**跟人说话一律用编号**：镜头和句子都是段号-段内序号，按讲述顺序现算，工作台和 CSV 里显示的就是它；两者长得一样，所以前面要写「镜头 2-05」「句 2-05」。句子的 `id`（script.toml 里的 02-23）同样只是内部 ID |
| 角色/场景/道具卡 | `workspace/library/assets/assets.json`：`prompt`（外观锚点，中文）、`prompt_en`、`dims`、`tags` |
| 维度词库、原型卡片、三视图模板 | `workspace/library/prompts/vocab.toml` |
| 画风包（画风锚点、适合题材、引擎参数） | `styles/<id>/` |
| 写作指南：钩子、梗、结构模板、画面密度、画面提示词标准 | 技能里：`skills/topic-hook/references/<语言>/hook-toolbox.md`、`skills/script-writing/references/<语言>/`（structures、memes）、本技能 `references/<语言>/`（visual-density、prompt-standard） |
| 音效/音乐素材库 | `workspace/library/sound/`（全部 CC0，`catalog.json` 可搜） |
| 字体 | `workspace/library/fonts/`（OFL 开源） |
| **特效库** | `library/effects/README.md`（中英双语：转场、画面文字、背景氛围、火柴人词汇（背景/道具/姿势/表情/服饰/配饰/小特效），每条有画面、何时用、别用于、参数、例子、预览图）；源文件 `library/effects/transitions.toml`、`overlays.toml`、`looks.toml`、`stick.toml` |
| **题材包**（历史、科技、时事……） | `library/genres/<id>/genre.toml`：项目 `project.toml` 的 `genre` 选；决定每句多哪几栏、写稿读哪些参考、分镜优先用哪些积木（`[blocks] prefer`）、关哪些检查。说明 `library/genres/README.md` |
| **画面积木目录** | `library/blocks/`：每个 `template` 的名字、2D/3D、适合的题材、公共还是项目专用。新积木 = `studio/render/src/scenes.tsx` 注册 + 这里登记一行；`python3 studio/pipeline/blocks.py` 检查两边对得上 |
| 检查规则目录 | `library/checks.toml`：每条检查的编号，题材包按编号开关 |
| 用户的规矩、方案文档 | `workspace/docs/` |
| 英文版：画面文字对照表、英文发音表 | `workspace/projects/<项目>/screen.en.toml`（镜头里的中文画面文字 → 英文，整句完全一样才替换）、`pronounce.en.toml`；旁白译文在每句的 `en`。还缺什么：`GET /api/episodes/<项目>/<集>/version/en` |
| 项目的规矩（设定、时代包、禁用词） | `workspace/projects/<项目>/项目规矩.md` |

资料分语言：现在只有 `references/zh-CN/`；`references/en/` 还没写，英文项目用 zh-CN 的指南加 `references/zh-CN/english.md`。

## 硬规矩（违反就是错）

- **先看项目语言**：`project.toml` 里 `lang = "en"` 的是英文项目，旁白、台词、上屏文字全用英文，先读 [英文项目怎么写](references/zh-CN/english.md)；下面按字数的规则换成那里按词数的规则。
- 旁白句尾不加 。，；、 ；字幕一行不换行，长句拆成 ≤22 字的分段（英文：每句 ≤16 词）。
- **留存率第一**：反差、人设、现代场景、三连反转、短台词。见 [留存结构](references/zh-CN/retention.md)。
- 每个事实都要讲清「发生了什么 + 意味着什么 + 为什么」，前后有因果。
- 画面文字卡不重复字幕；不要顶部 HUD；不重复同一个场景。
- **转场、画面文字、背景氛围、火柴人的背景/道具/姿势/表情/服饰/配饰/小特效，都只用特效库里有的名字**（写错构建会停下并提示近似名）：`transition = "iris"`、`[[overlays]] type = "quote"`、`look = ["paper"]`，参数照 `library/effects/README.md`。不要在镜头里临时写代码做效果；库里没有的，先加进库（引擎 `studio/render/src/fx/` + 目录 `library/effects/*.toml` + `python3 studio/pipeline/fxlib.py --check --doc` + `fx_preview.py`），再在镜头里用。
- **凡是花钱的生成（生图、AI 润色、TTS 付费、视频平台）都要先在页面弹窗确认**，服务器没有 `confirm_cost` 会拒绝。
- 不删「AI 生成」标识。不绕过任何平台的反爬/风控。
- 工作区文件默认由用户在网页上「提交」，不要替用户提交。用户让你提交时，**只 `git add` 你自己改的路径**（如 `projects/zhou/episodes/ep01/`），绝不 `git add -A` / `git commit -a`：工作区里可能有别人（别的会话）没提交的改动。

## 流程

1. **选题与钩子**：用 **topic-hook** 技能（`skills/topic-hook/`：选题卡、一集的主线和分段、开头钩子出几版并打分）。
1. **剧本**：用 **script-writing** 技能（`skills/script-writing/`：史实模式、口吻、绝 AI 味、事实核查表、`studio/tools/script_check.py` 检查）。用户给段落或想法 → 先拿一段做样板，用户点头再铺开。写进 `drafts/` 草稿，用户确认后再进 `script.toml`。
2. **卡片**：每个反复出现的角色、场景、关键道具，在资产库里有一张卡。外观锚点用角色工坊点选生成，定稿后**冻结**。见 [镜头提示词](references/zh-CN/shot-prompts.md#角色卡)。
3. **分镜**：先按 [导演思路](references/zh-CN/directing.md) 写一页导演阐述（画面上讲什么、镜头站在哪儿、每段的镜头态度、母题镜头、节奏），用户点头后，再按 [分镜](references/zh-CN/storyboard.md) 拆镜头，运镜用 `library/camera.toml` 里的名字，每一镜都要能追回到阐述：每镜一个叙事任务、一个看得懂的动作、一个交接点。靠人物演的戏（打斗、争吵、相爱、恭敬）和军队操练、变阵，用 **shot-description** 技能（`skills/shot-description/`：用户只写镜头描述，你拆成节拍、选动作、看图自查）；动作和参数查 [表演](references/zh-CN/acting.md)。换地点、换时间、换段落的接缝，从特效库选一个转场（看 `library/effects/README.md` 的「何时用」），写进镜头的 `transition`。
4. **镜头提示词**：按 [镜头提示词](references/zh-CN/shot-prompts.md) 的固定顺序写 Seedance/LibTV 提示词，角色和画风段**原样复制**卡片内容，末尾加负面词。
5. **火柴人示意**：用 `stick` 模板（`studio/render/src/stick.tsx`）出示意，先出静帧给用户看，再出动画。
   配色按集设：`script.toml` 的 `[style] palette = "vivid"`（鲜明配色）和 `[style.tones]`（每段一个主色调），见 `library/effects/stick.toml` 开头；镜头里不用写。
   **本地代码引擎画风（B1–B9）**：项目 `[defaults]` 写了 `style_pack`（或用户说「这个项目用 B9 白板」，就替他写上），分镜改用 `layers` / `whiteboard` / `pixel` 模板，先读 [本地画风怎么写镜头](references/zh-CN/code-styles.md) 和 `styles/<style_pack>/zh-CN/`（或 `en/`）的制作规范（production-spec.md）、验收标准（acceptance.md）。
6. **声音**：按 [声音设计](references/zh-CN/sound.md) 给每场定环境底、动作音效、情绪点，从素材库挑，记下署名。
7. **检查**：交付前过一遍 [检查清单](references/zh-CN/review.md)。整集导出后会自动跑「成片质检」（`studio/pipeline/qc.py`，结果在 `cache/projects/<项目>/<集>/qc.md`），⚠️ 的项逐个看过再交付。

## 工具命令

- 改了 `studio/pipeline` 或 `studio/server` → `studio/tools/start.sh`；改了网页/渲染 → `studio/tools/build-web.sh` 再 `start.sh`。
- 本机设置在 `local.env`（不进版本库）；命令行先 `source studio/tools/env.sh`，之后 `$PY` 是项目的 Python，`$WS` 是工作区。
- 网页聊天回复：`$PY studio/tools/chat-reply.py --to <id>`。

## 网页对话值班（用户说「上线」「接网页对话」「值班」时）

网页右上的「AI 对话」靠你回复。用户让你上线时：

1. `source studio/tools/env.sh`，然后用 Monitor（或后台常驻）运行 `$PY studio/tools/chat-watch.py`。它每来一条网页消息就输出一行：
   `CHAT #<id> <谁> @<当前位置 [project=… episode=… shot=…]>: <内容>`；网页上会显示「AI 在线」。
2. 收到一条就处理一条：先 `$PY studio/tools/chat-reply.py --to <id> --thinking`（网页显示「处理中」），做完把回复从标准输入交给
   `$PY studio/tools/chat-reply.py --to <id>`。回复用用户的语言，短，说清改了哪里。
3. 「@位置」就是用户正在看的项目 / 集 / 场 / 句 / 镜头，「这句」「这一镜」指的就是它。
4. 按上面的流程和硬规矩做；花钱的事、大改动先在对话里问，用户回复确认再动手。
5. 用户说「下线」就停掉 chat-watch。

## 并行开发（多个 agent 同时改代码）

- **每个 agent 一个代码工作区**，不要几个 agent 在同一个代码目录里改：`studio/tools/worktree.sh new <名字>` 建 git worktree（分支 `wt/<名字>`，在代码目录旁边的 `wt/<名字>/`），自带测试端口；`worktree.sh list` 看全部；`worktree.sh rm <名字>` 删。
- 在工作区里照常 `build-web.sh` / `start.sh` / `stop.sh`，只动它自己的测试服务器（端口和 pid 文件分开），**不要重启正式服务器**。
- 工作区和主目录共用内容 `workspace/` 和本机数据（缓存、数据库）：内容改动照样即时生效，所以两个 agent 不要同时改同一集。
- 做完在分支上提交，由负责合并的人在主目录 `git merge wt/<名字>`，跑 `fxlib.py --check` 和静帧检查，再 `build-web.sh` + `start.sh` 重启正式服务器。热点文件（`stick.tsx`、`shot.tsx`、`build.py`、`library/effects/*.toml`）冲突最多，开工前说好谁改哪块。

