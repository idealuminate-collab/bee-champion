import http.server
import os
import socketserver
from pathlib import Path

ROOT = Path(__file__).resolve().parent

PORT = int(os.environ.get("PORT", 8001))

def main():
    os.chdir(ROOT)

    handler = http.server.SimpleHTTPRequestHandler

    with socketserver.TCPServer(("0.0.0.0", PORT), handler) as httpd:
        print(f"BeeChamp 2027 running on port {PORT}")

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("Stopped BeeChamp 2027.")

if __name__ == "__main__":
    main()