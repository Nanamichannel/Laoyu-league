// 把服务端数据导出成「云开发可直接导入」的快照文件
// 用法：node tools/export-cloud.js
// 产物：server/cloud/snapshots.json （每行一个 JSON，导入到 snapshots 集合）
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
process.env.LEAGUE_DATA_DIR = process.env.LEAGUE_DATA_DIR || path.join(ROOT, 'server', 'data');

const league = require(path.join(ROOT, 'server', 'league.js'));

const db = league.load();
if (!db.tournaments.length) {
  console.error('没有比赛数据，先跑 tools/migrate-accounts.js');
  process.exit(1);
}

const t = db.tournaments.find((x) => x.id === db.activeTournamentId) || db.tournaments[0];
const legacy = league.toLegacy(t);

const doc = Object.assign({ _id: 'builtin' }, legacy, {
  snapshotVersion: db.version,
  updatedAt: db.updatedAt,
  source: 'tools/export-cloud.js'
});

const outDir = path.join(ROOT, 'server', 'cloud');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'snapshots.json');
fs.writeFileSync(out, JSON.stringify(doc) + '\n', 'utf8');

console.log('比赛：', doc.name);
console.log('队伍/选手/成绩：', doc.teams.length, doc.players.length, doc.records.length);
console.log('文件：', out, (fs.statSync(out).size / 1024).toFixed(1) + 'KB');
