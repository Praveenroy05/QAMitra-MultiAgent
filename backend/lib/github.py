"""GitHub REST API helpers (public repos, or private repos with a personal access token)."""

import base64
import re

import httpx

API = "https://api.github.com"
MAX_FILE_CHARS = 5000

# Files worth reading to understand an app (not just the README).
IMPORTANT_NAMES = {"package.json", "requirements.txt", "pyproject.toml", "pom.xml", "build.gradle", "go.mod",
                   "docker-compose.yml", "dockerfile", "playwright.config.ts", "vite.config.ts", "next.config.js",
                   "app.py", "main.py", "server.py", "urls.py", "routes.py", "settings.py", "schema.prisma"}
IMPORTANT_HINTS = ("route", "router", "page", "view", "controller", "api", "model", "schema", "service",
                   "component", "app.", "index.", "test", "spec", "login", "auth", "cart", "checkout", "form")
CODE_EXT = (".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".go", ".rb", ".php", ".cs", ".vue", ".svelte",
            ".html", ".json", ".yml", ".yaml", ".md", ".prisma", ".sql")
SKIP_DIRS = ("node_modules/", "dist/", "build/", ".git/", "vendor/", "coverage/", ".next/", "__pycache__/",
             "assets/", "images/", "fonts/", "public/static/", "examples/")


class GitHubError(Exception):
    pass


def parse_repo_url(url: str) -> tuple[str, str]:
    m = re.match(r"^(?:https?://)?(?:www\.)?github\.com/([\w.\-]+)/([\w.\-]+?)(?:\.git)?/?$", url.strip())
    if not m:
        raise GitHubError("Enter a GitHub repository URL like https://github.com/owner/repo")
    return m.group(1), m.group(2)


async def gh_get(path: str, token: str = "", params: dict | None = None):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "qa-mitra"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get(f"{API}{path}", headers=headers, params=params)
    if r.status_code == 401:
        raise GitHubError("GitHub rejected the access token. Check the token and its repository permission.")
    if r.status_code == 403:
        raise GitHubError("GitHub refused the request (rate limit or missing permission). Add a token or try later.")
    if r.status_code == 404:
        raise GitHubError("Repository or item not found. For a private repository, add an access token.")
    if r.status_code >= 400:
        raise GitHubError(f"GitHub request failed (HTTP {r.status_code}).")
    return r.json()


async def repo_info(owner: str, name: str, token: str = "") -> dict:
    data = await gh_get(f"/repos/{owner}/{name}", token)
    return {"full_name": data["full_name"], "private": data["private"], "default_branch": data["default_branch"],
            "description": data.get("description") or "", "language": data.get("language") or "",
            "stars": data.get("stargazers_count", 0), "html_url": data["html_url"]}


async def branches(owner: str, name: str, token: str = "") -> list[str]:
    data = await gh_get(f"/repos/{owner}/{name}/branches", token, {"per_page": 100})
    return [b["name"] for b in data]


async def commits(owner: str, name: str, branch: str, token: str = "") -> list[dict]:
    data = await gh_get(f"/repos/{owner}/{name}/commits", token, {"sha": branch, "per_page": 15})
    return [{"sha": c["sha"], "message": c["commit"]["message"].split("\n")[0][:140],
             "author": (c["commit"].get("author") or {}).get("name", ""), "date": (c["commit"].get("author") or {}).get("date", "")}
            for c in data]


async def pulls(owner: str, name: str, token: str = "") -> list[dict]:
    data = await gh_get(f"/repos/{owner}/{name}/pulls", token, {"state": "all", "per_page": 15})
    return [{"number": p["number"], "title": p["title"][:140], "state": p["state"], "user": p["user"]["login"],
             "updated_at": p["updated_at"]} for p in data]


async def changed_files(owner: str, name: str, kind: str, ref: str, token: str = "") -> list[dict]:
    """Files changed by a commit (kind='commit', ref=sha) or pull request (kind='pr', ref=number)."""
    if kind == "pr":
        data = await gh_get(f"/repos/{owner}/{name}/pulls/{ref}/files", token, {"per_page": 100})
    else:
        data = (await gh_get(f"/repos/{owner}/{name}/commits/{ref}", token)).get("files", [])
    return [{"filename": f["filename"], "status": f["status"], "additions": f["additions"],
             "deletions": f["deletions"], "patch": (f.get("patch") or "")[:3000]} for f in data[:100]]


async def tree(owner: str, name: str, branch: str, token: str = "") -> list[str]:
    data = await gh_get(f"/repos/{owner}/{name}/git/trees/{branch}", token, {"recursive": "1"})
    return [t["path"] for t in data.get("tree", []) if t["type"] == "blob"]


async def file_text(owner: str, name: str, path: str, branch: str, token: str = "") -> str:
    data = await gh_get(f"/repos/{owner}/{name}/contents/{path}", token, {"ref": branch})
    if isinstance(data, list) or data.get("encoding") != "base64":
        return ""
    try:
        return base64.b64decode(data["content"]).decode("utf-8", errors="replace")[:MAX_FILE_CHARS]
    except ValueError:
        return ""


def pick_important_files(paths: list[str], limit: int = 22) -> list[str]:
    """Rank files so the agent reads app structure, routes, APIs, models, configs and tests."""
    def score(p: str) -> int:
        low = p.lower()
        if any(d in low for d in SKIP_DIRS) or not low.endswith(CODE_EXT) or low.endswith((".min.js", "lock.json")):
            return -1
        base = low.rsplit("/", 1)[-1]
        s = 0
        if base in IMPORTANT_NAMES:
            s += 10
        s += sum(3 for h in IMPORTANT_HINTS if h in low)
        s -= low.count("/")  # prefer shallow files
        if base.startswith("readme"):
            s += 2
        return s
    ranked = sorted((p for p in paths if score(p) >= 0), key=score, reverse=True)
    return ranked[:limit]
