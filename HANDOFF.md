# L.LEAGUE 赛事中心 · 交接文档

> **2026-11-28 更新**：前端已由 v1.0.4 实现（8 个页面），数据已推进到 **第 62/84 半庄（248 条记录，截至 2026-11-27）**，并新增「登录后上传头像」。
> 本文档 §2 的数据口径仍然有效；§3 页面规划、§6「页面未写」等描述已过时，最新状态见 [README.md](README.md) 与 [docs/发布指南.md](docs/发布指南.md)。

> 交接时间：2026-11-28　|　数据截至：2026-11-09（第 26 半庄）
> 上游：`https://l-league-match-center.kk597387.chatgpt.site/`（原站点，Cloudflare 保护，无法直接抓取，故改用备份 JSON）
> 本仓库现状：**数据层已完成，前端页面未开始**。前端实现交给接手的 AI/开发者，本文档即为施工图。

---

## 0. 一页速览

| 项 | 状态 |
|---|---|
| 原始数据备份 | ✅ 已进入仓库 `data/league.backup.json`（自包含，不再依赖 `N:\Download`） |
| 清洗后数据 | ✅ `data/league.clean.json`（JSON，通用）/ `miniprogram/data/league.js`（小程序可直接 require） |
| 统计口径与对账基准 | ✅ `docs/对账基准.md`，8 支队伍 + 36 名选手全量数字 |
| 小程序骨架 | ✅ `project.config.json` + `app.js` / `app.json` / `sitemap.json` |
| 页面（5 个） | ❌ **未写**，`miniprogram/pages/` 目录为空 |
| 统计工具 `utils/stats.js` | ❌ 未写，接口设计见 §5.3 |
| 视觉样式 `app.wxss` | ❌ 未写，设计规范见 §4 |
| 备案 / 类目 / AppID | ⛔ 需要你本人操作，见 §8 |

⚠️ **现在直接导入开发者工具会报错**：`app.json` 已声明 5 个页面，但对应的 `.js/.json/.wxml/.wxss` 都还不存在。建完页面即可正常运行（详见 §6）。

---

## 1. 项目目标

做一个微信小程序，让**选手查自己的战绩、观众查队伍和联赛排名**。范围只做「查询与展示」，不做报名、支付、直播、社区。

成功标准（MVP）：
- 打开小程序 3 秒内看到最新战报和排名；
- 搜到一个选手名字，能看到他的总分、场均、顺位分布、逐半庄记录；
- 点一个队伍，能看到队员名单和该队每半庄战绩。

---

## 2. 数据（最重要，先读这节）

### 2.1 文件位置

| 路径 | 说明 |
|---|---|
| `data/league.backup.json` | 原始备份，27.3 KB，**不要手改**，作为溯源 |
| `data/league.clean.json` | 清洗版，带 `meta` 说明，跨语言可用（27.6 KB） |
| `miniprogram/data/league.js` | 由清洗版生成的 JS 模块，15.3 KB，小程序 `require` 直接用 |
| `docs/对账基准.md` | 由脚本算出的全量排名，**UI 数字必须与它一致** |
| `tools/gen-data.js` | 备份 JSON → `miniprogram/data/league.js` |
| `tools/export-handoff.js` | 备份 JSON → 清洗版 + 对账基准 |

### 2.2 数据结构

顶层 7 个键：`teams` / `players` / `records` / `schedule` / `previews` / `notes` / `phase`。

**teams（8 条）**
| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `A`~`H`，全局唯一，其他表都用它关联 |
| `name` | string | 队名，如 `动物园`、`立直一发放铳` |

**players（36 条）**
| 字段 | 类型 | 说明 |
|---|---|---|
| `name` | string | 选手名，**同时是主键**（无独立 id；如遇重名需人工加区分） |
| `team` | string | 所属队伍 id |

**records（104 条）—— 核心表，一个选手一个半庄一条**
| 字段 | 类型 | 说明 |
|---|---|---|
| `date` | string | `YYYY-MM-DD` |
| `half` | number | **赛季全局半庄序号**（1~84），不是“当天第几局” |
| `team` | string | 队伍 id |
| `player` | string | 选手名 |
| `pt` | number | **本半庄点数增减**（不是最终点数），保留 1 位小数 |
| `stage` | string | `regular` / `semi` / `final` |

