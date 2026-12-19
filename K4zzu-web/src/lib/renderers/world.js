import { landAt } from '../earthLand.js';

// The Earth (oceans, its real continents, drifting clouds, a thin atmosphere and the moon),
// drawn with the same per-cell "heat -> glyph + colour" technique as black-hole.js
export function createWorldRenderer(cv, opts) {
  const W = opts().width || 1080, H = opts().height || 960, CW = 7, CH = 11, COLS = Math.floor((W - 2) / 7), ROWS = Math.floor((H - 2) / 11), OX = 1, OY = 1, N = COLS * ROWS, FPS = 30;
  const { sin, cos, exp, sqrt, atan2, log, pow, abs, floor, min, max } = Math;
  const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  const hash = (i, s) => { const v = sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - floor(v); };

  const LV = ['1il!;:', 'rtfjcvxz=+', 'aeoun0{}[]<>', '08B$#&%Q'];
  const chars = [], cmap = {};
  for (const c of LV.join('') + '.*+') if (!(c in cmap)) { cmap[c] = chars.length; chars.push(c); }
  const LVI = LV.map(s => Array.from(s, c => cmap[c]));
  const ac = document.createElement('canvas'); ac.width = CW * chars.length; ac.height = CH;
  const ax = ac.getContext('2d', { willReadFrequently: true });
  ax.font = '12px Consolas, Menlo, monospace'; ax.textAlign = 'center'; ax.textBaseline = 'alphabetic'; ax.fillStyle = '#fff';
  chars.forEach((c, k) => ax.fillText(c, k * CW + CW / 2, 9));
  const aimg = ax.getImageData(0, 0, ac.width, CH).data;
  const CELLPX = CW * CH, atlas = new Uint8Array(chars.length * CELLPX);
  for (let k = 0; k < chars.length; k++) for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++)
    atlas[k * CELLPX + y * CW + x] = aimg[(y * ac.width + k * CW + x) * 4 + 3];

  const X = new Float32Array(N), Y = new Float32Array(N), HC = new Uint16Array(N), HS = new Float32Array(N), HD = new Float32Array(N), SP = new Float32Array(N);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    // opts().window (optional): this canvas is only a window (left, top, in px) onto a larger scene of fullW x fullH
    const win = opts().window;
    X[i] = win ? (win.left + OX + (c + 0.5) * CW - win.fullW / 2) / win.fullH : ((c + 0.5) / COLS - 0.5) * (W / H);
    Y[i] = win ? (win.top + OY + (r + 0.5) * CH - win.fullH / 2) / win.fullH : (r + 0.5) / ROWS - 0.5;
    HC[i] = floor(hash(i, 1) * 997); HS[i] = hash(i, 2); HD[i] = hash(i, 3); SP[i] = hash(i, 4) * Math.PI * 2;
  }
  const OFX = new Float32Array(N), OFY = new Float32Array(N), VX = new Float32Array(N), VY = new Float32Array(N);
  let pmx = NaN, pmy = NaN, live = false;

  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const octx = off.getContext('2d'), img = octx.createImageData(W, H), D = img.data;
  for (let i = 3; i < D.length; i += 4) D[i] = 255;
  const half = document.createElement('canvas'); half.width = W / 2; half.height = H / 2;
  const hctx = half.getContext('2d'), ctx = cv.getContext('2d'), hasFilter = typeof ctx.filter === 'string';

  // glyphs painted in the current frame (shown as "letters" in the page's telemetry)
  let painted = 0;
  const paint = (i, gi, r, g, b) => {
    const col = i % COLS, row = (i - col) / COLS;
    const bx = OX + col * CW + Math.round(OFX[i]), by = OY + row * CH + Math.round(OFY[i]);
    if (bx < 0 || by < 0 || bx > W - CW || by > H - CH) return;
    painted++;
    let p = (by * W + bx) * 4, a = gi * CELLPX;
    for (let y = 0; y < CH; y++, p += (W - CW) * 4) for (let x = 0; x < CW; x++, p += 4, a++) {
      const m = atlas[a]; if (!m) continue;
      const k = m / 255, vr = r * k, vg = g * k, vb = b * k;
      if (vr > D[p]) D[p] = vr; if (vg > D[p + 1]) D[p + 1] = vg; if (vb > D[p + 2]) D[p + 2] = vb;
    }
  };

  const RP = 0.19, TILT = 23 * Math.PI / 180, CA = cos(TILT), SA = sin(TILT);
  const Lx = -0.56, Ly = -0.48, Lz = 0.675;
  // palettes (dark -> bright)
  const SEA = [[14, 34, 96], [22, 66, 150], [36, 104, 196], [70, 150, 226], [150, 206, 246]];
  const LAND = [[34, 84, 40], [58, 128, 56], [104, 172, 72], [168, 204, 96], [226, 226, 150]];
  const ICE = [[92, 104, 122], [142, 156, 172], [188, 200, 212], [224, 232, 238], [250, 252, 255]];
  const AIR = [[20, 44, 110], [34, 78, 168], [60, 122, 214], [112, 172, 240], [190, 224, 255]];
  const ROCK = [[58, 58, 66], [104, 104, 112], [160, 160, 168], [208, 208, 212], [246, 246, 240]];
  // the moon's orbit, in planet radii, seen almost edge-on
  const MOON_R = 0.18, MOON_ORBIT = 1.55, MOON_FLAT = 0.3;
  let frame = 0, lastF = -9;

  // meridian (radians) facing the viewer when the world appears: the Americas
  const START_LON = -1.25, TAU = Math.PI * 2;

  const render = () => {
    painted = 0;
    const t = frame / FPS, trail = opts().trail ?? 0.4;
    // fade the previous frame (the trail); most of the canvas is black, and black needs no fading
    for (let i = 0; i < D.length; i += 4) { if (D[i] | D[i + 1] | D[i + 2]) { D[i] *= trail; D[i + 1] *= trail; D[i + 2] *= trail; } }
    const ms = opts().mouse, mOn = !!ms && ms.a > 0.5;
    let spd = 0, mvx = 0, mvy = 0, mpx = 0, mpy = 0, RAD = 85;
    if (mOn) {
      mpx = ms.x * H + W / 2; mpy = (ms.y + 0.5) * H;
      if (pmx === pmx) { mvx = max(-50, min(50, mpx - pmx)); mvy = max(-50, min(50, mpy - pmy)); spd = min(50, sqrt(mvx * mvx + mvy * mvy)); }
      pmx = mpx; pmy = mpy;
      if (ms.a > 1.6) { spd = max(spd, 34); RAD = 160; }
    } else pmx = NaN;
    const push = spd > 0.6;
    if (push || live) {
      live = false;
      for (let i = 0, rr = 0; rr < ROWS; rr++) for (let cc = 0; cc < COLS; cc++, i++) {
        let ox = OFX[i], oy = OFY[i], vx = VX[i], vy = VY[i];
        if (push) {
          const ddx = OX + cc * CW + 3.5 + ox - mpx, ddy = OY + rr * CH + 5.5 + oy - mpy, d2 = ddx * ddx + ddy * ddy;
          if (d2 < RAD * RAD) {
            const d = sqrt(d2) || 1, f = 1 - d / RAD, k = f * f * spd;
            vx += ddx / d * k * 0.5 + mvx * f * 0.25 + (HS[i] - 0.5) * k * 0.6;
            vy += ddy / d * k * 0.5 + mvy * f * 0.25 + (HD[i] - 0.5) * k * 0.6;
          }
        }
        if (ox === 0 && oy === 0 && vx === 0 && vy === 0) continue;
        vx = (vx - ox * 0.03) * 0.9; vy = (vy - oy * 0.03) * 0.9; ox += vx; oy += vy;
        if (abs(ox) < 0.3 && abs(oy) < 0.3 && abs(vx) < 0.05 && abs(vy) < 0.05) ox = oy = vx = vy = 0; else live = true;
        OFX[i] = ox; OFY[i] = oy; VX[i] = vx; VY[i] = vy;
      }
    }
    const grow = min(1, t / 2.6), starIn = min(1, t / 0.6);
    // centre: where the world is drawn (scene units), its scale k and amp (0..1), which dissolves it in and out
    const pc = opts().centre || {}, pcx = pc.x || 0, pcy = pc.y || 0, pk = pc.k || 1, amp = min(grow, pc.amp ?? 1);
    // opts().stars: a projected star field ({L, g} per cell, see starfield.js), false for no stars, or unset for the built-in fixed ones
    const sf = opts().stars, sfOn = !!sf && sf.L.length === N;
    const spin = t * 0.16, ma = t * 0.3;
    // moon position (planet-centred, in scene units); it passes behind the planet on the far half of its orbit
    const mu = MOON_ORBIT * RP * cos(ma), mv = MOON_ORBIT * RP * MOON_FLAT * sin(ma);
    const mx = mu * CA - mv * SA, my = mu * SA + mv * CA, mr = MOON_R * RP, moonBehind = sin(ma) < 0;
    for (let i = 0; i < N; i++) {
      const x = (X[i] - pcx) / pk, y = (Y[i] - pcy) / pk, r = sqrt(x * x + y * y) || 1e-6, inP = r < RP;
      let h = 0, ph = 0, pal = SEA, solid = false;
      if (inP) {
        const nx = x / RP, ny = y / RP, z = sqrt(1 - nx * nx - ny * ny), diff = max(0, nx * Lx + ny * Ly + z * Lz);
        // latitude / longitude on the tilted, slowly rotating globe
        const lat = -nx * SA + ny * CA, lon = atan2(nx * CA + ny * SA, z) - spin, cl = sqrt(max(0, 1 - lat * lat));
        // continents: the real ones, from a land mask (lat grows downwards on screen, so north is -lat);
        // START_LON is the meridian facing the viewer at t = 0
        const geoLat = Math.asin(max(-1, min(1, -lat))), geoLon = lon + START_LON;
        const land = landAt(geoLon, geoLat) - 0.32;
        // ice: Arctic sea ice, and the land of Antarctica and Greenland
        const wl = ((geoLon % TAU) + TAU + Math.PI) % TAU - Math.PI;
        const frozen = land > 0.18 && (geoLat < -1.05 || (geoLat > 1.03 && wl > -1.3 && wl < -0.3));
        const cap = frozen ? 1 : -lat - (0.955 + 0.012 * sin(lon * 5));
        // clouds drift a little faster than the ground
        const cloud = sin((lon + t * 0.05) * 2.6 + lat * 3.4 + 1.2 * sin(lat * 6 + t * 0.07)) + 0.6 * sin((lon + t * 0.05) * 5.2 - lat * 7.1);
        let pat;
        if (cap > 0) { pal = ICE; pat = 0.9 + 0.1 * sin(lon * 13); }
        else if (land > 0.18) { pal = LAND; pat = 0.8 + 0.16 * min(1, (land - 0.18) * 2) + 0.06 * sin(lon * 23 + lat * 31); }
        else { pal = SEA; pat = 0.36 + 0.05 * sin(lon * 9 + lat * 14) + 0.3 * pow(max(0, nx * -0.42 + ny * -0.36 + z * 0.83), 14); }
        if (cloud > 1.36 && cap <= 0) { pal = ICE; pat = 0.72 + 0.25 * min(1, (cloud - 1.36) * 3); }
        h = min(1, (0.05 + 0.95 * pow(diff, 0.75)) * pat + 0.3 * pow(1 - z, 3) * diff);
        ph = lon * 3 * cl + lat * 2; solid = true;
      } else if (r < RP + 0.09) {
        // thin blue atmosphere, brighter on the lit side
        h = 0.34 * exp(-(r - RP) / 0.016) * (0.3 + 0.7 * max(0, min(1, (x * Lx + y * Ly) / r * 1.2 + 0.35)));
        pal = AIR; ph = atan2(y, x) + t * 0.2;
      }
      // the moon: a small grey sphere lit from the same side
      const dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
      if (d2 < mr * mr && !(moonBehind && inP)) {
        const qx = dx / mr, qy = dy / mr, qz = sqrt(1 - qx * qx - qy * qy), dm = max(0, qx * Lx + qy * Ly + qz * Lz);
        h = min(1, (0.04 + 0.96 * pow(dm, 0.65)) * (0.8 + 0.2 * sin(qx * 9 + qy * 7)));
        pal = ROCK; ph = qx * 3 + qy * 2; solid = true;
      }
      h *= ss(0, 1, amp * 1.6 - HD[i] * 0.6);
      if (h >= 0.07) {
        const set = LVI[min(3, floor(h * 3.6))], n = set.length;
        const gi = set[(((HC[i] + floor(ph * 1.6)) % n) + n) % n];
        const c = pal[h < 0.12 ? 0 : h < 0.26 ? 1 : h < 0.5 ? 2 : h < 0.76 ? 3 : 4], L = min(1, 0.55 + 0.6 * h);
        paint(i, gi, c[0] * L, c[1] * L, c[2] * L);
      } else if (!solid && (sfOn ? sf.L[i] > 0 : sf === undefined && HS[i] < 0.003)) {
        const L = (sfOn ? sf.L[i] : 0.55 + 0.35 * sin(t * 2.2 + SP[i])) * starIn, k = sfOn ? sf.g[i] : HC[i] % 3;
        paint(i, cmap[k === 0 ? '.' : k === 1 ? '*' : '+'], 220 * L, 228 * L, 255 * L);
      }
    }
    octx.putImageData(img, 0, 0);
    compose();
  };

  const compose = () => {
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
    ctx.drawImage(off, 0, 0);
    if (opts().glow ?? true) {
      ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
      hctx.globalCompositeOperation = 'copy';
      hctx.filter = hasFilter ? 'blur(2.5px)' : 'none'; hctx.drawImage(off, 0, 0, W / 2, H / 2);
      ctx.globalAlpha = 0.75; ctx.drawImage(half, 0, 0, W, H);
      if (hasFilter) { hctx.filter = 'blur(11px)'; hctx.drawImage(off, 0, 0, W / 2, H / 2); ctx.globalAlpha = 0.45; ctx.drawImage(half, 0, 0, W, H); }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
  };

  return {
    glyphs: () => painted,
    renderAt(f) {
      if (f === lastF) { compose(); return; }
      frame = f; render(); lastF = f;
    }
  };
}
