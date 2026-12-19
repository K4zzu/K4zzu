// El agujero negro como lente gravitatoria, aplicada al mezclar las capas del escenario.
//
// Lo que queda detrás de él no se ve a través de su centro (de ahí no escapa la luz) y lo que
// pasa cerca aparece desplazado hacia fuera y estirado, tanto más cuanto más alineado está.
// Fórmula de una lente puntual: un punto que estaría a distancia `r` del centro se ve a
// `ρ = r + rE² / r`, donde `rE` es el radio de Einstein. Por dentro de `2·rE` no llega imagen.

// Radio de Einstein respecto al de la sombra del agujero negro
const EINSTEIN = 0.85;
// La deformación se desvanece entre estas distancias (en radios de Einstein) y fuera ya no se aplica
const FADE = [3, 6];
// Anillos concéntricos con los que se aproxima la deformación
const RINGS = 10;
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/**
 * Dibuja `image` en (x, y) deformada por una lente en (hx, hy) cuya sombra mide `shadow` px de radio.
 * El contexto conserva su modo de mezcla.
 */
export function drawLensed(ctx, image, x, y, hx, hy, shadow) {
  const rE = shadow * EINSTEIN;
  const inner = 2 * rE;
  const outer = FADE[1] * rE;
  // Si la imagen no llega a la zona de la lente, se dibuja tal cual
  const nearX = Math.max(x, Math.min(hx, x + image.width));
  const nearY = Math.max(y, Math.min(hy, y + image.height));
  if (Math.hypot(nearX - hx, nearY - hy) > outer) {
    ctx.drawImage(image, x, y);
    return;
  }

  // Fuera de la zona de la lente: sin cambios
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, image.width, image.height);
  ctx.arc(hx, hy, outer, 0, Math.PI * 2, true);
  ctx.clip();
  ctx.drawImage(image, x, y);
  ctx.restore();

  // Dentro: anillos, cada uno ampliado desde el centro lo que le corresponde. Más finos cerca del centro.
  for (let i = 0; i < RINGS; i++) {
    const r0 = inner * (outer / inner) ** (i / RINGS);
    const r1 = inner * (outer / inner) ** ((i + 1) / RINGS);
    const rho = (r0 + r1) / 2;
    // Qué parte de la distancia aparente corresponde a la real (0,5 justo en el borde interior, 1 lejos)
    const exact = (1 + Math.sqrt(Math.max(0, 1 - (inner * inner) / (rho * rho)))) / 2;
    const ratio = 1 - (1 - exact) * (1 - smooth((rho / rE - FADE[0]) / (FADE[1] - FADE[0])));
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy, r1, 0, Math.PI * 2);
    ctx.arc(hx, hy, r0, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.translate(hx, hy);
    ctx.scale(1 / ratio, 1 / ratio);
    ctx.translate(-hx, -hy);
    ctx.drawImage(image, x, y);
    ctx.restore();
  }
}
