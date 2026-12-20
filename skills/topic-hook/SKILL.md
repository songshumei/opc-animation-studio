---
name: topic-hook
description: "选题与黄金钩子：找选题、定一集的主线问题和分段、写开头钩子（前 3 秒 / 前 10 秒）、段首钩子和段尾悬念、出几版候选并打分让用户挑。用于：不知道做什么、排一个系列、给一集定主线、写或改开头、要几版钩子选。钩子定了以后写全稿用 script-writing。"
---

# 选题与黄金钩子

观众划走只要一秒。这一步决定两件事：**这一集值不值得点开**（选题），**前几秒能不能留住人**（钩子）。

## 先读

1. `workspace/docs/我的规矩.md`、`workspace/projects/<项目>/项目规矩.md`。
2. `project.toml`：`pitch`（系列要让观众得到什么）、`audience`、`minutes`；`[generate]` 的 `hook_secs`（钩子要在几秒内出现）、`hook_kinds`、`writing_voice`、`fact_mode`。
3. 有系列大纲就读（如 `workspace/docs/系列大纲-*.md`）；项目的知识地图 `knowledge.md`；已做过的题（见 [选题](references/topics.md) 的「已用题记录」）。

## 按请求进入

| 用户要的 | 做什么 | 停在哪 |
|---|---|---|
| 不知道做什么 / 排系列 | [选题](references/topics.md)：出 3–5 张选题卡 | 等用户挑 |
| 给一集定主线和分段 | 主线问题 + 分段表（每段一个问题、段尾悬念） | 等用户点头 |
| 写开头 / 要几版钩子 | [钩子](references/hooks.md)：同一个事实池出 3–5 版，按 [打分](references/scoring.md) 排序，推荐一版 | **只给钩子，不写全稿**，等用户挑 |
| 改开头 | 保留已认可的正文，只换开头，检查和正文还接得上 | 改好的开头 |

用户明确说「直接写完」时，挑分最高的一版接着用 script-writing 写全稿。

## 流程（一集）

1. **主线问题**：一句话，观众能听懂、正文能回答、事实能查到。例：「魏国人才最多，为什么最先被打残？」
2. **事实池**：先把这一集要用的核心事实查好，写进 `drafts/facts.md`（格式见 script-writing 的 [事实核查](../script-writing/references/fact-check.md)）。**钩子只能从已核的事实里挑**。
3. **分段**：按 script-writing 的 [长度](../script-writing/references/length.md) 分 5–8 段，每段一个小问题；写清每段的段首钩子和段尾悬念（见 [钩子](references/hooks.md) 第三节）。
4. **开头钩子**：出 3–5 版，换的是入口和机制，不是换同义词；每版标类型、实际字数、估算秒数、正文怎么兑现。
5. **打分推荐**：按 [打分](references/scoring.md) 给每版打分，推荐一版，说清理由。写进 `drafts/hooks.md`。
6. **交给用户挑**；选定后进 script-writing。

## 硬规矩

- **钩子里的事实也要核**：钩子是全片最被当真的一句。为了更猛去改数字、加阴谋、编对话 = 错。问句也不能暗示没证据的事（「他是不是被毒死的？」）。
- **钩子要兑现**：开头问的，正文必须回答；开头承诺的看点，正文必须出现。
- **每集单独能看懂**：不写「上一期」「下一期」；系列里同一件事可以在几集里出现，换角度讲。
- **前 3 秒约 12 字，前 10 秒约 40 字**（中文旁白，见 [钩子](references/hooks.md)）。第一句给具体信息，不寒暄、不报履历、不说「你知道吗」。
- **口吻跟项目走**：钩子的写法也分 `animation`（反差、现代梗）和 `talk`（平实、悬念），见 script-writing 的 [口吻](../script-writing/references/voices.md)。

## 资料

- [选题](references/topics.md)：好选题的四个条件、选题卡、多维标签去重、系列排法、已用题记录
- [钩子](references/hooks.md)：开头的九种机制、前 3 秒写法、段首钩子和段尾悬念、多版怎么出
- [打分](references/scoring.md)：七项打分表、怎么推荐
- 钩子类型和整集悬念规则：`library/writing/hooks.md`（冷开场、悖论、神秘物件、史料分歧…；前 15 秒、段尾、并行悬念、延迟揭示）
- 结构模板：`library/writing/structures.md`；写作结构：script-writing 的 [历史叙事](../script-writing/references/history-narrative.md)
- 本机私有语料（有的话）：`python3 local/writing-corpus/history/scripts/history_tool.py hooks --type K1` 查同类开头的真实写法（只学机制，不抄句子、不用里面的事实）
