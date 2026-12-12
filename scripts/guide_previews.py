"""Generate compact guide pictures without changing the artwork used by Discord."""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "docs" / "games"
DEST = ROOT / "previews"
MANIFEST = Path(__file__).with_name("guide-previews.json")
FORMAT = "384-webp-q83-v1"
AVATAR = ROOT.parent / "assets" / "yeonsam-avatar.png"


def assets():
    yield AVATAR.name
    for slug in ("LethalCompany", "REPO"):
        data = json.loads((ROOT / slug / f"{slug}.json").read_text(encoding="utf-8"))
        for guide in data["guides"]:
            records = [*guide.get("monsters", [])]
            for group in guide.get("groups", []):
                records.extend(group.get("entries", []))
            for record in records:
                if image := record.get("image"):
                    file = (ROOT / image).resolve()
                    if not file.is_relative_to(ROOT / slug) or not file.is_file():
                        raise ValueError(f"Invalid asset path: {image}")
                    yield file.relative_to(ROOT).as_posix()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    previous = json.loads(MANIFEST.read_text("utf-8")) if MANIFEST.exists() else {}

    def build(key):
        avatar = key == AVATAR.name
        original_path = AVATAR if avatar else ROOT / key
        source = original_path.read_bytes()
        target = AVATAR.with_name("yeonsam-avatar-sm.webp") if avatar else DEST / (key + ".webp")
        origin = digest(source)
        if target.is_file() and previous.get("format") == FORMAT:
            current = [origin, digest(target.read_bytes())]
            if previous["files"].get(key) == current:
                return current
        if check:
            raise ValueError(f"Run scripts/guide_previews.py for {key}")
        # Import only on a rebuild. The integrity check is dependency-free in CI.
        from PIL import Image, ImageOps
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(original_path) as original:
            preview = ImageOps.exif_transpose(original).convert("RGBA")
            preview.thumbnail((120, 120) if avatar else (384, 384), Image.Resampling.LANCZOS)
            preview.save(target, "WEBP", quality=83)
        return [origin, digest(target.read_bytes())]

    keys = sorted(set(assets()))
    with ThreadPoolExecutor(max_workers=4) as pool:
        files = dict(zip(keys, pool.map(build, keys)))
    updated = {"format": FORMAT, "files": files}
    if check and previous != updated:
        raise ValueError("Guide preview index is out of date.")
    if not check and previous != updated:
        MANIFEST.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(keys)} previews verified")


if __name__ == "__main__":
    main()
