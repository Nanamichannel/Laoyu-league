// 交接用：把备份数据整理成自包含的数据集，并输出对账基准
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = process.argv[2] || path.join(ROOT, 'data', 'league.backup.json');
const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'));

// 1) 原始备份原样复制进工作区（源即工作区备份时跳过）
const dataDir = path.join(ROOT, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const backupPath = path.join(dataDir, 'league.backup.json');
if (path.resolve(SRC) !== path.resolve(backupPath)) {
  fs.copyFileSync(SRC, backupPath);
}

// 2) 清洗版（JSON，跨语言可用）
const clean = {
  meta: {
    generatedAt: new Date().toISOString(),
    source: path.basename(SRC),
    ptUnit: 'PT（每半庄四人增减合计为 0，违规扣分已计入）',
    rankRule: '优先使用录入的 rank（允许并列）；缺失时按同一半庄内 pt 降序推导 1~4 位'
  },
  teams: raw.teams,
  players: raw.players,
  records: raw.records.map(r => ({
    date: r.date, half: r.half, stage: r.stage || 'regular',
    team: r.team, player: r.player, pt: Math.round(r.pt * 10) / 10,
    rank: r.rank || 0
  })),
  schedule: raw.schedule,
  previews: raw.previews || [],
  notes: raw.notes || {},
  phase: raw.phase
};
fs.writeFileSync(path.join(dataDir, 'league.clean.json'), JSON.stringify(clean, null, 2), 'utf8');

// 3) 对账基准
const byHalf = {};
clean.records.forEach(r => { (byHalf[r.half] = byHalf[r.half] || []).push(r); });
const halfNums = Object.keys(byHalf).map(Number).sort((a, b) => a - b);
const teamName = {};
clean.teams.forEach(t => teamName[t.id] = t.name);

const pMap = {};
clean.players.forEach(p => pMap[p.name] = { name: p.name, team: p.team, total: 0, n: 0, r: [0, 0, 0, 0] });
halfNums.forEach(h => {
  byHalf[h].slice().sort((a, b) => b.pt - a.pt).forEach((r, i) => {
    const p = pMap[r.player];
    if (!p) return;
    const rank = (r.rank && r.rank >= 1) ? r.rank : i + 1; // 采用录入顺位，支持并列
    p.total += r.pt; p.n++; p.r[rank - 1]++;
  });
});
const players = Object.values(pMap).filter(p => p.n).map(p => {
  p.total = Math.round(p.total * 10) / 10;
  p.avg = Math.round(p.total / p.n * 10) / 10;
  p.first = p.r[0]; p.top2 = p.r[0] + p.r[1];
  p.firstRate = Math.round(p.r[0] / p.n * 100);
  return p;
}).sort((a, b) => b.total - a.total || b.avg - a.avg);

const teams = clean.teams.map(t => {
  const ms = players.filter(p => p.team === t.id);
  const total = Math.round(ms.reduce((s, p) => s + p.total, 0) * 10) / 10;
  const n = ms.reduce((s, p) => s + p.n, 0);
  return { id: t.id, name: t.name, total, n, avg: Math.round(total / n * 10) / 10, members: ms.length };
}).sort((a, b) => b.total - a.total);

// 校验
const checks = [];
checks.push(['半庄总数', halfNums.length]);
checks.push(['每半庄人数', [...new Set(halfNums.map(h => byHalf[h].length))].join(',')]);
checks.push(['半庄内队伍是否唯一', halfNums.every(h => new Set(byHalf[h].map(r => r.team)).size === 4)]);
checks.push(['半庄 pt 合计非零的半庄', halfNums.filter(h => Math.abs(byHalf[h].reduce((s, r) => s + r.pt, 0)) > 0.05).map(h => h + '(' + byHalf[h].reduce((s, r) => s + r.pt, 0).toFixed(1) + ')').join(' ')]);
checks.push(['记录数', clean.records.length]);
checks.push(['赛程天数/总半庄', clean.schedule.length + ' / ' + clean.schedule.reduce((s, x) => s + x.halves.length, 0)]);
checks.push(['存在并列顺位的半庄', halfNums.filter(h => new Set(byHalf[h].map(r => r.rank).filter(Boolean)).size < byHalf[h].length).join(' ') || '无']);

const lines = [];
lines.push('# 对账基准（由 tools/export-handoff.js 生成，勿手改）', '');
lines.push('## 校验', '');
checks.forEach(c => lines.push('- ' + c[0] + '：' + c[1]));
lines.push('', '## 队伍榜（按总 PT）', '', '| # | 队伍 | 总分 | 半庄数 | 场均 | 队员 |', '|---|---|---|---|---|---|');
teams.forEach((t, i) => lines.push(`| ${i + 1} | ${t.name} (${t.id}) | ${t.total.toFixed(1)} | ${t.n} | ${t.avg.toFixed(1)} | ${t.members} |`));
lines.push('', '## 选手榜（前 20）', '', '| # | 选手 | 队伍 | 总分 | 半庄 | 场均 | 一位 | 一位率 |', '|---|---|---|---|---|---|---|---|');
players.slice(0, 20).forEach((p, i) => lines.push(`| ${i + 1} | ${p.name} | ${teamName[p.team]} | ${p.total.toFixed(1)} | ${p.n} | ${p.avg.toFixed(1)} | ${p.first} | ${p.firstRate}% |`));
lines.push('', '## 全量选手（' + players.length + ' 人）', '', '| 选手 | 队伍 | 总分 | 半庄 | 场均 | 顺位 1/2/3/4 |', '|---|---|---|---|---|---|');
players.forEach(p => lines.push(`| ${p.name} | ${teamName[p.team]} | ${p.total.toFixed(1)} | ${p.n} | ${p.avg.toFixed(1)} | ${p.r.join('/')} |`));

const docsDir = path.join(ROOT, 'docs');
fs.mkdirSync(docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, '对账基准.md'), lines.join('\n') + '\n', 'utf8');

console.log(lines.slice(0, 24).join('\n'));
console.log('\n--- 文件 ---');
console.log('data/league.backup.json', (fs.statSync(path.join(dataDir, 'league.backup.json')).size / 1024).toFixed(1) + 'KB');
console.log('data/league.clean.json', (fs.statSync(path.join(dataDir, 'league.clean.json')).size / 1024).toFixed(1) + 'KB');
console.log('docs/对账基准.md ok');
