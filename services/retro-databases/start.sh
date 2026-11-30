# retro-databases — fetches each console's database from libretro-database into the games folder's
# .db, the ones not there yet, so a game put in the games folder is looked up at once. Started as
# the module is installed and at each start of EiN; it ends once they are there, and a fetch that
# failed, GitHub not answering, is tried again by its restart, else at EiN's next start or by the
# first lookup of the console's game.
retro-lookup --databases
