import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createSystemRenderer } from '../lib/renderers/system.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { BACKGROUND_EVERY, clamp01, easeInOutCubic, lerp, onStage, placeShortcut, ramp } from '../lib/scene.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
import { useMotion } from '../hooks/useMotion.js';
import { useI18n } from '../hooks/useI18n.js';
import { pick } from '../i18n/strings.js';
import { pointer } from '../lib/pointer.js';
import { PROJECTS } from '../data/content.js';
import './Projects.css';

// Un astro por proyecto, en el mismo orden que PROJECTS (y que `kind` en renderers/system.js):
// tamaño relativo en órbita y al acercarse la cámara. Al añadir un proyecto hay que añadir aquí su astro.
const PLANET_R = [0.075, 0.12, 0.07, 0.07, 0.09];
const FOCUS_SCALE = [1, 1, 0.55, 0.85, 0.95];
// Órbitas repartidas por igual: radios de 0.56 a 1 y ángulos iniciales equidistantes
const ORBITS = PROJECTS.map((_, i) => ({
  k: 0.56 + (0.44 * i) / (PROJECTS.length - 1),
  a: 0.6 + (i * 2 * Math.PI) / PROJECTS.length,
}));
// Por debajo de este ancho (px) el panel va debajo del astro en vez de a su lado
const NARROW = 760;
// Velocidad de las órbitas (rad/s) y cuánto se frenan mientras se señala un astro
const ORBIT_SPEED = 0.12;
const HOVER_SLOWDOWN = 0.12;
// Al elegir un astro sus caracteres estallan un instante: fuerza, y radio respecto al del astro
const BURST_FORCE = 28;
const BURST_REACH = 2.1;
// Margen (px) alrededor del sistema de fondo en el que el ratón lo devuelve al ritmo normal de dibujo
const WAKE_MARGIN = 220;
// Duración (ms) del vuelo de la cámara hasta un astro, y de un astro a otro
const FLY_MS = 1150;
const HOP_MS = 950;
const pad = (i) => String(i + 1).padStart(2, '0');

/**
 * Segunda parada: el sistema de proyectos. Cada proyecto es un astro; al elegir uno la cámara
 * se acerca a él y aparece su panel de detalles.
 */
