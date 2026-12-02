/**
 * 赛程数据服务：选手账号 + 比赛（队伍/赛程/成绩）
 *
 * 数据文件：server/data/league.json（可用 LEAGUE_DATA_DIR 改目录）
 * 写接口需要口令：环境变量 ADMIN_TOKEN（未设则回退 UPLOAD_TOKEN）
 *
 * GET  /api/league                        全量模型（账号 + 比赛），给小程序的 /builtin 是它的投影
 * GET  /api/league/builtin?tid=xxx        当前比赛（或指定比赛）的兼容投影，小程序直接可用
 * POST /api/players                       { name } 新建选手账号
 * POST /api/tournaments                   { name, stage, teams: ["队名"...] } 新建比赛
 * POST /api/tournaments/:tid/teams/:teamId/players  { playerId } 把已有账号加进队伍
 * POST /api/tournaments/:tid/results      { half, date, entries:[{playerId, pt}] } 录入/覆盖一个半庄
 * POST /api/league/active                 { tournamentId } 切换默认比赛
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.LEAGUE_DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'league.json');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || process.env.UPLOAD_TOKEN || '';

let db = null;

function hashId(prefix, s) {
  return prefix + crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);
}

function emptyDb() {
  return { version: 0, updatedAt: null, activeTournamentId: '', players: [], tournaments: [] };
}

function load() {
  if (db) return db;
  try {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    db = emptyDb();
  }
  if (!Array.isArray(db.players)) db.players = [];
  if (!Array.isArray(db.tournaments)) db.tournaments = [];
  return db;
}

function persist() {
  db.version = (db.version || 0) + 1;
  db.updatedAt = new Date().toISOString();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1), 'utf8');
  fs.renameSync(tmp, FILE);
}

function findPlayerByName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return load().players.find((p) => p.name.toLowerCase() === key) || null;
}

function findTournament(tid) {
  return load().tournaments.find((t) => t.id === tid) || null;
}

function activeTournament() {
  const d = load();
  return findTournament(d.activeTournamentId) || d.tournaments[0] || null;
}

// 选手账号 → 小程序需要的 {name, team} 投影
function toLegacy(t) {
  const d = load();
  const byId = {};
  d.players.forEach((p) => { byId[p.id] = p; });

  const players = [];
  t.teams.forEach((tm) => {
    (tm.playerIds || []).forEach((id) => {
      const p = byId[id];
      if (p) players.push({ name: p.name, team: tm.id });
    });
  });

  const records = (t.records || []).map((r) => ({
    date: r.date,
    half: r.half,
    team: r.teamId,
    player: byId[r.playerId] ? byId[r.playerId].name : '',
    pt: r.pt,
    rank: r.rank || 0,
    stage: r.stage || 'regular'
  })).filter((r) => r.player);

  return {
    id: t.id,
    name: t.name,
    teams: t.teams.map((tm) => ({ id: tm.id, name: tm.name })),
    players,
    records,
    schedule: t.schedule || [],
    previews: [],
    notes: t.notes || {},
    phase: t.phase || { active: 'regular', closed: { regular: false, semi: false, final: false }, qualified: {} }
  };
}

function summary(t) {
  return {
    id: t.id,
    name: t.name,
    stage: t.stage,
    teamCount: t.teams.length,
    playerCount: t.teams.reduce((n, tm) => n + (tm.playerIds || []).length, 0),
    halfCount: new Set((t.records || []).map((r) => r.half)).size,
    scheduleDays: (t.schedule || []).length
  };
}

// ---------- 写操作 ----------

function createPlayer(name) {
  const clean = String(name || '').trim();
  if (!clean) return { ok: false, message: '选手名不能为空' };
  if (clean.length > 24) return { ok: false, message: '选手名最多 24 个字' };
  if (findPlayerByName(clean)) return { ok: false, message: '选手「' + clean + '」已存在' };

  const player = { id: hashId('p_', clean + Date.now()), name: clean, createdAt: new Date().toISOString() };
  load().players.push(player);
  persist();
  return { ok: true, player };
}

function createTournament(body) {
  const name = String(body.name || '').trim();
  if (!name) return { ok: false, message: '比赛名称不能为空' };

  const teamNames = (body.teams || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (teamNames.length < 2) return { ok: false, message: '至少需要 2 支队伍' };
  if (new Set(teamNames).size !== teamNames.length) return { ok: false, message: '队伍名不能重复' };

  const teams = teamNames.map((tn, i) => ({
    id: String.fromCharCode(65 + i),
    name: tn,
    playerIds: []
  }));

  const t = {
    id: hashId('t_', name + Date.now()),
    name,
    stage: body.stage || 'regular',
    season: String(body.season || new Date().getFullYear()),
    createdAt: new Date().toISOString(),
    teams,
    schedule: [],
    records: [],
    notes: {},
    phase: { active: body.stage || 'regular', closed: { regular: false, semi: false, final: false }, qualified: {} }
  };

  const d = load();
  d.tournaments.push(t);
  if (!d.activeTournamentId) d.activeTournamentId = t.id;
  persist();
  return { ok: true, tournament: summary(t), tournamentId: t.id };
}

function addPlayerToTeam(tid, teamId, playerId) {
  const t = findTournament(tid);
  if (!t) return { ok: false, message: '比赛不存在' };
  const team = t.teams.find((x) => x.id === teamId);
  if (!team) return { ok: false, message: '队伍不存在' };

  const player = load().players.find((p) => p.id === playerId);
  if (!player) return { ok: false, message: '选手账号不存在' };

  // 同一个人在本比赛里只能属于一支队
  const owner = t.teams.find((x) => (x.playerIds || []).indexOf(playerId) >= 0);
  if (owner) return { ok: false, message: player.name + ' 已经在「' + owner.name + '」' };

  team.playerIds = team.playerIds || [];
  team.playerIds.push(playerId);
  persist();
  return { ok: true, teamId: team.id, playerId, name: player.name };
}

function saveResults(tid, body) {
  const t = findTournament(tid);
  if (!t) return { ok: false, message: '比赛不存在' };

  const half = Number(body.half);
  if (!half || half < 1) return { ok: false, message: '半庄编号无效' };
  const date = String(body.date || '');
  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (entries.length < 2) return { ok: false, message: '至少需要 2 名选手的成绩' };

  const teamOf = {};
  t.teams.forEach((tm) => (tm.playerIds || []).forEach((id) => { teamOf[id] = tm.id; }));

  const seen = {};
  const rows = [];
  for (const e of entries) {
    const playerId = e.playerId;
    if (!teamOf[playerId]) return { ok: false, message: '选手不在本比赛的队伍里：' + (e.playerName || playerId) };
    if (seen[playerId]) return { ok: false, message: '同一选手出现两次' };
    seen[playerId] = true;

    const pt = Math.round(Number(e.pt) * 10) / 10;
    if (!isFinite(pt)) return { ok: false, message: '分数无效' };
    rows.push({ playerId, teamId: teamOf[playerId], pt });
  }

  // 顺位：同分并列
  rows.sort((a, b) => b.pt - a.pt);
  rows.forEach((r, i) => {
    r.rank = i > 0 && rows[i - 1].pt === r.pt ? rows[i - 1].rank : i + 1;
  });

  t.records = (t.records || []).filter((r) => r.half !== half);
  rows.forEach((r) => {
    t.records.push({ half, date, stage: body.stage || t.stage || 'regular', teamId: r.teamId, playerId: r.playerId, pt: r.pt, rank: r.rank });
  });
  t.records.sort((a, b) => a.half - b.half || b.pt - a.pt);

  persist();
  return { ok: true, half, count: rows.length, summary: summary(t) };
}

function setActive(tid) {
  const t = findTournament(tid);
  if (!t) return { ok: false, message: '比赛不存在' };
  load().activeTournamentId = tid;
  persist();
  return { ok: true, activeTournamentId: tid };
}

// ---------- HTTP ----------

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store'
  });
  res.end(body);
}

function checkToken(body, req) {
  const given = (body && body.token) || req.headers['x-admin-token'] || '';
  if (!ADMIN_TOKEN) return { ok: false, message: '服务端未配置 ADMIN_TOKEN' };
  if (String(given) !== ADMIN_TOKEN) return { ok: false, message: '口令错误' };
  return { ok: true };
}

function handle(req, res, pathname, body) {
  const d = load();

  if (req.method === 'GET' && pathname === '/api/league') {
    send(res, 200, {
      ok: true,
      version: d.version,
      updatedAt: d.updatedAt,
      activeTournamentId: d.activeTournamentId,
      players: d.players,
      tournaments: d.tournaments.map(summary)
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/league/builtin') {
    const tid = (body && body.tid) || '';
    const t = tid ? findTournament(tid) : activeTournament();
    if (!t) {
      send(res, 404, { ok: false, message: '没有可用的比赛数据' });
      return true;
    }
    const legacy = toLegacy(t);
    legacy.version = d.version;
    legacy.updatedAt = d.updatedAt;
    send(res, 200, legacy);
    return true;
  }

  if (req.method !== 'POST') return false;

  const auth = checkToken(body, req);
  if (!auth.ok) {
    send(res, 401, { ok: false, message: auth.message });
    return true;
  }

  if (pathname === '/api/players') {
    const r = createPlayer(body.name);
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  if (pathname === '/api/tournaments') {
    const r = createTournament(body);
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  let m = pathname.match(/^\/api\/tournaments\/([^/]+)\/teams\/([^/]+)\/players$/);
  if (m) {
    const r = addPlayerToTeam(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body.playerId);
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  m = pathname.match(/^\/api\/tournaments\/([^/]+)\/results$/);
  if (m) {
    const r = saveResults(decodeURIComponent(m[1]), body);
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  if (pathname === '/api/league/active') {
    const r = setActive(body.tournamentId);
    send(res, r.ok ? 200 : 400, r);
    return true;
  }

  return false;
}

module.exports = {
  handle,
  toLegacy,
  summary,
  load,
  FILE
};
