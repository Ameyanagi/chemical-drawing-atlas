# /// script
# requires-python = ">=3.12"
# dependencies = ["rdkit", "pillow", "playwright"]
# ///
"""Merge research records, hands-on manifests and timings into src/content/tools/*.json.

Full rebuild: uv run scripts/evidence/merge.py <research-dir>
Refresh existing records from the version audit and selected raw runs:
    uv run scripts/evidence/merge.py --refresh p02 p66
Hands-on results win over documentation. `ui` sightings only fill gaps.
Exports, drawing-area crops and one app window per tool are published. The ChemDraw EULA bars republishing its own images, so it has no window.
"""
import base64
import hashlib
import io
import json
import re
import shutil
import sys
from datetime import date
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from rdkit import Chem, RDLogger

RDLogger.DisableLog("rdApp.*")
repo = Path(__file__).resolve().parents[2]
if len(sys.argv) < 2 or (sys.argv[1] != "--refresh" and len(sys.argv) > 2):
    sys.exit("Usage: merge.py <research-dir> | --refresh [tool-id ...]")
refresh = sys.argv[1] == "--refresh"
selected = set(sys.argv[2:])
research = Path(sys.argv[1])
raw = repo / "evidence/raw"
content = repo / "src/content/tools"
public = repo / "public/evidence"
catalog = json.loads((repo / "src/data/features.json").read_text())["features"]
feature_ids = [feature["id"] for feature in catalog]
fixtures = json.loads((repo / "evidence/fixtures/index.json").read_text())
coordinate_checks = json.loads((repo / "evidence/coordinate-checks.json").read_text())
overrides = json.loads((repo / "scripts/evidence/overrides.json").read_text())
perf = json.loads(p.read_text()) if (p := repo / "evidence/perf.json").exists() else {}
tiers = json.loads((repo / "scripts/evidence/tiers.json").read_text())
versions = json.loads((repo / "evidence/versions.json").read_text())
repositories = json.loads((repo / "evidence/repositories.json").read_text())
additions = json.loads((repo / "scripts/evidence/additions.json").read_text())
feature_checks = json.loads((repo / "scripts/evidence/feature-checks.json").read_text())
tier_of = {tool: tier for tier, tools in tiers.items() for tool in tools}
license_file = research / "library-licenses.json"
library_licenses = {
    alias: {"name": entry["name"], "license": entry["license"], "source": entry["source"]}
    for entry in (json.loads(license_file.read_text()) if license_file.exists() else [])
    for alias in [entry["name"], *entry.get("aliases", [])]
}
notices = json.loads(p.read_text()) if (p := research / "notices.json").exists() else {}
DESKTOP_ROUTES = {"dmg", "exe", "msi", "appimage", "deb", "homebrew", "jar"}
PLATFORMS = ("macos", "windows", "linux", "web", "ios", "android", "offline")
UNITS = {"": 1, "px": 1, "pt": 4 / 3, "in": 96, "mm": 96 / 25.4, "cm": 96 / 2.54}
SLUGS = {
    "p01": "chemdraw", "p20": "molsketch-desktop", "p15": "molsketch-web", "p18": "molview-org", "p19": "molview-com",
    "p116": "chemdraft-yuansu", "p118": "chemeditor-lernprogramme", "p119": "chemeditor-chemrise", "p138": "bonddraw",
}


def slugify(tool_id: str, name: str) -> str:
    plain = re.split(r"[(（/]", name)[0].lower().replace("ö", "o")
    return SLUGS.get(tool_id) or re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def on_white(source: Path) -> Image.Image:
    """Keep dark bonds visible when a transparent export is published as an opaque image."""
    image = Image.open(source).convert("RGBA")
    canvas = Image.new("RGBA", image.size, "white")
    canvas.alpha_composite(image)
    return canvas.convert("RGB")


def trim(source: Path, target: Path) -> None:
    """Crop empty margins from an export so every drawing fills its tile the same way."""
    flat = on_white(source)
    box = ImageChops.difference(flat, Image.new("RGB", flat.size, "white")).getbbox()
    if box:
        flat = flat.crop(box)
    flat.thumbnail((1400, 1400))
    flat.save(target, optimize=True)


