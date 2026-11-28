/**
 * Playing together, in the engine worker: players each on their own computer play one game through
 * the games module's relay, each browser running the same core on the same machine. Only the
 * buttons travel. The relay's host (the player seated longest) plays the first pad; the first other
 * player by their address on the relay plays the second; everyone else watches, playing both
 * players' buttons and sending none, and nobody waits for them. Who plays which pad, and who
 * watches, each player's page says (`status`).
 *
 * Whoever is not the host asks for the host's machine once their game has started (`ASK`), and
 * again now and then until it comes; the host plays on alone till then. The host hands it to
 * everyone at once (`SYNC`): its state and the cartridge's battery-backed memory, from which all
 * run frame 0 on, the host too, which puts the state in place as well: a core may keep more than its
 * state holds (Genesis Plus GX does), so the host's machine as it ran would not be the others'. Then
 * a frame runs once both players' buttons for it are in: each player's buttons are sent to
 * everyone `delay` frames before they are played, so they reach the other in time, and one whose
 * buttons have not come yet is waited for. The delay is each player's own, from the longest of the
 * last few times a datagram took to the other player and back (`PING`); one that grows sends a
 * frame more, one that shrinks sends none until the frames catch up. The cores play the same
 * buttons the same way, so the machines stay as one: every few seconds the host says what its
 * machine comes to (`CHECK`), and whoever's differs asks for it again. When the players change, a
 * player leaving or one watching taking their pad, everyone counts from the host's machine again.
 *
 * Everything goes as datagrams on `PORT`, each one message whose first byte says what it is; the
 * relay's link loses nothing and keeps the order, so nothing is acknowledged or sent again, and a
 * message longer than a datagram goes in parts (`PART`), one after the other.
 */
import type { EngineNetwork } from '@games/engine';
import { addressNumber, BROADCAST_ADDRESS, type RelayRoster } from '@games/net';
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

/** Every other player in the game. */
const EVERYONE = addressNumber(BROADCAST_ADDRESS);

/** The longest message a datagram carries whole, less than a relayed frame's room. */
const DATAGRAM = 60_000;

/** The fewest and the most frames a player's buttons are sent ahead of being played. */
const MIN_DELAY = 2;
const MAX_DELAY = 12;

/** How often a player asks how long a datagram takes there and back, and how many of the last times the delay is set by. */
const PING_MS = 1000;
const ROUND_TRIPS = 5;

/** How often one without the host's machine asks for it: one whose page came back may find the roster as the host last saw it. */
const ASK_MS = 3000;

/** Every how many frames the host says what its machine comes to. */
const CHECK_EVERY = 300;

/** What of the core the machines are handed over and compared with. */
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

/** How this player is in the game: alone in it, the host on the first pad, the other player on the second, or watching. */
type Role = 'alone' | 'host' | 'second' | 'watcher';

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
 * it answers both pads' buttons for it, or nothing while the frame waits for the players' buttons,
 * or for the host's machine; `ran` follows each frame it answered.
 */
export class Netplay {
  #role: Role = 'alone';
  /** The players' addresses: the host's, on the first pad, and the second pad's. */
  #host?: number;
  #second?: number;
  /** Everyone in the game but this player. */
  #others = new Set<number>();
  /** Which handing over the frames are counted from: a datagram of another is from before it. */
  #epoch = 0;
  /** Whether this player plays the host's machine; for the host, whether it has handed it over, and so plays with the others. */
  #synced = false;
  /** Whether this player has played the host's machine: its cartridge's memory is then the host's, never kept as this player's. */
  #borrowed = false;
  /** The next frame to run, and each pad's buttons by frame. */
  #frame = 0;
  readonly #pads: [Map<number, number>, Map<number, number>] = [new Map(), new Map()];
  /** The last frame this player's buttons were sent for. */
  #sent = -1;
  #delay = MIN_DELAY;
  readonly #roundTrips: number[] = [];
  #pinged = -Infinity;
  #asked = -Infinity;
  /** What this machine came to at a frame, and the host's, while one waits for the other. */
  readonly #ownChecks = new Map<number, number>();
  readonly #hostChecks = new Map<number, number>();
  /** The host hands its machine over at its next step. */
  #handOver = false;
  /** The parts of a long message from each address, until its last. */
  readonly #parts = new Map<number, Uint8Array[]>();
  /** How many frames waited for the players' buttons since the last line said so. */
  #waited = 0;

