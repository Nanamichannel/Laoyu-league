# -*- coding: utf-8 -*-
"""把「L.league 选手个人榜单」xlsx 转成小程序数据源 data/league.backup.json。

用法：
    python tools/import-xlsx.py "路径\\L.league_选手个人榜单.xlsx"

数据来源：
    名册统计   → teams / players（队伍与选手的唯一真源）
    成绩录入   → records（逐半庄成绩，只取「已录入」）
    队伍积分榜 → 队伍编号映射（A-H）
    旧赛程     → 未开赛日期的队伍排期（xlsx 不含未来排期）
"""
import json
import re
import sys
from datetime import datetime

import openpyxl

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else 'data/league.backup.json'
OLD = 'data/league.backup.json'

# ---------- 工具 ----------

def cell_str(v):
    return '' if v is None else str(v).strip()

def norm_date(v):
    if v is None:
        return ''
    if isinstance(v, datetime):
        return v.strftime('%Y-%m-%d')
    s = str(v).strip()
    m = re.match(r'(\d{4})-(\d{2})-(\d{2})', s)
    if m:
        return "%s-%s-%s" % m.groups()
    return s

def round1(x):
    return round(float(x) + 0.0, 1)

# ---------- 读取工作簿 ----------
wb = openpyxl.load_workbook(SRC, data_only=True)
print('工作表:', wb.sheetnames)

# 1) 名册
roster_ws = wb['名册统计']
roster = []
for r in roster_ws.iter_rows(min_row=6, values_only=True):
    team, name = cell_str(r[0]), cell_str(r[1])
    if team and name:
        roster.append({'team': team, 'name': name})
print('名册人数:', len(roster))

team_names = []
for p in roster:
    if p['team'] not in team_names:
        team_names.append(p['team'])

# 2) 队伍编号（队伍积分榜右侧 A-H 映射）
id_by_name = {}
if '队伍积分榜' in wb.sheetnames:
    for r in wb['队伍积分榜'].iter_rows(min_row=5, values_only=True):
        code, name = cell_str(r[7] if len(r) > 7 else ''), cell_str(r[8] if len(r) > 8 else '')
        if re.fullmatch(r'[A-Z]', code) and name:
            id_by_name[name] = code

teams = []
for idx, name in enumerate(team_names):
    tid = id_by_name.get(name) or chr(ord('A') + idx)
    teams.append({'id': tid, 'name': name})
teams.sort(key=lambda t: t['id'])
print('队伍:', ', '.join('%s=%s' % (t['id'], t['name']) for t in teams))

team_by_name = {t['name']: t['id'] for t in teams}
name_by_lower = {p['name'].lower(): p['name'] for p in roster}

players = [{'name': p['name'], 'team': team_by_name[p['team']]} for p in roster]

# 3) 成绩录入
score_ws = wb['成绩录入']
records = []
skipped = []
unknown_players = {}

for r in score_ws.iter_rows(min_row=6, values_only=True):
    date = norm_date(r[0])
    half_raw, player_raw, team_raw, pt_raw, rank_raw = r[1], r[2], r[3], r[4], r[5]
    status = cell_str(r[6])
    player = cell_str(player_raw)
    if not player or status != '已录入':
        continue

    # 姓名大小写容错：MIki / Miki → miki
    canonical = name_by_lower.get(player.lower())
    if not canonical:
        unknown_players[player] = player
        canonical = player

    team_name = cell_str(team_raw)
    team_id = team_by_name.get(team_name)
    if not team_id:
        # 回退到名册里的队伍
        roster_team = next((p['team'] for p in roster if p['name'] == canonical), None)
        team_id = team_by_name.get(roster_team) if roster_team else None
    if not team_id:
        skipped.append({'player': canonical, 'half': half_raw, 'reason': '无法确定队伍'})
        continue

    try:
        pt = round1(pt_raw)
    except (TypeError, ValueError):
        skipped.append({'player': canonical, 'half': half_raw, 'reason': '分数无效'})
        continue

    rank = None
    try:
        rank = int(float(rank_raw))
    except (TypeError, ValueError):
        rank = None

    records.append({
        'date': date,
        'half': int(half_raw),
        'team': team_id,
        'player': canonical,
        'pt': pt,
        'rank': rank,
        'stage': 'regular',
    })

records.sort(key=lambda x: (x['half'], -x['pt']))
print('成绩记录:', len(records), '半庄范围:', records[0]['half'], '-', records[-1]['half'])
if unknown_players:
    print('⚠ 名册中不存在的姓名:', list(unknown_players))
if skipped:
    print('⚠ 跳过', len(skipped), '条:', skipped[:5])

# 4) 赛程：已赛日期取实际队伍；未赛日期沿用旧赛程排期
old_path = OLD
try:
    with open(old_path, 'r', encoding='utf-8') as f:
        old = json.load(f)
except FileNotFoundError:
    old = {'schedule': [], 'notes': {}, 'phase': {'active': 'regular',
                                                  'closed': {'regular': False, 'semi': False, 'final': False},
                                                  'qualified': {}}}

halves_in_data = sorted({r['half'] for r in records})
by_date_halves = {}
by_date_teams = {}
for r in records:
    by_date_halves.setdefault(r['date'], set()).add(r['half'])
    by_date_teams.setdefault(r['date'], set()).add(r['team'])

schedule = []
for date in sorted(by_date_halves):
    halves = sorted(by_date_halves[date])
    team_ids = [t['id'] for t in teams if t['id'] in by_date_teams[date]]
    schedule.append({'stage': 'regular', 'date': date, 'teams': team_ids, 'halves': halves, 'time': ''})

# 未开赛：旧赛程里不在 records 的半庄
done = set(halves_in_data)
future = []
for s in old.get('schedule', []):
    rest = [h for h in s['halves'] if h not in done]
    if rest and s['date'] > max(by_date_halves):
        future.append({'stage': s.get('stage', 'regular'), 'date': s['date'],
                       'teams': s['teams'], 'halves': rest, 'time': s.get('time', '')})
future.sort(key=lambda s: s['date'])
schedule.extend(future)
print('赛程:', len(schedule), '天 /', sum(len(s['halves']) for s in schedule), '半庄（已赛 %d，未赛 %d 天）'
      % (len(by_date_halves), len(future)))

# 5) 备注：沿用旧备注（违规扣分仍体现在 pt 里）
notes = {k: v for k, v in (old.get('notes') or {}).items() if v}
phase = old.get('phase') or {'active': 'regular',
                             'closed': {'regular': False, 'semi': False, 'final': False},
                             'qualified': {}}

payload = {
    'teams': teams,
    'players': players,
    'records': records,
    'schedule': schedule,
    'previews': [],
    'notes': notes,
    'phase': phase,
}

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(payload, f, ensure_ascii=False, indent=1)
print('已写入', OUT)
