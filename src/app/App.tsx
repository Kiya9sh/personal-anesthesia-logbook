import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { openLogbookDb } from '../data/db/openLogbookDb';
import type { LogbookDb } from '../data/db/logbookDb';
import type { AppSettings } from '../domain/types';
import { loadAppData, saveSettings, type AppData } from './data';
import { Screen, type Section } from './screens';
import { useServiceWorker } from '../platform/serviceWorker';

const APP_VERSION = __APP_VERSION__;
const SECTIONS: Section[] = ['dashboard', 'icu', 'or', 'nonOr', 'reminders', 'settings'];
const SECTION_GLYPHS: Record<Section, string> = { dashboard: '▦', icu: '✚', or: '⌁', nonOr: '◇', reminders: '◷', settings: '⚙' };
/** Short tab labels: the bottom bar fits six tabs only when the longest name is abbreviated. */
const SECTION_SHORT_KEYS: Record<Section, string> = { dashboard: 'dashboard', icu: 'icu', or: 'navOr', nonOr: 'nonOr', reminders: 'reminders', settings: 'settings' };
/** Section keys that used to have a tab of their own and now live inside another screen. */
const LEGACY_SECTIONS: Record<string, Section> = { reports: 'dashboard' };

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let databasePromise: Promise<LogbookDb> | undefined;
function getDatabase(): Promise<LogbookDb> {
  databasePromise ??= openLogbookDb();
  return databasePromise;
}

function currentSection(): Section {
  const key = window.location.hash.replace(/^#\/?/, '');
  if (SECTIONS.includes(key as Section)) return key as Section;
  return LEGACY_SECTIONS[key] ?? 'dashboard';
}

export function App() {
  const { t, i18n } = useTranslation();
  const [db, setDb] = useState<LogbookDb | null>(null);
  const [data, setData] = useState<AppData | null>(null);
  const [section, setSection] = useState<Section>(currentSection);
  const [loadError, setLoadError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const { needRefresh, offlineReady, applyUpdate, dismissUpdate, checkForUpdate } = useServiceWorker();

  useEffect(() => {
    let active = true;
    void getDatabase().then(async (opened) => {
      const loaded = await loadAppData(opened);
      if (!active) return;
      setDb(opened);
      setData(loaded);
      void i18n.changeLanguage(loaded.settings.language);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : 'Could not open local database.');
    });
    const onHash = () => setSection(currentSection());
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstall);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstall);
    };
  }, [i18n]);

  useEffect(() => {
    if (data) void i18n.changeLanguage(data.settings.language);
  }, [data?.settings.language, i18n]);

  useEffect(() => {
    const theme = data?.settings.theme ?? 'system';
    document.documentElement.dataset.theme = theme;
    if (data) {
      document.documentElement.lang = data.settings.language;
      document.documentElement.dir = data.settings.language === 'fa' ? 'rtl' : 'ltr';
    }
  }, [data?.settings.theme, data?.settings.language]);

  const refresh = useCallback(async () => {
    if (db) setData(await loadAppData(db));
  }, [db]);

  const updateSettings = useCallback(async (patch: Partial<Omit<AppSettings, 'id' | 'schemaVersion' | 'updatedAt'>>) => {
    if (!db) return;
    await saveSettings(db, patch);
    setData(await loadAppData(db));
  }, [db]);

  const navigate = (next: Section) => {
    if (window.location.hash !== `#/${next}`) window.location.hash = `/${next}`;
    setSection(next);
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const safelyApplyUpdate = async () => {
    if (!window.confirm('Reload to apply the app update? Unsaved form entries on this screen will be lost. Saved logbook data is preserved.')) return;
    await applyUpdate();
  };

  if (loadError) return <main className="fatal-screen"><div className="brand-mark">+</div><h1>{t('appName')}</h1><p className="notice notice-error">{loadError}</p><p>Your clinical data remains in this browser. Do not clear browser storage.</p><button className="button button-secondary" onClick={() => window.location.reload()}>Retry</button></main>;
  if (!db || !data) return <main className="splash-screen"><div className="brand-mark">+</div><p>{t('appName')}</p><div className="loading-line" /></main>;

  const direction = data.settings.language === 'fa' ? 'rtl' : 'ltr';
  return <div className="app-shell" dir={direction}>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">+</span><div><strong>ANESTHESIA</strong><small>Practice logbook</small></div></div>
      <div className="sidebar-caption">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{SECTIONS.map((item) => <button key={item} className={`nav-item ${section === item ? 'active' : ''}`} onClick={() => navigate(item)}><span className="nav-glyph" aria-hidden="true">{SECTION_GLYPHS[item]}</span><span>{t(item)}</span>{item === 'settings' && <span className="nav-spacer" />}</button>)}</nav>
      <div className="sidebar-bottom"><div className="offline-card"><span className={`connection-dot ${online ? '' : 'is-offline'}`} /><div><strong>{online ? t('online') : t('offline')}</strong><small>Local database protected</small></div></div><div className="sidebar-version">Personal use · v{APP_VERSION}</div></div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="mobile-brand"><span className="brand-mark">+</span><strong>ANESTHESIA</strong></div><div className="topbar-spacer" />{offlineReady && <span className="offline-ready">● {t('offlineReady')}</span>}{!online && <span className="offline-ready warning">● {t('offline')}</span>}
        <button className="language-toggle" onClick={() => void updateSettings({ language: data.settings.language === 'en' ? 'fa' : 'en' }).then(() => i18n.changeLanguage(data.settings.language === 'en' ? 'fa' : 'en'))} aria-label={t('language')}>{data.settings.language === 'en' ? 'فا' : 'EN'}</button>
        {installPrompt && <button className="button button-small button-primary" onClick={() => void install()}>{t('install')}</button>}
        <button className="avatar-button" onClick={() => navigate('settings')} aria-label={t('settings')}>A</button>
      </header>
      <main className="content-area"><Screen section={section} db={db} data={data} version={APP_VERSION} onRefresh={refresh} onSettings={updateSettings} onCheckUpdates={checkForUpdate} canInstall={Boolean(installPrompt)} onInstall={install} onNavigate={navigate} /></main>
      <footer className="mobile-nav">{SECTIONS.map((item) => <button key={item} className={section === item ? 'active' : ''} onClick={() => navigate(item)}><span>{SECTION_GLYPHS[item]}</span><small>{t(SECTION_SHORT_KEYS[item])}</small></button>)}</footer>
    </div>
    {needRefresh && <div className="update-toast" role="alert"><div><strong>{t('updateAvailable')}</strong><small>Updates never modify IndexedDB records.</small></div><button className="button button-primary button-small" onClick={() => void safelyApplyUpdate()}>{t('updateNow')}</button><button className="icon-button" onClick={dismissUpdate} aria-label={t('later')}>×</button></div>}
  </div>;
}
