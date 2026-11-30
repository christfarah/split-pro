import { type GetServerSideProps, type InferGetServerSidePropsType } from 'next';
import { useTranslation } from 'next-i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '~/components/ui/button';
import { env } from '~/env';
import { useIsPwa } from '~/hooks/useIsPwa';
import { getServerAuthSession } from '~/server/auth';
import { getSignupDevice, getSignupDeviceHash } from '~/server/signupDevice';
import { customServerSideTranslations } from '~/utils/i18n/server';

type SignupStatus = 'setup' | 'waiting' | 'approved' | 'active';
type SignupAction = 'status' | 'submit' | 'activate' | 'subscribe';
type SignupResponse = { status?: SignupStatus; subscribed?: boolean };

const request = async (action: SignupAction, subscription?: PushSubscriptionJSON) => {
  const response = await fetch('/api/auth-onboarding', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, subscription }),
    cache: 'no-store',
  });
  if (401 === response.status) {
    window.location.replace('/auth/signin');
  }
  if (!response.ok) {
    throw new Error('Could not update onboarding');
  }
  return (await response.json()) as SignupResponse;
};

const applicationServerKey = (key: string) => {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
};

const Onboarding = ({
  initialStatus,
  initiallySubscribed,
  pushKey,
}: InferGetServerSidePropsType<typeof getServerSideProps>) => {
  const { t } = useTranslation();
  const isInstalled = useIsPwa();
  const [status, setStatus] = useState(initialStatus);
  const [subscribed, setSubscribed] = useState(initiallySubscribed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const activating = useRef(false);

  const activate = useCallback(async () => {
    if (activating.current) {
      return;
    }
    activating.current = true;
    setError(false);
    try {
      await request('activate');
      window.location.replace('/balances');
    } catch {
      activating.current = false;
      setError(true);
    }
  }, []);

  useEffect(() => {
    if ('approved' === status) {
      void activate();
    }
    if ('waiting' !== status) {
      return;
    }
    const refresh = async () => {
      if (document.hidden) {
        return;
      }
      try {
        const result = await request('status');
        if ('approved' === result.status) {
          setStatus('approved');
        }
      } catch {
        // A later check or a fresh navigation can recover from a network hiccup.
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 15_000);
    const onVisible = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, [activate, status]);

  const configureNotifications = async () => {
    setBusy(true);
    setError(false);
    try {
      if (!pushKey || !('Notification' in window) || !('serviceWorker' in navigator)
          || 'granted' !== await Notification.requestPermission()) {
        setError(true);
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active || !registration.pushManager) {
        throw new Error('The app is still preparing notification support');
      }
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey(pushKey),
        });
      await request('subscribe', subscription.toJSON());
      setSubscribed(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(false);
    try {
      await request('submit');
      setStatus('waiting');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 px-6 py-10">
      <h1 className="text-2xl font-semibold">{t(`auth.onboarding.${status}_title`)}</h1>
      {'setup' === status && (
        <>
          {!isInstalled && <p className="text-muted-foreground">{t('auth.onboarding.install')}</p>}
          {isInstalled && pushKey && !subscribed && (
            <Button disabled={busy} onClick={() => void configureNotifications()}>
              {t('auth.onboarding.enable_notifications')}
            </Button>
          )}
          {subscribed && <p role="status">{t('auth.onboarding.notifications_enabled')}</p>}
          <Button variant={isInstalled && pushKey && !subscribed ? 'outline' : 'default'} disabled={busy} onClick={() => void submit()}>
            {t(subscribed ? 'auth.onboarding.submit' : 'auth.onboarding.skip_notifications')}
          </Button>
        </>
      )}
      {'waiting' === status && (
        <p role="status" className="text-muted-foreground">
          {t(subscribed ? 'auth.onboarding.waiting_push' : 'auth.onboarding.waiting_no_push')}
        </p>
      )}
      {'approved' === status && error && (
        <Button onClick={() => void activate()}>{t('auth.onboarding.open_app')}</Button>
      )}
      {error && <p role="alert">{t('auth.onboarding.try_again')}</p>}
    </section>
  );
};

export const getServerSideProps = (async (context) => {
  context.res.setHeader('Cache-Control', 'private, no-store');
  const session = await getServerAuthSession(context);
  if (session) {
    return { redirect: { destination: '/balances', permanent: false } };
  }
  const tokenHash = getSignupDeviceHash(context.req.cookies);
  const device = tokenHash ? await getSignupDevice(tokenHash) : null;
  if (!device) {
    return { redirect: { destination: '/auth/signin', permanent: false } };
  }
  const initialStatus: SignupStatus = device.request.approvedAt
    ? 'approved'
    : device.request.submittedAt ? 'waiting' : 'setup';
  return {
    props: {
      ...(await customServerSideTranslations(context.locale, ['common'])),
      initialStatus,
      initiallySubscribed: Boolean(device.subscription),
      pushKey: env.WEB_PUSH_PRIVATE_KEY && env.WEB_PUSH_EMAIL ? env.WEB_PUSH_PUBLIC_KEY ?? null : null,
    },
  };
}) satisfies GetServerSideProps;

export default Onboarding;
