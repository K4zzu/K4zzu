import { useEffect, useMemo, useRef, useState } from 'react';
import { createBlackHoleRenderer } from '../lib/renderers/blackHole.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { BACKGROUND_EVERY, clamp01, onStage, placeShortcut, smooth } from '../lib/scene.js';
import { createSway } from '../lib/sway.js';
import { BLACK_HOLE, createVoyage } from '../lib/voyage.js';
import { createStarfield } from '../lib/starfield.js';
import { pointer } from '../lib/pointer.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { useI18n } from '../hooks/useI18n.js';
import { PROFILE } from '../data/content.js';
import Typewriter from './Typewriter.jsx';
import './Hero.css';

// Semiancho del disco de acreción ya abierto, en unidades del alto de la escena (ROUT · zoom final)
const DISC_HALF_WIDTH = 0.76;
// Ancho del disco respecto al de la pantalla cuando hay que encogerlo (pantallas estrechas)
const DISC_COVER = 1.3;
// Arrastrar con el ratón orbita la cámara: radianes de giro por px, e inclinación del disco por px
const ORBIT_TILT = 0.006;
const ORBIT_INC = 0.0035;
const ORBIT_INC_RANGE = [-0.14, 0.72];
// Radio (px) alrededor del agujero negro de fondo en el que el ratón lo "despierta" o lo agarra
const WAKE_RADIUS = 260;
const ORIGIN = { x: 0, y: 0 };
// Cuánto se desplaza la cámara con el ratón o la inclinación del móvil (en unidades del mundo):
// lo que está a distancia 1 se mueve ese tanto del alto de la pantalla; lo lejano, menos
const SWAY = { x: 0.035, y: 0.025 };
const GRAB_RADIUS = 150;

/**
 * Primera parada: el agujero negro. Esta escena también lleva la cámara del viaje (voyage.js) y el
 * campo de estrellas: coloca la cámara según el scroll y proyecta con ella el agujero negro y el cielo.
 * Manteniendo el clic y arrastrando se orbita alrededor del agujero negro.
 */
