import { Box, Group, Text, UnstyledButton } from '@mantine/core';
import { notify } from '@ein/ui/signals';
import { type ReactNode, useEffect, useState } from 'react';
import { bindKey, type Button, DEFAULT_KEYS, keyLabel, keyName, loadKeys, RESERVED, resetKeys, useKeys } from './keys.ts';

/**
 * The console's controller, drawn with the player's key on each of its buttons: a click on a button
 * and then a key gives the button that key (`bindKey`). Each console's pad has the buttons its games
 * know, named as the console names them; the cores take libretro's joypad, so a Mega Drive's C is
 * the joypad's A and a Master System's 1 its B.
 */

/** A button as a console's pad draws it: the joypad's button it is, its own name, and where it is in the drawing. */
type Drawn = { button: Button; name: string; shape: Shape };

/** A round button at `x`,`y`; a pill turned `angle` degrees; a rectangle, as shoulders and the d-pad's arms are; `fill` the button's colour, `ink` its label's. */
type Shape =
  | { kind: 'round'; x: number; y: number; r: number; fill: string; ink: string }
  | { kind: 'pill'; x: number; y: number; w: number; h: number; angle: number; fill: string; ink: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; fill: string; ink: string };

/** A console's pad: its body under the buttons, and its buttons. */
type Pad = { body: ReactNode; buttons: Drawn[] };

const VIEW = { width: 320, height: 140 };

/** The d-pad's four arms around `x`,`y`, each a button of its own, and the hub they meet at. */
function dpad(x: number, y: number, fill: string): { hub: ReactNode; arms: Drawn[] } {
  const w = 18;
  const arm = 20;
  const half = w / 2;
  const rect = (rx: number, ry: number, rw: number, rh: number): Shape => ({ kind: 'rect', x: rx, y: ry, w: rw, h: rh, rx: 3, fill, ink: '#fff' });
  return {
    hub: <rect x={x - half} y={y - half} width={w} height={w} fill={fill} />,
    arms: [
      { button: 'UP', name: 'Up', shape: rect(x - half, y - half - arm, w, arm) },
      { button: 'DOWN', name: 'Down', shape: rect(x - half, y + half, w, arm) },
      { button: 'LEFT', name: 'Left', shape: rect(x - half - arm, y - half, arm, w) },
      { button: 'RIGHT', name: 'Right', shape: rect(x + half, y - half, arm, w) },
    ],
  };
}

const round = (x: number, y: number, r: number, fill: string, ink = '#fff'): Shape => ({ kind: 'round', x, y, r, fill, ink });
const pill = (x: number, y: number, fill: string): Shape => ({ kind: 'pill', x, y, w: 30, h: 13, angle: -25, fill, ink: '#fff' });
const rect = (x: number, y: number, w: number, h: number, rx: number, fill: string): Shape => ({ kind: 'rect', x, y, w, h, rx, fill, ink: '#fff' });

/** The Super NES's pad: the Super Famicom's four colours, the shoulders on its top. */
function snes(): Pad {
  const { hub, arms } = dpad(75, 80, '#2b2b30');
  return {
    body: (
      <>
        <rect x={20} y={26} width={280} height={108} rx={54} fill='#cfd0d8' stroke='#9a9ba6' strokeWidth={1.5} />
        <circle cx={75} cy={80} r={40} fill='#bfc0c9' />
        <circle cx={245} cy={80} r={44} fill='#a9a3c2' />
        {hub}
      </>
    ),
    buttons: [
      { button: 'L', name: 'L', shape: rect(38, 8, 70, 20, 9, '#9a9ba6') },
      { button: 'R', name: 'R', shape: rect(212, 8, 70, 20, 9, '#9a9ba6') },
      ...arms,
      { button: 'SELECT', name: 'Select', shape: pill(143, 84, '#6c6d78') },
      { button: 'START', name: 'Start', shape: pill(179, 84, '#6c6d78') },
      { button: 'X', name: 'X', shape: round(245, 55, 14, '#3f5fb5') },
      { button: 'Y', name: 'Y', shape: round(220, 80, 14, '#2f8f4e') },
      { button: 'A', name: 'A', shape: round(270, 80, 14, '#c8342e') },
      { button: 'B', name: 'B', shape: round(245, 105, 14, '#e0b31f', '#222') },
    ],
  };
}

