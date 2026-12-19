import { clamp01, lerp, smooth } from './scene.js';

// La cámara del viaje: un punto en un espacio 3D con una dirección de mirada.
// Unidades: 1 = el alto de la pantalla para un objeto a distancia 1 (ahí se ve a su tamaño real).
// Ejes: x hacia la derecha, y hacia abajo, z hacia el fondo de la pantalla en la portada.
//
// Recorrido (p de 0 a 1): la cámara empieza frente al agujero negro, retrocede en línea recta,
// gira hacia el sistema de proyectos (que queda a un lado y más atrás) y avanza hasta él.
// El agujero negro queda entonces lejos, arriba a la derecha.

/** El agujero negro está en el origen del mundo. */
export const BLACK_HOLE = [0, 0, 0];
// Cuánto retrocede la cámara antes de ir hacia el sistema (punto de control de la curva)
const PULL_BACK = 20;
// Giro total de la cámara (radianes) entre la portada y el sistema
const YAW = 0.6;
// Dónde queda el agujero negro visto desde el sistema: tamaño respecto a la portada, posición
// horizontal (fracción del semiancho de pantalla) y vertical (unidades de alto, 0 = centro)
const FAR = { scale: 0.11, x: 0.66, y: -0.34 };
// Tramo del recorrido en el que la mirada pasa del agujero negro al sistema
const TURN = [0.25, 0.7];

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const DOWN = [0, 1, 0];

export function createVoyage() {
  // pos: posición; r, u, f: ejes derecha / abajo / frente; (ox, oy): punto de pantalla al que mira
  const cam = { pos: [0, 0, -1], r: [1, 0, 0], u: DOWN, f: [0, 0, 1], ox: 0, oy: 0 };
  const voyage = {
    cam,
    /** Posición del sistema de proyectos en el mundo (depende del encuadre final). */
    system: [0, 0, 0],

    /**
     * Coloca la cámara para la posición `p` del recorrido.
     * @param {number} p            0 = portada, 1 = sistema de proyectos
     * @param {object} cfg
     * @param {number} cfg.aspect   ancho / alto de la escena
     * @param {number} cfg.fit      tamaño del agujero negro en la portada (1, o menos en pantallas estrechas)
     * @param {number} cfg.nearY    altura del agujero negro en la portada (unidades de alto, 0 = centro)
     * @param {{x: number, y: number}} cfg.sys  punto de pantalla donde queda el centro del sistema
     */
    update(p, { aspect, fit, nearY, sys }) {
      const t = clamp01(p);
      // Final: la cámara a distancia 1 del sistema, girada YAW, con el agujero negro en FAR
      const f2 = [-Math.sin(YAW), 0, Math.cos(YAW)];
      const r2 = [Math.cos(YAW), 0, Math.sin(YAW)];
      const tx = (FAR.x * aspect) / 2 - sys.x;
      const ty = FAR.y - sys.y;
      // En pantallas estrechas queda más pequeño, para que quepa entero junto al borde
      const farScale = FAR.scale * Math.max(0.55, Math.min(1, aspect));
      const end = mul(add(f2, add(mul(r2, tx), mul(DOWN, ty))), -1 / farScale);
      voyage.system = add(end, f2);

      // Curva suave: sale de la portada hacia atrás y termina frente al sistema
      const start = [0, 0, -1 / fit];
      const back = [0, 0, -PULL_BACK];
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      cam.pos = add(add(mul(start, a), mul(back, b)), mul(end, t * t));

      const turn = smooth(clamp01((t - TURN[0]) / (TURN[1] - TURN[0])));
      cam.f = unit(sub(mix(BLACK_HOLE, voyage.system, turn), cam.pos));
      cam.r = unit(cross(DOWN, cam.f));
      cam.u = cross(cam.f, cam.r);
      cam.ox = lerp(0, sys.x, turn);
      cam.oy = lerp(nearY, sys.y, turn);

      return voyage;
    },

    /** Desplaza la cámara en sus propios ejes (derecha, abajo, frente): acercarse a un astro. */
    dolly({ x, y, z }) {
      cam.pos = add(cam.pos, add(mul(cam.r, x), add(mul(cam.u, y), mul(cam.f, z))));
    },

    /**
     * Proyecta un punto del mundo: posición en pantalla (unidades de alto, 0 = centro),
     * `scale` = tamaño aparente (1 / profundidad) y `depth` (≤ 0 si queda detrás de la cámara).
     */
    project(point, out = {}) {
      const d = sub(point, cam.pos);
      const depth = dot(d, cam.f);
      out.depth = depth;
      if (depth <= 1e-3) {
        out.scale = 0;
        out.x = out.y = 0;
        return out;
      }
      out.scale = 1 / depth;
      out.x = cam.ox + dot(d, cam.r) / depth;
      out.y = cam.oy + dot(d, cam.u) / depth;
      return out;
    },
  };
  return voyage;
}
