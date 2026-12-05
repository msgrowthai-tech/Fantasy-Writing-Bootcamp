"""Prepare a private Supabase staging CSV from the sales workbook export."""
import argparse
import base64
import csv
import datetime as dt
import hashlib
import json
import pathlib
import re
from collections import Counter

import openpyxl

parser = argparse.ArgumentParser()
parser.add_argument("workbook", type=pathlib.Path)
parser.add_argument("output", type=pathlib.Path)
args = parser.parse_args()
book = openpyxl.load_workbook(args.workbook, data_only=True)
formulas = openpyxl.load_workbook(args.workbook, data_only=False)
issues = Counter()


def amount(value, source, key):
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (float, int)):
        return value
    text = str(value).strip()
    if not text or text.lower() in {"na", "n/a", "n/aq", "dont know yet", "ma"}:
        return None
    # Keep explicit quantities with qualifiers, except deposits reported in the close field.
    match = re.fullmatch(r"(-?\d+(?:\.\d+)?)\s*(?:\([^)]*\))?", text)
    if match:
        return float(match[1])
    issues[f"{source}.{key}"] += 1
    return None


def date(value):
    if isinstance(value, dt.date):
        return value.isoformat()[:10]
    raise ValueError("Reporting row has an invalid date")


CLOSER = ["dials", "scheduled", "shown", "qualified", "offers", "closes", "cash", "revenue"]
SETTER = ["dials", "connections", "answered", "conversations", "quality", "appointments", "calendar", "closes", "cash", "revenue"]
sources = {}
for key, sheet, metric_names, first in [
    ("closer", "Admission Officer EOD Reports", CLOSER, 3),
    ("setter", "Enrollment Specelist EOD", SETTER, 2),
]:
    sources[key] = [
        {
            "row": number,
            "rep": str(row[1]).strip(),
            "date": date(row[2] if key == "closer" else row[0]),
            **{name: amount(row[first + i], key, name) for i, name in enumerate(metric_names)},
        }
        for number, row in enumerate(book[sheet].values, start=1)
        if number > 1 and isinstance(row[0], dt.datetime) and row[1]
    ]

sources["outcomes"] = [
    {
        "row": number, "rep": str(row[2]).strip(), "date": date(row[1]),
        "calls": 1, "offers": int(row[7] == "Yes"), "won": int(row[8] == "Won"),
        "open": int(row[8] == "Open"), "lost": int(row[8] == "Lost"),
        "cash": amount(row[9], "outcomes", "cash"), "revenue": amount(row[10], "outcomes", "revenue"),
    }
    for number, row in enumerate(book["Call Outcome Form"].values, start=1)
    if number > 1 and isinstance(row[0], dt.datetime) and row[2]
]

sources["manual"] = []
for tab, rep in {"Michael": "Michael Grossman", "William": "William Forward", "Tate": "Tate Bavidge"}.items():
    sheet = book[tab]
    seen = set()
    for col in range(2, sheet.max_column + 1):
        current = sheet.cell(2, col).value
        if not isinstance(current, dt.date):
            continue
        formula = formulas[tab].cell(3, col).value
        if isinstance(formula, str) and "sum(" in formula.lower():
            continue
        day = date(current)
        if day in seen:
            raise ValueError(f"Duplicate tracker date in {tab}")
        seen.add(day)
        metrics = {key: amount(sheet.cell(row, col).value, "manual", key)
                   for key, row in {"scheduled": 3, "shown": 4, "offers": 5, "deposits": 6, "closes": 7}.items()}
        for label, offset in {"lite": 9, "flagship": 12, "vip": 15}.items():
            for index, field in enumerate(("units", "revenue", "cash")):
                metrics[f"{label}_{field}"] = amount(sheet.cell(offset + index, col).value, "manual", field)
        if any(value is not None for value in metrics.values()):
            sources["manual"].append({"rep": rep, "date": day, **metrics})

source_hash = hashlib.sha256(args.workbook.read_bytes()).hexdigest()
data = {"sourceHash": source_hash, "sources": sources, "unparsed": dict(issues)}
encoded = base64.b64encode(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()).decode()
with args.output.open("x", newline="") as output:
    writer = csv.writer(output)
    writer.writerow(["import_id", "part", "content"])
    for position in range(0, len(encoded), 6000):
        writer.writerow([source_hash, position // 6000, encoded[position:position + 6000]])
print(source_hash, (len(encoded) + 5999) // 6000, {key: len(rows) for key, rows in sources.items()}, dict(issues))
for key, rows in sources.items():
    print(key, min(r["date"] for r in rows), max(r["date"] for r in rows),
          {m: round(sum(r.get(m) or 0 for r in rows), 2) for m in ("closes", "won", "cash", "revenue", "flagship_cash")})
