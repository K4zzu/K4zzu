import { useMemo, useRef } from 'react';
import { createBlackHoleRenderer } from '../lib/renderers/blackHole.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { clamp01, ramp, smooth } from '../lib/scene.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { PROFILE } from '../data/content.js';
import Typewriter from './Typewriter.jsx';
import './Hero.css';

// Semiancho del disco de acreción ya abierto, en unidades del alto de la escena (ROUT · zoom final)
const DISC_HALF_WIDTH = 0.76;
// Ancho del disco respecto al de la pantalla cuando hay que encogerlo (pantallas estrechas)
const DISC_COVER = 1.3;
// Tamaño del agujero negro cuando queda de fondo, respecto a su tamaño en la portada
const FAR_SCALE = 0.13;
// Dónde queda de fondo: fracción del semiancho de la pantalla y altura (unidades de alto, 0 = centro)
const FAR_X = 0.62;
const FAR_Y = -0.33;

/** Primera parada: el agujero negro. Al alejarse la cámara se encoge y queda como un punto lejano. */
export default function Hero() {
  const journey = useJourney();
  const rootRef = useRef(null);
  const view = useRef({ scale: 1, x: 0, y: 0, compactHud: false }).current;
  // El disco termina de abrirse hacia t≈8 s; el fotograma 330 (11 s) muestra la escena completa.
  const layer = useMemo(
    () => createSceneLayer({ create: createBlackHoleRenderer, extra: { view }, stillFrame: 330 }),
    [view],
  );

  useJourneyScene({
    order: 0,
    layer,
    update: ({ p: cam, rect, size, shared }) => {
      const p = clamp01(cam);
      const e = smooth(p);
      const aspect = size.W / size.H;

      // En pantallas estrechas el disco (≈1,5 veces el alto de ancho) no cabe: se encoge hasta
      // ocupar algo más que el ancho y se sube para dejar el texto debajo.
      const fit = Math.min(1, (aspect * 0.5 * DISC_COVER) / DISC_HALF_WIDTH);
      const nearY = -0.3 * (1 - fit);

      // Alejarse: el tamaño cae de forma exponencial (velocidad de zoom constante) hacia su sitio de fondo
      let scale = fit * FAR_SCALE ** p;
      let x = aspect * 0.5 * FAR_X * e;
      let y = nearY + (FAR_Y - nearY) * e;

      // Cuando la cámara se acerca a un astro del sistema, el fondo se desplaza menos que él (paralaje)
      const f = shared.focus;
      if (f && f.z > 1.001) {
        const zb = f.z ** 0.4;
        x = f.sx + (x - f.wx) * zb;
        y = f.sy + (y - f.wy) * zb;
        scale *= zb;
      }
      view.scale = scale;
      view.x = x;
      view.y = y;
      view.compactHud = rect.width < 600;
      layer.opts.showHud = p < 0.02;

      const root = rootRef.current;
      if (root) {
        const gone = p > 0.3;
        root.style.opacity = (1 - ramp(0, 0.3, p)).toFixed(3);
        root.style.transform = `translateY(${(-60 * p).toFixed(1)}px)`;
        root.style.visibility = gone ? 'hidden' : 'visible';
        root.inert = gone;
      }
      // De fondo y en reposo basta con redibujarlo de vez en cuando
      return p > 0.995 && !(f && f.z > 1.001) ? 3 : 1;
    },
  });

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

      <a className="hero__scroll" href="#projects" onClick={toProjects}>
        scroll <span aria-hidden="true">↓</span>
      </a>
    </div>
  );
}
