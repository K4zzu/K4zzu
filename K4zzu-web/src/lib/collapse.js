// El colapso con el que termina el recorrido completo (tour): el agujero negro se lo traga todo
// (estrellas, astros y, al final, a sí mismo), hay un destello, queda el vacío, y la página vuelve
// a nacer: primero las estrellas, poco a poco, y luego el agujero negro con su animación de entrada.
//
// Todo son tiempos en ms desde que empieza el colapso.

// Duración de la absorción, y cuánto antes de acabar empieza a encogerse el propio agujero negro
export const SUCK_MS = 4600;
const IMPLODE_MS = 1000;
// Destello al terminar de absorberlo todo, y oscuridad total que le sigue
const FLASH_MS = 800;
const DARK_MS = 1100;
// Las estrellas vuelven poco a poco; a mitad de camino empieza a salir el agujero negro
const STARS_MS = 3400;
/** Momento en que empiezan a volver las estrellas. */
export const REBIRTH_AT = SUCK_MS + FLASH_MS + DARK_MS;
/** Momento en que el agujero negro (y el texto de la portada) vuelven a empezar. */
export const HOLE_AT = REBIRTH_AT + 1500;
/** Fin: la página está otra vez como recién cargada. */
export const COLLAPSE_END = REBIRTH_AT + STARS_MS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Estado del colapso en el instante `ms`.
 * - sink:   0..1, cuánto ha caído todo hacia el agujero negro
 * - stars:  lo mismo para las estrellas, que acaban un poco antes
 * - hole:   tamaño del agujero negro (1 normal; crece un poco al tragar y acaba en 0)
 * - flash:  0..1, intensidad del destello
 * - gain:   0..1, cuántas estrellas hay (0 en el vacío)
 * - over:   true cuando ya se lo ha tragado todo
 * - empty:  true mientras no hay agujero negro (del destello a su reaparición)
 * - ui:     0..1, visibilidad del texto, el menú y la telemetría
 */
export function collapseAt(ms, out = {}) {
  const q = clamp01(ms / SUCK_MS);
  // La caída se acelera: empieza despacio y termina de golpe
  out.sink = q * q * (0.35 + 0.65 * q);
  // Las estrellas terminan de caer un poco antes: lo último que queda es el agujero negro
  const qs = clamp01(q / 0.88);
  out.stars = qs * qs * (0.35 + 0.65 * qs);
  const implode = clamp01((ms - (SUCK_MS - IMPLODE_MS)) / IMPLODE_MS);
  out.hole = ms >= SUCK_MS ? 0 : (1 + 0.14 * q) * (1 - implode ** 3);
  const f = (ms - (SUCK_MS - 90)) / FLASH_MS;
  out.flash = f <= 0 || f >= 1 ? 0 : f < 0.14 ? f / 0.14 : (1 - (f - 0.14) / 0.86) ** 2;
  out.gain = ms < SUCK_MS ? 1 : clamp01((ms - REBIRTH_AT) / STARS_MS);
  out.over = ms >= SUCK_MS;
  out.empty = out.over && ms < HOLE_AT;
  out.ui = ms < HOLE_AT ? 1 - clamp01(ms / 900) : 1;
  return out;
}
