import { useEffect, useRef } from 'react';
import { well } from '../lib/gravityWell.js';

// Tiempo con el ratón quieto antes de que el agujero negro empiece a atraer el cursor (ms)
const IDLE_MS = 2500;
// Hasta dónde llega la atracción, en radios de la sombra; más lejos el cursor no se mueve
const REACH = 5;
// Velocidad de caída (px/s) y cuánto se desvía de lado respecto a lo que cae: cae casi recto,
// con una curva leve
const FALL_SPEED = 20;
const SIDEWAYS = 0.22;
// Cuánto se estira hacia el agujero negro al llegar a la sombra
const STRETCH = 1.6;
// Dentro de la sombra el cursor se encoge y se apaga; a esta fracción del radio ha desaparecido
const SWALLOWED_AT = 0.3;
// Al mover el ratón, fracción del camino de vuelta que recorre el cursor por fotograma
const ESCAPE = 0.28;

/**
 * Cursor tipo terminal: "+" sobre el fondo y "[↗]" sobre enlaces y botones.
 * Sólo se activa con un puntero fino (ratón); en táctil no se muestra.
 * Los campos de texto conservan su cursor nativo (ver global.css).
 *
 * En la portada, si el ratón lleva un rato quieto cerca del agujero negro, el cursor dibujado cae
 * hacia él, cada vez más rápido y estirándose, y desaparece en la sombra. Es sólo el dibujo:
 * el puntero real no se mueve, y al mover el ratón (o pulsar) el cursor vuelve a su sitio.
 */
export default function CustomCursor() {
  const dotRef = useRef(null);

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)');
    const root = document.documentElement;
    let enabled = false;
    // Dónde está el puntero real y dónde se dibuja el cursor
    const real = { x: 0, y: 0 };
    const drawn = { x: 0, y: 0 };
    let overLink = false;
    let visible = false;
    // 'rest': sobre el puntero · 'fall': cayendo · 'gone': tragado · 'escape': volviendo al puntero
    let mode = 'rest';
    let idleTimer = 0;
    let raf = 0;
    let last = 0;

    // angle y stretch: hacia dónde y cuánto se estira (la marea del agujero negro)
    const place = (scale = 1, glow = 0, angle = 0, stretch = 0) => {
      const dot = dotRef.current;
      if (!dot) return;
      const pull = stretch > 0.01 ? ` rotate(${angle.toFixed(3)}rad) scale(${(1 + stretch).toFixed(3)}, ${(1 / (1 + stretch * 0.6)).toFixed(3)}) rotate(${(-angle).toFixed(3)}rad)` : '';
      dot.style.transform = `translate(${drawn.x.toFixed(1)}px, ${drawn.y.toFixed(1)}px) translate(-50%, -50%)${pull} scale(${scale.toFixed(3)})`;
      // Al acercarse toma el color del disco
      dot.style.color = glow > 0.01 ? `color-mix(in oklch, oklch(0.86 0.1 150), oklch(0.8 0.17 55) ${(glow * 100).toFixed(0)}%)` : '';
    };

    const step = (now) => {
      raf = 0;
      const dot = dotRef.current;
      if (!dot) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (mode === 'escape') {
        drawn.x += (real.x - drawn.x) * ESCAPE;
        drawn.y += (real.y - drawn.y) * ESCAPE;
        if (Math.hypot(real.x - drawn.x, real.y - drawn.y) < 0.6) {
          drawn.x = real.x;
          drawn.y = real.y;
          mode = 'rest';
        }
        dot.style.color = '';
        dot.style.opacity = visible ? 1 : 0;
        place();
        if (mode !== 'rest') raf = requestAnimationFrame(step);
        return;
      }

      // Cayendo: sólo en la portada, con el agujero negro a la vista y el cursor fuera de un enlace
      if (!well.active || overLink || !visible) {
        mode = 'escape';
        raf = requestAnimationFrame(step);
        return;
      }
      const dx = drawn.x - well.x;
      const dy = drawn.y - well.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = well.r * REACH;
      if (d < reach) {
        // La atracción crece con el inverso del cuadrado de la distancia y es nula en el borde del alcance
        const fall = FALL_SPEED * ((reach / d) ** 2 - 1);
        const nd = Math.max(well.r * SWALLOWED_AT, d - fall * dt);
        const angle = Math.atan2(dy, dx) + ((fall * SIDEWAYS) / d) * dt;
        drawn.x = well.x + Math.cos(angle) * nd;
        drawn.y = well.y + Math.sin(angle) * nd;
        // Dentro de la sombra se encoge y se apaga
        const inside = Math.min(1, Math.max(0, (nd / well.r - SWALLOWED_AT) / (1 - SWALLOWED_AT)));
        dot.style.opacity = inside;
        const close = Math.min(1, Math.max(0, (well.r * 2.6 - nd) / (well.r * 1.6)));
        place(0.35 + 0.65 * inside, close, angle, STRETCH * close * close);
        // Tragado: ahí se queda hasta que se mueva el ratón
        if (inside <= 0) {
          mode = 'gone';
          return;
        }
      }
      raf = requestAnimationFrame(step);
    };

    const run = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(step);
    };

    const onIdle = () => {
      if (mode !== 'rest' || !enabled) return;
      // Fuera de la portada no hay nada que hacer: vuelve a mirar dentro de un rato
      if (!well.active || overLink || !visible) {
        idleTimer = window.setTimeout(onIdle, 600);
        return;
      }
      mode = 'fall';
      run();
    };

    // Cualquier actividad del ratón suelta el cursor y reinicia la espera
    const wake = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(onIdle, IDLE_MS);
      if (mode === 'fall' || mode === 'gone') {
        mode = 'escape';
        run();
      }
    };

    const onMove = (e) => {
      const dot = dotRef.current;
      if (!dot || e.pointerType !== 'mouse' || !fine.matches) return;
      if (!enabled) {
        enabled = true;
        root.classList.add('k4-cursor');
      }
      const link = e.target instanceof Element && e.target.closest('a, button');
      overLink = Boolean(link);
      const text = link ? '[↗]' : '+';
      if (dot.textContent !== text) dot.textContent = text;
      dot.dataset.link = link ? 'true' : 'false';
      visible = true;
      real.x = e.clientX;
      real.y = e.clientY;
      wake();
      if (mode === 'rest') {
        drawn.x = real.x;
        drawn.y = real.y;
        dot.style.opacity = 1;
        place();
      }
    };
    const onDown = (e) => {
      if (e.pointerType === 'mouse') wake();
    };
    const onLeave = () => {
      visible = false;
      if (dotRef.current) dotRef.current.style.opacity = 0;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('wheel', wake, { passive: true });
    window.addEventListener('keydown', wake);
    root.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('wheel', wake);
      window.removeEventListener('keydown', wake);
      root.removeEventListener('pointerleave', onLeave);
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(raf);
      root.classList.remove('k4-cursor');
    };
  }, []);

  return <div ref={dotRef} className="cursor-dot" aria-hidden="true" />;
}
