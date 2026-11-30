# Run by EiN at each setup of the module, as the administrator, after the games module's: fetches
# each console's database from libretro-database that the module's data folder lacks, so a game
# added is looked up at once. One that cannot be fetched now is fetched at the next setup, or by the
# first lookup of one of the console's games.
#
# Once, on an installation that kept the games in /groups/users/retro, a file each: the databases
# move to the module's data folder first; each game's file becomes a game in /archive/games named
# after it, its players' saves named by the id it had renamed with it (retro-old-games says both);
# each game is looked up again in the databases, as what an earlier lookup kept was on its file, and
# a game with no picture but the title screen the module took gets its box art; and the folder goes,
# with the box art an earlier lookup kept in images/, fetched again as the games' pictures, and what
# is left of servers and fetches; anything else left in it keeps it, for a person to look at.
# A setup that runs out of time before the lookups are done goes on with them at the next. Without
# that folder it does nothing.
old=/groups/users/retro
data=/var/lib/games/retro
if [ -d "$old/.db" ]; then
  mkdir -p "$data/db"
  for rdb in "$old"/.db/*.rdb; do
    if [ -f "$rdb" ] && [ ! -e "$data/db/${rdb##*/}" ]; then mv "$rdb" "$data/db/"; fi
  done
  rm -r "$old/.db"
fi

retro-lookup --databases

if [ -d "$old" ]; then
  retro-old-games | while IFS=$'\t' read -r path name id; do
    games-adopt retro "$path" "$name" --id "$id"
  done
  retro-lookup

  for art in "$old"/images/*-boxart.png; do
    if [ -f "$art" ]; then rm "$art"; fi
  done
  if [ -d "$old/images" ]; then rmdir "$old/images"; fi
  for left in "$old"/.servers "$old"/servers "$old"/.fetch-*; do
    if [ -d "$left" ]; then rm -r "$left"; fi
  done
  rmdir "$old"
fi
