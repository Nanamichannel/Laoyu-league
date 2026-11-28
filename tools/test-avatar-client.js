// 端到端：真实服务进程 + 小程序端 avatar.js（stub 掉 wx API）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const PORT = 8798;
const TOKEN = 'client-test-token';
const BASE = 'http://127.0.0.1:' + PORT;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-client-'));

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---- wx stub ----
const memStore = {};
const memFiles = new Set();
const savedRemote = [];
global.wx = {
  getStorageSync: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : ''),
  setStorageSync: (k, v) => { memStore[k] = v; },
  removeStorageSync: (k) => { delete memStore[k]; },
  env: { USER_DATA_PATH: '/tmp/wxdata' },
  compressImage: (opts) => opts.success && opts.success({ tempFilePath: opts.src + '.compressed.jpg' }),
  getFileSystemManager: () => ({
    mkdirSync: () => {},
    accessSync: (p) => { if (!memFiles.has(p)) throw new Error('no file'); },
    saveFile: (opts) => { memFiles.add(opts.filePath); opts.success({ savedFilePath: opts.filePath }); },
    unlinkSync: (p) => { memFiles.delete(p); },
    readFile: (opts) => {
      // 被压缩后的路径也映射到同一份 PNG
      opts.success({ data: PNG_B64 });
    }
  }),
  request: (opts) => {
    savedRemote.push({ url: opts.url, method: opts.method, data: opts.data });
    const init = { method: opts.method || 'GET', headers: opts.header || {} };
    if (opts.data) init.body = JSON.stringify(opts.data);
    fetch(opts.url, init)
      .then(async (res) => {
        let data = null;
        const text = await res.text();
        try { data = JSON.parse(text); } catch (e) { data = text; }
        opts.success && opts.success({ statusCode: res.status, data: data });
      })
      .catch((err) => opts.fail && opts.fail({ errMsg: String(err) }));
  }
};

// 把 config 指到本地服务（真实小程序里改 miniprogram/config.js）
const config = require(path.join(MP, 'config.js'));
config.API_BASE = BASE;
config.UPLOAD_TOKEN = TOKEN;

const avatar = require(path.join(MP, 'utils/avatar.js'));

function waitReady(timeout = 8000) {
  return (async () => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const res = await fetch(BASE + '/health');
        if (res.ok) return;
      } catch (e) {}
      await sleep(120);
    }
    throw new Error('server not ready');
  })();
}

function refreshAsync() {
  return new Promise((resolve) => avatar.refresh(resolve));
}

function updateAsync(name, file) {
  return new Promise((resolve) => avatar.update(name, file, resolve));
}

async function main() {
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), UPLOAD_TOKEN: TOKEN, PUBLIC_BASE: BASE, DATA_DIR: dataDir },
    stdio: ['ignore', 'ignore', 'ignore']
  });

  try {
    await waitReady();

    assert.strictEqual(avatar.remoteEnabled(), true, '配置了 API_BASE 应启用远程模式');

    let res = await refreshAsync();
    assert.strictEqual(res.ok, true, '刷新失败: ' + res.message);
    assert.deepStrictEqual(res.avatars, {});
    console.log('✓ 远程模式启用，初始映射为空');

    // 上传（走 compressImage → readFile → request）
    const up = await updateAsync('知弦', '/tmp/wxfile/avatar.png');
    assert.strictEqual(up.ok, true, '上传失败: ' + up.message);
    assert(up.url && up.url.indexOf(BASE + '/avatars/') === 0, 'URL 异常: ' + up.url);
    console.log('✓ 小程序端上传成功:', up.url);

    // 模拟另一个设备：清空缓存后重新拉映射
    memStore['laoyu_avatar_remote_cache_v1'] = {};
    delete require.cache[require.resolve(path.join(MP, 'utils/avatar.js'))];
    const avatar2 = require(path.join(MP, 'utils/avatar.js'));
    const res2 = await new Promise((r) => avatar2.refresh(r));
    assert.strictEqual(res2.ok, true);
    assert.strictEqual(avatar2.urlOf('知弦'), up.url, '另一台设备应看到同一 URL');
    console.log('✓ 另一台设备拉取到相同头像 URL');

    // 本机模式（清空 API_BASE）应回退到本地文件
    config.API_BASE = '';
    delete require.cache[require.resolve(path.join(MP, 'utils/avatar.js'))];
    const avatar3 = require(path.join(MP, 'utils/avatar.js'));
    assert.strictEqual(avatar3.remoteEnabled(), false);
    const local = await new Promise((r) => avatar3.update('知弦', '/tmp/wxfile/avatar.png', r));
    assert.strictEqual(local.ok, true);
    assert(local.url.indexOf('/tmp/wxdata/avatars/') === 0, '本地模式应写到用户目录: ' + local.url);
    console.log('✓ 未配置服务时自动回退本地存储');

    console.log('\nALL AVATAR CLIENT TESTS PASSED');
  } finally {
    server.kill();
    await sleep(200);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
