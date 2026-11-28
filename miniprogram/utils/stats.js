var store = require('./leagueStore.js');
var fmt = require('./format.js');

var STAGE_MAP = {
  regular: '常规赛',
  semi: '半决赛',
  final: '决赛'
};

var _cacheMap = {};

function invalidateCache() {
  _cacheMap = {};
}

function mapKeys(obj) {
  return Object.keys(obj || {});
}

function noteForFromData(L, date, stage) {
  var notes = (L && L.notes) || {};
  var st = stage || 'regular';
  var keyWithStage = st + ':' + date;
  if (notes[keyWithStage] && String(notes[keyWithStage]).trim()) {
    return String(notes[keyWithStage]).trim();
  }
  if (notes[date] && String(notes[date]).trim()) {
    return String(notes[date]).trim();
  }
  return '';
}

function noteFor(date, stage) {
  var s = build();
  return noteForFromData(s._raw, date, stage);
}

function formatHalvesRange(halves) {
  if (!halves || !halves.length) return '';
  if (halves.length === 1) return '第 ' + halves[0] + ' 半庄';
  return '第 ' + halves[0] + '–' + halves[halves.length - 1] + ' 半庄';
}

function computeStatsForTournament(tObj) {
  var L = tObj.data || {};
  var rawTeams = L.teams || [];
  var rawPlayers = L.players || [];
  var rawRecords = L.records || [];
  var rawSchedule = L.schedule || [];

  var teamMap = {};
  var i;
  for (i = 0; i < rawTeams.length; i++) {
    var t0 = rawTeams[i];
    teamMap[t0.id] = t0.name;
  }

  // 按 half 分组并按 pt 降序计算 1~4 位
  var byHalf = {};
  for (i = 0; i < rawRecords.length; i++) {
    var r0 = rawRecords[i];
    var hk = String(r0.half);
    if (!byHalf[hk]) byHalf[hk] = [];
    byHalf[hk].push(r0);
  }

  var halfNumsAsc = mapKeys(byHalf).map(function (k) {
    return Number(k);
  }).sort(function (a, b) {
    return a - b;
  });

  var halfObjMap = {};
  var halvesDesc = [];
  var latestDate = '';

  for (i = 0; i < halfNumsAsc.length; i++) {
    var hNum = halfNumsAsc[i];
    var rawRows = byHalf[String(hNum)].slice().sort(function (a, b) {
      return b.pt - a.pt;
    });
    var firstRow = rawRows[0];
    var hDate = firstRow ? firstRow.date : '';
    var hStage = firstRow ? (firstRow.stage || 'regular') : 'regular';
    if (hDate && hDate > latestDate) latestDate = hDate;

    var rows = [];
    for (var j = 0; j < rawRows.length; j++) {
      var rr = rawRows[j];
      var ptVal = fmt.round1(rr.pt);
      rows.push({
        player: rr.player,
        encodedName: encodeURIComponent(rr.player),
        team: rr.team,
        teamName: teamMap[rr.team] || rr.team,
        // 优先采用录入顺位（支持并列，例如两人同为 3 位）；未录入时按 pt 降序推导
        rank: (rr.rank && rr.rank >= 1) ? rr.rank : j + 1,
        pt: ptVal,
        ptText: fmt.fmtPt(ptVal),
        up: ptVal >= 0
      });
    }

    var halfObj = {
      half: hNum,
      date: hDate,
      dateLabel: fmt.dateLabel(hDate),
      weekday: fmt.weekdayLabel(hDate),
      stage: hStage,
      stageName: STAGE_MAP[hStage] || hStage,
      note: noteForFromData(L, hDate, hStage),
      rows: rows
    };
    halfObjMap[String(hNum)] = halfObj;
    halvesDesc.unshift(halfObj);
  }

  // 聚合每位选手战绩（保留名册中的全部选手）
  var pMap = {};
  for (i = 0; i < rawPlayers.length; i++) {
    var pl = rawPlayers[i];
    pMap[pl.name] = {
      name: pl.name,
      encodedName: encodeURIComponent(pl.name),
      team: pl.team,
      teamName: teamMap[pl.team] || pl.team,
      totalRaw: 0,
      n: 0,
      ranks: [0, 0, 0, 0],
      rankSum: 0,
      best: null,
      worst: null,
      historyAsc: []
    };
  }

  for (i = 0; i < halfNumsAsc.length; i++) {
    var hObj = halfObjMap[String(halfNumsAsc[i])];
    for (var k = 0; k < hObj.rows.length; k++) {
      var row = hObj.rows[k];
      var p = pMap[row.player];
      if (!p) {
        p = {
          name: row.player,
          encodedName: encodeURIComponent(row.player),
          team: row.team,
          teamName: row.teamName,
          totalRaw: 0,
          n: 0,
          ranks: [0, 0, 0, 0],
          rankSum: 0,
          best: null,
          worst: null,
          historyAsc: []
        };
        pMap[row.player] = p;
      }
      p.totalRaw += row.pt;
      p.n += 1;
      p.ranks[row.rank - 1] += 1;
      p.rankSum += row.rank;
      if (p.best === null || row.pt > p.best) p.best = row.pt;
      if (p.worst === null || row.pt < p.worst) p.worst = row.pt;
      p.historyAsc.push({
        half: hObj.half,
        date: hObj.date,
        dateLabel: hObj.dateLabel,
        weekday: hObj.weekday,
        stage: hObj.stage,
        rank: row.rank,
        pt: row.pt,
        ptText: row.ptText,
        up: row.up,
        note: hObj.note,
        rows: hObj.rows
      });
    }
  }

  var playerNames = mapKeys(pMap);
  var players = [];
  for (i = 0; i < playerNames.length; i++) {
    var po = pMap[playerNames[i]];
    var total = fmt.round1(po.totalRaw);
    var avg = po.n ? fmt.round1(total / po.n) : 0;
    var first = po.ranks[0];
    var top2 = po.ranks[0] + po.ranks[1];
    var avoid4 = po.n - po.ranks[3];
    var firstRate = po.n ? Math.round(first / po.n * 100) : 0;
    var top2Rate = po.n ? Math.round(top2 / po.n * 100) : 0;
    var avoid4Rate = po.n ? Math.round(avoid4 / po.n * 100) : 0;
    var avgRank = po.n ? fmt.round2(po.rankSum / po.n) : 0;
    var bestVal = po.best === null ? 0 : po.best;
    var worstVal = po.worst === null ? 0 : po.worst;

    var rankBars = [];
    for (var rIdx = 0; rIdx < 4; rIdx++) {
      var cnt = po.ranks[rIdx];
      var pctVal = po.n ? Math.round(cnt / po.n * 100) : 0;
      rankBars.push({
        rank: rIdx + 1,
        label: (rIdx + 1) + ' 位',
        count: cnt,
        pct: pctVal,
        pctText: pctVal + '%'
      });
    }

    var historyDesc = po.historyAsc.slice().reverse();
    var recentRanks = [];
    for (var m = 0; m < historyDesc.length && m < 5; m++) {
      recentRanks.push(historyDesc[m].rank);
    }

    players.push({
      name: po.name,
      encodedName: po.encodedName,
      team: po.team,
      teamName: po.teamName,
      rank: 0,
      teamRank: 0,
      teamSize: 0,
      n: po.n,
      total: total,
      totalText: po.n ? fmt.fmtPt(total) : '0.0',
      up: total >= 0,
      avg: avg,
      avgText: po.n ? fmt.fmtPt(avg) : '0.0',
      avgUp: avg >= 0,
      ranks: po.ranks,
      rankBars: rankBars,
      first: first,
      firstRate: firstRate,
      firstRateText: firstRate + '%',
      top2: top2,
      top2Rate: top2Rate,
      top2RateText: top2Rate + '%',
      avoid4: avoid4,
      avoid4Rate: avoid4Rate,
      avoid4RateText: avoid4Rate + '%',
      avgRank: avgRank,
      avgRankText: fmt.fmtAvgRank(avgRank),
      best: bestVal,
      bestText: po.n ? fmt.fmtPt(bestVal) : '-',
      worst: worstVal,
      worstText: po.n ? fmt.fmtPt(worstVal) : '-',
      recentRanks: recentRanks,
      history: historyDesc
    });
  }

  players.sort(function (a, b) {
    if ((b.n > 0 ? 1 : 0) !== (a.n > 0 ? 1 : 0)) {
      return (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0);
    }
    return (b.total - a.total) || (b.avg - a.avg) || a.name.localeCompare(b.name);
  });

  var playerByName = {};
  for (i = 0; i < players.length; i++) {
    players[i].rank = i + 1;
    playerByName[players[i].name] = players[i];
  }

  // 聚合队伍战绩
  var teams = [];
  for (i = 0; i < rawTeams.length; i++) {
    var td = rawTeams[i];
    var members = [];
    for (var j2 = 0; j2 < players.length; j2++) {
      if (players[j2].team === td.id) members.push(players[j2]);
    }
    members.sort(function (a, b) {
      if ((b.n > 0 ? 1 : 0) !== (a.n > 0 ? 1 : 0)) {
        return (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0);
      }
      return (b.total - a.total) || (b.avg - a.avg) || a.name.localeCompare(b.name);
    });
    for (var mi = 0; mi < members.length; mi++) {
      members[mi].teamRank = mi + 1;
      members[mi].teamSize = members.length;
    }

    var teamTotalSum = 0;
    var teamN = 0;
    var teamRanks = [0, 0, 0, 0];
    var teamRankSum = 0;
    for (mi = 0; mi < members.length; mi++) {
      teamTotalSum += members[mi].total;
      teamN += members[mi].n;
      for (var ri = 0; ri < 4; ri++) {
        teamRanks[ri] += members[mi].ranks[ri];
        teamRankSum += members[mi].ranks[ri] * (ri + 1);
      }
    }
    var teamTotal = fmt.round1(teamTotalSum);
    var teamAvg = teamN ? fmt.round1(teamTotal / teamN) : 0;
    var teamFirstRate = teamN ? Math.round(teamRanks[0] / teamN * 100) : 0;
    var teamTop2Rate = teamN ? Math.round((teamRanks[0] + teamRanks[1]) / teamN * 100) : 0;
    var teamAvoid4Rate = teamN ? Math.round((teamN - teamRanks[3]) / teamN * 100) : 0;
    var teamAvgRank = teamN ? fmt.round2(teamRankSum / teamN) : 0;

    var teamHistory = [];
    for (var hi = 0; hi < halvesDesc.length; hi++) {
      var hd = halvesDesc[hi];
      for (var rj = 0; rj < hd.rows.length; rj++) {
        var hrow = hd.rows[rj];
        if (hrow.team === td.id) {
          teamHistory.push({
            half: hd.half,
            date: hd.date,
            dateLabel: hd.dateLabel,
            weekday: hd.weekday,
            player: hrow.player,
            encodedName: hrow.encodedName,
            rank: hrow.rank,
            pt: hrow.pt,
            ptText: hrow.ptText,
            up: hrow.up,
            note: hd.note
          });
        }
      }
    }

    var teamRecentRanks = [];
    for (var tr = 0; tr < teamHistory.length && tr < 4; tr++) {
      teamRecentRanks.push(teamHistory[tr].rank);
    }

    teams.push({
      id: td.id,
      name: td.name,
      rank: 0,
      total: teamTotal,
      totalText: fmt.fmtPt(teamTotal),
      up: teamTotal >= 0,
      n: teamN,
      avg: teamAvg,
      avgText: teamN ? fmt.fmtPt(teamAvg) : '0.0',
      avgUp: teamAvg >= 0,
      memberCount: members.length,
      members: members,
      ranks: teamRanks,
      first: teamRanks[0],
      firstRate: teamFirstRate,
      firstRateText: teamFirstRate + '%',
      top2Rate: teamTop2Rate,
      top2RateText: teamTop2Rate + '%',
      avoid4Rate: teamAvoid4Rate,
      avoid4RateText: teamAvoid4Rate + '%',
      avgRank: teamAvgRank,
      avgRankText: fmt.fmtAvgRank(teamAvgRank),
      recentRanks: teamRecentRanks,
      inPlayoffZone: false,
      gapToFirstText: '',
      gapToCutlineText: '',
      history: teamHistory
    });
  }

  teams.sort(function (a, b) {
    if ((b.n > 0 ? 1 : 0) !== (a.n > 0 ? 1 : 0)) {
      return (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0);
    }
    return (b.total - a.total) || (b.avg - a.avg) || a.id.localeCompare(b.id);
  });

  var teamById = {};
  var topTeamTotal = teams.length ? teams[0].total : 0;
  var fourthTotal = teams.length >= 4 ? teams[3].total : 0;
  var fifthTotal = teams.length >= 5 ? teams[4].total : 0;

  for (i = 0; i < teams.length; i++) {
    var tm = teams[i];
    tm.rank = i + 1;
    tm.inPlayoffZone = tm.rank <= 4;
    if (tm.rank === 1) {
      tm.gapToFirstText = '榜首';
    } else {
      tm.gapToFirstText = '距榜首 ' + fmt.fmtNum1(topTeamTotal - tm.total);
    }
    if (tm.rank <= 4) {
      if (teams.length >= 5) {
        tm.gapToCutlineText = '领先第5名 ' + fmt.fmtNum1(tm.total - fifthTotal);
      } else {
        tm.gapToCutlineText = '晋级区内';
      }
    } else {
      tm.gapToCutlineText = '距第4名差 ' + fmt.fmtNum1(fourthTotal - tm.total);
    }
    teamById[tm.id] = tm;
  }

  // 构建 previews 索引
  var previewMap = {};
  var rawPreviews = L.previews || [];
  for (i = 0; i < rawPreviews.length; i++) {
    var pv = rawPreviews[i];
    var pStage = pv.stage || 'regular';
    var pvPlayers = [];
    for (var pi = 0; pi < (pv.players || []).length; pi++) {
      var pName = pv.players[pi];
      var pInfo = playerByName[pName];
      pvPlayers.push({
        name: pName,
        encodedName: encodeURIComponent(pName),
        team: pInfo ? pInfo.team : '',
        teamName: pInfo ? pInfo.teamName : ''
      });
    }
    previewMap[pStage + ':' + pv.date] = {
      date: pv.date,
      dateLabel: fmt.dateLabel(pv.date),
      time: pv.time || '',
      stage: pStage,
      players: pvPlayers
    };
  }

  // 赛程
  var totalScheduleHalves = 0;
  var days = [];
  for (i = 0; i < rawSchedule.length; i++) {
    var sc = rawSchedule[i];
    var scStage = sc.stage || 'regular';
    var scHalves = [];
    var doneCount = 0;
    for (var shi = 0; shi < sc.halves.length; shi++) {
      var shNum = sc.halves[shi];
      totalScheduleHalves += 1;
      var matchedHalf = halfObjMap[String(shNum)];
      if (matchedHalf) {
        doneCount += 1;
        scHalves.push({
          half: shNum,
          done: true,
          rows: matchedHalf.rows
        });
      } else {
        scHalves.push({
          half: shNum,
          done: false,
          rows: []
        });
      }
    }

    var scTeams = [];
    for (var sti = 0; sti < sc.teams.length; sti++) {
      var tid = sc.teams[sti];
      var tobj = teamById[tid];
      if (tobj) {
        scTeams.push({
          id: tobj.id,
          name: tobj.name,
          rank: tobj.rank,
          totalText: tobj.totalText,
          up: tobj.up
        });
      }
    }

    var allDone = scHalves.length > 0 && doneCount === scHalves.length;
    var pvObj = previewMap[scStage + ':' + sc.date] || null;
    days.push({
      id: 'day-' + i,
      date: sc.date,
      dateLabel: fmt.dateLabel(sc.date),
      weekday: fmt.weekdayLabel(sc.date),
      time: sc.time || (pvObj && pvObj.time) || '',
      timeText: (sc.time || (pvObj && pvObj.time)) || '时间待定',
      stage: scStage,
      stageName: STAGE_MAP[scStage] || scStage,
      teamIds: sc.teams.slice(),
      teams: scTeams,
      halves: scHalves,
      halvesLabel: formatHalvesRange(sc.halves),
      doneCount: doneCount,
      totalCount: scHalves.length,
      allDone: allDone,
      anyDone: doneCount > 0,
      note: noteForFromData(L, sc.date, scStage),
      preview: !allDone ? pvObj : null
    });
  }

  var doneHalvesCount = halfNumsAsc.length;
  var effectiveTotal = totalScheduleHalves > doneHalvesCount ? totalScheduleHalves : doneHalvesCount;
  var pct = effectiveTotal ? Math.round(doneHalvesCount / effectiveTotal * 100) : 0;
  var activeStage = (L.phase && L.phase.active) || 'regular';

  return {
    tournamentId: tObj.id,
    tournamentName: tObj.name,
    tournamentBuiltIn: !!tObj.builtIn,
    activeStage: activeStage,
    stageName: STAGE_MAP[activeStage] || activeStage,
    latestDate: latestDate,
    latestDateLabel: latestDate ? fmt.dateLabel(latestDate) : '暂无战报',
    progress: {
      done: doneHalvesCount,
      total: effectiveTotal,
      remaining: Math.max(0, effectiveTotal - doneHalvesCount),
      pct: pct
    },
    summary: {
      teams: teams.length,
      players: players.length,
      halves: doneHalvesCount,
      totalHalves: effectiveTotal,
      remainingHalves: Math.max(0, effectiveTotal - doneHalvesCount)
    },
    teams: teams,
    players: players,
    halves: halvesDesc,
    days: days,
    teamById: teamById,
    playerByName: playerByName,
    _raw: L
  };
}

