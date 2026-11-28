# L.LEAGUE 赛事中心（微信小程序）

面向 L.LEAGUE 半庄联赛的选手数据查询小程序：查赛程、查战报、查队伍与个人战绩。

> 当前状态：**数据层与工程骨架已完成，前端 5 个页面待实现**。施工图见 [HANDOFF.md](HANDOFF.md)。

## 目录

```
project.config.json          微信开发者工具项目配置（miniprogramRoot = miniprogram/）
miniprogram/
  app.js / app.json / app.wxss / sitemap.json
  data/league.js             数据源（由 tools/gen-data.js 生成，勿手改）
  utils/                     统计层（待实现）
  pages/                     index / ranking / schedule / team / player（待实现）
data/
  league.backup.json         原始数据备份
  league.clean.json          清洗版数据（通用 JSON）
docs/
  对账基准.md                 全量排名，UI 数字以此为准
tools/
  gen-data.js                备份 JSON → miniprogram/data/league.js
  export-handoff.js          备份 JSON → 清洗版 + 对账基准
HANDOFF.md                   交接文档：数据口径 / 页面规划 / 上线清单
```

## 数据口径速记

- `records`：一行 = 某选手某半庄的 `pt`（点数增减，1 位小数）
- 同一 `half` 的 4 条记录按 `pt` 降序 = 1~4 位
- `half` 是赛季全局半庄序号（1~84），不是“当天第几局”
- 违规扣分已计入 `pt`，`notes` 仅为说明，不可二次扣除
- 当前已录入 26/84 半庄

## 更新数据

```powershell
node tools/gen-data.js "D:\path\to\新备份.json"
node tools/export-handoff.js
```

## 用开发者工具打开

1. 导入本仓库根目录（`project.config.json` 所在层）
2. 把 `project.config.json` 里的 `appid` 换成自己的小程序 AppID
3. 页面实现完成后即可预览/上传
