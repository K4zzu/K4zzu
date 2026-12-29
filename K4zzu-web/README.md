# K4zzu web — Black Hole

Portfolio de Juan Manuel (K4zzu) hecho con **React 19 + Vite** (JavaScript), a partir del diseño
*Black Hole Animation Demo* de Claude Design. Es un viaje por un pequeño universo dibujado en ASCII
animado sobre un `<canvas>`: un agujero negro (portada), un sistema estelar con los proyectos, un
la Tierra con el «sobre mí» y un planeta con anillos donde orbitan los enlaces de contacto.

Publicado en **https://k4zzu.github.io/K4zzu/**.

## Scripts

```bash
npm install
npm run dev       # desarrollo en http://localhost:5173/K4zzu/
npm run build     # compila a ../docs (lo que publica GitHub Pages) + pre-render + robots.txt + sitemap.xml
npm run preview   # sirve ../docs en http://localhost:4173/K4zzu/
npm run lint
```

## Configuración

No hace falta para publicar en `https://k4zzu.github.io/K4zzu/`. Sólo si cambia la URL, copia `.env.example` a `.env`:

| Variable        | Uso                                                                    |
| --------------- | ---------------------------------------------------------------------- |
| `VITE_SITE_URL` | URL pública final (canonical, Open Graph, JSON-LD, sitemap). Con `/` final. |
| `VITE_BASE`     | Ruta base desde la que se sirve (por defecto `/K4zzu/`).               |

## Cómo funciona

Toda la página es un único escenario: un `<canvas>` fijo a pantalla completa y una pista de scroll
más alta que la pantalla. La posición del scroll mueve una **cámara** por un espacio 3D con cuatro
paradas (agujero negro → sistema de proyectos → la Tierra, «sobre mí» → planeta de contacto). Al soltar
el scroll a medio tramo, la cámara completa el viaje.

- En el sistema, al elegir un astro la cámara vuela hasta él y aparece su panel, con una captura
  del proyecto que se puede ampliar.
- Un astro que se ve a lo lejos es un atajo: al pulsarlo la cámara viaja hasta él.
- Mover el ratón (o inclinar el móvil) desplaza un poco la cámara, lo que da profundidad.
- En la portada, mantener el clic y arrastrar orbita la cámara alrededor del agujero negro.
- El agujero negro tapa lo que queda detrás de su centro y deforma lo que pasa cerca (lente gravitatoria).
- Abajo a la izquierda (en pantallas anchas) hay una telemetría con datos reales: la órbita de la
  cámara, el siguiente destino y su distancia, y cuántos caracteres hay en pantalla.
- En la portada, si el ratón lleva unos segundos quieto, el cursor cae
  hacia él en línea recta y desaparece en la sombra; al mover el ratón vuelve a su sitio.
- Agitar el móvil (o el comando `tour` de la terminal) lanza el recorrido completo, un vuelo libre de
  la cámara que no mueve la página: despega de la parada en la que esté, se eleva hasta ver todos
  los astros, pasa junto a cada uno y termina frente al agujero negro, a cierta distancia.
  Entonces éste se lo traga todo: los astros caen en espiral uno detrás de otro, y ellos y las
  estrellas se estiran y giran al caer (una deformación de la imagen píxel a píxel); la cámara
  vibra y se va acercando a medida que queda menos, y al final el agujero negro se consume a sí
  mismo. Tras un destello y un instante de vacío, las estrellas vuelven poco a poco y, entre ellas,
  el agujero negro. Cualquier gesto lo interrumpe.
- En iOS, el botón «permitir inclinar y agitar» pide el permiso de los sensores de movimiento, que
  Safari sólo concede tras un toque.
- La URL sigue a la cámara (`#projects`, `#about`, `#contact`; la portada va sin nada), se llegue
  como se llegue a cada parada. Un enlace con `#…` abre esa parada; al recargar se vuelve a la portada.
- Con «reducir movimiento» activado no hay viaje ni balanceo: la escena salta de parada en parada.

## Móvil

La experiencia es la misma que en escritorio, con la maquetación adaptada:

- En vertical, cada parada apila título, astro y contenido. El sistema de proyectos se ve más desde
  arriba (órbitas casi redondas) para aprovechar el alto de la pantalla.
- En horizontal (pantallas de menos de 520 px de alto) los títulos se reducen y la parada de
  contacto se compacta para que quepan la terminal y el pie.
- Los enlaces del menú y los botones tienen una zona táctil del tamaño de un dedo, aunque el texto
  sea pequeño.
- La telemetría y el cursor que cae al agujero negro sólo existen con ratón y pantalla ancha.

## Contenido e idiomas

- `src/data/content.js`: proyectos, «sobre mí», redes y saludos. Los textos van en inglés y español
  (`{ en, es }`). Cada proyecto admite `preview` (captura en `public/previews/`) y `role` (tu papel);
  si `role` está vacío no se muestra.
- Añadir un proyecto: además de su entrada en `content.js`, necesita un astro propio (tamaños en
  `PLANET_R` y `FOCUS_SCALE` de `Projects.jsx`, y su dibujo como un `kind` más en
  `src/lib/renderers/system.js`) y una línea en `public/llms.txt`. Hoy son seis: la Luna, Júpiter,
  Saturno, Jápeto, Neptuno y Marte.
