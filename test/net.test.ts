/**
 * Two players' `Netplay` over a stand-in for the relay: alone, a frame runs on this player's
 * buttons; as another sits down and asks, the host hands over its machine and both run the same frames on
 * both players' buttons, the host's on the first pad; a frame waits for the other's buttons; machines
 * that differ are handed over again; and the other's going leaves the host alone.
 */
import { assert, assertEquals } from '@std/assert';
import { EngineNetwork, type FromEngine } from '@games/engine';
import { addressNumber, type RelayRoster } from '@games/net';
import { type Machine, Netplay } from '../ui/retro/net.ts';

const HOST = '10.66.0.2';
const GUEST = '10.66.0.3';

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

/** A player: their network, whose datagrams `link` carries, their console and their end. */
type Player = { address: string; network: EngineNetwork; console: Console; netplay: Netplay; lines: string[] };

function player(address: string, link: (from: string, message: FromEngine) => void): Player {
  const network = new EngineNetwork((message) => link(address, message), { you: address, host: address, players: [{ address, seat: address }] });
  const console = new Console();
  const lines: string[] = [];
  return { address, network, console, netplay: new Netplay(network, console, 60, (line) => lines.push(line), () => undefined), lines };
}

/** Two players whose datagrams reach each other at once, as the relay passes them on. */
function pair(): { host: Player; guest: Player; seat(): void; leave(): void } {
  const players = new Map<string, Player>();
  const link = (from: string, message: FromEngine) => {
    if (message.type !== 'net-send') return;
    const to = [...players.values()].find((each) => addressNumber(each.address) === message.ip);
    to?.network.deliver({ ip: addressNumber(from), port: message.from, to: message.to, data: message.data });
  };
  const host = player(HOST, link);
  const guest = player(GUEST, link);
  players.set(HOST, host).set(GUEST, guest);
  const roster = (you: string): RelayRoster => ({ you, host: HOST, players: [{ address: HOST, seat: 'anna' }, { address: GUEST, seat: 'bo' }] });
  return {
    host,
    guest,
    seat: () => (host.network.heard(roster(HOST)), guest.network.heard(roster(GUEST))),
    leave: () => host.network.heard({ you: HOST, host: HOST, players: [{ address: HOST, seat: 'anna' }] }),
  };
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
  const { host } = pair();
  assertEquals(frame(host, 5), [5, 0]);
  assertEquals(frame(host, 6), [6, 0]);
});

Deno.test('played together, both run the same frames on both players’ buttons, the host’s first', () => {
  const { host, guest, seat } = pair();
  frame(host, 1);
  frame(host, 2);
  seat();
  // The host plays on alone until the other's game has started and asks for its machine.
  assertEquals(frame(host, 3), [3, 0]);
  // The guest plays once the host has handed over its machine, and the host once the guest's buttons come.
  assertEquals(frame(guest, 0), undefined);
  assertEquals(guest.netplay.waiting, true);
  const handed = host.console.value;
  assertEquals(frame(host, 0), undefined);
  assertEquals(frame(guest, 0), [0, 0]);
  assertEquals(guest.netplay.waiting, false);
  assertEquals(frame(host, 0), [0, 0]);
  assertEquals(guest.console.value, host.console.value);
  assert(handed !== host.console.value);
  assertEquals(guest.netplay.keeps, false);
  assertEquals(host.netplay.keeps, true);

  const hostPads: [number, number][] = [];
  const guestPads: [number, number][] = [];
  for (let at = 0; at < 120; at++) {
    const a = frame(host, at % 3);
    const b = frame(guest, 8 + (at % 5));
    if (a) hostPads.push(a);
    if (b) guestPads.push(b);
  }
  assert(hostPads.length > 100);
  const both = Math.min(hostPads.length, guestPads.length);
  assertEquals(hostPads.slice(0, both), guestPads.slice(0, both));
  // The host's buttons are the first pad's, the guest's the second's, past those sent before the loop.
  assert(hostPads.slice(4).every(([first, second]) => first < 3 && second >= 8), JSON.stringify(hostPads.slice(0, 8)));
  // Neither runs a frame the other's buttons for have not come for.
  for (let at = 0; at < 30; at++) frame(host, 0);
  assertEquals(frame(host, 0), undefined);
});

Deno.test('machines that differ are handed over again, and the other’s going leaves the host alone', () => {
  const { host, guest, seat, leave } = pair();
  seat();
  for (let at = 0; at < 4; at++) {
    frame(host, 1);
    frame(guest, 2);
  }
  guest.console.value ^= 1;
  for (let at = 0; at < 700; at++) {
    frame(host, at & 1);
    frame(guest, 2);
  }
  // Once: handed over again, the machines are the same at the next look.
  assertEquals(host.lines.filter((line) => line.includes('differ')).length, 1, host.lines.join('\n'));
  assertEquals(guest.lines.filter((line) => line.startsWith("net: playing the host's machine")).length, 2);
  leave();
  assertEquals(frame(host, 4), [4, 0]);
});