export default function Hero() {
  const journey = useJourney();
  const { t } = useI18n();
  const rootRef = useRef(null);
  const homeRef = useRef(null);
  const sway = useMemo(() => createSway(), []);
  // En iOS la inclinación del móvil necesita un permiso que sólo se puede pedir desde un toque
  const [askTilt, setAskTilt] = useState(false);
  const view = useRef({ scale: 1, x: 0, y: 0, tilt: 0, inc: 0, dim: 0, compactHud: false }).current;
  // Órbita pedida con el ratón (la vista la sigue con un pequeño retardo) y estado para el arrastre
  const orbit = useRef({ tilt: 0, inc: 0, p: 0, cx: 0, cy: 0, awakeUntil: 0, dragged: false }).current;
  // El disco termina de abrirse hacia t≈8 s; el fotograma 330 (11 s) muestra la escena completa.
  const layer = useMemo(
    () => createSceneLayer({ create: createBlackHoleRenderer, extra: { view }, stillFrame: 330 }),
    [view],
  );
  const voyage = useMemo(() => createVoyage(), []);
  const stars = useMemo(() => createStarfield(), []);
  const spot = useRef({}).current;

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

      // Cámara para este punto del viaje. Las otras escenas publican dónde queda su astro en
      // pantalla (`sys`, `world`, `planet`) y cuánto se ha acercado la cámara a un astro (`dolly`). A cambio
      // reciben `systemSeen` / `worldSeen` / `planetSeen`: dónde y a qué tamaño los ve la cámara del viaje.
      voyage.update(cam, { aspect, fit, nearY, screens: [shared.sys || ORIGIN, shared.world || ORIGIN, shared.planet || ORIGIN] });
      // Balanceo con el ratón / la inclinación: va antes de proyectar para que todo se mueva a la vez
      sway.update(dt, !animate);
      voyage.dolly({ x: sway.x * SWAY.x, y: sway.y * SWAY.y, z: 0 });
      shared.systemSeen = voyage.project(voyage.targets[1], (shared.systemSeen ??= {}));
      shared.worldSeen = voyage.project(voyage.targets[2], (shared.worldSeen ??= {}));
      shared.planetSeen = voyage.project(voyage.targets[3], (shared.planetSeen ??= {}));
      if (shared.dolly) voyage.dolly(shared.dolly);
      // El cielo lo pinta la capa de más arriba que esté en pantalla (ver Journey); si es ésta, aquí
      shared.stars = stars.project(voyage.cam, size, now / 1000);
      layer.opts.stars = (shared.topOrder ?? 0) <= 0 ? shared.stars : false;

      // Si el agujero negro queda detrás de la cámara (o casi), no se dibuja
      const { x, y, scale, depth } = voyage.project(BLACK_HOLE, spot);
      const behind = depth < 0.5;
      layer.anchor.x = x;
      layer.anchor.y = y;

      // Cuando la cámara se acerca a un astro del sistema, el agujero negro de fondo se apaga
      // para no competir con el primer plano
      const near = shared.near || 0;
      const zooming = near > 0.001;
      view.dim = behind ? 1 : near;
      view.scale = behind ? 0.01 : scale;
      view.x = x;
      view.y = y;
      view.compactHud = rect.width < 600;
      // En pantallas estrechas el contador del canvas chocaría con el menú
      layer.opts.showHud = p < 0.02 && rect.width >= 600;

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
      // Visto de lejos, el agujero negro es un atajo de vuelta al inicio
      placeShortcut(homeRef.current, orbit.cx - rect.left, orbit.cy - rect.top, DISC_HALF_WIDTH * scale * rect.height * 0.8, cam > 0.9 && !behind && !zooming);

      const root = rootRef.current;
      if (root) {
        const gone = p > 0.2;
        root.style.opacity = (1 - smooth(clamp01(p / 0.2))).toFixed(3);
        root.style.transform = `translateY(${(-80 * p).toFixed(1)}px)`;
        root.style.visibility = gone ? 'hidden' : 'visible';
        root.inert = gone;
      }
      // Detrás de la cámara o fuera de la vista no se dibuja (salvo que esta capa pinte el cielo)
      const inView = !behind && onStage(rect, orbit.cx - rect.left, orbit.cy - rect.top, DISC_HALF_WIDTH * scale * rect.height);
      if (!inView && (shared.topOrder ?? 0) > 0) return 0;
      // De fondo y con la cámara parada basta con redibujarlo de vez en cuando; si el ratón anda cerca, a ritmo normal
      const resting = cam > 0.995 && Math.abs(cam - Math.round(cam)) < 0.005;
      return resting && !zooming && now > orbit.awakeUntil ? BACKGROUND_EVERY : 1;
    },
  });

  // Orbitar: mantener el clic sobre el fondo de la portada (o sobre el agujero negro lejano) y arrastrar
  useEffect(() => {
    let drag = null;
    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (!(e.target instanceof Element) || !(e.target.classList.contains('stage__canvas') || e.target === homeRef.current)) return;
      const onIt = Math.hypot(e.clientX - orbit.cx, e.clientY - orbit.cy) < GRAB_RADIUS;
      if (orbit.p > 0.05 && !onIt) return;
      drag = { x: e.clientX, y: e.clientY, tilt: orbit.tilt, inc: orbit.inc };
      orbit.dragged = false;
      document.documentElement.classList.add('k4-orbiting');
      e.preventDefault(); // sin selección de texto mientras se arrastra
    };
    const onMove = (e) => {
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) orbit.dragged = true;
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

  useEffect(() => {
    setAskTilt(sway.needsPermission() && window.matchMedia('(pointer: coarse)').matches);
    return sway.listen();
  }, [sway]);

  const toProjects = (e) => {
    e.preventDefault();
    journey.goTo(1);
  };
  // Un clic en el agujero negro lejano vuelve al inicio; si se arrastró, era para orbitarlo
  const goHome = () => {
    if (!orbit.dragged) journey.goTo(0);
  };
  const enableTilt = async () => {
    await sway.requestPermission();
    setAskTilt(false);
  };

  return (
    <>
    <button ref={homeRef} type="button" className="stage__shortcut" hidden aria-label={t.far.top} onClick={goHome} />
    <div ref={rootRef} className="stage__layer hero">
      <div className="hero__copy">
        {/* Contenido real e indexable; la versión animada es decorativa */}
        <h1 className="visually-hidden">
          {t.hero.title(PROFILE.name, PROFILE.handle)}
        </h1>
        <Typewriter />
      </div>

      <p className="hero__hint" aria-hidden="true">{t.hero.orbitHint}</p>
      {askTilt && (
        <button type="button" className="hero__tilt" onClick={enableTilt}>{t.hero.enableTilt}</button>
      )}
      <a className="hero__scroll" href="#projects" onClick={toProjects}>
        {t.hero.scroll} <span aria-hidden="true">↓</span>
      </a>
    </div>
    </>
  );
}
