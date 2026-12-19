import { useEffect, useMemo, useRef } from 'react';
import { createBlackHoleRenderer } from '../lib/renderers/blackHole.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { clamp01, lerp, smooth } from '../lib/scene.js';
import { pointer } from '../lib/pointer.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { PROFILE } from '../data/content.js';
import Typewriter from './Typewriter.jsx';
import './Hero.css';

// Semiancho del disco de acreción ya abierto, en unidades del alto de la escena (ROUT · zoom final)
const DISC_HALF_WIDTH = 0.76;
// Ancho del disco respecto al de la pantalla cuando hay que encogerlo (pantallas estrechas)
const DISC_COVER = 1.3;
// Viaje de la cámara. Primero se aleja: el agujero negro se encoge hasta MID. Después se acerca al
// sistema y el agujero queda de fondo en FAR. `scale` es respecto a su tamaño en la portada;
// `x` es fracción del semiancho de la pantalla e `y` va en unidades de alto (0 = centro).
const MID = { scale: 0.17, x: 0.34, y: -0.17 };
const FAR = { scale: 0.11, x: 0.66, y: -0.34 };
const PULL_BACK_UNTIL = 0.55;
const APPROACH_FROM = 0.45;
// Arrastrar con el ratón orbita la cámara: radianes de giro por px, e inclinación del disco por px
const ORBIT_TILT = 0.006;
const ORBIT_INC = 0.0035;
const ORBIT_INC_RANGE = [-0.14, 0.72];
// Radio (px) alrededor del agujero negro de fondo en el que el ratón lo "despierta" o lo agarra
const WAKE_RADIUS = 260;
const GRAB_RADIUS = 150;

/**
 * Primera parada: el agujero negro. Al alejarse la cámara se encoge y queda como un punto lejano.
 * Manteniendo el clic y arrastrando se orbita a su alrededor.
 */
export default function Hero() {
  const journey = useJourney();
  const rootRef = useRef(null);
  const view = useRef({ scale: 1, x: 0, y: 0, tilt: 0, inc: 0, dim: 0, compactHud: false }).current;
  // Órbita pedida con el ratón (la vista la sigue con un pequeño retardo) y estado para el arrastre
  const orbit = useRef({ tilt: 0, inc: 0, p: 0, cx: 0, cy: 0, awakeUntil: 0 }).current;
  // El disco termina de abrirse hacia t≈8 s; el fotograma 330 (11 s) muestra la escena completa.
  const layer = useMemo(
    () => createSceneLayer({ create: createBlackHoleRenderer, extra: { view }, stillFrame: 330 }),
    [view],
  );

  useJourneyScene({
    order: 0,
    layer,
    update: ({ p: cam, rect, size, now, dt, animate, shared }) => {
      const p = clamp01(cam);
      const aspect = size.W / size.H;

      // En pantallas estrechas el disco (≈1,5 veces el alto de ancho) no cabe: se encoge hasta
      // ocupar algo más que el ancho y se sube para dejar el texto debajo.
      const fit = Math.min(1, (aspect * 0.5 * DISC_COVER) / DISC_HALF_WIDTH);
      const nearY = -0.3 * (1 - fit);

      // Los tamaños se interpolan en escala logarítmica (velocidad de zoom constante)
      const back = smooth(clamp01(p / PULL_BACK_UNTIL));
      const approach = smooth(clamp01((p - APPROACH_FROM) / (1 - APPROACH_FROM)));
      const scale = fit * MID.scale ** back * (FAR.scale / MID.scale) ** approach;
      const x = aspect * 0.5 * lerp(MID.x * back, FAR.x, approach);
      const y = lerp(lerp(nearY, MID.y, back), FAR.y, approach);

      // Cuando la cámara se acerca a un astro del sistema, el agujero negro de fondo se apaga
      // para no competir con el primer plano
      const near = shared.near || 0;
      const zooming = near > 0.001;
      view.dim = near;
      view.scale = scale;
      view.x = x;
      view.y = y;
      view.compactHud = rect.width < 600;
      layer.opts.showHud = p < 0.02;

      // La vista sigue a la órbita pedida con un pequeño retardo, para que el giro sea fluido
      const k = animate ? 1 - Math.exp(-dt / 0.12) : 1;
      view.tilt += (orbit.tilt - view.tilt) * k;
      view.inc += (orbit.inc - view.inc) * k;
      const turning = Math.abs(orbit.tilt - view.tilt) + Math.abs(orbit.inc - view.inc) > 0.0005;

      // Posición del agujero negro en pantalla (para agarrarlo y para saber si el ratón está cerca)
      orbit.p = p;
      orbit.cx = rect.left + rect.width / 2 + x * rect.height;
      orbit.cy = rect.top + rect.height / 2 + y * rect.height;
      if (turning || Math.hypot(pointer.x - orbit.cx, pointer.y - orbit.cy) < WAKE_RADIUS) orbit.awakeUntil = now + 1500;

      const root = rootRef.current;
      if (root) {
        const gone = p > 0.2;
        root.style.opacity = (1 - smooth(clamp01(p / 0.2))).toFixed(3);
        root.style.transform = `translateY(${(-80 * p).toFixed(1)}px)`;
        root.style.visibility = gone ? 'hidden' : 'visible';
        root.inert = gone;
      }
      // De fondo y en reposo basta con redibujarlo de vez en cuando; si el ratón anda cerca, a ritmo normal
      return p > 0.995 && !zooming && now > orbit.awakeUntil ? 3 : 1;
    },
  });

  // Orbitar: mantener el clic sobre el fondo de la portada (o sobre el agujero negro lejano) y arrastrar
  useEffect(() => {
    let drag = null;
    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (!(e.target instanceof Element) || !e.target.classList.contains('stage__canvas')) return;
      const onIt = Math.hypot(e.clientX - orbit.cx, e.clientY - orbit.cy) < GRAB_RADIUS;
      if (orbit.p > 0.05 && !onIt) return;
      drag = { x: e.clientX, y: e.clientY, tilt: orbit.tilt, inc: orbit.inc };
      document.documentElement.classList.add('k4-orbiting');
      e.preventDefault(); // sin selección de texto mientras se arrastra
    };
    const onMove = (e) => {
      if (!drag) return;
      orbit.tilt = drag.tilt + (e.clientX - drag.x) * ORBIT_TILT;
      orbit.inc = Math.max(ORBIT_INC_RANGE[0], Math.min(ORBIT_INC_RANGE[1], drag.inc + (e.clientY - drag.y) * ORBIT_INC));
      journey.repaint();
    };
    const onUp = () => {
      drag = null;
      document.documentElement.classList.remove('k4-orbiting');
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      onUp();
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [journey, orbit]);

  const toProjects = (e) => {
    e.preventDefault();
    journey.goTo(1);
  };

  return (
    <div ref={rootRef} className="stage__layer hero">
      <div className="hero__copy">
        {/* Contenido real e indexable; la versión animada es decorativa */}
        <h1 className="visually-hidden">
          {PROFILE.name} ({PROFILE.handle}) — developer. Software and electronics: automation, security and creative web.
        </h1>
        <Typewriter />
      </div>

      <p className="hero__hint" aria-hidden="true">hold &amp; drag to orbit</p>
      <a className="hero__scroll" href="#projects" onClick={toProjects}>
        scroll <span aria-hidden="true">↓</span>
      </a>
    </div>
  );
}
