import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPlanetRenderer } from '../lib/renderers/planet.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { boxWithin, onStage, placeShortcut, ramp } from '../lib/scene.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { useI18n } from '../hooks/useI18n.js';
import { PROFILE, SOCIAL } from '../data/content.js';
import Clock from './Clock.jsx';
import Terminal from './Terminal.jsx';
import './Contact.css';

// Los enlaces orbitan en el plano del anillo del planeta (20° de inclinación, como planet.js)
const TILT_COS = 0.9397;
const TILT_SIN = 0.342;
const ORBIT_SPEED = 0.255;
// Cuánto se frena la órbita mientras se señala un enlace (no se para: se puede seguir con el ratón)
const HOVER_SLOWDOWN = 0.1;
const START_ANGLES = [0.4, 3.5416, 1.9708, 5.1124];
const FLASH_MS = 900;
// Máximo desplazamiento horizontal de la elipse inclinada, en unidades de su radio mayor
const ORBIT_X_EXTENT = Math.hypot(TILT_COS, 0.28 * TILT_SIN);
// Por debajo de este ancho (px) el planeta se coloca encima de la terminal
const NARROW = 760;
// Número de esta parada en el viaje
// Año del aviso de copyright: el HTML pre-renderizado lleva el de la compilación y, una vez
// hidratada la página, el navegador pone el año en curso (así no hay que tocarlo cada enero)
const BUILD_YEAR = 2026;
const noSubscription = () => () => {};
const currentYear = () => Math.max(BUILD_YEAR, new Date().getFullYear());
const buildYear = () => BUILD_YEAR;
const STOP = 3;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Sin contexto seguro o permiso denegado: el texto se muestra igualmente en la terminal
    return false;
  }
}

/**
 * Última parada: el planeta de contacto, con los enlaces sociales orbitando a su alrededor
 * y la terminal al lado (en móvil, debajo).
 */
