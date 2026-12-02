const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MP_DIR = path.join(ROOT, 'miniprogram');

// 为 auth.js / avatar.js 提供内存版 wx stub
const memStore = {};
const memFiles = new Set();
const savedFiles = [];
global.wx = {
  getStorageSync: (k) => (Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : ''),
  setStorageSync: (k, v) => { memStore[k] = v; },
  removeStorageSync: (k) => { delete memStore[k]; },
  env: { USER_DATA_PATH: '/tmp/wxdata' },
  getFileSystemManager: () => ({
    mkdirSync: () => {},
    accessSync: (p) => {
      if (!memFiles.has(p)) throw new Error('no such file: ' + p);
    },
    saveFile: (opts) => {
      memFiles.add(opts.filePath);
      opts.success && opts.success({ savedFilePath: opts.filePath });
    },
    unlinkSync: (p) => { memFiles.delete(p); }
  }),
  saveFile: (opts) => {
    savedFiles.push(opts.tempFilePath);
    opts.success && opts.success({ savedFilePath: '/tmp/wxdata/saved/' + savedFiles.length + '.png' });
  }
};
global.getApp = () => ({ globalData: { currentPlayerName: '' } });

const stats = require(path.join(MP_DIR, 'utils/stats.js'));
const auth = require(path.join(MP_DIR, 'utils/auth.js'));
const fmt = require(path.join(MP_DIR, 'utils/format.js'));
const thunder = require(path.join(MP_DIR, 'utils/thunder.js'));
const store = require(path.join(MP_DIR, 'utils/leagueStore.js'));