- `src/i18n/strings.js`: textos de la interfaz en los dos idiomas.
- El HTML pre-renderizado está en inglés. Al cargar se usa el idioma elegido antes o, si no hay
  elección, español cuando el navegador está en español. El botón EN / ES del menú lo cambia.

## Estructura

```
src/
  App.jsx                 paradas del viaje y composición
  entry-client.jsx        hidrata el HTML pre-renderizado (o monta en dev)
  entry-server.jsx        renderToString para el pre-render
  data/content.js         contenido bilingüe
  i18n/strings.js         textos de la interfaz
  components/
    Journey.jsx           el escenario: lee el scroll, mueve la cámara y mezcla las capas
    Hero.jsx              parada 0 · agujero negro; lleva la cámara 3D, el balanceo y las estrellas
    Projects.jsx          parada 1 · sistema de proyectos, vuelo a cada astro y capturas
    About.jsx             parada 2 · la Tierra, con el «sobre mí»
    Contact.jsx           parada 3 · planeta de contacto, enlaces en órbita y terminal
    Telemetry.jsx         telemetría de la cámara (la alimenta Hero.jsx)
    Typewriter, Terminal, Clock, CustomCursor, MotionProvider, I18nProvider
  hooks/
    useJourney.js         registro de escenas en el escenario
    useAnimationLoop.js   rAF que se pausa fuera de pantalla
    useMotion.js          preferencia de movimiento reducido
    useI18n.js            idioma actual
  lib/
    voyage.js             recorrido y proyección de la cámara 3D
    starfield.js          estrellas con profundidad
    sway.js               balanceo de la cámara con el ratón o la inclinación del móvil
    shake.js              detección de la sacudida del móvil
    sceneLayer.js         una capa = un renderer ASCII en su propio canvas
    lens.js               lente gravitatoria del agujero negro al mezclar las capas
    gravityWell.js        posición del agujero negro en pantalla, para el cursor que cae
    flyover.js            el vuelo libre de la cámara en el recorrido completo
    collapse.js           tiempos y fases del colapso con el que termina el recorrido completo
    infall.js             deformación de la imagen al caer al agujero negro (colapso)
    earthLand.js          máscara de tierra real (Natural Earth, dominio público) para el mundo «sobre mí»
    renderers/            blackHole.js, system.js, planet.js (portados del diseño) y world.js
    scene.js              tamaño de escena y utilidades
scripts/prerender.js      inyecta el HTML renderizado en ../docs/index.html
```

## SEO y accesibilidad

- HTML pre-renderizado: el contenido es visible para buscadores sin ejecutar JS. Incluye un índice
  de todos los proyectos (nombre, descripción, tecnologías y enlaces), oculto a la vista pero real
  para lectores de pantalla y buscadores; en pantalla cada proyecto se ve al acercarse a su astro.
- Un solo `<h1>`, meta description, canonical, Open Graph / Twitter Card con `og-image.png`
  (1200×630), `robots.txt`, `sitemap.xml` (con imagen), `llms.txt`, manifest y página `404.html`.
- Datos estructurados (schema.org) generados en el build a partir de `src/data/content.js`:
  `WebSite`, `ProfilePage` + `Person` y la lista de proyectos (`ItemList` de `SoftwareSourceCode`).
  Al añadir o cambiar un proyecto se actualizan solos.
- Los canvas son decorativos (`aria-hidden`); el texto animado tiene su equivalente real oculto visualmente.
- Con `prefers-reduced-motion: reduce` en el sistema no hay viaje, balanceo ni recorrido: cada parada
  se muestra como imagen estática.
- Interfaz en inglés y español; el idioma elegido se refleja en `<html lang>`.
- La captura ampliada de un proyecto es un `<dialog>` modal nativo.
- Terminal con `<form>` nativo (seguro con IME), salida en `role="log"`, botones con `aria-pressed`.

## Derechos y uso por IA

El sitio es «todos los derechos reservados» (`LICENSE`, publicada también como `license.txt`). Para
desalentar que se copie o se use para entrenar modelos:

- `robots.txt` veta a los rastreadores de entrenamiento de IA conocidos (GPTBot, ClaudeBot, CCBot,
  Google-Extended…) y declara `Content-Signal: search=yes, ai-train=no`. Los buscadores siguen entrando.
- Metaetiquetas `noai, noimageai` y reserva de minería de datos (`tdm-reservation`).
- `llms.txt` permite describir y enlazar el sitio, no reproducirlo.

Son señales y condiciones legales, no una barrera técnica: quien las ignore puede copiar igualmente
lo que el navegador recibe. La lista de rastreadores está en `scripts/prerender.js`.

## Despliegue (GitHub Pages)

La web se publica en **https://k4zzu.github.io/K4zzu/** desde la carpeta `docs/` de la rama `main`
(en la raíz del repo, junto al README de perfil).

Configuración en GitHub, una sola vez: *Settings → Pages → Deploy from a branch → Branch: `main` · carpeta `/docs` → Save*.

Para publicar cambios:

```bash
cd K4zzu-web
npm run build            # regenera ../docs
cd ..
git add docs K4zzu-web
git commit -m "Update web"
git push                 # GitHub Pages republica solo
```

`docs/.nojekyll` evita que GitHub procese la carpeta con Jekyll.
