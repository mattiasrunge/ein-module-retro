# retro

A module for [EiN](https://einhq.eu) that plays console games in the browser:
the NES, the Super NES, the Mega Drive and the Master System. Its games are on
EiN's **Games** page, which the games module gives: the module brings the
emulators, and the games module the page each game is played on, the saves and
the sound.

The emulators are [libretro](https://www.libretro.com) cores, the same ones
RetroPie and RetroArch run, built to WebAssembly with Emscripten:

| Console                   | Core                                                           |
| ------------------------- | -------------------------------------------------------------- |
| NES and Famicom           | [FCEUmm](https://github.com/libretro/libretro-fceumm)          |
| Super NES                 | [Snes9x](https://github.com/libretro/snes9x)                   |
| Mega Drive, Master System | [Genesis Plus GX](https://github.com/libretro/Genesis-Plus-GX) |

There is no RetroArch and no SDL: each core is linked with the module's own
small frontend (`engine/frontend.c`), which runs one frame at a time when it is
asked and hands back the picture, the sound and the battery-backed memory. The
core runs in the module's Web Worker (`ui/retro/engine-worker.ts`), on the
games module's engine kit (`@games/engine`), so a slow frame never stalls the
page: the worker loads the core at runtime from the module's `assets/`
directory, runs the game's frames on time, and hands the page each new frame as
a picture and the sound at the page's rate. The adapter (`ui/adapter.ts`)
starts it with the games module's `startWorkerGame` (`@games/worker`) and hands
it the keys and the gamepads.

It is not one of EiN's own modules and has nothing to do with a family's
archive.

## Install

It needs EiN's games module (`games`, 0.3.0-dev.1 or later, whose engine kit it
runs on) and an EiN whose modules may have Web Workers (module API 0.15.77). As an administrator, open
**Settings → Modules**, choose **Install**, and give
`https://github.com/mattiasrunge/ein-module-retro` under **From a repository**.

## Games

The module comes with no games. They go in `/groups/users/retro`, laid out as
RetroPie lays out its `roms` folder: a folder for each console, with the
console's games in it, a file each, zipped or not.

    /groups/users/retro/
      nes/            .nes .fds .unf .unif .zip
      snes/           .sfc .smc .fig .swc .zip
      megadrive/      .md .gen .smd .bin .zip   (genesis/ too)
      mastersystem/   .sms .zip

Copying a RetroPie's `~/RetroPie/roms/nes` and the like across as they are is
enough. A game's file put in `/groups/users/retro` itself is found by its
extension, a `.bin` by its Mega Drive header, and a ZIP archive by the game in
it. Files and folders dropped on the Games page go into `/groups/users/retro`.
The Games page's **?** (**How to add games**) shows the same by example
(`etc/games.d/help.md`).

A game's card says the console, the year, the tags of its name and its size,
with GoodTools' country codes by the countries' names (`(JU)` is Japan, USA,
`(W)` World), its revisions (`(REV01)`, GoodNES's `(PRG1)`) as `Rev 1`, and
`(M3)` as 3 languages. Its title, year, description and picture come from the
console's `gamelist.xml` when there is one, as RetroPie's scraper or Skraper
writes it: put it in the console's folder. A picture `gamelist.xml` names relative to the
folder (`./media/images/…`, Skraper's) is used as it is; one it names elsewhere
(RetroPie's scraper writes `~/.emulationstation/downloaded_images/<console>/…`)
is looked for by its name in the console's `images` folder, so copy
`downloaded_images/<console>` there as `images`. Without `gamelist.xml` a game
is called by the name libretro's database knows it by, and failing that by its
file's name, without its tags; its picture is `images/<file>-image.jpg` when
there is one.

A games folder can hold hundreds of games, and the Games page shows a game only
once it is on a shelf, the module's, which the administrator fills for everyone,
or a player's own. A game uploaded alone on the Games page goes on one, and for
several the page asks; a folder copied across another way is on none. Type in
the filter to find a game, and the pin on its card puts it on your shelf.

## Looking games up

A GoodTools name (`Some Game (W) (REV01) [!].gen`) is not the No-Intro name
(`Some Game (World) (Rev A)`) the databases know a game by, so a game is
recognised by its checksum instead. As a game is put in the games folder, the
retro-cover pipeline runs `retro-lookup` on it, which looks the CRC32 of its ROM
up in its console's database from
[libretro-database](https://github.com/libretro/libretro-database), the one
RetroArch scans games with: the ROM's own, or for a file with a header the bare
ROM's (an iNES header, a Super NES copier's, a Mega Drive `.smd`'s interleaving),
out of its ZIP archive when it is zipped. What the database says is kept on the
game's file as attributes: its No-Intro name (`retroName`), year
(`retroYear`), developer (`retroDeveloper`), publisher (`retroPublisher`), genre
(`retroGenre`) and the most who play it at once (`retroPlayers`), with when it
was looked up and whether it was found (`retroLookup`, `{ at, found }`), so a
game the database does not know, an unlicensed cartridge or a hack, is not
asked for again. The game's card is then called by that name, without its tags,
says its year and the name's tags, and under its title its genre, developer,
publisher and players; a game for one player is not hosted. What
`gamelist.xml` says of a game comes first, then the attributes, then the file's
name.

A game found gets its box art from
[libretro-thumbnails](https://github.com/libretro-thumbnails/libretro-thumbnails),
`Named_Boxarts/<No-Intro name>.png`, as `images/<file>-boxart.png`, unless it
has a picture of a scraper's or one chosen on its page.

What leaves the house is two kinds of download, both from GitHub: the four
consoles' databases (`rdb/<console>.rdb`, 10 MB together), once, as the module
is installed, into `/groups/users/retro/.db/<console>.rdb`; and a known game's
box art, by its No-Intro name. The module's `setup.sh` fetches the databases
not there yet (`retro-lookup --databases`): EiN runs it at each setup of the
module, as it is installed, updated and at every start. Should GitHub not
answer then, the next setup fetches them, or a game's lookup its console's. Nothing is asked for a game the database does not
know. Only the administrator may fetch from the internet in EiN, so
`retro-lookup` is the administrator's, as the pipeline runs it: `retro-lookup`
looks up every game not looked up yet, as a folder copied across another way,
`retro-lookup <file>` one, and `retro-lookup --again` looks again. **Look up
again** under ⋮ on a game's page does the same for that game, for the
administrator.

## Pictures

A game's picture is the one chosen on its page, else one of a scraper's
(`gamelist.xml`'s, or `images/<file>-image.jpg`), else its box art, else one
taken from the game itself.

A game with no picture gets one from the game itself, as it is put in the games
folder, once it has been looked up. The retro-cover pipeline starts when a file's upload there has ended
and runs `retro-cover` on it, which runs the game on its core with nobody at the
controls for 15 seconds of the game's own time (about a second's work) and keeps
the most colourful frame it saw as `coverPhoto` beneath the game's file: a black
screen or a publisher's logo, a colour or two on one ground, loses to the title
screen. A picture someone puts there instead is used from then on. While a game
runs, **Use this frame as cover** under ⋮ on its page makes the frame on the screen its picture instead, in the same place. An
administrator runs `retro-cover` for every game without a picture,
`retro-cover <file>` for one, and `retro-cover --again` to take again the
pictures the module took, which leaves alone those chosen on a game's page.

The games module keeps the games folder out of EiN's media work, so its
pictures are never taken for the family's photos.

## Play

Each game's card on the Games page opens its page, `/games/retro/<game>`, and
**Play** starts it. The game runs at its console's speed whatever the screen's
rate: each animation frame the worker runs the console's frames that are due by
the time since the last, one on a screen as fast as the console, and now and
then one more or one fewer for the little the two differ by. Its picture is
drawn for a 4:3 television. Its sound, played at the console's own rate, is
resampled to the page's, a little faster or slower to keep a few frames' worth
waiting, so it keeps in step with the game without gaps.

Every console is played with libretro's RetroPad, and every game's page draws
it the same (`ui/retro/retropad.ts`): the d-pad, the four face buttons in the
Super Famicom's colours (A red on the right, B yellow at the bottom, X blue at
the top, Y green on the left), L and R, Select and Start. Each button is named
as the game's console names it: the NES's B and A, the Master System's 1 and 2
on B and A and Pause on Start, the Mega Drive's A, B and C on Y, B and A, its
Y on X, X and Z on the shoulders and Mode on Select. A button the console's pad
does not have is drawn dim, without a key.

Where a keyboard plays, the game's page shows the pad in the middle of
its header with the player's key on each button, beside **F2**, **F4** and
**F11** for fullscreen. **Keys** under the header's **⋮** opens the pad in a
dialog: a click on a button and then a key gives the button that key, a button
that had the key takes the old one, and **Reset** goes back to RetroArch's keys
(the arrows are the pad, X and Z its A and B, S and A its X and Y, Q and W its
shoulder buttons, Enter Start and right Shift Select). The keys are the
player's, in `~/.games/retro/keys.json`, for every game. A gamepad plays too, the
browser's first for the first player and its second for the second, its buttons
where the Super NES pad has them. The page reads the gamepads at each animation
frame, since a worker cannot, and posts their buttons to the worker when they
change.

On a phone or a tablet the same RetroPad is drawn beside the game (`ui/retro/touch.ts`,
the games module's `GameAdapter.touch`): the d-pad with Select under it and L
over it on the left, the face buttons in their diamond and colours with Start
under them and R over them on the right, and **Save** and **Load** at the foot,
as **F2** and **F4**; only the buttons the console has, by its names.
Each presses the player's key of its button. Play shows the game fullscreen in
landscape, turning the phone on its side starts it, and Back pauses it.
A Mega Drive game whose cartridge header says it is for the three-button pad
(I/O support at 0x190 with `J` and without `6`, read as the game starts) has
A, B, C and Start only, on the header's pad too once it has started. Each control has an id, the joypad button's name
(`a`, `start`, `dpad`, `save`), by which a game's layout, kept for everyone in
`<rom>/.touch.json`, hides, moves, sizes and names it (**Edit controls** on the
paused game).

What a player keeps of a game is in their home, `~/.games/retro/<game>/`, named after
the game's file as RetroArch names it:

- `<file>.srm`, the cartridge's battery-backed memory, which games with a save
  write to: kept as the game changes it, and put back when the game starts. A
  RetroPie's `.srm` copied there carries on where it was.
- `<file>.state`, the whole console saved where it is with **F2**, which **F4**
  goes back to, each saying so: one for each game, which F2 replaces.

## Play together

Two players, each at their own computer, play a two-player game together:
**Start server** on the game's page hosts it, and **Join** at the foot of the
frame enters it, for everyone here and for anyone who has a link to the game
(**Share** under **⋮**). A game whose `gamelist.xml` says it is for one player
is not hosted. Nothing of the game runs on the server: the games module's relay
passes the players' buttons between their browsers, each of which runs the same
console.

The first to join hosts and plays the first pad; the next plays the second, and
up to six more watch: they see the game as the players play it, and nobody
waits for them. The line under the game's title says who is player 1, who is
player 2 and who watches. When a player leaves, the first of those watching
takes their pad. As someone joins, the host's browser hands everyone its console
as it is: the whole machine and the cartridge's battery-backed memory, so all
play on from the same frame of the host's game. From then on a frame runs once
both players' buttons for it are in. Each player's buttons are sent a few
frames before they are played, as many as the time a message takes there and
back calls for, so they reach the others in time; one whose buttons have not
come yet is waited for, and the rest catch up. Every five seconds the host says what its console comes
to, and one whose console differs is handed the host's again.

Only the host goes back to a saved console (**F4**), which the others are
handed too; **F2** saves for each player alone. What the game writes to the cartridge
is kept as the host's: the others' own `.srm` of the game is left as it was.
When everyone else leaves, the one left plays on alone.

## Files

| Path                                            | What it is                                                                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `mod.json`                                      | The module's manifest: its route, its worker, its exports and that it needs the games module.                                    |
| `etc/games.d/games.json`                        | The games module's drop-in: how the games are listed, where they are, which dropped files are.                                   |
| `etc/games.d/help.md`                           | How to add games, by example, which the Games page's **?** shows.                                                                |
| `bin/retro-games`                               | Lists the games (`--json` for the Games page), or the one game in a file given.                                                  |
| `bin/retro-cover`, `pipelines/retro-cover.yaml` | Looks a game up, then takes a picture of it from the game itself, as it is put in the games folder.                              |
| `bin/retro-lookup`, `lib/lookup.ts`             | Looks games up in libretro's database by their CRC32, keeps what it says on their files, and fetches their box art.              |
| `setup.sh`                                      | Fetches the consoles' databases not there yet, at each setup of the module.                                                      |
| `lib/rdb.ts`                                    | Reads RetroArch's databases; the CRC32, and a ROM without its header.                                                            |
| `lib/systems.ts`                                | The consoles: their cores, folders and extensions.                                                                               |
| `lib/catalog.ts`                                | Finds the games in the games folder.                                                                                             |
| `lib/gamelist.ts`                               | Reads EmulationStation's `gamelist.xml`.                                                                                         |
| `lib/zip.ts`                                    | Reads a ZIP archive's names, and one file out of it.                                                                             |
| `lib/rom.ts`                                    | A game's own file out of its file, zipped or not.                                                                                |
| `lib/covers.ts`, `lib/capture-worker.ts`        | Runs a game in a worker of its own and keeps its most colourful frame as its picture.                                            |
| `ui/adapter.ts`                                 | The games module's adapter: the pad, F2 and F4, what is kept, Look up again, and a game listed by its file for a share link.     |
| `ui/retro/lookup.tsx`                           | Look up again, in ⋮ on a game's page, for the administrator.                                                                     |
| `ui/retro/retropad.ts`                          | The RetroPad: its colours, each console's buttons by their names, a three-button Mega Drive game.                                |
| `ui/retro/pad.tsx`                              | The RetroPad drawn with the player's keys, to look at in the header and to change in the Keys dialog.                            |
| `ui/retro/keys.ts`                              | The player's keys: RetroArch's, else theirs from `~/.games/retro/keys.json`.                                                     |
| `ui/retro/engine.ts`                            | Starts a game in the engine worker: its file, out of its archive, and the player's saves.                                        |
| `ui/retro/engine-worker.ts`                     | The engine worker: loads the core and the game, runs its frames on time, keeps its saves.                                        |
| `ui/retro/sound.ts`                             | The core's sound in the worker, resampled to the page's rate and kept in step with the game.                                     |
| `ui/retro/start.ts`                             | What the page and the worker share: the worker's start message, its keys, the gamepads.                                          |
| `ui/retro/net.ts`                               | Playing together in the worker: the host's console handed over, and each frame run once both players' buttons are in.            |
| `test/net.test.ts`                              | Two players' ends of a game played together, over a stand-in for the relay.                                                      |
| `test/rdb.test.ts`                              | A database read by CRC32, and the bare ROM of a file with a header.                                                              |
| `test/catalog.test.ts`                          | A game's tags, from its GoodTools file name or its No-Intro name.                                                                |
| `ui/retro/input.ts`                             | The keyboard's and the gamepads' buttons, as libretro's joypad's.                                                                |
| `ui/pages/game.tsx`                             | The route `/games/retro/:game`, the games module's page with this module's adapter.                                              |
| `assets/<core>.js`, `.wasm`                     | The built cores, committed, since a module is installed as its repository stands. `assets/cores-build.txt` says what built them. |
| `engine/`                                       | The frontend and the build: `Containerfile`, `build.sh`, `archive.sh`.                                                           |
| `scripts/build-engine.sh`                       | Rebuilds the cores in `assets/`.                                                                                                 |
| `deno.jsonc`                                    | Generated from `mod.json` by core's `deno task sync:modules`, for type-checking in a core checkout.                              |

## Building the cores

Needs only docker with buildx, or podman; nothing is installed on the host.

    scripts/build-engine.sh

It builds `engine/Containerfile` and exports the result into `assets/` with the
local exporter. Each core is fetched at the commit the Containerfile pins, built
by its own Makefile for Emscripten with its own libretro-common, and linked with
`engine/frontend.c` into an ES module for a worker (`-sENVIRONMENT=worker`), with
no `main` to run and nothing of the DOM: the page's engine worker and
`retro-cover`'s worker both load it.

## Developing

Mount the checkout read-only in EiN's container as `/modules-dev/retro` and set
`DEV_MODULES_PATH=/modules-dev`; EiN sets the module up when it starts, and it
runs instead of an installed one. The folder must be called `retro`, the
module's name. The games module has to be there too. After a change under
`ui/`, run `ui-build retro` in EiN's terminal and reload the browser; after a
change to `mod.json`, `mod setup retro`.

## Licence

This module's own code is MIT: see `LICENSE`. The cores in `assets/` are each
under their own licence, in the source the build fetches:

- FCEUmm: GPL-2.0-or-later, so `assets/fceumm.wasm`, which links the frontend
  with it, is too.
- Snes9x: the Snes9x licence, which allows its use and its distribution only
  free of charge.
- Genesis Plus GX: its own licence, which allows its use and its distribution
  only free of charge.

`assets/<core>.js` is Emscripten's runtime, under the MIT licence. The module
ships no games: the games are their makers' and their owners', and a player
plays the copies they own. NES and Super NES are trademarks of Nintendo, Mega
Drive and Master System of Sega.