def clean_version(text: str | None) -> str | None:
    if not text:
        return None
    text = re.sub(r"^(\S+) \(\1\)$", r"\1", text.strip())
    if re.fullmatch(r"[0-9a-f]{40}", text):
        return f"commit {text[:7]}"
    return text if len(text) <= 28 else text[:27] + "…"


def svg_attr(tag: str, name: str) -> str | None:
    match = re.search(rf"""\s{name}\s*=\s*["']([^"']*)""", tag)
    return match[1] if match else None


def fit_svg(page, source: Path, target: Path) -> None:
    """Set the viewBox to the inked area so the molecule fills its tile, whatever canvas the tool exported."""
    # Qt sometimes ends an attribute line with spaces. Keep text nodes intact.
    text = re.sub(r'(?<=")[ \t]+\n|^[ \t]+\n', '\n', source.read_text(), flags=re.MULTILINE)
    root = re.search(r"<svg\b[^>]*>", text)[0]
    if box := svg_attr(root, "viewBox"):
        x, y, width, height = map(float, re.split(r"[\s,]+", box.strip()))
    else:
        sizes = [re.fullmatch(r"([\d.]+)([a-z]*)", (svg_attr(root, key) or "").strip()) for key in ("width", "height")]
        if not all(sizes):
            shutil.copyfile(source, target)
            return
        x, y, (width, height) = 0.0, 0.0, [float(size[1]) * UNITS.get(size[2], 1) for size in sizes]
    bare = re.sub(r"""\s+(?:width|height|viewBox)\s*=\s*["'][^"']*["']""", "", root)[:-1].rstrip("/ ")
    scale = 1400 / max(width, height)
    sized = text.replace(root, f'{bare} viewBox="{x} {y} {width} {height}" width="{width * scale}" height="{height * scale}">', 1)
    encoded = base64.b64encode(sized.encode()).decode()
    page.set_viewport_size({"width": round(width * scale) + 1, "height": round(height * scale) + 1})
    page.set_content(f'<body style="margin:0;background:#fff"><img style="display:block" src="data:image/svg+xml;base64,{encoded}">')
    shot = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
    ink = ImageChops.difference(shot, Image.new("RGB", shot.size, "white")).convert("L").point(lambda value: 255 * (value > 12))
    box = ink.getbbox()
    if not box:
        shutil.copyfile(source, target)
        return
    pad = 0.02 * max(box[2] - box[0], box[3] - box[1]) / scale
    left, top = x + box[0] / scale - pad, y + box[1] / scale - pad
    wide, tall = (box[2] - box[0]) / scale + 2 * pad, (box[3] - box[1]) / scale + 2 * pad
    target.write_text(text.replace(root, f'{bare} viewBox="{left:.2f} {top:.2f} {wide:.2f} {tall:.2f}">', 1))


def compare_key(key: str, fixture: str) -> str:
    wanted = fixtures[fixture]["inchiKey"]
    if key == wanted:
        return "match"
    return "stereo" if key[:14] == wanted[:14] else "mismatch"


def structure_check(folder: Path, fixture: str) -> str | None:
    for suffix in ("mol", "sdf", "smi", "cdxml"):
        name = f"{fixture}-out.{suffix}"
        path = folder / name
        if not path.exists():
            continue
        if suffix == "smi":
            mol = Chem.MolFromSmiles(path.read_text().split()[0])
        elif suffix == "cdxml":
            records = Chem.MolsFromCDXMLFile(str(path))
            mol = records[0] if len(records) == 1 else None
        else:
            mol = Chem.MolFromMolFile(str(path))
            # Some writers omit trailing spaces in fixed-width atom records.
            if mol is None:
                mol = Chem.MolFromMolFile(str(path), strictParsing=False)
        if mol is None:
            return None  # No key to compare. Describe unreadable files in the capture note.
        result = compare_key(Chem.MolToInchiKey(mol), fixture)
        # Standard InChI omits enhanced stereo groups. Our chiral fixtures each
        # specify one stereoisomer, never a mixture or a choice of stereoisomers.
        if result == "match" and fixtures[fixture]["stereocenters"] and any(
            group.GetGroupType() != Chem.StereoGroupType.STEREO_ABSOLUTE for group in mol.GetStereoGroups()
        ):
            return "stereo"
        return result
    return None


