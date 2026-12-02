/**
 * L.LEAGUE 头像服务 · 零依赖 Node.js
 *
 * 接口：
 *   GET  /api/avatars           → { ok, avatars: { 选手名: 'https://.../avatars/xxx.jpg' } }
 *   POST /api/avatar            → { name, token, image(base64), ext } → { ok, url }
 *   GET  /avatars/<文件名>       → 图片本体
 *   GET  /health                → ok
 *
 * 环境变量：
 *   PORT          监听端口，默认 8787
 *   UPLOAD_TOKEN  上传口令，必须改掉默认值
 *   PUBLIC_BASE   对外访问前缀，如 https://league.example.com（用于拼图片 URL）
 *   DATA_DIR      数据目录，默认 ./data
 *
 * 启动：UPLOAD_TOKEN=xxx PUBLIC_BASE=https://your.domain node server/index.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const league = require('./league.js');

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.UPLOAD_TOKEN || '';
const PUBLIC_BASE = String(process.env.PUBLIC_BASE || '').replace(/\/+$/, '');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const INDEX_FILE = path.join(AVATAR_DIR, 'index.json');

const MAX_BODY = 6 * 1024 * 1024; // base64 解码前上限
const MAX_IMAGE = 4 * 1024 * 1024;
const NAME_RE = /^[\w\u4e00-\u9fa5.\-]{1,24}$/;

fs.mkdirSync(AVATAR_DIR, { recursive: true });

function log() {
  const args = Array.prototype.slice.call(arguments);
  console.log('[avatar]', new Date().toISOString(), ...args);
}

function readIndex() {
  try {
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')) || {};
  } catch (e) {
    return {};
  }
}

function writeIndex(map) {
  const tmp = INDEX_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(map, null, 1), 'utf8');
  fs.renameSync(tmp, INDEX_FILE);
}

function publicUrl(file) {
  return (PUBLIC_BASE || '') + '/avatars/' + file;
}

function avatarsPayload() {
  const index = readIndex();
  const out = {};
  Object.keys(index).forEach((name) => {
    const item = index[name];
    if (item && item.file) out[name] = publicUrl(item.file);
  });
  return out;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function detectImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store'
  });
  res.end(body);
}

function readBody(req, cb) {
  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) {
      cb(new Error('body too large'));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => cb(null, Buffer.concat(chunks)));
  req.on('error', (err) => cb(err));
}

function handleGetAvatars(res) {
  sendJson(res, 200, { ok: true, avatars: avatarsPayload(), updatedAt: Date.now() });
}

function handlePostAvatar(req, res) {
  readBody(req, (err, buf) => {
    if (err) {
      sendJson(res, 413, { ok: false, message: '请求体过大' });
      return;
    }

    let body;
    try {
      body = JSON.parse(buf.toString('utf8'));
    } catch (e) {
      sendJson(res, 400, { ok: false, message: 'JSON 解析失败' });
      return;
    }

    if (!TOKEN) {
      sendJson(res, 500, { ok: false, message: '服务端未配置 UPLOAD_TOKEN' });
      return;
    }
    if (!safeEqual(body.token || '', TOKEN)) {
      sendJson(res, 401, { ok: false, message: '上传口令错误' });
      return;
    }

    const name = String(body.name || '').trim();
    if (!NAME_RE.test(name)) {
      sendJson(res, 400, { ok: false, message: '选手名不合法' });
      return;
    }

    const b64 = String(body.image || '').replace(/^data:[^;]+;base64,/, '');
    if (!b64) {
      sendJson(res, 400, { ok: false, message: '缺少图片数据' });
      return;
    }

    let image;
    try {
      image = Buffer.from(b64, 'base64');
    } catch (e) {
      sendJson(res, 400, { ok: false, message: '图片解码失败' });
      return;
    }
    if (!image.length) {
      sendJson(res, 400, { ok: false, message: '图片为空' });
      return;
    }
    if (image.length > MAX_IMAGE) {
      sendJson(res, 413, { ok: false, message: '图片超过 4MB' });
      return;
    }

    const kind = detectImage(image);
    if (!kind) {
      sendJson(res, 415, { ok: false, message: '只支持 jpg / png / webp' });
      return;
    }

    // 文件名用选手名的 hash，避免中文/特殊字符落到文件系统上
    const slug = crypto.createHash('sha1').update(name).digest('hex').slice(0, 16);
    const file = slug + '-' + Date.now() + '.' + kind.ext;
    const full = path.join(AVATAR_DIR, file);

    try {
      fs.writeFileSync(full, image);
    } catch (e) {
      log('write failed', e.message);
      sendJson(res, 500, { ok: false, message: '写入失败' });
      return;
    }

    const index = readIndex();
    const old = index[name];
    index[name] = { file: file, ext: kind.ext, size: image.length, at: new Date().toISOString() };
    try {
      writeIndex(index);
    } catch (e) {
      log('index write failed', e.message);
      sendJson(res, 500, { ok: false, message: '索引写入失败' });
      return;
    }

    // 清理旧文件（保留最近 2 个版本，防 CDN/缓存 404）
    if (old && old.file && old.file !== file) {
      try {
        fs.unlinkSync(path.join(AVATAR_DIR, old.file));
      } catch (e) {}
    }

    log('saved', name, kind.ext, image.length + 'B');
    sendJson(res, 200, { ok: true, url: publicUrl(file), size: image.length });
  });
}

function serveStatic(req, res, urlPath) {
  const file = path.basename(urlPath.split('?')[0]);
  if (!/^[a-f0-9]{16}-\d+\.(jpg|png|webp)$/.test(file)) {
    sendJson(res, 404, { ok: false, message: 'not found' });
    return;
  }
  const full = path.join(AVATAR_DIR, file);
  fs.stat(full, (err, stat) => {
    if (err || !stat.isFile()) {
      sendJson(res, 404, { ok: false, message: 'not found' });
      return;
    }
    const ext = path.extname(file).slice(1);
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    res.writeHead(200, {
      'content-type': mime,
      'content-length': stat.size,
      'cache-control': 'public, max-age=604800'
    });
    fs.createReadStream(full).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = req.url || '/';

  // 小程序不走浏览器同源策略，这里加 CORS 只为方便用浏览器/Postman 调试
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type');
  res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // 赛程数据接口（选手账号 / 比赛 / 成绩）
  const isLeagueRoute = urlPath.indexOf('/api/league') === 0 ||
    urlPath.indexOf('/api/players') === 0 ||
    urlPath.indexOf('/api/tournaments') === 0;
  if (isLeagueRoute) {
    const pathname = urlPath.split('?')[0];
    if (req.method === 'GET') {
      const q = new URL('http://local' + urlPath).searchParams;
      const handled = league.handle(req, res, pathname, { tid: q.get('tid') || '' });
      if (!handled) sendJson(res, 404, { ok: false, message: 'not found' });
      return;
    }
    readBody(req, (err, buf) => {
      if (err) {
        sendJson(res, 413, { ok: false, message: '请求体过大' });
        return;
      }
      let body = {};
      try {
        body = buf.length ? JSON.parse(buf.toString('utf8')) : {};
      } catch (e) {
        sendJson(res, 400, { ok: false, message: 'JSON 解析失败' });
        return;
      }
      const handled = league.handle(req, res, pathname, body);
      if (!handled) sendJson(res, 404, { ok: false, message: 'not found' });
    });
    return;
  }

  // 管理页：新建选手 / 比赛 / 队伍 / 成绩
  if (req.method === 'GET' && (urlPath === '/admin' || urlPath === '/admin/')) {
    const file = path.join(__dirname, 'admin.html');
    fs.readFile(file, (err, buf) => {
      if (err) {
        sendJson(res, 500, { ok: false, message: 'admin.html 缺失' });
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': buf.length });
      res.end(buf);
    });
    return;
  }

  if (urlPath === '/health') {
    sendJson(res, 200, { ok: true, avatars: Object.keys(readIndex()).length });
    return;
  }
  if (req.method === 'GET' && urlPath.indexOf('/api/avatars') === 0) {
    handleGetAvatars(res);
    return;
  }
  if (req.method === 'POST' && urlPath.indexOf('/api/avatar') === 0) {
    handlePostAvatar(req, res);
    return;
  }
  if (req.method === 'GET' && urlPath.indexOf('/avatars/') === 0) {
    serveStatic(req, res, urlPath);
    return;
  }
  sendJson(res, 404, { ok: false, message: 'not found' });
});

server.listen(PORT, () => {
  log('listening on', PORT);
  log('PUBLIC_BASE =', PUBLIC_BASE || '(未配置，返回相对路径)');
  log('UPLOAD_TOKEN =', TOKEN ? '已配置' : '⚠ 未配置，上传接口将拒绝请求');
});
