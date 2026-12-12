// Optional sprite skin for the player. A skin is a sprite sheet plus a JSON
// manifest served from /skins/player/ (web/public/skins/, git-ignored, so
// whatever art is dropped there stays local). Without one, the renderer
// falls back to the procedural placeholder character.

import type { Pose } from './playerDefs';

export const SKIN_MANIFEST_URL = '/skins/player/manifest.json';

/** One frame: rectangle on the sheet, plus the pixel in it that sits on the player's position (default: centre). */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  ox?: number;
  oy?: number;
}

export interface Animation {
  frames: Frame[];
  /** Frames per second at normal speed. Default 10. */
  fps?: number;
  /** Speed the animation up with the player's ground speed (walk/run/roll). Default false. */
  speedScaled?: boolean;
  /** Loop, or hold the last frame. Default true. */
  loop?: boolean;
  /** Rotate the frame with the ground angle. Default: true for walk/run/dash. */
  rotate?: boolean;
}

export interface SkinManifest {
  /** Sheet path, relative to the manifest. */
  image: string;
  animations: Partial<Record<Pose, Animation>>;
}

export interface Skin {
  image: CanvasImageSource;
  animations: Partial<Record<Pose, Animation>>;
}

export interface EHZBackground {
  sky: HTMLImageElement;
  lake: HTMLImageElement;
  hills: HTMLImageElement;
  layers: readonly HTMLImageElement[];
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Loads the bundled Emerald Hill Zone parallax assets. */
export async function loadEHZBackground(): Promise<EHZBackground | null> {
  try {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
    const images = await Promise.all(letters.map((letter) => loadImage(`/art/ehz/EHZ_BG_${letter}.png`)));
    return {
      sky: images[0],
      lake: images[1],
      hills: images[2],
      layers: images.slice(3),
    };
  } catch (e) {
    console.warn('EHZ background assets failed to load; using fallback background.', e);
    return null;
  }
}

/** Index of the frame to show after `time` seconds of an animation. */
export function frameIndex(anim: Animation, time: number): number {
  const n = anim.frames.length;
  if (n <= 1) return 0;
  const i = Math.floor(Math.max(0, time) * (anim.fps ?? 10));
  return anim.loop === false ? Math.min(i, n - 1) : i % n;
}

/** Checks a parsed manifest; returns an error message or null. */
export function validateManifest(m: unknown): string | null {
  if (typeof m !== 'object' || m === null) return 'manifest is not an object';
  const o = m as Record<string, unknown>;
  if (typeof o.image !== 'string' || !o.image) return '"image" must be a non-empty string';
  if (typeof o.animations !== 'object' || o.animations === null) return '"animations" must be an object';
  for (const [pose, anim] of Object.entries(o.animations as Record<string, unknown>)) {
    const a = anim as Animation;
    if (!a || !Array.isArray(a.frames) || a.frames.length === 0) return `animation "${pose}" needs a non-empty "frames" array`;
    for (const f of a.frames) {
      if (![f.x, f.y, f.w, f.h].every((v) => typeof v === 'number' && Number.isFinite(v)) || f.w <= 0 || f.h <= 0) {
        return `animation "${pose}" has a frame without valid x, y, w, h`;
      }
    }
  }
  return null;
}

/** Loads the skin if one is installed; resolves to null (placeholder art) otherwise. */
export async function loadSkin(url = SKIN_MANIFEST_URL): Promise<Skin | null> {
  try {
    const res = await fetch(url);
    // Vite's dev server answers unknown paths with index.html, so check the type.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const manifest = (await res.json()) as SkinManifest;
    const error = validateManifest(manifest);
    if (error) {
      console.warn(`Player skin ignored: ${error}`);
      return null;
    }
    const image = new Image();
    image.src = new URL(manifest.image, new URL(url, location.href)).href;
    await image.decode();
    return { image, animations: manifest.animations };
  } catch (e) {
    console.warn('Player skin failed to load; using placeholder art.', e);
    return null;
  }
}
