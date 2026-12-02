var BASE_LEAGUE = require('../data/league.js');

var BUILTIN_ID = 'laoyu_2026_10';
var BUILTIN_NAME = '捞鱼雀庄10月团队赛';

// 服务端热更新：用远端快照替换内置数据（离线时仍用包里这份）
function setBaseLeague(data, name) {
  if (!data || !Array.isArray(data.players) || !Array.isArray(data.records)) return false;
  BASE_LEAGUE = data;
  if (name) BUILTIN_NAME = String(name);
  bumpVersion();
  return true;
}

var KEY_ACTIVE_TID = 'laoyu_active_tid_v1';
var KEY_BUILTIN_PATCH = 'laoyu_builtin_patch_v1';
var KEY_CUSTOM_LIST = 'laoyu_custom_tournaments_v1';

var _version = 1;

function bumpVersion() {
  _version += 1;
}

function getVersion() {
  return _version;
}

function safeGetStorage(key, fallback) {
  try {
    var val = wx.getStorageSync(key);
    return val === '' || val === undefined || val === null ? fallback : val;
  } catch (e) {
    return fallback;
  }
}

function safeSetStorage(key, val) {
  try {
    wx.setStorageSync(key, val);
  } catch (e) {}
}

function safeRemoveStorage(key) {
  try {
    wx.removeStorageSync(key);
  } catch (e) {}
}

