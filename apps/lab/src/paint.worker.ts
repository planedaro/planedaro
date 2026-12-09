/**
 * Material painter running off the main thread (OffscreenCanvas).
 * K0 proof: a riveted copper-plate hull, the kind of "painted" surface the craft layer will produce.
 * Everything that must survive GLB export is painted into textures like this one.
 */

type Req = { width: number; height: number; seed: number };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

self.addEventListener('message', (e: MessageEvent<Req>) => {
  const { width: w, height: h, seed } = e.data;
  const canvas = new OffscreenCanvas(w, h);
  const x = canvas.getContext('2d')!;
  const rnd = rng(seed);
  x.fillStyle = '#6e3a20';
  x.fillRect(0, 0, w, h);
  const rows = 9;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const n = Math.max(4, Math.round(18 * Math.sin(((r + 0.5) / rows) * Math.PI)));
    const pw = w / n;
    const off = r % 2 ? pw / 2 : 0;
    for (let c = -1; c < n + 1; c++) {
      const k = rnd();
      const px = c * pw + off;
      const py = r * rowH;
      const g = x.createLinearGradient(px, py, px + pw, py + rowH);
      g.addColorStop(0, `rgb(${170 + k * 40}, ${92 + k * 24}, ${52 + k * 12})`);
      g.addColorStop(1, `rgb(${128 + k * 30}, ${66 + k * 18}, ${36 + k * 10})`);
      x.fillStyle = g;
      x.fillRect(px + 3, py + 3, pw - 6, rowH - 6);
      // rivets along the plate edges
      x.fillStyle = 'rgba(232, 196, 120, 0.9)';
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        x.beginPath();
        x.arc(px + 8 + t * (pw - 16), py + 8, 2.2, 0, Math.PI * 2);
        x.arc(px + 8 + t * (pw - 16), py + rowH - 8, 2.2, 0, Math.PI * 2);
        x.fill();
      }
      // grime streaks
      x.fillStyle = 'rgba(30, 18, 10, 0.18)';
      for (let i = 0; i < 3; i++) {
        const sx = px + rnd() * pw;
        x.fillRect(sx, py + rowH * 0.3, 1 + rnd() * 3, rowH * (0.3 + rnd() * 0.5));
      }
    }
  }
  const bitmap = canvas.transferToImageBitmap();
  (self as unknown as Worker).postMessage(bitmap, [bitmap]);
});
