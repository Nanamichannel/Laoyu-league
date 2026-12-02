var auth = require('./utils/auth.js');
var avatar = require('./utils/avatar.js');
var remote = require('./utils/remoteData.js');

App({
  globalData: {
    leagueName: 'L.LEAGUE',
    version: '1.3.2',
    currentPlayerName: '',
    scheduleFilterIntent: ''
  },
  onLaunch: function () {
    this.globalData.currentPlayerName = auth.getCurrentPlayerName();

    // 数据热更新：先用上次缓存的远端快照，再后台拉一次
    remote.loadCache();
    remote.fetchRemote(function () {});

    // 配置了头像服务时，启动就把全联赛头像映射拉下来（失败不影响任何页面）
    if (avatar.remoteEnabled()) {
      avatar.refresh(function () {});
    }
  }
});
