import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface AndroidPwaState {
  isAndroid: boolean;
  isInAppBrowser: boolean;
  isStandalone: boolean;
  isOnline: boolean;
  canInstall: boolean;
  installDismissed: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissInstallBanner: () => void;
}

export function detectEnvironment(uaInput?: string) {
  const ua = uaInput ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /MicroMessenger|QQ\/|Weibo|DingTalk|ByteLocale/i.test(ua);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  return { isAndroid, isInAppBrowser, isStandalone };
}

export function useAndroidPwa(): AndroidPwaState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('cet6-install-dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [env, setEnv] = useState(() => detectEnvironment());

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setEnv(detectEnvironment());
    };

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
    return outcome;
  }, [deferredPrompt]);

  const dismissInstallBanner = useCallback(() => {
    setInstallDismissed(true);
    try {
      sessionStorage.setItem('cet6-install-dismissed', '1');
    } catch {
      // Ignore private browsing quota errors
    }
  }, []);

  return {
    isAndroid: env.isAndroid,
    isInAppBrowser: env.isInAppBrowser,
    isStandalone: env.isStandalone,
    isOnline,
    canInstall: Boolean(deferredPrompt) && !env.isStandalone,
    installDismissed,
    promptInstall,
    dismissInstallBanner,
  };
}
