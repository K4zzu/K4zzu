import { pointer } from './pointer.js';

// Las escenas se dibujan en una rejilla fija de 960 px de alto con celdas de 7 px de ancho.
export const SCENE_H = 960;

/**
 * Tamaño interno del canvas del escenario. En pantallas verticales se añaden filas para que
 * a lo ancho quepan unas 96 columnas; si no, cada carácter sería enorme y las escenas perderían detalle.
 */
export function sceneSize(width, height) {
  const aspect = width / Math.max(1, height);
  const H = Math.max(SCENE_H, Math.min(1600, Math.ceil((96 * 7) / aspect / 2) * 2));
  const cols = Math.ceil((H * aspect) / 7 / 2) * 2;
  return { W: Math.max(60, Math.min(400, cols)) * 7 + 2, H };
}

/**
 * Traduce la posición del puntero a coordenadas de escena (object-fit: cover) y
 * suaviza la "presencia" del puntero (m.a), que los renderers usan para el efecto de salpicadura.
 * Devuelve el nuevo valor de `seenDown` (pulsación vista por última vez).
 */
export function updateSceneMouse(m, rect, W, seenDown, isActive, H = SCENE_H) {
  const sc = Math.max(rect.width / W, rect.height / H);
  const cx = (pointer.x - rect.left - (rect.width - W * sc) / 2) / sc;
  const cy = (pointer.y - rect.top - (rect.height - H * sc) / 2) / sc;
  m.x = (cx / W - 0.5) * (W / H);
  m.y = cy / H - 0.5;
  if (pointer.downSeq !== seenDown) m.a = 2; // pulsación: onda expansiva más grande
  m.a += ((pointer.inside && isActive ? 1 : 0) - m.a) * 0.12;
  return pointer.downSeq;
}

/** Un astro de fondo, con la cámara parada, se redibuja uno de cada tantos fotogramas. */
export const BACKGROUND_EVERY = 4;

/** Limita una tarea a `fps` fotogramas por segundo dentro de un bucle rAF más rápido. */
export function frameGate(fps = 30) {
  const interval = 1000 / fps;
  let last = 0;
  let acc = 0;
  return (now) => {
    acc += Math.min(100, now - (last || now));
    last = now;
    if (acc < interval) return false;
    acc %= interval;
    return true;
  };
}

/**
 * Coloca un «atajo»: el botón invisible que cubre un astro lejano para viajar hasta él con un clic.
 * (x, y) es el centro en px del escenario y `radius` el radio del astro; con `show` falso se desactiva.
 */
export function placeShortcut(el, x, y, radius, show) {
  if (!el) return;
  // Un astro que cae fuera del escenario no es un atajo: no se ve
  const stage = el.closest('.stage');
  const visible = show && !!stage && x > 0 && y > 0 && x < stage.clientWidth && y < stage.clientHeight;
  el.hidden = !visible;
  if (!visible) return;
  const d = Math.max(44, radius * 2);
  el.style.inlineSize = el.style.blockSize = `${d.toFixed(0)}px`;
  el.style.transform = `translate(${(x - d / 2).toFixed(1)}px, ${(y - d / 2).toFixed(1)}px)`;
}

/**
 * ¿Un círculo de centro (x, y) y radio `r` (px del escenario) cae, al menos en parte, dentro de él?
 * Las escenas lo usan para no dibujar un astro que ha quedado fuera de la vista.
 */
export const onStage = (rect, x, y, r) => x + r > 0 && y + r > 0 && x - r < rect.width && y - r < rect.height;

/** Interpolación suave tipo smoothstep entre 0 y 1. */
export const smooth = (k) => k * k * (3 - 2 * k);

export const lerp = (a, b, k) => a + (b - a) * k;

/** Arranque y frenada suaves, más marcados que `smooth`. */
export const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** smoothstep: 0 antes de `a`, 1 después de `b`, transición suave entre ambos. */
export const ramp = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
