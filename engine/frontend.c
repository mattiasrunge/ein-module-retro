/*
 * The module's libretro frontend: what a libretro core needs of one, and no more, for the page to
 * run the core a frame at a time. It is linked with one core into one wasm (engine/build.sh); the
 * page loads a game into it (`ein_load`), then runs a frame (`ein_run`) whenever one is due, and
 * reads what the core drew and played after each.
 *
 * A frame is kept as R, G, B, A bytes, whatever pixel format the core draws in, and the sound as
 * the core played it, interleaved 16-bit stereo at the core's own rate, which the page resamples.
 * Each of the two controller ports is a joypad whose buttons the page sets (`ein_pad`), a bit for
 * each, by libretro's numbers.
 */
#include <emscripten.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "libretro.h"

static enum retro_pixel_format pixel_format = RETRO_PIXEL_FORMAT_0RGB1555;
static struct retro_system_av_info av;

static uint8_t *screen;
static size_t screen_bytes;
static unsigned screen_width, screen_height, frames;

static int16_t *audio;
static size_t audio_frames, audio_capacity;

static uint16_t pads[2];

/* Where a core looks for a BIOS, and where it would write its own saves: the page keeps those itself. */
static const char *system_directory = "/system";
static const char *save_directory = "/saves";

/* A core's warnings and errors, to the page's log; its chatter is dropped. */
static void log_line(enum retro_log_level level, const char *format, ...) {
  if (level < RETRO_LOG_WARN) return;
  va_list args;
  va_start(args, format);
  vfprintf(stderr, format, args);
  va_end(args);
}

static bool environment(unsigned command, void *data) {
  switch (command) {
    case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: {
      enum retro_pixel_format format = *(const enum retro_pixel_format *)data;
      if (format != RETRO_PIXEL_FORMAT_0RGB1555 && format != RETRO_PIXEL_FORMAT_XRGB8888 && format != RETRO_PIXEL_FORMAT_RGB565) return false;
      pixel_format = format;
      return true;
    }
    case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
      *(const char **)data = system_directory;
      return true;
    case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
      *(const char **)data = save_directory;
      return true;
    case RETRO_ENVIRONMENT_GET_CAN_DUPE:
      *(bool *)data = true;
      return true;
    case RETRO_ENVIRONMENT_GET_LOG_INTERFACE:
      ((struct retro_log_callback *)data)->log = log_line;
      return true;
    case RETRO_ENVIRONMENT_GET_INPUT_BITMASKS:
      if (data) *(bool *)data = true;
      return true;
    case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE:
      *(bool *)data = false;
      return true;
    case RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE:
      /* Video and audio both. */
      if (data) *(int *)data = 3;
      return true;
    case RETRO_ENVIRONMENT_SET_SYSTEM_AV_INFO:
      av = *(const struct retro_system_av_info *)data;
      return true;
    case RETRO_ENVIRONMENT_SET_GEOMETRY:
      av.geometry = *(const struct retro_game_geometry *)data;
      return true;
    default:
      /* No core options: each core plays with its defaults. */
      return false;
  }
}

/* A frame the core drew, as R, G, B, A bytes; none is a frame the same as the last, which stands. */
static void video_refresh(const void *data, unsigned width, unsigned height, size_t pitch) {
  if (!data) return;
  size_t bytes = (size_t)width * height * 4;
  if (bytes > screen_bytes) {
    screen = realloc(screen, bytes);
    screen_bytes = bytes;
  }
  uint8_t *to = screen;
  for (unsigned y = 0; y < height; y++) {
    const uint8_t *row = (const uint8_t *)data + y * pitch;
    if (pixel_format == RETRO_PIXEL_FORMAT_XRGB8888) {
      const uint32_t *from = (const uint32_t *)row;
      for (unsigned x = 0; x < width; x++) {
        uint32_t pixel = from[x];
        *to++ = pixel >> 16;
        *to++ = pixel >> 8;
        *to++ = pixel;
        *to++ = 255;
      }
    } else {
      const uint16_t *from = (const uint16_t *)row;
      for (unsigned x = 0; x < width; x++) {
        uint16_t pixel = from[x];
        unsigned r, g, b;
        if (pixel_format == RETRO_PIXEL_FORMAT_RGB565) {
          r = (pixel >> 11) & 31, g = (pixel >> 5) & 63, b = pixel & 31;
          g = (g << 2) | (g >> 4);
        } else {
          r = (pixel >> 10) & 31, g = (pixel >> 5) & 31, b = pixel & 31;
          g = (g << 3) | (g >> 2);
        }
        *to++ = (r << 3) | (r >> 2);
        *to++ = g;
        *to++ = (b << 3) | (b >> 2);
        *to++ = 255;
      }
    }
  }
  screen_width = width;
  screen_height = height;
  frames++;
}

