import type { KeptFiles } from '@games/adapter';
import { PAD } from './input.ts';

/**
 * The keys the first player's joypad is played with: a `KeyboardEvent.code` for each of libretro's
 * joypad buttons. RetroArch's are everyone's to begin with; a player who changes them keeps theirs
 * among their kept files, in `~/.retro/keys.json`, by the buttons' names (`{ "a": "KeyX", … }`), one
 * mapping for every console and every game they play.
 */

/** A joypad button's name, as `PAD` and the keys' file call it, lower case there. */
export type Button = keyof typeof PAD;

/** The key of each button. */
export type Keys = Record<Button, string>;

/** RetroArch's keys for the first player. */
export const DEFAULT_KEYS: Keys = {
  UP: 'ArrowUp',
  DOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
  B: 'KeyZ',
  A: 'KeyX',
  Y: 'KeyA',
  X: 'KeyS',
  L: 'KeyQ',
  R: 'KeyW',
  START: 'Enter',
  SELECT: 'ShiftRight',
};

/** The keys that are never a button's: those saving and loading the machine, fullscreen, and Escape, which lets go of a change. */
export const RESERVED = new Set(['F2', 'F4', 'F11', 'Escape']);

/** The file the player's keys are kept in among their kept files, once for every game (the adapter's `kept.shared`). */
export const KEYS_FILE = 'keys.json';

/** The player's keys in `text`, their keys file: theirs over RetroArch's, a button their file leaves out keeping its own. */
export function keysOf(text: string | null | undefined): Keys {
  const keys = { ...DEFAULT_KEYS };
  let saved: Record<string, unknown> = {};
  try {
    saved = text ? JSON.parse(text) : {};
  } catch {
    // A file that is not JSON has no keys of the player's.
  }
  for (const button of Object.keys(keys) as Button[]) {
    const code = saved[button.toLowerCase()];
    if (typeof code === 'string' && !RESERVED.has(code)) keys[button] = code;
  }
  return keys;
}

/** The player's keys among `kept`. */
export const keysIn = (kept: KeptFiles): Keys => keysOf(kept.text(KEYS_FILE));

/** Keep `keys` as the player's keys among `kept`, from now on in the game running too; nothing while the files are read. */
function keepKeys(kept: KeptFiles, keys: Keys): void {
  if (!kept.read) return;
  kept.write(KEYS_FILE, JSON.stringify(Object.fromEntries(Object.entries(keys).map(([button, code]) => [button.toLowerCase(), code])), null, 2) + '\n');
}

/** Give `button` the key `code`. A button that had that key takes `button`'s old one, so no key is two buttons and no button is left without. */
export function bindKey(kept: KeptFiles, button: Button, code: string): void {
  const next = keysIn(kept);
  const other = (Object.keys(next) as Button[]).find((each) => each !== button && next[each] === code);
  if (other) next[other] = next[button];
  next[button] = code;
  keepKeys(kept, next);
}

/** Back to RetroArch's keys. */
export const resetKeys = (kept: KeptFiles): void => keepKeys(kept, DEFAULT_KEYS);

/** The joypad button a `KeyboardEvent.code` presses with `keys`, by libretro's number; undefined for a key that is none. */
export function padButton(keys: Keys, code: string): number | undefined {
  const button = (Object.keys(keys) as Button[]).find((each) => keys[each] === code);
  return button && PAD[button];
}

/** A key's name short enough for a button: `X` for `KeyX`, `↑` for `ArrowUp`, `⏎` for Enter. */
export function keyLabel(code: string): string {
  const named: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: '⏎',
    NumpadEnter: '⏎',
    Space: '␣',
    ShiftLeft: '⇧',
    ShiftRight: '⇧',
    ControlLeft: 'Ctrl',
    ControlRight: 'Ctrl',
    AltLeft: 'Alt',
    AltRight: 'Alt',
    Backspace: '⌫',
    Tab: '⇥',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
  };
  return named[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'N').slice(0, 4);
}

/** A key's name in full, for the button's tooltip: `right Shift` for `ShiftRight`. */
export function keyName(code: string): string {
  const side = /^(.+)(Left|Right)$/.exec(code);
  if (side && !code.startsWith('Arrow')) return `${side[2].toLowerCase()} ${side[1] === 'Control' ? 'Ctrl' : side[1]}`;
  if (code.startsWith('Arrow')) return `${code.slice(5).toLowerCase()} arrow`;
  return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'numpad ');
}
