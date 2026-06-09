#!/usr/bin/env python3
"""
Mini local server for testing the extension and the test page.

Usage:
  python serve.py
  python serve.py 8080
"""

from __future__ import annotations

import http.server
import socketserver
import sys
from pathlib import Path


def main() -> int:
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            print(f"Invalid port: {sys.argv[1]}")
            return 1

    root = Path(__file__).resolve().parent

    def handler(*args, **kwargs):
        return http.server.SimpleHTTPRequestHandler(*args, directory=str(root), **kwargs)

    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {root} at http://127.0.0.1:{port}/")
        print("Open /test-page.html in your browser.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopping server.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
