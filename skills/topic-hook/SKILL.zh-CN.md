# 选题与黄金钩子

[English](SKILL.md) · 中文对照：内容和 SKILL.md 一致，改一份必须同时改另一份。

观众划走只要一秒。这一步决定两件事：**这一集值不值得点开**（选题），**前几秒能不能留住人**（钩子）。

## 先读

1. `workspace/docs/我的规矩.md`、`workspace/projects/<项目>/项目规矩.md`。
2. `project.toml`：`pitch`（系列要让观众得到什么）、`audience`、`minutes`；`[generate]` 的 `hook_secs`（钩子要在几秒内出现）、`hook_kinds`、`writing_voice`、`fact_mode`。
3. 有系列大纲就读（如 `workspace/docs/系列大纲-*.md`）；项目的知识地图 `knowledge.md`；已做过的题（见 [选题](references/zh-CN/topics.md) 的「已用题记录」）。
4. **资料按项目语言读**：`lang = "zh"` 读 `references/zh-CN/`，`lang = "en"` 读 `references/en/`。`en/` 里没有的文件，按 `zh-CN/` 的方法做，例子和长度单位换成英文。

## 按请求进入

| 用户要的 | 做什么 | 停在哪 |
|---|---|---|
| 不知道做什么 / 排系列 | [选题](references/zh-CN/topics.md)：出 3–5 张选题卡 | 等用户挑 |
| 给一集定主线和分段 | 主线问题 + 分段表（每段一个问题、段尾悬念） | 等用户点头 |
| 写开头 / 要几版钩子 | [钩子](references/zh-CN/hooks.md)：同一个事实池出 3–5 版，按 [打分](references/zh-CN/scoring.md) 排序，推荐一版 | **只给钩子，不写全稿**，等用户挑 |
| 改开头 | 保留已认可的正文，只换开头，检查和正文还接得上 | 改好的开头 |

用户明确说「直接写完」时，挑分最高的一版接着用 script-writing 写全稿。

## 流程（一集）

1. **主线问题**：一句话，观众能听懂、正文能回答、事实能查到。例：「魏国人才最多，为什么最先被打残？」
2. **事实池**：先把这一集要用的核心事实查好，写进稿子目录的 `facts.md`（用户给的目录，否则 `episodes/<集>/drafts/`；格式见 script-writing 的 [事实核查](../script-writing/references/zh-CN/fact-check.md)）。**钩子只能从已核的事实里挑**。
3. **分段**：按 script-writing 的 [长度](../script-writing/references/zh-CN/length.md) 分段（每段约 2 分钟，8 分钟一集约 4 段），每段一个小问题，写上秒数上限（字数按 [长度](../script-writing/references/zh-CN/length.md) 的 90% 定）；**每段**都写段首钩子和段尾悬念（见 [钩子](references/zh-CN/hooks.md) 第三节）。**核对各段的时间先后**：要倒叙，在分段表里标明；段尾悬念里的「这时」「后来」要和史实先后对得上。
4. **开头钩子**：出 3–5 版，换的是入口和机制，不是换同义词；每版标类型、实际字数、估算秒数、正文怎么兑现。
5. **打分推荐**：按 [打分](references/zh-CN/scoring.md) 给每版打分，推荐一版，说清理由。写进稿子目录的 `hooks.md`。
6. **交给用户挑**；选定后进 script-writing。第一段已经写好的，把选定的钩子补到第一段开头。

## 硬规矩

- **钩子里的事实也要核**：钩子是全片最被当真的一句。为了更猛去改数字、加阴谋、编对话 = 错。问句也不能暗示没证据的事（「他是不是被毒死的？」）。人物的称呼按当时：还没得到的封号说成「后来的商鞅」。
- **钩子要兑现**：开头问的，正文必须回答；开头承诺的看点，正文必须出现。
- **每集单独能看懂**：不写「上一期」「下一期」；系列里同一件事可以在几集里出现，换角度讲。
- **前 3 秒约 12 字 / 7 个英文词，前 10 秒约 40 字 / 25 个英文词**（见 [钩子](references/zh-CN/hooks.md)）。第一句给具体信息，不寒暄、不报履历、不说「你知道吗」。
- **口吻跟项目走**：钩子的写法也分 `animation`（反差、现代梗）和 `talk`（平实、悬念），见 script-writing 的 [口吻](../script-writing/references/zh-CN/voices.md)。

## 资料

- [选题](references/zh-CN/topics.md)：好选题的四个条件、选题卡、多维标签去重、系列排法、已用题记录
- [钩子](references/zh-CN/hooks.md)：开头的九种机制、前 3 秒写法、段首钩子和段尾悬念、多版怎么出
- [打分](references/zh-CN/scoring.md)：七项打分表、怎么推荐
- [钩子工具箱](references/zh-CN/hook-toolbox.md)（平台剧本引擎也读这份）（冷开场、悖论、神秘物件、史料分歧…；前 15 秒、段尾、并行悬念、延迟揭示）
- 结构模板：script-writing 的 [结构模板](../script-writing/references/zh-CN/structures.md)；写作结构：script-writing 的 [历史叙事](../script-writing/references/zh-CN/history-narrative.md)
- 本机私有语料（有的话）：`python3 local/writing-corpus/history/scripts/history_tool.py hooks --type K1` 查同类开头的真实写法（只学机制，不抄句子、不用里面的事实）
