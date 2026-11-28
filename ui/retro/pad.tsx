import { Box, Group, Text, UnstyledButton } from '@mantine/core';
import type { KeptFiles } from '@games/adapter';
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useEffect, useState } from 'react';
import type { Game } from '../../lib/api.ts';
import { bindKey, type Button, DEFAULT_KEYS, keyLabel, keyName, keysIn, RESERVED, resetKeys } from './keys.ts';
import { buttonsOf, FACE_COLORS } from './retropad.ts';

/**
 * The RetroPad (`retropad.ts`), the same for every console, drawn with the player's key on each of
 * its buttons: a click on a button and then a key gives the button that key (`bindKey`). Each button
 * is named as the game's console names it, a Mega Drive's C on the RetroPad's A and a Master
 * System's 1 on its B, and one the console's pad does not have is drawn dim, without a key.
 */

/**
 * A button as a console's pad draws it: the joypad's button it is, its own name, where it is in the
 * drawing, and on which side of a round button its name goes, below and to the right unless `side`.
 */
type Drawn = { button: Button; name: string; shape: Shape; side?: 'above' | 'below' | 'left' | 'right' };

/** A round button at `x`,`y`; a pill turned `angle` degrees; a rectangle, as shoulders and the d-pad's arms are; `fill` the button's colour, `ink` its label's. */
type Shape =
  | { kind: 'round'; x: number; y: number; r: number; fill: string; ink: string }
  | { kind: 'pill'; x: number; y: number; w: number; h: number; angle: number; fill: string; ink: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; fill: string; ink: string };

/** The pad: its body under the buttons, and its buttons. */
type Pad = { body: ReactNode; buttons: Drawn[] };

const VIEW = { width: 320, height: 124 };

/** The d-pad's four arms around `x`,`y`, each a button of its own, and the hub they meet at. */
function dpad(x: number, y: number, fill: string): { hub: ReactNode; arms: Drawn[] } {
  const w = 22;
  const arm = 23;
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
const pill = (x: number, y: number, fill: string): Shape => ({ kind: 'pill', x, y, w: 38, h: 17, angle: -25, fill, ink: '#fff' });
const rect = (x: number, y: number, w: number, h: number, rx: number, fill: string): Shape => ({ kind: 'rect', x, y, w, h, rx, fill, ink: '#fff' });

/** The RetroPad, drawn as the Super NES pad it was made after, in greys: its face buttons in their colours (`FACE_COLORS`), the shoulders on its top. */
function retropad(): Pad {
  const { hub, arms } = dpad(72, 70, '#2b2b30');
  const face = (button: Button, x: number, y: number, side: Drawn['side']): Drawn => {
    const { fill, ink } = FACE_COLORS[button]!;
    return { button, name: button, shape: round(x, y, 15, fill, ink), side };
  };
  return {
    body: (
      <>
        <rect x={16} y={18} width={288} height={104} rx={52} fill='#cfd0d8' stroke='#9a9ba6' strokeWidth={1.5} />
        <circle cx={72} cy={70} r={44} fill='#bfc0c9' />
        <circle cx={248} cy={70} r={46} fill='#b4b5bf' />
        {hub}
      </>
    ),
    buttons: [
      { button: 'L', name: 'L', shape: rect(40, 2, 72, 20, 9, '#8a8b96') },
      { button: 'R', name: 'R', shape: rect(208, 2, 72, 20, 9, '#8a8b96') },
      ...arms,
      { button: 'SELECT', name: 'Select', shape: pill(141, 76, '#6c6d78') },
      { button: 'START', name: 'Start', shape: pill(180, 76, '#6c6d78') },
      face('X', 248, 44, 'right'),
      face('Y', 222, 70, 'below'),
      face('A', 274, 70, 'right'),
      face('B', 248, 96, 'below'),
    ],
  };
}

/**
 * Where a button's name goes: on the `side` of a round button it is drawn on, else below and right
 * of a big one and over a small one; under a pill or a rectangle, beside a shoulder on its outer
 * side; none on the d-pad's arms.
 */
function nameAt({ shape, button, side }: Drawn): { x: number; y: number; anchor: 'start' | 'middle' | 'end' } | undefined {
  if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(button)) return undefined;
  if (shape.kind === 'round') {
    const { x, y, r } = shape;
    if (side === 'above' || (!side && r <= 12)) return { x, y: y - r - 3, anchor: 'middle' };
    if (side === 'below') return { x, y: y + r + 10, anchor: 'middle' };
    if (side === 'left') return { x: x - r - 3, y: y + 3, anchor: 'end' };
    if (side === 'right') return { x: x + r + 3, y: y + 3, anchor: 'start' };
    return { x: x + r + 2, y: y + r + 1, anchor: 'start' };
  }
  if (shape.kind === 'pill') return { x: shape.x, y: shape.y + 22, anchor: 'middle' };
  if (shape.y < 10) {
    return shape.x < VIEW.width / 2
      ? { x: shape.x - 4, y: shape.y + shape.h / 2 + 3, anchor: 'end' }
      : { x: shape.x + shape.w + 4, y: shape.y + shape.h / 2 + 3, anchor: 'start' };
  }
  return { x: shape.x + shape.w / 2, y: shape.y + shape.h + 11, anchor: 'middle' };
}

/**
 * One button: its shape, the key on it, its name beside it; lit while it waits for its new key.
 * Without `onPick` it only shows its key. One the console does not have (`absent`) is drawn dim,
 * with neither key nor name.
 */
