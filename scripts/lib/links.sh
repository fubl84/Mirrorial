#!/bin/bash

# The links that say which version of the mirror is for what, see backend/src/updates/folders.js.
#   APPS   the folder with the links, for example ~/.local/share/mirrorial

# One rename, so a link always leads to the old folder or to the new one.
set_link() { # name, folder
  local place="${APPS:?}/${1:?}"
  mkdir -p "${APPS:?}"
  ln -sfn "$2" "$place.new"
  mv -T "$place.new" "$place"
}

folder_behind() { # name. Nothing when no version is there
  if [[ -f "$APPS/$1/backend/index.js" ]]; then readlink -f "$APPS/$1"; fi
}