function parseBenchmark() {
  const md = fs.readFileSync(path.join(ROOT, 'docs/对账基准.md'), 'utf8');
  const lines = md.split(/\r?\n/);
  const teams = [];
  const players = [];
  let section = '';

  for (const line of lines) {
    if (line.startsWith('## 队伍榜')) { section = 'teams'; continue; }
    if (line.startsWith('## 选手榜')) { section = 'top20'; continue; }
    if (line.startsWith('## 全量选手')) { section = 'players'; continue; }
    if (!line.startsWith('|') || line.startsWith('|---') || line.includes('| # |') || line.includes('| 选手 | 队伍 | 总分 |')) {
      continue;
    }
    const cols = line.split('|').slice(1, -1).map(s => s.trim());
    if (section === 'teams' && cols.length === 6) {
      const m = cols[1].match(/^(.+)\s+\(([A-H])\)$/);
      assert(m, 'Unexpected team format: ' + cols[1]);
      teams.push({
        rank: Number(cols[0]),
        name: m[1],
        id: m[2],
        total: Number(cols[2]),
        n: Number(cols[3]),
        avg: Number(cols[4]),
        members: Number(cols[5])
      });
    } else if (section === 'players' && cols.length === 6) {
      players.push({
        name: cols[0],
        teamName: cols[1],
        total: Number(cols[2]),
        n: Number(cols[3]),
        avg: Number(cols[4]),
        ranks: cols[5].split('/').map(Number)
      });
    }
  }
  return { teams, players };
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function run() {
  const bench = parseBenchmark();
  assert.strictEqual(bench.teams.length, 8, 'Benchmark teams count should be 8');
  assert.strictEqual(bench.players.length, 36, 'Benchmark players count should be 36');

  const s = stats.build();
  assert.strictEqual(s.progress.done, 62, 'progress.done should be 62');
  assert.strictEqual(s.progress.total, 84, 'progress.total should be 84');
  assert.strictEqual(s.teams.length, 8, 'teams count should be 8');
  assert.strictEqual(s.players.length, 36, 'players count should be 36');

  // 1) 逐队对账
  for (const bt of bench.teams) {
    const t = s.teams[bt.rank - 1];
    assert(t, 'Missing team rank ' + bt.rank);
    assert.strictEqual(t.rank, bt.rank, `Team rank mismatch for ${bt.name}`);
    assert.strictEqual(t.id, bt.id, `Team id mismatch for ${bt.name}`);
    assert.strictEqual(t.name, bt.name, `Team name mismatch for ${bt.id}`);
    assert.strictEqual(t.total.toFixed(1), bt.total.toFixed(1), `Team total mismatch for ${bt.name}`);
    assert.strictEqual(t.n, bt.n, `Team n mismatch for ${bt.name}`);
    assert.strictEqual(t.avg.toFixed(1), bt.avg.toFixed(1), `Team avg mismatch for ${bt.name}`);
    assert.strictEqual(t.memberCount, bt.members, `Team members mismatch for ${bt.name}`);
  }

  // 2) 逐选手对账
  for (let i = 0; i < bench.players.length; i++) {
    const bp = bench.players[i];
    const p = s.players[i];
    assert(p, 'Missing player at index ' + i);
    assert.strictEqual(p.name, bp.name, `Player order/name mismatch at #${i + 1}: got ${p.name}, want ${bp.name}`);
    assert.strictEqual(p.rank, i + 1, `Player rank mismatch for ${bp.name}`);
    assert.strictEqual(p.teamName, bp.teamName, `Player team mismatch for ${bp.name}`);
    assert.strictEqual(p.total.toFixed(1), bp.total.toFixed(1), `Player total mismatch for ${bp.name}`);
    assert.strictEqual(p.n, bp.n, `Player n mismatch for ${bp.name}`);
    assert.strictEqual(p.avg.toFixed(1), bp.avg.toFixed(1), `Player avg mismatch for ${bp.name}`);
    assert.deepStrictEqual(p.ranks, bp.ranks, `Player ranks mismatch for ${bp.name}`);
  }

  // 3) 备注检查（不二次扣分，只做展示）
  assert(stats.noteFor('2026-10-30', 'regular').includes('boom'), 'Missing 2026-10-30 note');
  assert(stats.noteFor('2026-11-01', 'regular').includes('20 PT'), 'Missing 2026-11-01 note');

  // 4) 赛程与下次比赛查询（2026-11-28 与 2026-12-20 降级）
  for (const t of s.teams) {
    const nextOnToday = stats.getNextMatchForTeam(t.id, '2026-11-28');
    assert(nextOnToday, `Team ${t.id} should have next match on 2026-11-28`);
    assert(nextOnToday.date >= '2026-11-28', `Team ${t.id} next match on 2026-11-28 should be >= 2026-11-28, got ${nextOnToday.date}`);
    assert.strictEqual(nextOnToday.opponents.length, 3, `Team ${t.id} should have 3 opponents`);

    const nextFallback = stats.getNextMatchForTeam(t.id, '2026-12-20');
    assert(nextFallback, `Team ${t.id} should fallback to earliest uncompleted match`);
    assert(!nextFallback.allDone, `Team ${t.id} fallback match must be uncompleted`);
  }
  const globalNext = stats.getNextGlobalMatch('2026-11-28');
  assert(globalNext && globalNext.date === '2026-11-28', 'Global next match on 2026-11-28 should be 2026-11-28');

  // 5) 选手 ID 登录校验（含大小写不敏感、无效 ID、退出）
  assert.strictEqual(auth.getCurrentPlayerName(), '', 'Initial auth should be empty');
  const failRes = auth.loginById('不存在的选手');
  assert.strictEqual(failRes.ok, false, 'Invalid player should fail login');

  // 普通账号：不需要密码，也没有管理权限
  memStore['laoyu_device_bound_v1'] = '';
  const exactRes = auth.loginById('十一');
  assert.strictEqual(exactRes.ok, true, 'Exact login should succeed');
  assert.strictEqual(auth.getCurrentPlayerName(), '十一');
  assert.strictEqual(auth.isAdmin(), false, 'Normal player must not be admin');
  auth.logout();

  memStore['laoyu_device_bound_v1'] = '';
  const ciRes = auth.loginById('  MIOMIO ');
  assert.strictEqual(ciRes.ok, true, 'Case-insensitive login should succeed');
  assert.strictEqual(ciRes.player.name, 'miomio');
  assert.strictEqual(auth.getCurrentPlayer().teamName, '叠词词');
  assert.strictEqual(auth.isAdmin(), false, 'miomio must not be admin');
  auth.logout();
  assert.strictEqual(auth.getCurrentPlayerName(), '', 'Logout should clear current player');

  // 5.4) 管理员权限：仅伊吹萃香 / 知弦，且必须密码
  assert.deepStrictEqual(auth.ADMIN_NAMES.slice().sort(), ['伊吹萃香', '知弦'].sort(), 'Admin names mismatch');
  assert.strictEqual(auth.isAdminName('知弦'), true);
  assert.strictEqual(auth.isAdminName('十一'), false);

  const noPw = auth.loginById('知弦');
  assert.strictEqual(noPw.ok, false, 'Admin without password must fail');
  assert.strictEqual(noPw.needPassword, true, 'Should ask for password');
  assert.strictEqual(auth.getCurrentPlayerName(), '', 'Failed admin login must not set player');

  const wrongPw = auth.loginById('知弦', 'wrong-password');
  assert.strictEqual(wrongPw.ok, false, 'Wrong password must fail');
  assert.strictEqual(auth.isAdmin(), false, 'Wrong password must not grant admin');

  const okAdmin = auth.loginById('知弦', 'laoyu123');
  assert.strictEqual(okAdmin.ok, true, 'Correct password should log in');
  assert.strictEqual(okAdmin.isAdmin, true);
  assert.strictEqual(auth.isAdmin(), true, '知弦 should be admin after login');
  auth.logout();
  assert.strictEqual(auth.isAdmin(), false, 'Logout must revoke admin');

  const admin2 = auth.loginById('伊吹萃香', 'laoyu123');
  assert.strictEqual(admin2.ok, true, 'Second admin should log in');
  assert.strictEqual(auth.isAdmin(), true, '伊吹萃香 should be admin');
  auth.logout();

  // 未验证密码的会话（模拟升级前已登录）不能直接拿到管理权限
  memStore['laoyu_player_by_tid_v1'] = { [store.BUILTIN_ID]: '知弦' };
  memStore['laoyu_current_player_v1'] = '知弦';
  assert.strictEqual(auth.getCurrentPlayerName(), '知弦');
  assert.strictEqual(auth.isAdmin(), false, 'Legacy session must not be admin without password');
  const unlock = auth.verifyAdmin('知弦', 'laoyu123');
  assert.strictEqual(unlock.ok, true, 'verifyAdmin should unlock');
  assert.strictEqual(auth.isAdmin(), true);
  const badUnlock = auth.verifyAdmin('十一', 'laoyu123');
  assert.strictEqual(badUnlock.ok, false, 'Non-admin name cannot be unlocked');
  auth.logout();
  memStore['laoyu_player_by_tid_v1'] = {};
  memStore['laoyu_current_player_v1'] = '';

  // 5.45) 换账号：本机绑定后，换绑其他 ID 需要管理员密码
  memStore['laoyu_device_bound_v1'] = '';
  assert.strictEqual(auth.loginById('十一').ok, true, '首次登录应免密');
  assert.strictEqual(auth.getBoundName(), '十一', '登录成功后应绑定本机');
  auth.logout();
  assert.strictEqual(auth.getBoundName(), '十一', '退出登录不清除本机绑定');

  const switchNoPw = auth.loginById('miomio');
  assert.strictEqual(switchNoPw.ok, false, '换账号必须输密码');
  assert.strictEqual(switchNoPw.switching, true, '应标记为切换账号');
  assert.strictEqual(auth.getCurrentPlayerName(), '', '换账号失败不应登录');

  const switchBad = auth.loginById('miomio', 'nope');
  assert.strictEqual(switchBad.ok, false, '换账号密码错误应失败');

  const switchOk = auth.loginById('miomio', 'laoyu123');
  assert.strictEqual(switchOk.ok, true, '管理员密码可用于换账号');
  assert.strictEqual(auth.getBoundName(), 'miomio', '换绑后本机绑定应更新');
  auth.logout();

  assert.strictEqual(auth.loginById('miomio').ok, true, '同账号重登免密');
  auth.logout();
  memStore['laoyu_device_bound_v1'] = '';

  // 口令以 sha256 存在代码里，仓库中不出现明文
  const hashMod = require(path.join(MP_DIR, 'utils/hash.js'));
  assert.strictEqual(hashMod.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256 wrong');
  const authSrc = fs.readFileSync(path.join(MP_DIR, 'utils/auth.js'), 'utf8');
  assert(!authSrc.includes('laoyu123'), 'auth.js must not contain plaintext password');
  const entrySrc = fs.readFileSync(path.join(MP_DIR, 'pages/match-entry/match-entry.js'), 'utf8');
  assert(entrySrc.includes('auth.isAdmin()'), 'match-entry must guard by admin');
  const tourSrc = fs.readFileSync(path.join(MP_DIR, 'pages/tournaments/tournaments.js'), 'utf8');
  assert(tourSrc.includes('requireAdmin'), 'tournaments must guard by admin');

  // 5.5) 头像：本地模式（未配置服务时）保存、读取、移除
  const avatar = require(path.join(MP_DIR, 'utils/avatar.js'));
  const mpConfig = require(path.join(MP_DIR, 'config.js'));
  assert.strictEqual(typeof mpConfig.API_BASE, 'string', 'config.js 必须导出 API_BASE');
  assert.strictEqual(typeof mpConfig.CLOUD_ENV, 'string', 'config.js 必须导出 CLOUD_ENV');
  assert.strictEqual(avatar.remoteEnabled(), false, '默认未配置服务，应为本地模式');
  assert.strictEqual(avatar.urlOf('知弦'), '', 'Avatar should be empty before upload');
  let savedAvatar = null;
  avatar.update('知弦', '/tmp/wxfile/avatar.png', (res) => { savedAvatar = res; });
  assert(savedAvatar && savedAvatar.ok, 'Saving avatar should succeed');
  assert.strictEqual(avatar.get('知弦'), savedAvatar.url, 'Saved avatar should be readable');
  assert.strictEqual(avatar.initialOf('知弦'), '知', 'Initial should be first char');
  assert.strictEqual(avatar.initialOf('miomio'), 'M', 'Initial should upper-case latin names');
  avatar.clear('知弦');
  assert.strictEqual(avatar.get('知弦'), '', 'Clearing avatar should remove it');
  const mineWxml = fs.readFileSync(path.join(MP_DIR, 'pages/mine/mine.wxml'), 'utf8');
  assert(mineWxml.includes('open-type="chooseAvatar"'), 'mine.wxml must expose chooseAvatar button');
  const mineJs = fs.readFileSync(path.join(MP_DIR, 'pages/mine/mine.js'), 'utf8');
  assert(mineJs.includes('onChooseAvatar'), 'mine.js must implement onChooseAvatar');
  const playerWxml = fs.readFileSync(path.join(MP_DIR, 'pages/player/player.wxml'), 'utf8');
  assert(playerWxml.includes('player-avatar'), 'player.wxml must render remote avatar');

  // 5.6) 头像服务端：文件存在且语法正确
  const serverEntry = path.join(ROOT, 'server/index.js');
  assert(fs.existsSync(serverEntry), 'Missing server/index.js');
  execFileSync(process.execPath, ['--check', serverEntry], { stdio: 'pipe' });

  // 6) 日期解析校验
  assert.strictEqual(fmt.diffDays('2026-11-28', '2026-11-29'), 1);
  assert.strictEqual(fmt.weekdayLabel('2026-11-28'), '周六');

  // 6.5) zjPolaris 雷霆彩蛋触发判定校验
  assert.strictEqual(thunder.shouldTriggerThunder('zjPolaris', '', 'ranking_players'), true, 'Guest from ranking_players should trigger thunder');
  assert.strictEqual(thunder.shouldTriggerThunder('zjPolaris', '知弦', 'ranking_players'), true, 'Other player from ranking_players should trigger thunder');
  assert.strictEqual(thunder.shouldTriggerThunder('zjPolaris', 'zjPolaris', 'ranking_players'), false, 'zjPolaris self should NOT trigger thunder');
  assert.strictEqual(thunder.shouldTriggerThunder('zjPolaris', 'zjpolaris', 'ranking_players'), false, 'Case-insensitive self should NOT trigger thunder');
  assert.strictEqual(thunder.shouldTriggerThunder('zjPolaris', '知弦', ''), false, 'Non-ranking entry should NOT trigger thunder');
  assert.strictEqual(thunder.shouldTriggerThunder('知弦', '十一', 'ranking_players'), false, 'Other target player should NOT trigger thunder');
  const rankingJs = fs.readFileSync(path.join(MP_DIR, 'pages/ranking/ranking.js'), 'utf8');
  assert(rankingJs.includes('from=ranking_players'), 'ranking.js must pass from=ranking_players');
  for (const imgName of ['polaris_1.jpg', 'polaris_2.jpg']) {
    const imgPath = path.join(MP_DIR, 'assets', imgName);
    assert(fs.existsSync(imgPath), 'Missing asset: ' + imgPath);
    assert(fs.statSync(imgPath).size < 120 * 1024, 'Asset too large: ' + imgName);
  }

  // 6.8) 多赛事切换、新增与赛果录入校验
  assert.strictEqual(s.tournamentName, '捞鱼雀庄10月团队赛', 'Default tournament name mismatch');

  // 在内置赛事录入第 63 半庄（赛程锁定队伍为 A/B/C/D）
  const wrongTeamRes = store.saveHalfResult(store.BUILTIN_ID, {
    half: 63,
    date: '2026-11-28',
    stage: 'regular',
    entries: [
      { player: '知弦', team: 'E', pt: '40' },
      { player: 'miomio', team: 'B', pt: '10' },
      { player: '十一', team: 'G', pt: '-20' },
      { player: '月零', team: 'H', pt: '-30' }
    ]
  });
  assert.strictEqual(wrongTeamRes.ok, false, 'Should reject player whose team is not in scheduled teams');

  const okHalf63 = store.saveHalfResult(store.BUILTIN_ID, {
    half: 63,
    date: '2026-11-28',
    stage: 'regular',
    entries: [
      { player: '飞鹰', team: '', pt: '42.5' },
      { player: 'miomio', team: '', pt: '12.5' },
      { player: '阿森纳', team: '', pt: '-15.0' },
      { player: 'neal', team: '', pt: '-40.0' }
    ]
  });
  assert.strictEqual(okHalf63.ok, true, 'Valid half 63 entry should auto-match teams and save');
  stats.invalidateCache();
  assert.strictEqual(stats.build().progress.done, 63, 'Progress done should become 63 after saving half 63');

  store.resetBuiltInPatch();
  stats.invalidateCache();
  assert.strictEqual(stats.build().progress.done, 62, 'Reset patch should restore 62 done halves');

  // 新建自定义比赛、添加赛程、录入赛果、导入导出与删除
  const created = store.createTournament({
    name: '捞鱼雀庄11月团队赛',
    stage: 'regular',
    copyFromId: store.BUILTIN_ID,
    setActive: true
  });
  assert.strictEqual(created.ok, true, 'Creating copied tournament should succeed');
  const newTid = created.tournament.id;
  assert.strictEqual(stats.build().tournamentName, '捞鱼雀庄11月团队赛');
  assert.strictEqual(stats.build().progress.done, 0);

  const dayAdded = store.addScheduleDay(newTid, {
    date: '2026-11-28',
    time: '20:00',
    teamIds: ['A', 'C', 'E', 'G'],
    halfCount: 2
  });
  assert.strictEqual(dayAdded.ok, true, 'Adding schedule day should succeed');
  const firstH = dayAdded.day.halves[0];

  const savedCustomHalf = store.saveHalfResult(newTid, {
    half: firstH,
    date: '2026-11-28',
    stage: 'regular',
    entries: [
      { player: '飞鹰', team: '', pt: '50' },
      { player: 'zjpolaris', team: '', pt: '10' },
      { player: '知弦', team: '', pt: '-20' },
      { player: '十一', team: '', pt: '-40' }
    ]
  });
  assert.strictEqual(savedCustomHalf.ok, true, 'Saving custom tournament half with case-insensitive ID should succeed');
  stats.invalidateCache();
  assert.strictEqual(stats.build().progress.done, 1);
  assert.strictEqual(stats.getPlayer('zjPolaris').totalText, '+10.0');

  const exported = store.exportTournamentJson(newTid);
  const imported = store.importTournamentJson(exported, false);
  assert.strictEqual(imported.ok, true, 'Export/Import JSON should succeed');

  assert.strictEqual(store.deleteCustomTournament(imported.tournament.id).ok, true);
  assert.strictEqual(store.deleteCustomTournament(newTid).ok, true);
  stats.invalidateCache();
  assert.strictEqual(stats.build().tournamentId, store.BUILTIN_ID, 'Deleting active custom tournament should fallback to built-in');

  // 7) 工程结构、JSON、JS 语法与 iOS/小程序兼容性扫描
  const appJson = JSON.parse(fs.readFileSync(path.join(MP_DIR, 'app.json'), 'utf8'));
  for (const pagePath of appJson.pages) {
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
      const f = path.join(MP_DIR, pagePath + ext);
      assert(fs.existsSync(f), 'Missing page file: ' + f);
    }
  }
  for (const tab of appJson.tabBar.list) {
    assert(appJson.pages.includes(tab.pagePath), 'tabBar page not in app.json pages: ' + tab.pagePath);
  }

  const allFiles = walkFiles(MP_DIR);
  for (const f of allFiles) {
    if (f.endsWith('.json')) {
      JSON.parse(fs.readFileSync(f, 'utf8'));
    } else if (f.endsWith('.js')) {
      execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
      if (!f.endsWith(path.join('data', 'league.js'))) {
        const src = fs.readFileSync(f, 'utf8');
        assert(!src.includes('Object.values'), `Forbidden Object.values in ${f}`);
        assert(!src.includes('.flat('), `Forbidden .flat( in ${f}`);
        assert(!/new Date\(['"]\d{4}-\d{2}-\d{2}/.test(src), `Forbidden new Date('YYYY-MM-DD') in ${f}`);
      }
    }
  }

  console.log('ALL VERIFICATION CHECKS PASSED:');
  console.log('- 8 teams & 36 players matched docs/对账基准.md 100%');
  console.log('- auth.js login/logout & next-match queries passed');
  console.log('- 6 pages (24 files), JSON/JS syntax, and iOS compatibility scan passed');
}

run();
