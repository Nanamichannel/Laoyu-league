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
    this.autoSyncCloud();
  },

  // 每次进首页都跟云端对一次（20 秒内不重复），失败不影响页面
  autoSyncCloud: function () {
    if (!remote.enabled()) return;
    var now = Date.now();
    if (this._lastSync && now - this._lastSync < 20000) return;
    this._lastSync = now;
    var that = this;
    remote.fetchRemote(function () {
      that.setData({ dataSourceText: remote.stateText() });
    });
  },

  // 手动刷新：结果直接弹出来，用来确认数据到底从哪来的
  onTapCloudRefresh: function () {
    var that = this;
    if (!remote.enabled()) {
      wx.showToast({ title: '未配置云开发', icon: 'none' });
      return;
    }
    this._lastSync = Date.now();
    wx.showLoading({ title: '从云端拉取…', mask: true });
    remote.fetchRemote(function (res) {
      wx.hideLoading();
      that.setData({ dataSourceText: remote.stateText() });
      wx.showModal({
        title: res.ok ? '已从云端更新' : '云端读取失败',
        content: res.ok
          ? '版本 v' + (res.data.version || 0) + '\\n选手 ' + res.data.players.length + ' 人 · 成绩 ' + res.data.records.length + ' 条'
          : (res.message || '未知错误'),
        showCancel: false
      });
    });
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