function buildForTournament(tid) {
  var targetId = tid || store.getActiveTournamentId();
  var cacheKey = targetId + '@' + store.getVersion();
  if (_cacheMap[cacheKey]) return _cacheMap[cacheKey];
  var tObj = store.getTournamentData(targetId);
  var computed = computeStatsForTournament(tObj);
  _cacheMap[cacheKey] = computed;
  return computed;
}

function build() {
  return buildForTournament(store.getActiveTournamentId());
}

function getTeam(id) {
  var data = build();
  return data.teamById[id] || null;
}

function getPlayer(name) {
  var data = build();
  return data.playerByName[name] || null;
}

function findPlayerByInput(rawInput, tid) {
  var q = String(rawInput || '').trim();
  if (!q) return null;
  var data = tid ? buildForTournament(tid) : build();
  if (data.playerByName[q]) return data.playerByName[q];
  var lower = q.toLowerCase();
  for (var i = 0; i < data.players.length; i++) {
    if (data.players[i].name.toLowerCase() === lower) {
      return data.playerByName[data.players[i].name];
    }
  }
  return null;
}

function searchPlayers(keyword, tid) {
  var q = String(keyword || '').trim().toLowerCase();
  var data = tid ? buildForTournament(tid) : build();
  if (!q) return data.players.slice();
  var out = [];
  for (var i = 0; i < data.players.length; i++) {
    var p = data.players[i];
    if (p.name.toLowerCase().indexOf(q) !== -1 || p.teamName.toLowerCase().indexOf(q) !== -1) {
      out.push(p);
    }
  }
  return out;
}

