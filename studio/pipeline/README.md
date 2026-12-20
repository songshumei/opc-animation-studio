# 剧本引擎（P1）

一个题目 → 知识地图 → 系列规划 → 每集的大纲、初稿、评审、修改稿。每一步写一个文件，文件存在就跳过，所以任何一步的输出都可以手改，改完重跑，后面的步骤会用你改过的版本。

## 用法

在 `anim/` 目录下：

```bash
python3 pipeline/engine.py new zhou --topic "周朝历史" --lang zh --minutes 6 --episodes 5
python3 pipeline/engine.py run zhou --ep 1           # 默认 manual 模式，不调 API
python3 pipeline/engine.py approve zhou plan         # 签收关卡
python3 pipeline/engine.py redo zhou draft --ep 1    # 作废某一步及之后的所有步骤
python3 pipeline/engine.py check zhou --ep 1         # 只重跑本地检查
python3 pipeline/engine.py status zhou
```

- `--gates`：`new` 时设定在哪些步骤停下等你签收，默认 `plan,outline`；留空是全自动。`run --auto` 也会跳过关卡。
- `--until <step>`：跑到某一步就停。

## 步骤和文件

| 步骤 | 输出 | 做什么 |
|---|---|---|
| explore | `series/<slug>/01-knowledge-map.md` | 联网勘探：时间线（带可信度）、人物、因果链、争议、物件、待核清单 |
| plan | `02-plan.json` | 故事种子打分、主线问题、分集规划、知识覆盖表 |
| outline | `epNN/03-outline.json` | 核心真相、冷开场、故事线、分层、问题、伏笔、钩子阶梯 |
| draft | `epNN/04-draft.json` + `04-draft-checks.md` | 完整旁白剧本，每段带画面和结构标注；本地检查 |
| review | `epNN/05-review.json` | 6 个评审，读初稿和检查结果 |
| revise | `epNN/06-script.json` → `06-script.md`、`06-checks.md`、`07-structure.json` | 按评审修改；本地检查；导出心电图数据 |

`07-structure.json` 可以在 `workspace/docs/old/script-viz-demo.html` 里点“打开引擎输出…”查看。

## 两种运行方式

- **manual（默认）**：每一步把完整提示词写到 `_requests/<step>.prompt.md`，然后停下；把回答写到 `_requests/<step>.response.json`（或 `.md`）再重跑。回答会按 schema 校验。不花钱，用来验证流程，也可以让 AI 编程助手在会话里充当模型。
- **api**：`--backend api`，调用 Anthropic API，模型名写在本机 `.env` 的 `LLM_MODEL`。需要先 `pip install anthropic`，再 `ant auth login`（或设置 `ANTHROPIC_API_KEY`）。已开启：
  - 自适应思考：初稿和修改稿用 xhigh，其他步骤用 high。
  - 结构化输出：JSON schema。
  - explore 步骤联网搜索。
  - 拒答时由服务端自动换备用模型（fallbacks）。
  - system 提示词缓存。

  每次调用的用量记在 `_usage.jsonl`。

## 本地检查（`checks.py`）

把钩子工具箱的 8 条硬规则变成程序检查，另外还检查：悬念真空、讲解段长度、伏笔回收、节拍间隔、流失风险、模板偏差、时长。时长按中文每秒 3.8 字、英文每分钟 145 词加停顿估算。

回归测试：`python3 pipeline/tests/test_checks.py`。手写的周朝第 1 集 v2（`tests/fixtures/zhou-ep01-v2.json`）必须全部通过；9 种故意改坏的版本必须被抓到。

## 依赖的库文件

- `skills/topic-hook/references/zh-CN/hook-toolbox.md`：钩子工具箱
- `skills/script-writing/references/zh-CN/structures.md`：结构模板

两份都拼进 system 提示词，改了就对所有系列生效。
