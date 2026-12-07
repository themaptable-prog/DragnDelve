"""Bundle Drag'nDelve or Level Lab as offline HTML."""
from argparse import ArgumentParser
from base64 import b64encode
from pathlib import Path

root = Path(__file__).resolve().parent
source = root / "src"

GENERATOR_FILES = (
    "dungeon-data.js", "dungeon-layout.js", "dungeon-furnishings.js",
    "dungeon-population.js", "dungeon-features.js", "dungeon-generator.js",
)
GAME_FILES = (
    "content.js", "tuning.js", "expedition.js", "additions.js", "survey.js", "mechanics.js",
)
GAME_RUNTIME = (
    "engine.js",
    "view.js", "audio.js", "zones.js", "controls.js", "input.js", "hud.js", "combat-ui.js", "saves.js", "app.js",
)


def read(name):
    return (source / name).read_text(encoding="utf-8")


def inline_image(name):
    payload = b64encode((root / "assets" / f"{name}.webp").read_bytes()).decode("ascii")
    return f"data:image/webp;base64,{payload}"


def safe_script(script):
    return script.replace("</script", "<\\/script")


def scripts(files):
    return safe_script("\n\n".join(read(file) for file in files))


def build_game():
    style = read("game.css").replace("__COVER__", inline_image("cover")).replace("__WORLD__", inline_image("world"))
    mechanics = tuple(path.relative_to(source).as_posix() for path in sorted((source / "mechanics").glob("*.js")))
    return (read("index.template.html")
        .replace("/* GAME_STYLE */", style)
        .replace("/* PLAYLINK_SOURCE */", scripts(("playlink.js",)))
        .replace("/* GAME_SOURCE */", scripts(GENERATOR_FILES + GAME_FILES + mechanics + GAME_RUNTIME)))


def build_lab():
    return (read("level-lab.template.html")
        .replace("/* LAB_STYLE */", read("level-lab.css"))
        .replace("/* GENERATOR_SOURCE */", scripts(GENERATOR_FILES))
        .replace("/* LAB_SOURCE */", scripts(("level-lab.js",))))


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--lab", action="store_true", help="Build Level Lab.")
    parser.add_argument("output", nargs="?", type=Path, help="Optional output filename.")
    args = parser.parse_args()
    target = args.output or root / ("level-lab.html" if args.lab else "index.html")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(build_lab() if args.lab else build_game(), encoding="utf-8")
