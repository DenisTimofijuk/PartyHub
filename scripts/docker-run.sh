#!/bin/sh
set -eu

image=$1
name=$2
root=$(pwd -P)
cards=${PARTYHUB_PICTURES_DIR:-"$root/local-assets/codenames-pictures/cards"}
rules="$root/local-rules/codenames-pictures-rules-en.pdf"

set -- --rm -d --name "$name" -p "${PARTYHUB_HOST_PORT:-3000}:3000" -e PARTYHUB_JOIN_ORIGIN
if [ -d "$cards" ]; then
  set -- "$@" --mount "type=bind,source=$cards,target=/app/local-assets/codenames-pictures/cards,readonly"
fi
if [ -f "$rules" ]; then
  set -- "$@" --mount "type=bind,source=$rules,target=/app/local-rules/codenames-pictures-rules-en.pdf,readonly"
fi
exec docker run "$@" "$image"
