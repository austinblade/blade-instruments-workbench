# source me: points nono's config/state/cache at spikes/nono/.state
SPIKE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
export XDG_CONFIG_HOME="$SPIKE/.state/xdg/config"
export XDG_STATE_HOME="$SPIKE/.state/xdg/state"
export XDG_CACHE_HOME="$SPIKE/.state/xdg/cache"
export XDG_DATA_HOME="$SPIKE/.state/xdg/data"
export NONO="$SPIKE/bin/x/nono"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME" "$XDG_DATA_HOME"
export NONO_NO_UPDATE_CHECK=1
export NONO_NO_PACK_UPDATE_HINTS=1
