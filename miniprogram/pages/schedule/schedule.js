var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');

Page({
  data: {
    filter: 'all',
    days: [],
    scrollIntoId: '',
    latestDoneId: '',
    nextMatchId: '',
    currentPlayerName: '',
    myTeamId: '',
    myTeamName: ''
  },

  onLoad: function () {
    this.syncAndBuild();
  },

  onShow: function () {
    var app = getApp();
    var intent = app && app.globalData && app.globalData.scheduleFilterIntent;
    if (intent) {
      app.globalData.scheduleFilterIntent = '';
      if (intent === 'myteam' && auth.getCurrentPlayer()) {
        this.setData({ filter: 'myteam' });
      }
    }
    this.syncAndBuild();
  },

  syncAndBuild: function () {
    var player = auth.getCurrentPlayer();
    var myTeam = player ? stats.getTeam(player.team) : null;
    var activeFilter = this.data.filter;
    if (activeFilter === 'myteam' && !myTeam) {
      activeFilter = 'all';
    }

    var allDays = stats.getDaysWithCountdown();
    var list = [];
    for (var i = 0; i < allDays.length; i++) {
      var d = allDays[i];
      if (activeFilter === 'upcoming' && d.allDone) continue;
      if (activeFilter === 'done' && !d.allDone) continue;
      if (activeFilter === 'myteam' && myTeam && d.teamIds.indexOf(myTeam.id) === -1) continue;
      list.push(d);
    }

    // 未完赛按时间正序（最近即将开赛在前），其余按日期倒序
    if (activeFilter === 'upcoming') {
      list.sort(function (a, b) {
        return a.date.localeCompare(b.date);
      });
    } else {
      list.sort(function (a, b) {
        return b.date.localeCompare(a.date);
      });
    }

    var latestDoneId = '';
    var nextMatchId = '';
    for (var j = 0; j < list.length; j++) {
      if (!latestDoneId && list[j].anyDone) {
        latestDoneId = list[j].id;
      }
    }
    for (var k = list.length - 1; k >= 0; k--) {
      if (!list[k].allDone) {
        nextMatchId = list[k].id;
        break;
      }
    }

    this.setData({
      filter: activeFilter,
      days: list,
      latestDoneId: latestDoneId,
      nextMatchId: nextMatchId,
      currentPlayerName: player ? player.name : '',
      myTeamId: myTeam ? myTeam.id : '',
      myTeamName: myTeam ? myTeam.name : ''
    });
  },

  setFilter: function (e) {
    var f = e.currentTarget.dataset.filter;
    if (f === 'myteam' && !this.data.myTeamId) {
      wx.showToast({
        title: '请先在「我的」页用选手 ID 登录',
        icon: 'none'
      });
      return;
    }
    if (f === this.data.filter) return;
    this.setData({ filter: f, scrollIntoId: '' });
    this.syncAndBuild();
  },

  jumpToLatest: function () {
    if (!this.data.latestDoneId) return;
    this.setData({ scrollIntoId: '' });
    var self = this;
    setTimeout(function () {
      self.setData({ scrollIntoId: self.data.latestDoneId });
    }, 20);
  },

  jumpToNext: function () {
    if (!this.data.nextMatchId) return;
    this.setData({ scrollIntoId: '' });
    var self = this;
    setTimeout(function () {
      self.setData({ scrollIntoId: self.data.nextMatchId });
    }, 20);
  },

  showDayNote: function (e) {
    var note = e.currentTarget.dataset.note;
    if (!note) return;
    wx.showModal({
      title: '赛况备注',
      content: note,
      showCancel: false,
      confirmText: '知道了'
    });
  },

  goTeam: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/pages/team/team?id=' + encodeURIComponent(id)
    });
  },

  goPlayer: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;
    wx.navigateTo({
      url: '/pages/player/player?name=' + encodeURIComponent(name)
    });
  },

  onShareAppMessage: function () {
    return {
      title: 'L.LEAGUE 完整赛程与半庄战报',
      path: '/pages/schedule/schedule'
    };
  },

  onShareTimeline: function () {
    return {
      title: 'L.LEAGUE 完整赛程'
    };
  }
});
