import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { JourneyContext } from '../hooks/useJourney.js';
import { useAnimationLoop } from '../hooks/useAnimationLoop.js';
import { useMotion } from '../hooks/useMotion.js';
import { clamp01, frameGate, sceneSize } from '../lib/scene.js';
import { drawLensed } from '../lib/lens.js';
import { COLLAPSE_END, REBIRTH_AT, collapseAt } from '../lib/collapse.js';
import './Journey.css';

// Fracción de un tramo que hay que recorrer para que, al soltar, la cámara siga hasta la otra parada
const SETTLE_THRESHOLD = 0.05;
// Lo mismo cuando una escena pide retener la cámara (shared.holdUntil): hace falta un gesto más decidido
const HOLD_THRESHOLD = 0.3;
// Tiempo (s) con el que la cámara alcanza a la posición del scroll: suaviza los saltos de la rueda
const CAMERA_LAG = 0.11;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
// Recorrido completo (tour): duración de cada tramo, pausa en cada parada y vuelta al inicio
const TOUR_LEG_MS = 2600;
const TOUR_PAUSE_MS = 700;
const TOUR_HOME_MS = 4200;
// Vuelo directo entre dos paradas que no son vecinas (p. ej. del final al inicio)
const FLIGHT_MS = 3200;
// Estado del colapso que reciben las escenas (se reutiliza el mismo objeto)
const collapseState = {};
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
      // Recorrido completo en curso, y colapso con el que termina: { t0 } (ver collapse.js)
      touring: false,
      collapse: null,
      // Lo que reciben las escenas en update(); `shared` les permite pasarse datos (p. ej. el zoom de enfoque)
      state: {
        from: 0, to: 1, t: 0, resting: true, fresh: true, out: 0, rect: null, size: null, now: 0, dt: 0, animate: true, shared: {},
        // Colapso en curso (ver collapse.js): null, o { sink, stars, hole, flash, gain, over, empty, ui }
        collapse: null,
        /** Cercanía de la cámara a una parada: 1 en ella, 0 si no es ni el origen ni el destino del viaje. */
        near(stop) {
          return stop === this.from ? 1 - this.t : stop === this.to ? this.t : 0;
        },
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
      st.touring = false;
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
      if (!step) {
        // El recorrido completo termina con el agujero negro tragándoselo todo
        if (st.touring) {
          st.touring = false;
          st.collapse = { t0: performance.now() };
        }
        return;
      }
      if (step.fly != null) {
        flyTo(step.fly, st.lastStop, step.dur);
        return;
      }
      const m = measure();
      const from = window.scrollY;
      st.anim = { from, to: step.stop == null ? from : m.top + step.stop * m.leg, stop: step.stop ?? st.lastStop, t0: performance.now(), dur: step.dur };
    };

    /**
     * Recorrido completo: desde donde esté, la cámara visita cada parada que queda por delante,
     * se detiene un momento en cada una y al final vuelve al inicio. Cualquier gesto lo interrumpe.
     */
    const tour = () => {
      if (pausedRef.current || !rootRef.current) return;
      const here = Math.round(measure().raw);
      st.queue = [];
      for (let i = here + 1; i <= last; i++) st.queue.push({ stop: i, dur: TOUR_LEG_MS }, { stop: null, dur: TOUR_PAUSE_MS });
      st.queue.push(here === 1 && last === 1 ? { stop: 0, dur: TOUR_HOME_MS } : { fly: 0, dur: TOUR_HOME_MS });
      st.anim = null;
      st.touring = true;
      st.collapse = null;
      nextInQueue();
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
      s.resting = s.t < 0.005 || s.t > 0.995;
      s.out = m.out;
      s.rect = rect;
      s.size = sceneSize(rect.width, rect.height);
      s.now = now;
      s.dt = dt;
      s.animate = animate;
      // Colapso: sólo en la portada; si la cámara se va, se da por terminado
      if (st.collapse && (!animate || m.raw > 0.02 || now - st.collapse.t0 >= COLLAPSE_END)) st.collapse = null;
      s.collapse = st.collapse ? collapseAt(now - st.collapse.t0, collapseState) : null;
      // Durante el colapso también se va la interfaz (menú, telemetría)
      const ui = s.collapse ? s.collapse.ui : 1;
      if (ui !== st.ui) {
        st.ui = ui;
        root.style.setProperty('--ui', ui.toFixed(3));
        root.classList.toggle('journey--void', ui < 0.05);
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
      // Se parte de negro y cada capa se suma quedándose con el píxel más claro
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'lighten';
      let letters = 0;
      st.scenes.forEach((scene, i) => {
        if (!every[i]) return;
        if (animate) scene.layer.render(s.size, every[i]);
        else scene.layer.still(s.size);
        letters += scene.layer.glyphs;
        const shift = scene.layer.shift(s.size);
        const at = scene.layer.offset;
        // Lo que está más lejos que el agujero negro se ve a través de su lente (ver lens.js)
        if (hole && scene.layer.depth > hole.depth) {
          drawLensed(ctx, scene.layer.canvas, at.x + shift.x, at.y + shift.y, hole.x * s.size.H + s.size.W / 2, (hole.y + 0.5) * s.size.H, hole.r * s.size.H);
        } else {
          ctx.drawImage(scene.layer.canvas, at.x + shift.x, at.y + shift.y);
        }
      });
      // Destello con el que termina el colapso: un fogonazo en el centro del agujero negro
      const flash = s.collapse ? s.collapse.flash : 0;
      if (flash > 0.01 && s.shared.flashAt) {
        const fx = s.shared.flashAt.x * s.size.H + s.size.W / 2;
        const fy = (s.shared.flashAt.y + 0.5) * s.size.H;
        const radius = s.size.H * (0.08 + 0.55 * (1 - flash) + 0.25 * flash);
        const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, radius);
        glow.addColorStop(0, `rgb(255 250 240 / ${flash.toFixed(3)})`);
        glow.addColorStop(0.12, `rgb(255 214 160 / ${(flash * 0.8).toFixed(3)})`);
        glow.addColorStop(0.4, `rgb(255 150 70 / ${(flash * 0.22).toFixed(3)})`);
        glow.addColorStop(1, 'rgb(255 140 60 / 0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, cv.width, cv.height);
        // Un rayo horizontal fino, como el destello de una lente
        ctx.fillStyle = `rgb(255 236 210 / ${(flash * 0.7).toFixed(3)})`;
        const reach = s.size.W * (0.15 + 0.5 * flash);
        ctx.fillRect(fx - reach, fy - 1, reach * 2, 2);
      }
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
      st.touring = false;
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
    history.replaceState(null, '', i ? `#${stops[i].id}` : location.pathname + location.search);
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
