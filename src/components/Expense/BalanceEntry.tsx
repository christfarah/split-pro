import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { useTranslationWithUtils } from '~/hooks/useTranslationWithUtils';
import { EntityAvatar } from '../ui/avatar';
import { ConvertibleBalance } from './ConvertibleBalance';

const emptyBalances: { currency: string; amount: bigint }[] = [];

export const BalanceEntry: React.FC<{
  entity: { name?: string | null; image?: string | null; email?: string | null };
  notificationSubscriptionCount?: number;
  balances?: { currency: string; amount: bigint }[];
  id: number;
}> = ({ entity, balances = emptyBalances, id, notificationSubscriptionCount }) => {
  const { displayName, t } = useTranslationWithUtils();
  const router = useRouter();

  const currentRoute = router.pathname;

  const stopPropagation = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  }, []);

  return (
    <Link className="flex items-center justify-between" href={`${currentRoute}/${id}`}>
      <div className="flex min-w-0 items-center gap-3">
        <EntityAvatar entity={entity} size={35} />
        <div className="text-foreground truncate">{displayName(entity)}</div>
        {undefined !== notificationSubscriptionCount && (
          <span
            className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs"
            aria-label={
              0 < notificationSubscriptionCount
                ? t('account.friend_notifications.subscribed', { count: notificationSubscriptionCount })
                : t('account.friend_notifications.none')
            }
            title={
              0 < notificationSubscriptionCount
                ? t('account.friend_notifications.subscribed', { count: notificationSubscriptionCount })
                : t('account.friend_notifications.none')
            }
          >
            {0 < notificationSubscriptionCount ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            {0 < notificationSubscriptionCount ? notificationSubscriptionCount : null}
          </span>
        )}
      </div>
      <div className="text-right" onClick={stopPropagation}>
        <ConvertibleBalance withText balances={balances} entityId={id} />
      </div>
    </Link>
  );
};
