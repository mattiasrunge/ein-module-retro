/**
 * Players' `Netplay` ends over a stand-in for the relay: alone, a frame runs on this player's
 * buttons; as others sit down and ask, the host hands everyone its machine and all run the same
 * frames on both players' buttons, the host's on the first pad and the next player's on the
 * second, while a third watches, sending none and waited for by nobody; each says who plays which
 * pad; a machine that differs from the host's is handed over again; and a player leaving gives
 * their pad to the one watching.
 */
import { assert, assertEquals } from '@std/assert';
import { EngineNetwork, type FromEngine } from '@games/engine';
import { addressNumber, BROADCAST_ADDRESS, type RelayRoster } from '@games/net';
import { type Machine, Netplay } from '../ui/retro/net.ts';

const SEATS: Record<string, string> = { '10.66.0.2': 'anna', '10.66.0.3': 'bo', '10.66.0.4': 'cy' };

/** A console as small as can be: its machine is a number each frame's pads change. */
class Console implements Machine {
  value = 1;
  cartridge = new Uint8Array([0]);
  run(pads: [number, number]): void {
    this.value = (Math.imul(this.value, 31) + pads[0] * 7 + pads[1] * 13) >>> 0;
    this.cartridge[0] = this.value & 255;
  }
  save(): Uint8Array {
    return new Uint8Array(new Uint32Array([this.value]).buffer);
  }
  load(state: Uint8Array): boolean {
    this.value = new DataView(state.buffer, state.byteOffset, 4).getUint32(0, true);
    return true;
  }
  sram(): Uint8Array {
    return this.cartridge;
  }
  setSram(data: Uint8Array): void {
    this.cartridge = data.slice();
  }
}

/** A player: their network, whose datagrams the relay carries, their console, their end, and what it said. */
type Player = { address: string; network: EngineNetwork; console: Console; netplay: Netplay; lines: string[]; status: string[] };

/** Players whose datagrams reach each other at once, as the relay passes them on, to one or to everyone else; `seat` sits the given down, the first the host. */
function relay(...addresses: string[]): { players: Player[]; seat(...seated: string[]): void } {
  const players: Player[] = [];
  const link = (from: string, message: FromEngine) => {
    if (message.type !== 'net-send') return;
    const to = message.ip === addressNumber(BROADCAST_ADDRESS)
      ? players.filter((each) => each.address !== from)
      : players.filter((each) => addressNumber(each.address) === message.ip);
    for (const player of to) player.network.deliver({ ip: addressNumber(from), port: message.from, to: message.to, data: message.data });
  };
  for (const address of addresses) {
    const network = new EngineNetwork((message) => link(address, message), { you: address, host: address, players: [{ address, seat: SEATS[address] }] });
    const console = new Console();
    const lines: string[] = [];
    const status: string[] = [];
    const say = { progress: () => undefined, status: (line: string) => void status.push(line) };
    players.push({ address, network, console, netplay: new Netplay(network, console, 60, (line) => lines.push(line), say), lines, status });
  }
  const seat = (...seated: string[]) => {
    const roster = (you: string): RelayRoster => ({ you, host: seated[0], players: [...seated].sort().map((address) => ({ address, seat: SEATS[address] })) });
    for (const player of players) if (seated.includes(player.address)) player.network.heard(roster(player.address));
  };
  return { players, seat };
}

/** A frame of `who`'s, with `held` their buttons: run when its end answers the pads. */
function frame(who: Player, held: number): [number, number] | undefined {
  const pads = who.netplay.step(held);
  if (!pads) return undefined;
  who.console.run(pads);
  who.netplay.ran();
  return pads;
}

Deno.test('alone, a frame runs on this player’s buttons', () => {
  const { players: [anna] } = relay('10.66.0.2');
  assertEquals(frame(anna, 5), [5, 0]);
  assertEquals(frame(anna, 6), [6, 0]);
});