function enrichMatchDay(day, focusTeamId, refDateStr) {
  if (!day) return null;
  var cd = fmt.countdownInfo(day.date, day.allDone, refDateStr);
  var ownTeam = null;
  var opponents = [];
  for (var i = 0; i < day.teams.length; i++) {
    var t = day.teams[i];
    if (focusTeamId && t.id === focusTeamId) {
      ownTeam = t;
    } else {
      opponents.push(t);
    }
  }
  return {
    id: day.id,
    date: day.date,
    dateLabel: day.dateLabel,
    weekday: day.weekday,
    time: day.time,
    timeText: day.timeText,
    stage: day.stage,
    stageName: day.stageName,
    halves: day.halves,
    halvesLabel: day.halvesLabel,
    allDone: day.allDone,
    anyDone: day.anyDone,
    note: day.note,
    preview: day.preview,
    countdownText: cd.text,
    countdownKind: cd.kind,
    teams: day.teams,
    ownTeam: ownTeam,
    opponents: opponents
  };
}

function getUpcomingMatchesForTeam(teamId, refDateStr, limit) {
  var data = build();
  var ref = refDateStr || fmt.todayStr();
  var allUncompleted = [];
  var futureOrToday = [];
  for (var i = 0; i < data.days.length; i++) {
    var d = data.days[i];
    if (d.allDone) continue;
    if (d.teamIds.indexOf(teamId) === -1) continue;
    allUncompleted.push(d);
    if (d.date >= ref) {
      futureOrToday.push(d);
    }
  }
  var chosen = futureOrToday.length ? futureOrToday : allUncompleted;
  var maxLen = typeof limit === 'number' ? limit : chosen.length;
  var result = [];
  for (var j = 0; j < chosen.length && j < maxLen; j++) {
    result.push(enrichMatchDay(chosen[j], teamId, ref));
  }
  return result;
}