def publish_feature_shots(tool_id: str, slug: str, features: dict, folder: Path, shots: dict, run: str) -> None:
    """Attach the chosen screenshot to each confirmed feature. ChemDraw's interface is never published."""
    if tool_id == "p01":
        return
    for key, shot in shots.items():
        source = folder / shot["file"]
        if key not in features or features[key]["status"] not in ("yes", "partial") or not source.exists():
            continue
        target = public / slug / f"f-{key}.webp"
        target.parent.mkdir(parents=True, exist_ok=True)
        image = on_white(source)
        image.thumbnail((900, 900))
        image.save(target, quality=72, method=6)
        features[key]["shot"] = {"image": str(target.relative_to(repo / "public")), "caption": shot["caption"]}
        if features[key].get("testedVersion"):
            features[key]["shot"]["fromRun"] = run


def publish_canvas(tool_id: str, slug: str, captures: list[dict], folder: Path) -> str | None:
    """The main canvas as a user sees it, with paclitaxel loaded when the tool managed that."""
    windows = {capture["fixture"]: capture.get("window") for capture in captures}
    names = [windows.get("complex"), windows.get("simple"), windows.get("threed"), "initial.png", "editor-initial.png"]
    source = next((folder / name for name in names if name and (folder / name).exists()), None)
    if tool_id == "p01" or not source:
        return None
    target = public / slug / "canvas.webp"
    target.parent.mkdir(parents=True, exist_ok=True)
    image = Image.open(source).convert("RGB")
    image.thumbnail((1400, 1400))
    image.save(target, quality=76, method=6)
    return str(target.relative_to(repo / "public"))


def publish_theme(tool_id: str, slug: str, mode: str, folder: Path) -> str | None:
    source = folder / f"canvas-{mode}.png"
    if tool_id == "p01" or not source.exists():
        return None
    target = public / slug / f"canvas-{mode}.webp"
    target.parent.mkdir(parents=True, exist_ok=True)
    image = Image.open(source).convert("RGB")
    image.thumbnail((1400, 1400))
    image.save(target, quality=76, method=6)
    return str(target.relative_to(repo / "public"))


def publish_capture(page, slug: str, capture: dict, folder: Path) -> dict:
    fixture = capture["fixture"]
    structure = structure_check(folder, fixture)
    name = "threed-view.png" if fixture == "threed" else capture.get("export")
    source = folder / name if name else None
    image = None
    if capture["result"] != "unsupported" and source and source.exists():
        target_dir = public / slug
        target_dir.mkdir(parents=True, exist_ok=True)
        target = target_dir / f"{fixture}{source.suffix}"
        fit_svg(page, source, target) if source.suffix == ".svg" else trim(source, target)
        image = str(target.relative_to(repo / "public"))
    return {
        "fixture": fixture, "result": capture["result"] if image or capture["result"] != "ok" else "failed",
        "input": capture.get("input"), "image": image, "note": capture.get("note"), "structure": structure,
    }


def run_label(run: dict) -> str:
    day = date.fromisoformat(run["testedOn"]).strftime("%-d %b %Y")
    version = clean_version(run.get("testedVersion"))
    return f"{version + ' on ' if version else ''}{day}, {run['platform']}"


