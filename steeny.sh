#!/usr/bin/env bash
# Управление веб-версией Steeny: ./steeny.sh start|stop|restart|status|logs|open
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")"

# Node может быть установлен локально, без прав root.
if ! command -v node >/dev/null 2>&1; then
  export PATH="$HOME/.local/share/node24/bin:$PATH"
fi

WEB_PORT=8081
PROXY_PORT=8001 # адрес зашит в src/constants/config.ts
WEB_URL="http://localhost:$WEB_PORT" # именно localhost, иначе не работают cookie
# Другой бэкенд: STEENY_PROXY_TARGET=http://127.0.0.1:8000 ./steeny.sh start
TARGET="${STEENY_PROXY_TARGET:-https://music.steeny.xyz}"
RUN_DIR=.expo/steeny
mkdir -p "$RUN_DIR"

# PID подтверждается командной строкой: после перезагрузки он может быть чужим.
running() { # имя шаблон
  local pid
  pid=$(cat "$RUN_DIR/$1.pid" 2>/dev/null) || return 1
  [ -n "$pid" ] && tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null | grep -q -- "$2"
}
proxy_up() { running proxy web-proxy.mjs; }
web_up() { running web "expo start"; }
port_busy() { (exec 3<>"/dev/tcp/localhost/$1") 2>/dev/null; }

launch() { # имя команда...
  local name=$1
  shift
  # Отдельная группа процессов, чтобы stop завершал и дочерние процессы.
  setsid "$@" >"$RUN_DIR/$name.log" 2>&1 </dev/null &
  echo $! >"$RUN_DIR/$name.pid"
}

wait_port() { # порт проверка
  for _ in $(seq 60); do
    port_busy "$1" && return 0
    "$2" || return 1
    sleep 1
  done
  return 1
}

start() {
  command -v node >/dev/null 2>&1 || { echo "Не найден Node.js"; return 1; }
  [ -d node_modules ] || npm ci || return 1

  if ! proxy_up; then
    port_busy $PROXY_PORT && { echo "Порт $PROXY_PORT занят другой программой"; return 1; }
    launch proxy node scripts/web-proxy.mjs $PROXY_PORT "$TARGET"
  fi
  if ! web_up; then
    port_busy $WEB_PORT && { echo "Порт $WEB_PORT занят другой программой"; stop; return 1; }
    launch web node node_modules/.bin/expo start --web --localhost --port $WEB_PORT
  fi

  if wait_port $PROXY_PORT proxy_up && wait_port $WEB_PORT web_up; then
    echo "Запущено: $WEB_URL"
  else
    echo "Не удалось запустить, последние строки журналов:"
    tail -n 20 "$RUN_DIR/proxy.log" "$RUN_DIR/web.log"
    stop
    return 1
  fi
}

stop_one() { # имя проверка
  if "$2"; then
    local pid
    pid=$(cat "$RUN_DIR/$1.pid")
    kill -TERM -- "-$pid" 2>/dev/null
    for _ in $(seq 20); do
      kill -0 -- "-$pid" 2>/dev/null || break
      sleep 0.25
    done
    kill -KILL -- "-$pid" 2>/dev/null
  fi
  rm -f "$RUN_DIR/$1.pid"
}
stop() {
  stop_one web web_up
  stop_one proxy proxy_up
  echo "Остановлено"
}

status() {
  if web_up; then echo "Приложение: работает, $WEB_URL"; else echo "Приложение: остановлено"; fi
  if proxy_up; then echo "Прокси:     работает, порт $PROXY_PORT"; else echo "Прокси:     остановлен"; fi
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  status) status ;;
  logs) tail -n 50 -F "$RUN_DIR/proxy.log" "$RUN_DIR/web.log" ;;
  open) { web_up && proxy_up || start; } && xdg-open "$WEB_URL" ;;
  *) echo "Использование: ./steeny.sh start|stop|restart|status|logs|open"; exit 1 ;;
esac
