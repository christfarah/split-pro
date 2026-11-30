import { env } from '~/env';
import { db } from '~/server/db';
import { pushNotification } from '~/server/notification';
import { registerSignupSubscription } from '~/server/signupDevice';

export const isSignupOwner = (userId: number) =>
  env.INVITE_ONLY && userId === Number(env.SIGNUP_APPROVAL_OWNER_ID);

export const reviewGoogleSignup = async (
  googleSubject: string,
  googleEmail?: string | null,
  name?: string | null,
): Promise<'allowed' | 'pending' | 'denied'> => {
  const account = await db.account.findUnique({
    where: { provider_providerAccountId: { provider: 'google', providerAccountId: googleSubject } },
    select: { user: { select: { deletedAt: true } } },
  });
  if (account) {
    return null === account.user.deletedAt ? 'allowed' : 'denied';
  }

  const email = googleEmail?.trim().toLowerCase();
  if (!email) {
    return 'denied';
  }
  await db.signupRequest.createMany({
    data: { email, googleSubject, name },
    skipDuplicates: true,
  });
  const request = await db.signupRequest.findUnique({ where: { email } });
  if (!request || (request.googleSubject && request.googleSubject !== googleSubject)) {
    return 'denied';
  }
  if (request.approvedAt) {
    return 'allowed';
  }
  return request.googleSubject === googleSubject ? 'pending' : 'denied';
};

export const getSignupRoster = async () => ({
  requests: await db.signupRequest.findMany({
    where: {
      approvedAt: null,
      devices: { some: { expiresAt: { gt: new Date() } } },
    },
    orderBy: [{ submittedAt: { sort: 'desc', nulls: 'last' } }, { requestedAt: 'desc' }],
    select: { email: true, name: true, submittedAt: true },
  }),
});

export const approveSignup = async (email: string) => {
  const subscriptions = await db.$transaction(async (tx) => {
    const now = new Date();
    const request = await tx.signupRequest.findUnique({
      where: { email },
      include: { devices: { where: { expiresAt: { gt: now } }, select: { subscription: true } } },
    });
    if (!request) {
      return null;
    }
    if (request.approvedAt) {
      return [];
    }
    if (!request.submittedAt || !request.googleSubject || !request.devices.length) {
      return null;
    }
    const { count } = await tx.signupRequest.updateMany({
      where: { email, approvedAt: null },
      data: { approvedAt: now },
    });
    if (0 === count) {
      return [];
    }
    const user = await tx.user.upsert({
      where: { email },
      update: {},
      create: { email, name: request.name ?? email.split('@')[0] },
      select: { id: true, deletedAt: true },
    });
    if (user.deletedAt) {
      throw new Error('Cannot approve a deleted account');
    }

    const account = await tx.account.upsert({
      where: {
        provider_providerAccountId: { provider: 'google', providerAccountId: request.googleSubject },
      },
      create: { provider: 'google', providerAccountId: request.googleSubject, type: 'oauth', userId: user.id },
      update: {},
      select: { userId: true },
    });
    if (account.userId !== user.id) {
      throw new Error('Signup Google account no longer matches the approved user');
    }

    const subscriptions = [...new Set(request.devices.flatMap(({ subscription }) =>
      subscription ? [subscription] : [],
    ))];
    for (const subscription of subscriptions) {
      await registerSignupSubscription(tx, user.id, subscription);
    }
    return subscriptions;
  });

  if (!subscriptions) {
    return false;
  }
  await Promise.all(subscriptions.map((subscription) =>
    pushNotification(subscription, {
      title: 'You’re approved',
      message: 'Open SplitPro to get started.',
      data: { url: '/auth/onboarding' },
    }, { timeout: 5_000 }),
  ));
  return true;
};
