// 头像：按选手名保存到本地文件系统，仅在当前设备可见（无后端）。
// 后续接入云存储时，只需把 get / save 换成云文件 API，页面不用改。
var MAP_KEY = 'laoyu_avatar_map_v1';
var DIR_NAME = 'avatars';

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

// 读取某选手的头像本地路径；文件已被清理时返回空串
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

// 保存头像：tempFilePath 来自 <button open-type="chooseAvatar">
function save(name, tempFilePath, cb) {
  cb = cb || function () {};
  if (!name) {
    cb({ ok: false, message: '请先登录选手 ID' });
    return;
  }
  if (!tempFilePath) {
    cb({ ok: false, message: '没有拿到图片' });
    return;
  }

  var root = getRoot();
  if (!root) {
    // 兜底：老版本基础库没有 USER_DATA_PATH，用 wx.saveFile
    wx.saveFile({
      tempFilePath: tempFilePath,
      success: function (res) {
        remember(name, res.savedFilePath);
        cb({ ok: true, path: res.savedFilePath });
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
      cb({ ok: true, path: target });
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '保存失败' });
    }
  });
}

function clear(name) {
  if (!name) return;
  var m = readMap();
  var old = m[name];
  if (old) removeFile(old);
  delete m[name];
  writeMap(m);
}

module.exports = {
  MAP_KEY: MAP_KEY,
  get: get,
  save: save,
  clear: clear,
  initialOf: initialOf
};