export default function Contact({ onSelectProject }) {
  const { t } = useI18n();
  const journey = useJourney();
  const year = useSyncExternalStore(noSubscription, currentYear, buildYear);
  const shortcutRef = useRef(null);
  const rootRef = useRef(null);
  const copyRef = useRef(null);
  const orbitRef = useRef(null);
  const termRef = useRef(null);
  const zoneRef = useRef(null);
  const bodyRefs = useRef([]);
  const runRef = useRef(null);
  const sim = useRef(null);
  if (!sim.current) sim.current = { angles: [...START_ANGLES], flash: [0, 0, 0, 0], centre: { x: 0, y: 0, k: 1, amp: 0 }, speed: 1, boxes: null };
  const layer = useMemo(
    () => createSceneLayer({ create: createPlanetRenderer, extra: { centre: sim.current.centre } }),
    [],
  );

  const [discordLabel, setDiscordLabel] = useState('Discord');
  const labelTimer = useRef(0);

  const flash = useCallback((i) => {
    sim.current.flash[i] = performance.now() + FLASH_MS;
  }, []);

  const copyDiscord = useCallback(async () => {
    const ok = await copyText(PROFILE.discord);
    setDiscordLabel(ok ? `${PROFILE.discord} · ${t.contact.copied}` : PROFILE.discord);
    clearTimeout(labelTimer.current);
    labelTimer.current = setTimeout(() => setDiscordLabel('Discord'), 2200);
    return ok;
  }, [t]);

  useEffect(() => () => clearTimeout(labelTimer.current), []);

  useJourneyScene({
    order: 3,
    layer,
    update: (journeyState) => {
      const { rect: b, now, dt, animate, shared } = journeyState;
      const root = rootRef.current;
      const o = orbitRef.current;
      if (!root || !o) return 0;
      const s = sim.current;
      // Cercanía a esta parada: 1 en ella, 0 si la cámara no viene ni va hacia aquí
      const p = journeyState.near(STOP);
      const here = p > 0.9;
      root.inert = !here;
      if (copyRef.current) copyRef.current.style.opacity = ramp(0.72, 0.97, p).toFixed(3);

      // Dónde va el planeta y de qué tamaño, según el hueco que deja el contenido
      const bodies = bodyRefs.current.filter(Boolean);
      const zone = zoneRef.current;
      const H = b.height;
      let fx, fy, pr, rx;
      // (medidas relativas al escenario; sólo se repiten cuando cambia la maquetación)
      if (journeyState.fresh || !s.boxes) {
        const term = termRef.current && boxWithin(termRef.current, b);
        s.boxes = {
          termRight: term ? Math.max(0, term.left + term.width) : 0,
          zone: zone && boxWithin(zone, b),
          widestLink: Math.max(0, ...bodies.map((el) => el.offsetWidth)),
        };
      }
      if (b.width >= NARROW || !zone) {
        // En pantallas anchas el planeta ocupa la franja libre a la derecha de la terminal
        const L = s.boxes.termRight;
        const F = b.width - L;
        fx = (L + F / 2) / b.width;
        fy = 0.5;
        const rx0 = Math.max(60, (F / 2 - 58) / 0.94);
        pr = Math.max(20, Math.min(0.27 * H, (F / 2 - 12) / 1.786, rx0 * 0.94 - 24));
        rx = Math.min(pr * 2.2, Math.max(pr * 1.95, rx0));
      } else {
        // En móvil el planeta tiene su propia zona entre el título y la terminal, y la órbita
        // se ajusta para que el enlace más ancho no se salga por los lados.
        const z = s.boxes.zone;
        fx = 0.5;
        fy = (z.top + z.height / 2) / H;
        const pillHalf = s.boxes.widestLink * 0.54;
        rx = Math.max(60, (b.width / 2 - pillHalf - 8) / ORBIT_X_EXTENT);
        pr = Math.max(20, Math.min(rx / 1.95, z.height * 0.32));
      }
      const ry = rx * 0.28;
      // La cámara del viaje necesita saber dónde queda el planeta en pantalla (unidades de alto)
      (shared.planet ??= { x: 0, y: 0 }).x = ((fx - 0.5) * b.width) / H;
      shared.planet.y = fy - 0.5;

      // El planeta visto por la cámara del viaje; hasta que no lo tiene delante no se dibuja
      const seen = shared.planetSeen;
      const drawn = !!seen && seen.depth >= 0.3 && seen.scale < 4;
      root.style.visibility = drawn && p > 0.3 ? 'visible' : 'hidden';
      if (!drawn) {
        placeShortcut(shortcutRef.current, 0, 0, 0, false);
        return 0;
      }
      const c = s.centre;
      c.x = seen.x;
      c.y = seen.y;
      c.k = (pr / (0.19 * H)) * Math.min(4, seen.scale);
      c.amp = ramp(0.3, 0.9, seen.depth) * (shared.reveal ?? 1);
      layer.depth = seen.depth;
      layer.anchor.x = seen.x;
      layer.anchor.y = seen.y;
      // Si ésta es la capa de más arriba en pantalla, pinta ella el cielo (ver Journey)
      layer.opts.stars = (shared.topOrder === 3 && shared.stars) || false;

      // Visto de lejos (desde otra parada) es un atajo para venir a ésta; fuera de la vista no se dibuja
      const px = b.width / 2 + seen.x * H;
      const py = H / 2 + seen.y * H;
      const size = pr * Math.min(4, seen.scale);
      const far = p < 0.1;
      placeShortcut(shortcutRef.current, px, py, size * 1.6, far && (shared.reveal ?? 1) > 0.5);
      if (far && !onStage(b, px, py, size * 2)) return 0;
      // De fondo y con la cámara parada se dibuja en una ventana pequeña, sólo de su tamaño
      // (si esta capa pinta el cielo necesita la pantalla entera)
      const small = far && journeyState.resting && layer.opts.stars === false;
      layer.box = small ? { x: seen.x, y: seen.y, r: (size * 2.3) / H } : null;

      // Los enlaces sociales orbitan el planeta; aparecen al llegar
      const arrived = ramp(0.85, 1, p);
      o.style.opacity = arrived.toFixed(2);
      o.style.visibility = arrived < 0.02 ? 'hidden' : 'visible';
      o.style.pointerEvents = arrived < 0.6 ? 'none' : 'auto';
      o.style.left = `${(b.width / 2 + seen.x * H).toFixed(1)}px`;
      o.style.top = `${(H / 2 + seen.y * H).toFixed(1)}px`;
      if (arrived < 0.02) return 1;

      // Con un enlace señalado la órbita se frena suavemente para poder pulsarlo; con el foco
      // del teclado se detiene del todo
      const focused = bodies.some((el) => el.matches(':focus-visible'));
      const hovered = bodies.some((el) => el.matches(':hover'));
      s.speed += ((focused ? 0 : hovered ? HOVER_SLOWDOWN : 1) - s.speed) * (animate ? 1 - Math.exp(-dt / 0.28) : 1);
      bodies.forEach((el, i) => {
        if (animate) s.angles[i] += ORBIT_SPEED * s.speed * dt;
        const a = s.angles[i];
        const u = rx * Math.cos(a);
        const d = Math.sin(a);
        const v = ry * d;
        const bx = u * TILT_COS - v * TILT_SIN;
        const by = u * TILT_SIN + v * TILT_COS;
        const sc = (0.96 + 0.12 * d) * (now < s.flash[i] ? 1.3 : 1);
        el.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px) translate(-50%, -50%) scale(${sc.toFixed(3)})`;
        // Detrás del planeta el enlace se oculta y deja de recibir clics
        const dist = Math.hypot(bx, by);
        const hid = d < 0 ? Math.max(0, Math.min(1, (dist - pr + 10) / 20)) : 1;
        el.style.zIndex = d > 0 ? 2 : 1;
        el.style.opacity = ((0.82 + 0.18 * Math.max(0, d + 0.4)) * hid).toFixed(2);
        el.style.pointerEvents = hid < 0.5 ? 'none' : '';
      });
      return 1;
    },
  });

  const setBody = (i) => (el) => {
    bodyRefs.current[i] = el;
  };

  return (
    <>
    <button ref={shortcutRef} type="button" className="stage__shortcut" hidden aria-label={t.far.contact} onClick={() => journey.goTo(STOP)} />
    <section ref={rootRef} className="stage__layer contact" aria-labelledby="contact-title">
      <ul ref={orbitRef} className="orbit" aria-label={t.contact.socials}>
        {SOCIAL.map((s, i) => (
          <li key={s.id}>
            <a ref={setBody(i)} className="orbit__body" href={s.url} target="_blank" rel="noopener noreferrer me">
              <span className="orbit__dot" aria-hidden="true" />
              {s.label}
              <span className="visually-hidden"> {t.projects.opensNewTab}</span>
            </a>
          </li>
        ))}
        <li>
          <button ref={setBody(3)} type="button" className="orbit__body" onClick={() => runRef.current?.('discord')}>
            <span className="orbit__dot" aria-hidden="true" />
            {discordLabel}
            <span className="visually-hidden"> {t.contact.copyUser}</span>
          </button>
        </li>
      </ul>

      <div ref={copyRef} className="contact__copy">
      <div className="contact__head container">
        <p className="cmd-line"><span className="prompt">$ </span>ping k4zzu</p>
        <h2 id="contact-title" className="section-title flow-text">{t.contact.title}</h2>
      </div>

      <div className="contact__body container">
        {/* Hueco para el planeta en móvil (en escritorio el planeta va a la derecha de la terminal) */}
        <div ref={zoneRef} className="contact__zone" aria-hidden="true" />
        <Terminal
          ref={termRef}
          runRef={runRef}
          onFlash={flash}
          onSelectProject={onSelectProject}
          onCopyDiscord={copyDiscord}
          onTour={journey.tour}
        />
        <footer className="site-footer">
          <span className="site-footer__sign">K4zzu · <Clock /></span>
          <span>© {year} Juan Manuel (K4zzu) · {t.contact.footer}</span>
        </footer>
      </div>
      </div>
    </section>
    </>
  );
}
