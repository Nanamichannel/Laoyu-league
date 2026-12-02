var auth = require('./utils/auth.js');
var avatar = require('./utils/avatar.js');
var remote = require('./utils/remoteData.js');

App({
  globalData: {
    leagueName: 'L.LEAGUE',
    version: '1.3.4',
    currentPlayerName: '',
    scheduleFilterIntent: ''
  },
  onLaunch: function () {
    this.globalData.currentPlayerName = auth.getCurrentPlayerName();
    // 绠＄悊鍛橀噸鍚悗浠嶈兘鍚屾浜戠锛屼笉鐢ㄩ噸鏂拌緭鍙ｄ护
    auth.restoreAdminPassword();

    // 閺佺増宓侀悜顓熸纯閺傚府绱伴崗鍫㈡暏娑撳﹥顐肩紓鎾崇摠閻ㄥ嫯绻欑粩顖氭彥閻撗嶇礉閸愬秴鎮楅崣鐗堝娑撯偓濞?    remote.loadCache();
    remote.fetchRemote(function () {});

    // 闁板秶鐤嗘禍鍡椼仈閸嶅繑婀囬崝鈩冩閿涘苯鎯庨崝銊ユ皑閹跺﹤鍙忛懕鏃囩婢舵潙鍎氶弰鐘茬殸閹峰绗呴弶銉礄婢惰精瑙︽稉宥呭閸濆秳鎹㈡担鏇€夐棃顫礆
    if (avatar.remoteEnabled()) {
      avatar.refresh(function () {});
    }
  }
});
