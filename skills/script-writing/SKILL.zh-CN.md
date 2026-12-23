# 口播文案定稿

[English](SKILL.md) · 中文对照：内容和 SKILL.md 一致，改一份必须同时改另一份。

把一个已经定下的题目，写成**听得下去、信得过、没有 AI 味**的口播稿，并且直接能进时间轴：一句一行，字幕不换行。

## 先读

1. **找到项目和稿子目录**：用户给了目录，草稿、`facts.md`、`hooks.md` 都在那个目录里读写；没给，就在 `workspace/projects/*/project.toml` 里按 `title` 找到项目，稿子放 `episodes/<集>/drafts/`。给了目录也要找到对应的项目读口吻设置；项目和用户说的对不上（标题、时长、段数不一样），用最接近的那个，交付时说明。还没有项目见 [写进剧本](references/zh-CN/output.md) 末节。
2. **同一集已有的稿子**：`hooks.md`（主线、分段、段尾悬念）、`facts.md`、已写好的段落。用户认可过的段落是口吻、句长、梗密度的样板，新段跟着它写。
3. `workspace/docs/我的规矩.md`、`workspace/projects/<项目>/项目规矩.md`：优先于本技能。
4. `project.toml` 的 `[generate]`：`tone`、`humor`、`memes`、`writing_voice`（口吻）、`fact_mode`（史实模式），`minutes`（时长）、`lang`。
5. 资料按项目语言读：`lang = "zh"` 读 `references/zh-CN/`，`lang = "en"` 读 `references/en/`（那里没有的，按 zh-CN 的方法做，例子换成英文），另读 `../animation-studio/references/zh-CN/english.md`。

**冲突时听谁的**：用户这一轮的话 > 用户认可过的稿子和决定（分段、口吻、长度）> 我的规矩、项目规矩 > 项目里的旧计划（`story.md`、旧大纲、导演稿）> `project.toml` > 本技能默认。照高的做；交付时把对不上的旧规矩列出来，请用户更新。

## 按请求进入

| 用户要的 | 做什么 | 停在哪 |
|---|---|---|
| 还没定题 / 要开头 | 先用 topic-hook 技能 | 钩子候选，等用户挑 |
| 写一段 / 一集 | 下面的完整流程 | 草稿 + 事实表，等用户点头再进 script.toml |
| 改稿、缩写、扩写、换角度 | 保留用户意图和已核内容；按新长度重选事件，不填句凑字 | 改好的草稿 + 改动说明 |
| 去 AI 味 | 只做 [绝 AI 味](references/zh-CN/anti-ai.md) 的清理，跑检查脚本 | 不加新事实 |
| 核史、查错 | 只做 [事实核查](references/zh-CN/fact-check.md) | 事实表：错误 / 争议 / 未核，分开列 |

## 完整流程

1. **定三件事**：这段要回答的**一个核心问题**；长度（秒数或字数，按 [长度](references/zh-CN/length.md) 换算信息量；**预算是上限，按 90% 定目标字数**，120 秒 → 约 360 字）；史实模式和口吻（项目没写就用默认：核实骨架+演绎、动画讲故事）。
2. **建事实表**：列出这段的核心事实（人物、年代、结局、关键事件、数字、引语），逐条查到出处，写进草稿旁边的 `facts.md`（格式见 [事实核查](references/zh-CN/fact-check.md)；编号接着表里最大的号往下编；后来补上的信息回填到原条目）。查不到的核心事实不写，换一个查得到的切口。**分段表和钩子里写给这一段的说法也要逐条核**（人物关系、身份、先后、地名），对不上的稿里改正，交付时告诉用户。查原文时发现分段表以外的好事实，核过就可以用，交付时说明。**演绎的部分（场景、对话、动作）不进事实表，但不能和核心事实冲突。**
3. **选结构**：从 [历史叙事](references/zh-CN/history-narrative.md) 的六种结构里选一种，先列提纲：问题 → 证据事件 → 转折 → 回答问题。**提纲里给每场分好秒数**：一段最多三场、两三个证据事件；放不下的事实写进事实表「没用上的」，交付时告诉用户，不硬塞。真实人物题材（近现代人物，尤其是在世的）读 `references/<语言>/real-person.md`（未写好前按历史叙事，在世人物不演绎言行）；古代人物都按历史叙事。
4. **写草稿**：按 [口吻](references/zh-CN/voices.md) 写，照它的「演出来」一节：每场一个能画的场面，原文翻成口语，人物关系和反常的狠事讲透。**段首**：第一段用 topic-hook 选定的开头钩子；其他段用分段表里的段首钩子，没有就按 [钩子](../topic-hook/references/zh-CN/hooks.md) 第三节自己写一句，交付时标出来。**最后一段**：回扣开头，回答主线问题，不预告下一集（[钩子工具箱](../topic-hook/references/zh-CN/hook-toolbox.md) 里「同时是下集钩子」的写法，在每集独立的项目里不用）。抽象词落到具体（见 [绝 AI 味](references/zh-CN/anti-ai.md) 第一节）。写进第 1 步的稿子目录：`<段>-v<N>.md`，按 [写进剧本](references/zh-CN/output.md) 的草稿格式：标题下用 `>` 行写段的规划，每个场标题下写作用、要点和**画面**（分镜照它画）。
5. **自查**：跑检查脚本，逐条处理。在 animation-studio 仓库根目录运行，稿子写全路径：
   ```bash
   python3 studio/tools/script_check.py <稿子目录>/seg1-v1.md --secs 100   # 草稿（一行一句），100 秒预算
   python3 studio/tools/script_check.py <项目目录>/episodes/ep01/script.toml   # 定稿
   ```
   检查脚本按文字的语言读 `references/<语言>/checklist.toml` 里的词表（`--lang zh|en` 可指定）。再从最终稿反查事实表：标题、钩子、每个数字和年代都对得上；「这时」「后来」「十三年后」这类时间说法和史实先后一致；**第一段的第一句就是选定的开头钩子**（正文先写、钩子后定的，要补进第一段，再跑一次脚本）。
