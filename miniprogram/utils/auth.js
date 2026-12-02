var stats = require('./stats.js');
var store = require('./leagueStore.js');
var hash = require('./hash.js');

var STORAGE_KEY = 'laoyu_current_player_v1';
var BY_TID_KEY = 'laoyu_player_by_tid_v1';
var ADMIN_KEY = 'laoyu_admin_session_v1';
// 本机绑定：记录这台设备上次登录过的选手，换绑别的 ID 需要管理员密码
var BOUND_KEY = 'laoyu_device_bound_v1';

// 管理员账号：只有这两个 ID 能进「录入 / 修改赛事」
var ADMIN_NAMES = ['伊吹萃香', '知弦'];
var ADMIN_SALT = 'l.league:';
// 口令以 sha256(ADMIN_SALT + 明文) 校验，代码里只保存摘要
var ADMIN_HASH = 'f6d7f80790734121f544407c0699dbbd59b3a7ab115feb1e8f3cb1f1b3df3cac';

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

function isAdminName(name) {
  return !!name && ADMIN_NAMES.indexOf(name) >= 0;
}

function passwordMatches(input) {
  return hash.sha256(ADMIN_SALT + String(input == null ? '' : input)) === ADMIN_HASH;
}

function markAdmin(name) {
  try {
    wx.setStorageSync(ADMIN_KEY, { name: name, at: Date.now() });
  } catch (e) {}
}

function clearAdminFlag() {
  try {
    wx.removeStorageSync(ADMIN_KEY);
  } catch (e) {}
}

// 管理员口令：本机存一份，重启后仍能同步云端；退出登录时清除
var ADMIN_PW_KEY = 'laoyu_admin_pw_v1';

function setMemoryPassword(pw) {
  if (typeof getApp === 'function') {
    var app = getApp();
    if (app && app.globalData) app.globalData.adminPassword = pw || '';
  }
}

function rememberAdminPassword(pw) {
  setMemoryPassword(pw);
  try {
    if (pw) {
      wx.setStorageSync(ADMIN_PW_KEY, pw);
    } else {
      wx.removeStorageSync(ADMIN_PW_KEY);
    }
  } catch (e) {}
}

// 启动时把本机存的口令放回内存（仅当本机仍是管理员登录态）
function restoreAdminPassword() {
  if (!isAdmin()) return;
  try {
    var pw = wx.getStorageSync(ADMIN_PW_KEY) || '';
    if (pw) setMemoryPassword(pw);
  } catch (e) {}
}

function getAdminPassword() {
  if (typeof getApp === 'function') {
    var app = getApp();
    if (app && app.globalData) return app.globalData.adminPassword || '';
  }
  return '';
}

// 本机绑定的选手 ID（退出登录不会清除，只有管理员密码验证通过后才换绑）
function getBoundName() {
  try {
    return wx.getStorageSync(BOUND_KEY) || '';
  } catch (e) {
    return '';
  }
}

function setBoundName(name) {
  try {
    wx.setStorageSync(BOUND_KEY, name || '');
  } catch (e) {}
}

// 是否拥有管理权限：当前登录 ID 在管理员名单内，且本次登录已通过密码验证
function isAdmin() {
  var name = getCurrentPlayerName();
  if (!isAdminName(name)) return false;
  try {
    var flag = wx.getStorageSync(ADMIN_KEY);
    return !!(flag && flag.name === name);
  } catch (e) {
    return false;
  }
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

// 登录：管理员账号必须带正确密码
function loginById(rawInput, password) {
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

  var bound = getBoundName();
  var switching = !!(bound && bound !== p.name);

  if (isAdminName(p.name) || switching) {
    if (!password) {
      return {
        ok: false,
        needPassword: true,
        switching: switching,
        boundName: bound,
        adminName: p.name,
        message: switching
          ? '本机已绑定「' + bound + '」，换账号需输入管理员密码'
          : '该账号为管理员，请输入管理员密码'
      };
    }
    if (!passwordMatches(password)) {
      return {
        ok: false,
        needPassword: true,
        switching: switching,
        boundName: bound,
        adminName: p.name,
        message: switching ? '管理员密码不正确，无法换账号' : '管理员密码不正确'
      };
    }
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

  if (isAdminName(p.name)) {
    markAdmin(p.name);
    rememberAdminPassword(password);
  } else {
    clearAdminFlag();
    rememberAdminPassword('');
  }

  // 登录成功即绑定本机（换绑其他 ID 才需要管理员密码）
  setBoundName(p.name);

  syncAppGlobal(p.name);
  return {
    ok: true,
    player: p,
    isAdmin: isAdminName(p.name)
  };
}

// 已登录但未验证管理员密码时，单独补验证
function verifyAdmin(name, password) {
  var current = getCurrentPlayerName();
  if (!name || name !== current) {
    return { ok: false, message: '请先登录该账号' };
  }
  if (!isAdminName(name)) {
    return { ok: false, message: '该账号没有管理权限' };
  }
  if (!password) {
    return { ok: false, message: '请输入管理员密码' };
  }
  if (!passwordMatches(password)) {
    return { ok: false, message: '管理员密码不正确' };
  }
  markAdmin(name);
  rememberAdminPassword(password);
  return { ok: true };
}

function logout() {
  clearAdminFlag();
  rememberAdminPassword('');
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
  ADMIN_NAMES: ADMIN_NAMES,
  isAdminName: isAdminName,
  isAdmin: isAdmin,
  getBoundName: getBoundName,
  getCurrentPlayerName: getCurrentPlayerName,
  getCurrentPlayer: getCurrentPlayer,
  loginById: loginById,
  getAdminPassword: getAdminPassword,
  restoreAdminPassword: restoreAdminPassword,
  verifyAdmin: verifyAdmin,
  logout: logout
};
