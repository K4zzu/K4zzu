import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { JourneyContext } from '../hooks/useJourney.js';
import { useAnimationLoop } from '../hooks/useAnimationLoop.js';
import { useMotion } from '../hooks/useMotion.js';
import { clamp01, frameGate, sceneSize } from '../lib/scene.js';
import { drawLensed } from '../lib/lens.js';
import { COLLAPSE_END, REBIRTH_AT, collapseAt } from '../lib/collapse.js';
import { FLYOVER_MS } from '../lib/flyover.js';
import { createInfall } from '../lib/infall.js';
import './Journey.css';

// Fracción de un tramo que hay que recorrer para que, al soltar, la cámara siga hasta la otra parada
const SETTLE_THRESHOLD = 0.05;
// Lo mismo cuando una escena pide retener la cámara (shared.holdUntil): hace falta un gesto más decidido
const HOLD_THRESHOLD = 0.3;
// Tiempo (s) con el que la cámara alcanza a la posición del scroll: suaviza los saltos de la rueda
const CAMERA_LAG = 0.11;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
// Vibración máxima de la cámara durante el colapso (px)
const SHAKE_PX = 9;
// Vuelo directo entre dos paradas que no son vecinas (p. ej. del final al inicio)
const FLIGHT_MS = 3200;
// Estado del colapso que reciben las escenas (se reutiliza el mismo objeto)
const collapseState = {};
const STAR_GLYPHS = ['.', '*', '+'];

/** Pinta un campo de estrellas (ver starfield.js) como lo hacen los renderers: un carácter por celda. */
function paintStars(ctx, sky, { W, H }) {
  const cols = Math.floor((W - 2) / 7);
  const rows = Math.floor((H - 2) / 11);
  if (!sky || sky.L.length !== cols * rows) return;
  ctx.font = '12px Consolas, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < sky.L.length; i++) {
    const L = sky.L[i];
    if (L <= 0) continue;
    ctx.fillStyle = `rgb(${(220 * L) | 0} ${(228 * L) | 0} ${(255 * L) | 0})`;
    ctx.fillText(STAR_GLYPHS[sky.g[i]], 1 + (i % cols) * 7 + 3.5, 1 + Math.floor(i / cols) * 11 + 9);
  }
}

/**
 * El destello: `f` (0..1) es su avance. Un fogonazo blanco que llena la pantalla un instante, un
 * núcleo cálido que se apaga despacio, una onda que se expande y rayos como los de una lente.
 */
