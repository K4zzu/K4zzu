import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.jsx';
import { ABOUT, PROFILE, PROJECTS, SOCIAL } from './data/content.js';

/** Genera el HTML estático de la página para que buscadores y redes vean el contenido sin JS. */
export function render() {
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

/**
 * Datos estructurados (schema.org) de la página, generados a partir del contenido para que no se
 * queden atrás: el sitio, el perfil con la persona, y la lista de proyectos.
 * @param {string} siteUrl URL pública, con `/` final
 * @param {string} today   fecha del build (AAAA-MM-DD)
 */
export function structuredData(siteUrl, today) {
  const person = {
    '@type': 'Person',
    '@id': `${siteUrl}#person`,
    name: PROFILE.name,
    alternateName: PROFILE.handle,
    jobTitle: 'Developer',
    description: ABOUT.building.en,
    url: siteUrl,
    image: `${siteUrl}og-image.png`,
    knowsAbout: ['Software development', 'Electronics', 'Automation', 'Cybersecurity', 'OSINT', 'Networking', 'React', 'Python', 'FastAPI', 'Arduino', 'Raspberry Pi'],
    knowsLanguage: ['es', 'en'],
    sameAs: SOCIAL.map((s) => s.url),
  };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}#website`,
        url: siteUrl,
        name: `${PROFILE.name} (${PROFILE.handle})`,
        alternateName: PROFILE.handle,
        description: 'Developer portfolio: software, electronics and cybersecurity projects.',
        inLanguage: ['en', 'es'],
        author: { '@id': `${siteUrl}#person` },
        copyrightHolder: { '@id': `${siteUrl}#person` },
        license: `${siteUrl}license.txt`,
      },
      {
        '@type': 'ProfilePage',
        '@id': `${siteUrl}#profile`,
        url: siteUrl,
        name: `${PROFILE.name} (${PROFILE.handle}) — Developer portfolio`,
        isPartOf: { '@id': `${siteUrl}#website` },
        dateModified: today,
        primaryImageOfPage: `${siteUrl}og-image.png`,
        mainEntity: person,
      },
      {
        '@type': 'ItemList',
        '@id': `${siteUrl}#projects`,
        name: `Projects by ${PROFILE.name} (${PROFILE.handle})`,
        numberOfItems: PROJECTS.length,
        itemListElement: PROJECTS.map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'SoftwareSourceCode',
            name: p.name,
            headline: p.sub.en,
            description: p.desc.en,
            codeRepository: p.repo,
            url: p.live || p.repo,
            ...(p.preview ? { image: `${siteUrl}previews/${p.preview}` } : {}),
            keywords: p.stack.join(', '),
            author: { '@id': `${siteUrl}#person` },
          },
        })),
      },
    ],
  };
}
