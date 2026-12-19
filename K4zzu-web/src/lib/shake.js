// Detecta una sacudida del móvil: varios tirones fuertes seguidos en poco tiempo.

// Aceleración (m/s², sin gravedad) a partir de la cual un movimiento cuenta como tirón
const JOLT = 15;
// Tirones necesarios y ventana de tiempo (ms) en la que deben ocurrir
const JOLTS_NEEDED = 3;
const WINDOW_MS = 900;
// Tras una sacudida no se detecta otra hasta pasado este tiempo
const COOLDOWN_MS = 5000;

/** Llama a `onShake` cada vez que se agita el dispositivo. Devuelve la función de limpieza. */
export function listenForShake(onShake) {
  let jolts = [];
  let lastShake = 0;
  let previous = null;
  const onMotion = (e) => {
    let strength;
    if (e.acceleration && e.acceleration.x != null) {
      strength = Math.hypot(e.acceleration.x, e.acceleration.y, e.acceleration.z);
    } else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null) {
      // Sin acelerómetro "limpio": se usa el cambio entre lecturas, que descuenta la gravedad
      const g = e.accelerationIncludingGravity;
      strength = previous ? Math.hypot(g.x - previous.x, g.y - previous.y, g.z - previous.z) * 1.6 : 0;
      previous = { x: g.x, y: g.y, z: g.z };
    } else return;
    if (strength < JOLT) return;
    const now = performance.now();
    if (now - lastShake < COOLDOWN_MS) return;
    // Un tirón largo genera muchas lecturas seguidas: sólo cuenta una cada 120 ms
    if (jolts.length && now - jolts[jolts.length - 1] < 120) return;
    jolts = jolts.filter((t) => now - t < WINDOW_MS);
    jolts.push(now);
    if (jolts.length >= JOLTS_NEEDED) {
      jolts = [];
      lastShake = now;
      onShake();
    }
  };
  window.addEventListener('devicemotion', onMotion, { passive: true });
  return () => window.removeEventListener('devicemotion', onMotion);
}

/** iOS sólo entrega el movimiento del dispositivo tras un permiso pedido desde un toque. */
export async function requestMotionPermission() {
  if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceMotionEvent.requestPermission !== 'function') return true;
  try {
    return (await DeviceMotionEvent.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}
