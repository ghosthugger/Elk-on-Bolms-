# Assemble game.html from src/shell.html, src/world.js, src/scores.js, and ordered src/*.js modules
# (index.html is the lightweight cache-busting loader that fetches game.html)
import hashlib
import pathlib
from collections import Counter

MAX_BYTES = 15_000_000
ROOT = pathlib.Path(__file__).resolve().parent.parent
MODULES = [
    "src/engine.js",
    "src/skindata.js",
    "src/skin.js",
    "src/human.js",
    "src/coronetdata.js",
    "src/coronet.js",
    "src/ferry.js",
    "src/tannaker.js",
    "src/choices.js",
    "src/gamepad.js",
    "src/wake.js",
    "src/race.js",
    "src/mtb.js",
    "src/cards.js",
    "src/skipbo.js",
    "src/casino-night.js",
    "src/casino-music.js",
    "src/casino-stable.js",
    "src/casino.js",
    "src/svamp.js",
    "src/birdroom.js",
    "src/birds.js",
    "src/models.js",
    "src/traffic.js",
    "src/island.js",
    "src/audio.js",
    "src/wolves.js",
    "src/world-services.js",
    "src/railings.js",
    "src/road-routing.js",
    "src/walk-routes.js",
    "src/village.js",
    "src/police-draw.js",
    "src/police.js",
    "src/stream.js",
    "src/farm.js",
    "src/bay.js",
    "src/hull.js",
    "src/boat.js",
    "src/ryds.js",
    "src/boat-fetch.js",
    "src/barn.js",
    "src/tractor-fetch.js",
    "src/family-cars.js",
    "src/barn-tractor.js",
    "src/family.js",
    "src/net.js",
    "src/voice.js",
    "src/save.js",
    "src/mpsync.js",
    "src/session.js",
    "src/start-screen.js",
    "src/map-labels.js",
    "src/activities.js",
    "src/minimap.js",
    "src/camera.js",
    "src/elk-renderer.js",
    "src/wagon.js",
    "src/frame-time.js",
    "src/guide.js",
    "src/flyover-assets.js",
    "src/flyover-music.js",
    "src/flyover.js",
    "src/ultra-shaders.js",
    "src/ultra-nature.js",
    "src/ultra.js",
    "src/game.js",
]


def build(root, modules):
    listed = Counter([*modules, "src/world.js", "src/scores.js"])
    files = {p.relative_to(root).as_posix() for p in (root / "src").rglob("*.js")}
    duplicates = sorted(path for path, count in listed.items() if count > 1)
    if duplicates:
        raise ValueError(f"Duplicate entries in tools/build.py: {duplicates}")
    if files != set(listed):
        raise ValueError(f"Check MODULES in tools/build.py: unlisted {sorted(files - listed.keys())}, "
                         f"missing {sorted(listed.keys() - files)}")

    def read(path):
        text = (root / path).read_text(encoding="utf-8")
        if not text.strip():
            raise ValueError(f"Empty build input: {path}")
        return text

    shell = read("src/shell.html")
    for marker in ("/*WORLD*/", "/*SCORES*/", "/*GAME*/"):
        if shell.count(marker) != 1:
            raise ValueError(f"src/shell.html must contain exactly one {marker}")
    bundle = "\n\n".join(f"// === {m} ===\n" + read(m) for m in modules)
    html = (shell.replace("/*WORLD*/", read("src/world.js"))
            .replace("/*SCORES*/", read("src/scores.js"))
            .replace("/*GAME*/", bundle)).encode("utf-8")
    if len(html) >= MAX_BYTES:
        raise ValueError(f"game.html is {len(html):,} bytes; must be under {MAX_BYTES:,} (rule 14)")
    (root / "game.html").write_bytes(html)
    (root / "version.txt").write_text(hashlib.sha1(html).hexdigest()[:12] + "\n", encoding="utf-8")
    return len(html)


if __name__ == "__main__":
    try:
        size = build(ROOT, MODULES)
    except ValueError as error:
        raise SystemExit(str(error)) from error
    print(f"Built game.html ({size:,} bytes) from scores.js + {len(MODULES)} modules + world.js")