function cloneObj(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function round1(n) {
  var v = Math.round(Number(n || 0) * 10) / 10;
  return v === 0 ? 0 : v;
}

function getBuiltInPatch() {
  var p = safeGetStorage(KEY_BUILTIN_PATCH, null);
  if (!p || typeof p !== 'object') {
    return {
      replacedHalves: {},
      addedPlayers: [],
      addedSchedule: [],
      notesPatch: {}
    };
  }
  return {
    replacedHalves: p.replacedHalves && typeof p.replacedHalves === 'object' ? p.replacedHalves : {},
    addedPlayers: Array.isArray(p.addedPlayers) ? p.addedPlayers : [],
    addedSchedule: Array.isArray(p.addedSchedule) ? p.addedSchedule : [],
    notesPatch: p.notesPatch && typeof p.notesPatch === 'object' ? p.notesPatch : {}
  };
}

function saveBuiltInPatch(patch) {
  safeSetStorage(KEY_BUILTIN_PATCH, patch);
  bumpVersion();
}

function hasBuiltInPatch() {
  var p = getBuiltInPatch();
  return (
    Object.keys(p.replacedHalves).length > 0 ||
    p.addedPlayers.length > 0 ||
    p.addedSchedule.length > 0 ||
    Object.keys(p.notesPatch).length > 0
  );
}

function resetBuiltInPatch() {
  safeRemoveStorage(KEY_BUILTIN_PATCH);
  bumpVersion();
}

function getCustomTournaments() {
  var list = safeGetStorage(KEY_CUSTOM_LIST, []);
  return Array.isArray(list) ? list : [];
}

function saveCustomTournaments(list) {
  safeSetStorage(KEY_CUSTOM_LIST, list);
  bumpVersion();
}

function buildMergedBuiltInData() {
  var data = cloneObj(BASE_LEAGUE);
  var patch = getBuiltInPatch();

  // 合并新增队员
  var pExist = {};
  var i;
  for (i = 0; i < data.players.length; i++) {
    pExist[data.players[i].name.toLowerCase()] = true;
  }
  for (i = 0; i < patch.addedPlayers.length; i++) {
    var ap = patch.addedPlayers[i];
    if (ap && ap.name && !pExist[ap.name.toLowerCase()]) {
      data.players.push({ name: ap.name, team: ap.team });
      pExist[ap.name.toLowerCase()] = true;
    }
  }

  // 合并新增赛程
  for (i = 0; i < patch.addedSchedule.length; i++) {
    data.schedule.push(cloneObj(patch.addedSchedule[i]));
  }

  // 合并赛果覆盖/新增（按 half 替换）
  var replacedMap = patch.replacedHalves || {};
  var replacedKeys = Object.keys(replacedMap);
  if (replacedKeys.length) {
    var filteredRecords = [];
    for (i = 0; i < data.records.length; i++) {
      var r = data.records[i];
      if (!replacedMap[String(r.half)]) {
        filteredRecords.push(r);
      }
    }
    for (i = 0; i < replacedKeys.length; i++) {
      var hk = replacedKeys[i];
      var rows = replacedMap[hk] || [];
      for (var j = 0; j < rows.length; j++) {
        filteredRecords.push(cloneObj(rows[j]));
      }
    }
    filteredRecords.sort(function (a, b) {
      return (a.half - b.half) || (b.pt - a.pt);
    });
    data.records = filteredRecords;
  }

  // 合并备注补丁
  var noteKeys = Object.keys(patch.notesPatch || {});
  if (noteKeys.length) {
    data.notes = data.notes || {};
    for (i = 0; i < noteKeys.length; i++) {
      var nk = noteKeys[i];
      var nv = patch.notesPatch[nk];
      if (nv && String(nv).trim()) {
        data.notes[nk] = String(nv).trim();
      } else {
        delete data.notes[nk];
      }
    }
  }

  return data;
}

function getTournamentData(tid) {
  var targetId = tid || getActiveTournamentId();
  if (targetId === BUILTIN_ID) {
    return {
      id: BUILTIN_ID,
      name: BUILTIN_NAME,
      subtitle: '内置联赛 · 可录入/更新赛果',
      builtIn: true,
      data: buildMergedBuiltInData()
    };
  }
  var customs = getCustomTournaments();
  for (var i = 0; i < customs.length; i++) {
    if (customs[i].id === targetId) {
      return cloneObj(customs[i]);
    }
  }
  return {
    id: BUILTIN_ID,
    name: BUILTIN_NAME,
    subtitle: '内置联赛 · 可录入/更新赛果',
    builtIn: true,
    data: buildMergedBuiltInData()
  };
}

function getActiveTournamentId() {
  var tid = safeGetStorage(KEY_ACTIVE_TID, BUILTIN_ID);
  if (!tid || tid === BUILTIN_ID) return BUILTIN_ID;
  var customs = getCustomTournaments();
  for (var i = 0; i < customs.length; i++) {
    if (customs[i].id === tid) return tid;
  }
  safeSetStorage(KEY_ACTIVE_TID, BUILTIN_ID);
  return BUILTIN_ID;
}

function setActiveTournamentId(tid) {
  var resolved = BUILTIN_ID;
  if (tid && tid !== BUILTIN_ID) {
    var customs = getCustomTournaments();
    for (var i = 0; i < customs.length; i++) {
      if (customs[i].id === tid) {
        resolved = tid;
        break;
      }
    }
  }
  safeSetStorage(KEY_ACTIVE_TID, resolved);
  bumpVersion();
  return resolved;
}

function getActiveTournament() {
  return getTournamentData(getActiveTournamentId());
}

function summarizeTournament(tObj, activeId) {
  var d = tObj.data || {};
  var teams = d.teams || [];
  var players = d.players || [];
  var records = d.records || [];
  var schedule = d.schedule || [];

  var halfSet = {};
  var i;
  for (i = 0; i < records.length; i++) {
    halfSet[String(records[i].half)] = true;
  }
  var doneHalves = Object.keys(halfSet).length;
  var totalHalves = 0;
  for (i = 0; i < schedule.length; i++) {
    totalHalves += (schedule[i].halves || []).length;
  }
  if (totalHalves < doneHalves) totalHalves = doneHalves;
  var pct = totalHalves ? Math.round(doneHalves / totalHalves * 100) : 0;

  var activeStage = (d.phase && d.phase.active) || 'regular';
  var stageName = activeStage === 'semi' ? '半决赛' : (activeStage === 'final' ? '决赛' : '常规赛');

  return {
    id: tObj.id,
    name: tObj.name,
    subtitle: tObj.subtitle || '',
    builtIn: !!tObj.builtIn,
    isActive: tObj.id === activeId,
    stageName: stageName,
    teamCount: teams.length,
    playerCount: players.length,
    doneHalves: doneHalves,
    totalHalves: totalHalves,
    pct: pct,
    hasLocalPatch: tObj.builtIn ? hasBuiltInPatch() : false
  };
}

function listTournaments() {
  var activeId = getActiveTournamentId();
  var out = [];
  out.push(summarizeTournament(getTournamentData(BUILTIN_ID), activeId));
  var customs = getCustomTournaments();
  for (var i = 0; i < customs.length; i++) {
    out.push(summarizeTournament(customs[i], activeId));
  }
  return out;
}

function makeTeamIds(count) {
  var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var ids = [];
  for (var i = 0; i < count; i++) {
    ids.push(i < letters.length ? letters.charAt(i) : 'T' + (i + 1));
  }
  return ids;
}

function createTournament(opts) {
  var name = String((opts && opts.name) || '').trim();
  if (!name) {
    return { ok: false, message: '请输入比赛名称' };
  }
  var stage = (opts && opts.stage) || 'regular';
  var copyFromId = (opts && opts.copyFromId) || '';
  var teams = [];
  var players = [];

  if (copyFromId) {
    var src = getTournamentData(copyFromId);
    teams = cloneObj(src.data.teams || []);
    players = cloneObj(src.data.players || []);
  } else {
    var rawNames = Array.isArray(opts && opts.customTeamNames) ? opts.customTeamNames : [];
    var seen = {};
    var cleanNames = [];
    for (var i = 0; i < rawNames.length; i++) {
      var tn = String(rawNames[i] || '').trim();
      if (!tn) continue;
      if (seen[tn]) continue;
      seen[tn] = true;
      cleanNames.push(tn);
    }
    if (cleanNames.length < 4) {
      return { ok: false, message: '至少需要填写 4 支不重名的队伍（每行一个队名）' };
    }
    var ids = makeTeamIds(cleanNames.length);
    for (var j = 0; j < cleanNames.length; j++) {
      teams.push({ id: ids[j], name: cleanNames[j] });
    }
  }

  var newId = 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  var newItem = {
    id: newId,
    name: name,
    subtitle: copyFromId ? '沿用既有队伍与选手名册' : '自定义队伍',
    builtIn: false,
    createdAt: Date.now(),
    data: {
      teams: teams,
      players: players,
      records: [],
      schedule: [],
      notes: {},
      previews: [],
      phase: {
        active: stage,
        closed: { regular: false, semi: false, final: false },
        qualified: {}
      }
    }
  };

  var customs = getCustomTournaments();
  customs.push(newItem);
  saveCustomTournaments(customs);
  if (!opts || opts.setActive !== false) {
    setActiveTournamentId(newId);
  }
  return { ok: true, tournament: newItem };
}

function updateTournamentName(tid, newName) {
  var name = String(newName || '').trim();
  if (!name) return { ok: false, message: '比赛名称不能为空' };
  if (tid === BUILTIN_ID) {
    return { ok: false, message: '内置比赛名称不支持修改' };
  }
  var customs = getCustomTournaments();
  for (var i = 0; i < customs.length; i++) {
    if (customs[i].id === tid) {
      customs[i].name = name;
      saveCustomTournaments(customs);
      return { ok: true };
    }
  }
  return { ok: false, message: '未找到该比赛' };
}

function deleteCustomTournament(tid) {
  if (!tid || tid === BUILTIN_ID) {
    return { ok: false, message: '内置赛事不可删除' };
  }
  var customs = getCustomTournaments();
  var next = [];
  var removed = false;
  for (var i = 0; i < customs.length; i++) {
    if (customs[i].id === tid) {
      removed = true;
    } else {
      next.push(customs[i]);
    }
  }
  if (!removed) return { ok: false, message: '未找到该比赛' };
  saveCustomTournaments(next);
  if (getActiveTournamentId() === tid) {
    setActiveTournamentId(BUILTIN_ID);
  }
  return { ok: true };
}

function getMaxHalfNumber(data) {
  var maxH = 0;
  var i;
  var sched = data.schedule || [];
  for (i = 0; i < sched.length; i++) {
    var hs = sched[i].halves || [];
    for (var j = 0; j < hs.length; j++) {
      if (hs[j] > maxH) maxH = hs[j];
    }
  }
  var recs = data.records || [];
  for (i = 0; i < recs.length; i++) {
    if (recs[i].half > maxH) maxH = recs[i].half;
  }
  return maxH;
}

function addScheduleDay(tid, opts) {
  var targetId = tid || getActiveTournamentId();
  var tObj = getTournamentData(targetId);
  var date = String((opts && opts.date) || '').trim();
  var time = String((opts && opts.time) || '').trim();
  var stage = (opts && opts.stage) || (tObj.data.phase && tObj.data.phase.active) || 'regular';
  var teamIds = Array.isArray(opts && opts.teamIds) ? opts.teamIds : [];
  var halfCount = opts && Number(opts.halfCount) === 1 ? 1 : 2;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, message: '请选择有效的比赛日期' };
  }

  var validTeamMap = {};
  var i;
  for (i = 0; i < (tObj.data.teams || []).length; i++) {
    validTeamMap[tObj.data.teams[i].id] = true;
  }

  var uniqueTeams = {};
  var cleanTeams = [];
  for (i = 0; i < teamIds.length; i++) {
    var id = teamIds[i];
    if (!validTeamMap[id] || uniqueTeams[id]) continue;
    uniqueTeams[id] = true;
    cleanTeams.push(id);
  }
  if (cleanTeams.length !== 4) {
    return { ok: false, message: '请选择 4 支不重复的参赛队伍' };
  }

  var maxH = getMaxHalfNumber(tObj.data);
  var halves = [];
  for (i = 1; i <= halfCount; i++) {
    halves.push(maxH + i);
  }

  var newDay = {
    stage: stage,
    date: date,
    teams: cleanTeams,
    halves: halves,
    time: time
  };

  if (targetId === BUILTIN_ID) {
    var patch = getBuiltInPatch();
    patch.addedSchedule.push(newDay);
    saveBuiltInPatch(patch);
  } else {
    var customs = getCustomTournaments();
    for (i = 0; i < customs.length; i++) {
      if (customs[i].id === targetId) {
        customs[i].data.schedule.push(newDay);
        break;
      }
    }
    saveCustomTournaments(customs);
  }

  return { ok: true, day: newDay };
}

