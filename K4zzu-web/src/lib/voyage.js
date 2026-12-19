import { clamp01, lerp, smooth } from './scene.js';

// La cámara del viaje: un punto en un espacio 3D con una dirección de mirada.
// Unidades: 1 = el alto de la pantalla para un objeto a distancia 1 (ahí se ve a su tamaño real).
// Ejes: x hacia la derecha, y hacia abajo, z hacia el fondo de la pantalla en la portada.
//
// Paradas: 0 agujero negro · 1 sistema de proyectos · 2 mundo «sobre mí» · 3 planeta de contacto.
//
// Cada viaje, entre dos paradas cualesquiera: la cámara se aleja un poco del astro en el que está mientras gira hacia el siguiente,
// que ya se ve pequeño a lo lejos; vuela hacia él, pasa por un lado y lo rodea hasta quedar de
// frente, con el astro del que venía al fondo.
//
// En cada parada el astro protagonista está a distancia 1 (tamaño real) y el anterior se ve en el
// punto de pantalla y al tamaño indicados en FAR; de ahí salen las posiciones en el mundo.

/** El agujero negro está en el origen del mundo. */
export const BLACK_HOLE = [0, 0, 0];

// Cómo se ve el astro anterior desde cada parada: tamaño respecto al real, posición horizontal
// (fracción del semiancho de pantalla) y vertical (unidades de alto, 0 = centro)
const FAR = [
  { scale: 0.11, x: 0.66, y: -0.34 }, // el agujero negro visto desde el sistema
  { scale: 0.12, x: 0.3, y: -0.38 }, // el sistema visto desde el mundo de «sobre mí»
  { scale: 0.22, x: 0.12, y: -0.37 }, // ese mundo visto desde el planeta de contacto
];
// En pantallas estrechas el astro de fondo va a la derecha del título
const FAR_NARROW = [FAR[0], { scale: 0.12, x: 0.6, y: -0.36 }, { scale: 0.26, x: 0.62, y: -0.37 }];
// Giro de la cámara (radianes) al llegar a las paradas 1 y 2. Cerca de media vuelta por tramo: así
// el siguiente astro queda delante al salir y el anterior detrás al llegar.
const YAW = [3.0, 5.9];
// En la última parada el giro se elige para que el agujero negro también quede a la vista (es el
// atajo para volver al inicio). Punto de pantalla donde se busca que caiga (x: fracción del
// semiancho; y: unidades de alto):
const HOME_SPOT = { x: 0.76, y: -0.36 };
const HOME_SPOT_NARROW = { x: -0.6, y: -0.27 };
// Tamaño (respecto al real) entre el que debe verse el agujero negro desde la última parada
const HOME_SIZE = [0.07, 0.13];
// Cuánto retrocede la cámara al salir de cada parada, y a qué distancia pasa por el lado del destino
const PULL_BACK = 2.5;
const PASS_BY = 2.6;
// Parte de cada tramo en la que la mirada pasa de un astro al siguiente
const TURN_UNTIL = 0.3;
const LEGS = FAR.length;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const DOWN = [0, 1, 0];

/** Ejes de una cámara que mira en la dirección `f`: derecha, abajo y frente. */
function axes(f) {
  const r = unit(cross(DOWN, f));
  return { f, r, u: cross(f, r) };
}
const heading = (yaw, pitch) =>
  axes([-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]);

/** Proyección de `point` para una cámara en `pos` con ejes `ax` que mira al punto de pantalla `at`. */
function projectWith(pos, ax, at, point, out = {}) {
  const d = sub(point, pos);
  const depth = dot(d, ax.f);
  out.depth = depth;
  if (depth <= 1e-3) {
    out.scale = 0;
    out.x = out.y = 0;
    return out;
  }
  out.scale = 1 / depth;
  out.x = at.x + dot(d, ax.r) / depth;
  out.y = at.y + dot(d, ax.u) / depth;
  return out;
}

/**
 * Encuadres de las cuatro paradas (posición, ejes, punto de mira y astro) para unos giros dados.
 *
 * Todos los astros quedan a la misma altura en el mundo, repartidos alrededor: así, al orbitar en
 * la portada, basta girar en horizontal para ir encontrándolos. Para conseguirlo, en cada parada
 * la cámara cabecea lo justo para que el astro anterior, que está a su altura, se vea en lo alto
 * de la pantalla (donde pide FAR).
 */
