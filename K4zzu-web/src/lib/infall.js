// La caída al agujero negro, como deformación de la imagen. Cada punto cae hacia el centro tanto
// más deprisa cuanto más cerca está (velocidad ∝ 1 / r), así que lo que estaba a distancia `R`
// pasa a estar a `r = √(R² − S²)`, donde `S` crece con el tiempo: lo que estaba a menos de `S` ya ha
// sido tragado. El resultado es el de las mareas de un agujero negro: las cosas se estiran hacia el
// centro (tanto más cuanto más cerca) y se estrechan de lado, y además giran en torno a él.
//
// Se hace píxel a píxel: para cada punto de destino se busca de qué punto del original viene.

export function createInfall() {
  let key = '';
  // Distancia al centro de cada píxel (entera), y por cada distancia: factor de escala y giro
  let radius = null;
  let maxRadius = 0;
  let scale = null;
  let cos = null;
  let sin = null;
  let out = null;

  return {
    /**
     * Deforma lo dibujado en `ctx` (de w × h px) hacia el centro (hx, hy).
     * @param {number} S      radio (px) de lo ya tragado
     * @param {number} swirl  giro máximo (rad), que se da junto al centro
     */
    apply(ctx, w, h, hx, hy, S, swirl) {
      const cx = Math.round(hx);
      const cy = Math.round(hy);
      const nextKey = `${w}x${h}@${cx},${cy}`;
      if (nextKey !== key) {
        key = nextKey;
        radius = new Uint16Array(w * h);
        maxRadius = 0;
        for (let y = 0, i = 0; y < h; y++) {
          const dy = y - cy;
          for (let x = 0; x < w; x++, i++) {
            const r = Math.round(Math.sqrt((x - cx) * (x - cx) + dy * dy));
            radius[i] = r;
            if (r > maxRadius) maxRadius = r;
          }
        }
        scale = new Float32Array(maxRadius + 1);
        cos = new Float32Array(maxRadius + 1);
        sin = new Float32Array(maxRadius + 1);
        out = ctx.createImageData(w, h);
      }
      for (let r = 0; r <= maxRadius; r++) {
        const from = Math.sqrt(r * r + S * S);
        scale[r] = r > 0 ? from / r : 0;
        // El giro es mayor cuanto más ha caído el punto (cerca del centro)
        const near = S / (from || 1);
        const angle = swirl * near * near;
        cos[r] = Math.cos(angle);
        sin[r] = Math.sin(angle);
      }
      const src = new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer);
      const dst = new Uint32Array(out.data.buffer);
      for (let y = 0, i = 0; y < h; y++) {
        const dy = y - cy;
        for (let x = 0; x < w; x++, i++) {
          const r = radius[i];
          const k = scale[r];
          const dx = x - cx;
          const sx = (cx + (dx * cos[r] - dy * sin[r]) * k + 0.5) | 0;
          const sy = (cy + (dx * sin[r] + dy * cos[r]) * k + 0.5) | 0;
          dst[i] = k > 0 && sx >= 0 && sy >= 0 && sx < w && sy < h ? src[sy * w + sx] : 0;
        }
      }
      ctx.putImageData(out, 0, 0);
    },
  };
}