**schedule（42 条）—— 一个比赛日一条**
| 字段 | 类型 | 说明 |
|---|---|---|
| `date` / `time` | string | 日期；开赛时间，多数为空字符串 |
| `teams` | string[] | 当天 4 支队伍 id |
| `halves` | number[] | 当天打哪两个半庄，如 `[1,2]`、`[83,84]` |
| `stage` | string | 同上 |

**previews（2 条）—— 赛前预告**
| 字段 | 说明 |
|---|---|
| `date` / `time` / `stage` | 同上 |
| `players` | 4 名选手名（对阵阵容） |
| `theme` | 前端主题标记（原站遗留，当前均为 `forest`，可忽略） |

**notes（对象）—— 违规/异常说明**
- 键有两种形态：`2026-10-30` 与 `regular:2026-10-30`（带阶段前缀的更精确，**优先取后者**）
- 值是一句话说明，空字符串表示无内容
- 现有 2 条实质内容：
  - `2026-10-30`：第 5 半庄 boom 违规 −10 PT，已计入原始分数
  - `2026-11-01`：第 10 半庄额外 −20 PT，已包含

**phase（对象）—— 赛季阶段控制**
```json
{ "active": "regular", "closed": { "regular": false, "semi": false, "final": false }, "qualified": {} }
```
`active` 决定顶部显示“常规赛/半决赛/决赛”；`closed` 预留；`qualified` 预留晋级名单。

### 2.3 五条必须遵守的统计口径

1. **`half` 是全局序号**：第 5 半庄可能发生在 10-30 当天，但序号不等于“当天第 5 局”。展示时用 `日期 + 第 N 半庄`。
2. **顺位由 `pt` 推导**：同一 `half` 的 4 条记录按 `pt` 降序即 1/2/3/4 位。数据里没有顺位字段，不要另造。
3. **`pt` 是增减值，不是终点分**：四人合计应等于 0；只有第 5、10 半庄为 −10、−20（违规扣分，已在 `pt` 内）。
4. **违规扣分不要二次扣除**：`notes` 只是解释文案，数字已经含在 `pt` 里。
5. **赛程与战绩靠 `schedule.halves ∩ records.half` 关联**：某天的 `halves` 若在 `records` 里没有对应 `half`，即为“未开赛/未录入”。

**汇总公式（已与对账基准对齐）**
```
选手总分 = Σ pt
选手场均 = 总分 / 半庄数
一位率   = 一位次数 / 半庄数
队伍总分 = Σ 该队所有选手的 pt      ← 注意：不是胜场数、不是平均
队伍场均 = 队伍总分 / 该队半庄总数
```

### 2.4 数据现状（快照，务必记住这点）

- 已录入 **26 / 84** 个半庄，覆盖 10-28 ~ 11-09，全部为 `regular`（常规赛）。
- 今天是 **11-28**，数据**落后约 19 天**（第 27 半庄起缺失）。上线前需要用最新备份再跑一次 `tools/gen-data.js`。
- `previews` 的 2 条（11-09、11-10）**都已过期**：11-09 已完赛，11-10 无记录。首页“即将开赛”若无有效预告，应降级为“下一比赛日 + 四支队伍”，不要显示空卡片。
- 赛程 42 天 × 2 半庄 = 84，与半庄总数吻合，说明赛制是「每天 2 个半庄、4 队各出 1 人」。

### 2.5 校验结果

| 检查 | 结果 |
|---|---|
| 半庄总数 | 26 |
| 每半庄人数 | 恒为 4 |
| 半庄内队伍是否互不相同 | ✅ 是 |
| pt 合计非零的半庄 | 第 5（−10.0）、第 10（−20.0），均因违规扣分，符合预期 |
| 记录总数 | 104 = 26 × 4 |
| 赛程覆盖 | 42 天 / 84 半庄 |

**队伍榜（UI 必须与之一致）**

| # | 队伍 | 总分 | 半庄 | 场均 | 队员 |
|---|---|---|---|---|---|
| 1 | 咸鱼难吃 (E) | 299.8 | 14 | 21.4 | 4 |
| 2 | 吃一好难 (C) | 231.0 | 14 | 16.5 | 4 |
| 3 | 无筋A死加精准点读 (H) | 89.4 | 12 | 7.5 | 5 |
| 4 | 动物园 (A) | 46.6 | 12 | 3.9 | 5 |
| 5 | 随便玩玩 (G) | −98.2 | 12 | −8.2 | 5 |
| 6 | 猪死你 (D) | −156.1 | 14 | −11.1 | 4 |
| 7 | 叠词词 (B) | −174.6 | 12 | −14.5 | 5 |
| 8 | 立直一发放铳 (F) | −267.9 | 14 | −19.1 | 4 |