def capture_run(tool_id: str, slug: str, features: dict, previous: dict | None) -> dict | None:
    folder = raw / tool_id
    path = folder / "manifest.json"
    if not path.exists() and not refresh:
        return None
    manifest = json.loads(path.read_text())
    version = clean_version(manifest.get("testedVersion"))
    # A new drawing run does not repeat prior feature or performance measurements.
    previous = previous or {}
    old = previous.get("testedVersion")
    label = run_label(manifest)
    if previous.get("ran"):
        from_run = run_label(previous)
        if from_run != label:
            if not old or old == version or previous["platform"] != manifest["platform"]:
                old = from_run
            for value in features.values():
                if value.get("shot"):
                    value["shot"].setdefault("fromRun", from_run)
                if value["evidence"] in ("tested", "ui"):
                    value.setdefault("testedVersion", old)
    shots = json.loads(p.read_text()) if (p := folder / "feature-shots.json").exists() else {}
    for key, seen in manifest.get("features", {}).items():
        if key not in feature_ids:
            continue
        base = features.get(key, {"status": "unknown", "source": None})
        pictured = (key in shots and seen["evidence"] == "ui" and seen["status"] == base["status"]
                    and base.get("evidence") in ("source", "docs"))
        if seen["evidence"] == "tested" or base["status"] == "unknown" or base.get("evidence") == "ui" or pictured:
            value = {**base, "note": None, **seen}
            value.pop("testedVersion", None)
            if value["status"] not in ("yes", "partial"):
                value.pop("shot", None)
            features[key] = value
    publish_feature_shots(tool_id, slug, features, folder, shots, label)
    captures = manifest.get("captures", [])
    memory = manifest.get("memory", previous.get("memory"))
    if not refresh and (folder / "memory.json").exists():
        memory = json.loads((folder / "memory.json").read_text())
    hands = {
        "testedVersion": version, "testedOn": manifest["testedOn"], "platform": manifest["platform"],
        "route": manifest["route"] or "not installed", "artifact": manifest.get("artifact"), "ran": manifest["ran"] and bool(captures),
        "failure": manifest.get("failure"),
        "downloadBytes": manifest.get("downloadBytes"), "installedBytes": manifest.get("installedBytes"),
        "captures": [publish_capture(svg_page, slug, c, folder) for c in captures],
        "canvas": publish_canvas(tool_id, slug, captures, folder),
        "canvasLight": publish_theme(tool_id, slug, "light", folder),
        "canvasDark": publish_theme(tool_id, slug, "dark", folder),
        "themes": json.loads(p.read_text()) if (p := folder / "themes.json").exists() else None,
        "memory": memory,
        "observations": manifest.get("observations", []),
    }
    # A fresh window takes priority. A CLI-only run can keep earlier windows
    # with their original attribution, but cannot report a new theme check.
    if previous.get("ran") and not hands["themes"] and tool_id != "p01":
        labels = previous.get("canvasFromRun", {})
        for mode in ("light", "dark"):
            key = "canvas" + mode.title()
            prior = previous.get(key) or (previous.get("canvas") if mode == "light" else None)
            if prior and not hands[key] and not (mode == "light" and hands["canvas"]):
                hands[key] = prior
                hands.setdefault("canvasFromRun", {})[mode] = labels.get(mode, from_run)
    if refresh and "memory" not in manifest and (hands["memory"] or tool_id in perf) and (old or previous.get("measuredVersion")):
        measured = previous.get("measuredVersion") or old
        if measured != version:
            hands["measuredVersion"] = measured
    return hands


def apply_overrides(tool: dict) -> None:
    extra = overrides.get(tool["id"], {})
    if attempt := extra.get("attempt"):
        run = tool.get("hands")
        if not run or (not run["ran"] and run["testedOn"] <= attempt["testedOn"]):
            tool["hands"] = attempt
    for key, patch in extra.get("features", {}).items():
        tool["features"][key].update(patch)
    tool["thirdParty"].update(extra.get("thirdParty", {}))
    if "embed" in extra and tool.get("embedding"):
        tool["embedding"]["limit"] = extra["embed"]["limit"]
        if "source" in extra["embed"]:
            tool["features"]["embed"]["source"] = extra["embed"]["source"]
    tool.update({k: v for k, v in extra.items() if k not in ("features", "embed", "thirdParty", "attempt")})


def published_files(tools: list[dict]) -> set[str]:
    files = set()
    for tool in tools:
        hands = tool.get("hands") or {}
        files.update(hands.get(key) for key in ("canvas", "canvasLight", "canvasDark"))
        files.update(c.get("image") for c in hands.get("captures", []))
        files.update(f["shot"]["image"] for f in tool["features"].values() if f.get("shot"))
    return {name for name in files if name and name.startswith("evidence/")}