function getNextMatchForTeam(teamId, refDateStr) {
  var list = getUpcomingMatchesForTeam(teamId, refDateStr, 1);
  return list.length ? list[0] : null;
}

function getNextGlobalMatch(refDateStr) {
  var data = build();
  var ref = refDateStr || fmt.todayStr();
  var firstUncompleted = null;
  for (var i = 0; i < data.days.length; i++) {
    var d = data.days[i];
    if (d.allDone) continue;
    if (!firstUncompleted) firstUncompleted = d;
    if (d.date >= ref) {
      return enrichMatchDay(d, '', ref);
    }
  }
  return firstUncompleted ? enrichMatchDay(firstUncompleted, '', ref) : null;
}

function getDaysWithCountdown(refDateStr) {
  var data = build();
  var ref = refDateStr || fmt.todayStr();
  var out = [];
  for (var i = 0; i < data.days.length; i++) {
    var d = data.days[i];
    var cd = fmt.countdownInfo(d.date, d.allDone, ref);
    out.push({
      id: d.id,
      date: d.date,
      dateLabel: d.dateLabel,
      weekday: d.weekday,
      time: d.time,
      timeText: d.timeText,
      stage: d.stage,
      stageName: d.stageName,
      teamIds: d.teamIds,
      teams: d.teams,
      halves: d.halves,
      halvesLabel: d.halvesLabel,
      doneCount: d.doneCount,
      totalCount: d.totalCount,
      allDone: d.allDone,
      anyDone: d.anyDone,
      note: d.note,
      preview: d.preview,
      countdownText: cd.text,
      countdownKind: cd.kind
    });
  }
  return out;
}

