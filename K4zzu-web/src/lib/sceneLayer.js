import { updateSceneMouse } from './scene.js';

/**
 * Una capa del escenario: un renderer ASCII que dibuja en su propio canvas fuera de pantalla.
 * El escenario (Journey) pide a cada capa que se dibuje y luego las mezcla en el canvas visible.
 *
 * @param {object} cfg
 * @param {Function} cfg.create       createXRenderer(canvas, opts)
 * @param {object}   [cfg.extra]      objetos mutables que el renderer lee cada fotograma (view, system…)
 * @param {number}   [cfg.stillFrame] fotograma usado como imagen estática con movimiento reducido
 */
// Cada capa empieza a contar en un fotograma distinto: así las capas de fondo, que se redibujan
// uno de cada varios, no coinciden todas en el mismo fotograma
let created = 0;

export function createSceneLayer({ create, extra = {}, stillFrame = 150 }) {
  const mouse = { x: 0, y: 0, a: 0 };
  const opts = { trail: 0.4, glow: true, showHud: true, mouse, ...extra };
  const st = { r: null, canvas: null, W: 0, H: 0, frame: 0, calls: created++, seenDown: 0, drawn: false };
  // Dónde está ahora el astro de la capa (lo actualiza la escena) y dónde estaba al dibujarla
  const anchor = { x: 0, y: 0 };
  const drawnAt = { x: 0, y: 0 };

  // El canvas se crea al primer dibujo (en el navegador), nunca durante el pre-render.
  const ensure = ({ W, H }) => {
    if (!st.canvas) st.canvas = document.createElement('canvas');
    if (!st.r || st.W !== W || st.H !== H) {
      st.canvas.width = st.W = W;
      st.canvas.height = st.H = H;
      opts.width = W;
      opts.height = H;
      st.r = create(st.canvas, () => opts);
    }
  };

  return {
    /** Opciones que lee el renderer; se pueden cambiar entre fotogramas (p. ej. showHud). */
    opts,
    get canvas() {
      return st.canvas;
    },
    /** Posición en pantalla del astro de la capa (unidades de alto de escena). La fija la escena. */
    anchor,
    /**
     * Cuánto se ha movido el astro desde que se dibujó la capa, en px del canvas. Las capas de fondo
     * se redibujan sólo de vez en cuando; entre medias se desplaza su imagen y el movimiento sigue fluido.
     */
    shift(size) {
      return { x: (anchor.x - drawnAt.x) * size.H, y: (anchor.y - drawnAt.y) * size.H };
    },
    /**
     * Avanza un fotograma. Con `every` > 1 sólo redibuja uno de cada `every` (capas de fondo);
     * el canvas conserva la última imagen entre medias.
     */
    render(size, rect, mouseActive, every = 1) {
      ensure(size);
      st.seenDown = updateSceneMouse(mouse, rect, size.W, st.seenDown, mouseActive, size.H);
      // La primera vez se dibuja siempre, para no mostrar una capa vacía
      if (st.calls++ % every === 0 || !st.drawn) {
        st.drawn = true;
        st.r.renderAt(st.frame++);
        drawnAt.x = anchor.x;
        drawnAt.y = anchor.y;
      }
    },
    /** Dibuja un fotograma estático ya asentado (movimiento reducido). */
    still(size) {
      ensure(size);
      mouse.a = 0;
      st.frame = Math.max(st.frame, stillFrame);
      // Unos pocos fotogramas para que la estela (trail) del estado anterior se desvanezca
      for (let k = 0; k < 6; k++) st.r.renderAt(st.frame++);
      drawnAt.x = anchor.x;
      drawnAt.y = anchor.y;
    },
  };
}
