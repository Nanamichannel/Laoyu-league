// 云函数：管理员录赛果 + 玩家头像写入
// 部署：微信开发者工具 → 右键 cloudfunctions/league → 上传并部署（云端安装依赖）
const cloud = require('wx-server-sdk');
const crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const SALT = 'l.league:';
// sha256('l.league:' + 管理员口令)，明文不落库
const ADMIN_HASH = 'f6d7f80790734121f544407c0699dbbd59b3a7ab115feb1e8f3cb1f1b3df3cac';

function isAdmin(pw) {
  return crypto.createHash('sha256').update(SALT + String(pw || '')).digest('hex') === ADMIN_HASH;
}

async function readSnap() {
  const res = await db.collection('snapshots').doc('builtin').get();
  return res.data;
}

exports.main = async function (event) {
  const action = event && event.action;
  try {
    if (action === 'saveResult') return await saveResult(event);
    if (action === 'saveAvatar') return await saveAvatar(event);
    return { ok: false, message: 'unknown action' };
  } catch (e) {
    return { ok: false, message: (e && e.message) || '云函数异常' };
  }
};

async function saveResult(event) {
  if (!isAdmin(event.password)) return { ok: false, message: '管理员口令错误' };

  const half = Number(event.half);
  const date = String(event.date || '');
  const entries = Array.isArray(event.entries) ? event.entries : [];
  if (!half || half < 1) return { ok: false, message: '半庄号无效' };
  if (entries.length < 2) return { ok: false, message: '至少 2 名选手' };

  const rows = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const player = String(e.player || '').trim();
    const team = String(e.team || '').trim();
    const pt = Math.round(Number(e.pt) * 10) / 10;
    if (!player || !team || !isFinite(pt)) return { ok: false, message: '第 ' + (i + 1) + ' 位数据不完整' };
    rows.push({ player: player, team: team, pt: pt });
  }

  rows.sort(function (a, b) { return b.pt - a.pt; });
  for (let i = 0; i < rows.length; i++) {
    rows[i].rank = (i > 0 && rows[i - 1].pt === rows[i].pt) ? rows[i - 1].rank : i + 1;
  }

  const snap = await readSnap();
  const keep = (snap.records || []).filter(function (r) { return r.half !== half; });
  const added = rows.map(function (r) {
    return { date: date, half: half, stage: event.stage || 'regular', team: r.team, player: r.player, pt: r.pt, rank: r.rank };
  });
  const records = keep.concat(added).sort(function (a, b) { return a.half - b.half || b.pt - a.pt; });

  const version = (snap.version || 0) + 1;
  const updatedAt = new Date().toISOString();

  await db.collection('snapshots').doc('builtin').update({
    data: { records: records, version: version, updatedAt: updatedAt }
  });

  return { ok: true, half: half, count: rows.length, version: version };
}

async function saveAvatar(event) {
  const name = String(event.name || '').trim();
  const fileID = String(event.fileID || '');
  if (!name) return { ok: false, message: '缺少选手名' };
  if (!fileID) return { ok: false, message: '缺少文件 ID' };

  const snap = await readSnap();
  const avatars = snap.avatars || {};
  avatars[name] = fileID;

  const version = (snap.version || 0) + 1;
  await db.collection('snapshots').doc('builtin').update({
    data: { avatars: avatars, version: version, updatedAt: new Date().toISOString() }
  });

  return { ok: true, name: name, fileID: fileID, version: version };
}
