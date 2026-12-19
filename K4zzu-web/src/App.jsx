import { useEffect, useState } from 'react';
import { MotionProvider } from './components/MotionProvider.jsx';
import { I18nProvider } from './components/I18nProvider.jsx';
import { useI18n } from './hooks/useI18n.js';
import { trackPointer } from './lib/pointer.js';
import CustomCursor from './components/CustomCursor.jsx';
import Journey from './components/Journey.jsx';
import Hero from './components/Hero.jsx';
import Projects from './components/Projects.jsx';
import About from './components/About.jsx';
import Contact from './components/Contact.jsx';

// Paradas del viaje de la cámara, en orden de scroll. Cada escena sabe su número de parada.
const STOP_IDS = ['top', 'projects', 'about', 'contact'];

function Site() {
  const { t, toggle } = useI18n();
  // El proyecto seleccionado se comparte: la terminal (`open <name>`) también lo cambia
  const [project, setProject] = useState(0);

  // Posición del puntero compartida por las escenas ASCII
  useEffect(() => trackPointer(), []);

  const stops = STOP_IDS.map((id) => ({ id, label: t.nav[id] }));
  const langButton = (
    <button type="button" className="stage__lang" onClick={toggle} aria-label={t.langSwitch}>
      {t.langOther}
    </button>
  );

  return (
    <>
      <a className="skip-link" href="#projects">{t.skip}</a>
      <CustomCursor />
      <main>
        <Journey stops={stops} navExtra={langButton}>
          <Hero />
          <Projects selected={project} onSelect={setProject} />
          <About />
          <Contact onSelectProject={setProject} />
        </Journey>
      </main>
    </>
  );
}

export default function App() {
  return (
    <MotionProvider>
      <I18nProvider>
        <Site />
      </I18nProvider>
    </MotionProvider>
  );
}
