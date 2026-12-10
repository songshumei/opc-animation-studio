// Prototype only: data the workbench design needs but the project files don't have yet
// (scenes, on-screen quotes, assets). Real data (lines, timing, shots, knowledge map) comes from the server.

export type Role = '钩子' | '铺垫' | '解释' | '冲突' | '反转' | '悬念' | '梗';
export const ROLES: Role[] = ['钩子', '铺垫', '解释', '冲突', '反转', '悬念', '梗'];
export type SceneMock = {start: string; role: Role; point: string; visual: string; year: number; assets?: string[]};

export const SEG_GOAL: Record<string, Record<string, string>> = {
  ep01: {
    '01': '用一个反常的决定抛出悬念，再交代“周”从哪来',
    '02': '小邦周凭什么赢了大邑商',
    '03': '周公：杀哥哥的人，也是愿替哥哥去死的人',
    '04': '分封 + 宗法礼乐：用血缘把天下拴在一起',
    '05': '血缘变淡，系统出现第一道裂缝',
  },
};

export const SCENES: Record<string, SceneMock[]> = {
  ep01: [
    {start: '01-1', role: '钩子', year: -1040, point: '一个反常的决定：杀亲哥哥、把天下分给亲戚，这决定让周活了八百年也让它死去',
      visual: '黑场里令牌落下 → 一个剪影倒下 → 地图上小旗一面面插满 → 一只锁着的铜匣子特写', assets: ['周公', '金縢铜匣子', '地图']},
    {start: '01-6', role: '铺垫', year: -1150, point: '周人从哪来：神话出身（后稷），迁到周原，得名“周”',
      visual: '巨人脚印 → 婴儿被鸟翼盖住 → 地图上一条迁徙线落到岐山 → 凤凰掠过山顶', assets: ['地图']},
    {start: '01-14', role: '铺垫', year: -1060, point: '文王时周已经很强，但名义上还是商的臣子',
      visual: '地图三分之二变成橙色 → 文王跪在纣王面前 → 牢里推演八卦', assets: ['周文王', '纣王', '地图']},
    {start: '02-7', role: '铺垫', year: -1048, point: '武王接班等时机：诸侯已经站队，周人在造势',
      visual: '直钩钓鱼 → 孟津 800 面旗聚拢又散开 → 白鱼跃进船里', assets: ['姜太公', '地图']},
    {start: '02-13', role: '解释', year: 1976, point: '地下挖出的铜器和书上的记载对上了：牧野之战的日子是实锤',
      visual: '农民挖出铜器 → 铭文发光 → 古书翻开同一日期亮起，两者连线打勾', assets: ['农民', '利簋', '挖掘现场']},
    {start: '02-3', role: '解释', year: -1046, point: '小邦周为什么能赢：商军主力不在，留守的人不愿打',
      visual: '地图上商军箭头东去、西边空虚 → 3D 战场前排商兵转身倒戈 → 鹿台火光', assets: ['牧野战场', '地图']},
    {start: '02-14', role: '反转', year: -1046, point: '也有不同说法：史书记载有分歧；伯夷叔齐认为这是以下犯上',
      visual: '两本古书并排打问号 → 两个老人拦住马头 → 首阳山上的孤影', assets: ['伯夷叔齐']},
    {start: '02-6', role: '悬念', year: -1046, point: '赢了只是开始：这场胜利只维持了两年',
      visual: '庆功火光中，倒计时牌从“2 年”开始跳', assets: []},
    {start: '03-1', role: '铺垫', year: -1045, point: '赢了以后的难题：商遗民太多，三监的安排埋下隐患',
      visual: '人数柱：商遗民远高于周人 → 地图上武庚和三个“监工”小人', assets: ['地图', '管叔']},
    {start: '03-5', role: '冲突', year: -1042, point: '武王早死、继承规则不清：周公被怀疑，三监之乱，周公杀兄',
      visual: '灵堂 → 小成王身边站着周公 → 流言气泡越来越多 → 叛军箭头 → 管叔倒下', assets: ['周公', '成王', '管叔']},
    {start: '03-13', role: '反转', year: -1044, point: '揭晓匣子：杀哥哥的人，也是愿替哥哥去死的人',
      visual: '倒叙画面变黄：周公在祭坛祷告 → 祷词锁进匣子 → 雷雨禾倒 → 成王打开匣子流泪 → 禾苗站起', assets: ['周公', '成王', '金縢铜匣子']},
    {start: '03-22', role: '解释', year: 2008, point: '金縢篇的可信度；埋下下集伏笔《系年》',
      visual: '清华简出土 → 《金縢》《系年》两卷亮起 → 《系年》盖上“下集揭晓”印章', assets: ['竹简', '可信度印章']},
    {start: '03-24', role: '铺垫', year: -1040, point: '周公勤政，也清楚叛乱未必能平第二次',
      visual: '握发、吐哺的快速蒙太奇 → 地图远处闪烁的危险点', assets: ['周公']},
    {start: '04-1', role: '解释', year: -1040, point: '周公的解法：把亲戚分封到各地，用血缘拴住天下',
      visual: '群聊界面不断弹出“已加入群聊” → 地图上 71 面旗，其中 53 面同色', assets: ['群聊界面', '地图']},
    {start: '04-7', role: '梗', year: -1035, point: '桐叶封弟：天子无戏言，顺带引出晋国',
      visual: '小成王递出桐叶 → 史官提笔 → 叶子变成“晋”字小旗', assets: ['成王', '桐叶']},
    {start: '04-9', role: '解释', year: -1035, point: '群规：宗法管继承，礼乐管等级',
      visual: '家族树：大宗主干、小宗分枝 → 九鼎、七鼎、五鼎的台阶', assets: ['鼎']},
    {start: '04-13', role: '铺垫', year: -1020, point: '系统运转良好，但前提是“永远是一家人”',
      visual: '周公把印交给成王 → 天下安宁四十年的时间条', assets: ['周公', '成王']},
    {start: '05-1', role: '冲突', year: -977, point: '第一道裂缝：血缘变淡、王土越分越少、昭王战死、穆王远游',
      visual: '家族树连线一代代变细变灰 → 王畿缩小 → 汉水沉船 → 八骏西去', assets: ['地图']},
    {start: '05-7', role: '悬念', year: -950, point: '家族群变成陌生人群，引出下集',
      visual: '群成员 800+，群主发言无人回复', assets: ['群聊界面']},
  ],
};

