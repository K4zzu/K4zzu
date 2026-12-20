// El recorrido completo (agitar el móvil, o `tour` en la terminal): un vuelo libre de la cámara, que
// no pasa por las secciones. Se eleva hasta ver todo lo que hay, baja y pasa junto a cada astro
// (planeta de contacto, la Tierra, el sistema de proyectos) y termina frente al agujero negro, a
// cierta distancia, donde empieza el colapso (collapse.js).

// Duración de cada tramo (ms): subir · planear arriba · bajar al planeta · a la Tierra · al sistema · al agujero negro
const LEGS_MS = [3000, 1500, 2700, 2300, 2300, 3600];
/** Duración total del vuelo. */
export const FLYOVER_MS = LEGS_MS.reduce((a, b) => a + b, 0);
// A qué distancia pasa la cámara de cada astro, y cuánto por encima
const PASS_DISTANCE = 1.55;
const PASS_HEIGHT = 0.35;
// Desde arriba los astros se verían diminutos: se agrandan hasta este tamaño aparente (fracción del real)
const OVERVIEW_SIZE = 0.17;

const UP = [0, -1, 0];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (length(a) || 1));
const flat = (a) => unit([a[0], 0, a[2]]);
const turnY = (a, angle) => [a[0] * Math.cos(angle) + a[2] * Math.sin(angle), a[1], -a[0] * Math.sin(angle) + a[2] * Math.cos(angle)];
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a, b, k) => a + (b - a) * k;
// Curva de Catmull-Rom entre p1 y p2
const spline = (p0, p1, p2, p3, u) => p1.map((_, i) =>
  0.5 * (2 * p1[i] + (p2[i] - p0[i]) * u + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * u * u + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * u * u * u));

export function createFlyover() {
  let keys = null;
  let boostMax = 1;
  const result = { boost: 1 };

  return {
    /** ¿Hay un vuelo preparado? */
    get ready() {
      return keys !== null;
    },
    reset() {
      keys = null;
    },
    /**
     * Prepara el vuelo.
     * @param {{pos: number[], f: number[], ox: number, oy: number}} from  cámara actual
     * @param {{pos: number[], at: {x: number, y: number}}} home  encuadre de la portada
     * @param {number[][]} targets  posición de los cuatro astros (el 0 es el agujero negro)
     * @param {number} aspect  ancho / alto de la escena
     * @param {number} [endDistance]  cuánto más atrás que en la portada termina la cámara
     */
    start(from, home, targets, aspect, endDistance = 0) {
      const centre = mul(targets.reduce(add, [0, 0, 0]), 1 / targets.length);
      const spread = Math.max(...targets.map((t) => length(sub(t, centre))));
      // Distancia desde la que todo cabe en pantalla (el campo de visión cubre ±0,5 de alto)
      const distance = (spread / 0.5 / Math.min(1, aspect)) * 1.2 + 2;
      boostMax = Math.max(1, OVERVIEW_SIZE * distance);
      const back = flat(sub(home.pos, targets[0]));
      const above = add(centre, add(mul(UP, distance * 0.5), mul(back, distance * 0.86)));
      const drift = add(centre, turnY(sub(above, centre), 0.3));

      const zero = { x: 0, y: 0 };
      keys = [
        { pos: from.pos, look: add(from.pos, from.f), at: { x: from.ox, y: from.oy } },
        { pos: above, look: centre, at: zero },
        { pos: drift, look: centre, at: zero },
      ];
      // Pasa junto a cada astro, del más lejano al más cercano al agujero negro
      for (const i of [3, 2, 1]) {
        const prev = keys[keys.length - 1].pos;
        const side = turnY(flat(sub(prev, targets[i])), 0.9);
        keys.push({ pos: add(targets[i], add(mul(side, PASS_DISTANCE), mul(UP, PASS_HEIGHT))), look: targets[i], at: zero });
      }
      // Termina lejos del agujero negro, de frente: desde ahí se ve empezar el colapso
      keys.push({ pos: sub(home.pos, mul(home.ax.f, endDistance)), look: targets[0], at: home.at });
    },

    /** Coloca la cámara de `voyage` en el instante `ms` del vuelo. Devuelve `boost`: cuánto agrandar los astros. */
    at(ms, voyage) {
      let leg = 0;
      let t = Math.max(0, ms);
      while (leg < LEGS_MS.length - 1 && t > LEGS_MS[leg]) t -= LEGS_MS[leg++];
      const u = Math.min(1, t / LEGS_MS[leg]);
      const a = keys[leg];
      const b = keys[leg + 1];
      // Sale y llega suave; entre medias, la curva enlaza los tramos sin pararse
      const ends = leg === 0 ? u * u * (2 - u) : leg === LEGS_MS.length - 1 ? 1 - (1 - u) * (1 - u) * (1 + u) : u;
      const pos = spline(keys[Math.max(0, leg - 1)].pos, a.pos, b.pos, keys[Math.min(keys.length - 1, leg + 2)].pos, ends);
      // La mirada pasa pronto al siguiente punto de interés y ya no lo suelta
      const turn = smooth(Math.min(1, ends / 0.6));
      const look = [0, 1, 2].map((i) => lerp(a.look[i], b.look[i], turn));
      voyage.pose(pos, look, lerp(a.at.x, b.at.x, turn), lerp(a.at.y, b.at.y, turn));
      // Arriba los astros se agrandan; al bajar hacia el primero vuelven a su tamaño
      const high = leg === 0 ? smooth(u) : leg === 1 ? 1 : leg === 2 ? 1 - smooth(u / 0.7) : 0;
      result.boost = lerp(1, boostMax, high);
      return result;
    },
  };
}
