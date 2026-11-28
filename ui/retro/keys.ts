import { homePath } from '@ein/paths';
import { fileUrl, shq } from '@ein/ui/lib';
import { currentUser, execCommand } from '@ein/ui/signals';
import { useSyncExternalStore } from 'react';
import { PAD } from './input.ts';

/**
 * The keys the first player's joypad is played with: a `KeyboardEvent.code` for each of libretro's
 * joypad buttons. RetroArch's are everyone's to begin with; a player who changes them keeps theirs
 * in `~/.retro/keys.json`, by the buttons' names (`{ "a": "KeyX", … }`), for every game they play.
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

let keys: Keys = DEFAULT_KEYS;
let loading: Promise<Keys> | undefined;
const listeners = new Set<() => void>();

const set = (next: Keys) => {
  keys = next;
  listeners.forEach((listener) => listener());
};

/** Where the signed-in player keeps their keys. */
const keysPath = (): string | undefined => {
  const username = currentUser.value?.username;
  return username ? `${homePath(username)}/.retro/keys.json` : undefined;
};

/** Read the player's keys, once a page: theirs over RetroArch's, a button their file leaves out keeping its own. */
export function loadKeys(): Promise<Keys> {
  loading ??= (async () => {
    const path = keysPath();
    const response = path ? await fetch(fileUrl(path)).catch(() => undefined) : undefined;
    if (!response?.ok) return keys;
    const saved = await response.json().catch(() => ({})) as Record<string, unknown>;
    const next = { ...DEFAULT_KEYS };
    for (const button of Object.keys(next) as Button[]) {
      const code = saved[button.toLowerCase()];
      if (typeof code === 'string' && !RESERVED.has(code)) next[button] = code;
    }
    set(next);
    return next;
  })();
  return loading;
}

/** Keep `next` as the player's keys, from now on in the game running too. */
async function saveKeys(next: Keys): Promise<void> {
  set(next);
  const path = keysPath();
  if (!path) return;
  const body = JSON.stringify(Object.fromEntries(Object.entries(next).map(([button, code]) => [button.toLowerCase(), code])), null, 2) + '\n';
  await execCommand(`mkdir -p ${shq(path.slice(0, path.lastIndexOf('/')))}`);
  const response = await fetch(fileUrl(path), { method: 'PUT', body });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${response.statusText}`);
}

/** Give `button` the key `code`. A button that had that key takes `button`'s old one, so no key is two buttons and no button is left without. */
export function bindKey(button: Button, code: string): Promise<void> {
  const next = { ...keys };
  const other = (Object.keys(next) as Button[]).find((each) => each !== button && next[each] === code);
  if (other) next[other] = next[button];
  next[button] = code;
  return saveKeys(next);
}

/** Back to RetroArch's keys. */
export const resetKeys = (): Promise<void> => saveKeys(DEFAULT_KEYS);

/** The joypad button a `KeyboardEvent.code` presses, by libretro's number; undefined for a key that is none. */
export function padButton(code: string): number | undefined {
  const button = (Object.keys(keys) as Button[]).find((each) => keys[each] === code);
  return button && PAD[button];
}

/** The player's keys now. */
export const currentKeys = (): Keys => keys;

/** The player's keys, rendering again as they change. */
export const useKeys = (): Keys => useSyncExternalStore((listener) => (listeners.add(listener), () => listeners.delete(listener)), () => keys);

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
