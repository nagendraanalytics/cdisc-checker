"""Puts everything in src/ and the sample study into one page, index.html."""
import base64, json, re
from pathlib import Path

root = Path(__file__).parent
read = lambda name: (root / "src" / name).read_text(encoding="utf-8")
safe = lambda s: s.replace("<", "\\u003c")
page = read("template.html")
sample = {f.name: base64.b64encode(f.read_bytes()).decode() for f in sorted((root / "sample").iterdir())}
for mark, text in {
    "/*STD*/": safe(read("standards.json")),
    "/*SAMPLE*/": json.dumps(sample, separators=(",", ":")),
    "/*CORE*/": re.sub(r"^export ", "", read("core.js"), flags=re.M),
    "/*APP*/": read("app.js"),
}.items():
    page = page.replace(mark, text)
(root / "index.html").write_text(page, encoding="utf-8")
print("Wrote index.html,", len(page) // 1024, "KB")
