# Run by EiN at each setup of the module, as it is installed, updated and at every start: fetches
# each console's database from libretro-database that the games folder lacks into its .db, so a
# game put in the games folder is looked up at once. One that cannot be fetched now is fetched at
# the next setup, or by the first lookup of one of the console's games.
retro-lookup --databases
