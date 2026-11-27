/**
 * A core's sound on its way to the page, in the engine worker: what each of the core's frames
 * played, at the core's own rate, kept until the worker hands it over, resampled to the page's rate.
 * Free of the DOM, so the worker may import it.
 */

/** How much faster or slower the sound is resampled, at most, to keep `ahead` waiting: too little to hear. */
const DRIFT = 0.005;

/** The most of the core's sound kept, in seconds: more would be late, and the oldest goes. */
const MOST = 0.25;

/**
 * The core's sound, interleaved 16-bit stereo at `from` frames a second, handed over at `to`. The
 * core plays a video frame's worth at each of its frames, and the worker runs those on time, so as
 * much comes as the page plays; what differs, a tick running a frame more or one fewer than its
 * time, is taken up by keeping `ahead` frames (at `from`) waiting, a little faster or slower as more
 * or fewer wait. Nothing is handed over until that much waits, at the start and again after the core
 * fell behind and the sound ran dry, so the page gets its sound unbroken or not at all.
 */
export class CoreSound {
  readonly #ring: Int16Array;
  readonly #size: number;
  #read = 0;
  #level = 0;
  #phase = 0;
  #flowing = false;

  constructor(readonly from: number, readonly to: number, readonly ahead: number) {
    this.#size = Math.max(Math.ceil(from * MOST), ahead * 2);
    this.#ring = new Int16Array(this.#size * 2);
  }

  /** The frames waiting, at the core's rate. */
  get waiting(): number {
    return this.#level;
  }

  /** What a frame of the core's played, `samples` interleaved stereo; the oldest goes when the ring is full. */
  push(samples: Int16Array): void {
    for (let i = 0; i + 1 < samples.length; i += 2) {
      if (this.#level === this.#size) {
        this.#read = (this.#read + 1) % this.#size;
        this.#level--;
      }
      const at = ((this.#read + this.#level) % this.#size) * 2;
      this.#ring[at] = samples[i];
      this.#ring[at + 1] = samples[i + 1];
      this.#level++;
    }
  }

  /** The next `count` frames at the page's rate, fewer when the core's sound runs out first; nothing while `ahead` is not waiting yet. */
  pull(count: number): Int16Array<ArrayBuffer> | undefined {
    if (!this.#flowing && this.#level < this.ahead) return undefined;
    this.#flowing = true;
    const drift = Math.max(-DRIFT, Math.min(DRIFT, (this.#level - this.ahead) / this.ahead * DRIFT));
    const by = this.from / this.to * (1 + drift);
    const out = new Int16Array(count * 2);
    let made = 0;
    let phase = this.#phase;
    for (; made < count; made++, phase += by) {
      const at = Math.floor(phase);
      if (at + 1 >= this.#level) break;
      const weight = phase - at;
      const one = ((this.#read + at) % this.#size) * 2;
      const two = ((this.#read + at + 1) % this.#size) * 2;
      out[made * 2] = Math.round(this.#ring[one] * (1 - weight) + this.#ring[two] * weight);
      out[made * 2 + 1] = Math.round(this.#ring[one + 1] * (1 - weight) + this.#ring[two + 1] * weight);
    }
    const used = Math.min(Math.floor(phase), this.#level);
    this.#read = (this.#read + used) % this.#size;
    this.#level -= used;
    this.#phase = phase - used;
    if (made < count) this.#flowing = false;
    return made === count ? out : out.slice(0, made * 2);
  }
}