/** On-screen original wording (原文), keyed by line id. */
export const QUOTES: Record<string, [string, string]> = {
  '01-7': ['姜原出野，见巨人迹，心忻然说，欲践之', '《史记·周本纪》'],
  '01-12': ['周之兴也，鸑鷟鸣于岐山', '《国语·周语》'],
  '01-14': ['三分天下有其二，以服事殷', '《论语·泰伯》'],
  '02-10': ['诸侯不期而会盟津者八百诸侯', '《史记·周本纪》'],
  '02-12': ['白鱼跃入王舟中', '《史记·周本纪》'],
  '02-2': ['珷征商，唯甲子朝', '利簋铭文'],
  '02-5': ['纣师皆倒兵以战，以开武王', '《史记·周本纪》'],
  '02-14': ['商师大崩', '《逸周书·克殷》'],
  '02-15': ['以臣弑君，可谓仁乎', '《史记·伯夷列传》'],
  '02-16': ['义不食周粟，隐于首阳山', '《史记·伯夷列传》'],
  '03-15': ['予仁若考，能多材多艺，能事鬼神', '《尚书·金縢》'],
  '03-18': ['天大雷电以风，禾则尽偃，大木斯拔', '《尚书·金縢》'],
  '03-24': ['一沐三捉发，一饭三吐哺', '《史记·鲁周公世家》'],
  '04-5': ['立七十一国，姬姓独居五十三人', '《荀子·儒效》'],
  '04-8': ['天子无戏言', '《史记·晋世家》'],
  '04-14': ['成康之际，天下安宁，刑错四十余年不用', '《史记·周本纪》'],
  '05-4': ['昭王南巡狩不返，卒于江上', '《史记·周本纪》'],
};

export type Asset = {name: string; en: string; kind: '角色' | '道具' | '场景' | '地图' | '符号' | '运镜' | '声音';
  scope: '项目' | '公共'; forms: string; state: 'ok' | 'todo' | 'partial'; source: string; variants?: string[]; params?: string; refs?: string};
