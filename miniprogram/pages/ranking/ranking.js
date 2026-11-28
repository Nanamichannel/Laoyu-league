var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');

Page({
  data: {
    mode: 'teams',
    sortBy: 'total',
    keyword: '',
    teams: [],
    players: [],
    currentPlayerName: '',
    myTeamId: ''
  },

  onLoad: function () {
    this.syncIdentity();
    this.updateLists();
  },

  onShow: function () {
    var app = getApp();
    var intent = app && app.globalData && app.globalData.rankingTabIntent;
    if (intent) {
      app.globalData.rankingTabIntent = '';
      this.setData({ mode: intent });
    }
    this.syncIdentity();
    this.updateLists();
  },

  syncIdentity: function () {
    var p = auth.getCurrentPlayer();
    this.setData({
      currentPlayerName: p ? p.name : '',
      myTeamId: p ? p.team : ''
    });
  },

  switchMode: function (e) {
    var mode = e.currentTarget.dataset.mode;
    if (mode === this.data.mode) return;
    this.setData({ mode: mode });
  },

  switchSort: function (e) {
    var sortBy = e.currentTarget.dataset.sort;
    if (sortBy === this.data.sortBy) return;
    this.setData({ sortBy: sortBy });
    this.updateLists();
  },

  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value || '' });
    this.updateLists();
  },

  clearSearch: function () {
    this.setData({ keyword: '' });
    this.updateLists();
  },

  updateLists: function () {
    var s = stats.build();
    var kw = String(this.data.keyword || '').trim().toLowerCase();
    var sortBy = this.data.sortBy;

    var filtered = [];
    for (var i = 0; i < s.players.length; i++) {
      var p = s.players[i];
      if (!kw || p.name.toLowerCase().indexOf(kw) !== -1 || p.teamName.toLowerCase().indexOf(kw) !== -1) {
        filtered.push(p);
      }
    }

    filtered.sort(function (a, b) {
      if ((b.n > 0 ? 1 : 0) !== (a.n > 0 ? 1 : 0)) {
        return (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0);
      }
      if (sortBy === 'avg') {
        return (b.avg - a.avg) || (b.total - a.total);
      }
      if (sortBy === 'firstRate') {
        return (b.firstRate - a.firstRate) || (b.first - a.first) || (b.total - a.total);
      }
      if (sortBy === 'avoid4Rate') {
        return (b.avoid4Rate - a.avoid4Rate) || (b.total - a.total);
      }
      if (sortBy === 'avgRank') {
        return (a.avgRank - b.avgRank) || (b.total - a.total);
      }
      return (b.total - a.total) || (b.avg - a.avg);
    });

    var playerRows = [];
    for (var j = 0; j < filtered.length; j++) {
      var fp = filtered[j];
      var mainVal = fp.totalText;
      var mainUp = fp.up;
      if (sortBy === 'avg') {
        mainVal = fp.avgText;
        mainUp = fp.avgUp;
      } else if (sortBy === 'firstRate') {
        mainVal = fp.firstRateText;
        mainUp = true;
      } else if (sortBy === 'avoid4Rate') {
        mainVal = fp.avoid4RateText;
        mainUp = true;
      } else if (sortBy === 'avgRank') {
        mainVal = fp.avgRankText;
        mainUp = fp.avgRank <= 2.5;
      }
      playerRows.push({
        displayRank: j + 1,
        name: fp.name,
        team: fp.team,
        teamName: fp.teamName,
        n: fp.n,
        totalText: fp.totalText,
        avgText: fp.avgText,
        firstRateText: fp.firstRateText,
        avoid4RateText: fp.avoid4RateText,
        avgRankText: fp.avgRankText,
        mainVal: mainVal,
        mainUp: mainUp
      });
    }

    this.setData({
      teams: s.teams,
      players: playerRows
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
      url: '/pages/player/player?name=' + encodeURIComponent(name) + '&from=ranking_players'
    });
  },

  onShareAppMessage: function () {
    return {
      title: 'L.LEAGUE 积分榜 · 队伍榜与选手排名',
      path: '/pages/ranking/ranking'
    };
  },

  onShareTimeline: function () {
    return {
      title: 'L.LEAGUE 积分榜'
    };
  }
});
