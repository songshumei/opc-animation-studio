# 第 4 步：第 {{ep}} 集剧本初稿

题目：{{topic}}
剧本语言：{{lang}}
目标时长：约 {{minutes}} 分钟。估算语速：中文每秒约 3.8 字，英文每分钟约 145 词；本集旁白总量约 {{length_hint}}。

## 知识地图

{{knowledge_map}}

## 本集大纲

{{outline}}

## 任务

写完整的旁白剧本，10–14 段。每段：
- id（"01"、"02"…）、name（段名）、layer（所属层的名字，同一层的连续段用同一个名字）、thread（所属故事线 id）
- kind：hook / story / exposition（讲解）/ reveal（揭示）/ payoff（回收、底牌）/ cliffhanger（下集钩子）
- visual：动画画面说明
- narration：旁白，一句一个元素
- beat_label：这一段最重要的节拍，几个字；tension：这一段的张力 0–10
- hook_types：这一段用到的钩子类型。第一段必须包含 paradox 或 stakes，以及 promise
- reveals：这一段里的小揭示（新信息、反转、意外事实），每条几个字。没有就留空；全片每 45 秒至少要有一个
- opens / closes：这一段抛出 / 解开的问题 id（来自 questions）
- plants / pays：这一段埋下 / 回收的伏笔 id（来自 setups）
- end_hook：这一段最后一句为什么能让人继续看（复述那句话并说明）
- churn_risk：你预测观众在这一段离开的风险 0–1

另外输出：
- questions：本集所有问题（id、text、kind、strength），和大纲一致
- setups：伏笔 id 和简短标签
- callback：结尾回扣开场的哪个元素（opening_element）、在哪一段回扣（ending_segment，段 id）
- fact_flags：剧本里所有关键事实的状态（verified / recorded / disputed / to_check）和出处

问题和伏笔的标注要准确，后面会有程序按这些标注自动检查钩子规则。只输出 JSON。
