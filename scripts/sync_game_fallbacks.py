import argparse
import html
import json
import re
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]
GAMES_ROOT = REPO_ROOT / "docs" / "games"
HOME_PAGE = GAMES_ROOT.parent / "index.html"
GUIDE_INDEX = GAMES_ROOT.parent / "assets" / "guide-index.js"
FALLBACK_PATTERN = re.compile(
    r'(?P<open><script\b[^>]*\bid=["\']game-data-fallback["\'][^>]*>)'
    r'(?P<payload>.*?)'
    r'(?P<close></script>)',
    re.DOTALL,
)


def discover_game_sources() -> list[tuple[Path, Path, dict]]:
    sources = []
    for json_path in sorted(GAMES_ROOT.glob("*/*.json")):
        data = json.loads(json_path.read_text(encoding="utf-8"))
        page_name = Path(str(data.get("pagePath") or f"{json_path.stem}.html")).name
        sources.append((json_path, GAMES_ROOT / page_name, data))
    return sources


def read_inline_fallback(page_path: Path) -> dict:
    html = page_path.read_text(encoding="utf-8")
    match = FALLBACK_PATTERN.search(html)
    if not match:
        raise ValueError(f"inline fallback을 찾을 수 없습니다: {page_path}")
    return json.loads(match.group("payload"))


def synchronize_page(page_path: Path, data: dict) -> bool:
    html = page_path.read_text(encoding="utf-8")
    match = FALLBACK_PATTERN.search(html)
    if not match:
        raise ValueError(f"inline fallback을 찾을 수 없습니다: {page_path}")

    payload = match.group("payload")
    if json.loads(payload) == data:
        return False

    leading = payload[: len(payload) - len(payload.lstrip())]
    trailing = payload[len(payload.rstrip()) :]
    rendered = json.dumps(data, ensure_ascii=False, indent=4)
    replacement = f"{match.group('open')}{leading}{rendered}{trailing}{match.group('close')}"
    updated = f"{html[:match.start()]}{replacement}{html[match.end():]}"
    page_path.write_text(updated, encoding="utf-8")
    return True


def render_home_versions(page: str, sources: list[tuple[Path, Path, dict]]) -> str:
    """Keep the home page usable from file:// without fetching the full guides."""
    for _, _, data in sources:
        release = data.get("release")
        if not release:
            continue
        slug = data["slug"]
        opening = f'<span data-release="{slug}">'
        label = html.escape(f"{release['version']} · {release['verifiedAt']} 기준")
        page, count = re.subn(
            re.escape(opening) + r"[^<]*</span>",
            lambda _: f"{opening}{label}</span>",
            page,
        )
        if count != 1:
            raise ValueError(f"홈페이지에 {slug} 버전 표시가 하나 필요합니다.")
    return page


def render_guide_index(sources: list[tuple[Path, Path, dict]]) -> str:
    """Mirror game-page.js buildHashRoutes without loading the guides at search time."""
    rows = []
    for _, page_path, game in sources:
        page = f"./games/{page_path.name}"
        slug = game["slug"]
        game_terms = [slug, *game.get("aliases", [])]

        def add(item: dict, topic: str, fragment: str, *terms: str) -> None:
            image = item.get("image") or item.get("profileImage") or ""
            if item.get("image") and game.get("release") and image.startswith("./"):
                image = f"./previews/{image[2:]}.webp"
            keywords = [
                *game_terms, *terms, item.get("id"), item.get("name"),
                item.get("terminalCommand"), *item.get("aliases", []),
            ]
            row = {
                "game": game["name"],
                "topic": topic,
                "title": item.get("nameKr") or item.get("name") or item["title"],
                "keywords": " ".join(dict.fromkeys(word for word in keywords if word)),
                "href": page + fragment,
                "image": f"./games/{image[2:]}" if image.startswith("./") else "",
            }
            rows.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")))

        add(game, "", "")
        for category in game["guides"]:
            key = category["id"]
            label = category["label"]
            add(category, label, f"#{key}")
            for monster in category.get("monsters", []):
                add(monster, label, f"#monster-{monster['id']}", key)
            for group in category.get("groups", []):
                for entry in group.get("entries", []):
                    add(entry, label, f"#{key}-{entry['id']}", key, group.get("title", ""))

    return "window.YEONSAM_GUIDE_INDEX = [\n" + ",\n".join(rows) + "\n];\n"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="게임 JSON을 기준으로 홈페이지 버전, 검색 목록과 오프라인 가이드를 동기화합니다."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="파일을 수정하지 않고 불일치가 있으면 실패합니다.",
    )
    args = parser.parse_args()

    mismatches = []
    sources = discover_game_sources()
    home = HOME_PAGE.read_text(encoding="utf-8")
    rendered_home = render_home_versions(home, sources)
    rendered_index = render_guide_index(sources)
    index_changed = not GUIDE_INDEX.is_file() or GUIDE_INDEX.read_text(encoding="utf-8") != rendered_index
    for json_path, page_path, data in sources:
        if not page_path.is_file():
            raise FileNotFoundError(f"게임 페이지가 없습니다: {page_path}")
        if read_inline_fallback(page_path) == data:
            continue
        mismatches.append((json_path, page_path, data))

    if args.check:
        if home != rendered_home:
            print("불일치: docs/index.html 게임 버전과 기준일")
        if index_changed:
            print("불일치: docs/assets/guide-index.js 검색 목록")
        if mismatches or home != rendered_home or index_changed:
            for json_path, page_path, _ in mismatches:
                print(f"불일치: {json_path.relative_to(REPO_ROOT)} -> {page_path.relative_to(REPO_ROOT)}")
            return 1
        print(f"홈페이지 버전, 검색 목록, 게임 fallback {len(sources)}개 일치")
        return 0

    if home != rendered_home:
        HOME_PAGE.write_text(rendered_home, encoding="utf-8")
        print("동기화: docs/index.html 게임 버전과 기준일")
    if index_changed:
        GUIDE_INDEX.write_text(rendered_index, encoding="utf-8")
        print("동기화: docs/assets/guide-index.js 검색 목록")
    for _, page_path, data in mismatches:
        synchronize_page(page_path, data)
        print(f"동기화: {page_path.relative_to(REPO_ROOT)}")
    if not mismatches and home == rendered_home and not index_changed:
        print("동기화할 게임 자료가 없습니다.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