6. **交付**：给用户看草稿 + 事实表摘要 + 检查结果 + 发现的规矩冲突。用户点头后，用 `studio/tools/draft_to_toml.py` 写进 `script.toml`（先预览，再加 `--write`）；它报了孤儿分镜，先告诉用户再移走（见 [写进剧本](references/zh-CN/output.md) 倒数第二节）。

## 硬规矩

- **核心事实不编**：人物、年代、结局、关键事件、数字、直接引语都要有出处。为了钩子更猛去改核心事实 = 错。
- **演绎可以，含糊不行**：场景、对话、表情、心理可以演绎，直接讲，不加「据说」「可能」「或许」「相传」。真有史料分歧且影响结论时，明说「《史记》说…《竹书纪年》说…」，这是信息，不是含糊。
- **有原话的台词**：史书里有原话的（「遂成豎子之名」→「倒成全了这小子的名声」），事实表抄原文，备注「原话的白话译法」。没有原话的台词是演绎，不进表，也不能说成是原话。
- **在世人物**：言行只写有公开可查报道的，不演绎对话和心理。
- **字幕**：一句一行，句尾不加 。，；、。字幕永远一行：渲染时在标点处把长句切成几截，**两个标点之间不超过 22 字**（英文一句 ≤16 词）；一句最好不超过 40 字（一口气）。角色台词 ≤10 字（英文 ≤8 词）。旁白里的冒号可能被当成角色台词，判法见 [写进剧本](references/zh-CN/output.md)。
- **不废话，但说透**：观众默认不懂历史。删掉只表态度、渲染气氛、复述的句子；但每个事实背后的「这是什么 / 为什么 / 所以呢」要讲出来。**控制字数**：每段先定秒数预算，省字不省事实，一段一般 1.5–2 分钟、350–460 字（见 [口吻](references/zh-CN/voices.md) 末节）。
- **人称说清是谁**：观众只听一遍，回不了头。每一场第一次出现的人写名字，不用「他」开头；场里有两个以上的人时，换了说的对象就写名字；「他」最多连着用两句。
- **一个事实三件事**：发生了什么 + 意味着什么 + 为什么，前后有因果。
- **不抄**：参考稿只学方法，不改写成自己的句子。私有语料（`local/writing-corpus/`）只在本机用，不进公开仓库。

## 资料

- [史实模式](references/zh-CN/modes.md)：三种模式，什么时候用哪种
- [口吻](references/zh-CN/voices.md)：动画讲故事 / 讲史谈话
- [绝 AI 味](references/zh-CN/anti-ai.md)：具体化、禁用词、句式、节奏；检查脚本查得到的和查不到的
- [历史叙事](references/zh-CN/history-narrative.md)：六种结构、五个看问题的角度、写法
- [事实核查](references/zh-CN/fact-check.md)：事实表格式、材料分层、反查
- [长度](references/zh-CN/length.md)：秒数、字数、信息量
- [写进剧本](references/zh-CN/output.md)：草稿格式、段和场的字段、`draft_to_toml.py` → script.toml、旧分镜怎么办
- 留存加速器（反差、人设、现代场景、三连反转）：`../animation-studio/references/zh-CN/retention.md`
- [结构模板](references/zh-CN/structures.md)、[梗](references/zh-CN/memes.md)（平台剧本引擎也读结构模板）
- 检查脚本的词表（套话、含糊词、空升华…）：`references/<语言>/checklist.toml`，每种语言一份
- 钩子工具箱：`../topic-hook/references/<语言>/hook-toolbox.md`
- 本机私有语料（有的话）：`local/writing-corpus/history/`，`python3 local/writing-corpus/history/scripts/history_tool.py search|hooks|read` 找同类写法参考
