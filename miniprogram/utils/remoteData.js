// 远端赛程数据：不更新版本也能加比赛/选手/成绩
// 优先用服务器 /api/league/builtin，失败时用本地缓存，再失败用代码包里的数据。
var config = require('../config.js');
var store = require('./leagueStore.js');
var stats = require('./stats.js');

var CACHE_KEY = 'laoyu_remote_league_v1';
var META_KEY = 'laoyu_remote_league_meta_v1';

function baseUrl() {
  return String(config.API_BASE || '').replace(/\/+$/, '');
}

function cloudEnabled() {
  return !!(config.CLOUD_ENV && typeof wx !== 'undefined' && wx.cloud);
}

function enabled() {
  return cloudEnabled() || !!baseUrl();
}

var cloudInited = false;

function initCloud() {
  if (!cloudEnabled() || cloudInited) return;
  wx.cloud.init({ env: config.CLOUD_ENV, traceUser: true });
  cloudInited = true;
}

function saveCache(d) {
  try {
    wx.setStorageSync(CACHE_KEY, d);
    wx.setStorageSync(META_KEY, { version: d.version || 0, updatedAt: d.updatedAt || '', at: Date.now() });
  } catch (e) {}
}

// 云开发模式：读 snapshots/builtin 这一条快照，一次请求拿全量
function fetchCloud(cb) {
  initCloud();
  wx.cloud.database().collection('snapshots').doc('builtin').get({
    success: function (res) {
      var d = res && res.data;
      if (d && d.players && d.records) {
        saveCache(d);
        apply(d);
        cb({ ok: true, data: d, source: 'cloud' });
      } else {
        cb({ ok: false, message: '快照格式异常' });
      }
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '云数据库读取失败' });
    }
  });
}

function readCache() {
  try {
    var d = wx.getStorageSync(CACHE_KEY);
    return d && d.players ? d : null;
  } catch (e) {
    return null;
  }
}

function readMeta() {
  try {
    return wx.getStorageSync(META_KEY) || null;
  } catch (e) {
    return null;
  }
}

// 把远端数据装进 store，并让统计缓存失效
function apply(data) {
  if (!data || !Array.isArray(data.players) || !Array.isArray(data.records)) return false;
  var ok = store.setBaseLeague(data, data.name);
  if (ok) stats.invalidateCache();
  return ok;
}

// 启动时先同步缓存（不发请求也能立刻用最新一份）
function loadCache() {
  var d = readCache();
  if (!d) return false;
  return apply(d);
}

// 拉取远端；成功写缓存
function fetchRemote(cb) {
  cb = cb || function () {};
  if (cloudEnabled()) {
    fetchCloud(cb);
    return;
  }
  if (!enabled()) {
    cb({ ok: false, message: '未配置数据源' });
    return;
  }
  wx.request({
    url: baseUrl() + '/api/league/builtin',
    method: 'GET',
    timeout: 8000,
    success: function (res) {
      var d = res && res.data;
      if (res.statusCode === 200 && d && d.players && d.records) {
        try {
          wx.setStorageSync(CACHE_KEY, d);
          wx.setStorageSync(META_KEY, { version: d.version || 0, updatedAt: d.updatedAt || '', at: Date.now() });
        } catch (e) {}
        apply(d);
        cb({ ok: true, data: d });
      } else {
        cb({ ok: false, message: '返回格式异常' });
      }
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '网络异常' });
    }
  });
}

function meta() {
  return readMeta();
}

module.exports = {
  CACHE_KEY: CACHE_KEY,
  enabled: enabled,
  cloudEnabled: cloudEnabled,
  loadCache: loadCache,
  fetchRemote: fetchRemote,
  meta: meta,
  apply: apply
};
