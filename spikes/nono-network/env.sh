# Source me: nono's state out of the repo and /tmp (macOS's /private overlap).
export NONO="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../.." && pwd)/node_modules/.nono/v0.84.0/nono"
export NONO_NO_UPDATE_CHECK=1 NONO_NO_PACK_UPDATE_HINTS=1
S="$HOME/Library/Caches/workbench-spike-nono-network"
export XDG_STATE_HOME=$S/state XDG_CONFIG_HOME=$S/config XDG_CACHE_HOME=$S/cache XDG_DATA_HOME=$S/data
mkdir -p "$S"/state "$S"/config "$S"/cache "$S"/data
export NODE_BIN="$(node -p process.execPath)" NODE_DIR="$(dirname "$(dirname "$(node -p process.execPath)")")"
