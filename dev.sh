#!/usr/bin/env sh
# Runs the whole site for development: the Flask API and the Vite website.
# Open http://localhost:5173. Ctrl+C stops both.
set -e
cd "$(dirname "$0")"

[ -x venv/bin/python ] || { echo "No venv/ found. Run the Python setup in README.md first."; exit 1; }
[ -d frontend/node_modules ] || npm --prefix frontend install

# First free port from 5002, shared by the API and Vite's /api proxy.
PORT=$(venv/bin/python -c "
import socket
for p in range(5002, 5022):
    with socket.socket() as s:
        if s.connect_ex(('127.0.0.1', p)):
            print(p); break")
export PORT API_PORT="$PORT"

# Stop everything this script started (including Flask's reloader child) on exit.
trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT

venv/bin/python app.py &
npm --prefix frontend run dev
