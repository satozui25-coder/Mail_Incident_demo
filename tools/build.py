#!/usr/bin/env python3
"""1ファイル版を作る: python3 tools/build.py [出力先]
CSS と JavaScript を public/index.html に埋め込み、dist/phishing-mail-sim.html を作ります
(サーバーなしで使う版。記録は端末内のみ)。
--fragment を付けると、<html><head><body> を含まない断片を出力します(埋め込み用)。"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public"
OUT_DIR = Path(__file__).resolve().parent.parent / "dist"


def inline(html: str) -> str:
    def css(m):
        return '<style>\n' + (ROOT / m.group(1)).read_text(encoding='utf-8') + '\n</style>'

    def js(m):
        code = (ROOT / m.group(1)).read_text(encoding='utf-8')
        if '</script' in code.lower():
            raise SystemExit(f'{m.group(1)} に </script が含まれています')
        if m.group(1).endswith('config.js'):
            # 1ファイル版はサーバーなしで使う前提なので、サーバーへの送信を止める
            code += '\nwindow.PHISH_SIM_CONFIG.server.enabled = false;\n'
        return '<script>\n' + code + '\n</script>'

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
    html = re.sub(r'<script src="([^"]+)"></script>', js, html)
    return html


def fragment(full: str) -> str:
    title = re.search(r'<title>.*?</title>', full, re.S).group(0)
    style = re.search(r'<style>.*?</style>', full, re.S).group(0)
    body = re.search(r'<body>(.*)</body>', full, re.S).group(1)
    return f'{title}\n<meta name="claude:viewport-fit-sides" content="cover">\n{style}\n{body}'


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    full = inline((ROOT / 'index.html').read_text(encoding='utf-8'))
    out_text = fragment(full) if '--fragment' in sys.argv else full
    out = Path(args[0]) if args else OUT_DIR / "phishing-mail-sim.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(out_text, encoding='utf-8')
    print(f'{out} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
