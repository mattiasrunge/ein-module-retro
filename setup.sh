# Run by EiN at each setup of the module, as the administrator, after the games module's: fetches
# each console's database from libretro-database that the module's data folder lacks, so a game
# added is looked up at once. One that cannot be fetched now is fetched at the next setup, or by the
# first lookup of one of the console's games.
#
# Once, on an installation that kept the games in /groups/users/retro, a file each: the databases
# move to the module's data folder first; each game's file becomes a game in /archive/games named
# after it, its players' saves named by the id it had renamed with it, and what an earlier lookup
# kept on its file, with the box art it fetched into images/, goes on the game, without looking it up
# again (retro-old-games says each game's name, old id and box art); and the folder goes, with box
# art no game took and what is left of servers and fetches; anything else left in it keeps it, for a
# person to look at. A setup that runs out of time goes on with the games still there at the next.
# Without that folder it does nothing.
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
  retro-old-games | while IFS=$'\t' read -r path name id boxart; do
    if games-adopt retro "$path" "$name" --id "$id"; then
      if [ -n "$boxart" ]; then
        retro-lookup --kept "/archive/games/$name" --art "$boxart"
      else
        retro-lookup --kept "/archive/games/$name"
      fi
    fi
  done

  # Box art left beside a game moved already, as by a setup that missed it, goes on its game as well.
  for art in "$old"/images/*-boxart.png; do
    name=${art##*/}
    name=${name%-boxart.png}
    if [ -f "$art" ] && [ -e "/archive/games/$name" ]; then retro-lookup --kept "/archive/games/$name" --art "$art"; fi
  done
  for art in "$old"/images/*-boxart.png; do
    if [ -f "$art" ]; then rm "$art"; fi
  done
  # The images folders and the consoles' folders, emptied.
  for dir in "$old"/images "$old"/*/images "$old"/*; do
    if [ -d "$dir" ]; then rmdir "$dir"; fi
  done
  for left in "$old"/.servers "$old"/servers "$old"/.fetch-*; do
    if [ -d "$left" ]; then rm -r "$left"; fi
  done
  rmdir "$old"
fi
