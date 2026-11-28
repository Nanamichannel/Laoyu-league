// 本地联调：起一个真实服务进程，模拟小程序的上传/拉取
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const PORT = 8799;
const TOKEN = 'test-token-123';
const BASE = 'http://127.0.0.1:' + PORT;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-test-'));

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitReady(timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(BASE + '/health');
      if (res.ok) return true;
    } catch (e) {}
    await sleep(120);
  }
  throw new Error('server not ready');
}

async function main() {
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), UPLOAD_TOKEN: TOKEN, PUBLIC_BASE: BASE, DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const logs = [];
  server.stdout.on('data', (d) => logs.push(d.toString()));
  server.stderr.on('data', (d) => logs.push('[err] ' + d.toString()));

  try {
    await waitReady();

    // 1) 初始为空
    let res = await fetch(BASE + '/api/avatars');
    let body = await res.json();
    assert.strictEqual(body.ok, true);
    assert.deepStrictEqual(body.avatars, {});
    console.log('✓ 初始映射为空');

    // 2) 口令错误被拒
    res = await fetch(BASE + '/api/avatar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '知弦', token: 'wrong', image: PNG })
    });
    assert.strictEqual(res.status, 401);
    console.log('✓ 错误口令被拒绝（401）');

    // 3) 正常上传
    res = await fetch(BASE + '/api/avatar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '知弦', token: TOKEN, ext: '.png', image: PNG })
    });
    body = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.ok, true);
    assert(body.url.startsWith(BASE + '/avatars/'), 'URL 前缀不对: ' + body.url);
    console.log('✓ 上传成功:', body.url);

    // 4) 映射里能查到
    res = await fetch(BASE + '/api/avatars');
    body = await res.json();
    assert.strictEqual(body.avatars['知弦'], body.avatars['知弦']);
    assert(body.avatars['知弦'], '映射中缺少选手');
    console.log('✓ 映射已更新:', body.avatars['知弦']);

    // 5) 图片可下载且字节一致
    res = await fetch(body.avatars['知弦']);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('content-type'), 'image/png');
    assert.deepStrictEqual(buf, Buffer.from(PNG, 'base64'));
    console.log('✓ 图片可访问，字节一致（' + buf.length + 'B）');

    // 6) 重名上传会覆盖映射
    res = await fetch(BASE + '/api/avatar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '知弦', token: TOKEN, image: PNG })
    });
    const second = await res.json();
    assert.strictEqual(second.ok, true);
    assert.notStrictEqual(second.url, body.avatars['知弦']);
    console.log('✓ 二次上传生成新 URL（旧文件已清理）');

    // 7) 非法名 / 非图片被拒
    res = await fetch(BASE + '/api/avatar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '../etc/passwd', token: TOKEN, image: PNG })
    });
    assert.strictEqual(res.status, 400);
    res = await fetch(BASE + '/api/avatar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '知弦', token: TOKEN, image: Buffer.from('not an image').toString('base64') })
    });
    assert.strictEqual(res.status, 415);
    console.log('✓ 非法选手名 / 非图片格式被拒绝');

    const files = fs.readdirSync(path.join(dataDir, 'avatars')).filter((f) => f !== 'index.json');
    assert.strictEqual(files.length, 1, '旧文件应被清理，实际: ' + files.join(','));
    console.log('✓ 磁盘上只保留最新 1 个文件');

    console.log('\nALL AVATAR API TESTS PASSED');
  } finally {
    server.kill();
    await sleep(200);
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (process.env.SHOW_LOGS) console.log(logs.join(''));
  }
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
