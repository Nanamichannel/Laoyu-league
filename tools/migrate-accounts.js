// 把现有打包数据迁移成「选手账号 + 比赛」的服务端模型
// 用法：node tools/migrate-accounts.js [源 JSON] [输出 JSON]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SRC = process.argv[2] || path.join(ROOT, 'data', 'league.backup.json');
const OUT = process.argv[3] || path.join(ROOT, 'server', 'data', 'league.json');

const src = JSON.parse(fs.readFileSync(SRC, 'utf8'));

function pid(name) {
  return 'p_' + crypto.createHash('sha1').update(String(name)).digest('hex').slice(0, 8);
}

// 1) 选手账号：全局唯一，与队伍无关
const players = src.players.map((p) => ({
  id: pid(p.name),
  name: p.name,
  createdAt: '2026-10-01T00:00:00.000Z'
}));

const byName = {};
players.forEach((p) => { byName[p.name] = p.id; });

// 2) 比赛：队伍有自己的队员名单（引用账号 id）
const teams = src.teams.map((t) => ({
  id: t.id,
  name: t.name,
  playerIds: src.players.filter((p) => p.team === t.id).map((p) => byName[p.name])
}));

// 3) 成绩：引用 playerId / teamId
const records = src.records.map((r) => ({
  half: r.half,
  date: r.date,
  teamId: r.team,
  playerId: byName[r.player],
  pt: Math.round(r.pt * 10) / 10,
  rank: r.rank || 0,
  stage: r.stage || 'regular'
}));

const db = {
  version: 1,
  updatedAt: new Date().toISOString(),
  activeTournamentId: 't_laoyu_2026_10',
  players,
  tournaments: [
    {
      id: 't_laoyu_2026_10',
      name: '捞鱼雀庄10月团队赛',
      stage: 'regular',
      season: '2026',
      createdAt: '2026-10-01T00:00:00.000Z',
      teams,
      schedule: src.schedule,
      records,
      notes: src.notes || {},
      phase: src.phase || { active: 'regular', closed: {}, qualified: {} }
    }
  ]
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(db, null, 1), 'utf8');

console.log('players:', players.length);
console.log('teams:', teams.length, 'records:', records.length);
console.log('written:', OUT, (fs.statSync(OUT).size / 1024).toFixed(1) + 'KB');
