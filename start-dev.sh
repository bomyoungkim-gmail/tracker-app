#!/usr/bin/env bash
# Start all dev services with auto-restart on crash

ROOT="$(cd "$(dirname "$0")" && pwd)"

log() { echo "[start-dev] $*"; }

restart_loop() {
  local name="$1"
  local dir="$2"
  local cmd="$3"
  while true; do
    log "Starting $name..."
    cd "$dir" && eval "$cmd"
    log "$name exited (code $?) — restarting in 3s..."
    sleep 3
  done
}

# Kill any existing processes on our ports
pkill -f "tsx watch src/index" 2>/dev/null
pkill -f "vite.*web" 2>/dev/null
pkill -f "electron-vite dev" 2>/dev/null
sleep 1

# Backend
restart_loop "backend" "$ROOT/backend" "npm run dev" > /tmp/tracker-backend.log 2>&1 &
BACKEND_PID=$!

# Wait for backend to be ready
log "Waiting for backend..."
for i in $(seq 1 20); do
  curl -s http://localhost:3000/health > /dev/null 2>&1 && break
  sleep 1
done
log "Backend ready."

# Web
restart_loop "web" "$ROOT/web" "npm run dev" > /tmp/tracker-web.log 2>&1 &
WEB_PID=$!

# Wait for web
log "Waiting for web..."
for i in $(seq 1 15); do
  curl -s -o /dev/null http://localhost:5173 2>/dev/null && break
  sleep 1
done
log "Web ready."

# Electron (no restart loop — window close = intentional quit)
log "Starting Electron..."
cd "$ROOT/desktop"
unset ELECTRON_RUN_AS_NODE
TRACKER_API_BASE=http://localhost:3000 \
TRACKER_WEB_URL=http://localhost:5173 \
node_modules/.bin/electron-vite dev > /tmp/tracker-electron.log 2>&1 &
ELECTRON_PID=$!

log "All services started."
log "  Backend log : /tmp/tracker-backend.log"
log "  Web log     : /tmp/tracker-web.log"
log "  Electron log: /tmp/tracker-electron.log"
log ""
log "Press Ctrl+C to stop everything."

# Trap Ctrl+C — kill all children
trap 'log "Stopping..."; kill $BACKEND_PID $WEB_PID $ELECTRON_PID 2>/dev/null; pkill -f "tsx watch"; pkill -f "vite.*web"; pkill -f "electron-vite dev"; exit 0' INT TERM

wait $ELECTRON_PID
log "Electron closed. Stopping backend and web..."
kill $BACKEND_PID $WEB_PID 2>/dev/null
