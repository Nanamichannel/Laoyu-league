// 头像：两种存储模式
//   1) 远程模式（config.API_BASE 非空）：上传到自己的服务器，全联赛可见、跨设备同步
//   2) 本地模式（默认）：存到 USER_DATA_PATH，仅当前设备可见
var config = require('../config.js');
var remoteData = require('./remoteData.js');
var cloudApi = require('./cloudApi.js');

var MAP_KEY = 'laoyu_avatar_map_v1';
var CACHE_KEY = 'laoyu_avatar_remote_cache_v1';
var DIR_NAME = 'avatars';

// 远程头像映射缓存：{ 选手名: 'https://.../avatars/xxx.jpg' }
var remoteMap = loadRemoteCache();
var remoteAt = 0;
var remoteFetching = false;

function getFs() {
  return wx.getFileSystemManager();
}

function getRoot() {
  return (wx.env && wx.env.USER_DATA_PATH) || '';
}

function getDir() {
  return getRoot() + '/' + DIR_NAME;
}

function readMap() {
  try {
    var m = wx.getStorageSync(MAP_KEY);
    return m && typeof m === 'object' ? m : {};
  } catch (e) {
    return {};
  }
}

function writeMap(m) {
  try {
    wx.setStorageSync(MAP_KEY, m);
  } catch (e) {}
}

function loadRemoteCache() {
  try {
    var m = wx.getStorageSync(CACHE_KEY);
    return m && typeof m === 'object' ? m : {};
  } catch (e) {
    return {};
  }
}

function saveRemoteCache() {
  try {
    wx.setStorageSync(CACHE_KEY, remoteMap);
  } catch (e) {}
}

function exists(path) {
  if (!path) return false;
  try {
    getFs().accessSync(path);
    return true;
  } catch (e) {
    return false;
  }
}

function extOf(path) {
  var m = String(path || '').match(/\.(png|jpe?g|webp|gif)$/i);
  return m ? '.' + m[1].toLowerCase() : '.png';
}

function removeFile(path) {
  if (!path) return;
  try {
    getFs().unlinkSync(path);
  } catch (e) {}
}

function initialOf(name) {
  var s = String(name || '').trim();
  if (!s) return '?';
  return s.slice(0, 1).toUpperCase();
}

function remoteEnabled() {
  return !!(config.API_BASE && String(config.API_BASE).indexOf('http') === 0);
}

function baseUrl() {
  return String(config.API_BASE || '').replace(/\/+$/, '');
}

// ---------- 远程 ----------

// 拉取全联赛头像映射，失败时保留旧缓存
function refresh(cb) {
  cb = cb || function () {};
  if (!remoteEnabled()) {
    cb({ ok: false, message: '未配置头像服务' });
    return;
  }
  if (remoteFetching) {
    cb({ ok: false, message: '刷新中' });
    return;
  }
  remoteFetching = true;
  wx.request({
    url: baseUrl() + '/api/avatars',
    method: 'GET',
    timeout: 8000,
    success: function (res) {
      remoteFetching = false;
      var data = res && res.data;
      if (res.statusCode === 200 && data && data.avatars && typeof data.avatars === 'object') {
        remoteMap = data.avatars;
        remoteAt = Date.now();
        saveRemoteCache();
        cb({ ok: true, avatars: remoteMap });
      } else {
        cb({ ok: false, message: '返回格式异常' });
      }
    },
    fail: function (err) {
      remoteFetching = false;
      cb({ ok: false, message: (err && err.errMsg) || '网络异常' });
    }
  });
}

function remoteUrlOf(name) {
  if (!name) return '';
  return remoteMap[name] || '';
}

function uploadRemote(name, tempFilePath, cb) {
  wx.compressImage({
    src: tempFilePath,
    quality: 60,
    success: function (res) {
      sendToServer(name, res.tempFilePath || tempFilePath, cb);
    },
    fail: function () {
      // 压缩失败（例如 png）就直接传原图
      sendToServer(name, tempFilePath, cb);
    }
  });
}

