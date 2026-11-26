"""Simple local launcher for BeeChamp 2027 Spelling Bee Web App."""

import http.server
import os
import socketserver
import webbrowser
from pathlib import Path

PORT = 8001
ROOT = Path(__file__).resolve().parent


def main() -> None:
    os.chdir(ROOT)
    handler = http.server.SimpleHTTPRequestHandler
    with socketserver.TCPServer(("127.0.0.1", PORT), handler) as httpd:
        url = f"http://127.0.0.1:{PORT}/"
        print(f"BeeChamp 2027 running at {url} (Press Ctrl+C to stop)")
        webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped BeeChamp 2027.")


if __name__ == "__main__":
    main()
