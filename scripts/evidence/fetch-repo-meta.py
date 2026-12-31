"""Fetch repository facts through `gh`.

Use --refresh to update the atlas repository snapshot, or <seed.json> <out-dir>
to collect full repository metadata for a new research run.
"""
from datetime import date
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

def gh(path: str, *, require_response=False):
    done = subprocess.run(["gh", "api", path], capture_output=True, text=True)
    if require_response and done.returncode and "HTTP 404" not in done.stderr:
        raise RuntimeError(f"{path}: {done.stderr}")
    return json.loads(done.stdout) if done.returncode == 0 else None


def repo_of(sources: list[str]) -> str | None:
    for url in sources:
        if match := re.match(r"https://github\.com/([^/]+/[^/#?]+)", url):
            return match[1].removesuffix(".git")
    return None


def page_count(path: str) -> int | None:
    """How many items a list holds, from the last page number GitHub reports at one item per page."""
    done = subprocess.run(["gh", "api", "-i", path], capture_output=True, text=True)
    if done.returncode:
        return None
    last = re.search(r'[?&]page=(\d+)>; rel="last"', done.stdout.split("\r\n\r\n")[0])
    return int(last[1]) if last else 1


def history(repo: str) -> dict:
    commits = page_count(f"repos/{repo}/commits?per_page=1")
    first = gh(f"repos/{repo}/commits?per_page=1&page={commits}") if commits else None
    return {
        "commits": commits,
        "contributors": page_count(f"repos/{repo}/contributors?per_page=1&anon=1"),
        "firstCommit": first[0]["commit"]["author"]["date"][:10] if first else None,
    }


def refresh(tool: dict) -> tuple[str, dict]:
    url = tool["repo"]
    repo = repo_of([url])
    if not repo:
        raise ValueError(url)
    today = date.today().isoformat()
    info = gh(f"repos/{repo}", require_response=True)
    if info is None:
        prior = tool.get("github")
        if not prior or prior["url"] != url:
            raise RuntimeError(f"Cannot verify new repository {url}")
        return tool["id"], {**prior, "unavailableOn": today}
    counts = history(repo)
    if None in counts.values():
        raise RuntimeError(f"Incomplete history for {repo}")
    return tool["id"], {
        "url": url, "stars": info["stargazers_count"], "checkedOn": today,
        "firstCommit": counts["firstCommit"], "commits": counts["commits"],
        "contributors": counts["contributors"], "pushedAt": info["pushed_at"], "archived": info["archived"],
    }


def fetch(tool: dict) -> tuple[str, str]:
    record = dict(tool, repo=repo_of(tool["sources"]))
    if repo := record["repo"]:
        info = gh(f"repos/{repo}") or {}
        release = gh(f"repos/{repo}/releases/latest")
        tags = gh(f"repos/{repo}/tags?per_page=1") or []
        record["github"] = {
            "exists": bool(info),
            "checkedOn": date.today().isoformat(),
            **(history(repo) if info else {}),
            "stars": info.get("stargazers_count"),
            "pushedAt": info.get("pushed_at"),
            "archived": info.get("archived"),
            "license": (info.get("license") or {}).get("spdx_id"),
            "defaultBranch": info.get("default_branch"),
            "languages": gh(f"repos/{repo}/languages"),
            "latestTag": tags[0]["name"] if tags else None,
            "release": release and {
                "tag": release["tag_name"],
                "publishedAt": release["published_at"],
                "assets": [{"name": a["name"], "bytes": a["size"], "url": a["browser_download_url"]} for a in release["assets"]],
            },
        }
    (out_dir / f"{tool['id']}.json").write_text(json.dumps(record, indent=1, ensure_ascii=False))
    return tool["id"], record["repo"] or "-"


if sys.argv[1:] == ["--refresh"]:
    root = Path(__file__).resolve().parents[2]
    records = {}
    for path in (root / "src/content/tools").glob("*.json"):
        tool = json.loads(path.read_text())
        records[tool["id"]] = tool
    # Match the order in merge.py, including additions that have no generated page yet.
    for entry in json.loads((root / "scripts/evidence/additions.json").read_text()):
        records.setdefault(entry["id"], {}).update(entry)
    for key, patch in json.loads((root / "scripts/evidence/overrides.json").read_text()).items():
        if key in records:
            records[key].update(patch)
    with ThreadPoolExecutor(8) as pool:
        snapshot = dict(pool.map(refresh, (t for t in records.values() if (t.get("repo") or "").startswith("https://github.com/"))))
    ordered = {k: snapshot[k] for k in sorted(snapshot, key=lambda key: int(key[1:]))}
    (root / "evidence/repositories.json").write_text(json.dumps(ordered, indent=2) + "\n")
    print(len(snapshot), "repositories checked,", sum("unavailableOn" in v for v in snapshot.values()), "unavailable")
elif len(sys.argv) == 3:
    seed_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    tools = json.loads(seed_path.read_text())
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(fetch, tools))
    print(len(results), "written;", sum(r != "-" for _, r in results), "with GitHub repos")
else:
    sys.exit("Usage: fetch-repo-meta.py --refresh | <seed.json> <out-dir>")
