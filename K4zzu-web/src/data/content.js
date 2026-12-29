// Contenido del sitio: se mantiene separado de la presentación para poder editarlo sin tocar componentes.
// Los textos que se muestran van en los dos idiomas: { en, es }.

export const PROFILE = {
  name: 'Juan Manuel',
  handle: 'K4zzu',
  github: 'https://github.com/K4zzu',
  discord: '.k4zu.',
};

// Cada proyecto es un astro del sistema (mismo orden que en components/Projects.jsx).
// `preview` es una captura en public/previews/ (opcional). `role` es tu papel en el proyecto
// (opcional): mientras esté vacío no se muestra.
export const PROJECTS = [
  {
    id: 'moonsite',
    name: 'MoonSite',
    astro: { en: 'The Moon', es: 'la Luna' },
    sub: { en: 'Lunar landing site navigator', es: 'Navegador de sitios de alunizaje' },
    live: 'https://moonsite.whatbrainy.com',
    repo: 'https://github.com/K4zzu/MoonSite',
    preview: 'moonsite.webp',
    role: null,
    desc: {
      en: 'Compares lunar landing sites and dates in 3D: where the Sun and Earth sit over the real terrain horizon, and whether a mission gets enough sunlight and Earth-link time. Built for the NASA Space Apps lunar south-pole challenge.',
      es: 'Compara sitios y fechas de alunizaje en 3D: dónde quedan el Sol y la Tierra sobre el horizonte real del terreno, y si una misión tiene suficiente luz solar y enlace con la Tierra. Hecho para el reto del polo sur lunar de NASA Space Apps.',
    },
    stack: ['React', 'Vite', 'Python', 'NASA / JPL data', 'AWS Amplify'],
  },
  {
    id: 'rinnegan',
    name: 'Rinnegan',
    astro: { en: 'Jupiter', es: 'Júpiter' },
    sub: { en: 'OSINT terminal', es: 'Terminal OSINT' },
    live: 'https://k4zzu.github.io/Rinnegan/',
    repo: 'https://github.com/K4zzu/Rinnegan',
    preview: 'rinnegan.webp',
    role: null,
    desc: {
      en: 'A terminal-style web app with an animated boot, commands and themes. It queries a separate FastAPI backend for IP, domain, email and username recon.',
      es: 'Una web con aspecto de terminal: arranque animado, comandos y temas. Consulta un backend FastAPI aparte para reconocimiento de IP, dominio, correo y usuario.',
    },
    stack: ['React 19', 'Vite', 'Tailwind CSS', 'FastAPI'],
  },
  {
    id: 'nutripae',
    name: 'Nutripae',
    astro: { en: 'Saturn', es: 'Saturno' },
    sub: { en: 'Balanced-plate check for school meals', es: 'Revisión del plato balanceado en el colegio' },
    live: '',
    repo: 'https://github.com/K4zzu/Nutripae',
    preview: 'nutripae.webp',
    role: null,
    desc: {
      en: 'A child places a QR card next to the lunch tray; one photo reads the card and the plate and returns a traffic-light verdict in under 10 seconds, while the school keeps a record of what each student was served. Built for the school meal programme (PAE) in Neiva.',
      es: 'El niño pone su tarjeta QR junto a la bandeja; una sola foto lee la tarjeta y el plato y devuelve un semáforo en menos de 10 segundos, mientras el colegio guarda el registro de lo que se le sirvió a cada estudiante. Hecho para el Programa de Alimentación Escolar (PAE) de Neiva.',
    },
    stack: ['Python', 'FastAPI', 'FastSAM', 'Vision AI', 'SQLite'],
  },
  {
    id: 'nfcpokedex',
    name: 'Nfc_PokeDex',
    astro: { en: 'Iapetus', es: 'Jápeto' },
    sub: { en: 'Pokédex that scans NFC tags', es: 'Pokédex que escanea etiquetas NFC' },
    live: 'https://k4zzu.github.io/Nfc_PokeDex/',
    repo: 'https://github.com/K4zzu/Nfc_PokeDex',
    preview: 'nfcpokedex.webp',
    role: null,
    desc: {
      en: 'A Pokédex that registers Pokémon by scanning NFC tags straight from the browser, with data from PokeAPI, search, pagination and progress saved on the device.',
      es: 'Una Pokédex que registra Pokémon al escanear etiquetas NFC desde el propio navegador, con datos de PokeAPI, búsqueda, paginación y progreso guardado en el dispositivo.',
    },
    stack: ['React', 'Vite', 'Tailwind CSS', 'Web NFC', 'PokeAPI'],
  },
  {
    id: 'qrmaker',
    name: 'Qr-Maker',
    astro: { en: 'Neptune', es: 'Neptuno' },
    sub: { en: 'Scannable QR codes turned into art', es: 'Códigos QR escaneables convertidos en arte' },
    live: 'https://k4zzu.github.io/Qr-Maker/',
    repo: 'https://github.com/K4zzu/Qr-Maker',
    preview: 'qrmaker.webp',
    role: null,
    desc: {
      en: 'Draws a scannable QR code as dots over your own image, in shapes like a card, stamp, ticket or polaroid, and exports it as PNG. Everything runs in the browser: the image is never uploaded, and each change is test-read to check the code still scans.',
      es: 'Dibuja un QR escaneable como puntos sobre tu propia imagen, con formas como tarjeta, sello, ticket o polaroid, y lo exporta en PNG. Todo ocurre en el navegador: la imagen nunca se sube, y cada cambio se lee de prueba para comprobar que el código sigue funcionando.',
    },
    stack: ['React 19', 'Vite', 'Canvas', 'jsQR', 'Vitest'],
  },
  {
    id: 'artpassport',
    name: 'Art-passport',
    astro: { en: 'Mars', es: 'Marte' },
    sub: { en: 'A 3D souvenir passport to colour by numbers', es: 'Pasaporte de recuerdo en 3D para colorear por números' },
    live: 'https://k4zzu.github.io/Art-passport-web/',
    repo: 'https://github.com/K4zzu/Art-passport-web',
    preview: 'artpassport.webp',
    role: null,
    desc: {
      en: 'A souvenir passport in 3D with twelve plates of Colombian wildlife and plants: pick a species, colour it by numbers and earn its stamp. It works on phone and desktop, installs as an app and opens offline; progress travels in a QR link, with no server.',
      es: 'Un pasaporte de recuerdo en 3D con doce láminas de fauna y flora de Colombia: eliges una especie, la coloreas por números y recibes su sello. Funciona en celular y computador, se instala como app y abre sin conexión; el avance viaja en un enlace QR, sin servidor.',
    },
    stack: ['React', 'Vite', 'three.js', 'Canvas', 'PWA'],
  },
];

