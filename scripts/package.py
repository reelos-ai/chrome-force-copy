"""Build an installable extension ZIP using only Python's standard library."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent.parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
files = [
    "manifest.json", "background.js", "extension.js", "page.js", "picker.js",
    "clipboard.js", "popup.js", "popup.html", "popup.css", "LICENSE",
    "README.md", "README.en.md", "CHANGELOG.md", "CONTRIBUTING.md",
    *sorted(set(manifest["icons"].values())),
]
output = ROOT / "dist"
output.mkdir(exist_ok=True)
archive = output / f"chrome-force-copy-{version}.zip"
with ZipFile(archive, "w", ZIP_DEFLATED) as package:
    for name in files:
        package.write(ROOT / name, f"chrome-force-copy/{name}")
checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
(output / "SHA256SUMS.txt").write_text(f"{checksum}  {archive.name}\n", encoding="utf-8")
print(archive)
print(f"SHA256: {checksum}")
