import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

type UpdateFn = (reloadPage?: boolean) => Promise<void>;

/**
 * Registers the service worker and reports update and offline-ready state.
 * A new version is not activated until the user chooses to apply it.
 */
export function useServiceWorker() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateServiceWorker, setUpdateServiceWorker] = useState<UpdateFn | null>(null);

  useEffect(() => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh: () => setNeedRefresh(true),
      onOfflineReady: () => setOfflineReady(true),
    });
    setUpdateServiceWorker(() => update);
  }, []);

  return {
    needRefresh,
    offlineReady,
    applyUpdate: () => updateServiceWorker?.(true),
    dismissUpdate: () => setNeedRefresh(false),
  };
}
