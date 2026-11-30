var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');
var avatar = require('../../utils/avatar.js');

Page({
  data: {
    inputId: '',
    passwordInput: '',
    needPassword: false,
    errorMsg: '',
    suggestions: [],
    teams: [],
    selectedTeamId: '',
    selectedTeamMembers: [],
    currentPlayer: null,
    isAdmin: false,
    pendingAdminName: '',
    avatarUrl: '',
    avatarInitial: '',
    myTeam: null,
    myNextMatch: null,
    upcomingMatches: [],
    showMoreUpcoming: false,
    expandedHalf: 0
  },

  onLoad: function () {
    this.loadState();
  },

  onShow: function () {
    this.loadState();
    this.refreshRemoteAvatar();
  },

  // 远程模式：每次进页面拉一次最新头像映射，别的设备换了头像这里也能同步
  refreshRemoteAvatar: function () {
    if (!avatar.remoteEnabled()) return;
    var player = this.data.currentPlayer;
    if (!player) return;
    var that = this;
    var name = player.name;
    avatar.refresh(function (res) {
      if (!res.ok) return;
      var url = avatar.urlOf(name);
      if (url !== that.data.avatarUrl) {
        that.setData({ avatarUrl: url });
      }
    });
  },

  loadState: function () {
    var s = stats.build();
    var player = auth.getCurrentPlayer();
    var myTeam = player ? stats.getTeam(player.team) : null;
    var upcoming = myTeam ? stats.getUpcomingMatchesForTeam(myTeam.id) : [];
    var myNextMatch = upcoming.length ? upcoming[0] : null;
    var defaultTeamId = this.data.selectedTeamId || (s.teams.length ? s.teams[0].id : '');
    var defaultMembers = this.getTeamMembers(defaultTeamId);
    var adminOk = auth.isAdmin();

    this.setData({
      teams: s.teams,
      selectedTeamId: defaultTeamId,
      selectedTeamMembers: defaultMembers,
      currentPlayer: player,
      isAdmin: adminOk,
      pendingAdminName: (player && auth.isAdminName(player.name) && !adminOk) ? player.name : '',
      avatarUrl: player ? avatar.urlOf(player.name) : '',
      avatarInitial: player ? avatar.initialOf(player.name) : '',
      myTeam: myTeam,
      myNextMatch: myNextMatch,
      upcomingMatches: upcoming,
      errorMsg: ''
    });
  },

  getTeamMembers: function (teamId) {
    var t = stats.getTeam(teamId);
    return t ? t.members : [];
  },

  onInputId: function (e) {
    var val = e.detail.value || '';
    var trimmed = val.trim();
    var suggestions = trimmed ? stats.searchPlayers(trimmed).slice(0, 8) : [];
    var matched = trimmed ? stats.findPlayerByInput(trimmed) : null;
    var adminName = matched && auth.isAdminName(matched.name) ? matched.name : '';
    this.setData({
      inputId: val,
      suggestions: suggestions,
      errorMsg: '',
      needPassword: !!adminName,
      passwordInput: adminName ? this.data.passwordInput : ''
    });
  },

  onPasswordInput: function (e) {
    this.setData({
      passwordInput: e.detail.value || '',
      errorMsg: ''
    });
  },

  clearInput: function () {
    this.setData({
      inputId: '',
      passwordInput: '',
      needPassword: false,
      suggestions: [],
      errorMsg: ''
    });
  },

  submitLogin: function () {
    var res = auth.loginById(this.data.inputId, this.data.passwordInput);
    if (!res.ok) {
      this.setData({
        errorMsg: res.message,
        needPassword: !!res.needPassword || this.data.needPassword
      });
      return;
    }
    this.setData({
      inputId: '',
      passwordInput: '',
      needPassword: false,
      suggestions: [],
      errorMsg: '',
      expandedHalf: 0,
      showMoreUpcoming: false
    });
    this.loadState();
    wx.showToast({
      title: res.isAdmin ? '管理员已登录' : '已登录：' + res.player.name,
      icon: 'success'
    });
  },

  quickLogin: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;

    // 管理员账号先要求输入密码，不直接登录
    if (auth.isAdminName(name)) {
      this.setData({
        inputId: name,
        passwordInput: '',
        needPassword: true,
        suggestions: [],
        errorMsg: '该账号为管理员，请输入管理员密码'
      });
      return;
    }

    var res = auth.loginById(name);
    if (res.ok) {
      this.setData({
        inputId: '',
        passwordInput: '',
        needPassword: false,
        suggestions: [],
        errorMsg: '',
        expandedHalf: 0,
        showMoreUpcoming: false
      });
      this.loadState();
      wx.showToast({
        title: '已登录：' + res.player.name,
        icon: 'success'
      });
    }
  },

  // 已登录管理员账号但未验证密码时，单独解锁
  verifyAdminPassword: function () {
    var name = this.data.pendingAdminName || (this.data.currentPlayer ? this.data.currentPlayer.name : '');
    var res = auth.verifyAdmin(name, this.data.passwordInput);
    if (!res.ok) {
      this.setData({ errorMsg: res.message });
      return;
    }
    this.setData({ passwordInput: '', errorMsg: '', pendingAdminName: '' });
    this.loadState();
    wx.showToast({ title: '管理员已解锁', icon: 'success' });
  },

  selectTeamGroup: function (e) {
    var tid = e.currentTarget.dataset.id;
    this.setData({
      selectedTeamId: tid,
      selectedTeamMembers: this.getTeamMembers(tid)
    });
  },

  switchAccount: function () {
    auth.logout();
    this.setData({
      inputId: '',
      passwordInput: '',
      needPassword: false,
      suggestions: [],
      errorMsg: '',
      currentPlayer: null,
      isAdmin: false,
      pendingAdminName: '',
      avatarUrl: '',
      avatarInitial: '',
      myTeam: null,
      myNextMatch: null,
      upcomingMatches: [],
      showMoreUpcoming: false,
      expandedHalf: 0
    });
  },

  copyMyStats: function () {
    if (!this.data.currentPlayer) return;
    var text = stats.buildPlayerShareText(this.data.currentPlayer.name);
    wx.setClipboardData({
      data: text,
      success: function () {
        wx.showToast({
          title: '战绩已复制',
          icon: 'success'
        });
      }
    });
  },

  toggleUpcoming: function () {
    this.setData({
      showMoreUpcoming: !this.data.showMoreUpcoming
    });
  },

  toggleHalfExpand: function (e) {
    var half = Number(e.currentTarget.dataset.half);
    this.setData({
      expandedHalf: this.data.expandedHalf === half ? 0 : half
    });
  },

  goMyTeamSchedule: function () {
    var app = getApp();
    if (app && app.globalData) app.globalData.scheduleFilterIntent = 'myteam';
    wx.switchTab({
      url: '/pages/schedule/schedule'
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

  // 上传头像：button open-type="chooseAvatar" 回传临时路径，落到本地文件系统
  onChooseAvatar: function (e) {
    var player = this.data.currentPlayer;
    if (!player) {
      wx.showToast({ title: '请先登录选手 ID', icon: 'none' });
      return;
    }
    var tempFilePath = e.detail && e.detail.avatarUrl;
    if (!tempFilePath) return;

    var that = this;
    wx.showLoading({ title: '保存中', mask: true });
    avatar.update(player.name, tempFilePath, function (res) {
      wx.hideLoading();
      if (!res.ok) {
        wx.showToast({ title: res.message || '保存失败', icon: 'none' });
        return;
      }
      that.setData({ avatarUrl: res.url });
      wx.showToast({ title: '头像已更新', icon: 'success' });
    });
  },

  // 长按头像：移除
  onAvatarLongPress: function () {
    var player = this.data.currentPlayer;
    if (!player || !this.data.avatarUrl) return;
    var that = this;
    wx.showActionSheet({
      itemList: ['移除头像'],
      success: function (res) {
        if (res.tapIndex !== 0) return;
        avatar.clear(player.name);
        that.setData({ avatarUrl: '' });
        wx.showToast({ title: '已移除', icon: 'success' });
      }
    });
  },

  onShareAppMessage: function () {
    var p = this.data.currentPlayer;
    if (p) {
      return {
        title: p.name + '（' + p.teamName + '）总分 ' + p.totalText + ' PT · L.LEAGUE',
        path: '/pages/player/player?name=' + encodeURIComponent(p.name)
      };
    }
    return {
      title: 'L.LEAGUE 选手登录与战绩中心',
      path: '/pages/mine/mine'
    };
  },

  onShareTimeline: function () {
    return {
      title: 'L.LEAGUE 选手战绩中心'
    };
  }
});
