# 头像服务（部署到自己的服务器）

零依赖 Node.js 服务：接收小程序上传的头像、落地成文件、对外提供 `选手名 → 图片 URL` 的映射。

## 一、先说三个硬性前提

| 要求 | 说明 |
|---|---|
| **HTTPS** | 小程序只能请求 `https://`，自签证书不行（必须受信任证书，如 Let's Encrypt） |
| **已备案域名** | 小程序「服务器域名」只接受已备案域名，**不能填 IP** |
| **域名白名单** | 微信公众平台 → 开发管理 → 开发设置 → 服务器域名：`request 合法域名` 和 `uploadFile 合法域名` 都填你的域名，例如 `https://league.example.com`（每月可改 5 次） |

> 图片展示不需要配白名单（`<image src="https://...">` 不受限制），但上传和拉取映射要走 `wx.request` / `wx.uploadFile`，所以必须配。

## 二、部署（3 分钟）

```bash
# 1. 把 server/ 拷到服务器，例如 /opt/laoyu-avatar
cd /opt/laoyu-avatar

# 2. 直接跑（先手动验证）
UPLOAD_TOKEN='换成你自己的随机串' \
PUBLIC_BASE='https://league.example.com' \
PORT=8787 \
node index.js
```

看到 `listening on 8787` 就成功。数据落在 `server/data/avatars/`。

### 用 systemd 常驻（推荐）

```ini
# /etc/systemd/system/laoyu-avatar.service
[Unit]
Description=L.LEAGUE avatar service
After=network.target

[Service]
WorkingDirectory=/opt/laoyu-avatar
Environment=PORT=8787
Environment=UPLOAD_TOKEN=换成你自己的随机串
Environment=PUBLIC_BASE=https://league.example.com
ExecStart=/usr/bin/node /opt/laoyu-avatar/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload && systemctl enable --now laoyu-avatar
journalctl -u laoyu-avatar -f    # 看日志
```

## 三、Nginx 反代 + HTTPS

```nginx
server {
    listen 443 ssl http2;
    server_name league.example.com;

    ssl_certificate     /etc/letsencrypt/live/league.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/league.example.com/privkey.pem;

    # 头像体积小，但 base64 会涨 33%，留够余量
    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 30s;
    }
}
```

证书用 certbot：`certbot --nginx -d league.example.com`。

## 四、接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/avatars` | 返回 `{ok, avatars:{选手名: 图片URL}}` |
| POST | `/api/avatar` | body: `{name, token, image(base64), ext}`；返回 `{ok, url}` |
| GET | `/avatars/<file>` | 图片本体（缓存 7 天） |
| GET | `/health` | 存活检查，返回已存头像数 |

限制：选手名 1–24 字（中文/字母/数字/`.-_`），图片 ≤ 4MB，仅 jpg/png/webp（按文件头校验，不看扩展名），同名上传会覆盖并删除旧文件。

## 五、小程序端配置

编辑 [miniprogram/config.js](../miniprogram/config.js)：

```js
module.exports = {
  API_BASE: 'https://league.example.com',
  UPLOAD_TOKEN: '与服务器环境变量一致'
};
```

留空则自动退回「仅本机存储」，代码不用改。

## 六、本地联调

```bash
node tools/test-avatar-api.js      # 服务端：上传/映射/鉴权/文件校验
node tools/test-avatar-client.js   # 端到端：小程序 avatar.js + 真实服务
```

## 六、赛程数据接口（不发版更新比赛/选手/成绩）

同一个服务还提供赛程数据接口，模型是「选手账号 + 比赛」：

| 接口 | 用途 |
|---|---|
| `GET /api/league/builtin` | 小程序取数（和 `data/league.js` 同结构） |
| `GET /api/league` | 全量模型，后台页用 |
| `POST /api/players` | 新建选手账号 |
| `POST /api/tournaments` | 新建比赛（含队伍） |
| `POST /api/tournaments/:tid/teams/:teamId/players` | 选手加入队伍 |
| `POST /api/tournaments/:tid/results` | 录入半庄成绩 |

数据文件在 `LEAGUE_DATA_DIR/league.json`（默认 `server/data/`），首次部署把仓库里的 `server/data/league.json` 拷过去。写接口需要 `ADMIN_TOKEN` 口令；浏览器后台在 `https://你的域名/admin`。

详见 [docs/数据热更新.md](../docs/数据热更新.md)。

## 七、安全提示（重要）

- `UPLOAD_TOKEN` 写在小程序代码里，**能被反编译看到**，它只能挡住“随手乱传”的人，挡不住有心人。要真正防刷，得在服务端校验微信登录态：小程序 `wx.login` 拿 `code` → 服务端用 AppID/AppSecret 调 `jscode2session` 换 `openid` → 只允许名册内的选手上传。需要的话我可以加。
- `AppSecret` 只能放服务器，绝不能写进小程序。
- 建议定期备份 `server/data/avatars/`（整目录拷贝即可，含 `index.json`）。
- 如果服务器上有防火墙/安全组，只放 80/443，8787 不要对外。
