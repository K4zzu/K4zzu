/**
 * El pozo gravitatorio del agujero negro en pantalla. Lo escribe la portada (Hero.jsx) en cada
 * fotograma y lo lee el cursor (CustomCursor.jsx), que cae hacia él cuando el ratón está quieto.
 * Coordenadas del viewport, en px; `r` es el radio de la sombra.
 */
export const well = { active: false, x: 0, y: 0, r: 0 };
