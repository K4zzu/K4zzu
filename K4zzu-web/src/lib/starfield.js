// Campo de estrellas con profundidad. Las estrellas tienen posición en el mundo 3D del viaje
// (ver voyage.js): al moverse la cámara, las cercanas cruzan la pantalla deprisa y las lejanas
// despacio, y al girar se desplazan todas. Eso es lo que da la sensación de moverse por el espacio.
//
// Cada fotograma se proyectan sobre la rejilla de caracteres: `L` es el brillo de la estrella que
// cae en cada celda (0 = ninguna) y `g` su forma (0 '.', 1 '*', 2 '+'). Los renderers las pintan.

// Caja del mundo que rodea el recorrido de la cámara: [mín, máx] por eje
const BOX = { x: [-19, 23], y: [-14, 33], z: [-19, 33] };
// Distancia a partir de la cual una estrella ya no se ve, y por debajo de la cual tampoco (pasa rozando)
const FAR_LIMIT = 16;
const NEAR_LIMIT = 0.35;
// Distancia a la que se supone el fondo lejano cuando el agujero negro se lo traga (colapso)
const BACKDROP_DISTANCE = 15;

// Generador determinista: el cielo es el mismo en cada visita
function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStarfield({ count = 3000, backdrop = 110, seed = 7 } = {}) {
  const rnd = mulberry32(seed);
  const span = (r) => r[0] + rnd() * (r[1] - r[0]);
  // Estrellas dentro del espacio del viaje
  const P = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    P[i * 3] = span(BOX.x);
    P[i * 3 + 1] = span(BOX.y);
    P[i * 3 + 2] = span(BOX.z);
  }
  // Fondo muy lejano: sólo direcciones; no se acercan nunca, pero giran con la cámara
  const B = new Float32Array(backdrop * 3);
  for (let i = 0; i < backdrop; i++) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const s = Math.sqrt(1 - z * z);
    B[i * 3] = s * Math.cos(a);
    B[i * 3 + 1] = s * Math.sin(a);
    B[i * 3 + 2] = z;
  }
  const phase = new Float32Array(count + backdrop);
  for (let i = 0; i < phase.length; i++) phase[i] = rnd() * Math.PI * 2;
  // Orden en que cada estrella cae (colapso) o reaparece: 0..1
  const turn = new Float32Array(count + backdrop);
  for (let i = 0; i < turn.length; i++) turn[i] = rnd();

  const field = {
    L: new Float32Array(0),
    g: new Uint8Array(0),

    /**
     * Proyecta las estrellas para la cámara `cam` sobre la rejilla de una escena de W × H px.
     * @param {number} [sink] 0..1: cuánto han caído hacia el origen del mundo, donde está el
     *        agujero negro (ver collapse.js); en 1 no queda ninguna
     * @param {number} [gain] 0..1: cuántas se ven; al subir de 0 a 1 se encienden una a una
     */
    project(cam, { W, H }, time, sink = 0, gain = 1) {
      const cols = Math.floor((W - 2) / 7);
      const rows = Math.floor((H - 2) / 11);
      const n = cols * rows;
      if (field.L.length !== n) {
        field.L = new Float32Array(n);
        field.g = new Uint8Array(n);
      } else {
        field.L.fill(0);
      }
      const { L, g } = field;
      const { pos, r, u, f, ox, oy } = cam;
      const aspect = W / H;

      const put = (x, y, light, id) => {
        const col = Math.floor((x / aspect + 0.5) * cols);
        const row = Math.floor((y + 0.5) * rows);
        if (col < 0 || row < 0 || col >= cols || row >= rows) return;
        const cell = row * cols + col;
        const tw = light * (0.68 + 0.32 * Math.sin(time * 2.2 + phase[id]));
        if (tw > L[cell]) {
          L[cell] = tw;
          g[cell] = id % 3;
        }
      };

      if (gain <= 0 || sink >= 1) return field;
      // Cuánto queda de la distancia de cada estrella al agujero negro: unas caen antes que otras
      const left = (id) => {
        if (sink <= 0) return 1;
        const k = Math.min(1, Math.max(0, sink * 1.45 - turn[id] * 0.45));
        return 1 - k * k;
      };
      // Brillo con el que ha vuelto cada estrella
      const lit = (id) => (gain >= 1 ? 1 : Math.min(1, Math.max(0, (gain * 1.25 - turn[id]) * 4)));

      for (let i = 0; i < count; i++) {
        const k = left(i);
        const on = lit(i);
        if (k < 0.012 || on <= 0) continue;
        const dx = P[i * 3] * k - pos[0];
        const dy = P[i * 3 + 1] * k - pos[1];
        const dz = P[i * 3 + 2] * k - pos[2];
        const depth = dx * f[0] + dy * f[1] + dz * f[2];
        if (depth < NEAR_LIMIT || depth > FAR_LIMIT) continue;
        // Más brillantes cuanto más cerca; se apagan poco a poco al llegar al límite, sin saltos
        const light = on * Math.min(1, (1 - depth / FAR_LIMIT) * 2.6) * Math.min(1, (depth - NEAR_LIMIT) * 2);
        put(ox + (dx * r[0] + dy * r[1] + dz * r[2]) / depth, oy + (dx * u[0] + dy * u[1] + dz * u[2]) / depth, light, i);
      }
      for (let i = 0; i < backdrop; i++) {
        const k = left(count + i);
        const on = lit(count + i);
        if (k < 0.012 || on <= 0) continue;
        let dx = B[i * 3];
        let dy = B[i * 3 + 1];
        let dz = B[i * 3 + 2];
        if (k < 1) {
          // Al caer dejan de ser sólo una dirección: son puntos lejanos que se acercan al agujero negro
          dx = dx * BACKDROP_DISTANCE * k - pos[0];
          dy = dy * BACKDROP_DISTANCE * k - pos[1];
          dz = dz * BACKDROP_DISTANCE * k - pos[2];
        }
        const depth = dx * f[0] + dy * f[1] + dz * f[2];
        if (depth < 0.2) continue;
        put(ox + (dx * r[0] + dy * r[1] + dz * r[2]) / depth, oy + (dx * u[0] + dy * u[1] + dz * u[2]) / depth, 0.62 * on, count + i);
      }
      return field;
    },
  };
  return field;
}