/** The NES's pad: a grey box, its black face, B and A in red. */
function nes(): Pad {
  const { hub, arms } = dpad(80, 84, '#1d1d20');
  return {
    body: (
      <>
        <rect x={20} y={30} width={280} height={100} rx={6} fill='#d6d6d6' stroke='#9c9c9c' strokeWidth={1.5} />
        <rect x={32} y={46} width={256} height={72} rx={4} fill='#1d1d20' />
        <circle cx={80} cy={84} r={34} fill='#2a2a2e' />
        {hub}
      </>
    ),
    buttons: [
      ...arms,
      { button: 'SELECT', name: 'Select', shape: rect(132, 90, 26, 11, 5, '#5c5c62') },
      { button: 'START', name: 'Start', shape: rect(166, 90, 26, 11, 5, '#5c5c62') },
      { button: 'B', name: 'B', shape: round(226, 88, 15, '#c8342e') },
      { button: 'A', name: 'A', shape: round(266, 88, 15, '#c8342e') },
    ],
  };
}

/** The Mega Drive's six-button pad: A, B and C under X, Y and Z, and Mode on its shoulder. */
function megadrive(): Pad {
  const { hub, arms } = dpad(80, 82, '#3a3a40');
  return {
    body: (
      <>
        <path d='M 40 40 Q 160 18 280 40 Q 312 80 280 122 Q 160 140 40 122 Q 8 80 40 40 Z' fill='#1f1f23' stroke='#44444c' strokeWidth={1.5} />
        <circle cx={80} cy={82} r={36} fill='#2c2c32' />
        {hub}
      </>
    ),
    buttons: [
      ...arms,
      { button: 'SELECT', name: 'Mode', shape: rect(238, 14, 40, 14, 6, '#3a3a40') },
      { button: 'START', name: 'Start', shape: rect(146, 60, 30, 12, 6, '#3a3a40') },
      { button: 'L', name: 'X', shape: round(212, 64, 10, '#3a3a40') },
      { button: 'X', name: 'Y', shape: round(238, 58, 10, '#3a3a40') },
      { button: 'R', name: 'Z', shape: round(264, 52, 10, '#3a3a40') },
      { button: 'Y', name: 'A', shape: round(206, 96, 14, '#2c2c32') },
      { button: 'B', name: 'B', shape: round(237, 89, 14, '#2c2c32') },
      { button: 'A', name: 'C', shape: round(268, 82, 14, '#2c2c32') },
    ],
  };
}

/** The Master System's pad: buttons 1 and 2; its Pause is the console's, which Start presses. */
function mastersystem(): Pad {
  const { hub, arms } = dpad(84, 82, '#2a2a2e');
  return {
    body: (
      <>
        <rect x={20} y={32} width={280} height={96} rx={10} fill='#16161a' stroke='#3c3c44' strokeWidth={1.5} />
        <circle cx={84} cy={82} r={36} fill='#202024' />
        {hub}
      </>
    ),
    buttons: [
      ...arms,
      { button: 'START', name: 'Pause', shape: rect(146, 96, 30, 12, 3, '#3a3a40') },
      { button: 'B', name: '1', shape: round(226, 84, 15, '#2a2a2e') },
      { button: 'A', name: '2', shape: round(266, 84, 15, '#2a2a2e') },
    ],
  };
}

const PADS: Record<string, () => Pad> = { snes, nes, megadrive, mastersystem };

/** Whether `family`, a console's id, has a pad drawn here. */
export const hasPad = (family: string): boolean => family in PADS;

/** Where a button's name goes: beside a round button, under a pill or a rectangle, above a shoulder; none on the d-pad's arms. */
function nameAt(shape: Shape, button: Button): { x: number; y: number; anchor: 'start' | 'middle' } | undefined {
  if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(button)) return undefined;
  if (shape.kind === 'round') return { x: shape.x + shape.r + 3, y: shape.y + shape.r + 2, anchor: 'start' };
  if (shape.kind === 'pill') return { x: shape.x, y: shape.y + 18, anchor: 'middle' };
  return { x: shape.x + shape.w / 2, y: shape.y < 30 ? shape.y - 2 : shape.y + shape.h + 9, anchor: 'middle' };
}

