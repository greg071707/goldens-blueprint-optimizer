# Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved.
# Lists the definition ids of our own mods, so we can see what the pack replaces. Read only.
import json, os, re, sys, urllib.request, zipfile, hashlib
import xml.etree.ElementTree as ET
B, T = os.environ["MODIO_API_BASE"], os.environ["MODIO_WRITE_TOKEN"]
def api(p):
    return json.load(urllib.request.urlopen(urllib.request.Request(B + p, headers={"Authorization": "Bearer " + T, "Accept": "application/json", "User-Agent": "mod-compare"})))
out = {}
for mid in json.load(open("visibility/request.json"))["compare"]:
    m = api(f"/games/264/mods/{mid}")
    path = f"/tmp/{mid}.zip"
    import subprocess
    subprocess.run(["curl", "-sSfL", "--retry", "2", "-o", path, m["modfile"]["download"]["binary_url"]], check=True)
    z = zipfile.ZipFile(path); defs, bad = {}, []
    for n in z.namelist():
        if not re.search(r"(^|/)Data/.*\.sbc$", n, re.I): continue
        try: root = ET.fromstring(z.read(n))
        except Exception as e: bad.append([n, str(e)]); continue
        for kind in root:
            for d in (kind if len(kind) and kind.find("Id") is None else [kind]):
                i = d.find("Id")
                if i is None: continue
                t = i.findtext("TypeId") or i.get("Type") or ""; s = i.findtext("SubtypeId") or i.get("Subtype") or ""
                t = t.replace("MyObjectBuilder_", "")
                txt = re.sub(r">\s+<", "><", ET.tostring(d, "unicode")).strip()
                info = {"kind": kind.tag, "file": n, "hash": hashlib.md5(txt.encode()).hexdigest()[:8], "name": d.findtext("DisplayName")}
                for f in ("PCU", "BlockPairName", "SensorRadius", "CutOutRadius", "MaxPowerOutput", "MaximumRange"):
                    if d.findtext(f): info[f] = d.findtext(f)
                c = d.find("Components")
                if c is not None and kind.tag == "CubeBlocks": info["comp"] = [x.get("Subtype") + ":" + x.get("Count", "") for x in c]
                defs[kind.tag + "|" + t + "/" + s] = info
    out[mid] = {"name": m["name"], "file": m["modfile"]["filename"], "scripts": [n for n in z.namelist() if n.endswith(".cs")][:20], "bad": bad, "count": len(defs), "defs": defs}
pack = out["6633491"]["defs"]
res = {}
for mid, v in out.items():
    if mid == "6633491": res[mid] = {k: v[k] for k in ("name", "file", "scripts", "bad", "count")}; res[mid]["tools"] = {k: d.get("name") for k, d in pack.items() if k.startswith("CubeBlocks|") and re.search(r"/(Ship(Welder|Grinder)|Drill|OreDetector|SolarPanel|WindTurbine)|\|(ShipWelder|ShipGrinder|Drill|OreDetector|SolarPanel|WindTurbine)/", k)}; continue
    res[mid] = {"name": v["name"], "file": v["file"], "bad": v["bad"], "count": v["count"], "same": [k for k, d in v["defs"].items() if k in pack and pack[k]["hash"] == d["hash"]], "changed": {k: [d, pack[k]] for k, d in v["defs"].items() if k in pack and pack[k]["hash"] != d["hash"]}, "missing": {k: d for k, d in v["defs"].items() if k not in pack}}
json.dump(res, open("visibility/compare.json", "w"), indent=1)
