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
  config.js                  头像服务地址与上传口令（留空=仅本机）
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

## 权限模型

| 能力 | 普通选手 | 管理员 |
|---|---|---|
| 浏览首页 / 榜单 / 赛程 / 选手 / 队伍 | ✅ | ✅ |
| 首次登录自己的选手 ID | ✅ 直接登录 | 🔑 需管理员口令 |
| **同一台设备换账号** | 🔑 需管理员口令 | 🔑 需管理员口令 |
| 录入 / 修改赛果、新建 / 删除赛事、导入赛事 | ❌ | ✅ |
| 上传头像 | ✅ | ✅ |

- **本机绑定**：首次登录免密，之后这台设备就绑定该 ID；退出登录不解除绑定，想换成别的 ID 必须输管理员口令。同账号重新登录不受影响。
- 管理员账号固定为 **伊吹萃香**、**知弦** 两个 ID（`miniprogram/utils/auth.js` 的 `ADMIN_NAMES`）。
- 口令不落明文：代码里只保存 `sha256(盐 + 口令)` 的摘要，校验用纯 JS 实现的 SHA-256（`utils/hash.js`）。
- 权限校验在客户端（录入页 `onLoad` 拦截 + 写操作前二次校验）。**这是防误操作，不是防破解**——小程序包可被反编译，真要强管控需要把录入放到服务端并校验微信身份。
- 管理权限与登录态同生命周期：切号或退出即失效；重启小程序仍有效（登录态本身会保留）。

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

## 数据热更新（不发版更新数据）

数据可以放在自己的服务器上，小程序启动时拉取，失败回落代码包内数据。服务端提供「选手账号 + 比赛」模型，浏览器后台 `https://你的域名/admin` 可直接建选手、建比赛、加人、录成绩。

见 [docs/数据热更新.md](docs/数据热更新.md)。

## 上传体验版（CI）

需要小程序后台「开发管理 → 开发设置 → 小程序代码上传」生成的密钥（**不要提交进仓库**）：

```powershell
$env:MINIPROGRAM_KEY='C:\path\private.wx72f19f5e0d52b35b.key'
node tools/upload.js 1.2.2 "本次改动说明"          # --dry-run 可先看命令
```

上传成功后到后台「版本管理」把该版本设为体验版。首次使用需在后台放行当前出口 IP。

## 已知限制

- 选手 ID 登录态是**本机存储**（`wx.setStorageSync`），换设备需要重新输入一次 ID。
- 头像有两种模式，由 [miniprogram/config.js](miniprogram/config.js) 的 `API_BASE` 决定：
  - **留空（默认）**：只存在本机，换设备/清缓存会丢，别人看不到；
  - **填了服务器地址**：上传到自己的服务器，全联赛可见、跨设备同步，见 [server/README.md](server/README.md)。
- 若配置了头像服务，上线前必须在微信后台《用户隐私保护指引》里声明「头像」并说明上传至自有服务器。

## 头像服务（可选）

`server/` 是一个零依赖 Node.js 服务，部署在你自己的服务器上，处理上传与展示：

```bash
node tools/test-avatar-api.js      # 服务端测试
node tools/test-avatar-client.js   # 端到端测试（小程序代码 + 真实服务）
```

部署要求：HTTPS + 已备案域名 + 小程序后台配置 `request`/`uploadFile` 白名单。详见 [server/README.md](server/README.md)。

