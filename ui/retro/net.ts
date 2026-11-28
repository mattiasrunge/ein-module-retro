/**
 * Playing together, in the engine worker: two players, each on their own computer, play one game
 * through the games module's relay, each browser running the same core on the same machine. Only
 * the buttons travel. The relay's host (the player seated longest) plays the first pad, the other
 * the second.
 *
 * The other player asks for the host's machine once their game has started (`ASK`), and again
 * now and then until it comes; the host plays on alone till then. The host hands it over (`SYNC`):
 * its state and the cartridge's battery-backed memory, from which both run frame 0 on, the host
 * too, which puts the state it hands over in place as well: a core may keep more than its state
 * holds (Genesis Plus GX does), so the host's machine as it ran would not be the other's. Then a
 * frame runs once both players' buttons for it are in: each player's buttons are sent `delay`
 * frames before they are played, so they reach the other in time, and a player whose other's have
 * not come yet waits. The delay is each player's own, from the longest of the last few times a
 * datagram took there and back (`PING`); one that grows sends a frame more, one that shrinks sends
 * none until the frames catch up. The cores play the same buttons the same way, so both machines
 * stay as one: every few seconds each says what its machine comes to (`CHECK`), and when they
 * differ the host hands its machine over again. The host's going leaves the other playing alone,
 * the next host; the other's going leaves the host playing alone.
 *
 * Everything goes as datagrams on `PORT`, each one message whose first byte says what it is; the
 * relay's link loses nothing and keeps the order, so nothing is acknowledged or sent again, and a
 * message longer than a datagram goes in parts (`PART`), one after the other.
 */
import type { EngineNetwork } from '@games/engine';
import { addressNumber, type RelayRoster } from '@games/net';
import type { Pads } from './start.ts';

/** The port the module's datagrams go to and from. */
const PORT = 7001;

/** What a datagram is, by its first byte. */
const INPUT = 1;
const SYNC = 2;
const PART = 3;
const CHECK = 4;
const PING = 5;
const PONG = 6;
const ASK = 7;

/** The longest message a datagram carries whole, less than a relayed frame's room. */
const DATAGRAM = 60_000;

/** The fewest and the most frames a player's buttons are sent ahead of being played. */
const MIN_DELAY = 2;
const MAX_DELAY = 12;

/** How often a player asks how long a datagram takes there and back, and how many of the last times the delay is set by. */
const PING_MS = 1000;
const ROUND_TRIPS = 5;

/** How often a guest without the host's machine asks for it: one whose page came back may find the roster as the host last saw it. */
const ASK_MS = 3000;

/** Every how many frames the players say what their machines come to. */
const CHECK_EVERY = 300;

/** What of the core the players' machines are handed over and compared with. */
export type Machine = {
  /** The whole machine as it is now. */
  save(): Uint8Array | undefined;
  /** Put the machine `state` in place; answers whether the core took it. */
  load(state: Uint8Array): boolean;
  /** The cartridge's battery-backed memory, and putting it in place. */
  sram(): Uint8Array | undefined;
  setSram(data: Uint8Array): void;
};

/** What the host's `SYNC` says before its bytes: which handing over it is, and how many of its bytes are the state, the rest the battery-backed memory. */
type SyncHeader = { epoch: number; state: number };