function buildStops({ aspect, fit, nearY, screens }, yaws, lastPitch = 0) {
  // En pantallas estrechas el astro que queda de fondo se ve más pequeño, para que quepa entero
  const shrink = Math.max(0.55, Math.min(1, aspect));
  const far = aspect < 0.8 ? FAR_NARROW : FAR;
  const stops = [{ pos: [0, 0, -1 / fit], ax: heading(0, 0), at: { x: 0, y: nearY }, target: BLACK_HOLE }];
  for (let i = 0; i < LEGS; i++) {
    const prev = stops[i];
    const tx = (far[i].x * aspect) / 2 - screens[i].x;
    const ty = far[i].y - screens[i].y;
    const distance = 1 / (far[i].scale * shrink);
    // Cabeceo con el que el nuevo astro, a distancia 1, queda a la misma altura que el anterior
    // (la última parada admite un pequeño cabeceo extra, ver findLastHeading)
    const level = Math.atan((-ty * distance) / (distance - 1));
    const ax = heading(yaws[i], level + (i === LEGS - 1 ? lastPitch : 0));
    // La cámara se coloca de modo que el astro anterior caiga en far[i]...
    const pos = add(prev.target, mul(add(ax.f, add(mul(ax.r, tx), mul(ax.u, ty))), -distance));
    // ...y el nuevo astro queda justo delante, a distancia 1
    stops.push({ pos, ax, at: screens[i], target: add(pos, ax.f) });
  }
  return stops;
}

/**
 * Giro (y pequeño cabeceo extra) de la última parada con los que el agujero negro cae más cerca
 * de su sitio en pantalla.
 */
function findLastHeading(cfg) {
  const spot = cfg.aspect < 0.8 ? HOME_SPOT_NARROW : HOME_SPOT;
  const want = { x: (spot.x * cfg.aspect) / 2, y: spot.y };
  const seen = {};
  let best = [0, 0];
  let bestErr = Infinity;
  for (let pitch = -0.3; pitch <= 0.3001; pitch += 0.05) {
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.02) {
      const last = buildStops(cfg, [...YAW, yaw], pitch)[LEGS];
      projectWith(last.pos, last.ax, last.at, BLACK_HOLE, seen);
      if (seen.depth <= 0.5) continue;
      // Además de caer en su sitio, debe verse lejano: ni tan grande que estorbe ni tan pequeño que no se vea
      const size = Math.max(0, seen.scale - HOME_SIZE[1]) + Math.max(0, HOME_SIZE[0] - seen.scale);
      const err = Math.hypot(seen.x - want.x, seen.y - want.y) + size * 3;
      if (err < bestErr) {
        bestErr = err;
        best = [yaw, pitch];
      }
    }
  }
  return best;
}

/**
 * El encuadre de la portada tras orbitar alrededor del agujero negro: `yaw` lleva la cámara a un
 * lado u otro y `pitch` por encima o por debajo del disco. Sigue mirando al agujero negro, así que
 * giran el cielo y los demás astros.
 */
function orbited(stop, { yaw, pitch }) {
  // Rotación de Rodrigues de `v` alrededor del eje unitario `k`
  const turn = (v, k, angle) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return add(add(mul(v, cos), mul(cross(k, v), sin)), mul(k, dot(k, v) * (1 - cos)));
  };
  const r = turn(stop.ax.r, DOWN, yaw);
  const spin = (v) => turn(turn(v, DOWN, yaw), r, pitch);
  return {
    ...stop,
    pos: add(BLACK_HOLE, spin(sub(stop.pos, BLACK_HOLE))),
    ax: { f: spin(stop.ax.f), r, u: spin(stop.ax.u) },
  };
}

