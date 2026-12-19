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
// Margen (px) alrededor del astro en modo ventana: deja sitio al resplandor y a pequeños desplazamientos
const WINDOW_MARGIN = 44;
const ORIGIN = { x: 0, y: 0 };

export function createSceneLayer({ create, extra = {}, stillFrame = 150 }) {
  // Sin `mouse`: los renderers saben dispersar los caracteres bajo el puntero, pero aquí no se usa
  const opts = { trail: 0.4, glow: true, showHud: true, ...extra };
  const st = { r: null, canvas: null, W: 0, H: 0, windowed: false, frame: 0, calls: created++, drawn: false };
  // Dónde está ahora el astro de la capa (lo actualiza la escena) y dónde estaba al dibujarla
  const anchor = { x: 0, y: 0 };
  const drawnAt = { x: 0, y: 0 };

  // Ventana en uso (modo ventana): posición y tamaño en px de la escena completa
  let win = null;

  /** Ventana que contiene el círculo `box` con margen, alineada a la rejilla de caracteres. */
  const windowFor = (box, { W, H }) => {
    const cx = box.x * H + W / 2;
    const cy = (box.y + 0.5) * H;
    const r = box.r * H + WINDOW_MARGIN;
    const cols = Math.ceil((2 * r) / 14) * 2;
    const rows = Math.ceil((2 * r) / 22) * 2;
    return {
      w: cols * 7 + 2,
      h: rows * 11 + 2,
      left: Math.round((cx - cols * 3.5) / 7) * 7,
      top: Math.round((cy - rows * 5.5) / 11) * 11,
    };
  };
  /** ¿Sigue cabiendo el astro en la ventana actual, sin que ésta se haya quedado grande? */
  const stillFits = (box, { W, H }) => {
    if (!win) return false;
    const cx = box.x * H + W / 2;
    const cy = (box.y + 0.5) * H;
    const r = box.r * H + 8;
    const inside = cx - r >= win.left && cy - r >= win.top && cx + r <= win.left + win.w && cy + r <= win.top + win.h;
    return inside && win.w < (2 * r + 2 * WINDOW_MARGIN) * 1.7;
  };

  // El canvas se crea al primer dibujo (en el navegador), nunca durante el pre-render.
  const ensure = (size) => {
    if (!st.canvas) st.canvas = document.createElement('canvas');
    const box = layer.box;
    if (box) {
      // Modo ventana: canvas pequeño, sólo del tamaño del astro
      if (st.r && st.windowed && st.W === size.W && st.H === size.H && stillFits(box, size)) return;
      win = windowFor(box, size);
      st.canvas.width = opts.width = win.w;
      st.canvas.height = opts.height = win.h;
      opts.window = { left: win.left, top: win.top, fullW: size.W, fullH: size.H };
      st.windowed = true;
    } else {
      if (st.r && !st.windowed && st.W === size.W && st.H === size.H) return;
      win = null;
      st.canvas.width = opts.width = size.W;
      st.canvas.height = opts.height = size.H;
      opts.window = undefined;
      st.windowed = false;
    }
    st.W = size.W;
    st.H = size.H;
    st.r = create(st.canvas, () => opts);
  };

  const layer = {
    /** Opciones que lee el renderer; se pueden cambiar entre fotogramas (p. ej. showHud). */
    opts,
    get canvas() {
      return st.canvas;
    },
    /** Posición en pantalla del astro de la capa (unidades de alto de escena). La fija la escena. */
    anchor,
    /**
     * Si la escena lo fija ({ x, y, r } en unidades de alto de escena), la capa se dibuja en modo
     * ventana: un canvas pequeño que sólo cubre ese círculo, en vez de toda la pantalla. Es lo que
     * usan los astros de fondo: ocupan una esquina y dibujarlos a pantalla completa sale carísimo.
     */
    box: null,
    /** Distancia de la cámara al astro de la capa. La fija la escena; decide qué queda detrás del agujero negro. */
    depth: 0,
    /** Caracteres pintados en el último fotograma dibujado. */
    glyphs: 0,
    /** Dónde va el canvas de la capa dentro de la escena completa (px). */
    get offset() {
      return win ? { x: win.left, y: win.top } : ORIGIN;
    },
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
    render(size, every = 1) {
      ensure(size);
      // La primera vez se dibuja siempre, para no mostrar una capa vacía
      if (st.calls++ % every === 0 || !st.drawn) {
        st.drawn = true;
        st.r.renderAt(st.frame++);
        layer.glyphs = st.r.glyphs();
        drawnAt.x = anchor.x;
        drawnAt.y = anchor.y;
      }
    },
    /** Vuelve a empezar la animación del renderer desde su primer fotograma (su entrada incluida). */
    restart() {
      st.frame = 0;
    },
    /** Dibuja un fotograma estático ya asentado (movimiento reducido). */
    still(size) {
      ensure(size);
      st.frame = Math.max(st.frame, stillFrame);
      // Unos pocos fotogramas para que la estela (trail) del estado anterior se desvanezca
      for (let k = 0; k < 6; k++) st.r.renderAt(st.frame++);
      drawnAt.x = anchor.x;
      drawnAt.y = anchor.y;
    },
  };
  return layer;
}
