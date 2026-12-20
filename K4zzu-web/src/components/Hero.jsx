import { useEffect, useMemo, useRef, useState } from 'react';
import { createBlackHoleRenderer } from '../lib/renderers/blackHole.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { clamp01, onStage, placeShortcut, smooth } from '../lib/scene.js';
import { createSway } from '../lib/sway.js';
import { listenForShake, requestMotionPermission } from '../lib/shake.js';
import { BLACK_HOLE, createVoyage } from '../lib/voyage.js';
import { createStarfield } from '../lib/starfield.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { useI18n } from '../hooks/useI18n.js';
import { PROFILE } from '../data/content.js';
import Typewriter from './Typewriter.jsx';
import Telemetry from './Telemetry.jsx';
import { well } from '../lib/gravityWell.js';
import { createFlyover } from '../lib/flyover.js';
import { COLLAPSE_DISTANCE } from '../lib/collapse.js';
import './Hero.css';

// Semiancho del disco de acreción ya abierto, en unidades del alto de la escena (ROUT · zoom final)
const DISC_HALF_WIDTH = 0.76;
// Ancho del disco respecto al de la pantalla cuando hay que encogerlo (pantallas estrechas)
const DISC_COVER = 1.3;
// Arrastrar con el ratón orbita la cámara alrededor del agujero negro: radianes por px, y hasta
// dónde puede subir o bajar respecto al plano del disco
const ORBIT_YAW = 0.005;
const ORBIT_PITCH = 0.004;
const ORBIT_PITCH_MAX = 1.15;
// Elevación de la cámara sobre el disco en la portada (su seno es la inclinación con que se dibuja)
const DISC_ELEVATION = Math.asin(0.21);
const ORIGIN = { x: 0, y: 0 };
// Radio de la sombra del agujero negro a tamaño real (unidades de alto de escena): el horizonte
// (0,97 · R0 en blackHole.js) con el zoom final de su animación de entrada
const SHADOW_RADIUS = 0.97 * 0.11 * 1.28;
// Paradas del viaje, en orden (claves de t.nav) y cada cuánto se actualiza la telemetría (ms)
const STOPS = ['top', 'projects', 'about', 'contact'];
const TELEMETRY_MS = 100;
// Cuánto se desplaza la cámara con el ratón o la inclinación del móvil (en unidades del mundo):
// lo que está a distancia 1 se mueve ese tanto del alto de la pantalla; lo lejano, menos
const SWAY = { x: 0.035, y: 0.025 };
// Por dónde cae cada astro (sistema, Tierra, planeta de contacto) al agujero negro: ángulo en
// pantalla al empezar la espiral (rad, 0 = derecha, positivo hacia abajo) y su radio (unidades del mundo)
const COLLAPSE_STAGE = [{ angle: 0.5, radius: 2.7 }, { angle: 2.75, radius: 3.1 }, { angle: -1.35, radius: 2.4 }];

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
  const telemetryRef = useRef(null);
  const telemetry = useRef({ last: 0, lastT: 0, heading: 1 }).current;
  const sway = useMemo(() => createSway(), []);
  // En iOS la inclinación del móvil necesita un permiso que sólo se puede pedir desde un toque
  const [askTilt, setAskTilt] = useState(false);
  const view = useRef({ scale: 1, x: 0, y: 0, tilt: 0, inc: 0, dim: 0, compactHud: false }).current;
  // Órbita pedida con el ratón (la vista la sigue con un pequeño retardo) y estado para el arrastre
  const orbit = useRef({ yaw: 0, pitch: 0, yawNow: 0, pitchNow: 0, p: 0, cx: 0, cy: 0 }).current;
  // El disco termina de abrirse hacia t≈8 s; el fotograma 330 (11 s) muestra la escena completa.
  const layer = useMemo(
    () => createSceneLayer({ create: createBlackHoleRenderer, extra: { view }, stillFrame: 330 }),
    [view],
  );
  const voyage = useMemo(() => createVoyage(), []);
  const stars = useMemo(() => createStarfield(), []);
  const flyover = useMemo(() => createFlyover(), []);
  const spot = useRef({}).current;
  // Colapso (ver collapse.js): posición hundida de cada astro, y si ya se relanzó la portada
  const sunk = useRef([0, 0, 0]).current;
  const falls = useRef([]).current;
  const rebirth = useRef({ active: false, done: false }).current;
  // Cambia al renacer la página: vuelve a montar el saludo para que se escriba de nuevo
  const [epoch, setEpoch] = useState(0);

  useJourneyScene({
    order: 0,
    layer,
    update: (journeyState) => {
      const { rect, size, now, dt, animate, shared } = journeyState;
      // Lejanía de la portada: 0 en ella, 1 a partir de la siguiente parada
      const p = 1 - journeyState.near(0);
      const aspect = size.W / size.H;

      // En pantallas estrechas el disco (≈1,5 veces el alto de ancho) no cabe: se encoge hasta
      // ocupar algo más que el ancho y se sube para dejar el texto debajo.
      const fit = Math.min(1, (aspect * 0.5 * DISC_COVER) / DISC_HALF_WIDTH);
      const nearY = -0.3 * (1 - fit);

      // Cámara para este punto del viaje. Las otras escenas publican dónde queda su astro en
      // pantalla (`sys`, `world`, `planet`) y cuánto se ha acercado la cámara a un astro (`dolly`). A cambio
      // reciben `systemSeen` / `worldSeen` / `planetSeen`: dónde y a qué tamaño los ve la cámara del viaje.
      // Órbita pedida arrastrando: la cámara la sigue con un pequeño retardo, para que el giro sea
      // fluido. Los viajes salen de la portada (y vuelven a ella) tal como quedó orbitada.
      // Recorrido completo: la cámara vuela libre (flyover.js), desde donde estuviera
      const flying = journeyState.cine >= 0;
      const cam = voyage.cam;
      const takeoff = flying && !flyover.ready ? { pos: cam.pos, f: cam.f, ox: cam.ox, oy: cam.oy } : null;
      // Durante el recorrido y el colapso la portada está sin orbitar
      if (flying || journeyState.collapse) orbit.yaw = orbit.pitch = orbit.yawNow = orbit.pitchNow = 0;
      const follow = animate ? 1 - Math.exp(-dt / 0.12) : 1;
      orbit.yawNow += (orbit.yaw - orbit.yawNow) * follow;
      orbit.pitchNow += (orbit.pitch - orbit.pitchNow) * follow;
      voyage.update(journeyState.from, journeyState.to, journeyState.t, {
        aspect,
        fit,
        nearY,
        screens: [shared.sys || ORIGIN, shared.world || ORIGIN, shared.planet || ORIGIN],
        orbit: { yaw: orbit.yawNow, pitch: orbit.pitchNow },
      });
      // Colapso: la cámara se aleja para ver caer hasta lo más lejano y luego vuelve
      if (journeyState.collapse && journeyState.collapse.away > 0) voyage.dolly({ x: 0, y: 0, z: -COLLAPSE_DISTANCE * journeyState.collapse.away });
      // Desde arriba los astros se verían diminutos: el vuelo dice cuánto agrandarlos
      let boost = 1;
      if (flying) {
        if (takeoff) flyover.start(takeoff, voyage.home(), voyage.targets, aspect, COLLAPSE_DISTANCE);
        boost = flyover.at(journeyState.cine, voyage).boost;
      } else if (flyover.ready) {
        flyover.reset();
      }
      // En la portada, los demás astros no se muestran hasta que la cámara se mueve: al emprender
      // el viaje o al orbitar
      const orbited = Math.abs(orbit.yawNow) + Math.abs(orbit.pitchNow);
      shared.reveal = flying ? 1 : Math.max(smooth(clamp01((p - 0.02) / 0.18)), smooth(clamp01((orbited - 0.03) / 0.25)));
      // Balanceo con el ratón / la inclinación: va antes de proyectar para que todo se mueva a la vez
      sway.update(dt, !animate);
      voyage.dolly({ x: sway.x * SWAY.x, y: sway.y * SWAY.y, z: 0 });
      // Colapso: el agujero negro se lo traga todo. Los astros caen hacia él (que está en el origen
      // del mundo) encogiéndose, uno detrás de otro, y las estrellas también
      const collapse = journeyState.collapse;
      const seenKeys = ['systemSeen', 'worldSeen', 'planetSeen'];
      const swallowing = collapse && !collapse.over;
      for (let i = 0; i < 3; i++) {
        const target = voyage.targets[i + 1];
        const seen = (shared[seenKeys[i]] ??= {});
        if (swallowing) {
          const stage = COLLAPSE_STAGE[i];
          const squeeze = Math.min(1, aspect * 0.85);
          // De dónde sale: de donde está, si se ve desde aquí; si no, de fuera de la pantalla, por
          // el lado por el que va a caer. Se decide una vez, al empezar
          const from = (falls[i] ??= [0, 0, 0]);
          if (!falls.ready) {
            voyage.project(target, seen);
            const inSight = seen.depth > 1 && Math.abs(seen.x) < aspect / 2 + 0.05 && Math.abs(seen.y) < 0.55;
            const edge = 4.2 + Math.max(aspect, 1) * 3;
            from[0] = inSight ? target[0] : Math.cos(stage.angle - 0.5) * edge;
            from[1] = inSight ? target[1] : Math.sin(stage.angle - 0.5) * edge;
            from[2] = inSight ? target[2] : 0;
            if (i === 2) falls.ready = true;
          }
          // Cae en espiral hacia el agujero negro, uno detrás de otro: parte del reposo y acelera,
          // como arrastrado por la gravedad. La espiral va en el plano que mira la cámara (x-y)
          const fall = clamp01((collapse.progress - 0.02 - 0.11 * i) / 0.64);
          const k = 1 - fall * fall;
          const angle = stage.angle + 2.6 * fall * fall;
          const swirlX = Math.cos(angle) * stage.radius * k * squeeze;
          const swirlY = Math.sin(angle) * stage.radius * k * 0.8;
          // Al principio manda el punto de partida; a medio camino ya va por la espiral
          const own = 1 - smooth(clamp01(fall / 0.55));
          sunk[0] = swirlX + (from[0] - Math.cos(stage.angle) * stage.radius * squeeze) * own;
          sunk[1] = swirlY + (from[1] - Math.sin(stage.angle) * stage.radius * 0.8) * own;
          sunk[2] = from[2] * own;
          voyage.project(sunk, seen);
          // Se encoge al caer y, al llegar a la sombra, se apaga del todo (las escenas apagan su
          // astro cuando `depth` baja de 0,9 a 0,3)
          seen.scale *= 0.3 + 0.7 * k;
          seen.depth = Math.min(seen.depth, 0.3 + 0.6 * clamp01(k / 0.2));
        } else {
          voyage.project(target, seen);
          seen.scale *= boost;
        }
      }
      // Mientras caen se ven aunque la cámara no se haya movido; después ya no queda ninguno
      if (collapse) shared.reveal = collapse.over ? 0 : 1;
      if (shared.dolly) voyage.dolly(shared.dolly);
      // El cielo lo pinta la capa de más arriba que esté en pantalla (ver Journey); si es ésta, aquí.
      // Mientras el agujero negro se traga el mundo lo pinta Journey, para poder deformarlo
      shared.sky = stars.project(voyage.cam, size, now / 1000, collapse ? collapse.gain : 1);
      shared.stars = collapse && !collapse.over ? false : shared.sky;
      layer.opts.stars = ((shared.topOrder ?? 0) <= 0 && shared.stars) || false;

      // Si el agujero negro queda detrás de la cámara (o casi), no se dibuja
      const holeSeen = voyage.project(BLACK_HOLE, spot);
      const { x, y, depth } = holeSeen;
      // Colapso: el agujero negro engorda un poco mientras traga y al final se consume a sí mismo;
      // tras el vacío, vuelve a empezar su animación de entrada (y el saludo se escribe otra vez)
      if (collapse && !rebirth.active) {
        rebirth.active = true;
        rebirth.done = false;
        // Las estrellas ya no dependen de la entrada del agujero negro: vuelven solas (collapse.gain)
        layer.opts.starsLit = true;
      }
      if (!collapse) {
        rebirth.active = false;
        falls.ready = false;
      }
      if (collapse && collapse.over && !collapse.empty && !rebirth.done) {
        rebirth.done = true;
        layer.restart();
        setEpoch((n) => n + 1);
      }
      const eaten = Boolean(collapse) && !rebirth.done;
      const gone = eaten && collapse.over;
      // Mientras traga engorda un poco
      const scale = holeSeen.scale * boost * (eaten && !gone ? 1 + 0.12 * collapse.pull : 1);
      // Dónde dibuja Journey el destello
      (shared.flashAt ??= { x: 0, y: 0 }).x = x;
      shared.flashAt.y = y;
      const behind = depth < 0.5;
      layer.anchor.x = x;
      layer.anchor.y = y;
      layer.depth = depth;
      // Dónde está el agujero negro y cuánto mide su sombra, para que tape y deforme lo que tiene detrás
      shared.hole = behind || gone ? null : { x, y, r: SHADOW_RADIUS * scale, depth };

      // Cuando la cámara se acerca a un astro del sistema, el agujero negro de fondo se apaga
      // para no competir con el primer plano
      const near = shared.near || 0;
      const zooming = near > 0.001;
      // Al reaparecer tras el colapso vuelve poco a poco, sin saltos
      view.dim = behind || gone ? 1 : Math.max(near, collapse && rebirth.done ? 1 - collapse.back : 0);
      view.scale = behind ? 0.01 : scale;
      view.x = x;
      view.y = y;
      // Del canvas sólo queda el contador de arriba a la derecha; el resto lo muestra <Telemetry>
      view.compactHud = true;
      // En pantallas estrechas el contador del canvas chocaría con el menú
      layer.opts.showHud = p < 0.02 && rect.width >= 600 && !collapse && !flying;

      // Al subir o bajar la cámara, el disco se ve más de frente o más de canto
      view.inc = Math.abs(Math.sin(DISC_ELEVATION + orbit.pitchNow)) - Math.sin(DISC_ELEVATION);

      // Posición del agujero negro en pantalla
      orbit.p = p;
      orbit.cx = rect.left + rect.width / 2 + x * rect.height;
      orbit.cy = rect.top + rect.height / 2 + y * rect.height;
      // Visto de lejos, el agujero negro es un atajo de vuelta al inicio
      placeShortcut(homeRef.current, orbit.cx - rect.left, orbit.cy - rect.top, DISC_HALF_WIDTH * scale * rect.height * 0.8, p > 0.9 && !behind && !zooming && !flying);

      const resting = p > 0.995 && journeyState.resting;
      // Al llegar a otra parada la órbita se restablece: de vuelta en la portada, el agujero negro
      // está en su posición original
      if (resting && (orbit.yaw || orbit.pitch || orbit.yawNow || orbit.pitchNow)) {
        orbit.yaw = orbit.pitch = orbit.yawNow = orbit.pitchNow = 0;
      }

      // En la portada, el agujero negro atrae al cursor cuando el ratón lleva un rato quieto
      // (ver CustomCursor.jsx)
      well.active = journeyState.animate && p < 0.02 && !behind && !collapse && !flying;
      well.x = orbit.cx;
      well.y = orbit.cy;
      well.r = SHADOW_RADIUS * scale * rect.height;

      // Telemetría: órbita, destino y distancia, y caracteres en pantalla
      if (journeyState.t !== telemetry.lastT) telemetry.heading = journeyState.t > telemetry.lastT ? 1 : -1;
      telemetry.lastT = journeyState.t;
      if (now - telemetry.last > TELEMETRY_MS) {
        telemetry.last = now;
        const { from, to, t: travelled } = journeyState;
        // En reposo, el destino es la siguiente parada (desde la última, el inicio); de viaje, aquella a la que se va
        const at = travelled > 0.995 ? to : from;
        const goal = journeyState.resting ? (at + 1) % STOPS.length : telemetry.heading > 0 ? to : from;
        const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
        telemetryRef.current?.show({
          yaw: wrap((orbit.yawNow * 180) / Math.PI),
          pitch: (orbit.pitchNow * 180) / Math.PI,
          stop: STOPS[goal],
          distance: voyage.distanceTo(voyage.targets[goal]),
          letters: shared.letters || 0,
        });
      }

      const root = rootRef.current;
      if (root) {
        // Durante el recorrido completo y el colapso el texto se va, y al final vuelve poco a poco
        const ui = journeyState.ui;
        const away = p > 0.2 || ui < 0.02;
        root.style.opacity = ((1 - smooth(clamp01(p / 0.2))) * ui).toFixed(3);
        root.style.transform = `translateY(${(-80 * p).toFixed(1)}px)`;
        root.style.visibility = away ? 'hidden' : 'visible';
        root.inert = away;
      }
      // Detrás de la cámara o fuera de la vista no se dibuja (salvo que esta capa pinte el cielo)
      const inView = !behind && onStage(rect, orbit.cx - rect.left, orbit.cy - rect.top, DISC_HALF_WIDTH * scale * rect.height);
      if (!inView && (shared.topOrder ?? 0) > 0) return 0;
      // De fondo y con la cámara parada se dibuja en una ventana pequeña, sólo de su tamaño
      // (si esta capa pinta el cielo necesita la pantalla entera)
      const small = resting && !zooming && layer.opts.stars === false;
      layer.box = small ? { x, y, r: DISC_HALF_WIDTH * scale * 1.15 } : null;
      return 1;
    },
  });

  // Orbitar: mantener el clic sobre el fondo de la portada y arrastrar
  useEffect(() => {
    let drag = null;
    let moved = false;
    // El clic que cierra un arrastre no debe activar el atajo sobre el que empezó
    const onClick = (e) => {
      if (moved) {
        moved = false;
        e.stopPropagation();
        e.preventDefault();
      }
    };
    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      // Sobre el fondo, o sobre un astro lejano (que es un atajo: si se arrastra, no cuenta como clic)
      if (!(e.target instanceof Element) || !e.target.matches('.stage__canvas, .stage__shortcut')) return;
      if (orbit.p > 0.05) return;
      drag = { x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch };
      moved = false;
      document.documentElement.classList.add('k4-orbiting');
      e.preventDefault(); // sin selección de texto mientras se arrastra
    };
    const onMove = (e) => {
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) moved = true;
      // Arrastrar mueve la escena con el puntero: la cámara orbita hacia el lado contrario
      orbit.yaw = drag.yaw + (e.clientX - drag.x) * ORBIT_YAW;
      orbit.pitch = Math.max(-ORBIT_PITCH_MAX, Math.min(ORBIT_PITCH_MAX, drag.pitch - (e.clientY - drag.y) * ORBIT_PITCH));
      journey.repaint();
    };
    const onUp = () => {
      drag = null;
      document.documentElement.classList.remove('k4-orbiting');
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('click', onClick, true);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      onUp();
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [journey, orbit]);

  useEffect(() => {
    setAskTilt(sway.needsPermission() && window.matchMedia('(pointer: coarse)').matches);
    return sway.listen();
  }, [sway]);

  // Agitar el móvil lanza el recorrido completo: la cámara visita todas las paradas y vuelve al inicio
  useEffect(() => listenForShake(() => journey.tour()), [journey]);

  const toProjects = (e) => {
    e.preventDefault();
    journey.goTo(1);
  };
  const enableTilt = async () => {
    await sway.requestPermission();
    await requestMotionPermission();
    setAskTilt(false);
  };

  return (
    <>
    <button ref={homeRef} type="button" className="stage__shortcut" hidden aria-label={t.far.top} onClick={() => journey.goTo(0)} />
    <Telemetry ref={telemetryRef} />
    <div ref={rootRef} className="stage__layer hero">
      <div className="hero__copy">
        {/* Contenido real e indexable; la versión animada es decorativa */}
        <h1 className="visually-hidden">
          {t.hero.title(PROFILE.name, PROFILE.handle)}
        </h1>
        <Typewriter key={epoch} />
      </div>

      <p className="hero__hint" aria-hidden="true">{t.hero.orbitHint}</p>
      <p className="hero__hint hero__hint--touch" aria-hidden="true">{t.hero.shakeHint}</p>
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
