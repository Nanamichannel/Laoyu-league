var store = require('../../utils/leagueStore.js');
var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');

function requireAdmin(actionLabel) {
  if (auth.isAdmin()) return true;
  wx.showToast({
    title: '仅管理员可' + (actionLabel || '修改赛事'),
    icon: 'none'
  });
  return false;
}

Page({
  data: {
    tournaments: [],
    activeId: '',
    isAdmin: false,
    showAddForm: false,
    newName: '',
    newStage: 'regular',
    rosterMode: 'copy',
    copySourceId: store.BUILTIN_ID,
    customTeamLines: '',
    formError: '',
    showImportBox: false,
    importJsonText: '',
    importError: ''
  },

  onLoad: function () {
    this.refreshList();
  },

  onShow: function () {
    this.refreshList();
  },

  refreshList: function () {
    var list = store.listTournaments();
    var activeId = store.getActiveTournamentId();
    this.setData({
      tournaments: list,
      activeId: activeId,
      isAdmin: auth.isAdmin(),
      copySourceId: this.data.copySourceId || store.BUILTIN_ID
    });
  },

  switchTournament: function (e) {
    var tid = e.currentTarget.dataset.id;
    if (!tid) return;    store.setActiveTournamentId(tid);
    stats.invalidateCache();
    this.refreshList();
    wx.showToast({
      title: '已切换当前比赛',
      icon: 'success'
    });
  },

  goMatchEntry: function (e) {
    if (!requireAdmin('录入赛果')) return;
    var tid = e.currentTarget.dataset.id;
    if (!tid) return;
    wx.navigateTo({
      url: '/pages/match-entry/match-entry?tid=' + encodeURIComponent(tid)
    });
  },

  toggleAddForm: function () {
    if (!requireAdmin('新建赛事')) return;
    this.setData({
      showAddForm: !this.data.showAddForm,
      formError: ''
    });
  },

  onNewNameInput: function (e) {
    this.setData({
      newName: e.detail.value || '',
      formError: ''
    });
  },

  selectStage: function (e) {
    this.setData({
      newStage: e.currentTarget.dataset.stage || 'regular'
    });
  },

  selectRosterMode: function (e) {
    this.setData({
      rosterMode: e.currentTarget.dataset.mode || 'copy',
      formError: ''
    });
  },

  selectCopySource: function (e) {
    this.setData({
      copySourceId: e.currentTarget.dataset.id || store.BUILTIN_ID
    });
  },

  onCustomTeamsInput: function (e) {
    this.setData({
      customTeamLines: e.detail.value || '',
      formError: ''
    });
  },

  submitCreate: function () {
    if (!requireAdmin('新建赛事')) return;
    var opts = {
      name: this.data.newName,
      stage: this.data.newStage,
      setActive: true
    };
    if (this.data.rosterMode === 'copy') {
      opts.copyFromId = this.data.copySourceId || store.BUILTIN_ID;
    } else {
      opts.customTeamNames = String(this.data.customTeamLines || '').split(/\r?\n/);
    }
    var res = store.createTournament(opts);
    if (!res.ok) {
      this.setData({ formError: res.message });
      return;
    }
    stats.invalidateCache();
    this.setData({
      showAddForm: false,
      newName: '',
      customTeamLines: '',
      formError: ''
    });
    this.refreshList();
    wx.showToast({
      title: '已创建并切换',
      icon: 'success'
    });
  },

  deleteTournament: function (e) {
    if (!requireAdmin('删除赛事')) return;
    var tid = e.currentTarget.dataset.id;
    var name = e.currentTarget.dataset.name;
    var self = this;
    wx.showModal({
      title: '删除比赛',
      content: '确认删除「' + name + '」及其全部本地赛果？此操作不可撤销。',
      confirmColor: '#C0392B',
      success: function (res) {
        if (!res.confirm) return;
        var out = store.deleteCustomTournament(tid);
        if (out.ok) {
          stats.invalidateCache();
          self.refreshList();
          wx.showToast({
            title: '已删除',
            icon: 'success'
          });
        }
      }
    });
  },

  resetBuiltIn: function () {
    if (!requireAdmin('还原赛事数据')) return;
    var self = this;
    wx.showModal({
      title: '还原内置赛事数据',
      content: '将清除你在「' + store.BUILTIN_NAME + '」上本地新增/修改的赛果，恢复到内置赛事数据。确认继续？',
      confirmColor: '#C0392B',
      success: function (res) {
        if (!res.confirm) return;
        store.resetBuiltInPatch();
        stats.invalidateCache();
        self.refreshList();
        wx.showToast({
          title: '已恢复默认数据',
          icon: 'success'
        });
      }
    });
  },

  exportCurrentJson: function () {
    var txt = store.exportTournamentJson(this.data.activeId);
    wx.setClipboardData({
      data: txt,
      success: function () {
        wx.showToast({
          title: '赛事 JSON 已复制',
          icon: 'success'
        });
      }
    });
  },

  toggleImportBox: function () {
    if (!requireAdmin('导入赛事')) return;
    this.setData({
      showImportBox: !this.data.showImportBox,
      importError: ''
    });
  },

  onImportInput: function (e) {
    this.setData({
      importJsonText: e.detail.value || '',
      importError: ''
    });
  },

  submitImport: function () {
    if (!requireAdmin('导入赛事')) return;
    var res = store.importTournamentJson(this.data.importJsonText, true);
    if (!res.ok) {
      this.setData({ importError: res.message });
      return;
    }
    stats.invalidateCache();
    this.setData({
      showImportBox: false,
      importJsonText: '',
      importError: ''
    });
    this.refreshList();
    wx.showToast({
      title: '已导入并切换',
      icon: 'success'
    });
  },

  onShareAppMessage: function () {
    return {
      title: 'L.LEAGUE 赛事切换与管理',
      path: '/pages/tournaments/tournaments'
    };
  }
});