选手榜前 5：十一 133.3（5 半庄）、知弦 105.0（3）、伊吹萃香 94.6（5）、阿森纳 92.9（2）、yuruko13 87.8（4）。**全量 36 人见 `docs/对账基准.md`。**

---

## 3. 页面规划

### 3.1 信息架构

```
TabBar
├── 首页 index        概览：进度 / 最新战报 / 即将开赛 / 双榜速览
├── 榜单 ranking      队伍榜 ⇄ 选手榜，支持搜索
└── 赛程 schedule     42 个比赛日，按日期倒序，未赛置顶
详情页（navigateTo）
├── 队伍 team?id=A
└── 选手 player?name=xxx
```

### 3.2 首页 `pages/index/index`

| 区块 | 内容 | 交互 |
|---|---|---|
| Hero | `L.LEAGUE` + 阶段（常规赛）+ 进度条 `26/84 半庄` | — |
| 数据条 | 8 支队伍 / 36 名选手 / 26 个半庄 | — |
| 最新战报 | 最近 1~2 个半庄，每行：名次徽章、选手、队名、`+64.2` | 点行 → 选手页 |
| 即将开赛 | 若有有效 preview 则显示日期/时间/4 名选手；否则显示下一比赛日 4 队 | — |
| 双榜速览 | 队伍前三 + 选手前三（两列） | 点 → 详情页；“更多” → 榜单 Tab |

### 3.3 榜单 `pages/ranking/ranking`

- 顶部切换：**队伍 / 选手**（分段控件）。
- 队伍榜行：排名、队名、总分（主）、半庄数 · 场均（次）。点 → 队伍页。
- 选手榜行：排名、选手名、队名、总分（主）、半庄 · 场均 · 一位率（次）。点 → 选手页。
- 选手榜支持排序切换：**总积分 / 场均 / 一位率**（切换后重新排名，序号连续）。
- 顶部搜索框：按选手名模糊过滤（仅选手模式显示），无结果显示空状态文案。
- 前三名用金/银/铜徽章。

### 3.4 赛程 `pages/schedule/schedule`

- 42 个比赛日，默认**倒序**（最近日期在前）；顶部可一键“跳到最新”。
- 每个比赛日一张卡：`11/09 周日` + 四队名 +（时间，若有）。
- 卡内两个半庄分组：
  - 已录入：`第 25 半庄` + 4 行（名次、选手、队名、pt）。
  - 未录入：`第 27 半庄 · 未开赛`（灰态，不显示分数）。
- 点选手行 → 选手页；点队名 → 队伍页。
- 有 `notes` 的日期在卡片右上角显示「⚠ 备注」，点击弹 `wx.showModal` 显示说明。

### 3.5 队伍详情 `pages/team/team?id=A`

| 区块 | 内容 |
|---|---|
| 头部 | 队名、排名 `#1`、总分、半庄数、场均 |
| 队员 | 按队内总分降序，行显示：选手名、半庄数、总分、场均；点 → 选手页 |
| 近期战绩 | 该队最近 6 个半庄：日期、名次、出场选手、pt |

### 3.6 选手详情 `pages/player/player?name=知弦`

| 区块 | 内容 |
|---|---|
| 头部 | 选手名、所属队伍（点击跳队伍页）、全局排名 `#2` |
| 指标 | 总分、半庄数、场均、一位率、连对率（前二比例）、最高/最低单场 |
| 顺位分布 | 1/2/3/4 位四条横条 + 次数 + 百分比 |
| 逐半庄记录 | 倒序，行：日期、第 N 半庄、名次、pt；展开/副行显示同场 3 名对手与 pt |

> 路由参数含中文（选手名）必须 `encodeURIComponent`，接收端 `decodeURIComponent`。

### 3.7 v1 明确不做

登录/绑定 openid、云开发后台、图表库、队伍队标图片、历史赛季切换、评论互动、分享海报。

---

## 4. 视觉规范

整体基调：**深绿（麻将桌）+ 米白卡片 + 金/银/铜名次**，信息密度偏高、数字等宽对齐。

