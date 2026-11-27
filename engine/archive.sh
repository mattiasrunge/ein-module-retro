#!/bin/sh
# Stands in for a core's linker (LD) so that a core built with its own libretro-common, as one
# loaded by RetroArch would be, ends as a static library to link with frontend.c: it archives the
# objects it is given into the file after -o, and drops the linker's flags.
set -eu
target=
objects=
while [ $# -gt 0 ]; do
  case $1 in
    -o) target=$2; shift ;;
    -o*) target=${1#-o} ;;
    *.o) objects="$objects $1" ;;
  esac
  shift
done
rm -f "$target"
emar rcs "$target" $objects
