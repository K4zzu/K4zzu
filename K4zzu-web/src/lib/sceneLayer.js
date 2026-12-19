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
export function createSceneLayer({ create, extra = {}, stillFrame = 150 }) {
  const mouse = { x: 0, y: 0, a: 0 };
  const opts = { trail: 0.4, glow: true, showHud: true, mouse, ...extra };
  const st = { r: null, canvas: null, W: 0, H: 0, frame: 0, calls: 0, seenDown: 0 };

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
    /**
     * Avanza un fotograma. Con `every` > 1 sólo redibuja uno de cada `every` (capas de fondo);
     * el canvas conserva la última imagen entre medias.
     */
    render(size, rect, mouseActive, every = 1) {
      ensure(size);
      st.seenDown = updateSceneMouse(mouse, rect, size.W, st.seenDown, mouseActive, size.H);
      if (st.calls++ % every === 0) st.r.renderAt(st.frame++);
    },
    /** Dibuja un fotograma estático ya asentado (movimiento reducido). */
    still(size) {
      ensure(size);
      mouse.a = 0;
      st.frame = Math.max(st.frame, stillFrame);
      // Unos pocos fotogramas para que la estela (trail) del estado anterior se desvanezca
      for (let k = 0; k < 6; k++) st.r.renderAt(st.frame++);
    },
  };
}