/** One button: its shape, the key on it, its name beside it; lit while it waits for its new key. */
function PadButton({ drawn, code, waiting, onPick }: { drawn: Drawn; code: string; waiting: boolean; onPick(): void }) {
  const { shape, button, name } = drawn;
  const label = waiting ? '?' : keyLabel(code);
  const ring = waiting ? 'var(--mantine-primary-color-filled)' : 'transparent';
  const centre = shape.kind === 'rect' ? { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 } : { x: shape.x, y: shape.y };
  const size = label.length > 2 ? 7 : label.length > 1 ? 9 : 11;
  const turn = shape.kind === 'pill' ? `rotate(${shape.angle} ${shape.x} ${shape.y})` : undefined;
  const at = nameAt(shape, button);
  return (
    <g
      role='button'
      tabIndex={0}
      aria-label={`${name}: ${keyName(code)}. Click to change.`}
      data-retro-pad-button={button}
      style={{ cursor: 'pointer', outline: 'none' }}
      onClick={onPick}
      onKeyDown={(event) => {
        if (!waiting && (event.code === 'Enter' || event.code === 'Space')) {
          event.preventDefault();
          onPick();
        }
      }}
    >
      <title>{`${name}: ${keyName(code)}, click to change`}</title>
      {shape.kind === 'round' && <circle className='retro-pad-shape' cx={shape.x} cy={shape.y} r={shape.r} fill={shape.fill} stroke={ring} strokeWidth={3} />}
      {shape.kind === 'pill' && (
        <rect
          className='retro-pad-shape'
          x={shape.x - shape.w / 2}
          y={shape.y - shape.h / 2}
          width={shape.w}
          height={shape.h}
          rx={shape.h / 2}
          transform={turn}
          fill={shape.fill}
          stroke={ring}
          strokeWidth={3}
        />
      )}
      {shape.kind === 'rect' && (
        <rect className='retro-pad-shape' x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} fill={shape.fill} stroke={ring} strokeWidth={3} />
      )}
      <text
        x={centre.x}
        y={centre.y}
        dy='0.36em'
        textAnchor='middle'
        fontSize={size}
        fontWeight={700}
        fill={shape.ink}
        transform={turn}
        style={{ pointerEvents: 'none', fontFamily: 'var(--mantine-font-family-monospace)' }}
      >
        {label}
      </text>
      {at && (
        <text x={at.x} y={at.y} textAnchor={at.anchor} fontSize={7} fontWeight={600} fill='#8a8a96' style={{ pointerEvents: 'none', letterSpacing: 0.4 }}>
          {name.toUpperCase()}
        </text>
      )}
    </g>
  );
}

/** A notice of what failed and why, for a `.catch`. */
const failed = (what: string) => (error: unknown) => notify({ message: `${what}: ${error instanceof Error ? error.message : String(error)}`, color: 'red' });

/**
 * The pad of the console `family`, the player's keys on it, and under it what a click does: the line
 * says which key a waiting button is to get, and Reset goes back to RetroArch's keys once any differ.
 * While a button waits the next key is its own, kept from the game and the page; Escape lets go.
 */
export function KeyPad({ family }: { family: string }) {
  const keys = useKeys();
  const [waiting, setWaiting] = useState<Drawn>();
  const pad = PADS[family]?.();

  useEffect(() => void loadKeys(), []);

  useEffect(() => {
    if (!waiting) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') return setWaiting(undefined);
      if (RESERVED.has(event.code)) return;
      setWaiting(undefined);
      bindKey(waiting.button, event.code).catch(failed('The key was not kept'));
    };
    const onDown = (event: MouseEvent) => {
      if (!(event.target as Element).closest?.('[data-retro-pad-button]')) setWaiting(undefined);
    };
    globalThis.addEventListener('keydown', onKey, { capture: true });
    globalThis.addEventListener('mousedown', onDown, { capture: true });
    return () => {
      globalThis.removeEventListener('keydown', onKey, { capture: true });
      globalThis.removeEventListener('mousedown', onDown, { capture: true });
    };
  }, [waiting]);

  if (!pad) return null;
  const changed = (Object.keys(DEFAULT_KEYS) as Button[]).some((button) => keys[button] !== DEFAULT_KEYS[button]);
  return (
    <Box data-retro-pad style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <style>{'[data-retro-pad-button]:hover .retro-pad-shape, [data-retro-pad-button]:focus-visible .retro-pad-shape { filter: brightness(1.35); }'}</style>
      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} width='100%' style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))' }}>
        {pad.body}
        {pad.buttons.map((drawn) => (
          <PadButton
            key={drawn.button}
            drawn={drawn}
            code={keys[drawn.button]}
            waiting={waiting?.button === drawn.button}
            onPick={() => setWaiting(drawn)}
          />
        ))}
      </svg>
      <Group gap={8} wrap='nowrap' justify='center' style={{ minHeight: 18 }}>
        <Text size='xs' c={waiting ? 'white' : 'gray.4'} fw={waiting ? 600 : undefined} ta='center' data-retro-pad-hint>
          {waiting ? `Press the key for ${waiting.name}. Escape keeps ${keyName(keys[waiting.button])}.` : 'Click a button to change its key. F2 saves, F4 goes back.'}
        </Text>
        {changed && !waiting && (
          <UnstyledButton onClick={() => resetKeys().catch(failed('The keys were not reset'))} data-retro-pad-reset>
            <Text size='xs' c='blue.3' td='underline'>Reset</Text>
          </UnstyledButton>
        )}
      </Group>
    </Box>
  );
}
