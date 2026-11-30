import { env } from '~/env';
import { sendPushNotificationToUsers } from '~/server/api/services/notificationService';
import { db } from '~/server/db';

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
  const request = await db.signupRequest.findUnique({ where: { email } });
  if (request?.approvedAt && (null === request.googleSubject || request.googleSubject === googleSubject)) {
    return 'allowed';
  }

  const { count } = await db.signupRequest.createMany({
    data: { email, googleSubject, name },
    skipDuplicates: true,
  });
  if (count && env.SIGNUP_APPROVAL_OWNER_ID) {
    void sendPushNotificationToUsers([Number(env.SIGNUP_APPROVAL_OWNER_ID)], {
      title: 'SplitPro signup request',
      message: 'A new account is awaiting your approval.',
      data: { url: '/account#signup-requests' },
    }).catch(console.error);
  }
  return 'pending';
};

export const getSignupRoster = async () => {
  const [requests, signedIn] = await Promise.all([
    db.signupRequest.findMany({
      orderBy: { requestedAt: 'desc' },
      select: { email: true, name: true, approvedAt: true },
    }),
    db.user.findMany({
      where: { deletedAt: null, accounts: { some: { provider: 'google' } } },
      select: { email: true },
    }),
  ]);
  const signedInEmails = new Set(signedIn.map(({ email }) => email?.toLowerCase()));
  return { requests: requests.filter(({ email }) => !signedInEmails.has(email)) };
};

export const approveSignup = async (email: string) =>
  db.$transaction(async (tx) => {
    const request = await tx.signupRequest.findUnique({ where: { email } });
    if (!request) {
      return false;
    }
    if (request.approvedAt) {
      return true;
    }
    await tx.user.upsert({
      where: { email },
      update: {},
      create: { email, name: request.name ?? email.split('@')[0] },
    });
    await tx.signupRequest.updateMany({
      where: { email, approvedAt: null },
      data: { approvedAt: new Date() },
    });
    return true;
  });
