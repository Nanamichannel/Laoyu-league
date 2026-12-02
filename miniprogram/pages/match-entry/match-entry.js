var store = require('../../utils/leagueStore.js');
var stats = require('../../utils/stats.js');
var fmt = require('../../utils/format.js');
var auth = require('../../utils/auth.js');
var cloudApi = require('../../utils/cloudApi.js');

function emptyRows() {
  var rows = [];
  for (var i = 0; i < 4; i++) {
    rows.push({
      seat: i + 1,
      player: '',
      ptStr: '',
      matchedTeamId: '',
      matchedTeamName: '',
      isNewPlayer: false,
      newPlayerTeamId: '',
      statusKind: 'empty',
      statusText: '请输入选手 ID',
      liveRank: 0,
      suggestions: []
    });
  }
  return rows;
}

Page({
  data: {
    tid: '',
    tournamentName: '',
    progressText: '',
    tab: 'pending',
    allHalves: [],
    filteredHalves: [],
    selectedHalfNum: 0,
    selectedHalfObj: null,
    pickerExpanded: false,
    allTeams: [],
    quickTeamId: '',
    quickTeamMembers: [],
    rows: emptyRows(),
    sumText: '0.0',
    sumZero: true,
    noteText: '',
    errorMsg: '',
    // 新增赛程表单
    newDayDate: fmt.todayStr(),
    newDayTime: '19:30',
    newDayTeamIds: [],
    newDayHalfCount: 2,
    newDayError: ''
  },

  onLoad: function (options) {
    // 只有管理员账号（伊吹萃香 / 知弦，且已通过密码验证）能进入录入页
    if (!auth.isAdmin()) {
      this.denied = true;
      wx.showModal({
        title: '无管理权限',
        content: '录入或修改赛果仅限管理员账号（伊吹萃香、知弦），请先在「我的」页用管理员密码登录。',
        showCancel: false,
        confirmText: '知道了',
        success: function () {
          wx.navigateBack({ delta: 1 });
        }
      });
      return;
    }
    var tid = (options && options.tid) ? decodeURIComponent(options.tid) : store.getActiveTournamentId();
    this.setData({ tid: tid });
    this.reloadTournament(0);
  },

  reloadTournament: function (preferredHalf) {
    var tid = this.data.tid || store.getActiveTournamentId();
    var s = stats.buildForTournament(tid);
    var allHalves = stats.getScheduleHalvesList(tid);

    var targetHalf = preferredHalf || this.data.selectedHalfNum;
    var found = null;
    var firstPending = null;
    var i;

    for (i = 0; i < allHalves.length; i++) {
      if (!allHalves[i].done && !firstPending) {
        firstPending = allHalves[i];
      }
      if (targetHalf && allHalves[i].half === targetHalf) {
        found = allHalves[i];
      }
    }

    if (!found) {
      found = firstPending || (allHalves.length ? allHalves[0] : null);
    }

    var tab = this.data.tab;
    if (!allHalves.length) {
      tab = 'addDay';
    } else if (tab === 'pending' && !firstPending) {
      tab = 'done';
    }

    this.setData({
      tid: s.tournamentId,
      tournamentName: s.tournamentName,
      progressText: s.progress.done + ' / ' + s.progress.total + ' 半庄',
      allHalves: allHalves,
      allTeams: s.teams,
      tab: tab,
      pickerExpanded: false
    });

    this.applyTabFilter();
    if (found) {
      this.selectHalfObject(found);
    } else {
      this.setData({
        selectedHalfNum: 0,
        selectedHalfObj: null,
        rows: emptyRows(),
        noteText: '',
        quickTeamId: '',
        quickTeamMembers: []
      });
    }
  },

  applyTabFilter: function () {
    var tab = this.data.tab;
    var all = this.data.allHalves;
    var list = [];
    for (var i = 0; i < all.length; i++) {
      if (tab === 'pending' && !all[i].done) list.push(all[i]);
      else if (tab === 'done' && all[i].done) list.push(all[i]);
    }
    if (tab === 'done') {
      list.sort(function (a, b) { return b.half - a.half; });
    } else {
      list.sort(function (a, b) { return a.half - b.half; });
    }
    this.setData({ filteredHalves: list });
  },

  switchTab: function (e) {
    var tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    this.setData({
      tab: tab,
      pickerExpanded: tab !== 'addDay',
      errorMsg: '',
      newDayError: ''
    });
    if (tab !== 'addDay') {
      this.applyTabFilter();
    }
  },

  togglePicker: function () {
    this.setData({
      pickerExpanded: !this.data.pickerExpanded
    });
  },

  pickHalf: function (e) {
    var halfNum = Number(e.currentTarget.dataset.half);
    var all = this.data.allHalves;
    for (var i = 0; i < all.length; i++) {
      if (all[i].half === halfNum) {
        this.selectHalfObject(all[i]);
        this.setData({ pickerExpanded: false });
        break;
      }
    }
  },

  selectHalfObject: function (hObj) {
    var rows = emptyRows();
    if (hObj.done && hObj.rows && hObj.rows.length === 4) {
      for (var i = 0; i < 4; i++) {
        var r = hObj.rows[i];
        rows[i].player = r.player;
        rows[i].ptStr = String(r.pt);
      }
    }
    this.setData({
      selectedHalfNum: hObj.half,
      selectedHalfObj: hObj,
      rows: rows,
      noteText: hObj.note || '',
      errorMsg: '',
      quickTeamId: hObj.teams && hObj.teams.length ? hObj.teams[0].id : '',
      quickTeamMembers: this.getMembersForTeam(hObj.teams && hObj.teams.length ? hObj.teams[0].id : '')
    });
    this.recomputeRowStates();
  },

  getMembersForTeam: function (teamId) {
    if (!teamId) return [];
    var s = stats.buildForTournament(this.data.tid);
    var t = s.teamById[teamId];
    return t ? t.members : [];
  },

  tapLockedTeam: function (e) {
    var teamId = e.currentTarget.dataset.id;
    if (!teamId) return;
    if (this.data.quickTeamId === teamId) {
      this.setData({ quickTeamId: '', quickTeamMembers: [] });
      return;
    }
    this.setData({
      quickTeamId: teamId,
      quickTeamMembers: this.getMembersForTeam(teamId)
    });
  },

  quickPickPlayer: function (e) {
    var name = e.currentTarget.dataset.name;
    var teamId = e.currentTarget.dataset.team;
    if (!name) return;

    var rows = this.data.rows.slice();
    // 若已存在同队席位则替换，否则填入第一个空席位
    var targetIdx = -1;
    var i;
    for (i = 0; i < 4; i++) {
      if (rows[i].player && rows[i].player.toLowerCase() === name.toLowerCase()) {
        wx.showToast({ title: '该选手已在席位中', icon: 'none' });
        return;
      }
    }
    for (i = 0; i < 4; i++) {
      var effectiveTeam = rows[i].matchedTeamId || rows[i].newPlayerTeamId;
      if (effectiveTeam === teamId) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      for (i = 0; i < 4; i++) {
        if (!String(rows[i].player || '').trim()) {
          targetIdx = i;
          break;
        }
      }
    }
    if (targetIdx === -1) targetIdx = 3;

    rows[targetIdx].player = name;
    rows[targetIdx].suggestions = [];
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  onPlayerInput: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var val = e.detail.value || '';
    var rows = this.data.rows.slice();
    rows[idx].player = val;
    rows[idx].suggestions = this.buildPlayerSuggestions(val);
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  onPlayerFocus: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var rows = this.data.rows.slice();
    for (var i = 0; i < 4; i++) {
      rows[i].suggestions = i === idx ? this.buildPlayerSuggestions(rows[i].player) : [];
    }
    this.setData({ rows: rows });
  },

  buildPlayerSuggestions: function (keyword) {
    var q = String(keyword || '').trim().toLowerCase();
    if (!q) return [];
    var s = stats.buildForTournament(this.data.tid);
    var hObj = this.data.selectedHalfObj;
    var lockedSet = {};
    var i;
    if (hObj && hObj.teamIds) {
      for (i = 0; i < hObj.teamIds.length; i++) {
        lockedSet[hObj.teamIds[i]] = true;
      }
    }
    var inMatch = [];
    var others = [];
    for (i = 0; i < s.players.length; i++) {
      var p = s.players[i];
      if (p.name.toLowerCase().indexOf(q) !== -1 || p.teamName.toLowerCase().indexOf(q) !== -1) {
        if (lockedSet[p.team]) inMatch.push(p);
        else others.push(p);
      }
    }
    return inMatch.concat(others).slice(0, 6);
  },

  chooseSuggestion: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var name = e.currentTarget.dataset.name;
    var rows = this.data.rows.slice();
    rows[idx].player = name;
    rows[idx].suggestions = [];
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  pickNewPlayerTeam: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var teamId = e.currentTarget.dataset.team;
    var rows = this.data.rows.slice();
    rows[idx].newPlayerTeamId = teamId;
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  onPtInput: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var val = e.detail.value || '';
    var rows = this.data.rows.slice();
    rows[idx].ptStr = val;
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  toggleSign: function (e) {
    var idx = Number(e.currentTarget.dataset.idx);
    var rows = this.data.rows.slice();
    var s = String(rows[idx].ptStr || '').trim();
    if (!s) {
      rows[idx].ptStr = '-';
    } else if (s.charAt(0) === '-') {
      rows[idx].ptStr = s.slice(1);
    } else if (s.charAt(0) === '+') {
      rows[idx].ptStr = '-' + s.slice(1);
    } else {
      rows[idx].ptStr = '-' + s;
    }
    this.setData({ rows: rows, errorMsg: '' });
    this.recomputeRowStates();
  },

  onNoteInput: function (e) {
    this.setData({ noteText: e.detail.value || '' });
  },

  recomputeRowStates: function () {
    var hObj = this.data.selectedHalfObj;
    var s = stats.buildForTournament(this.data.tid);
    var lockedTeamIds = (hObj && hObj.teamIds) ? hObj.teamIds : [];
    var rows = this.data.rows.slice();

    var teamUseCount = {};
    var i;
    for (i = 0; i < 4; i++) {
      var rawName = String(rows[i].player || '').trim();
      if (!rawName) {
        rows[i].matchedTeamId = '';
        rows[i].matchedTeamName = '';
        rows[i].isNewPlayer = false;
        rows[i].statusKind = 'empty';
        rows[i].statusText = '请输入或点选选手 ID';
        continue;
      }

      var found = stats.findPlayerByInput(rawName, this.data.tid);
      if (found) {
        rows[i].matchedTeamId = found.team;
        rows[i].matchedTeamName = found.teamName;
        rows[i].isNewPlayer = false;
        rows[i].newPlayerTeamId = '';
        teamUseCount[found.team] = (teamUseCount[found.team] || 0) + 1;
      } else {
        rows[i].matchedTeamId = '';
        rows[i].matchedTeamName = '';
        rows[i].isNewPlayer = true;
        if (rows[i].newPlayerTeamId) {
          teamUseCount[rows[i].newPlayerTeamId] = (teamUseCount[rows[i].newPlayerTeamId] || 0) + 1;
        }
      }
    }

    var sum = 0;
    var validPts = [];
    for (i = 0; i < 4; i++) {
      var r = rows[i];
      if (r.statusKind !== 'empty') {
        if (r.isNewPlayer) {
          if (r.newPlayerTeamId) {
            var nt = s.teamById[r.newPlayerTeamId];
            if (teamUseCount[r.newPlayerTeamId] > 1) {
              r.statusKind = 'err';
              r.statusText = '⚠ 队伍重复（' + (nt ? nt.name : r.newPlayerTeamId) + '）';
            } else {
              r.statusKind = 'ok';
              r.statusText = '新选手 → ' + (nt ? nt.name : r.newPlayerTeamId);
            }
          } else {
            r.statusKind = 'warn';
            r.statusText = '新选手：请下方点选所属队伍';
          }
        } else {
          var inLocked = lockedTeamIds.indexOf(r.matchedTeamId) !== -1;
          if (!inLocked) {
            r.statusKind = 'err';
            r.statusText = '⚠ 属于「' + r.matchedTeamName + '」（非本场队伍）';
          } else if (teamUseCount[r.matchedTeamId] > 1) {
            r.statusKind = 'err';
            r.statusText = '⚠ 队伍重复：' + r.matchedTeamName;
          } else {
            r.statusKind = 'ok';
            r.statusText = '✓ 自动匹配：' + r.matchedTeamName;
          }
        }
      }

      var ptStr = String(r.ptStr || '').trim();
      var ptNum = Number(ptStr);
      if (ptStr !== '' && ptStr !== '-' && ptStr !== '+' && !isNaN(ptNum) && isFinite(ptNum)) {
        sum += ptNum;
        validPts.push({ idx: i, pt: ptNum });
      }
      r.liveRank = 0;
    }

    if (validPts.length >= 2) {
      validPts.sort(function (a, b) { return b.pt - a.pt; });
      for (i = 0; i < validPts.length; i++) {
        rows[validPts[i].idx].liveRank = i + 1;
      }
    }

    // 同步顶部锁定队伍的已匹配状态
    var lockedStatus = [];
    if (hObj && hObj.teams) {
      for (i = 0; i < hObj.teams.length; i++) {
        var lt = hObj.teams[i];
        var matchedName = '';
        for (var j = 0; j < 4; j++) {
          var effTeam = rows[j].matchedTeamId || rows[j].newPlayerTeamId;
          if (effTeam === lt.id && rows[j].player) {
            matchedName = rows[j].player;
            break;
          }
        }
        lockedStatus.push({
          id: lt.id,
          name: lt.name,
          matchedPlayer: matchedName
        });
      }
    }

    var sumRounded = fmt.round1(sum);
    var updatedHalfObj = hObj ? {
      half: hObj.half,
      date: hObj.date,
      dateLabel: hObj.dateLabel,
      weekday: hObj.weekday,
      timeText: hObj.timeText,
      stage: hObj.stage,
      stageName: hObj.stageName,
      done: hObj.done,
      teams: lockedStatus,
      teamIds: hObj.teamIds
    } : null;

    this.setData({
      rows: rows,
      selectedHalfObj: updatedHalfObj,
      sumText: fmt.fmtPt(sumRounded),
      sumZero: Math.abs(sumRounded) < 0.05
    });
  },

  submitSaveHalf: function () {
    var hObj = this.data.selectedHalfObj;
    if (!hObj) {
      this.setData({ errorMsg: '请先选择一场比赛' });
      return;
    }
    var entries = [];
    for (var i = 0; i < 4; i++) {
      var r = this.data.rows[i];
      entries.push({
        player: r.player,
        team: r.matchedTeamId || r.newPlayerTeamId,
        pt: r.ptStr
      });
    }

    var res = store.saveHalfResult(this.data.tid, {
      half: hObj.half,
      date: hObj.date,
      stage: hObj.stage,
      entries: entries,
      note: this.data.noteText
    });

    if (!res.ok) {
      this.setData({ errorMsg: res.message });
      return;
    }

    // 同步到云开发，其他玩家的下一次打开就能看到
    if (cloudApi.enabled() && auth.isAdmin() && this.data.tid === store.BUILTIN_ID) {
      var adminPw = auth.getAdminPassword();
      if (adminPw) {
        wx.showLoading({ title: '同步云端…', mask: true });
        cloudApi.saveResult({
          password: adminPw,
          half: hObj.half,
          date: hObj.date,
          stage: hObj.stage,
          entries: entries
        }, function (r) {
          wx.hideLoading();
          wx.showModal({
            title: r.ok ? '已同步到云端' : '云端同步失败',
            content: r.ok
              ? '第 ' + hObj.half + ' 半庄 ' + r.count + ' 条已写入，版本 v' + (r.version || 0) + '，其他手机刷新即可看到'
              : (r.message || '未知错误'),
            showCancel: false
          });
        });
      } else {
        wx.showModal({
          title: '未同步到云端',
          content: '本机已保存，但这次没有管理员口令，所以只存在这台手机上。\\n请到「我的」页用管理员密码重新登录后再录一次。',
          showCancel: false
        });
      }
    }

    stats.invalidateCache();
    var allAfter = stats.getScheduleHalvesList(this.data.tid);
    var nextPending = null;
    for (var j = 0; j < allAfter.length; j++) {
      if (!allAfter[j].done && allAfter[j].half > hObj.half) {
        nextPending = allAfter[j];
        break;
      }
    }
    if (!nextPending) {
      for (j = 0; j < allAfter.length; j++) {
        if (!allAfter[j].done) {
          nextPending = allAfter[j];
          break;
        }
      }
    }

    this.reloadTournament(nextPending ? nextPending.half : hObj.half);
    wx.showToast({
      title: '第 ' + hObj.half + ' 半庄已保存',
      icon: 'success'
    });
  },

  // 新增赛程日
  onNewDayDateChange: function (e) {
    this.setData({ newDayDate: e.detail.value, newDayError: '' });
  },

  onNewDayTimeInput: function (e) {
    this.setData({ newDayTime: e.detail.value || '' });
  },

  toggleNewDayTeam: function (e) {
    var tid = e.currentTarget.dataset.id;
    var cur = this.data.newDayTeamIds.slice();
    var idx = cur.indexOf(tid);
    if (idx !== -1) {
      cur.splice(idx, 1);
    } else {
      if (cur.length >= 4) {
        wx.showToast({ title: '最多选择 4 支队伍', icon: 'none' });
        return;
      }
      cur.push(tid);
    }
    this.setData({ newDayTeamIds: cur, newDayError: '' });
  },

  setNewDayHalfCount: function (e) {
    this.setData({ newDayHalfCount: Number(e.currentTarget.dataset.cnt) || 2 });
  },

  submitNewDay: function () {
    var res = store.addScheduleDay(this.data.tid, {
      date: this.data.newDayDate,
      time: this.data.newDayTime,
      teamIds: this.data.newDayTeamIds,
      halfCount: this.data.newDayHalfCount
    });
    if (!res.ok) {
      this.setData({ newDayError: res.message });
      return;
    }
    stats.invalidateCache();
    var firstNewHalf = res.day.halves[0];
    this.setData({
      tab: 'pending',
      newDayTeamIds: [],
      newDayError: ''
    });
    this.reloadTournament(firstNewHalf);
    wx.showToast({
      title: '赛程已添加',
      icon: 'success'
    });
  }
});
