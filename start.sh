#!/bin/sh
# Serves the app to this computer only, then opens it. Stop with Ctrl+C.
cd "$(dirname "$0")" || exit 1
(sleep 1; xdg-open http://localhost:8765 || open http://localhost:8765) >/dev/null 2>&1 &
exec python3 -m http.server 8765 --bind 127.0.0.1
