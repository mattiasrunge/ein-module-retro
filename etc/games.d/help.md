Drop a console's folder of games, or the games' files alone: each file is one
game, zipped or not. A RetroPie's `roms` folders can be copied across as they
are.

#### A folder per console

```text
nes/                      .nes .fds .unf .unif .zip
├── Super Mario Bros. (W).nes
└── Zelda.zip
snes/                     .sfc .smc .fig .swc .zip
└── Super Mario All-Stars (U).sfc
megadrive/                .md .gen .smd .bin .zip
└── Sonic The Hedgehog 2 (W) (REV01).md
mastersystem/             .sms .zip
└── Alex Kidd in Miracle World (UE).sms
```

`famicom/` and `fds/` count as `nes/`, `sfc/` and `superfamicom/` as `snes/`,
`genesis/` as `megadrive/`. A file dropped alone is known by its extension, a
`.bin` by its Mega Drive header.

#### Titles and pictures

```text
snes/
├── gamelist.xml          optional, from RetroPie's scraper or Skraper
└── images/               optional
    └── Super Mario All-Stars (U).png
```

- Without `gamelist.xml` a game is named after its file, without its tags: `(U)`
  USA, `(W)` World, `(REV01)` Rev 1
- A game `gamelist.xml` says is for one player (`<players>1</players>`) is not
  hosted for two to play together
- Without a picture, the game's own title screen is taken as it is uploaded
- RetroPie's scraper keeps its pictures in
  `~/.emulationstation/downloaded_images/<console>/`: copy that as `images/`

Several games uploaded at once are shown only if you say so; the filter finds
them either way, and the pin on a card keeps it on the page.
