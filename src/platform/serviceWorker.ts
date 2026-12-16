import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

type UpdateFn = (reloadPage?: boolean) => Promise<void>;

/** Registers the worker, surfaces its prompt-based update state, and leaves activation to the user. */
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

  const checkForUpdate = async (): Promise<void> => {
    if (!('serviceWorker' in navigator)) throw new Error('Service workers are not supported in this browser.');
    const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
    if (!registration) throw new Error('The app has not registered its offline worker yet.');
    await registration.update();
  };

  return {
    needRefresh,
    offlineReady,
    applyUpdate: () => updateServiceWorker?.(true),
    dismissUpdate: () => setNeedRefresh(false),
    checkForUpdate,
  };
}