function sendToServer(name, filePath, cb) {
  getFs().readFile({
    filePath: filePath,
    encoding: 'base64',
    success: function (res) {
      wx.request({
        url: baseUrl() + '/api/avatar',
        method: 'POST',
        timeout: 15000,
        header: { 'content-type': 'application/json' },
        data: {
          name: name,
          token: config.UPLOAD_TOKEN || '',
          ext: extOf(filePath),
          image: res.data
        },
        success: function (resp) {
          var d = resp && resp.data;
          if (resp.statusCode === 200 && d && d.ok && d.url) {
            remoteMap[name] = d.url;
            saveRemoteCache();
            cb({ ok: true, url: d.url });
          } else {
            cb({ ok: false, message: (d && d.message) || '上传失败' });
          }
        },
        fail: function (err) {
          cb({ ok: false, message: (err && err.errMsg) || '上传失败' });
        }
      });
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '读取图片失败' });
    }
  });
}

// ---------- 本地 ----------

function get(name) {
  if (!name) return '';
  var p = readMap()[name] || '';
  return exists(p) ? p : '';
}

function remember(name, path) {
  var m = readMap();
  var old = m[name];
  m[name] = path;
  writeMap(m);
  if (old && old !== path) removeFile(old);
}

function saveLocal(name, tempFilePath, cb) {
  var root = getRoot();
  if (!root) {
    wx.saveFile({
      tempFilePath: tempFilePath,
      success: function (res) {
        remember(name, res.savedFilePath);
        cb({ ok: true, url: res.savedFilePath });
      },
      fail: function (err) {
        cb({ ok: false, message: (err && err.errMsg) || '保存失败' });
      }
    });
    return;
  }

  var dir = getDir();
  try {
    getFs().mkdirSync(dir, true);
  } catch (e) {}

  var target = dir + '/' + encodeURIComponent(name) + '_' + Date.now() + extOf(tempFilePath);
  getFs().saveFile({
    tempFilePath: tempFilePath,
    filePath: target,
    success: function () {
      remember(name, target);
      cb({ ok: true, url: target });
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '保存失败' });
    }
  });
}

// ---------- 对外统一入口 ----------

// 云开发：图片进云存储，文件 ID 写进快照的 avatars 映射（所有人可见）
function uploadCloud(name, tempFilePath, cb) {
  wx.cloud.uploadFile({
    cloudPath: 'avatars/' + encodeURIComponent(name) + '.png',
    filePath: tempFilePath,
    success: function (res) {
      var fileID = res && res.fileID;
      if (!fileID) {
        cb({ ok: false, message: '上传未返回 fileID' });
        return;
      }
      cloudApi.saveAvatar({ name: name, fileID: fileID }, function (r) {
        if (!r.ok) {
          cb({ ok: false, message: r.message || '保存头像失败' });
          return;
        }
        remoteData.setAvatar(name, fileID);
        cb({ ok: true, url: fileID });
      });
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '云存储上传失败' });
    }
  });
}

// 显示用 URL：云开发 > 自有服务器 > 本地
function urlOf(name) {
  if (!name) return '';
  if (cloudApi.enabled()) {
    var r0 = remoteData.avatars()[name];
    if (r0) return r0;
  }
  if (remoteEnabled()) {
    var r = remoteUrlOf(name);
    if (r) return r;
  }
  return get(name);
}

// 上传/更新头像：自动选择远程或本地
function update(name, tempFilePath, cb) {
  cb = cb || function () {};
  if (!name) {
    cb({ ok: false, message: '请先登录选手 ID' });
    return;
  }
  if (!tempFilePath) {
    cb({ ok: false, message: '没有拿到图片' });
    return;
  }
  if (cloudApi.enabled()) {
    uploadCloud(name, tempFilePath, cb);
  } else if (remoteEnabled()) {
    uploadRemote(name, tempFilePath, cb);
  } else {
    saveLocal(name, tempFilePath, cb);
  }
}

function clear(name) {
  if (!name) return;
  var m = readMap();
  var old = m[name];
  if (old) removeFile(old);
  delete m[name];
  writeMap(m);
  if (remoteMap[name]) {
    delete remoteMap[name];
    saveRemoteCache();
  }
}

module.exports = {
  MAP_KEY: MAP_KEY,
  CACHE_KEY: CACHE_KEY,
  remoteEnabled: remoteEnabled,
  refresh: refresh,
  urlOf: urlOf,
  get: get,
  update: update,
  save: update,
  clear: clear,
  initialOf: initialOf
};
