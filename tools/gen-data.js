const fs = require('fs');
const path = require('path');
// 用法：node tools/gen-data.js [备份文件路径]
const SRC = process.argv[2] || 'N:/Download/L.league_完整备份.json';
const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'));

// ---- 数据清洗：只保留小程序需要的字段，去重、稳定排序 ----
const teams = raw.teams.map(t => ({ id: t.id, name: t.name }));
const players = raw.players.map(p => ({ name: p.name, team: p.team }));

const records = raw.records.map(r => ({
  date: r.date,
  half: r.half,
  team: r.team,
  player: r.player,
  pt: Math.round(r.pt * 10) / 10,
  // rank：原始录入的顺位（允许并列，例如两人同为 3 位）；缺失时由前端按 pt 降序推导
  rank: r.rank || 0,
  stage: r.stage || 'regular'
})).sort((a, b) => a.half - b.half || a.date.localeCompare(b.date) || b.pt - a.pt);

const schedule = raw.schedule.map(s => ({
  stage: s.stage,
  date: s.date,
  teams: s.teams,
  halves: s.halves,
  time: s.time || ''
}));

// notes：去掉空串，保留 stage:date 与 date 两种键
const notes = {};
for (const [k, v] of Object.entries(raw.notes || {})) {
  if (v && String(v).trim()) notes[k] = String(v).trim();
}

const previews = (raw.previews || []).map(p => ({
  date: p.date, time: p.time || '', players: p.players,
  theme: p.theme || '', stage: p.stage || 'regular'
}));

const phase = raw.phase || { active: 'regular', closed: {}, qualified: {} };

// ---- 口径核对 ----
const teamTotal = {};
records.forEach(r => { teamTotal[r.team] = (teamTotal[r.team] || 0) + r.pt; });
const byHalf = {};
records.forEach(r => { (byHalf[r.half] = byHalf[r.half] || []).push(r); });
const halves = Object.keys(byHalf).map(Number).sort((a, b) => a - b);

console.log('半庄数(已录入):', halves.length, '范围', halves[0], '-', halves[halves.length - 1]);
console.log('每半庄人数分布:', JSON.stringify(halves.reduce((m, h) => {
  const n = byHalf[h].length; m[n] = (m[n] || 0) + 1; return m;
}, {})));
console.log('每半庄 pt 合计(前6):', halves.slice(0, 6).map(h => byHalf[h].reduce((s, r) => s + r.pt, 0).toFixed(1)).join(' / '));
console.log('队伍:', teams.map(t => t.id + t.name + '(总分' + (teamTotal[t.id] || 0).toFixed(1) + ',选手' + players.filter(p => p.team === t.id).length + ')').join(' | '));

const ps = {};
records.forEach(r => {
  const o = ps[r.player] = ps[r.player] || { pt: 0, n: 0 };
  o.pt += r.pt; o.n++;
});
console.log('选手数(有成绩):', Object.keys(ps).length, '/ 名册', players.length);
console.log('TOP10:', Object.entries(ps).sort((a, b) => b[1].pt - a[1].pt).slice(0, 10)
  .map(([n, o]) => n + ' ' + o.pt.toFixed(1) + '(' + o.n + '半庄)').join(' | '));

// ---- 输出小程序数据模块 ----
const outDir = path.join(__dirname, '..', 'miniprogram', 'data');
fs.mkdirSync(outDir, { recursive: true });
const payload = { teams, players, records, schedule, notes, previews, phase };
const js = '// 由 tools/gen-data.js 从 L.league_完整备份.json 生成，请勿手改。\n'
  + '// 数据口径：pt = 单场半庄得点（已含违规扣分）；same half 内按 pt 降序即 1~4 位。\n'
  + 'module.exports = ' + JSON.stringify(payload) + ';\n';
fs.writeFileSync(path.join(outDir, 'league.js'), js, 'utf8');
console.log('已写入 miniprogram/data/league.js', (Buffer.byteLength(js) / 1024).toFixed(1) + 'KB');
