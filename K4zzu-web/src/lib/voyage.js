import { clamp01, lerp, smooth } from './scene.js';

// La cámara del viaje: un punto en un espacio 3D con una dirección de mirada.
// Unidades: 1 = el alto de la pantalla para un objeto a distancia 1 (ahí se ve a su tamaño real).
// Ejes: x hacia la derecha, y hacia abajo, z hacia el fondo de la pantalla en la portada.
//
// Recorrido (p = parada, con decimales entre paradas):
//   0 → 1  Sale de frente al agujero negro, retrocede, gira hacia el sistema de proyectos (que queda
//          a un lado y más atrás) y avanza hasta él. El agujero negro queda lejos, arriba a la derecha.
//   1 → 2  Lo mismo desde el sistema hasta el mundo de «sobre mí»: el sistema queda lejos, arriba.
//   2 → 3  Y de ahí al planeta de contacto.
//
// En cada parada el astro protagonista está a distancia 1 (tamaño real) y el anterior se ve en
// el punto de pantalla y al tamaño indicados en FAR; de ahí salen las posiciones en el mundo.

/** El agujero negro está en el origen del mundo. */
export const BLACK_HOLE = [0, 0, 0];

// Cómo se ve el astro anterior desde cada parada: tamaño respecto al real, posición horizontal
// (fracción del semiancho de pantalla) y vertical (unidades de alto, 0 = centro)
const FAR = [
  { scale: 0.11, x: 0.66, y: -0.34 }, // el agujero negro visto desde el sistema
  { scale: 0.12, x: 0.3, y: -0.38 }, // el sistema visto desde el mundo de «sobre mí»
  { scale: 0.22, x: 0.12, y: -0.37 }, // ese mundo visto desde el planeta de contacto
];
// En pantallas estrechas el astro de fondo va arriba a la derecha, junto al menú, para no pisar el título
const FAR_NARROW = [FAR[0], { scale: 0.12, x: 0.6, y: -0.455 }, { scale: 0.26, x: 0.62, y: -0.455 }];
// Giro acumulado de la cámara (radianes) al llegar a cada parada
const YAW = [0.6, 1.15, 1.7];
// Cuánto retrocede la cámara al salir de cada parada (punto de control de la curva)
const PULL_BACK = [20, 11, 10];
const LEGS = FAR.length;
// Parte de cada tramo en la que la mirada pasa de un astro al siguiente
const TURN = [0.25, 0.7];

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const DOWN = [0, 1, 0];
const forward = (yaw) => [-Math.sin(yaw), 0, Math.cos(yaw)];
const right = (yaw) => [Math.cos(yaw), 0, Math.sin(yaw)];

export function createVoyage() {
  // pos: posición; r, u, f: ejes derecha / abajo / frente; (ox, oy): punto de pantalla al que mira
  const cam = { pos: [0, 0, -1], r: [1, 0, 0], u: DOWN, f: [0, 0, 1], ox: 0, oy: 0 };
  const voyage = {
    cam,
    /** Posición en el mundo del astro de cada parada (salvo la 0, dependen del encuadre final). */
    targets: [BLACK_HOLE, [0, 0, 0], [0, 0, 0], [0, 0, 0]],

    /**
     * Coloca la cámara para la posición `p` del recorrido.
     * @param {number} p            0 = portada, 1 = sistema de proyectos, 2 = sobre mí, 3 = contacto
     * @param {object} cfg
     * @param {number} cfg.aspect   ancho / alto de la escena
     * @param {number} cfg.fit      tamaño del agujero negro en la portada (1, o menos en pantallas estrechas)
     * @param {number} cfg.nearY    altura del agujero negro en la portada (unidades de alto, 0 = centro)
     * @param {{x: number, y: number}[]} cfg.screens  punto de pantalla donde queda el astro de las
     *        paradas 1, 2 y 3 (unidades de alto, 0 = centro)
     */
    update(p, { aspect, fit, nearY, screens }) {
      // En pantallas estrechas el astro que queda de fondo se ve más pequeño, para que quepa entero
      const shrink = Math.max(0.55, Math.min(1, aspect));

      // Encuadres de las paradas: posición de la cámara, giro y punto de pantalla al que mira
      const stops = [{ pos: [0, 0, -1 / fit], yaw: 0, at: { x: 0, y: nearY }, target: BLACK_HOLE }];
      for (let i = 0; i < LEGS; i++) {
        const prev = stops[i];
        const f = forward(YAW[i]);
        const far = (aspect < 0.8 ? FAR_NARROW : FAR)[i];
        const tx = (far.x * aspect) / 2 - screens[i].x;
        const ty = far.y - screens[i].y;
        // La cámara se coloca de modo que el astro anterior caiga en FAR[i]...
        const pos = add(prev.target, mul(add(f, add(mul(right(YAW[i]), tx), mul(DOWN, ty))), -1 / (far.scale * shrink)));
        // ...y el nuevo astro queda justo delante, a distancia 1
        stops.push({ pos, yaw: YAW[i], at: screens[i], target: add(pos, f) });
      }
      for (let i = 1; i <= LEGS; i++) voyage.targets[i] = stops[i].target;

      const leg = Math.min(LEGS - 1, Math.floor(Math.max(0, p)));
      const t = clamp01(p - leg);
      const from = stops[leg];
      const to = stops[leg + 1];
      // Curva suave: sale hacia atrás (alejándose de lo que miraba) y termina frente al nuevo astro
      const back = add(from.pos, mul(forward(from.yaw), -PULL_BACK[leg]));
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      cam.pos = add(add(mul(from.pos, a), mul(back, b)), mul(to.pos, t * t));

      const turn = smooth(clamp01((t - TURN[0]) / (TURN[1] - TURN[0])));
      cam.f = unit(sub(mix(from.target, to.target, turn), cam.pos));
      cam.r = unit(cross(DOWN, cam.f));
      cam.u = cross(cam.f, cam.r);
      cam.ox = lerp(from.at.x, to.at.x, turn);
      cam.oy = lerp(from.at.y, to.at.y, turn);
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