function getScheduleHalvesList(tid) {
  var data = buildForTournament(tid);
  var out = [];
  for (var i = 0; i < data.days.length; i++) {
    var d = data.days[i];
    for (var j = 0; j < d.halves.length; j++) {
      var h = d.halves[j];
      out.push({
        half: h.half,
        date: d.date,
        dateLabel: d.dateLabel,
        weekday: d.weekday,
        time: d.time,
        timeText: d.timeText,
        stage: d.stage,
        stageName: d.stageName,
        done: h.done,
        rows: h.rows,
        note: d.note,
        teamIds: d.teamIds,
        teams: d.teams,
        teamNamesText: d.teams.map(function (t) { return t.name; }).join(' · ')
      });
    }
  }
  return out;
}

function buildPlayerShareText(name) {
  var s = build();
  var p = s.playerByName[name];
  if (!p) return '';
  var t = s.teamById[p.team];
  var lines = [
    '【' + s.tournamentName + ' · 个人战绩】' + p.name + '（' + p.teamName + '）',
    '个人总分：' + p.totalText + ' PT（总榜 #' + p.rank + ' / 队内 #' + p.teamRank + '）',
    '出战 ' + p.n + ' 半庄 · 场均 ' + p.avgText + ' · 一位率 ' + p.firstRateText + ' · 避四率 ' + p.avoid4RateText,
    '顺位分布：1位 ' + p.ranks[0] + ' / 2位 ' + p.ranks[1] + ' / 3位 ' + p.ranks[2] + ' / 4位 ' + p.ranks[3]
  ];
  if (t) {
    lines.push('队伍战绩：' + t.name + ' #' + t.rank + '（' + t.totalText + ' PT，场均 ' + t.avgText + '）');
  }
  return lines.join('\n');
}

module.exports = {
  build: build,
  buildForTournament: buildForTournament,
  invalidateCache: invalidateCache,
  noteFor: noteFor,
  getTeam: getTeam,
  getPlayer: getPlayer,
  findPlayerByInput: findPlayerByInput,
  searchPlayers: searchPlayers,
  getNextMatchForTeam: getNextMatchForTeam,
  getUpcomingMatchesForTeam: getUpcomingMatchesForTeam,
  getNextGlobalMatch: getNextGlobalMatch,
  getDaysWithCountdown: getDaysWithCountdown,
  getScheduleHalvesList: getScheduleHalvesList,
  buildPlayerShareText: buildPlayerShareText
};