function saveHalfResult(tid, opts) {
  var targetId = tid || getActiveTournamentId();
  var tObj = getTournamentData(targetId);
  var half = Number(opts && opts.half);
  var date = String((opts && opts.date) || '').trim();
  var stage = (opts && opts.stage) || 'regular';
  var entries = Array.isArray(opts && opts.entries) ? opts.entries : [];
  var hasNoteArg = opts && Object.prototype.hasOwnProperty.call(opts, 'note');
  var noteText = hasNoteArg ? String(opts.note || '').trim() : '';

  if (!half || half < 1) {
    return { ok: false, message: '无效的半庄场次编号' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, message: '无效的比赛日期' };
  }
  if (entries.length !== 4) {
    return { ok: false, message: '每半庄必须录入 4 名选手成绩' };
  }

  // 查找对应赛程以校验锁定队伍
  var scheduledTeams = null;
  var i;
  var sched = tObj.data.schedule || [];
  for (i = 0; i < sched.length; i++) {
    if ((sched[i].halves || []).indexOf(half) !== -1) {
      scheduledTeams = sched[i].teams || [];
      break;
    }
  }

  var teamMap = {};
  for (i = 0; i < (tObj.data.teams || []).length; i++) {
    teamMap[tObj.data.teams[i].id] = tObj.data.teams[i].name;
  }

  var existingPlayerByLower = {};
  for (i = 0; i < (tObj.data.players || []).length; i++) {
    var ep = tObj.data.players[i];
    existingPlayerByLower[ep.name.toLowerCase()] = ep;
  }

  var usedPlayers = {};
  var usedTeams = {};
  var cleanRecords = [];
  var newPlayers = [];

  for (i = 0; i < entries.length; i++) {
    var row = entries[i] || {};
    var rawPlayer = String(row.player || '').trim();
    if (!rawPlayer) {
      return { ok: false, message: '第 ' + (i + 1) + ' 席位未填写选手 ID' };
    }
    var canonicalName = rawPlayer;
    var resolvedTeam = String(row.team || '').trim();

    var matched = existingPlayerByLower[rawPlayer.toLowerCase()];
    if (matched) {
      canonicalName = matched.name;
      resolvedTeam = matched.team;
    } else {
      if (!resolvedTeam || !teamMap[resolvedTeam]) {
        return { ok: false, message: '新选手「' + rawPlayer + '」请选择所属队伍' };
      }
      newPlayers.push({ name: canonicalName, team: resolvedTeam });
    }

    if (usedPlayers[canonicalName.toLowerCase()]) {
      return { ok: false, message: '选手「' + canonicalName + '」重复录入' };
    }
    usedPlayers[canonicalName.toLowerCase()] = true;

    if (!resolvedTeam || !teamMap[resolvedTeam]) {
      return { ok: false, message: '选手「' + canonicalName + '」未匹配到有效队伍' };
    }
    if (scheduledTeams && scheduledTeams.indexOf(resolvedTeam) === -1) {
      return { ok: false, message: '选手「' + canonicalName + '」所属队伍（' + teamMap[resolvedTeam] + '）不在本场赛程的 4 支队伍中' };
    }
    if (usedTeams[resolvedTeam]) {
      return { ok: false, message: '队伍「' + teamMap[resolvedTeam] + '」在同半庄出现多次，每队只能出战 1 人' };
    }
    usedTeams[resolvedTeam] = true;

    var ptNum = Number(row.pt);
    if (row.pt === '' || row.pt === null || row.pt === undefined || isNaN(ptNum) || !isFinite(ptNum)) {
      return { ok: false, message: '请为「' + canonicalName + '」填写正确的分数（如 +35.2 或 -18.4）' };
    }

    cleanRecords.push({
      date: date,
      half: half,
      team: resolvedTeam,
      player: canonicalName,
      pt: round1(ptNum),
      stage: stage
    });
  }

  cleanRecords.sort(function (a, b) {
    return b.pt - a.pt;
  });

  if (targetId === BUILTIN_ID) {
    var patch = getBuiltInPatch();
    patch.replacedHalves[String(half)] = cleanRecords;
    for (i = 0; i < newPlayers.length; i++) {
      patch.addedPlayers.push(newPlayers[i]);
    }
    if (hasNoteArg) {
      patch.notesPatch[stage + ':' + date] = noteText;
    }
    saveBuiltInPatch(patch);
  } else {
    var customs = getCustomTournaments();
    for (i = 0; i < customs.length; i++) {
      if (customs[i].id === targetId) {
        var td = customs[i].data;
        for (var np = 0; np < newPlayers.length; np++) {
          td.players.push(newPlayers[np]);
        }
        var kept = [];
        for (var ri = 0; ri < td.records.length; ri++) {
          if (td.records[ri].half !== half) {
            kept.push(td.records[ri]);
          }
        }
        for (var ci = 0; ci < cleanRecords.length; ci++) {
          kept.push(cleanRecords[ci]);
        }
        kept.sort(function (a, b) {
          return (a.half - b.half) || (b.pt - a.pt);
        });
        td.records = kept;
        if (hasNoteArg) {
          td.notes = td.notes || {};
          if (noteText) {
            td.notes[stage + ':' + date] = noteText;
          } else {
            delete td.notes[stage + ':' + date];
          }
        }
        break;
      }
    }
    saveCustomTournaments(customs);
  }

  return { ok: true, half: half, records: cleanRecords };
}

