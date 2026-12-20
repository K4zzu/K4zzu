import { useMemo, useRef } from 'react';
import { createWorldRenderer } from '../lib/renderers/world.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { boxWithin, lerp, onStage, placeShortcut, ramp } from '../lib/scene.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { useI18n } from '../hooks/useI18n.js';
import { pick } from '../i18n/strings.js';
import { ABOUT } from '../data/content.js';
import './About.css';

// Número de esta parada en el viaje
const STOP = 2;
// Radio del mundo dentro del renderer (unidades de alto de escena, ver world.js)
const WORLD_RADIUS = 0.19;
// Por debajo de este ancho (px) el mundo va encima del texto en vez de a su lado
const NARROW = 760;
// En escritorio: radio del mundo en esta parada (fracción del alto de pantalla) y cuánto se
// desplaza su centro respecto al de su zona (hacia la izquierda y hacia abajo, para no tapar el título)
const NEAR_RADIUS = 0.35;
const NEAR_SHIFT = { x: -0.04, y: 0.04 };
// En móvil baja un poco, para asomar por debajo del título y esconderse tras el panel
const NEAR_SHIFT_LOW = { x: -0.04, y: 0.13 };
const NEAR_SHIFT_NARROW = { x: 0, y: 0.01 };
const SECTIONS = ['building', 'learning', 'openTo', 'askMe'];

/**
 * Parada «sobre mí»: un pequeño mundo con océanos, nubes y una luna, y a su lado quién soy.
 */
export default function About() {
  const journey = useJourney();
  const { lang, t } = useI18n();
  const rootRef = useRef(null);
  const copyRef = useRef(null);
  const zoneRef = useRef(null);
  const shortcutRef = useRef(null);
  const sim = useRef({ centre: { x: 0, y: 0, k: 1, amp: 0 }, zone: null }).current;
  const layer = useMemo(() => createSceneLayer({ create: createWorldRenderer, extra: { centre: sim.centre } }), [sim]);

  useJourneyScene({
    order: STOP,
    layer,
    update: (journeyState) => {
      const { rect: b, shared } = journeyState;
      const root = rootRef.current;
      const zone = zoneRef.current;
      if (!root || !zone) return 0;
      // Cercanía a esta parada: 1 en ella, 0 si la cámara no viene ni va hacia aquí
      const p = journeyState.near(STOP);
      root.inert = p <= 0.9;
      if (copyRef.current) copyRef.current.style.opacity = ramp(0.72, 0.97, p).toFixed(3);

      // El mundo ocupa el centro de su zona (a la izquierda del texto; en móvil, encima)
      // (medida relativa al escenario; sólo se repite cuando cambia la maquetación)
      if (journeyState.fresh || !sim.zone) sim.zone = boxWithin(zone, b);
      const z = sim.zone;
      const H = b.height;
      const narrow = b.width < NARROW;
      // En esta parada el mundo es enorme: llena su zona y se sale un poco de ella (por la izquierda
      // y por abajo en escritorio; en móvil asoma tras el título y el panel)
      // En pantallas muy bajas (móvil en horizontal) el título ocupa buena parte del alto
      const low = H < 520;
      const nearRadius = low && !narrow ? H * 0.3 : narrow ? Math.max(90, Math.min(b.width * 0.44, z.height * 0.5)) : H * NEAR_RADIUS;
      // Visto desde otra parada conserva el tamaño con el que se colocó en el viaje
      const farRadius = Math.max(60, Math.min(z.width * 0.44, z.height * 0.42));
      // La cámara del viaje necesita saber dónde queda en pantalla (unidades de alto, 0 = centro)
      const shift = narrow ? NEAR_SHIFT_NARROW : low ? NEAR_SHIFT_LOW : NEAR_SHIFT;
      (shared.world ??= { x: 0, y: 0 }).x = (z.left + z.width / 2 - b.width / 2) / H + shift.x;
      shared.world.y = (z.top + z.height / 2) / H - 0.5 + shift.y;

      // El mundo visto por la cámara del viaje; hasta que no lo tiene delante no se dibuja
      const seen = shared.worldSeen;
      const drawn = !!seen && seen.depth >= 0.3 && seen.scale < 4;
      root.style.visibility = drawn && p > 0.3 ? 'visible' : 'hidden';
      if (!drawn) {
        placeShortcut(shortcutRef.current, 0, 0, 0, false);
        return 0;
      }
      const scale = Math.min(4, seen.scale);
      // De lejos a cerca, el radio pasa del de fondo al de esta parada
      const radius = lerp(farRadius, nearRadius, ramp(0.25, 1, scale));
      const c = sim.centre;
      c.x = seen.x;
      c.y = seen.y;
      c.k = (radius / (WORLD_RADIUS * H)) * scale;
      c.amp = ramp(0.3, 0.9, seen.depth) * (shared.reveal ?? 1);
      layer.depth = seen.depth;
      layer.anchor.x = seen.x;
      layer.anchor.y = seen.y;
      // Si ésta es la capa de más arriba en pantalla, pinta ella el cielo (ver Journey)
      layer.opts.stars = (shared.topOrder === STOP && shared.stars) || false;

      // Visto de lejos (desde otra parada) es un atajo para venir aquí
      const sx = b.width / 2 + seen.x * H;
      const sy = H / 2 + seen.y * H;
      const far = p < 0.1;
      placeShortcut(shortcutRef.current, sx, sy, radius * scale * 1.3, far && (shared.reveal ?? 1) > 0.5);
      // Fuera de la vista no se dibuja
      if (far && !onStage(b, sx, sy, radius * scale * 2)) return 0;
      // De fondo y con la cámara parada se dibuja en una ventana pequeña, sólo de su tamaño
      // (si esta capa pinta el cielo necesita la pantalla entera)
      const small = far && journeyState.resting && layer.opts.stars === false;
      layer.box = small ? { x: seen.x, y: seen.y, r: (radius * scale * 1.9) / H } : null;
      return 1;
    },
  });

  return (
    <>
      <button ref={shortcutRef} type="button" className="stage__shortcut" hidden aria-label={t.far.about} onClick={() => journey.goTo(STOP)} />
      <section ref={rootRef} className="stage__layer about" aria-labelledby="about-title">
        <div ref={copyRef} className="about__copy">
          <div className="about__head container">
            <p className="cmd-line"><span className="prompt">$ </span>cat about.md</p>
            <h2 id="about-title" className="section-title flow-text">{t.about.title}</h2>
          </div>
          <div className="about__body container">
            {/* Hueco para el mundo: sólo se mide */}
            <div ref={zoneRef} className="about__zone" aria-hidden="true" />
            <article className="panel about__panel">
              <div className="panel__bar">
                <span>k4zzu@blackhole: ~</span>
                <span>about.md</span>
              </div>
              <dl className="about__list">
                {SECTIONS.map((key) => (
                  <div key={key}>
                    <dt><span className="prompt">&gt; </span>{t.about[key]}</dt>
                    <dd>{pick(ABOUT[key], lang)}</dd>
                  </div>
                ))}
                <div>
                  <dt><span className="prompt">&gt; </span>{t.about.stack}</dt>
                  <dd>
                    <ul className="panel__stack">
                      {ABOUT.stack.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </dd>
                </div>
              </dl>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