# Validate the whole requested batch before replacing the first published drawing.
existing = [json.loads(p.read_text()) for p in sorted(content.glob("*.json"))]
old_files = published_files(existing)
published_runs = {tool["id"]: tool.get("hands") for tool in existing}
paths = [] if refresh else sorted((research / "out").glob("p*.json"))
if refresh:
    known = {t["id"] for t in existing + additions}
    for tool_id in sorted(selected):
        if tool_id not in known:
            sys.exit(f"Unknown tool: {tool_id}")
        folder = raw / tool_id
        path = folder / "manifest.json"
        if not path.is_file():
            sys.exit(f"Missing run manifest: {path}")
        run = json.loads(path.read_text())
        captures = run.get("captures", [])
        if run["id"] != tool_id or not run["ran"] or sorted(c["fixture"] for c in captures) != sorted(fixtures):
            sys.exit(f"{path}: expected one complete run for {tool_id}")
        for capture in captures:
            name = "threed-view.png" if capture["fixture"] == "threed" else capture.get("export")
            if capture["result"] == "ok" and (not name or not (folder / name).is_file()):
                sys.exit(f"{path}: missing export for {capture['fixture']}")
else:
    if not paths:
        sys.exit(f"No research records in {research / 'out'}")
    missing = {t["id"] for t in existing} - {p.stem for p in paths} - {t["id"] for t in additions}
    if missing:
        sys.exit(f"Incomplete research archive. Missing {', '.join(sorted(missing))}")
    missing_runs = [t["id"] for t in existing if (t.get("hands") or {}).get("ran")
                    and not (raw / t["id"] / "manifest.json").is_file()]
    if missing_runs:
        sys.exit(f"Missing raw runs for {', '.join(sorted(missing_runs))}. Use --refresh for a partial update.")
for tool_id, check in coordinate_checks.items():
    # Existing profiles store a shortened version label. A new run must match
    # the full version and the actual exports before any images are replaced.
    version = check["testedVersion"]
    if refresh and tool_id not in selected:
        run = published_runs.get(tool_id)
        version = clean_version(version)
    else:
        folder = raw / tool_id
        run = json.loads((folder / "manifest.json").read_text())
        for name, digest in check["sha256"].items():
            file = folder / name
            if not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest() != digest:
                sys.exit(f"Coordinate evidence changed. Recheck the 3D export for {tool_id}.")
    if not run or check["testedOn"] != run["testedOn"] or version != run["testedVersion"]:
        sys.exit(f"Stale coordinate check for {tool_id}. Recheck the export or remove the old audit entry.")
if paths or selected:
    playwright = sync_playwright().start()
    browser = playwright.chromium.launch()
    svg_page = browser.new_page()
