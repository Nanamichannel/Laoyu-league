# -*- coding: utf-8 -*-
"""Dump an xlsx workbook to JSON for inspection."""
import json
import sys
import openpyxl

src = sys.argv[1]
out = sys.argv[2]

wb = openpyxl.load_workbook(src, data_only=True)
data = {}
for ws in wb.worksheets:
    rows = []
    for r in ws.iter_rows(values_only=True):
        rows.append(['' if c is None else c for c in r])
    data[ws.title] = {'dims': ws.dimensions, 'rows': rows}

with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, default=str, indent=1)

for k, v in data.items():
    print(k, v['dims'], len(v['rows']))