export default function Projects({ selected, onSelect }) {
  const journey = useJourney();
  const { paused } = useMotion();
  const { lang, t } = useI18n();
  const shortcutRef = useRef(null);
  const zoomRef = useRef(null);
  const rootRef = useRef(null);
  const headRef = useRef(null);
  const spaceRef = useRef(null);
  const focusRef = useRef(null);
  const panelWrapRef = useRef(null);
  const backRef = useRef(null);
  const planetRefs = useRef([]);
  // ¿La cámara está (o va camino de estar) sobre un astro? Controla el panel de detalles.
  const [focused, setFocused] = useState(false);

  // Estado de simulación mutable (no provoca renders)
  const sim = useRef(null);
  if (!sim.current) {
    sim.current = {
      // px, py, pr: posición y radio en el sistema; vx, vy, vr: lo mismo tal como se ve en pantalla (unidades de escena)
      orbits: ORBITS.map((o) => ({ ...o, px: 0, py: 0, pr: 0, vx: 0, vy: 0, vr: 0 })),
      // Lo que lee el renderer: centro y tamaño de la estrella, órbitas, astros y la cámara (view)
      sys: {
        x: 0, y: 0, sr: 0.08, tilt: -0.21, orbits: [], bodies: [], sel: -1, ring: false,
        burst: 0, burstZone: { x: 0, y: 0, r: 0 }, burstForce: BURST_FORCE,
        view: { z: 1, wx: 0, wy: 0, sx: 0, sy: 0, amp: 0, solo: -1, dim: 0, front: 0 },
      },
      focusOn: false,
      focusIdx: 0,
      hover: -1,
      awakeUntil: 0,
      // Factor de velocidad de las órbitas (1 = normal); baja suavemente al señalar un astro
      speed: 1,
      // Zona de pantalla donde el ratón puede dispersar también astros y órbitas (ver update)
      mouseZone: { x: 0, y: 0, r: 0 },
      // Cámara: el ancla (-1 = centro del sistema, o el índice de un astro) se dibuja en el punto
      // (sx, sy) del escenario, ampliada e^lz. `near` va de 0 (vista del sistema) a 1 (sobre el astro).
      cam: null,
      near: 0,
    };
  }
  const layer = useMemo(
    () => createSceneLayer({ create: createSystemRenderer, extra: { system: sim.current.sys, mouseZone: sim.current.mouseZone } }),
    [],
  );

  const focus = useCallback(
    (i) => {
      const s = sim.current;
      // Al entrar en un astro desde la vista del sistema, sus caracteres estallan y se recomponen
      if (!s.focusOn && !paused) {
        const o = s.orbits[i];
        Object.assign(s.sys.burstZone, { x: o.vx, y: o.vy, r: o.vr * BURST_REACH });
        s.sys.burst++;
      }
      s.focusOn = true;
      s.focusIdx = i;
      onSelect(i);
      setFocused(true);
      journey.repaint();
    },
    [onSelect, journey, paused],
  );

  const unfocus = useCallback(() => {
    sim.current.focusOn = false;
    setFocused(false);
    journey.repaint();
  }, [journey]);

  // Si el proyecto cambia desde fuera (terminal) con la cámara acercada, vuela al nuevo astro
  useLayoutEffect(() => {
    if (sim.current.focusOn) sim.current.focusIdx = selected;
  }, [selected]);

  useEffect(() => {
    if (!focused) return;
    const onKey = (e) => {
      // Con la captura ampliada abierta, Escape la cierra a ella (lo hace el navegador), no la vista
      if (e.key === 'Escape' && !zoomRef.current?.open) unfocus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, unfocus]);

  useJourneyScene({
    order: 1,
    layer,
    update: ({ p: cam, out, rect: b, now, dt, animate, shared }) => {
      const root = rootRef.current;
      const sp = spaceRef.current;
      const fo = focusRef.current;
      if (!root || !sp || !fo) return 0;
      const s = sim.current;
      const sy = s.sys;
      // Cercanía a esta parada: 1 en ella, 0 a un tramo de distancia (hacia la portada o hacia contacto)
      const p = clamp01(1 - Math.abs(cam - 1));

      // Lejos de esta parada (portada): ni contenido ni dibujo
      const here = p > 0.9;
      root.inert = !here;
      const narrow = b.width < NARROW;
      // En móvil el título deja su sitio al astro cuando la cámara se acerca
      if (headRef.current) {
        headRef.current.style.opacity = (ramp(0.7, 0.97, p) * (narrow ? 1 - ramp(0, 0.6, s.near) : 1)).toFixed(3);
      }
      // Al irse de la parada (hacia cualquier lado) la cámara suelta el astro
      if (s.focusOn && (p < 0.97 || out > 40)) unfocus();
      // Con un astro en primer plano, un scroll corto sólo devuelve a la vista del sistema
      if (s.focusOn) shared.holdUntil = now + 1500;
      // Geometría en px del escenario: zona del sistema y zona donde queda el astro enfocado
      const q = sp.getBoundingClientRect();
      let g = fo.getBoundingClientRect();
      if (narrow && panelWrapRef.current) {
        // En móvil el astro ocupa todo lo que queda entre el menú y el panel
        const top = b.top + 56;
        g = { left: b.left, width: b.width, top, height: Math.max(120, panelWrapRef.current.getBoundingClientRect().top - top) };
      }
      const cx = q.left - b.left + q.width / 2;
      const cy = q.top - b.top + q.height / 2;
      const gx = g.left - b.left + g.width / 2;
      const gy = g.top - b.top + g.height / 2;
      const H = b.height;
      const R = Math.max(70, Math.min(q.width / 2 - 30, (q.height / 2 - 50) / 0.49));
      // En móvil el sistema es pequeño (lo limita el ancho): astros algo más grandes para que se lean
      const planetBoost = narrow ? 1.5 : 1;
      // El renderer trabaja en unidades del alto del escenario, con el origen en su centro
      const toSceneX = (x) => (x - b.width / 2) / H;
      const toSceneY = (y) => (y - H / 2) / H;
      // La cámara del viaje necesita saber dónde queda el centro del sistema en pantalla
      (shared.sys ??= { x: 0, y: 0 }).x = toSceneX(cx);
      shared.sys.y = toSceneY(cy);
      // El sistema visto por la cámara del viaje: posición en pantalla y tamaño aparente.
      // Hasta que la cámara no lo tiene delante (y a cierta distancia) no se dibuja.
      const seen = shared.systemSeen;
      const drawn = !!seen && cam >= 0.02 && seen.depth >= 0.3;
      root.style.visibility = drawn && p > 0.25 ? 'visible' : 'hidden';
      if (!drawn) {
        shared.near = 0;
        shared.dolly = null;
        placeShortcut(shortcutRef.current, 0, 0, 0, false);
        return 0;
      }
      const CT = Math.cos(sy.tilt);
      const ST = Math.sin(sy.tilt);
      sy.x = toSceneX(cx);
      sy.y = toSceneY(cy);
      sy.sr = (R * 0.12) / H;
      sy.sel = s.focusOn ? -1 : s.hover;

      // Las órbitas se frenan (sin pararse) mientras se señala un astro, para poder hacer clic,
      // y se detienen con la cámara acercada
      const planets = planetRefs.current.filter(Boolean);
      const held = s.hover >= 0 || planets.some((el) => el.matches(':focus-visible'));
      s.speed += ((held ? HOVER_SLOWDOWN : 1) - s.speed) * (animate ? 1 - Math.exp(-dt / 0.28) : 1);
      s.orbits.forEach((o, i) => {
        if (animate && cam > 0.9 && s.near < 0.02) o.a += ORBIT_SPEED * s.speed * dt;
        const rx = R * o.k;
        const ry = rx * 0.45;
        const u = rx * Math.cos(o.a);
        const v = ry * Math.sin(o.a);
        o.px = cx + u * CT - v * ST;
        o.py = cy + u * ST + v * CT;
        o.pr = Math.max(11, R * PLANET_R[i] * planetBoost);
        sy.orbits[i] = { rx: rx / H, ry: ry / H };
        sy.bodies[i] = { x: toSceneX(o.px), y: toSceneY(o.py), r: o.pr / H };
      });

      // Cámara. Al cambiar de destino se re-expresa la posición actual respecto a la nueva ancla
      // (así nada salta en pantalla) y se vuela con arranque y frenada suaves: el astro recorre
      // una línea recta hasta su sitio mientras crece.
      const anchorAt = (i) => (i < 0 ? { x: cx, y: cy } : { x: s.orbits[i].px, y: s.orbits[i].py });
      const c = (s.cam ??= { anchor: -1, goal: -1, sx: cx, sy: cy, lz: 0, fly: null });
      const want = s.focusOn ? s.focusIdx : -1;
      if (want !== c.goal) {
        const from = anchorAt(c.anchor);
        const to = anchorAt(want);
        const zNow = Math.exp(c.lz);
        c.sx += (to.x - from.x) * zNow;
        c.sy += (to.y - from.y) * zNow;
        const hop = c.goal >= 0 && want >= 0;
        c.fly = { t0: now, dur: animate ? (hop ? HOP_MS : FLY_MS) : 0, sx: c.sx, sy: c.sy, lz: c.lz, near: s.near };
        c.anchor = c.goal = want;
      }
      const target = s.orbits[s.focusIdx];
      const focusR = Math.max(56, Math.min(g.width, g.height) * (narrow ? 0.34 : 0.3)) * FOCUS_SCALE[s.focusIdx];
      const goal = s.focusOn
        ? { sx: gx, sy: gy, lz: Math.log(focusR / target.pr), near: 1 }
        : { sx: cx, sy: cy, lz: 0, near: 0 };
      if (c.fly) {
        const k = c.fly.dur ? clamp01((now - c.fly.t0) / c.fly.dur) : 1;
        const e = easeInOutCubic(k);
        c.sx = lerp(c.fly.sx, goal.sx, e);
        c.sy = lerp(c.fly.sy, goal.sy, e);
        c.lz = lerp(c.fly.lz, goal.lz, e);
        s.near = lerp(c.fly.near, goal.near, e);
        if (k >= 1) c.fly = null;
      } else {
        c.sx = goal.sx;
        c.sy = goal.sy;
        c.lz = goal.lz;
        s.near = goal.near;
      }
      const anchor = anchorAt(c.anchor);

      // Encuadre final = el del viaje (dónde y a qué tamaño ve la cámara el sistema) más el
      // acercamiento a un astro. Al llegar a la parada el viaje deja el sistema en su sitio, a tamaño 1.
      const zFocus = Math.exp(c.lz);
      const z = Math.min(4, seen.scale) * zFocus;
      const sx = c.sx + (seen.x - toSceneX(cx)) * H;
      const sy0 = c.sy + (seen.y - toSceneY(cy)) * H;
      // Acercarse a un astro equivale a mover la cámara hacia él: así el cielo también se desplaza
      if (zFocus > 1.0005) {
        shared.dolly = {
          x: toSceneX(anchor.x) - shared.sys.x - (toSceneX(c.sx) - shared.sys.x) / zFocus,
          y: toSceneY(anchor.y) - shared.sys.y - (toSceneY(c.sy) - shared.sys.y) / zFocus,
          z: 1 - 1 / zFocus,
        };
      } else shared.dolly = null;
      const view = sy.view;
      view.z = z;
      view.wx = toSceneX(anchor.x);
      view.wy = toSceneY(anchor.y);
      view.sx = toSceneX(sx);
      view.sy = toSceneY(sy0);
      view.amp = ramp(0.3, 0.9, seen.depth) * ramp(0.02, 0.2, cam);
      // De cerca, el resto del sistema se atenúa y la luz gira hacia el frente del astro elegido
      view.solo = s.focusIdx;
      view.dim = 0.88 * s.near;
      view.front = s.near;
      // El fondo (agujero negro) se apaga mientras la cámara está sobre un astro
      shared.near = s.near;
      // Si ésta es la capa de más arriba en pantalla, pinta ella el cielo (ver Journey)
      layer.opts.stars = (shared.topOrder === 1 && shared.stars) || false;
      // El ratón dispersa las estrellas y el sol. Los astros y las órbitas sólo dentro de esta zona:
      // el sol en la vista del sistema, o el astro que está en primer plano
      const mz = s.mouseZone;
      if (Math.abs(cam - 1) > 0.5) {
        // De fondo (visto desde otra parada) el sistema entero reacciona al ratón
        mz.x = toSceneX((cx - anchor.x) * z + sx);
        mz.y = toSceneY((cy - anchor.y) * z + sy0);
        mz.r = (R * 1.25 * z + 24) / H;
      } else if (s.near > 0.5) {
        mz.x = toSceneX(c.sx);
        mz.y = toSceneY(c.sy);
        mz.r = (focusR * 2.6) / H;
      } else {
        mz.x = toSceneX((cx - anchor.x) * z + sx);
        mz.y = toSceneY((cy - anchor.y) * z + sy0);
        mz.r = (R * 0.12 * 2.6 * z + 24) / H;
      }

      // Botones de los astros, colocados sobre el canvas
      const arrived = ramp(0.85, 1, p);
      const overview = 1 - Math.min(1, s.near * 3);
      planets.forEach((el) => {
        const i = Number(el.dataset.i);
        const o = s.orbits[i];
        const d = Math.max(36, o.pr * 2.6) * z;
        const px = (o.px - anchor.x) * z + sx;
        const py = (o.py - anchor.y) * z + sy0;
        o.vx = toSceneX(px);
        o.vy = toSceneY(py);
        o.vr = (o.pr * z) / H;
        el.firstElementChild.style.inlineSize = el.firstElementChild.style.blockSize = `${d.toFixed(0)}px`;
        el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, ${(-d / 2).toFixed(1)}px)`;
        el.style.opacity = (arrived * overview).toFixed(2);
        el.style.pointerEvents = arrived > 0.9 && overview > 0.9 ? '' : 'none';
      });

      const back = backRef.current;
      if (back) {
        const by = Math.min(gy + focusR + 30, g.top - b.top + g.height - 40);
        back.style.transform = `translate(${gx.toFixed(1)}px, ${by.toFixed(1)}px) translate(-50%, 0)`;
      }
      // Si el ratón anda cerca se dibuja a ritmo normal, para que la dispersión se vea fluida
      const sunX = b.left + (cx - anchor.x) * z + sx;
      const sunY = b.top + (cy - anchor.y) * z + sy0;
      if (Math.hypot(pointer.x - sunX, pointer.y - sunY) < R * z + WAKE_MARGIN) s.awakeUntil = now + 1500;
      layer.anchor.x = toSceneX(sunX - b.left);
      layer.anchor.y = toSceneY(sunY - b.top);
      // Visto de lejos (desde otra parada), el sistema es un atajo para venir a ésta
      const away = Math.abs(cam - 1) > 0.9;
      placeShortcut(shortcutRef.current, sunX - b.left, sunY - b.top, R * z, away);
      // Fuera de la vista no se dibuja (salvo que esta capa pinte el cielo)
      if (away && shared.topOrder !== 1 && !onStage(b, sunX - b.left, sunY - b.top, R * z * 1.1)) return 0;
      // De fondo y con la cámara parada basta con redibujarlo de vez en cuando
      const resting = away && Math.abs(cam - Math.round(cam)) < 0.005;
      return resting && now > s.awakeUntil ? BACKGROUND_EVERY : 1;
    },
  });

  const project = PROJECTS[selected];
  const role = pick(project.role, lang);
  const src = project.preview && `${import.meta.env.BASE_URL}previews/${project.preview}`;

  // Donde `closedby="any"` aún no existe (Safari), cerrar al pulsar fuera de la captura ampliada
  useEffect(() => {
    const dialog = zoomRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e) => { pressedOutside = outside(e); };
    const onUp = (e) => { if (pressedOutside && outside(e)) dialog.close(); };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <>
    <button ref={shortcutRef} type="button" className="stage__shortcut" hidden aria-label={t.far.projects} onClick={() => journey.goTo(1)} />
    <section ref={rootRef} className="stage__layer projects" aria-labelledby="projects-title" data-focused={focused || undefined}>
      {/* Astros (botones) colocados por JS sobre el canvas */}
      <div className="projects__overlay">
        {PROJECTS.map((p, i) => (
          <button
            key={p.id}
            ref={(el) => { planetRefs.current[i] = el; }}
            type="button"
            data-i={i}
            className="planet"
            aria-label={`${p.name}: ${pick(p.sub, lang)}. ${t.projects.details}`}
            inert={focused}
            onClick={() => focus(i)}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') sim.current.hover = i; }}
            onPointerLeave={() => { sim.current.hover = -1; }}
          >
            <span className="planet__hit" />
            <span className="planet__tag">{p.name}</span>
          </button>
        ))}
        <button ref={backRef} type="button" className="projects__back" inert={!focused} onClick={unfocus}>
          {t.projects.back}
        </button>
      </div>

      <div ref={headRef} className="projects__head container">
        <p className="cmd-line"><span className="prompt">$ </span>ls projects/</p>
        <h2 id="projects-title" className="section-title flow-text">{t.projects.title}</h2>
      </div>

      <div className="projects__body container">
        {/* Zona del sistema completo y zona donde queda el astro al acercarse: sólo se miden */}
        <div ref={spaceRef} className="projects__space" />
        <div ref={focusRef} className="projects__focus" />
        <div ref={panelWrapRef} className="projects__panel-wrap">
          <article className="panel projects__panel" aria-labelledby="project-name" inert={!focused}>
            <div className="panel__bar">
              <span>k4zzu@blackhole: ~/projects</span>
              <span>{pad(selected)} / {pad(PROJECTS.length - 1)}</span>
            </div>
            <div className="panel__content">
              <p className="panel__cmd"><span className="prompt">$ </span>cat projects/{project.id}.md</p>
              <div className="panel__title-row">
                <h3 id="project-name" className="panel__title">{project.name}</h3>
                <span className="badge">{project.live ? t.projects.deployed : t.projects.repoOnly}</span>
              </div>
              <p className="panel__sub">{pick(project.sub, lang)}</p>
              <p className="panel__astro">{t.projects.orbiting} · {pick(project.astro, lang)}</p>
              {src && (
                <button type="button" className="preview" aria-label={t.projects.preview(project.name)} onClick={() => zoomRef.current?.showModal()}>
                  {/* key: al cambiar de proyecto se sustituye la imagen en vez de mostrar la anterior mientras carga */}
                  <img key={src} src={src} alt="" width="1280" height="800" loading="lazy" decoding="async" />
                </button>
              )}
              <p className="panel__desc">{pick(project.desc, lang)}</p>
              {role && (
                <p className="panel__role"><span className="prompt">{t.projects.role} · </span>{role}</p>
              )}
              <ul className="panel__stack" aria-label={t.projects.stack}>
                {project.stack.map((t) => <li key={t}>{t}</li>)}
              </ul>
              <div className="panel__links">
                {project.live && (
                  <a className="btn btn--green" href={project.live} target="_blank" rel="noopener noreferrer">
                    {t.projects.live} <span aria-hidden="true">↗</span><span className="visually-hidden"> {project.name} {t.projects.opensNewTab}</span>
                  </a>
                )}
                <a className="btn btn--purple" href={project.repo} target="_blank" rel="noopener noreferrer">
                  {t.projects.code} <span aria-hidden="true">↗</span><span className="visually-hidden"> {t.projects.codeOf(project.name)} {t.projects.opensNewTab}</span>
                </a>
              </div>
            </div>
            <div className="panel__tabs" role="group" aria-label={t.projects.choose}>
              {PROJECTS.map((p, i) => (
                <button key={p.id} type="button" className="tab" aria-pressed={i === selected} onClick={() => focus(i)}>
                  {pad(i)} {p.name}
                </button>
              ))}
            </div>
          </article>
        </div>
      </div>
    </section>

    {/* Captura ampliada. Diálogo modal nativo: el navegador se encarga del foco, de Escape y del fondo */}
    <dialog ref={zoomRef} className="zoom" closedby="any" aria-labelledby="zoom-title">
      <div className="zoom__bar">
        <h1 id="zoom-title" className="zoom__title">{t.projects.previewTitle(project.name)}</h1>
        <form method="dialog">
          <button autoFocus className="chip">{t.projects.close}</button>
        </form>
      </div>
      {src && <img src={src} alt={`${project.name}: ${pick(project.sub, lang)}`} width="1280" height="800" />}
    </dialog>
    </>
  );
}