records = existing if refresh else []
for path in paths:
    record = json.loads(path.read_text())
    tool_id = record["id"]
    meta_path = research / "meta" / f"{tool_id}.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    slug = slugify(tool_id, record["name"])
    features = {key: record["features"][key] for key in feature_ids if key in record.get("features", {})}
    for value in features.values():
        if value["source"] and not value["source"].startswith(("http", "help:")):
            value["source"] = None
        if value["status"] in ("yes", "partial", "no") and not value["source"]:
            value.update(status="unknown", evidence="none")  # An unsourced claim is not a claim.
        if value["status"] == "unknown":
            value["evidence"] = "none"
    record["platforms"] = {key: bool(record["platforms"].get(key)) for key in PLATFORMS}
    record["price"] = {"text": record["price"].get("text") or "Not published", "source": record["price"].get("source")}
    record["license"]["kind"] = record["license"].get("kind") or "unclear"
    record["license"]["text"] = record["license"].get("text") or "Not established"
    hands = capture_run(tool_id, slug, features, None)
    installs = record.get("install", [])
    web_app = bool((record.get("hosted") or {}).get("url")) or record["platforms"]["web"]
    native = any(record["platforms"][key] for key in ("macos", "windows", "linux"))
    desktop = native and (not web_app or bool(DESKTOP_ROUTES & {item["route"] for item in installs}))
    sized = [item["bytes"] for item in sorted(installs, key=lambda item: not item.get("macArm64")) if item.get("bytes")]
    engines = json.loads(p.read_text()) if (p := research / "engines" / f"{tool_id}.json").exists() else {}
    for key, engine in (engines.get("features") or {}).items():
        if key in features and features[key]["status"] in ("yes", "partial") and engine.get("library"):
            features[key]["engine"] = {"library": engine["library"], "source": engine.get("source")}
    for folder, key in (("ole", "office-ole"), ("color", "color-highlight")):
        found = json.loads(p.read_text()) if (p := research / folder / f"{tool_id}.json").exists() else None
        if found and found.get("source") and found["status"] != "unknown":
            features[key] = {"status": found["status"], "evidence": "docs", "source": found["source"], "note": found.get("note")}
    docs = json.loads(p.read_text()) if (p := research / "docs-final" / f"{tool_id}.json").exists() else {}
    for key, found in docs.get("features", {}).items():
        if features.get(key, {}).get("status") == "unknown":
            features[key] = {"status": found["status"], "evidence": "docs", "source": found["source"], "note": found.get("note")}
    extra = overrides.get(tool_id, {})
    embed = json.loads(p.read_text()) | extra.get("embed", {}) if (p := research / "embed" / f"{tool_id}.json").exists() else None
    if embed:
        methods = embed["methods"] or (["Java applet"] if "applet" in embed["note"].lower() else [])
        features["embed"] = {"status": embed["status"], "evidence": "none" if embed["status"] == "unknown" else "docs", "source": embed.get("source"),
                             "note": (embed.get("limit") if embed["status"] == "partial" else None) or embed["note"]}
        embed = {"methods": methods, "package": embed.get("package"), "limit": embed.get("limit"), "how": embed["note"]}
    plans = json.loads(p.read_text()) if (p := research / "plans" / f"{tool_id}.json").exists() else {}
    level_of = {plan["name"]: plan["level"] for plan in plans.get("plans", [])}
    for key, gate in (plans.get("features") or {}).items():
        if not gate.get("source") or key not in feature_ids:
            continue
        if key not in features:
            features[key] = {"status": gate.get("status") or "yes", "evidence": "docs", "source": gate["source"], "note": gate.get("note")}
        elif gate.get("status") == "no":
            features[key].update(status="no", note=gate.get("note"))
        if gate.get("plan") in level_of:
            features[key].update(plan=gate["plan"], planLevel=level_of[gate["plan"]])
    stack = json.loads(p.read_text()) if (p := research / "stack" / f"{tool_id}.json").exists() else {}
    built = json.loads(p.read_text()) if (p := research / "built" / f"{tool_id}.json").exists() else None
    if stack.get("languages"):
        record["languages"] = stack["languages"]
    linked = dict.fromkeys(filter(None, [(built or {}).get("editor"), *((built or {}).get("libraries") or [])]))
    github = meta.get("github")
    if release := (github or {}).get("release"):  # The API outranks research, which goes stale on fast-moving projects.
        tag = release["tag"]
        record["version"] = {"name": tag, "date": release["publishedAt"][:10], "source": f"https://github.com/{meta['repo']}/releases/tag/{tag}"}
    tool = {
        "id": tool_id, "slug": slug, "name": record["name"], "rank": 999,
        "tier": tier_of.get(tool_id) or record["tierCheck"]["proposed"], "tierReason": record["tierCheck"]["reason"],
        "summary": record["summary"], "website": record["website"], "repo": record["repo"], "docs": record["docs"], "vendor": record["vendor"],
        "license": record["license"], "price": record["price"], "platforms": record["platforms"], "version": record["version"],
        "engine": record["engine"], "languages": record["languages"], "features": features, "caveats": record["caveats"],
        "github": github and github.get("exists") and {
            "url": f"https://github.com/{meta['repo']}", "stars": github["stars"], "checkedOn": github["checkedOn"],
            "firstCommit": github.get("firstCommit"), "commits": github.get("commits"), "contributors": github.get("contributors"),
            "pushedAt": github["pushedAt"], "archived": github["archived"],
        } or None,
        "hands": hands, "perf": perf.get(tool_id), "downloadBytes": (hands or {}).get("downloadBytes") or (sized[0] if sized else None),
        "references": meta.get("sources", []),
        "builtOn": built,
        "appKind": {"desktop": desktop, "web": web_app},
        "embedding": embed,
        "video": json.loads(p.read_text()) if (p := research / "video-ok" / f"{tool_id}.json").exists() else None,
        "plans": plans.get("plans") or [],
        "renderer": engines.get("renderer"), "otherLanguages": engines.get("otherLanguages"), "enginesChecked": bool(engines),
        "languageNote": stack.get("languageNote"),
        "thirdParty": {
            "summary": stack.get("thirdParty"), "source": stack.get("thirdPartySource"), "notice": notices.get(tool_id),
            "libraries": list({item["name"]: item for name in linked if (item := library_licenses.get(name))}.values()),
        },
    }
    records.append(tool)

