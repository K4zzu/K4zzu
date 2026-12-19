import { forwardRef, useImperativeHandle, useRef } from 'react';
import { useI18n } from '../hooks/useI18n.js';
import Clock from './Clock.jsx';
import './Telemetry.css';

const signed = (deg) => `${deg < 0 ? '−' : '+'}${Math.abs(deg).toFixed(0).padStart(2, '0')}°`;

/**
 * Telemetría de la cámara, abajo a la izquierda en todas las paradas. Los datos son reales: salen de
 * la cámara del viaje y del dibujo de cada fotograma. Es decorativa (aria-hidden) y no se muestra en
 * pantallas estrechas.
 *
 * El padre la actualiza con `ref.current.show(datos)` unas diez veces por segundo; escribir el
 * texto directamente evita volver a renderizar React en cada lectura.
 */
const Telemetry = forwardRef(function Telemetry(_props, ref) {
  const { t } = useI18n();
  const orbit = useRef(null);
  const next = useRef(null);
  const radius = useRef(null);
  const dilation = useRef(null);
  const letters = useRef(null);
  const labels = useRef(t);
  labels.current = t;

  useImperativeHandle(ref, () => ({
    /**
     * @param {object} d
     * @param {number} d.yaw, d.pitch   órbita de la cámara, en grados
     * @param {string} d.stop           parada hacia la que va la cámara (clave de t.nav)
     * @param {number} d.distance       distancia a esa parada, en unidades del mundo
     * @param {number} d.radii          distancia al agujero negro, en radios de Schwarzschild
     * @param {number} d.letters        caracteres en pantalla
     */
    show(d) {
      if (!orbit.current) return;
      orbit.current.textContent = `yaw ${signed(d.yaw)}  pitch ${signed(d.pitch)}`;
      next.current.textContent = `${labels.current.nav[d.stop]} · ${d.distance.toFixed(1)} u`;
      radius.current.textContent = `r = ${d.radii.toFixed(1)} rₛ`;
      // Dilatación gravitatoria del tiempo a esa distancia (métrica de Schwarzschild)
      dilation.current.textContent = Math.sqrt(Math.max(0, 1 - 1 / d.radii)).toFixed(4);
      letters.current.textContent = String(d.letters).padStart(5, '0');
    },
  }));

  return (
    <dl className="telemetry" aria-hidden="true">
      <div>
        <dt>K4zzu</dt>
        <dd><Clock /></dd>
      </div>
      <div>
        <dt>{t.telemetry.orbit}</dt>
        <dd ref={orbit}>yaw +00°  pitch +00°</dd>
      </div>
      <div>
        <dt>{t.telemetry.next}</dt>
        <dd ref={next}>—</dd>
      </div>
      <div title={t.telemetry.radiusHelp}>
        <dt>rₛ = 2GM/c²</dt>
        <dd ref={radius}>r = — rₛ</dd>
      </div>
      <div title={t.telemetry.dilationHelp}>
        <dt>dτ/dt = √(1 − rₛ/r)</dt>
        <dd ref={dilation}>—</dd>
      </div>
      <div>
        <dt>{t.telemetry.letters}</dt>
        <dd ref={letters}>00000</dd>
      </div>
    </dl>
  );
});

export default Telemetry;
