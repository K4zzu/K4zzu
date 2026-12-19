import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createSystemRenderer } from '../lib/renderers/system.js';
import { createSceneLayer } from '../lib/sceneLayer.js';
import { clamp01, ramp, smooth } from '../lib/scene.js';
import { useJourney, useJourneyScene } from '../hooks/useJourney.js';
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
// Al llegar desde el agujero negro, el sistema aparece ampliado y se encoge hasta su tamaño
const ARRIVE_ZOOM = 2.8;
// Tiempos (s) con los que la cámara alcanza su destino al acercarse o alejarse de un astro
const PAN_LAG = 0.2;
const ZOOM_LAG = 0.32;
const pad = (i) => String(i + 1).padStart(2, '0');

/**
 * Segunda parada: el sistema de proyectos. Cada proyecto es un astro; al elegir uno la cámara
 * se acerca a él y aparece su panel de detalles.
 */
export default function Projects({ selected, onSelect }) {
  const journey = useJourney();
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
      orbits: ORBITS.map((o) => ({ ...o, px: 0, py: 0, pr: 0 })),
      // Lo que lee el renderer: centro y tamaño de la estrella, órbitas, astros y la cámara (view)
      sys: {
        x: 0, y: 0, sr: 0.08, tilt: -0.21, orbits: [], bodies: [], sel: -1,
        view: { z: 1, wx: 0, wy: 0, sx: 0, sy: 0, amp: 0, solo: -1, dim: 0, front: 0 },
      },
      focusOn: false,
      focusIdx: 0,
      hover: -1,
      // Cámara en px del escenario: el punto (wx, wy) del sistema se dibuja en (sx, sy), ampliado e^lz
      cam: null,
      // Cuánto se ha acercado la cámara (0 = vista del sistema, 1 = sobre el astro)
      near: 0,
    };
  }
  const layer = useMemo(
    () => createSceneLayer({ create: createSystemRenderer, extra: { system: sim.current.sys } }),
    [],
  );

  const focus = useCallback(
    (i) => {
      const s = sim.current;
      s.focusOn = true;
      s.focusIdx = i;
      onSelect(i);
      setFocused(true);
      journey.repaint();
    },
    [onSelect, journey],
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
      if (e.key === 'Escape') unfocus();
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
      const p = clamp01(cam);

      // Lejos de esta parada (portada): ni contenido ni dibujo
      const here = p > 0.9;
      root.style.visibility = p < 0.25 ? 'hidden' : 'visible';
      root.inert = !here;
      const narrow = b.width < NARROW;
      // En móvil el título deja su sitio al astro cuando la cámara se acerca
      if (headRef.current) {
        headRef.current.style.opacity = (ramp(0.5, 0.95, p) * (narrow ? 1 - ramp(0, 0.6, s.near) : 1)).toFixed(3);
      }
      // Al irse de la parada (hacia cualquier lado) la cámara suelta el astro
      if (s.focusOn && (p < 0.97 || out > 40)) unfocus();
      // Con un astro en primer plano, un scroll corto sólo devuelve a la vista del sistema
      if (s.focusOn) shared.holdUntil = now + 1500;
      if (p < 0.02) {
        shared.focus = null;
        return 0;
      }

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
      const CT = Math.cos(sy.tilt);
      const ST = Math.sin(sy.tilt);
      sy.x = toSceneX(cx);
      sy.y = toSceneY(cy);
      sy.sr = (R * 0.12) / H;
      sy.sel = s.focusOn ? -1 : s.hover;

      // Las órbitas se detienen mientras se señala un astro o la cámara está acercada
      const planets = planetRefs.current.filter(Boolean);
      const held = s.hover >= 0 || planets.some((el) => el.matches(':focus-visible'));
      s.orbits.forEach((o, i) => {
        if (animate && here && !held && s.near < 0.02) o.a += 0.12 * dt;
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

      // Destino de la cámara: el astro elegido en su zona, o el sistema entero en la suya
      const target = s.orbits[s.focusIdx];
      const focusR = Math.max(56, Math.min(g.width, g.height) * (narrow ? 0.34 : 0.3)) * FOCUS_SCALE[s.focusIdx];
      const goal = s.focusOn
        ? { wx: target.px, wy: target.py, sx: gx, sy: gy, lz: Math.log(focusR / target.pr) }
        : { wx: cx, wy: cy, sx: cx, sy: cy, lz: 0 };
      const c = (s.cam ??= { ...goal });
      const kPan = animate ? 1 - Math.exp(-dt / PAN_LAG) : 1;
      const kZoom = animate ? 1 - Math.exp(-dt / ZOOM_LAG) : 1;
      c.wx += (goal.wx - c.wx) * kPan;
      c.wy += (goal.wy - c.wy) * kPan;
      c.sx += (goal.sx - c.sx) * kPan;
      c.sy += (goal.sy - c.sy) * kPan;
      c.lz += (goal.lz - c.lz) * kZoom;
      s.near += ((s.focusOn ? 1 : 0) - s.near) * kZoom;
      if (!s.focusOn && s.near < 0.002) {
        s.near = 0;
        Object.assign(c, goal);
      }

      // Llegada desde la portada: ampliado → tamaño real, mientras los caracteres se materializan
      const arriveZoom = ARRIVE_ZOOM ** (1 - smooth(clamp01((p - 0.15) / 0.85)));
      const z = arriveZoom * Math.exp(c.lz);
      const view = sy.view;
      view.z = z;
      view.wx = toSceneX(c.wx);
      view.wy = toSceneY(c.wy);
      view.sx = toSceneX(c.sx);
      view.sy = toSceneY(c.sy);
      view.amp = ramp(0.3, 1, p);
      // De cerca, el resto del sistema se atenúa para que destaque el astro elegido
      view.solo = s.focusIdx;
      view.dim = 0.88 * s.near;
      view.front = s.near;
      // El fondo (agujero negro) usa esto para desplazarse con la cámara
      shared.focus = { z: Math.exp(c.lz), wx: view.wx, wy: view.wy, sx: view.sx, sy: view.sy };

      // Botones de los astros, colocados sobre el canvas
      const arrived = ramp(0.85, 1, p);
      const overview = 1 - Math.min(1, s.near * 3);
      planets.forEach((el) => {
        const i = Number(el.dataset.i);
        const o = s.orbits[i];
        const d = Math.max(36, o.pr * 2.6) * z;
        const px = (o.px - c.wx) * z + c.sx;
        const py = (o.py - c.wy) * z + c.sy;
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
      return 1;
    },
  });

  const project = PROJECTS[selected];

  return (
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
            aria-label={`${p.name}: ${p.sub}. Show details`}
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
          ← system
        </button>
      </div>

      <div ref={headRef} className="projects__head container">
        <p className="cmd-line"><span className="prompt">$ </span>ls projects/</p>
        <h2 id="projects-title" className="section-title flow-text">Projects</h2>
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
                <span className="badge">{project.live ? 'deployed' : 'repo only'}</span>
              </div>
              <p className="panel__sub">{project.sub}</p>
              <p className="panel__astro">orbiting as · {project.astro}</p>
              <p className="panel__desc">{project.desc}</p>
              <ul className="panel__stack" aria-label="Tech stack">
                {project.stack.map((t) => <li key={t}>{t}</li>)}
              </ul>
              <div className="panel__links">
                {project.live && (
                  <a className="btn btn--green" href={project.live} target="_blank" rel="noopener noreferrer">
                    live <span aria-hidden="true">↗</span><span className="visually-hidden"> {project.name} (opens in a new tab)</span>
                  </a>
                )}
                <a className="btn btn--purple" href={project.repo} target="_blank" rel="noopener noreferrer">
                  code <span aria-hidden="true">↗</span><span className="visually-hidden"> of {project.name} on GitHub (opens in a new tab)</span>
                </a>
              </div>
            </div>
            <div className="panel__tabs" role="group" aria-label="Choose a project">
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
  );
}
