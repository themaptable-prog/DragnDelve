"""Bundle the game into one offline HTML file with no external asset requests."""
from base64 import b64encode
from pathlib import Path
import sys

root = Path(__file__).resolve().parent
source = root / "src"
target = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "index.html"
target.parent.mkdir(parents=True, exist_ok=True)

def read(name):
    return (source / name).read_text(encoding="utf-8")

def inline_image(name):
    payload = b64encode((root / "assets" / f"{name}.webp").read_bytes()).decode("ascii")
    return f"data:image/webp;base64,{payload}"

def safe_script(script):
    return script.replace("</script", "<\\/script")

style = read("game.css").replace("__COVER__", inline_image("cover")).replace("__WORLD__", inline_image("world"))
files = ("content.js", "tuning.js", "expedition.js", "dungeon-features.js", "engine.js", "view.js", "audio.js", "zones.js", "controls.js", "input.js", "hud.js", "app.js")
code = "\n\n".join(read(file) for file in files)
html = read("index.template.html")
html = html.replace("/* GAME_STYLE */", style).replace("/* PLAYLINK_SOURCE */", safe_script(read("playlink.js")))
html = html.replace("/* GAME_SOURCE */", safe_script(code))
target.write_text(html, encoding="utf-8")