/** FNV-1a over `bytes`: what a machine comes to, to compare. */
function hash(bytes: Uint8Array): number {
  let value = 0x811c9dc5;
  for (let at = 0; at < bytes.length; at++) value = Math.imul(value ^ bytes[at], 0x01000193);
  return value >>> 0;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * One player's end of a game played together. `step` is asked before each frame the console runs:
 * it answers both pads' buttons for it, or nothing while the frame waits for the other player's, or
 * for the host's machine; `ran` follows each frame it answered.
 */
export class Netplay {
  /** Whom this player plays with, and how: alone, as the host, or as the other player. */
  #role: 'alone' | 'host' | 'guest' = 'alone';
  #peer?: number;
  /** Which handing over the frames are counted from: a datagram of another is from before it. */
  #epoch = 0;
  /** Whether a guest has the host's machine, and so plays; whether the host has handed it over, and so plays with the other. */
  #synced = false;
  /** Whether this player has played the host's machine: its cartridge's memory is then the host's, never kept as this player's. */
  #borrowed = false;
  /** The next frame to run, and the frames' buttons, this player's and the other's, by frame. */
  #frame = 0;
  readonly #mine = new Map<number, number>();
  readonly #theirs = new Map<number, number>();
  /** The last frame this player's buttons were sent for. */
  #sent = -1;
  #delay = MIN_DELAY;
  readonly #roundTrips: number[] = [];
  #pinged = -Infinity;
  #asked = -Infinity;
  /** What this machine came to at a frame, and the other's, while one waits for the other. */
  readonly #ownChecks = new Map<number, number>();
  readonly #theirChecks = new Map<number, number>();
  /** The host hands its machine over at its next step. */
  #handOver = false;
  /** The parts of a long message from each address, until its last. */
  readonly #parts = new Map<number, Uint8Array[]>();
  /** How many frames waited for the other player since the last line said so. */
  #waited = 0;

  constructor(
    private readonly network: EngineNetwork,
    private readonly machine: Machine,
    private readonly fps: number,
    private readonly log: (line: string) => void,
    private readonly say: (label: string) => void,
  ) {
    network.open(PORT);
  }

  /** Whether the cartridge's battery-backed memory is this player's to keep: never once they played the host's. */
  get keeps(): boolean {
    return !this.#borrowed;
  }

  /** Whether this player may go back to a saved machine: alone or as the host, who hands it over then. */
  get loads(): boolean {
    return this.#role !== 'guest';
  }

  /** Whether a guest is still waiting for the host's machine, and so has nothing to show of it. */
  get waiting(): boolean {
    return this.#role === 'guest' && !this.#synced;
  }

  /** This player went back to a saved machine: as the host, the other is handed it. */
  loaded(): void {
    if (this.#role === 'host' && this.#synced) this.#handOver = true;
  }

  /**
   * Before a frame: follow the relay's roster, read what came, and answer the buttons both pads
   * hold in this frame, `held` this player's; nothing while it waits.
   */
  step(held: number): Pads | undefined {
    const roster = this.network.relay;
    if (roster) this.#follow(roster);
    for (let datagram = this.network.recv(PORT); datagram; datagram = this.network.recv(PORT)) this.#heard(datagram.ip, datagram.data);
    if (this.#role === 'host' && this.#handOver) this.#hand();
    if (this.#role === 'alone' || (this.#role === 'host' && !this.#synced)) return [held, 0];
    if (this.#role === 'guest' && !this.#synced) {
      this.#ask();
      return undefined;
    }
    this.#ping();
    // This player's buttons, `delay` frames ahead of the frame that plays them.
    const ahead = this.#frame + this.#delay;
    if (this.#sent < ahead) {
      const from = this.#sent + 1;
      for (let frame = from; frame <= ahead; frame++) this.#mine.set(frame, held);
      this.#sendInput(from, ahead);
      this.#sent = ahead;
    }
    const mine = this.#mine.get(this.#frame);
    const theirs = this.#theirs.get(this.#frame);
    if (mine === undefined || theirs === undefined) {
      this.#waited++;
      return undefined;
    }
    if (this.#waited >= this.fps) this.log(`net: waited ${this.#waited} frames for the other player`);
    this.#waited = 0;
    this.#mine.delete(this.#frame);
    this.#theirs.delete(this.#frame);
    return this.#role === 'host' ? [mine, theirs] : [theirs, mine];
  }

  /** After a frame `step` answered was run: the next is due, and now and then what the machine came to is said. */
  ran(): void {
    const frame = this.#frame++;
    if (!this.#synced || this.#peer === undefined || frame % CHECK_EVERY !== CHECK_EVERY - 1) return;
    const state = this.machine.save();
    if (!state) return;
    const value = hash(state);
    this.#ownChecks.set(frame, value);
    const message = new Uint8Array(13);
    const view = new DataView(message.buffer);
    message[0] = CHECK;
    view.setUint32(1, this.#epoch);
    view.setUint32(5, frame);
    view.setUint32(9, value);
    this.network.send(PORT, this.#peer, PORT, message);
    this.#compare(frame);
  }

  /** Decide whom to play with by the roster. */
  #follow(roster: RelayRoster): void {
    const self = addressNumber(roster.you);
    const host = addressNumber(roster.host);
    const other = roster.players.map((player) => addressNumber(player.address)).find((address) => address !== self);
    const role = other === undefined ? 'alone' : host === self ? 'host' : 'guest';
    if (role === this.#role && other === this.#peer) return;
    const was = this.#role;
    this.#role = role;
    this.#peer = other;
    this.#synced = false;
    this.#handOver = false;
    this.#reset();
    if (role === 'alone') {
      if (was !== 'alone') this.log('net: playing alone');
      return;
    }
    const seat = roster.players.find((player) => addressNumber(player.address) === other)?.seat ?? 'the other player';
    if (role === 'host') this.log(`net: hosting, ${seat} plays the second pad once their game has started`);
    else {
      this.log(`net: joining ${seat}'s game, on the second pad`);
      this.#asked = -Infinity;
      this.say(`Joining ${seat}'s game`);
    }
  }

  /** The host hands the other player its machine, from which both count frames from 0. */
  #hand(): void {
    this.#handOver = false;
    const state = this.machine.save();
    if (!state || this.#peer === undefined) {
      this.log('net: the machine could not be saved to hand over');
      return;
    }
    const sram = this.machine.sram() ?? new Uint8Array();
    if (!this.machine.load(state)) {
      this.log('net: the machine saved to hand over does not load');
      return;
    }
    this.#epoch++;
    this.#reset();
    this.#synced = true;
    const header = encoder.encode(JSON.stringify({ epoch: this.#epoch, state: state.length } satisfies SyncHeader));
    const whole = new Uint8Array(3 + header.length + state.length + sram.length);
    whole[0] = SYNC;
    new DataView(whole.buffer).setUint16(1, header.length);
    whole.set(header, 3);
    whole.set(state, 3 + header.length);
    whole.set(sram, 3 + header.length + state.length);
    this.log(`net: handing over the machine, ${state.length} bytes and ${sram.length} of the cartridge's`);
    this.#post(this.#peer, whole);
  }

  /** A datagram came from `address`. */
  #heard(address: number, data: Uint8Array): void {
    if (data.length === 0 || address !== this.#peer) return;
    if (data[0] === PART) {
      const parts = this.#parts.get(address) ?? [];
      parts.push(data.slice(2));
      if (data[1] === 0) {
        this.#parts.set(address, parts);
        return;
      }
      this.#parts.delete(address);
      const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
      let at = 0;
      for (const part of parts) {
        whole.set(part, at);
        at += part.length;
      }
      this.#heard(address, whole);
      return;
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    switch (data[0]) {
      case SYNC:
        return this.#landed(data, view);
      case INPUT: {
        if (data.length < 9 || view.getUint32(1) !== this.#epoch) return;
        const from = view.getUint32(5);
        for (let at = 9; at + 1 < data.length; at += 2) this.#theirs.set(from + (at - 9) / 2, view.getUint16(at));
        return;
      }
      case CHECK: {
        if (data.length < 13 || view.getUint32(1) !== this.#epoch) return;
        const frame = view.getUint32(5);
        this.#theirChecks.set(frame, view.getUint32(9));
        return this.#compare(frame);
      }
      case PING:
        data[0] = PONG;
        return this.network.send(PORT, address, PORT, data);
      case PONG: {
        if (data.length < 9) return;
        this.#roundTrips.push(performance.now() - view.getFloat64(1));
        if (this.#roundTrips.length > ROUND_TRIPS) this.#roundTrips.shift();
        const roundTrip = Math.max(...this.#roundTrips);
        // Half the way there, and a frame more for the other's page, which reads what came once a frame, and one to spare.
        const delay = Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.ceil(roundTrip / 2 / (1000 / this.fps)) + 2));
        if (delay !== this.#delay) this.log(`net: up to ${Math.round(roundTrip)} ms there and back, buttons sent ${delay} frames ahead`);
        this.#delay = delay;
        return;
      }
      case ASK:
        if (this.#role === 'host') this.#handOver = true;
        return;
    }
  }

  /** The host's machine came: the guest plays it from frame 0. */
  #landed(data: Uint8Array, view: DataView): void {
    if (this.#role !== 'guest' || data.length < 3) return;
    const length = view.getUint16(1);
    let header: SyncHeader;
    try {
      header = JSON.parse(decoder.decode(data.subarray(3, 3 + length))) as SyncHeader;
    } catch {
      return;
    }
    const state = data.subarray(3 + length, 3 + length + header.state);
    const sram = data.subarray(3 + length + header.state);
    if (sram.length > 0) this.machine.setSram(sram);
    if (!this.machine.load(state)) {
      this.log("net: the host's machine does not fit this game");
      return;
    }
    this.#epoch = header.epoch;
    this.#reset();
    this.#synced = true;
    this.#borrowed = true;
    this.log(`net: playing the host's machine, ${state.length} bytes`);
  }

  /** What both machines came to at `frame`, once both have said: when they differ, the host, who hears it too, hands its machine over again. */
  #compare(frame: number): void {
    const own = this.#ownChecks.get(frame);
    const theirs = this.#theirChecks.get(frame);
    if (own === undefined || theirs === undefined) return;
    this.#ownChecks.delete(frame);
    this.#theirChecks.delete(frame);
    if (own === theirs) return;
    this.log(`net: the machines differ at frame ${frame}; the host hands its over again`);
    if (this.#role === 'host') this.#handOver = true;
  }

  /** This player's buttons for the frames `from` to `to`, to the other player. */
  #sendInput(from: number, to: number): void {
    if (this.#peer === undefined) return;
    const message = new Uint8Array(9 + 2 * (to - from + 1));
    const view = new DataView(message.buffer);
    message[0] = INPUT;
    view.setUint32(1, this.#epoch);
    view.setUint32(5, from);
    for (let frame = from; frame <= to; frame++) view.setUint16(9 + 2 * (frame - from), this.#mine.get(frame) ?? 0);
    this.network.send(PORT, this.#peer, PORT, message);
  }

  /** A guest without the host's machine asks for it, now and then. */
  #ask(): void {
    const now = performance.now();
    if (this.#peer === undefined || now - this.#asked < ASK_MS) return;
    this.#asked = now;
    this.network.send(PORT, this.#peer, PORT, new Uint8Array([ASK]));
  }

  /** Ask how long a datagram takes there and back, now and then. */
  #ping(): void {
    const now = performance.now();
    if (this.#peer === undefined || now - this.#pinged < PING_MS) return;
    this.#pinged = now;
    const message = new Uint8Array(9);
    message[0] = PING;
    new DataView(message.buffer).setFloat64(1, now);
    this.network.send(PORT, this.#peer, PORT, message);
  }

  /** Send `whole` to `address`: in parts when it is longer than a datagram carries. */
  #post(address: number, whole: Uint8Array): void {
    if (whole.length <= DATAGRAM) return this.network.send(PORT, address, PORT, whole);
    for (let at = 0; at < whole.length; at += DATAGRAM) {
      const part = whole.subarray(at, at + DATAGRAM);
      const datagram = new Uint8Array(2 + part.length);
      datagram[0] = PART;
      datagram[1] = at + DATAGRAM >= whole.length ? 1 : 0;
      datagram.set(part, 2);
      this.network.send(PORT, address, PORT, datagram);
    }
  }

  /** Frames counted from 0 again: since a handing over, or a player coming or going. */
  #reset(): void {
    this.#frame = 0;
    this.#sent = -1;
    this.#mine.clear();
    this.#theirs.clear();
    this.#ownChecks.clear();
    this.#theirChecks.clear();
    this.#waited = 0;
  }
}
