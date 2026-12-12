"""Compare official Steam announcements against the guides without changing data."""

from datetime import date, datetime, timedelta, timezone
import os
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bot"))
from utils.game_content import COOP_GAMES, load_game_data  # noqa: E402
from utils.patch_feed import (  # noqa: E402
    PatchArticle, PatchFeedError, fetch_patch_articles, load_patch_sources,
)

KST = timezone(timedelta(hours=9))


def review_game(game: dict, app_id: int, articles: list[PatchArticle]) -> list[str]:
    release = game["release"]
    checked = date.fromisoformat(release["verifiedAt"])
    news = f"https://store.steampowered.com/news/app/{app_id}"
    known = {source["url"].split("?")[0].rstrip("/") for source in release["sources"]}
    if not articles or any(article.published_at <= 0 for article in articles):
        raise ValueError("Missing or undated Steam announcements")

    rows = [
        f"## {game['name']} · {release['version']} · 확인일 {checked}",
        "",
    ]
    seen = set()
    oldest = None
    for article in sorted(articles, key=lambda item: item.published_at, reverse=True):
        published = datetime.fromtimestamp(article.published_at, KST)
        oldest = published.date()
        if not re.fullmatch(r"[0-9]+", article.article_id):
            raise ValueError("Invalid Steam announcement ID")
        # Steam may return a redirect for the announcement, not an event page.
        link = article.url.split("?")[0].rstrip("/")
        if not re.fullmatch(
            r"https://(?:store\.steampowered\.com|steamstore-a\.akamaihd\.net|steamcommunity\.com)"
            r"/[A-Za-z0-9_/-]+", link
        ):
            link = news
        if (
            oldest < checked
            or article.article_id in seen
            or f"{news}/view/{article.article_id}" in known
            or (link != news and link in known)
        ):
            continue
        seen.add(article.article_id)
        title = " ".join(article.title.split()).replace("`", "'")[:180]
        rows.append(f"- {published:%Y-%m-%d %H:%M} [Steam 공지]({link}) · `{title}`")

    if seen:
        rows.append(f"\n검토 대상 {len(seen)}건. 정식 버전 변경 여부와 몬스터·아이템·맵 수치를 확인하세요.")
    else:
        rows.append("조회한 공지 중 새 검토 대상이 없습니다.")
    if len(articles) >= 10 and oldest >= checked:
        rows.append(f"\n최근 10건만 조회했습니다. [이전 공지]({news})도 확인하세요.")
    return rows


def main() -> int:
    sources = load_patch_sources()
    report = ["# 공략 업데이트 검토", "", "시간은 한국 기준이며, 같은 날의 미확인 공지도 포함합니다."]
    failed = False
    for slug in COOP_GAMES:
        report.append("")
        try:
            source = sources[slug]
            articles = fetch_patch_articles(source)
            report.extend(review_game(load_game_data(slug), source["app_id"], articles))
        except (PatchFeedError, OSError, ValueError, KeyError, TypeError, OverflowError) as error:
            failed = True
            report.append(f"## {slug} · 조회 실패\n\n공식 공지와 가이드 데이터를 확인하세요.")
            print(f"{slug}: {error}", file=sys.stderr)
    output = "\n".join(report) + "\n"
    if summary := os.getenv("GITHUB_STEP_SUMMARY"):
        with Path(summary).open("a", encoding="utf-8") as file:
            file.write(output)
    else:
        print(output, end="")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
