var stats = require('./stats.js');
var store = require('./leagueStore.js');

var STORAGE_KEY = 'laoyu_current_player_v1';
var BY_TID_KEY = 'laoyu_player_by_tid_v1';

function syncAppGlobal(name) {
  if (typeof getApp === 'function') {
    var app = getApp();
    if (app && app.globalData) {
      app.globalData.currentPlayerName = name || '';
    }
  }
}

function getMap() {
  try {
    var m = wx.getStorageSync(BY_TID_KEY);
    return m && typeof m === 'object' ? m : {};
  } catch (e) {
    return {};
  }
}

function setMap(m) {
  try {
    wx.setStorageSync(BY_TID_KEY, m);
  } catch (e) {}
}

function getCurrentPlayerName() {
  var tid = store.getActiveTournamentId();
  var map = getMap();
  var stored = map[tid] || '';

  if (!stored && tid === store.BUILTIN_ID) {
    try {
      stored = wx.getStorageSync(STORAGE_KEY) || '';
    } catch (e) {
      stored = '';
    }
  }

  if (!stored) return '';
  var p = stats.findPlayerByInput(stored);
  if (!p) {
    return '';
  }
  return p.name;
}

function getCurrentPlayer() {
  var name = getCurrentPlayerName();
  if (!name) return null;
  return stats.getPlayer(name);
}

function loginById(rawInput) {
  var trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      message: '请输入你的选手 ID'
    };
  }
  var p = stats.findPlayerByInput(trimmed);
  if (!p) {
    return {
      ok: false,
      message: '未找到选手「' + trimmed + '」，请核对拼写或从下方队伍名册点选'
    };
  }
  var tid = store.getActiveTournamentId();
  var map = getMap();
  map[tid] = p.name;
  setMap(map);
  if (tid === store.BUILTIN_ID) {
    try {
      wx.setStorageSync(STORAGE_KEY, p.name);
    } catch (e) {}
  }
  syncAppGlobal(p.name);
  return {
    ok: true,
    player: p
  };
}

function logout() {
  var tid = store.getActiveTournamentId();
  var map = getMap();
  if (map[tid]) {
    delete map[tid];
    setMap(map);
  }
  if (tid === store.BUILTIN_ID) {
    try {
      wx.removeStorageSync(STORAGE_KEY);
    } catch (e2) {}
  }
  syncAppGlobal('');
}

module.exports = {
  STORAGE_KEY: STORAGE_KEY,
  getCurrentPlayerName: getCurrentPlayerName,
  getCurrentPlayer: getCurrentPlayer,
  loginById: loginById,
  logout: logout
};
