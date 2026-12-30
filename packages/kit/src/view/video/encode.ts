/**
 * Pictures from a canvas into a video file (0.4), with the browser's own encoder (WebCodecs): every
 * picture is drawn and encoded in its own time, so a slow device makes the same smooth film as a
 * fast one, only later. H.264 in an MP4 where the browser has it, else VP9 or VP8 in a WebM.
 */
import { mp4File, type EncodedPicture } from './mp4';
import { webmFile } from './webm';

/** A finished film. */
export interface Film {
  bytes: Uint8Array;
  type: 'video/mp4' | 'video/webm';
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  fps: number;
  seconds: number;
}

/** Thrown when this browser has no encoder for a film of the size asked for. */
export class NoVideoError extends Error {
  constructor() {
    super('planedaro: this browser cannot encode video of this size (WebCodecs with H.264, VP9 or VP8)');
    this.name = 'NoVideoError';
  }
}

const CODECS = [
  // H.264 High and Baseline, for full HD and for bigger pictures; then the open codecs.
  { codec: 'avc1.640028', kind: 'h264' },
  { codec: 'avc1.640033', kind: 'h264' },
  { codec: 'avc1.42E028', kind: 'h264' },
  { codec: 'avc1.42E033', kind: 'h264' },
  { codec: 'vp09.00.50.08', kind: 'vp9' },
  { codec: 'vp8', kind: 'vp8' },
] as const;

type Choice = { config: VideoEncoderConfig; kind: (typeof CODECS)[number]['kind'] };

/** Bits per pixel and picture: high enough for clean gradients and small leaves. */
const BITS = 0.19;

/** The first encoder setting this browser takes for a film, or null. */
export async function pickEncoder(width: number, height: number, fps: number): Promise<Choice | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const { codec, kind } of CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      framerate: fps,
      bitrate: Math.round(width * height * fps * BITS),
      latencyMode: 'quality',
      ...(kind === 'h264' ? { avc: { format: 'avc' } } : {}),
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, kind };
    } catch {
      // A browser may throw for a codec it does not know: try the next.
    }
  }
  return null;
}

/** Whether this browser can make a film of this size (full HD, upright, unless told otherwise). */
export async function canFilm(width = 1080, height = 1920, fps = 30): Promise<boolean> {
  return (await pickEncoder(width, height, fps)) !== null;
}

/** Lets the page answer clicks between two pictures; unlike a timer it is not slowed in a hidden tab. */
function breathe(): Promise<void> {
  return new Promise((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      ok();
    };
    c.port2.postMessage(0);
  });
}

/** Options of `encodeFilm()`. */
export interface EncodeOptions {
  fps: number;
  /** How many pictures the film has. */
  pictures: number;
  /** Draws picture `i` on the canvas. */
  draw(i: number): void;
  signal?: AbortSignal | undefined;
  /** 0..1 after every picture. */
  onProgress?: ((done: number) => void) | undefined;
}

/** How many pictures may wait for the encoder: more would only fill the memory. */
const QUEUE = 3;

/** Draws and encodes a film from `canvas` (even width and height). */
export async function encodeFilm(canvas: HTMLCanvasElement, opts: EncodeOptions): Promise<Film> {
  const { width, height } = canvas;
  const { fps, pictures: count, signal } = opts;
  signal?.throwIfAborted();
  const choice = await pickEncoder(width, height, fps);
  if (!choice) throw new NoVideoError();
  const out: EncodedPicture[] = [];
  let description: Uint8Array | null = null;
  let broken: unknown = null;
  let wake: (() => void) | null = null;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const d = meta?.decoderConfig?.description;
      if (d)
        description = ArrayBuffer.isView(d)
          ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
          : new Uint8Array(d).slice();
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      out.push({ data, key: chunk.type === 'key', shown: Math.round((chunk.timestamp * fps) / 1e6) });
      wake?.();
    },
    error(e) {
      broken = e;
      wake?.();
    },
  });
  try {
    encoder.configure(choice.config);
    for (let i = 0; i < count; i++) {
      await breathe();
      signal?.throwIfAborted();
      while (!broken && encoder.encodeQueueSize > QUEUE)
        await new Promise<void>((ok) => {
          wake = ok;
          // Some encoders say nothing until they are asked again.
          setTimeout(ok, 50);
        });
      if (broken) throw broken;
      signal?.throwIfAborted();
      opts.draw(i);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      opts.onProgress?.((i + 1) / count);
    }
    await encoder.flush();
    if (broken) throw broken;
    signal?.throwIfAborted();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  const info = { width, height, fps };
  const seconds = count / fps;
  if (choice.kind === 'h264') {
    if (!description) throw new Error('planedaro: the encoder gave no H.264 configuration');
    return { bytes: mp4File(out, description, info), type: 'video/mp4', extension: 'mp4', ...info, seconds };
  }
  return { bytes: webmFile(out, choice.kind, info), type: 'video/webm', extension: 'webm', ...info, seconds };
}
