import { useEffect, useState } from 'react';
import { MotionProvider } from './components/MotionProvider.jsx';
import { trackPointer } from './lib/pointer.js';
import CustomCursor from './components/CustomCursor.jsx';
import Journey from './components/Journey.jsx';
import Hero from './components/Hero.jsx';
import Projects from './components/Projects.jsx';
import Contact from './components/Contact.jsx';

// Paradas del viaje de la cámara, en orden de scroll
const STOPS = [{ id: 'top' }, { id: 'projects', label: 'projects' }, { id: 'contact', label: 'contact' }];

export default function App() {
  // El proyecto seleccionado se comparte: la terminal (`open <name>`) también lo cambia
  const [project, setProject] = useState(0);

  // Posición del puntero compartida por las escenas ASCII
  useEffect(() => trackPointer(), []);

  return (
    <MotionProvider>
      <a className="skip-link" href="#projects">Skip to content</a>
      <CustomCursor />
      <main>
        <Journey stops={STOPS}>
          <Hero />
          <Projects selected={project} onSelect={setProject} />
          <Contact onSelectProject={setProject} />
        </Journey>
      </main>
    </MotionProvider>
  );
}
