var auth = require('./utils/auth.js');

App({
  globalData: {
    leagueName: 'L.LEAGUE',
    version: '1.0.4',
    currentPlayerName: '',
    scheduleFilterIntent: ''
  },
  onLaunch: function () {
    this.globalData.currentPlayerName = auth.getCurrentPlayerName();
  }
});
