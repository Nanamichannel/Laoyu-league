var stats = require('../../utils/stats.js');
var auth = require('../../utils/auth.js');
var thunder = require('../../utils/thunder.js');
var avatar = require('../../utils/avatar.js');

Page({
  data: {
    player: null,
    avatarUrl: '',
    isCurrentLogin: false,
    expandedHalf: 0,
    thunderTheme: false,
    thunderCanvasVisible: false,
    thunderShaking: false,
    thunderBannerVisible: false,
    bannerKicker: 'POLARIS · LASER EYES',
    bannerMain: '⚡ 雷霆电眼逼人 ⚡',
    bannerSub: '点击上方头像可切换形态',
    polarisAvatar: '/assets/polaris_1.jpg'
  },

  onLoad: function (options) {
    var name = options && options.name ? decodeURIComponent(options.name) : '';
    this.playerName = name;
    this.fromSource = (options && options.from) || '';
    this._thunderStop = null;
    this._thunderTimers = [];
    this.loadPlayer(name, true);
  },

  onShow: function () {
    if (this.playerName) {
      this.loadPlayer(this.playerName, false);
    }
  },

  onUnload: function () {
    this.cleanupThunder();
  },

  cleanupThunder: function () {
    if (this._thunderStop) {
      this._thunderStop();
      this._thunderStop = null;
    }
    var timers = this._thunderTimers || [];
    for (var i = 0; i < timers.length; i++) {
      clearTimeout(timers[i]);
    }
    this._thunderTimers = [];
  },

  loadPlayer: function (name, isInitial) {
    var p = stats.getPlayer(name);
    if (!p) {
      var s = stats.build();
      p = s.players.length ? s.players[0] : null;
    }
    if (!p) return;

    wx.setNavigationBarTitle({
      title: p.name + ' · 选手详情'
    });

    var currentName = auth.getCurrentPlayerName();
    var hitThunder = thunder.shouldTriggerThunder(p.name, currentName, this.fromSource);

    this.setData({
      player: p,
      avatarUrl: avatar.urlOf(p.name),
      isCurrentLogin: currentName === p.name,
      thunderTheme: isInitial ? hitThunder : (this.data.thunderTheme && currentName.toLowerCase() !== 'zjpolaris')
    });

    // 远程模式：后台刷新一次头像映射，拿到就更新（失败静默）
    if (avatar.remoteEnabled()) {
      var that = this;
      var targetName = p.name;
      avatar.refresh(function (res) {
        if (!res.ok) return;
        var url = avatar.urlOf(targetName);
        if (url !== that.data.avatarUrl) {
          that.setData({ avatarUrl: url });
        }
      });
    }

    if (isInitial && hitThunder) {
      this.triggerThunderShow();
    }
  },

  triggerThunderShow: function () {
    var self = this;
    self.cleanupThunder();

    self.setData({
      thunderCanvasVisible: true,
      thunderShaking: true,
      thunderBannerVisible: true,
      bannerKicker: 'POLARIS · LASER EYES',
      bannerMain: '⚡ 雷霆电眼逼人 ⚡',
      bannerSub: '双形态雷霆扫射开启',
      polarisAvatar: '/assets/polaris_1.jpg'
    }, function () {
      var query = wx.createSelectorQuery().in(self);
      query.select('#thunderCanvas').fields({ node: true, size: true }).exec(function (res) {
        if (!res || !res[0] || !res[0].node) return;
        var canvas = res[0].node;
        var w = res[0].width || 375;
        var h = res[0].height || 667;
        var dpr = 1.5;
        try {
          var sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          if (sys && sys.pixelRatio) dpr = sys.pixelRatio;
        } catch (e) {}

        self._thunderStop = thunder.playThunderCanvas(canvas, w, h, dpr, function () {
          self._thunderStop = null;
          self.setData({ thunderCanvasVisible: false });
        });
      });
    });

    try {
      wx.vibrateShort({ type: 'heavy' });
    } catch (e1) {}

    self._thunderTimers.push(setTimeout(function () {
      self.setData({ thunderShaking: false });
    }, 360));

    self._thunderTimers.push(setTimeout(function () {
      self.setData({
        bannerKicker: 'OVERDRIVE · FORM II',
        bannerMain: '✨ 美少女超载扫射 ✨',
        bannerSub: '双形态切换完成',
        polarisAvatar: '/assets/polaris_2.jpg'
      });
      try {
        wx.vibrateShort({ type: 'heavy' });
      } catch (e2) {}
    }, 1600));

    self._thunderTimers.push(setTimeout(function () {
      self.setData({ thunderBannerVisible: false });
    }, 2900));

    self._thunderTimers.push(setTimeout(function () {
      if (self.data.thunderCanvasVisible) {
        self.setData({ thunderCanvasVisible: false });
      }
    }, 3350));
  },

  replayThunder: function () {
    if (!this.data.thunderTheme) return;
    this.triggerThunderShow();
  },

  flipPolarisAvatar: function () {
    if (!this.data.thunderTheme) return;
    var isP1 = this.data.polarisAvatar === '/assets/polaris_1.jpg';
    var nextSrc = isP1 ? '/assets/polaris_2.jpg' : '/assets/polaris_1.jpg';
    this.setData({ polarisAvatar: nextSrc });
    try {
      wx.vibrateShort({ type: 'medium' });
    } catch (e) {}
    wx.showToast({
      title: isP1 ? '切换：美少女极星形态 ✨' : '切换：本体高压凝视 ⚡',
      icon: 'none'
    });
  },

  setAsMyId: function () {
    var p = this.data.player;
    if (!p) return;
    if (this.data.isCurrentLogin) {
      wx.switchTab({
        url: '/pages/mine/mine'
      });
      return;
    }
    var res = auth.loginById(p.name);
    if (res.ok) {
      var isSelfPolaris = String(p.name || '').toLowerCase() === 'zjpolaris';
      this.setData({
        isCurrentLogin: true,
        thunderTheme: isSelfPolaris ? false : this.data.thunderTheme
      });
      wx.showToast({
        title: '已登录为 ' + p.name,
        icon: 'success'
      });
    }
  },

  copyStats: function () {
    if (!this.data.player) return;
    var text = stats.buildPlayerShareText(this.data.player.name);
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

  toggleHalfExpand: function (e) {
    var half = Number(e.currentTarget.dataset.half);
    this.setData({
      expandedHalf: this.data.expandedHalf === half ? 0 : half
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
    if (!name || (this.data.player && name === this.data.player.name)) return;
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
    var p = this.data.player;
    if (p) {
      return {
        title: p.name + '（' + p.teamName + '）总分 ' + p.totalText + ' PT · L.LEAGUE',
        path: '/pages/player/player?name=' + encodeURIComponent(p.name)
      };
    }
    return {
      title: 'L.LEAGUE 选手详情',
      path: '/pages/index/index'
    };
  },

  onShareTimeline: function () {
    var p = this.data.player;
    return {
      title: p ? (p.name + ' · ' + p.totalText + ' PT') : 'L.LEAGUE 选手详情'
    };
  }
});
