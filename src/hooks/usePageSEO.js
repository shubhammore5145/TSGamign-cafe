import { useEffect } from 'react';

/**
 * Custom hook to dynamically manage page titles, meta descriptions,
 * and ensure scroll position resets on route transition unless an anchor hash is present.
 */
export function usePageSEO({ title, description, canonical }) {
  useEffect(() => {
    // 1. Dynamic Title
    const siteName = 'TS Gaming Café';
    if (title) {
      document.title = `${title} | ${siteName} Waluj`;
    } else {
      document.title = `${siteName} — Play • Compete • Belong | Waluj, Aurangabad`;
    }

    // 2. Dynamic Meta Description
    if (description) {
      let metaDesc = document.querySelector('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.setAttribute('name', 'description');
        document.head.appendChild(metaDesc);
      }
      metaDesc.setAttribute('content', description);

      // OpenGraph Description
      let ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute('content', description);
    }

    // 3. OpenGraph Title
    let ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && title) {
      ogTitle.setAttribute('content', `${title} | ${siteName}`);
    }

    // 4. Scroll to top if no URL hash
    if (!window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [title, description, canonical]);
}

