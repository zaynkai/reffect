import { describe, expect, it, vi } from 'vitest';
import { drawUpright } from '../../src/host/thumbnails';
import type { PictureFrame } from '../../src/host/picture';

const fakeCtx = () => ({
  fillStyle: '', save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(),
});
const frame = (w: number, h: number) => ({ displayWidth: w, displayHeight: h, timestamp: 0, close() {} }) as unknown as PictureFrame;
const drawn = (c: ReturnType<typeof fakeCtx>) => c.drawImage.mock.calls[0]!.slice(1) as number[]; // x, y, w, h

describe('drawUpright', () => {
  it('covers the canvas by default, keeping proportions (a portrait picture on a landscape canvas is magnified and cropped)', () => {
    const c = fakeCtx();
    drawUpright(c as never, frame(1080, 1920), 1920, 1080, 0);
    const [, , w, h] = drawn(c);
    expect(w! / h!).toBeCloseTo(1080 / 1920, 6);
    expect(w).toBeCloseTo(1920, 6); // fills the width
  });

  it('draws at exactly the box size, with the picture\'s own proportions, centred, even when it is bigger than the canvas', () => {
    const c = fakeCtx();
    drawUpright(c as never, frame(1080, 1920), 1920, 1080, 0, { clear: false, box: { w: 1080 } });
    const [x, y, w, h] = drawn(c);
    expect([w, h]).toEqual([1080, 1920]); // actual size: not stretched, not fitted to the canvas
    expect([x, y]).toEqual([-540, -960]); // centred on the translated origin
    expect(c.fillRect).not.toHaveBeenCalled();
  });

  it('measures the box on the upright picture, after the quarter turn', () => {
    const c = fakeCtx();
    drawUpright(c as never, frame(1920, 1080), 1000, 1000, 90, { clear: false, box: { w: 540 } }); // upright it is 1080 wide and 1920 tall
    const [, , w, h] = drawn(c);
    expect([w, h]).toEqual([960, 540]); // drawn before the turn: half size, so the upright picture ends up 540 wide
  });
});