| 用途 | 值 |
|---|---|
| 主色（导航/hero） | `#0B3D2E` → `#0E6B4B` 渐变 |
| 强调色 / 正收益 | `#0B6E4F` |
| 负收益 | `#C0392B` |
| 金色（第 1 名） | `#B8891F`（底 `#FBF0D2`） |
| 页面底色 | `#F2F4F2` |
| 卡片 | `#FFFFFF`，圆角 `24rpx`，阴影 `0 4rpx 20rpx rgba(11,61,46,.05)` |
| 正文 / 次要文字 | `#16211D` / `#8A9490` |
| 分割线 | `#EDF1EE` |

排版：基准 28rpx；标题 44~52rpx（700）；数字用 `font-variant-numeric: tabular-nums`；pt 一律带符号（`+64.2` / `−20.6`），保留 1 位小数。
TabBar 用纯文字（不配图标），`color #8A9490 / selectedColor #0B6E4F`。

---

## 5. 工程约定

### 5.1 技术栈
- **原生微信小程序**（不引入 Taro / uni-app / npm 包），保证 2 小时内可跑通、审核零风险。
- 数据量只有 104 条记录，**同步 `require` 即可**，不需要网络请求、不需要 loading 态。
- 后续若接云开发，只替换 `utils/stats.js` 的数据来源，页面不用动。

### 5.2 目录结构（`app.json` 已按此声明）
```
project.config.json          # miniprogramRoot = miniprogram/
miniprogram/
├── app.js / app.json / app.wxss / sitemap.json
├── data/league.js           # 数据源（勿手改）
├── utils/stats.js           # 统计层（待写）
├── utils/format.js          # 数字/日期格式化（待写，可选）
└── pages/
    ├── index/  ranking/  schedule/      # tabBar 页
    └── team/   player/                  # 详情页
```
每个页面 4 件套：`.js` `.json` `.wxml` `.wxss`；`.json` 里至少 `{"usingComponents": {}}`。

### 5.3 统计层接口（建议签名，`utils/stats.js`）

```js
const L = require('../data/league.js');
// build() 内部缓存一次，返回：
// { stageName, progress:{done,total,pct}, summary:{teams,players,halves},
//   teams:[{id,name,rank,total,totalText,avg,n,first,members,history}],
//   players:[{name,team,teamName,rank,total,totalText,avg,avgText,n,
//             ranks:[c1,c2,c3,c4],first,firstRate,top2,top2Rate,best,worst,history}],
//   halves:[{half,date,dateLabel,rows:[{player,team,teamName,rank,pt,ptText,up}]}],
//   days:[{date,dateLabel,weekday,time,teams,halves:[...],done,allDone}],
//   previews:[{dateLabel,time,players:[{name,teamName}]}],
//   getPlayer(name), getTeam(id), noteFor(date, stage) }
```
不要把这些计算放进 WXML：小程序模板不支持函数调用，所有派生字段在 JS 里算好。

### 5.4 兼容性注意
- `new Date('2026-11-09')` 在老 iOS 上有坑 → 用 `new Date(y, m-1, d)` 手动解析。
- 避免 `Object.values` / `Array.prototype.flat`，用 `Object.keys(...).map()` 代替。
- 数字格式化统一走 `fmtPt()`，不要在各页面分散写。

---

## 6. 仓库现状

| 文件 | 状态 |
|---|---|
| `project.config.json` | ✅ `appid` 目前是 `touristappid`，接入时改成真实 AppID |
| `miniprogram/app.js` | ✅ 空壳 + globalData |
| `miniprogram/app.json` | ✅ 已声明 5 页 + 3 tab（**页面文件缺失**） |
| `miniprogram/app.wxss` | ❌ 待写（放公共样式） |
| `miniprogram/sitemap.json` | ✅ 全量允许收录 |
| `miniprogram/data/league.js` | ✅ 已生成并验证可 `require` |
| `miniprogram/pages/*` | ❌ **5 个页面全部未写** |

**导入报错的处理**：
- 方案 A（推荐）：先把 5 个页面建出来再导入；
- 方案 B：临时把 `app.json` 的 `pages` 和 `tabBar` 改成只留 `pages/index/index`，边写边加，写完恢复。

---

## 7. 数据更新 SOP

拿到**新的**完整备份 JSON 后：

