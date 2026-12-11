import { describe, expect, it } from 'vitest';
import { frameIndex, validateManifest } from '../src/engine/sprites';

const f = { x: 0, y: 0, w: 8, h: 8 };

describe('frameIndex', () => {
  it('loops by default', () => {
    const a = { frames: [f, f, f], fps: 10 };
    expect(frameIndex(a, 0)).toBe(0);
    expect(frameIndex(a, 0.15)).toBe(1);
    expect(frameIndex(a, 0.35)).toBe(0);
  });
  it('holds the last frame when not looping', () => {
    expect(frameIndex({ frames: [f, f], fps: 10, loop: false }, 5)).toBe(1);
  });
  it('handles single frames', () => {
    expect(frameIndex({ frames: [f] }, 99)).toBe(0);
  });
});

describe('validateManifest', () => {
  it('accepts a minimal manifest', () => {
    expect(validateManifest({ image: 'sheet.png', animations: { idle: { frames: [f] } } })).toBeNull();
  });
  it('rejects bad frames', () => {
    expect(validateManifest({ image: 'a.png', animations: { idle: { frames: [{ x: 0, y: 0, w: 0, h: 4 }] } } })).toMatch(/idle/);
    expect(validateManifest({ image: 'a.png', animations: { run: { frames: [] } } })).toMatch(/run/);
    expect(validateManifest({ animations: {} })).toMatch(/image/);
  });
});
