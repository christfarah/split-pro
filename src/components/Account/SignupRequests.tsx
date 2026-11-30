import { UserRoundPlus } from 'lucide-react';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { AppDrawer } from '~/components/ui/drawer';
import { api } from '~/utils/api';
import { AccountButton } from './AccountButton';

export const SignupRequests = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const linked = router.asPath.endsWith('#signup-requests');
  const roster = api.user.signupRoster.useQuery(undefined, { refetchInterval: 10_000 });
  const utils = api.useUtils();
  const pending = roster.data?.requests.length ?? 0;
  const title = t('account.signup_requests.title');
  const approval = api.user.approveSignup.useMutation({
    async onSuccess() {
      await utils.user.signupRoster.invalidate();
      toast.success(t('account.signup_requests.approved'));
    },
    onError() {
      toast.error(t('account.signup_requests.error'));
    },
  });

  useEffect(() => {
    if (linked) {
      setOpen(true);
    }
  }, [linked]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      void roster.refetch();
    }
    if (!next && linked) {
      void router.replace(router.asPath.split('#')[0] ?? '/account', undefined, {
        shallow: true,
        scroll: false,
      });
    }
  };

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      trigger={
        <AccountButton>
          <UserRoundPlus className="size-5 text-blue-500" />
          {title}
          {0 < pending && (
            <span className="min-w-5 rounded-full bg-red-700 px-1.5 text-center text-xs font-semibold text-white">
              <span aria-hidden="true">{pending}</span>
              <span className="sr-only">{t('account.signup_requests.pending_count', { count: pending })}</span>
            </span>
          )}
        </AccountButton>
      }
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1 pb-4">
        {roster.isPending && <p role="status">{t('account.signup_requests.loading')}</p>}
        {roster.isError && <p role="alert">{t('account.signup_requests.error')}</p>}
        {roster.data && (
          0 === roster.data.requests.length ? (
            <p>{t('account.signup_requests.empty')}</p>
          ) : (
            <ul className="space-y-3">
              {roster.data.requests.map(({ email, name, submittedAt }) => (
                <li key={email} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 break-words">
                    {name && <p className="font-medium">{name}</p>}
                    <p className="text-muted-foreground text-sm">{email}</p>
                  </div>
                  {submittedAt ? (
                    <Button
                      size="sm"
                      disabled={approval.isPending}
                      onClick={() => approval.mutate({ email })}
                    >
                      {t('account.signup_requests.approve')}
                    </Button>
                  ) : (
                    <span className="text-muted-foreground text-sm">
                      {t('account.signup_requests.setting_up')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </AppDrawer>
  );
};
