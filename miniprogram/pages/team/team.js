var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');

Page({
  data: {
    team: null,
    nextMatch: null,
    upcomingMatches: [],
    showAllUpcoming: false,
    visibleHistory: [],
    showAllHistory: false,
    currentPlayerName: '',
    isMyTeam: false
  },

  onLoad: function (options) {
    var rawId = options && options.id ? decodeURIComponent(options.id) : 'E';
    this.teamId = rawId;
    this.loadTeam(rawId);
  },

  onShow: function () {
    if (this.teamId) {
      this.loadTeam(this.teamId);
    }
  },

  loadTeam: function (id) {
    var team = stats.getTeam(id);
    if (!team) {
      var s = stats.build();
      team = s.teams.length ? s.teams[0] : null;
    }
    if (!team) return;

    wx.setNavigationBarTitle({
      title: team.name + ' · 队伍详情'
    });

    var current = auth.getCurrentPlayer();
    var upcoming = stats.getUpcomingMatchesForTeam(team.id);
    var nextMatch = upcoming.length ? upcoming[0] : null;
    var showAllHist = this.data.showAllHistory;

    this.setData({
      team: team,
      nextMatch: nextMatch,
      upcomingMatches: upcoming,
      visibleHistory: showAllHist ? team.history : team.history.slice(0, 6),
      currentPlayerName: current ? current.name : '',
      isMyTeam: !!(current && current.team === team.id)
    });
  },

  toggleUpcoming: function () {
    this.setData({
      showAllUpcoming: !this.data.showAllUpcoming
    });
  },

  toggleHistory: function () {
    if (!this.data.team) return;
    var nextVal = !this.data.showAllHistory;
    this.setData({
      showAllHistory: nextVal,
      visibleHistory: nextVal ? this.data.team.history : this.data.team.history.slice(0, 6)
    });
  },

  goTeam: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id || (this.data.team && id === this.data.team.id)) return;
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

  showNote: function (e) {
    var note = e.currentTarget.dataset.note;
    if (!note) return;
    wx.showModal({
      title: '赛况说明',
      content: note,
      showCancel: false,
      confirmText: '知道了'
    });
  },

  onShareAppMessage: function () {
    var t = this.data.team;
    if (t) {
      return {
        title: t.name + ' · 总榜 #' + t.rank + '（' + t.totalText + ' PT）',
        path: '/pages/team/team?id=' + encodeURIComponent(t.id)
      };
    }
    return {
      title: 'L.LEAGUE 队伍详情',
      path: '/pages/index/index'
    };
  },

  onShareTimeline: function () {
    var t = this.data.team;
    return {
      title: t ? (t.name + ' · ' + t.totalText + ' PT') : 'L.LEAGUE 队伍详情'
    };
  }
});
