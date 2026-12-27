#!/usr/bin/env python3
"""Turns places.txt + sessions.txt into data.js, and trims the playground list into playgrounds.js.

Run it after editing either text file:  python3 build.py
"""
import json, math, re, sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).parent
SQUIRREL = HERE.parent / "secret-squirrel" / "data.js"
KINDS = {"play", "animals", "trains", "water", "playground", "nature", "beach", "books", "arts", "class"}
BOX = (-35.75, -34.3, 138.3, 139.35)


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 91000)


def rows(name, n):
    for i, line in enumerate((HERE / name).read_text().splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        f = [x.strip() for x in line.split("|")]
        if len(f) != n:
            sys.exit(f"{name} line {i}: {len(f)} fields, wanted {n}: {line[:60]}")
        yield i, f


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "")).strip("-")


squirrel = json.loads(SQUIRREL.read_text().split("=", 1)[1].strip().rstrip(";"))
by_id = {p["id"]: p for p in squirrel["playgrounds"]}

places, seen = [], set()
for i, f in rows("places.txt", 15):
    name, kind, where, addr, money, price, ages, hours, tags, tired, rule, web, blurb, tip, trust = f
    if kind not in KINDS or money not in "FP" or trust not in "OGC" or tired not in "123":
        sys.exit(f"places.txt line {i}: bad value in {name}")
    pid = slug(name)
    if pid in seen:
        sys.exit(f"places.txt line {i}: {name} is there twice")
    seen.add(pid)
    p = {"id": pid, "name": name, "kind": kind}
    if where.startswith("pg:"):
        g = by_id[where[3:]]
        p["y"], p["x"] = g["y"], g["x"]
        if g.get("toilet"):
            p["loo"] = g["toilet"]["d"]
    else:
        y, x = map(float, where.lstrip("~").split(","))
        p["y"], p["x"] = y, x
        if where.startswith("~"):
            p["near"] = 1
    if not (BOX[0] < p["y"] < BOX[1] and BOX[2] < p["x"] < BOX[3]):
        sys.exit(f"{name} is off the map")
    p.update(addr=addr, free=money == "F", ages=ages, hours=hours, tags=tags, tired=int(tired), blurb=blurb, trust=trust)
    for k, v in (("price", price), ("rule", rule), ("web", web), ("tip", tip)):
        if v:
            p[k] = v
    places.append(p)

sessions = []
for i, (place, day, time, what, ages, weeks, money) in rows("sessions.txt", 7):
    if slug(place) not in seen:
        sys.exit(f"sessions.txt line {i}: no place called {place}")
    sessions.append({"p": slug(place), "d": int(day), "t": time, "what": what, "ages": ages, "w": weeks, "free": money == "F"})

out = {"updated": date.today().isoformat(), "places": places, "sessions": sessions}
(HERE / "data.js").write_text("window.NAPMAP = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")

mine = [(p["y"], p["x"]) for p in places if p["kind"] in ("playground", "nature", "water", "trains")]
extra = []
for g in squirrel["playgrounds"]:
    if g.get("who") or not (BOX[0] < g["y"] < BOX[1] and BOX[2] < g["x"] < BOX[3]):
        continue
    if any(metres(m, (g["y"], g["x"])) < 120 for m in mine):
        continue
    e = {"id": g["id"], "name": g["name"], "y": round(g["y"], 5), "x": round(g["x"], 5),
         "addr": ", ".join(x for x in (g.get("street"), g.get("suburb")) if x)}
    if g.get("toilet"):
        e["loo"] = g["toilet"]["d"]
    if g.get("fence") == "yes":
        e["f"] = 1
    if g.get("kit"):
        e["kit"] = g["kit"]
    extra.append(e)
(HERE / "playgrounds.js").write_text("window.PLAYGROUNDS = " + json.dumps(extra, ensure_ascii=False, separators=(",", ":")) + ";\n")
free = sum(p["free"] for p in places)
print(f"{len(places)} places ({free} free, {len(places) - free} paid), {len(sessions)} weekly sessions, {len(extra)} extra playgrounds")
