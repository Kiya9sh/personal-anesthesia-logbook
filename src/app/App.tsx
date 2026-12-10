import { useServiceWorker } from '../platform/serviceWorker';

export function App() {
  const { needRefresh, offlineReady, applyUpdate, dismissUpdate } = useServiceWorker();

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '1.5rem' }}>
      <h1>Personal Anesthesia Practice Logbook</h1>
      <p>The logbook screens are not built yet.</p>
      {offlineReady && <p role="status">The app is ready to work offline.</p>}
      {needRefresh && (
        <div role="alert">
          <p>A new version is available.</p>
          <button type="button" onClick={applyUpdate}>
            Update now
          </button>{' '}
          <button type="button" onClick={dismissUpdate}>
            Later
          </button>
        </div>
      )}
    </main>
  );
}
