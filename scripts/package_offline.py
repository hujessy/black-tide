"""Pack the Vite production build as a self-contained, offline-playable HTML file."""
import base64
import json
import mimetypes
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "dist"
OUT = ROOT / "shared/downloads/Black-Tide.html"

def uri(path):
    mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()

html = (BUILD / "index.html").read_text()
script_path = re.search(r'<script[^>]+src="([^"]+)"', html)[1]
script = (BUILD / script_path).read_text()
maps = {p.stem: uri(p) for p in (BUILD / "assets").glob("*.webp") if p.stem != "black-tide"}
script, count = re.subn(r'"\./assets/"\+(\w+)\+"\.webp"', r'offlineMaps[\1]', script)
assert count == 1, "The texture loader has changed. Update the packer."
script = "const offlineMaps=" + json.dumps(maps, separators=(",", ":")) + ";\n" + script
script = script.replace("</script", "<\\/script")
style_path = re.search(r'<link rel="stylesheet"[^>]+href="([^"]+)"', html)[1]
css = (BUILD / style_path).read_text()
def css_url(match):
    name = Path(match[1].strip("\"'")).name
    return 'url("' + uri(BUILD / "assets" / name) + '")'
css = re.sub(r'url\(([^)]+)\)', css_url, css)
html = re.sub(r'<script[^>]+src="[^"]+"[^>]*></script>', "", html)
html = re.sub(r'<link rel="stylesheet"[^>]+>', lambda _: "<style>"+css+"</style>", html)
html = re.sub(r'<link rel="preload"[^>]+>', "", html)
html = html.replace("./assets/mark.svg", uri(BUILD / "assets/mark.svg"))
licenses = "\n\n".join((ROOT / p).read_text() for p in (
    "node_modules/three/LICENSE",
    "node_modules/@fontsource/barlow-condensed/LICENSE",
    "node_modules/@fontsource/ibm-plex-mono/LICENSE",
))
html = html.replace("</body>", '<script type="text/plain" id="licenses">'+licenses+
                    '</script><script type="module">'+script+"</script></body>")
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(html)
print(f"{OUT}  ({OUT.stat().st_size/1024**2:.2f} MiB)")
