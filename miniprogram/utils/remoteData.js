// 远端赛程数据：不更新版本也能加比赛/选手/成绩
// 优先云开发 / 自有服务器，失败时用本地缓存，再失败用代码包里的数据。
var config = require('../config.js');
var store = require('./leagueStore.js');
var stats = require('./stats.js');

var CACHE_KEY = 'laoyu_remote_league_v1';
var META_KEY = 'laoyu_remote_league_meta_v1';

// 数据来源状态：页面底部展示，方便排查“到底读到云端没有”
var STATE = { source: 'bundled', version: 0, updatedAt: '', error: '' };
// 全联赛头像映射：{ 选手名: 云文件 fileID }
var AVATARS = {};

function setState(patch) {
  for (var k in patch) {
    if (Object.prototype.hasOwnProperty.call(patch, k)) STATE[k] = patch[k];
  }
}

function state() {
  return {
    source: STATE.source,
    version: STATE.version,
    updatedAt: STATE.updatedAt,
    error: STATE.error
  };
}

// 远端数据到达后让当前页面重渲染，否则要切页面才看得到
function notifyPages() {
  if (typeof getCurrentPages !== 'function') return;
  var pages = getCurrentPages();
  var top = pages && pages.length ? pages[pages.length - 1] : null;
  if (!top) return;
  var fns = ['refreshData', 'loadState'];
  for (var i = 0; i < fns.length; i++) {
    if (typeof top[fns[i]] === 'function') {
      try {
        top[fns[i]]();
      } catch (e) {}
    }
  }
}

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

function saveCache(d) {
  try {
    wx.setStorageSync(CACHE_KEY, d);
    wx.setStorageSync(META_KEY, { version: d.version || 0, updatedAt: d.updatedAt || '', at: Date.now() });
  } catch (e) {}
}

// 把远端数据装进 store，并让统计缓存失效
function apply(data, source) {
  if (!data || !Array.isArray(data.players) || !Array.isArray(data.records)) return false;
  var ok = store.setBaseLeague(data, data.name);
  if (!ok) return false;
  AVATARS = (data && data.avatars) || {};
  stats.invalidateCache();
  setState({
    source: source || STATE.source,
    version: data.version || 0,
    updatedAt: data.updatedAt || '',
    error: ''
  });
  console.log('[remote] 已加载：' + STATE.source + ' v' + STATE.version +
    ' 队伍' + (data.teams || []).length + ' 选手' + data.players.length + ' 成绩' + data.records.length);
  notifyPages();
  return true;
}

// 启动时先同步缓存（不发请求也能立刻用最新一份）
function loadCache() {
  var d = readCache();
  if (!d) return false;
  return apply(d, 'cache');
}

// 云开发：读 snapshots/builtin 一条快照，一次请求拿全量
function fetchCloud(cb) {
  initCloud();
  wx.cloud.database().collection('snapshots').doc('builtin').get({
    success: function (res) {
      var d = res && res.data;
      if (d && d.players && d.records) {
        saveCache(d);
        apply(d, 'cloud');
        cb({ ok: true, data: d, source: 'cloud' });
      } else {
        setState({ error: '快照格式异常' });
        cb({ ok: false, message: '快照格式异常' });
      }
    },
    fail: function (err) {
      var m = (err && err.errMsg) || '云数据库读取失败';
      setState({ error: m });
      console.warn('[remote] 云读取失败：', m);
      cb({ ok: false, message: m });
    }
  });
}

function fetchHttp(cb) {
  wx.request({
    url: baseUrl() + '/api/league/builtin',
    method: 'GET',
    timeout: 8000,
    success: function (res) {
      var d = res && res.data;
      if (res.statusCode === 200 && d && d.players && d.records) {
        saveCache(d);
        apply(d, 'http');
        cb({ ok: true, data: d, source: 'http' });
      } else {
        setState({ error: '返回格式异常' });
        cb({ ok: false, message: '返回格式异常' });
      }
    },
    fail: function (err) {
      var m = (err && err.errMsg) || '网络异常';
      setState({ error: m });
      cb({ ok: false, message: m });
    }
  });
}

// 拉取远端；成功写缓存
function fetchRemote(cb) {
  cb = cb || function () {};
  if (cloudEnabled()) {
    fetchCloud(cb);
    return;
  }
  if (baseUrl()) {
    fetchHttp(cb);
    return;
  }
  setState({ error: '未配置数据源' });
  cb({ ok: false, message: '未配置数据源' });
}

function meta() {
  return readMeta();
}

// 给页面看的文字：云开发 / 本地缓存 / 内置数据 (+ 版本、时间、错误)
function fmtTime(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  var p = function (n) { return n < 10 ? '0' + n : '' + n; };
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function stateText() {
  var s = STATE;
  var label = s.source === 'cloud' ? '云开发'
    : s.source === 'http' ? '服务器'
      : s.source === 'cache' ? '本地缓存' : '内置数据';
  var text = '数据源：' + label;
  if (s.version) text += ' · v' + s.version;
  if (s.updatedAt) text += ' · ' + fmtTime(s.updatedAt);
  if (s.error && s.source !== 'cloud' && s.source !== 'http') text += '（' + s.error + '）';
  return text;
}

module.exports = {
  CACHE_KEY: CACHE_KEY,
  enabled: enabled,
  cloudEnabled: cloudEnabled,
  loadCache: loadCache,
  fetchRemote: fetchRemote,
  meta: meta,
  state: state,
  stateText: stateText,
  apply: apply,
  avatars: function () { return AVATARS; },
  setAvatar: function (name, fileID) { if (name && fileID) AVATARS[name] = fileID; }
};