export const ASSETS: Asset[] = [
  {name: '周公', en: 'Duke of Zhou', kind: '角色', scope: '项目', forms: '2D ✓ · 3D ✗', state: 'partial', source: 'AI 写的组件 · 原创', variants: ['青年', '中年', '低头', '流泪', '祷告'], refs: '上10 上12 神07 神08'},
  {name: '成王', en: 'King Cheng', kind: '角色', scope: '项目', forms: '2D ✓', state: 'ok', source: 'AI 写的组件 · 原创', variants: ['孩童', '少年', '哭'], refs: '上10 神09'},
  {name: '管叔', en: 'Guan Shu', kind: '角色', scope: '项目', forms: '2D ✓', state: 'ok', source: 'AI 写的组件 · 原创', refs: '上11 上12'},
  {name: '周文王', en: 'King Wen', kind: '角色', scope: '项目', forms: '2D ✓', state: 'ok', source: 'AI 写的组件 · 原创', refs: '上03'},
  {name: '纣王', en: 'King Zhou of Shang', kind: '角色', scope: '项目', forms: '—', state: 'todo', source: '待做'},
  {name: '姜太公', en: 'Jiang Ziya', kind: '角色', scope: '项目', forms: '—', state: 'todo', source: '待做'},
  {name: '农民', en: 'Farmers', kind: '角色', scope: '公共', forms: '—', state: 'todo', source: '待做'},
  {name: '伯夷叔齐', en: 'Boyi & Shuqi', kind: '角色', scope: '项目', forms: '—', state: 'todo', source: '待做'},
  {name: '金縢铜匣子', en: 'The Metal-Bound Casket', kind: '道具', scope: '项目', forms: '2D ✓ · 3D ✗', state: 'partial', source: 'AI 写的组件（BoxProp）· 原创', variants: ['关', '开', '发光'], params: '开盖程度 0–1 · 锁的位置 · 发光强度', refs: '神07'},
  {name: '利簋', en: 'Li Gui bronze', kind: '道具', scope: '项目', forms: '2D ✓', state: 'ok', source: 'AI 写的组件（Gui）· 原创重绘，文物照片仅作参考', params: '铭文高亮 · 角度', refs: '上07 A3'},
  {name: '竹简', en: 'Bamboo slips', kind: '道具', scope: '公共', forms: '2D ✓ · 3D ✓', state: 'ok', source: 'AI 写的组件 · 原创'},
  {name: '鼎', en: 'Ding cauldron', kind: '道具', scope: '公共', forms: '—', state: 'todo', source: '待做'},
  {name: '桐叶', en: 'Paulownia leaf', kind: '道具', scope: '项目', forms: '—', state: 'todo', source: '待做'},
  {name: '群聊界面', en: 'Group chat UI', kind: '道具', scope: '项目', forms: '—', state: 'todo', source: '待做（本系列的核心比喻）'},
  {name: '牧野战场', en: 'Battle of Muye', kind: '场景', scope: '项目', forms: '3D ✓', state: 'ok', source: 'AI 写的 3D 场景（MuyeBattle）', params: '目标点：周军前排 · 倒戈处 · 鹿台'},
  {name: '竹简井', en: 'Slip well', kind: '场景', scope: '项目', forms: '3D ✓', state: 'ok', source: 'AI 写的 3D 场景（SlipWell）'},
  {name: '王都夜景', en: 'Royal capital at night', kind: '场景', scope: '项目', forms: '3D ✓', state: 'ok', source: 'AI 写的 3D 场景（WangduNight）'},
  {name: '挖掘现场', en: 'Excavation', kind: '场景', scope: '公共', forms: '2D ✓', state: 'ok', source: 'AI 写的组件（Dig）'},
  {name: '地图', en: 'Map of Zhou', kind: '地图', scope: '项目', forms: '2D ✓', state: 'ok', source: 'geo/places.json + 组件', params: '时期 · 高亮地区 · 箭头'},
  {name: '周橙 / 商金黑', en: 'Faction colours', kind: '符号', scope: '项目', forms: '色板', state: 'ok', source: '视觉规范'},
  {name: '可信度印章', en: 'Credibility stamp', kind: '符号', scope: '公共', forms: '2D ✓', state: 'ok', source: '组件（stamp）', variants: ['实证', '史载', '传说', '争议']},
  {name: '悬念问号卡', en: 'Question card', kind: '符号', scope: '公共', forms: 'HUD ✓', state: 'ok', source: '组件（HUD）'},
  {name: '倒叙发黄', en: 'Flashback grade', kind: '符号', scope: '公共', forms: '滤镜', state: 'todo', source: '待做'},
  {name: '揭示俯冲', en: 'Reveal & dive', kind: '运镜', scope: '公共', forms: '3D', state: 'ok', source: '来自牧野战场的机位', params: '开场位置 · 俯瞰高度 · 焦点 · 各段时长 · 冲击时刻'},
  {name: '推近 / 拉远', en: 'Dolly in / out', kind: '运镜', scope: '公共', forms: '2D · 3D', state: 'ok', source: '模板', params: '目标 · 起止距离 · 曲线'},
  {name: '环绕', en: 'Orbit', kind: '运镜', scope: '公共', forms: '3D', state: 'todo', source: '待做', params: '目标 · 角度 · 高度 · 方向'},
  {name: '跟随', en: 'Follow', kind: '运镜', scope: '公共', forms: '3D', state: 'todo', source: '待做', params: '跟谁 · 前/后/侧 · 距离'},
  {name: '冲击震动', en: 'Impact shake', kind: '运镜', scope: '公共', forms: '2D · 3D', state: 'ok', source: '模板', params: '时刻 · 强度 · 时长'},
  {name: 'the_mountain 配乐', en: 'BGM', kind: '声音', scope: '公共', forms: 'mp3', state: 'ok', source: 'Pixabay 授权'},
];

export const CAMERA_TEMPLATES = ['定场', '推近', '拉远', '环绕', '跟随', '升起揭示', '俯冲', '揭示俯冲', '横移'];
