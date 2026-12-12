import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';


// --- iPhone standalone route lock ---
// - Visiting /staff or /clients records siams_installed_portal and NEVER
//   rewrites window.location.pathname (iOS bookmarks the exact URL).
// - Visiting / in a NORMAL browser tab resets the stored portal to '/'.
// - Standalone launch at '/' (home-screen icon) replaceState-redirects to
//   the stored portal BEFORE App first reads the route, so the installed
//   app opens permanently on /staff or /clients.
export function isStandaloneLaunch(): boolean {
  try {
    const navStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return navStandalone || window.matchMedia('(display-mode: standalone)').matches;
  } catch { return false; }
}

export function lockInstalledPortal(): void {
  try {
    const raw = window.location.pathname;
    const base = raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
    if (base === '/staff' || base.startsWith('/staff/')) {
      localStorage.setItem('siams_installed_portal', '/staff');
    } else if (base === '/clients' || base.startsWith('/clients/')) {
      localStorage.setItem('siams_installed_portal', '/clients');
    }
    if (base === '/') {
      if (!isStandaloneLaunch()) {
        localStorage.setItem('siams_installed_portal', '/');
      } else {
        const stored = localStorage.getItem('siams_installed_portal');
        if (stored === '/staff' || stored === '/clients') {
          window.history.replaceState({}, '', stored);
        }
      }
    }
  } catch {}
}
lockInstalledPortal();

// --- Route-specific PWA manifest + install title (locks installed PWA to its portal) ---
export function applyRouteManifest(): void {
  try {
    const p = window.location.pathname;
    let manifest = '/manifest.webmanifest';
    let title: string | null = null;
    if (p === '/clients' || p.startsWith('/clients/')) {
      manifest = '/manifest-clients.webmanifest';
      title = 'SIAMS RB \u2014 Client Fault Portal';
    } else if (p === '/staff' || p.startsWith('/staff/')) {
      manifest = '/manifest-staff.webmanifest';
      title = 'SIAMS RB \u2014 Staff Workspace';
    }
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== manifest) link.setAttribute('href', manifest);
    let theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!theme) { theme = document.createElement('meta'); theme.name = 'theme-color'; document.head.appendChild(theme); }
    theme.content = '#0a1226';
    if (title) {
      document.title = title;
      let apple = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
      if (!apple) { apple = document.createElement('meta'); apple.name = 'apple-mobile-web-app-title'; document.head.appendChild(apple); }
      apple.content = title;
    }
  } catch {}
}
applyRouteManifest();
window.addEventListener('popstate', applyRouteManifest);

// --- Global error handlers: make crashes visible instead of blank white screen ---
function showErrorOnScreen(message: string) {
  const root = document.getElementById('root');
  if (!root) return;
  root.innerHTML = `
    <div style="font-family:sans-serif;padding:40px;text-align:center;background:#081d32;color:#fff;min-height:100vh;">
      <h2 style="color:#ff6b6b;">SIAMS ServiceFlow — Runtime Error</h2>
      <p style="margin:20px 0;">${message}</p>
      <button onclick="location.reload()" style="padding:10px 20px;background:#16a6a0;color:#fff;border:none;border-radius:8px;cursor:pointer;">Reload Page</button>
    </div>
  `;
}

window.onerror = (msg, url, line, col, error) => {
  console.error('Uncaught JS error:', msg, url, line, col, error);
  showErrorOnScreen(`Uncaught error: ${msg}\n${url}:${line}:${col}`);
  return true;
};

window.onunhandledrejection = (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  showErrorOnScreen(`Unhandled promise rejection: ${String(event.reason)}`);
};

const rootEl = document.getElementById('root');
if (!rootEl) {
  showErrorOnScreen('DOM element #root not found in index.html.');
} else {
  class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error?: Error }> {
    constructor(props: { children: React.ReactNode }) {
      super(props);
      this.state = { hasError: false };
    }
    static getDerivedStateFromError(_: Error) { return { hasError: true }; }
    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
      console.error('React error boundary caught:', error, errorInfo);
    }
    render() {
      if (this.state.hasError) {
        return React.createElement('div', { className: 'errorBoundary', style: { padding: 40, textAlign: 'center', background: '#081d32', color: '#fff', minHeight: '100vh', fontFamily: 'sans-serif' } },
          React.createElement('h2', { style: { color: '#ff6b6b' } }, 'Something went wrong'),
          React.createElement('p', null, 'The SIAMS ServiceFlow app encountered an error:'),
          React.createElement('pre', { style: { textAlign: 'left', color: '#ff6b6b', fontSize: 12, maxWidth: 600, margin: '0 auto' } }, this.state.error?.message || 'Unknown error'),
          React.createElement('button', { onClick: () => { this.setState({ hasError: false }); window.location.reload(); }, style: { padding: '10px 20px', background: '#16a6a0', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' } }, 'Reload page')
        );
      }
      return this.props.children;
    }
  }

  createRoot(rootEl).render(
    React.createElement(React.StrictMode, null,
      React.createElement(ErrorBoundary, null,
        React.createElement(App)
      )
    )
  );
}
