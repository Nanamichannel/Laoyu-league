var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');
var remote = require('../../utils/remoteData.js');

Page({
  data: {
    tournamentId: '',
    tournamentName: '',
    stageName: '',
    latestDateLabel: '',
    progress: {},
    summary: {},
    latestHalves: [],
    nextGlobalMatch: null,
    topTeams: [],
    topPlayers: [],
    currentPlayer: null,
    myTeam: null,
    myNextMatch: null
  },

  onLoad: function () {
    this.refreshData();
  },

  onShow: function () {
    this.refreshData();
  },

  refreshData: function () {
    var s = stats.build();
    var currentPlayer = auth.getCurrentPlayer();
    var myTeam = currentPlayer ? stats.getTeam(currentPlayer.team) : null;
    var myNextMatch = myTeam ? stats.getNextMatchForTeam(myTeam.id) : null;

    this.setData({
      tournamentId: s.tournamentId,
      tournamentName: s.tournamentName,
      stageName: s.stageName,
      latestDateLabel: s.latestDateLabel,
      progress: s.progress,
      summary: s.summary,
      latestHalves: s.halves.slice(0, 2),
      nextGlobalMatch: stats.getNextGlobalMatch(),
      topTeams: s.teams.slice(0, 3),
      topPlayers: s.players.slice(0, 3),
      currentPlayer: currentPlayer,
      isAdmin: auth.isAdmin(),
      dataSourceText: remote.stateText(),
      myTeam: myTeam,
      myNextMatch: myNextMatch
    });
  },

  goTournaments: function () {
    wx.navigateTo({
      url: '/pages/tournaments/tournaments'
    });
  },

  goMatchEntry: function () {
    if (!auth.isAdmin()) {
      wx.showToast({ title: '仅管理员可录入赛果', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/match-entry/match-entry?tid=' + encodeURIComponent(this.data.tournamentId || '')
    });
  },

  goMine: function () {
    wx.switchTab({
      url: '/pages/mine/mine'
    });
  },

  goRankingTeams: function () {
    var app = getApp();
    if (app && app.globalData) app.globalData.rankingTabIntent = 'teams';
    wx.switchTab({
      url: '/pages/ranking/ranking'
    });
  },

  goRankingPlayers: function () {
    var app = getApp();
    if (app && app.globalData) app.globalData.rankingTabIntent = 'players';
    wx.switchTab({
      url: '/pages/ranking/ranking'
    });
  },

  goSchedule: function () {
    wx.switchTab({
      url: '/pages/schedule/schedule'
    });
  },

  goMyTeamSchedule: function () {
    var app = getApp();
    if (app && app.globalData) app.globalData.scheduleFilterIntent = 'myteam';
    wx.switchTab({
      url: '/pages/schedule/schedule'
    });
  },

  goPlayer: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;
    wx.navigateTo({
      url: '/pages/player/player?name=' + encodeURIComponent(name)
    });
  },

  goTeam: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/pages/team/team?id=' + encodeURIComponent(id)
    });
  },

  showHalfNote: function (e) {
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
    return {
      title: (this.data.tournamentName || 'L.LEAGUE') + ' · 查总赛况、队伍与个人战绩',
      path: '/pages/index/index'
    };
  },

  onShareTimeline: function () {
    return {
      title: this.data.tournamentName || 'L.LEAGUE 赛事中心'
    };
  }
});