function PadButton({ drawn, code, waiting, absent, onPick }: { drawn: Drawn; code: string; waiting: boolean; absent: boolean; onPick?(): void }) {
  const { shape, button, name } = drawn;
  if (absent) return <AbsentButton shape={shape} />;
  const label = waiting ? '?' : keyLabel(code);
  const ring = waiting ? 'var(--mantine-primary-color-filled)' : 'transparent';
  const centre = shape.kind === 'rect' ? { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 } : { x: shape.x, y: shape.y };
  const small = shape.kind !== 'round' && Math.min(shape.w, shape.h) < 18;
  // Arrows and symbols draw smaller than letters at a size, so they get a little more.
  const glyph = /^[^\p{L}\p{N}]$/u.test(label);
  const size = label.length > 2 ? 8 : label.length > 1 ? 10 : small ? (glyph ? 13 : 10) : glyph ? 16 : 13;
  const turn = shape.kind === 'pill' ? `rotate(${shape.angle} ${shape.x} ${shape.y})` : undefined;
  const at = nameAt(drawn);
  const picks = onPick
    ? {
      role: 'button',
      tabIndex: 0,
      style: { cursor: 'pointer', outline: 'none' },
      onClick: onPick,
      onKeyDown: (event: ReactKeyboardEvent<SVGGElement>) => {
        if (!waiting && (event.code === 'Enter' || event.code === 'Space')) {
          event.preventDefault();
          onPick();
        }
      },
    }
    : {};
  return (
    <g data-retro-pad-button={button} aria-label={`${name}: ${keyName(code)}`} {...picks}>
      <title>{onPick ? `${name}: ${keyName(code)}, click to change` : `${name}: ${keyName(code)}`}</title>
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
        <text
          x={at.x}
          y={at.y}
          textAnchor={at.anchor}
          fontSize={9}
          fontWeight={700}
          fill='#c4c4d0'
          style={{ pointerEvents: 'none', letterSpacing: 0.4, paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.55)', strokeWidth: 2.5 }}
        >
          {name.toUpperCase()}
        </text>
      )}
    </g>
  );
}

/** A button the console's pad does not have: its shape alone, faint. */
function AbsentButton({ shape }: { shape: Shape }) {
  const turn = shape.kind === 'pill' ? `rotate(${shape.angle} ${shape.x} ${shape.y})` : undefined;
  return (
    <g opacity={0.22} style={{ pointerEvents: 'none' }}>
      {shape.kind === 'round' && <circle cx={shape.x} cy={shape.y} r={shape.r} fill={shape.fill} />}
      {shape.kind === 'pill' && (
        <rect x={shape.x - shape.w / 2} y={shape.y - shape.h / 2} width={shape.w} height={shape.h} rx={shape.h / 2} transform={turn} fill={shape.fill} />
      )}
      {shape.kind === 'rect' && <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.rx} fill={shape.fill} />}
    </g>
  );
}

/**
 * The RetroPad of `game` with the player's keys on it, its buttons named as the game's console names them. An `editable` one has under it what a
 * click does: the line says which key a waiting button is to get, and Reset goes back to RetroArch's
 * keys once any differ. While a button waits the next key is its own, kept from the game and the
 * page; Escape lets go.
 */
export function KeyPad({ game, editable, kept }: { game: Game; editable: boolean; kept: KeptFiles }) {
  const keys = keysIn(kept);
  const [waiting, setWaiting] = useState<Drawn>();
  const named = buttonsOf(game);
  const pad = named && retropad();

  useEffect(() => {
    if (!waiting) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') return setWaiting(undefined);
      if (RESERVED.has(event.code)) return;
      setWaiting(undefined);
      bindKey(kept, waiting.button, event.code);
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
  }, [waiting, kept]);

  if (!pad) return null;
  const changed = (Object.keys(DEFAULT_KEYS) as Button[]).some((button) => keys[button] !== DEFAULT_KEYS[button]);
  return (
    <Box data-retro-pad style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <style>
        {'[data-retro-pad-button][role=button]:hover .retro-pad-shape, [data-retro-pad-button][role=button]:focus-visible .retro-pad-shape { filter: brightness(1.35); }'}
      </style>
      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} width='100%' style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))' }}>
        {pad.body}
        {pad.buttons.map((drawn) => {
          const name = named[drawn.button];
          const own = name === undefined ? drawn : { ...drawn, name };
          return (
            <PadButton
              key={drawn.button}
              drawn={own}
              code={keys[drawn.button]}
              waiting={waiting?.button === drawn.button}
              absent={name === undefined}
              onPick={editable && name !== undefined ? () => setWaiting(own) : undefined}
            />
          );
        })}
      </svg>
      {editable && (
        <Group gap={8} wrap='nowrap' justify='center' style={{ minHeight: 18 }}>
          <Text
            size='xs'
            c={waiting ? 'white' : 'gray.3'}
            fw={waiting ? 600 : undefined}
            style={{ whiteSpace: 'nowrap', textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
            data-retro-pad-hint
          >
            {waiting ? `Press the key for ${waiting.name}. Escape keeps ${keyName(keys[waiting.button])}.` : 'Click a button to change its key'}
          </Text>
          {changed && !waiting && (
            <UnstyledButton onClick={() => resetKeys(kept)} data-retro-pad-reset>
              <Text size='xs' c='blue.3' td='underline'>Reset</Text>
            </UnstyledButton>
          )}
        </Group>
      )}
    </Box>
  );
}
