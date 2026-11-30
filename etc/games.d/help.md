Drop the games' files, zipped or not, or a console's folder of them: each file
becomes a game of its own, named after the file. A RetroPie's `roms` folders can
be dropped as they are.

#### The files

```text
Super Mario Bros. (W).nes                 .nes .fds .unf .unif
Super Mario All-Stars (U).sfc             .sfc .smc .fig .swc
Sonic The Hedgehog 2 (W) (REV01).md       .md .gen .smd, a .bin by its header
Alex Kidd in Miracle World (UE).sms       .sms
Zelda.zip                                 a ZIP archive with one of those in it
```

A file is known by its extension, a `.bin` by its Mega Drive header, a ZIP
archive by the game in it. A folder named after a console (`nes/`, `famicom/`,
`fds/`, `snes/`, `sfc/`, `superfamicom/`, `megadrive/`, `genesis/`,
`mastersystem/`) gives a game for each such file at its top; what else is in it,
a scraper's `gamelist.xml` or pictures, is left out.

#### Titles and pictures

- A game is looked up by its checksum in libretro's database as it is added,
  and called by the name the database knows it by, without its tags; one the
  database does not know is called after its file: `(U)` USA, `(W)` World,
  `(REV01)` Rev 1
- A game the database says is for one player is not hosted for two to play
  together
- A game the database knows gets its box art as its picture; one it does not
  gets its own title screen
