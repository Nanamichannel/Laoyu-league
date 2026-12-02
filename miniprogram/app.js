var auth = require('./utils/auth.js');
var avatar = require('./utils/avatar.js');
var remote = require('./utils/remoteData.js');

App({
  globalData: {
    leagueName: 'L.LEAGUE',
    version: '1.3.3',
    currentPlayerName: '',
    scheduleFilterIntent: ''
  },
  onLaunch: function () {
    this.globalData.currentPlayerName = auth.getCurrentPlayerName();

    // 鏁版嵁鐑洿鏂帮細鍏堢敤涓婃缂撳瓨鐨勮繙绔揩鐓э紝鍐嶅悗鍙版媺涓€娆?    remote.loadCache();
    remote.fetchRemote(function () {});

    // 閰嶇疆浜嗗ご鍍忔湇鍔℃椂锛屽惎鍔ㄥ氨鎶婂叏鑱旇禌澶村儚鏄犲皠鎷変笅鏉ワ紙澶辫触涓嶅奖鍝嶄换浣曢〉闈級
    if (avatar.remoteEnabled()) {
      avatar.refresh(function () {});
    }
  }
});
