# L.LEAGUE 赛事中心（微信小程序）

面向 L.LEAGUE 半庄联赛的选手数据查询小程序：查赛程、查战报、查队伍排名，登录选手 ID 后可看个人战绩并上传自定义头像。

当前数据：**第 62/84 半庄**（截至 2026-11-27，248 条选手记录）。

## 功能

| 页面 | 说明 |
|---|---|
| 首页 `pages/index` | 联赛进度、最新战报、下一场比赛、双榜速览 |
| 榜单 `pages/ranking` | 队伍榜 / 选手榜，支持搜索与排序 |
| 赛程 `pages/schedule` | 42 个比赛日，已赛显示比分，未赛显示排期 |
| 选手 `pages/player` | 个人总分、顺位分布、逐半庄记录 |
| 队伍 `pages/team` | 队员名单与队伍战绩 |
| 我的 `pages/mine` | 选手 ID 登录、个人主页、**上传/移除头像** |
| 赛事 `pages/tournaments` | 多赛事切换 |
| 录入 `pages/match-entry` | 赛果录入 |

## 目录

```
miniprogram/
  app.js / app.json / app.wxss / sitemap.json
  data/league.js             内置赛事数据（由 tools/gen-data.js 生成，勿手改）
  utils/stats.js             统计引擎（聚合、排名、顺位）
  utils/leagueStore.js       多赛事存储（内置 + 自定义）
  utils/auth.js              选手 ID 登录
  utils/avatar.js            头像本地存取
  utils/format.js / thunder.js
  pages/                     8 个页面
data/
  league.backup.json         当前数据源（标准结构）
  league.clean.json          清洗版（含 meta 说明）
docs/
  对账基准.md                 全量排名，UI 数字以此为准
  发布指南.md                 注册 / 备案 / 上传 / 发版
tools/
  import-xlsx.py             赛事 xlsx → data/league.backup.json
  gen-data.js                备份 JSON → miniprogram/data/league.js
  export-handoff.js          备份 JSON → 清洗版 + 对账基准
  dump-xlsx.py               把 xlsx 导成 JSON 便于排查
  verify.js                  全量校验（对账 / 登录 / 页面完整性 / 语法）
HANDOFF.md                   历史交接文档（数据口径部分仍有效）
```

## 数据口径速记

- `records`：一行 = 某选手某半庄的 `pt`（点数增减，1 位小数）
- `rank`：录入的顺位，**允许并列**（如第 57 半庄两人同为 3 位）；为 0 时按 `pt` 降序推导
- `half` 是赛季全局半庄序号（1~84），不是“当天第几局”
- 违规扣分已计入 `pt`，`notes` 仅为说明，不可二次扣除
- 队伍总分 = 该队选手 `pt` 之和

## 更新数据

**从赛事表格更新（推荐）**：拿到「L.league 选手个人榜单」xlsx 后

```powershell
python tools/import-xlsx.py "赛事表格.xlsx"
node tools/gen-data.js data/league.backup.json
node tools/export-handoff.js
node tools/verify.js
```

**从备份 JSON 更新**：

```powershell
node tools/gen-data.js "D:\path\to\新备份.json"
node tools/export-handoff.js
node tools/verify.js
```

看到 `ALL VERIFICATION CHECKS PASSED` 才算数据正确。

## 本地预览

1. 导入本仓库根目录（`project.config.json` 所在层）
2. 把 `project.config.json` 里的 `appid` 换成自己的小程序 AppID
3. 上线流程见 [docs/发布指南.md](docs/发布指南.md)

## 已知限制

- 登录与头像都是**本机本地存储**（`wx.setStorageSync` + 用户目录文件），换设备/清缓存会丢失，其他用户看不到你的头像。要跨设备共享需接云开发存储或自建后端。
