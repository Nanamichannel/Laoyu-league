// 数值与日期格式化工具（避免在旧版 iOS 使用 new Date('YYYY-MM-DD')）

var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function round1(n) {
  var v = Math.round(Number(n || 0) * 10) / 10;
  return v === 0 ? 0 : v;
}

function round2(n) {
  var v = Math.round(Number(n || 0) * 100) / 100;
  return v === 0 ? 0 : v;
}

function fmtPt(n) {
  var v = round1(n);
  if (v > 0) return '+' + v.toFixed(1);
  if (v < 0) return v.toFixed(1);
  return '0.0';
}

function fmtNum1(n) {
  return round1(n).toFixed(1);
}

function fmtAvgRank(n) {
  if (!n) return '-';
  return round2(n).toFixed(2);
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function parseDate(str) {
  if (!str) return null;
  var parts = String(str).split('-');
  if (parts.length !== 3) return null;
  var y = parseInt(parts[0], 10);
  var m = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return new Date(y, m - 1, d);
}

function todayStr(nowDate) {
  var d = nowDate || new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function diffDays(fromStr, toStr) {
  var a = parseDate(fromStr);
  var b = parseDate(toStr);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function dateLabel(str) {
  var parts = String(str || '').split('-');
  if (parts.length !== 3) return str || '';
  return parts[1] + '/' + parts[2];
}

function weekdayLabel(str) {
  var d = parseDate(str);
  if (!d) return '';
  return WEEKDAYS[d.getDay()];
}

function countdownInfo(dateStr, allDone, refDateStr) {
  if (allDone) {
    return { text: '已完赛', kind: 'done' };
  }
  var base = refDateStr || todayStr();
  var delta = diffDays(base, dateStr);
  if (delta === 0) return { text: '今天', kind: 'today' };
  if (delta === 1) return { text: '明天', kind: 'soon' };
  if (delta === 2) return { text: '后天', kind: 'soon' };
  if (delta > 2) return { text: '还有 ' + delta + ' 天', kind: 'upcoming' };
  return { text: '待录入', kind: 'pending' };
}

module.exports = {
  round1: round1,
  round2: round2,
  fmtPt: fmtPt,
  fmtNum1: fmtNum1,
  fmtAvgRank: fmtAvgRank,
  parseDate: parseDate,
  todayStr: todayStr,
  diffDays: diffDays,
  dateLabel: dateLabel,
  weekdayLabel: weekdayLabel,
  countdownInfo: countdownInfo
};