export function createVoyage() {
  // pos: posición; r, u, f: ejes derecha / abajo / frente; (ox, oy): punto de pantalla al que mira
  const cam = { pos: [0, 0, -1], r: [1, 0, 0], u: DOWN, f: [0, 0, 1], ox: 0, oy: 0 };
  // Las paradas sólo se recalculan cuando cambia el encuadre (tamaño de ventana, maquetación)
  let key = '';
  let stops = null;

  /** Deja la cámara exactamente en el encuadre de una parada. */
  const place = (stop) => {
    cam.pos = stop.pos;
    Object.assign(cam, stop.ax);
    cam.ox = stop.at.x;
    cam.oy = stop.at.y;
    return voyage;
  };

  const voyage = {
    cam,
    /** Posición en el mundo del astro de cada parada (salvo la 0, dependen del encuadre final). */
    targets: [BLACK_HOLE, [0, 0, 0], [0, 0, 0], [0, 0, 0]],

    /**
     * Coloca la cámara en el viaje de la parada `a` a la parada `b` (cualesquiera, no hace falta
     * que sean vecinas), en el punto `t` del trayecto (0 = en `a`, 1 = en `b`).
     * @param {object} cfg
     * @param {number} cfg.aspect   ancho / alto de la escena
     * @param {number} cfg.fit      tamaño del agujero negro en la portada (1, o menos en pantallas estrechas)
     * @param {number} cfg.nearY    altura del agujero negro en la portada (unidades de alto, 0 = centro)
     * @param {{x: number, y: number}[]} cfg.screens  punto de pantalla donde queda el astro de las
     *        paradas 1, 2 y 3 (unidades de alto, 0 = centro)
     * @param {{yaw: number, pitch: number}} [cfg.orbit]  órbita alrededor del agujero negro en la
     *        portada (ver Hero): la cámara sale de ahí, y vuelve ahí, tal como se dejó
     */
    update(a, b, t, cfg) {
      const nextKey = [cfg.aspect, cfg.fit, cfg.nearY, ...cfg.screens.flatMap((s) => [s.x, s.y])]
        .map((v) => v.toFixed(3))
        .join();
      if (nextKey !== key) {
        key = nextKey;
        const [lastYaw, lastPitch] = findLastHeading(cfg);
        stops = buildStops(cfg, [...YAW, lastYaw], lastPitch);
        for (let i = 1; i <= LEGS; i++) voyage.targets[i] = stops[i].target;
      }
      const orbit = cfg.orbit;
      const stopAt = (i) => (i === 0 && orbit && (orbit.yaw || orbit.pitch) ? orbited(stops[0], orbit) : stops[i]);
      const from = stopAt(a);
      if (a === b || t <= 0) return place(from);
      const to = stopAt(b);
      if (t >= 1) return place(to);

      // Curva: sale hacia atrás, pasa por un lado del destino (el mismo lado en el que acabará)
      // y termina frente a él
      const behind = unit(sub(to.pos, to.target));
      let side = unit(cross(DOWN, unit(sub(to.target, from.pos))));
      if (dot(side, behind) < 0) side = mul(side, -1);
      // (entre astros cercanos la curva se acorta, para no acercarse y volver a alejarse)
      const gap = Math.hypot(...sub(to.target, from.pos));
      const p1 = add(from.pos, mul(from.ax.f, -Math.min(PULL_BACK, gap * 0.4)));
      const p2 = add(to.target, mul(add(side, mul(behind, 0.9)), Math.min(PASS_BY, gap * 0.45)));
      const k0 = (1 - t) ** 3;
      const k1 = 3 * t * (1 - t) ** 2;
      const k2 = 3 * t * t * (1 - t);
      cam.pos = add(add(mul(from.pos, k0), mul(p1, k1)), add(mul(p2, k2), mul(to.pos, t ** 3)));

      // La mirada pasa pronto al destino y ya no lo suelta: al rodearlo, el cielo gira detrás
      const turn = smooth(clamp01(t / TURN_UNTIL));
      Object.assign(cam, axes(unit(sub(mix(from.target, to.target, turn), cam.pos))));
      cam.ox = lerp(from.at.x, to.at.x, turn);
      cam.oy = lerp(from.at.y, to.at.y, turn);
      return voyage;
    },

    /** Desplaza la cámara en sus propios ejes (derecha, abajo, frente): acercarse a un astro, balanceo. */
    dolly({ x, y, z }) {
      cam.pos = add(cam.pos, add(mul(cam.r, x), add(mul(cam.u, y), mul(cam.f, z))));
    },

    /**
     * Proyecta un punto del mundo: posición en pantalla (unidades de alto, 0 = centro),
     * `scale` = tamaño aparente (1 / profundidad) y `depth` (≤ 0 si queda detrás de la cámara).
     */
    project(point, out = {}) {
      return projectWith(cam.pos, cam, { x: cam.ox, y: cam.oy }, point, out);
    },
  };
  return voyage;
}
