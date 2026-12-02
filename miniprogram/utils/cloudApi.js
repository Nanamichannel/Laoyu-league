// 云函数调用封装：只有配置了 CLOUD_ENV 且有 wx.cloud 时才生效
var config = require('../config.js');

function enabled() {
  return !!(config.CLOUD_ENV && typeof wx !== 'undefined' && wx.cloud);
}

function call(action, data, cb) {
  cb = cb || function () {};
  if (!enabled()) {
    cb({ ok: false, message: '未启用云开发' });
    return;
  }
  var payload = { action: action };
  for (var k in data) {
    if (Object.prototype.hasOwnProperty.call(data, k)) payload[k] = data[k];
  }
  wx.cloud.callFunction({
    name: 'league',
    data: payload,
    success: function (res) {
      cb((res && res.result) || { ok: false, message: '云函数无返回' });
    },
    fail: function (err) {
      cb({ ok: false, message: (err && err.errMsg) || '云函数调用失败' });
    }
  });
}

// 管理员录入一个半庄（服务端校验口令、计算并列顺位、写回快照）
function saveResult(payload, cb) {
  call('saveResult', payload, cb);
}

// 玩家头像：把云存储文件 ID 写进快照的 avatars 映射
function saveAvatar(payload, cb) {
  call('saveAvatar', payload, cb);
}

module.exports = {
  enabled: enabled,
  call: call,
  saveResult: saveResult,
  saveAvatar: saveAvatar
};
