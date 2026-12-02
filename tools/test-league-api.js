// 赛程数据接口端到端测试：起真实服务，走完「建选手 → 建比赛 → 加人 → 录成绩 → 读投影」
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const PORT = 8797;
const TOKEN = 'league-test-token';
const BASE = 'http://127.0.0.1:' + PORT;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'league-test-'));

// 用真实数据做种子
fs.copyFileSync(path.join(ROOT, 'server', 'data', 'league.json'), path.join(dataDir, 'league.json'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(BASE + '/health');
      if (res.ok) return;
    } catch (e) {}
    await sleep(120);
  }
  throw new Error('server not ready');
}

async function get(p) {
  const res = await fetch(BASE + p);
  return { status: res.status, body: await res.json() };
}

async function post(p, body, token = TOKEN) {
  const res = await fetch(BASE + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ token }, body))
  });
  return { status: res.status, body: await res.json() };
}

function teamTotal(legacy) {
  const out = {};
  legacy.records.forEach((r) => { out[r.team] = (out[r.team] || 0) + r.pt; });
  return out;
}

async function main() {
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      ADMIN_TOKEN: TOKEN,
      UPLOAD_TOKEN: TOKEN,
      PUBLIC_BASE: BASE,
      DATA_DIR: dataDir,
      LEAGUE_DATA_DIR: dataDir
    }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  server.stdout.on('data', (d) => { logs += d; });
  server.stderr.on('data', (d) => { logs += d; });

  try {
    await waitReady();

    // 1) 迁移后的种子数据
    let r = await get('/api/league');
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.players.length, 36, '玩家账号数应为 36');
    assert.strictEqual(r.body.tournaments.length, 1);
    console.log('✓ 种子数据：36 个选手账号 / 1 场比赛');

    // 2) 兼容投影与打包数据一致
    r = await get('/api/league/builtin');
    const legacy = r.body;
    assert.strictEqual(legacy.teams.length, 8);
    assert.strictEqual(legacy.players.length, 36);
    assert.strictEqual(legacy.records.length, 248);
    const totals = teamTotal(legacy);
    assert.strictEqual(Math.round(totals.E * 10) / 10, 569.1, '咸鱼难吃总分应为 569.1');
    console.log('✓ 兼容投影：8 队 / 36 人 / 248 条，总分与对账基准一致');

    // 3) 鉴权
    r = await post('/api/players', { name: '测试选手' }, 'wrong');
    assert.strictEqual(r.status, 401);
    console.log('✓ 错误口令被拒绝（401）');

    // 4) 新建选手
    r = await post('/api/players', { name: '测试选手' });
    assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
    const playerId = r.body.player.id;
    console.log('✓ 新建选手账号:', r.body.player.name);

    // 重名拒绝
    r = await post('/api/players', { name: '测试选手' });
    assert.strictEqual(r.status, 400);
    console.log('✓ 重名选手被拒绝');

    // 5) 新建比赛（以队伍为单位）
    r = await post('/api/tournaments', { name: '测试杯', stage: 'regular', teams: ['红队', '蓝队', '绿队', '黄队'] });
    assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
    const tid = r.body.tournamentId;
    assert.strictEqual(r.body.tournament.teamCount, 4);
    console.log('✓ 新建比赛:', r.body.tournament.name, '（4 支队伍）');

    // 6) 把已有选手加进队伍
    const roster = ['飞鹰', '竹鼠', '狮子兔', '羊驼', '水吉'].slice(0, 4);
    const ids = [];
    for (let i = 0; i < roster.length; i++) {
      const p = (await get('/api/league')).body.players.find((x) => x.name === roster[i]);
      assert(p, '找不到选手 ' + roster[i]);
      const res = await post(`/api/tournaments/${tid}/teams/${String.fromCharCode(65 + i)}/players`, { playerId: p.id });
      assert.strictEqual(res.body.ok, true, JSON.stringify(res.body));
      ids.push(p.id);
    }
    console.log('✓ 4 名已有选手加入 4 支队伍');

    // 同一人不能进两队
    r = await post(`/api/tournaments/${tid}/teams/B/players`, { playerId: ids[0] });
    assert.strictEqual(r.status, 400);
    console.log('✓ 同一选手不能加入两支队伍');

    // 7) 录成绩（队伍由名单自动判定）
    r = await post(`/api/tournaments/${tid}/results`, {
      half: 1,
      date: '2026-12-01',
      entries: ids.map((id, i) => ({ playerId: id, pt: [50, 10, -20, -40][i] }))
    });
    assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
    console.log('✓ 录入半庄成绩');

    // 同分并列
    r = await post(`/api/tournaments/${tid}/results`, {
      half: 2,
      date: '2026-12-01',
      entries: [
        { playerId: ids[0], pt: 30 },
        { playerId: ids[1], pt: 30 },
        { playerId: ids[2], pt: -30 },
        { playerId: ids[3], pt: -30 }
      ]
    });
    assert.strictEqual(r.body.ok, true);

    // 8) 新比赛的成绩只出现在它自己的投影里
    r = await get('/api/league/builtin?tid=' + tid);
    assert.strictEqual(r.body.name, '测试杯');
    assert.strictEqual(r.body.records.length, 8);
    const r2 = r.body.records.filter((x) => x.half === 2).sort((a, b) => b.pt - a.pt).map((x) => x.rank);
    assert.deepStrictEqual(r2, [1, 1, 3, 3], '同分应并列，实际 ' + JSON.stringify(r2));
    console.log('✓ 新比赛独立投影，同分正确并列（1,1,3,3）');

    // 原比赛不受影响
    r = await get('/api/league/builtin');
    assert.strictEqual(r.body.records.length, 248);
    console.log('✓ 原比赛数据未被改动');

    // 9) 管理页可访问
    const adminRes = await fetch(BASE + '/admin');
    const html = await adminRes.text();
    assert.strictEqual(adminRes.status, 200);
    assert(html.indexOf('L.LEAGUE') >= 0 && html.indexOf('/api/players') >= 0, '管理页内容异常');
    console.log('✓ 管理页 /admin 可打开');

    console.log('\nALL LEAGUE API TESTS PASSED');
  } finally {
    server.kill();
    await sleep(200);
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (process.env.SHOW_LOGS) console.log(logs);
  }
}

main().catch((err) => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