// «Sobre mí»: textos tomados del README de perfil de GitHub
export const ABOUT = {
  building: {
    en: 'Software and electronics projects that combine automation, security and creativity. Always looking to build useful (and slightly “hacky”) things.',
    es: 'Proyectos de software y electrónica que combinan automatización, seguridad y creatividad. Siempre busco construir cosas útiles (y un poco «hacky»).',
  },
  learning: {
    en: 'Offensive and defensive cybersecurity, applied electronics, networking and new ways to prototype ideas quickly.',
    es: 'Ciberseguridad ofensiva y defensiva, electrónica aplicada, redes y nuevas formas de prototipar ideas rápido.',
  },
  openTo: {
    en: 'Open-source tools, cybersecurity projects, automation scripts, bots and any idea that combines hardware + software.',
    es: 'Herramientas open source, proyectos de ciberseguridad, scripts de automatización, bots y cualquier idea que una hardware + software.',
  },
  askMe: {
    en: 'Programming, hacking / CTFs, electronics, automation, coffee, video games, motorcycles, beach volleyball and JDM cars.',
    es: 'Programación, hacking / CTFs, electrónica, automatización, café, videojuegos, motos, voleibol de playa y autos JDM.',
  },
  stack: ['JavaScript', 'TypeScript', 'Python', 'C / C++', 'React', 'Node.js', 'FastAPI', 'Tailwind CSS', 'Three.js', 'Arduino', 'Raspberry Pi', 'Docker', 'AWS'],
};

// Enlaces sociales: [comando de terminal] -> url, texto, índice del cuerpo en órbita
export const SOCIAL = [
  { id: 'github', label: 'GitHub', url: 'https://github.com/K4zzu', short: 'github.com/K4zzu' },
  { id: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/juan-manuel-sa/', short: 'linkedin.com/in/juan-manuel-sa' },
  { id: 'instagram', label: 'Instagram', url: 'https://instagram.com/juan_manuel.dev', short: 'instagram.com/juan_manuel.dev' },
];

// Saludo del hero, escrito y borrado en bucle: [saludo, nombre, frase] + código de idioma.
// Empieza por el idioma elegido en la interfaz.
export const GREETINGS = [
  { lang: 'en', lines: ['Hi, What´s Up!', 'I’m Juan Manuel', 'I’m a developer. What are we building?'] },
  { lang: 'es', lines: ['¡Hola, qué tal!', 'Soy Juan Manuel', 'Soy developer. ¿Qué construiremos?'] },
  { lang: 'pt', lines: ['Olá, tudo bem?', 'Sou Juan Manuel', 'Sou developer. O que vamos construir?'] },
  { lang: 'fr', lines: ['Salut, ça va ?', 'Je suis Juan Manuel', 'Je suis développeur. On construit quoi ?'] },
  { lang: 'de', lines: ['Hallo, wie geht’s?', 'Ich bin Juan Manuel', 'Ich bin Entwickler. Was bauen wir?'] },
  { lang: 'ja', lines: ['やあ、元気？', 'フアン・マヌエルです', '開発者です。何を作りましょう？'] },
];
