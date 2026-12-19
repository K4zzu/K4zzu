// Balanceo de la cámara: al mover el ratón (o inclinar el móvil) la cámara se desplaza un poco,
// y como lo cercano se mueve más que lo lejano, el espacio gana profundidad.
// `sway.x` y `sway.y` van de -1 a 1 y siguen al objetivo con un pequeño retardo.

// Grados de inclinación del móvil que equivalen al recorrido completo
const TILT_RANGE = 16;
const clamp = (v) => Math.max(-1, Math.min(1, v));

export function createSway() {
  const target = { x: 0, y: 0 };
  // Posición de reposo del móvil: se adapta poco a poco a cómo se sostiene
  let rest = null;
  const sway = {
    x: 0,
    y: 0,
    /** ¿Se está moviendo? Las capas de fondo se redibujan a ritmo normal mientras sea así. */
    moving: false,
    /** ¿Hace falta pedir permiso para leer la inclinación? (iOS) */
    needsPermission: () =>
      typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function',

    /** Avanza el suavizado. Con `still` (movimiento reducido) la cámara vuelve al centro. */
    update(dt, still) {
      const tx = still ? 0 : target.x;
      const ty = still ? 0 : target.y;
      const k = still ? 1 : 1 - Math.exp(-dt / 0.22);
      const dx = (tx - sway.x) * k;
      const dy = (ty - sway.y) * k;
      sway.x += dx;
      sway.y += dy;
      sway.moving = Math.abs(dx) + Math.abs(dy) > 0.0006;
    },

    /** Empieza a escuchar el ratón y la inclinación del dispositivo. Devuelve la limpieza. */
    listen() {
      const onPointer = (e) => {
        if (e.pointerType !== 'mouse') return;
        target.x = clamp((e.clientX / window.innerWidth) * 2 - 1);
        target.y = clamp((e.clientY / window.innerHeight) * 2 - 1);
      };
      const onTilt = (e) => {
        if (e.gamma == null || e.beta == null) return;
        if (!rest) rest = { g: e.gamma, b: e.beta };
        rest.g += (e.gamma - rest.g) * 0.012;
        rest.b += (e.beta - rest.b) * 0.012;
        target.x = clamp((e.gamma - rest.g) / TILT_RANGE);
        target.y = clamp((e.beta - rest.b) / TILT_RANGE);
      };
      window.addEventListener('pointermove', onPointer, { passive: true });
      window.addEventListener('deviceorientation', onTilt, { passive: true });
      return () => {
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('deviceorientation', onTilt);
      };
    },

    /** iOS sólo deja leer la inclinación tras un permiso pedido desde un toque. */
    async requestPermission() {
      try {
        return (await DeviceOrientationEvent.requestPermission()) === 'granted';
      } catch {
        return false;
      }
    },
  };
  return sway;
}