```powershell
node tools/gen-data.js "D:\path\to\新备份.json"
node tools/export-handoff.js      # 重新生成对账基准
```

- 第一条命令会重写 `miniprogram/data/league.js`；
- 第二条会重写 `data/league.clean.json` 与 `docs/对账基准.md`；
- 然后对照 `docs/对账基准.md` 检查 UI 数字；
- 若新增了 `stage`（`semi`/`final`）或改了 `phase.active`，确认首页阶段标签、赛程分组的展示逻辑。

注意事项：
- 备份里的 `pt` 已是最终值（含违规扣分），**不要重新计算或校正**；
- 若出现同一 `half` 有 5 条记录、或同队两人同桌，说明数据源异常，先人工核对。

---

## 8. 上线清单（需要你本人操作）

| 步骤 | 说明 |
|---|---|
| 1. 注册小程序 | [mp.weixin.qq.com](https://mp.weixin.qq.com/)，个人主体即可（无需营业执照） |
| 2. 填 AppID | 写进 `project.config.json` 的 `appid` |
| 3. 选类目 | 「工具 → 信息查询」（个人主体可选），描述：提供本联赛赛程、比分、队伍与选手数据查询，不含新闻采编与直播 |
| 4. 提交备案 | 后台首页【去备案】→ 平台初审 1~2 天 → 12381 短信核验（24h 内）→ 通管局 1~20 工作日。**这一步最慢，越早提交越好** |
| 5. 隐私指引 | 后台《小程序用户隐私保护指引》，若只做只读查询、不收手机号/位置，声明面很小 |
| 6. 提审 | 上传体验版 → 提交审核（1~3 天）；页面不能有空白、测试数据、“敬请期待” |
| 7. 发布 | 审核通过后发布；配好 `onShareAppMessage` 便于群内传播 |

详细流程参考官方：[小程序备案操作指引](https://developers.weixin.qq.com/miniprogram/product/record/record_guidelines)、[开放的服务类目](https://developers.weixin.qq.com/miniprogram/product/material/)。

---

## 9. 接手指令（可直接粘贴给实现方 AI）

```
你在做「L.LEAGUE 赛事中心」微信小程序，原生小程序，不用 Taro/uni-app/npm 包。
工程根目录：N:\ChiakiFile\QQ\LaoyuL（project.config.json 在根，miniprogramRoot = miniprogram/）。

先读：HANDOFF.md（施工图）、docs/对账基准.md（数字基准）、miniprogram/data/league.js（数据源）。

数据源 league.js 导出 {teams, players, records, schedule, previews, notes, phase}：
- records 每条 = 某选手某半庄的 pt（点数增减，1 位小数），同 half 4 条按 pt 降序即 1~4 位；
- half 是赛季全局序号 1~84，不是当天第几局；
- 违规扣分已含在 pt 内，notes 只是说明，不要二次扣分；
- 当前 26/84 半庄已录入。

要交付：
1. utils/stats.js：按 HANDOFF.md §5.3 的接口做聚合与格式化，内部缓存；
2. app.wxss：按 §4 的配色与卡片规范写公共样式；
3. 5 个页面：index / ranking / schedule / team / player，路由与区块严格按 §3；
4. 所有数字必须与 docs/对账基准.md 一致（队伍榜第 1 咸鱼难吃 299.8，选手第 1 十一 133.3）。

约束：
- WXML 内不做运算，派生字段在 JS 里算好；中文参数 encodeURIComponent；
- 日期手动解析 new Date(y, m-1, d)；不要用 Object.values；
- 不写网络请求，直接 require 数据；
- 空状态、未开赛、无预告都要有降级文案。
```

---

## 10. 待确认

1. **队伍积分口径**：现在是「Σ 队员 pt」。若联赛实际用「顺位点/胜场」计分，队伍榜要改，选手榜不受影响。
2. **选手是否可能中途换队**：`players.team` 是一对一映射，若会换队需改成按 `records.team` 统计。
3. **数据更新频率**：谁在赛后更新、多久一次？决定要不要做简易后台（目前只能改 JSON 再发版）。
4. **`previews` 用途**：现仅 2 条且已过期，是否需要「赛前预告」功能，还是直接砍掉。
5. **历史赛季**：是否需要保留往季数据（当前数据结构只支持单赛季，`stage` 可复用，赛季维度需另加）。