function drawFlash(ctx, x, y, W, H, f) {
  const rise = Math.min(1, f / 0.05);
  const fade = (1 - f) ** 2;
  const reach = Math.hypot(W, H);
  ctx.globalCompositeOperation = 'lighter';
  const halo = (radius, stops) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, colour, alpha] of stops) g.addColorStop(at, `rgb(${colour} / ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  // Fogonazo: la luz llena la pantalla un instante, más intensa en el centro
  const burst = rise * Math.max(0, 1 - f / 0.34) ** 2;
  if (burst > 0.01) halo(reach, [[0, '255 250 240', burst], [0.25, '255 236 208', burst * 0.75], [1, '255 200 150', burst * 0.3]]);
  // Núcleo al rojo blanco, que se apaga despacio, y su halo cálido
  halo(H * (0.05 + 0.1 * fade), [[0, '255 255 250', rise * (1 - f) ** 0.8], [0.35, '255 236 190', rise * fade], [1, '255 180 90', 0]]);
  halo(H * (0.25 + 0.7 * Math.sqrt(f)), [[0, '255 214 150', rise * fade * 0.55], [0.3, '255 150 70', rise * fade * 0.22], [1, '255 110 40', 0]]);
  // Onda expansiva: un anillo de luz difuso que se abre y se desvanece
  const ring = H * (0.03 + 1.25 * f ** 0.6);
  const width = H * (0.012 + 0.05 * f);
  const wave = (1 - f) ** 2 * 0.6 * rise;
  if (wave > 0.01) {
    const outer = ring + width;
    const g = ctx.createRadialGradient(x, y, Math.max(0, ring - width), x, y, outer);
    g.addColorStop(0, 'rgb(255 190 120 / 0)');
    g.addColorStop(0.5, `rgb(255 232 196 / ${wave.toFixed(3)})`);
    g.addColorStop(1, 'rgb(255 170 100 / 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Rayos: uno horizontal largo, uno vertical corto y dos diagonales tenues
  const spike = (angle, reach, alpha, width) => {
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach;
    const beam = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
    beam.addColorStop(0, 'rgb(255 236 210 / 0)');
    beam.addColorStop(0.5, `rgb(255 244 226 / ${alpha.toFixed(3)})`);
    beam.addColorStop(1, 'rgb(255 236 210 / 0)');
    ctx.strokeStyle = beam;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  };
  const beams = rise * (1 - f) ** 1.3;
  spike(0, W * (0.25 + 0.6 * beams), beams, 2.5);
  spike(Math.PI / 2, H * (0.12 + 0.3 * beams), beams * 0.8, 2);
  spike(Math.PI / 4, H * 0.3 * beams, beams * 0.35, 1.5);
  spike(-Math.PI / 4, H * 0.3 * beams, beams * 0.35, 1.5);
}
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/**
 * El escenario: un canvas fijo a pantalla completa y una pista de scroll más alta que la pantalla.
 * La posición del scroll dentro de la pista mueve la cámara de una parada a la siguiente. Cada escena
 * hija se registra con useJourneyScene y decide qué dibujar según dónde esté la cámara: viaja de la
 * parada `from` a la `to`, y `t` (0..1) es cuánto lleva recorrido.
 *
 * Saltar a una parada que no es vecina (menú, atajos) no pasa por las intermedias: la cámara hace
 * un vuelo directo y el scroll se coloca ya en el destino.
 *
 * El scroll es el nativo (rueda, dedo, teclado, barra); sólo al soltarlo a medio tramo se completa
 * el viaje hasta la parada que corresponda.
 *
 * @param {{id: string, label: string}[]} stops  paradas, en orden de scroll; todas salen en el menú
 * @param {React.ReactNode} navExtra  controles adicionales del menú (p. ej. el selector de idioma)
 */
export default function Journey({ stops, navExtra, children }) {
  const { paused } = useMotion();
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const markerRefs = useRef([]);
  const gate = useRef(frameGate(30));
  const pausedRef = useRef(paused);
  useLayoutEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stRef = useRef(null);
  if (!stRef.current) {
    stRef.current = {
      scenes: [],
      p: 0,
      started: false,
      lastT: 0,
      lastStop: 0,
      lastY: 0,
      dir: 1,
      touching: false,
      anim: null,
      // Vuelo directo en curso: { from, to, t0, dur }
      flight: null,
      // Medidas en caché (ver frame): rectángulo del canvas y posición de la pista
      rect: null,
      track: null,
      frames: 0,
      dirty: true,
      stale: true,
      // Viajes pendientes de un recorrido completo (ver tour)
      queue: [],
      // Recorrido completo en curso (vuelo libre, ver flyover.js) y colapso con el que termina
      // (collapse.js): { t0 }
      cine: null,
      collapse: null,
      // Para el colapso: lienzo auxiliar y deformación de la caída (infall.js)
      scratch: null,
      infall: null,
      shaking: false,
      ui: 1,
      // Parada que refleja ahora la URL (-1: aún ninguna)
      urlStop: -1,
      // Lo que reciben las escenas en update(); `shared` les permite pasarse datos (p. ej. el zoom de enfoque)
      state: {
        from: 0, to: 1, t: 0, resting: true, fresh: true, out: 0, rect: null, size: null, now: 0, dt: 0, animate: true, shared: {},
        // Recorrido completo: ms desde que empezó el vuelo (-1 si no hay) y, después, el colapso
        // (null, o el estado que da collapseAt)
        cine: -1,
        collapse: null,
        // Visibilidad de la interfaz (0..1): se va durante el recorrido y vuelve al final
        ui: 1,
        /** Cercanía de la cámara a una parada: 1 en ella, 0 si no es ni el origen ni el destino del viaje. */
        near(stop) {
          return (stop === this.from ? 1 - this.t : stop === this.to ? this.t : 0) * (1 - this.lift);
        },
        // Recorrido completo: 0..1, cuánto se ha despegado la cámara de la parada en la que estaba.
        // Las escenas lo notan como si la cámara se fuera de viaje (ver near)
        lift: 0,
      },
    };
  }

  const api = useMemo(() => {
    const st = stRef.current;
    const last = stops.length - 1;

    /** Dónde está el scroll respecto a la pista: `raw` en paradas, `out` en px más allá de la última. */
    const measure = () => {
      // La pista no se mueve dentro del documento: su posición sólo se vuelve a medir cuando
      // cambia la maquetación (ver `fresh` en frame)
      if (st.stale || !st.track) {
        const root = rootRef.current;
        const marks = markerRefs.current;
        st.track = {
          top: root.getBoundingClientRect().top + window.scrollY,
          leg: Math.max(1, marks[1].offsetTop - marks[0].offsetTop),
        };
      }
      const { top, leg } = st.track;
      const y = window.scrollY - top;
      return { top, leg, raw: Math.max(0, Math.min(last, y / leg)), out: y - leg * last };
    };

    /** Vuelo directo de la parada `from` a la `to`; el scroll salta ya al destino. */
    const flyTo = (to, from, dur = FLIGHT_MS) => {
      const m = measure();
      st.anim = null;
      st.flight = { from, to, t0: performance.now(), dur };
      st.lastStop = to;
      window.scrollTo({ top: m.top + to * m.leg, behavior: 'instant' });
      st.p = to;
    };

    const goTo = (i) => {
      st.queue = [];
      st.cine = null;
      const m = measure();
      const from = window.scrollY;
      const to = m.top + i * m.leg;
      const dist = Math.abs(to - from) / m.leg;
      if (pausedRef.current || dist < 0.002) {
        window.scrollTo({ top: to, behavior: 'instant' });
        st.lastStop = i;
        return;
      }
      // A una parada que no es vecina se va en vuelo directo, sin pasar por las de en medio
      if (dist > 1.02) {
        flyTo(i, Math.round(m.raw));
        return;
      }
      st.anim = { from, to, stop: i, t0: performance.now(), dur: 700 + 1500 * Math.min(1.5, dist) };
    };

    /** Empieza el siguiente viaje de la cola (o una pausa en la parada, si `to` es null). */
    const nextInQueue = () => {
      const step = st.queue.shift();
      if (!step) return;
      if (step.fly != null) {
        flyTo(step.fly, st.lastStop, step.dur);
        return;
      }
      const m = measure();
      const from = window.scrollY;
      st.anim = { from, to: step.stop == null ? from : m.top + step.stop * m.leg, stop: step.stop ?? st.lastStop, t0: performance.now(), dur: step.dur };
    };

    /**
     * Recorrido completo: la cámara se eleva hasta ver todo lo que hay, pasa junto a cada astro y
     * termina frente al agujero negro, que se lo traga todo (ver flyover.js y collapse.js). Es un
     * vuelo libre, que no mueve la página. Cualquier gesto lo interrumpe.
     */
    const tour = () => {
      if (pausedRef.current || !rootRef.current || st.cine || st.collapse) return;
      const m = measure();
      st.queue = [];
      st.anim = null;
      st.flight = null;
      // La página se queda donde está: la cámara despega de esa parada (la escena de la portada la
      // lleva desde ahí) y el scroll no vuelve arriba hasta que termina el vuelo
      st.lastStop = Math.round(m.raw);
      st.cine = { t0: performance.now() };
    };

    /** Al terminar un scroll: si quedó a medio tramo, completa el viaje. */
    const settle = () => {
      if (st.anim || st.flight || st.touching || pausedRef.current || !rootRef.current) return;
      const m = measure();
      if (m.out > 0) {
        st.lastStop = last;
        return;
      }
      const near = Math.round(m.raw);
      if (Math.abs(m.raw - near) < 0.004) {
        st.lastStop = near;
        return;
      }
      const moved = Math.abs(m.raw - st.lastStop);
      const threshold = performance.now() < (st.state.shared.holdUntil || 0) ? HOLD_THRESHOLD : SETTLE_THRESHOLD;
      goTo(moved < threshold ? st.lastStop : st.dir > 0 ? Math.ceil(m.raw) : Math.floor(m.raw));
    };

    const frame = (now, animate) => {
      const root = rootRef.current;
      const cv = canvasRef.current;
      if (!root || !cv) return;

      if (st.anim && animate) {
        const a = st.anim;
        const k = clamp01((now - a.t0) / a.dur);
        window.scrollTo({ top: a.from + (a.to - a.from) * easeInOut(k), behavior: 'instant' });
        if (k >= 1) {
          st.lastStop = a.stop;
          st.anim = null;
          nextInQueue();
        }
      }

      // Medir la maquetación obliga al navegador a recalcularla, así que no se hace en cada
      // fotograma: sólo cuando algo cambió (tamaño, idioma, panel) y, por si acaso, dos veces por segundo.
      // `fresh` avisa a las escenas de que les toca volver a medir.
      st.frames++;
      st.stale = st.dirty || !st.rect || st.frames % 30 === 0;
      st.dirty = false;
      const m = measure();
      const dt = Math.min(0.1, (now - (st.lastT || now)) / 1000);
      st.lastT = now;
      if (!animate) st.p = Math.round(m.raw); // movimiento reducido: sin viaje, sólo las paradas
      else if (!st.started) st.p = m.raw;
      else st.p += (m.raw - st.p) * (1 - Math.exp(-dt / CAMERA_LAG));
      if (Math.abs(m.raw - st.p) < 0.0004) st.p = m.raw;
      if (!st.started) {
        st.started = true;
        st.lastStop = Math.round(m.raw);
        st.lastY = window.scrollY;
      }

      if (st.stale) st.rect = cv.getBoundingClientRect();
      const rect = st.rect;
      if (rect.height < 10) return;
      const s = st.state;
      s.fresh = st.stale;
      if (st.flight && animate) {
        const f = st.flight;
        const k = clamp01((now - f.t0) / f.dur);
        s.from = f.from;
        s.to = f.to;
        s.t = easeInOut(k);
        if (k >= 1) {
          st.flight = null;
          st.p = m.raw;
          nextInQueue();
        }
      } else {
        // Con el scroll: de una parada a la siguiente
        s.from = Math.min(last - 1, Math.floor(st.p));
        s.to = s.from + 1;
        s.t = st.p - s.from;
      }
      // Recorrido completo: el vuelo y, al terminar, el colapso
      if (st.cine && !animate) st.cine = null;
      if (st.cine && now - st.cine.t0 >= FLYOVER_MS) {
        // El vuelo termina frente al agujero negro: la página pasa a la portada, donde ocurre el
        // colapso. No se nota: la cámara ya está ahí y no hay nada más en pantalla
        st.cine = null;
        st.collapse = { t0: now };
        window.scrollTo({ top: m.top, behavior: 'instant' });
        st.p = 0;
        st.lastStop = 0;
        st.lastY = window.scrollY;
        m.raw = 0;
        m.out = -m.leg * last;
        s.from = 0;
        s.to = 1;
        s.t = 0;
      }
      s.cine = st.cine ? now - st.cine.t0 : -1;
      const lifted = clamp01(Math.max(0, s.cine) / 1100);
      s.lift = lifted * lifted * (3 - 2 * lifted);
      // Durante el recorrido la cámara no está quieta aunque el scroll lo esté
      s.resting = (s.t < 0.005 || s.t > 0.995) && !st.cine && !st.collapse;
      s.out = m.out;
      s.rect = rect;
      s.size = sceneSize(rect.width, rect.height);
      s.now = now;
      s.dt = dt;
      s.animate = animate;
      // Colapso: sólo en la portada; si la cámara se va, se da por terminado
      if (st.collapse && (!animate || m.raw > 0.02 || now - st.collapse.t0 >= COLLAPSE_END)) st.collapse = null;
      s.collapse = st.collapse ? collapseAt(now - st.collapse.t0, collapseState) : null;
      // Durante el recorrido y el colapso se va la interfaz (texto, menú, telemetría)
      const ui = s.collapse ? s.collapse.ui : st.cine ? 1 - clamp01(s.cine / 500) : 1;
      s.ui = ui;
      if (ui !== st.ui) {
        st.ui = ui;
        root.style.setProperty('--ui', ui.toFixed(3));
        root.classList.toggle('journey--void', ui < 0.05);
      }

      // La URL sigue a la cámara: al quedarse en una parada, sea con el menú, el scroll o un atajo,
      // la dirección pasa a ser la de esa parada (#projects…; la portada va sin nada)
      const here = Math.round(m.raw);
      if (s.resting && !st.anim && !st.flight && Math.abs(m.raw - here) < 0.01 && here !== st.urlStop) {
        st.urlStop = here;
        const url = here ? `#${stops[here].id}` : location.pathname + location.search;
        if ((location.hash || '') !== (here ? `#${stops[here].id}` : '')) history.replaceState(null, '', url);
      }

      // Las escenas colocan su contenido (DOM) en cada frame; el canvas se redibuja a 30 fps
      const every = st.scenes.map((scene) => scene.update(s));
      // La capa de más arriba que se dibuja es la que pinta el cielo (así su astro tapa las estrellas);
      // las escenas lo leen en el fotograma siguiente
      s.shared.topOrder = st.scenes.reduce((top, scene, i) => (every[i] ? scene.order : top), -1);
      if (animate && !gate.current(now)) return;

      if (cv.width !== s.size.W || cv.height !== s.size.H) {
        cv.width = s.size.W;
        cv.height = s.size.H;
      }
      const ctx = cv.getContext('2d');
      const hole = s.shared.hole;
      const c = s.collapse;
      const { W, H } = s.size;
      let letters = 0;
      const drawLayer = (target, scene, i, lens) => {
        if (animate) scene.layer.render(s.size, every[i]);
        else scene.layer.still(s.size);
        letters += scene.layer.glyphs;
        const shift = scene.layer.shift(s.size);
        const at = scene.layer.offset;
        // Lo que está más lejos que el agujero negro se ve a través de su lente (ver lens.js)
        if (lens && hole && scene.layer.depth > hole.depth) {
          drawLensed(target, scene.layer.canvas, at.x + shift.x, at.y + shift.y, hole.x * H + W / 2, (hole.y + 0.5) * H, hole.r * H);
        } else {
          target.drawImage(scene.layer.canvas, at.x + shift.x, at.y + shift.y);
        }
      };
      const centre = s.shared.flashAt;
      const fx = centre ? centre.x * H + W / 2 : W / 2;
      const fy = centre ? (centre.y + 0.5) * H : H / 2;

      // Se parte de negro y cada capa se suma quedándose con el píxel más claro
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      if (c && !c.over && animate) {
        // Colapso: lo que cae al agujero negro se dibuja aparte y se deforma hacia él (infall.js)
        if (!st.scratch) {
          st.scratch = document.createElement('canvas');
          st.infall = createInfall();
        }
        const sc = st.scratch;
        if (sc.width !== W || sc.height !== H) {
          sc.width = W;
          sc.height = H;
        }
        const sx = sc.getContext('2d', { willReadFrequently: true });
        sx.globalCompositeOperation = 'source-over';
        sx.clearRect(0, 0, W, H);
        sx.globalCompositeOperation = 'lighten';
        if (c.implode <= 0) {
          // Primero el mundo: las estrellas y los astros se estiran y giran al caer; el agujero
          // negro sigue intacto, y su sombra tapa lo que llega a ella
          paintStars(sx, s.shared.sky, s.size);
          st.scenes.forEach((scene, i) => {
            if (every[i] && scene.order !== 0) drawLayer(sx, scene, i, false);
          });
          const reach = Math.hypot(Math.max(fx, W - fx), Math.max(fy, H - fy));
          // Junto al agujero negro la marea actúa desde el principio: lo que se acerca a él se
          // estira y se enrolla aunque el resto del cielo apenas haya empezado a caer
          const tidal = hole ? hole.r * H * 2.2 * Math.min(1, c.progress / 0.15) : 0;
          st.infall.apply(sx, W, H, fx, fy, Math.hypot(c.pull * reach * 1.06, tidal), 1.7 * c.pull + 0.9 * Math.min(1, c.progress / 0.15));
          ctx.drawImage(sc, 0, 0);
          if (hole) {
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(fx, fy, hole.r * H * 0.96, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalCompositeOperation = 'lighten';
          st.scenes.forEach((scene, i) => {
            if (every[i] && scene.order === 0) drawLayer(ctx, scene, i, false);
          });
        } else {
          // Después el propio agujero negro: su disco cae hacia el centro hasta que no queda nada
          st.scenes.forEach((scene, i) => {
            if (every[i] && scene.order === 0) drawLayer(sx, scene, i, false);
          });
          st.infall.apply(sx, W, H, fx, fy, c.implode * H * 0.98, 2.6 * c.implode);
          ctx.drawImage(sc, 0, 0);
        }
      } else {
        ctx.globalCompositeOperation = 'lighten';
        st.scenes.forEach((scene, i) => {
          if (every[i]) drawLayer(ctx, scene, i, true);
        });
      }

      // La cámara vibra mientras todo cae: más cuanto más avanza la absorción
      const shake = c && animate ? c.shake : 0;
      if (shake > 0.01) {
        const amp = SHAKE_PX * shake;
        const dx = (Math.sin(now * 0.071) * 0.5 + (Math.random() - 0.5)) * amp;
        const dy = (Math.cos(now * 0.093) * 0.5 + (Math.random() - 0.5)) * amp;
        cv.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        st.shaking = true;
      } else if (st.shaking) {
        cv.style.transform = '';
        st.shaking = false;
      }

      // Destello con el que termina el colapso
      if (c && c.flash > 0 && animate) drawFlash(ctx, fx, fy, W, H, c.flash);
      // Total de caracteres en pantalla en este fotograma (lo muestra la telemetría)
      s.shared.letters = letters;
    };

    return {
      register(scene) {
        st.scenes.push(scene);
        st.scenes.sort((a, b) => a.order - b.order);
        return () => {
          st.scenes.splice(st.scenes.indexOf(scene), 1);
        };
      },
      goTo,
      tour,
      /** Avisa de que la maquetación ha cambiado: las escenas volverán a medir en el próximo fotograma. */
      invalidate() {
        st.dirty = true;
      },
      /** Con movimiento reducido no hay bucle: las escenas piden un redibujado cuando cambian. */
      repaint() {
        if (pausedRef.current) requestAnimationFrame((now) => frame(now, false));
      },
      settle,
      frame,
      measure,
    };
    // `stops` es fijo durante la vida del componente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useAnimationLoop(rootRef, {
    paused,
    step: (now) => api.frame(now, true),
    still: () => api.frame(performance.now(), false),
  });

  // Cualquier cambio de tamaño obliga a volver a medir
  useEffect(() => {
    const observer = new ResizeObserver(() => api.invalidate());
    observer.observe(rootRef.current);
    window.addEventListener('resize', api.invalidate);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', api.invalidate);
    };
  }, [api]);

  useEffect(() => {
    const st = stRef.current;
    const opts = { passive: true };

    if (paused) {
      // Sin animación: se redibuja sólo cuando el scroll cambia de parada
      let shown = -1;
      const onScroll = () => {
        const stop = Math.round(api.measure().raw);
        if (stop !== shown) {
          shown = stop;
          api.repaint();
        }
      };
      window.addEventListener('scroll', onScroll, opts);
      return () => window.removeEventListener('scroll', onScroll);
    }

    const cancel = () => {
      st.anim = null;
      st.flight = null;
      st.queue = [];
      st.cine = null;
      // Un gesto durante el colapso no lo deja a medias: salta a cuando la página vuelve a nacer
      if (st.collapse && performance.now() - st.collapse.t0 < REBIRTH_AT) st.collapse.t0 = performance.now() - REBIRTH_AT;
    };
    // `scrollend` avisa cuando el scroll (y su inercia) ha parado; donde no existe se aproxima con una espera
    const hasScrollEnd = 'onscrollend' in window;
    let timer = 0;
    const onScroll = () => {
      const y = window.scrollY;
      if (y !== st.lastY) st.dir = y > st.lastY ? 1 : -1;
      st.lastY = y;
      if (!hasScrollEnd) {
        clearTimeout(timer);
        timer = setTimeout(api.settle, 120);
      }
    };
    const onTouchStart = () => {
      st.touching = true;
      cancel();
    };
    const onTouchEnd = () => {
      st.touching = false;
      // Si el dedo se levanta sin inercia no hay más eventos de scroll: se comprueba igualmente
      clearTimeout(timer);
      timer = setTimeout(api.settle, 160);
    };
    const onKey = (e) => {
      if (SCROLL_KEYS.has(e.key)) cancel();
    };

    window.addEventListener('scroll', onScroll, opts);
    window.addEventListener('scrollend', api.settle, opts);
    // Cualquier gesto del usuario interrumpe un viaje automático: manda quien hace scroll
    window.addEventListener('wheel', cancel, opts);
    window.addEventListener('mousedown', cancel, opts);
    window.addEventListener('touchstart', onTouchStart, opts);
    window.addEventListener('touchend', onTouchEnd, opts);
    window.addEventListener('touchcancel', onTouchEnd, opts);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      cancel();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', api.settle);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('mousedown', cancel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('keydown', onKey);
    };
  }, [api, paused]);

  const travel = (i) => (e) => {
    e.preventDefault();
    api.goTo(i);
  };

  return (
    <JourneyContext.Provider value={api}>
      <div ref={rootRef} className="journey" style={{ '--stops': stops.length }}>
        {stops.map((stop, i) => (
          <span
            key={stop.id}
            id={stop.id}
            ref={(el) => { markerRefs.current[i] = el; }}
            className="journey__stop"
            style={{ '--i': i }}
          />
        ))}
        <div className="stage">
          <canvas ref={canvasRef} className="scene-canvas stage__canvas" width="1080" height="960" aria-hidden="true" />
          <nav className="stage__nav" aria-label="Main">
            {stops.map((stop, i) => (
              <a key={stop.id} href={`#${stop.id}`} onClick={travel(i)}>{stop.label}</a>
            ))}
            {navExtra}
          </nav>
          {children}
        </div>
      </div>
    </JourneyContext.Provider>
  );
}