static size_t audio_batch(const int16_t *data, size_t count) {
  if (audio_frames + count > audio_capacity) {
    audio_capacity = (audio_frames + count) * 2;
    audio = realloc(audio, audio_capacity * 4);
  }
  memcpy(audio + audio_frames * 2, data, count * 4);
  audio_frames += count;
  return count;
}

static void audio_sample(int16_t left, int16_t right) {
  int16_t sample[2] = {left, right};
  audio_batch(sample, 1);
}

static void input_poll(void) {}

static int16_t input_state(unsigned port, unsigned device, unsigned index, unsigned id) {
  (void)index;
  if (port > 1 || (device & RETRO_DEVICE_MASK) != RETRO_DEVICE_JOYPAD) return 0;
  if (id == RETRO_DEVICE_ID_JOYPAD_MASK) return (int16_t)pads[port];
  return id < 16 ? (pads[port] >> id) & 1 : 0;
}

/*
 * Start the core with the game whose file is at `path` in Emscripten's file system, its `size`
 * bytes also at `data`, which stays where it is for as long as the game runs. Answers 1 when the
 * core took the game, 0 when it did not.
 */
EMSCRIPTEN_KEEPALIVE int ein_load(const char *path, const void *data, size_t size) {
  struct retro_system_info info;
  retro_get_system_info(&info);
  retro_set_environment(environment);
  retro_set_video_refresh(video_refresh);
  retro_set_audio_sample(audio_sample);
  retro_set_audio_sample_batch(audio_batch);
  retro_set_input_poll(input_poll);
  retro_set_input_state(input_state);
  retro_init();
  struct retro_game_info game = {path, info.need_fullpath ? NULL : data, info.need_fullpath ? 0 : size, NULL};
  if (!retro_load_game(&game)) return 0;
  retro_get_system_av_info(&av);
  retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
  retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
  return 1;
}

/* Run one frame; what it played is all `ein_audio` then holds. */
EMSCRIPTEN_KEEPALIVE void ein_run(void) {
  audio_frames = 0;
  retro_run();
}

EMSCRIPTEN_KEEPALIVE void ein_reset(void) { retro_reset(); }

/* The frames a second the core runs at, and the samples a second it plays at. */
EMSCRIPTEN_KEEPALIVE double ein_fps(void) { return av.timing.fps; }
EMSCRIPTEN_KEEPALIVE double ein_sample_rate(void) { return av.timing.sample_rate; }

EMSCRIPTEN_KEEPALIVE uint8_t *ein_screen(void) { return screen; }
/* The last frame's size; before the first, the size the core says it draws at. */
EMSCRIPTEN_KEEPALIVE unsigned ein_width(void) { return screen ? screen_width : av.geometry.base_width; }
EMSCRIPTEN_KEEPALIVE unsigned ein_height(void) { return screen ? screen_height : av.geometry.base_height; }
EMSCRIPTEN_KEEPALIVE unsigned ein_frames(void) { return frames; }

EMSCRIPTEN_KEEPALIVE int16_t *ein_audio(void) { return audio; }
EMSCRIPTEN_KEEPALIVE size_t ein_audio_frames(void) { return audio_frames; }

/* The joypad in `port`'s buttons held down, a bit each by RETRO_DEVICE_ID_JOYPAD_*. */
EMSCRIPTEN_KEEPALIVE void ein_pad(unsigned port, unsigned buttons) {
  if (port < 2) pads[port] = buttons;
}

/* The cartridge's battery-backed memory, which a game saves in: none for a game without it. */
EMSCRIPTEN_KEEPALIVE void *ein_sram(void) { return retro_get_memory_data(RETRO_MEMORY_SAVE_RAM); }
EMSCRIPTEN_KEEPALIVE size_t ein_sram_size(void) { return retro_get_memory_size(RETRO_MEMORY_SAVE_RAM); }

/* The whole machine's state, written into or read from `size` bytes at `data`. */
EMSCRIPTEN_KEEPALIVE size_t ein_state_size(void) { return retro_serialize_size(); }
EMSCRIPTEN_KEEPALIVE int ein_save_state(void *data, size_t size) { return retro_serialize(data, size); }
EMSCRIPTEN_KEEPALIVE int ein_load_state(const void *data, size_t size) { return retro_unserialize(data, size); }
