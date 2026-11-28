var auth = require('./utils/auth.js');
var avatar = require('./utils/avatar.js');

App({
  globalData: {
    leagueName: 'L.LEAGUE',
    version: '1.1.0',
    currentPlayerName: '',
    scheduleFilterIntent: ''
  },
  onLaunch: function () {
    this.globalData.currentPlayerName = auth.getCurrentPlayerName();
    // 配置了头像服务时，启动就把全联赛头像映射拉下来（失败不影响任何页面）
    if (avatar.remoteEnabled()) {
      avatar.refresh(function () {});
    }
  }
});