Deno.test('played together, all run the same frames on both players’ buttons, and one watches', () => {
  const { players: [anna, bo, cy], seat } = relay('10.66.0.2', '10.66.0.3', '10.66.0.4');
  frame(anna, 1);
  seat('10.66.0.2', '10.66.0.3', '10.66.0.4');
  // The host plays on alone until the others' games have started and ask for its machine.
  assertEquals(frame(anna, 3), [3, 0]);
  assertEquals(frame(bo, 0), undefined);
  assertEquals(frame(cy, 0), undefined);
  // The host hands everyone its machine and waits for the second player's buttons; the others land it and play.
  assertEquals(frame(anna, 0), undefined);
  assertEquals(frame(bo, 0), [0, 0]);
  assertEquals(frame(cy, 0), [0, 0]);
  assertEquals(frame(anna, 0), [0, 0]);
  // Each says who plays which pad, as they hear who is in the game.
  assertEquals(anna.status.at(-1), 'Player 1: anna (you) · Player 2: bo · Watching: cy.');
  assertEquals(bo.status.at(-1), 'Player 1: anna · Player 2: bo (you) · Watching: cy.');
  assertEquals(cy.status.at(-1), 'Player 1: anna · Player 2: bo · Watching: cy (you).');
  assertEquals(bo.console.value, anna.console.value);
  assertEquals(cy.console.value, anna.console.value);
  assertEquals([bo.netplay.keeps, cy.netplay.keeps, anna.netplay.keeps], [false, false, true]);
  assertEquals([anna.netplay.loads, bo.netplay.loads, cy.netplay.loads], [true, false, false]);

  const seen: Record<string, [number, number][]> = { anna: [], bo: [], cy: [] };
  for (let at = 0; at < 120; at++) {
    for (const [who, held] of [[anna, at % 3], [bo, 8 + (at % 5)], [cy, 100]] as const) {
      const pads = frame(who, held);
      if (pads) seen[SEATS[who.address]].push(pads);
    }
  }
  assert(seen.anna.length > 100 && seen.cy.length > 100);
  const both = Math.min(seen.anna.length, seen.bo.length, seen.cy.length);
  assertEquals(seen.bo.slice(0, both), seen.anna.slice(0, both));
  assertEquals(seen.cy.slice(0, both), seen.anna.slice(0, both));
  // The host's buttons are the first pad's, the second player's the second's, the watcher's nobody's.
  assert(seen.anna.slice(4).every(([first, second]) => first < 3 && second >= 8 && second < 13), JSON.stringify(seen.anna.slice(0, 8)));
  // The players wait for neither the watcher nor anyone who has not sent their buttons.
  for (let at = 0; at < 30; at++) frame(anna, 0);
  assertEquals(frame(anna, 0), undefined);
});

Deno.test('a machine that differs is handed over again, and a player leaving gives their pad to the one watching', () => {
  const { players: [anna, bo, cy], seat } = relay('10.66.0.2', '10.66.0.3', '10.66.0.4');
  seat('10.66.0.2', '10.66.0.3', '10.66.0.4');
  const round = (times: number) => {
    for (let at = 0; at < times; at++) for (const who of [anna, bo, cy]) frame(who, at & 3);
  };
  round(4);
  cy.console.value ^= 1;
  round(700);
  assertEquals(cy.lines.filter((line) => line.includes('differs')).length, 1, cy.lines.join('\n'));
  assertEquals(bo.lines.filter((line) => line.includes('differs')).length, 0);

  // Bo leaves: Cy plays the second pad, from the host's machine handed over again.
  seat('10.66.0.2', '10.66.0.4');
  round(3);
  assertEquals(cy.status.at(-1), 'Player 1: anna · Player 2: cy (you).');
  assertEquals(cy.lines.filter((line) => line.startsWith("net: playing the host's machine")).length, 3);
  const played: [number, number][] = [];
  for (let at = 0; at < 20; at++) {
    frame(anna, 1);
    const pads = frame(cy, 9);
    if (pads) played.push(pads);
  }
  assert(played.slice(-10).every(([first, second]) => first === 1 && second === 9), JSON.stringify(played));
  // Cy leaves too: Anna plays alone.
  seat('10.66.0.2');
  assertEquals(frame(anna, 4), [4, 0]);
  assertEquals(anna.status.at(-1), 'You are player 1; whoever joins next is player 2.');
});