by_id = {tool["id"]: tool for tool in records}
for entry in additions:
    tool_id = entry["id"]
    tool = by_id.get(tool_id)
    if tool is None:
        tool = {"id": tool_id, "rank": 999, "features": {}, "hands": None, "perf": None, "downloadBytes": None}
        records.append(tool)
        by_id[tool_id] = tool
    tool.update({k: v for k, v in entry.items() if k != "features"})
    confirmed = {k: v for k, v in tool["features"].items() if v["evidence"] in ("tested", "ui")}
    tool["features"] = {**entry.get("features", {}), **confirmed}
    tool["tier"] = tier_of[tool_id]
    if not refresh:
        tool["hands"] = capture_run(tool_id, tool["slug"], tool["features"], None)
        tool["downloadBytes"] = (tool["hands"] or {}).get("downloadBytes") or tool["downloadBytes"]

for tool_id in sorted(selected):
    tool = by_id[tool_id]
    tool["hands"] = capture_run(tool_id, tool["slug"], tool["features"], tool["hands"])
    tool["downloadBytes"] = tool["hands"]["downloadBytes"] or tool["downloadBytes"]

for tool in records:
    if version := versions["tools"].get(tool["id"]):
        tool["version"] = {**version, "checkedOn": versions["checkedOn"]}
    # A later manual or source check can clarify a menu sighting. Preserve actual tests and pictures.
    for key, check in feature_checks.get(tool["id"], {}).items():
        prior = tool["features"].get(key, {})
        if prior.get("evidence") == "tested" or prior.get("shot"):
            continue
        tool["features"][key] = check.copy()
        if prior.get("engine") and check["status"] in ("yes", "partial"):
            tool["features"][key]["engine"] = prior["engine"]
    apply_overrides(tool)
    if hands := tool.get("hands"):
        check = coordinate_checks.get(tool["id"])
        for capture in hands["captures"]:
            if capture["fixture"] != "threed":
                continue
            capture.pop("coordinateCheck", None)
            if check:
                capture["coordinateCheck"] = compare_key(check["inchiKey"], "threed")
    expected = tool.get("repo") or ""
    if not expected.startswith("https://github.com/"):
        tool["github"] = None
    elif refresh or tool["id"] in repositories or "github" not in tool:
        github = repositories.get(tool["id"])
        if not github or github["url"] != expected:
            sys.exit(f"Run fetch-repo-meta.py --refresh to check the repository for {tool['id']}.")
        tool["github"] = github
    if tool["id"] in perf:
        tool["perf"] = perf[tool["id"]]
    # Related tools can supply drawings but are outside the feature comparison.
    if tool["tier"] == "related":
        tool["features"] = {}
if paths or selected:
    browser.close()
    playwright.stop()


def order(tool: dict) -> tuple:
    has = [value for value in tool["features"].values() if value["status"] in ("yes", "partial")]
    tested = sum(value["evidence"] == "tested" for value in has)
    pinned = {"p01": 0, "p02": 1}.get(tool["id"], 2)
    return pinned, not (tool["hands"] and tool["hands"]["ran"]), -tested, -len(has), tool["name"].lower()


content.mkdir(parents=True, exist_ok=True)
slugs = {tool["slug"] for tool in records}
assert len(records) == len(slugs) == len(by_id), "duplicate slugs or ids"
if not refresh:
    for stale in content.glob("*.json"):
        if stale.stem not in slugs:
            stale.unlink()
ranked = sorted(records, key=order)
# The maintainer's choice, stated on How we test.
octet = next(tool for tool in ranked if tool["slug"] == "octet-draw")
ranked.remove(octet)
ranked.insert(next(i for i, tool in enumerate(ranked) if tool["slug"] == "chemdraft"), octet)
for rank, tool in enumerate(ranked, start=1):
    tool["rank"] = rank
    (content / f"{tool['slug']}.json").write_text(json.dumps(tool, indent=2, ensure_ascii=False) + "\n")
for name in old_files - published_files(records):
    (repo / "public" / name).unlink(missing_ok=True)
runs = sum(1 for t in records if t["hands"] and t["hands"]["ran"])
print(f"{len(records)} tools written, {runs} with hands-on results")