function exportTournamentJson(tid) {
  var t = getTournamentData(tid || getActiveTournamentId());
  return JSON.stringify({
    name: t.name,
    subtitle: t.subtitle,
    data: t.data
  }, null, 2);
}

function importTournamentJson(jsonStr, setActive) {
  var parsed;
  try {
    parsed = JSON.parse(String(jsonStr || '').trim());
  } catch (e) {
    return { ok: false, message: 'JSON 格式解析失败，请确认粘贴内容完整' };
  }
  var payload = parsed && parsed.data ? parsed.data : parsed;
  if (!payload || !Array.isArray(payload.teams) || !Array.isArray(payload.players) || !Array.isArray(payload.records) || !Array.isArray(payload.schedule)) {
    return { ok: false, message: 'JSON 缺少 teams / players / records / schedule 字段' };
  }
  var name = String((parsed && parsed.name) || '导入赛事 ' + (new Date().getMonth() + 1) + '月').trim();
  var newId = 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  var newItem = {
    id: newId,
    name: name,
    subtitle: (parsed && parsed.subtitle) || 'JSON 导入赛事',
    builtIn: false,
    createdAt: Date.now(),
    data: {
      teams: payload.teams,
      players: payload.players,
      records: payload.records,
      schedule: payload.schedule,
      notes: payload.notes || {},
      previews: payload.previews || [],
      phase: payload.phase || { active: 'regular', closed: {}, qualified: {} }
    }
  };
  var customs = getCustomTournaments();
  customs.push(newItem);
  saveCustomTournaments(customs);
  if (setActive !== false) {
    setActiveTournamentId(newId);
  }
  return { ok: true, tournament: newItem };
}

module.exports = {
  BUILTIN_ID: BUILTIN_ID,
  BUILTIN_NAME: BUILTIN_NAME,
  setBaseLeague: setBaseLeague,
  getVersion: getVersion,
  listTournaments: listTournaments,
  getActiveTournamentId: getActiveTournamentId,
  setActiveTournamentId: setActiveTournamentId,
  getTournamentData: getTournamentData,
  getActiveTournament: getActiveTournament,
  createTournament: createTournament,
  updateTournamentName: updateTournamentName,
  deleteCustomTournament: deleteCustomTournament,
  addScheduleDay: addScheduleDay,
  saveHalfResult: saveHalfResult,
  resetBuiltInPatch: resetBuiltInPatch,
  hasBuiltInPatch: hasBuiltInPatch,
  exportTournamentJson: exportTournamentJson,
  importTournamentJson: importTournamentJson
};
