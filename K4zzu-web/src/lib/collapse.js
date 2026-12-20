// El colapso con el que termina el recorrido completo (ver flyover.js): el agujero negro se lo
// traga todo. Primero el mundo (estrellas y astros), que se estira y se retuerce al caer; luego se
// consume a sí mismo; hay un destello, queda el vacío, y la página vuelve a nacer: las estrellas
// poco a poco y, entre ellas, el agujero negro con su animación de entrada.
//
// Todo son tiempos en ms desde que empieza el colapso.

/** Distancia (unidades del mundo) desde la que la cámara ve empezar el colapso: ahí la deja el vuelo. */
export const COLLAPSE_DISTANCE = 5;
// El mundo cae al agujero negro
const WORLD_MS = 8200;
// El agujero negro se traga a sí mismo
const HOLE_MS = 1300;
/** Momento en que ya no queda nada. */
export const SUCK_MS = WORLD_MS + HOLE_MS;
// Destello (empieza un instante antes de que desaparezca el último resto) y oscuridad posterior
const FLASH_MS = 1500;
const FLASH_LEAD = 120;
const DARK_MS = 700;
// Las estrellas vuelven poco a poco; entre ellas empieza a salir el agujero negro
const STARS_MS = 5600;
/** Momento en que empiezan a volver las estrellas. */
export const REBIRTH_AT = SUCK_MS + FLASH_MS - FLASH_LEAD + DARK_MS;
/** Momento en que el agujero negro (y el texto de la portada) vuelven a empezar. */
export const HOLE_AT = REBIRTH_AT + 1900;
// Lo que tardan en volver, sin saltos, el agujero negro y la interfaz
const HOLE_FADE_MS = 2200;
const UI_FADE_MS = 2400;
/** Fin: la página está otra vez como recién cargada. */
export const COLLAPSE_END = REBIRTH_AT + STARS_MS;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/**
 * Estado del colapso en el instante `ms`.
 * - progress: 0..1, avance de la fase en la que cae el mundo
 * - away:    0..1, cuánto se ha alejado la cámara del agujero negro
 * - pull:    0..1, cuánto se ha tragado del mundo: la imagen se deforma hacia el centro (infall.js)
 * - implode: 0..1, lo mismo para el propio agujero negro, cuando ya no queda nada más
 * - shake:   0..1, vibración de la cámara
 * - flash:   0..1, avance del destello (0 = no hay)
 * - gain:    0..1, cuántas estrellas hay (0 en el vacío)
 * - over:    true cuando ya se lo ha tragado todo
 * - empty:   true mientras no hay agujero negro (del destello a su reaparición)
 * - back:    0..1, cuánto ha vuelto el agujero negro tras reaparecer
 * - ui:      0..1, visibilidad del texto, el menú y la telemetría
 */
export function collapseAt(ms, out = {}) {
  const q = clamp01(ms / WORLD_MS);
  // La caída se acelera: empieza despacio y termina de golpe
  out.progress = q;
  out.pull = q * q * q * (0.3 + 0.7 * q);
  // La cámara empieza lejos (ahí la deja el vuelo), para ver cómo cae hasta lo más lejano, y se
  // acerca a medida que queda menos por tragar
  out.away = 1 - smooth((q - 0.36) / 0.64);
  const e = clamp01((ms - WORLD_MS) / HOLE_MS);
  out.implode = e * e * (0.4 + 0.6 * e);
  // La vibración crece con la absorción y es máxima cuando el agujero negro se consume
  out.shake = ms >= SUCK_MS ? Math.max(0, 1 - (ms - SUCK_MS) / 260) : 0.1 * smooth(q / 0.4) + 0.5 * q * q * q + 0.4 * e;
  const f = (ms - (SUCK_MS - FLASH_LEAD)) / FLASH_MS;
  out.flash = f <= 0 || f >= 1 ? 0 : f;
  out.over = ms >= SUCK_MS;
  out.gain = out.over ? smooth(clamp01((ms - REBIRTH_AT) / STARS_MS)) : 1;
  out.empty = out.over && ms < HOLE_AT;
  out.back = smooth(clamp01((ms - HOLE_AT) / HOLE_FADE_MS));
  out.ui = smooth(clamp01((ms - HOLE_AT - 500) / UI_FADE_MS));
  return out;
}
