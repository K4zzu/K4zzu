import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';

/** API del escenario: { register(scene), goTo(stopIndex) }. Lo provee <Journey>. */
export const JourneyContext = createContext(null);

export const useJourney = () => useContext(JourneyContext);

/**
 * Registra una escena en el escenario.
 *
 * @param {object}   scene
 * @param {number}   scene.order   orden de dibujo (menor = más al fondo)
 * @param {object}   scene.layer   capa creada con createSceneLayer
 * @param {Function} scene.update  (state) => 0 si la capa no se dibuja, 1 si se dibuja cada fotograma,
 *                                 n > 1 si basta con redibujarla uno de cada n. `state` trae el viaje de
 *                                 la cámara (from, to, t, near(parada), resting), el rectángulo del
 *                                 escenario, el tiempo, etc.
 */
export function useJourneyScene({ order, layer, update }) {
  const journey = useJourney();
  const latest = useRef(update);
  useLayoutEffect(() => {
    latest.current = update;
  });
  useEffect(
    () => journey.register({ order, layer, update: (state) => latest.current(state) }),
    [journey, order, layer],
  );
}