  constructor(
    private readonly network: EngineNetwork,
    private readonly machine: Machine,
    private readonly fps: number,
    private readonly log: (line: string) => void,
    /** Say what the player waits for before the game shows, and who plays which pad while it runs. */
    private readonly say: { progress(label: string): void; status(line: string): void },
  ) {
    network.open(PORT);
  }

  /** Whether the cartridge's battery-backed memory is this player's to keep: never once they played the host's. */
  get keeps(): boolean {
    return !this.#borrowed;
  }

  /** Whether this player may go back to a saved machine: alone or as the host, who hands it over then. */
  get loads(): boolean {
    return this.#role === 'alone' || this.#role === 'host';
  }

  /** This player went back to a saved machine: as the host playing with the others, they are handed it. */
  loaded(): void {
    if (this.#role === 'host' && this.#synced) this.#handOver = true;
  }

  /**
   * Before a frame: follow the relay's roster, read what came, and answer the buttons both pads
   * hold in this frame, `held` this player's own; nothing while it waits.
   */
  step(held: number): Pads | undefined {
    const roster = this.network.relay;
    if (roster) this.#follow(roster);
    for (let datagram = this.network.recv(PORT); datagram; datagram = this.network.recv(PORT)) this.#heard(datagram.ip, datagram.data);
    if (this.#role === 'host' && this.#handOver) this.#hand();
    if (this.#role === 'alone' || (this.#role === 'host' && !this.#synced)) return [held, 0];
    if (!this.#synced) {
      this.#ask();
      return undefined;
    }
    const pad = this.#role === 'host' ? 0 : this.#role === 'second' ? 1 : undefined;
    if (pad !== undefined) this.#play(pad, held);
    const first = this.#pads[0].get(this.#frame);
    const second = this.#pads[1].get(this.#frame);
    if (first === undefined || second === undefined) {
      this.#waited++;
      return undefined;
    }
    if (this.#waited >= this.fps) this.log(`net: waited ${this.#waited} frames for the players`);
    this.#waited = 0;
    this.#pads[0].delete(this.#frame);
    this.#pads[1].delete(this.#frame);
    return [first, second];
  }

  /** After a frame `step` answered was run: the next is due, and now and then what the machine came to is said or compared. */
  ran(): void {
    const frame = this.#frame++;
    if (!this.#synced || this.#role === 'alone' || frame % CHECK_EVERY !== CHECK_EVERY - 1) return;
    const state = this.machine.save();
    if (!state) return;
    const value = hash(state);
    if (this.#role !== 'host') {
      this.#ownChecks.set(frame, value);
      return this.#compare(frame);
    }
    const message = new Uint8Array(13);
    const view = new DataView(message.buffer);
    message[0] = CHECK;
    view.setUint32(1, this.#epoch);
    view.setUint32(5, frame);
    view.setUint32(9, value);
    this.network.send(PORT, EVERYONE, PORT, message);
  }

  /** A player's own buttons, `delay` frames ahead of the frame that plays them, to everyone; and how long a datagram takes to the other player and back. */
  #play(pad: 0 | 1, held: number): void {
    this.#ping();
    const ahead = this.#frame + this.#delay;
    if (this.#sent >= ahead) return;
    const from = this.#sent + 1;
    const message = new Uint8Array(9 + 2 * (ahead - from + 1));
    const view = new DataView(message.buffer);
    message[0] = INPUT;
    view.setUint32(1, this.#epoch);
    view.setUint32(5, from);
    for (let frame = from; frame <= ahead; frame++) {
      this.#pads[pad].set(frame, held);
      view.setUint16(9 + 2 * (frame - from), held);
    }
    this.network.send(PORT, EVERYONE, PORT, message);
    this.#sent = ahead;
  }

  /** Who plays which pad and who watches, by the roster; when the players change, everyone counts from the host's machine again. */
  #follow(roster: RelayRoster): void {
    const self = addressNumber(roster.you);
    const host = addressNumber(roster.host);
    const addresses = roster.players.map((player) => addressNumber(player.address));
    const second = addresses.find((address) => address !== host);
    const role: Role = addresses.length < 2 ? 'alone' : self === host ? 'host' : self === second ? 'second' : 'watcher';
    const others = new Set(addresses.filter((address) => address !== self));
    const changed = role !== this.#role || host !== this.#host || second !== this.#second;
    const joined = others.size !== this.#others.size || [...others].some((address) => !this.#others.has(address));
    this.#others = others;
    if (!changed) {
      if (joined) this.#status(roster);
      return;
    }
    const was = this.#role;
    this.#role = role;
    this.#host = host;
    this.#second = second;
    this.#synced = false;
    this.#handOver = false;
    this.#reset();
    this.#status(roster);
    const seat = (address?: number) => roster.players.find((player) => addressNumber(player.address) === address)?.seat ?? 'the host';
    if (role === 'alone') {
      if (was !== 'alone') this.log('net: playing alone');
    } else if (role === 'host') this.log(`net: hosting, ${seat(second)} plays the second pad once their game has started`);
    else {
      const as = role === 'second' ? 'on the second pad' : 'to watch';
      this.log(`net: joining ${seat(host)}'s game ${as}`);
      this.#asked = -Infinity;
      this.say.progress(`Joining ${seat(host)}'s game ${as}`);
    }
  }

  /** Say who plays which pad and who watches, this player as `you`. */
  #status(roster: RelayRoster): void {
    if (this.#role === 'alone') return this.say.status('You are player 1; whoever joins next is player 2.');
    const name = (address: number) => {
      const player = roster.players.find((each) => addressNumber(each.address) === address);
      return `${player?.seat ?? '?'}${player?.address === roster.you ? ' (you)' : ''}`;
    };
    const watching = roster.players.map((player) => addressNumber(player.address)).filter((address) => address !== this.#host && address !== this.#second);
    const line = [`Player 1: ${name(this.#host!)}`, `Player 2: ${name(this.#second!)}`, ...(watching.length ? [`Watching: ${watching.map(name).join(', ')}`] : [])];
    this.say.status(`${line.join(' · ')}.`);
  }

  /** The host hands everyone its machine, from which all count frames from 0. */
  #hand(): void {
    this.#handOver = false;
    const state = this.machine.save();
    if (!state) {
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
    this.log(`net: handing over the machine to ${this.#others.size}, ${state.length} bytes and ${sram.length} of the cartridge's`);
    this.#post(EVERYONE, whole);
  }

  /** A datagram came from `address`. */
  #heard(address: number, data: Uint8Array): void {
    if (data.length === 0 || !this.#others.has(address)) return;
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
        if (address === this.#host) this.#landed(data, view);
        return;
      case INPUT: {
        const pad = address === this.#host ? 0 : address === this.#second ? 1 : undefined;
        if (pad === undefined || data.length < 9 || view.getUint32(1) !== this.#epoch) return;
        const from = view.getUint32(5);
        for (let at = 9; at + 1 < data.length; at += 2) this.#pads[pad].set(from + (at - 9) / 2, view.getUint16(at));
        return;
      }
      case CHECK: {
        if (address !== this.#host || data.length < 13 || view.getUint32(1) !== this.#epoch) return;
        const frame = view.getUint32(5);
        this.#hostChecks.set(frame, view.getUint32(9));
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

  /** The host's machine came: this player plays it from frame 0. */
  #landed(data: Uint8Array, view: DataView): void {
    if (this.#role !== 'second' && this.#role !== 'watcher') return;
    if (data.length < 3) return;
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

  /** What this machine and the host's came to at `frame`, once both are known: one that differs asks for the host's again. */
  #compare(frame: number): void {
    const own = this.#ownChecks.get(frame);
    const host = this.#hostChecks.get(frame);
    if (own === undefined || host === undefined) return;
    this.#ownChecks.delete(frame);
    this.#hostChecks.delete(frame);
    if (own === host || this.#host === undefined) return;
    this.log(`net: this machine differs from the host's at frame ${frame}; asking for it again`);
    this.network.send(PORT, this.#host, PORT, new Uint8Array([ASK]));
  }

  /** One without the host's machine asks for it, now and then. */
  #ask(): void {
    const now = performance.now();
    if (this.#host === undefined || now - this.#asked < ASK_MS) return;
    this.#asked = now;
    this.network.send(PORT, this.#host, PORT, new Uint8Array([ASK]));
  }

  /** Ask the other player how long a datagram takes there and back, now and then. */
  #ping(): void {
    const now = performance.now();
    const other = this.#role === 'host' ? this.#second : this.#host;
    if (other === undefined || now - this.#pinged < PING_MS) return;
    this.#pinged = now;
    const message = new Uint8Array(9);
    message[0] = PING;
    new DataView(message.buffer).setFloat64(1, now);
    this.network.send(PORT, other, PORT, message);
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

  /** Frames counted from 0 again: since a handing over, or the players changing. */
  #reset(): void {
    this.#frame = 0;
    this.#sent = -1;
    this.#pads[0].clear();
    this.#pads[1].clear();
    this.#ownChecks.clear();
    this.#hostChecks.clear();
    this.#waited = 0;
  }
}
