import { type Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { type NextApiResponse } from 'next';
import { env } from '~/env';
import { db } from '~/server/db';
import { sendPushNotificationToUsers } from '~/server/api/services/notificationService';
import { parseSignupSubscription } from '~/types/notifications';

const deviceMaxAge = 7 * 24 * 60 * 60;
export const sessionMaxAge = 30 * 24 * 60 * 60;
const secure = () => env.NEXTAUTH_URL.startsWith('https://') || Boolean(process.env.VERCEL);
const deviceCookie = () => secure() ? '__Host-splitpro.signup' : 'splitpro.signup';
const sessionCookie = () => secure() ? '__Secure-next-auth.session-token' : 'next-auth.session-token';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');

const setCookie = (res: NextApiResponse, name: string, token: string, maxAge: number) => {
  const previous = res.getHeader('Set-Cookie');
  const cookies = Array.isArray(previous) ? previous : previous ? [String(previous)] : [];
  const attributes = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure() ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', [...cookies, `${name}=${token}; ${attributes}`]);
};

export const getSignupDeviceHash = (cookies: Partial<Record<string, string>>) => {
  if (!env.INVITE_ONLY || !env.SIGNUP_APPROVAL_OWNER_ID) {
    return null;
  }
  const token = cookies[deviceCookie()];
  return token && /^[\w-]{43}$/.test(token) ? hash(token) : null;
};

export const startSignupDevice = async (res: NextApiResponse, email: string) => {
  const token = randomToken();
  const now = new Date();
  await db.$transaction([
    db.signupDevice.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.signupDevice.create({
      data: { tokenHash: hash(token), email, expiresAt: new Date(now.getTime() + deviceMaxAge * 1_000) },
    }),
  ]);
  setCookie(res, deviceCookie(), token, deviceMaxAge);
};

export const submitSignupDevice = async (tokenHash: string) => {
  const device = await db.signupDevice.findFirst({
    where: { tokenHash, expiresAt: { gt: new Date() } },
    select: { email: true },
  });
  if (!device) {
    return false;
  }
  const { count } = await db.signupRequest.updateMany({
    where: { email: device.email, submittedAt: null, approvedAt: null },
    data: { submittedAt: new Date() },
  });
  if (count && env.SIGNUP_APPROVAL_OWNER_ID) {
    await sendPushNotificationToUsers([Number(env.SIGNUP_APPROVAL_OWNER_ID)], {
      title: 'SplitPro signup request',
      message: 'A new account is awaiting your approval.',
      data: { url: '/account#signup-requests' },
    }).catch(console.error);
  }
  return true;
};

export const getSignupDevice = (tokenHash: string) =>
  db.signupDevice.findFirst({
    where: { tokenHash, expiresAt: { gt: new Date() } },
    select: { subscription: true, request: { select: { approvedAt: true, submittedAt: true } } },
  });

export const registerSignupSubscription = async (
  tx: Prisma.TransactionClient,
  userId: number,
  serialized: string,
) => {
  const subscription = parseSignupSubscription(serialized);
  if (subscription) {
    await tx.pushNotification.upsert({
      where: { userId_endpoint: { userId, endpoint: subscription.endpoint } },
      create: { userId, endpoint: subscription.endpoint, subscription: serialized },
      update: { subscription: serialized },
    });
  }
};

export const activateSignupDevice = async (tokenHash: string, res: NextApiResponse) => {
  const token = randomToken();
  const activated = await db.$transaction(async (tx) => {
    const device = await tx.signupDevice.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      include: { request: true },
    });
    if (!device?.request.approvedAt || !device.request.googleSubject) {
      return false;
    }
    const user = await tx.user.findUnique({
      where: { email: device.email },
      select: { id: true, deletedAt: true },
    });
    if (!user || user.deletedAt) {
      return false;
    }
    const { count } = await tx.signupDevice.deleteMany({ where: { tokenHash } });
    if (0 === count) {
      return false;
    }

    const account = await tx.account.findUnique({
      where: {
        provider_providerAccountId: {
          provider: 'google',
          providerAccountId: device.request.googleSubject,
        },
      },
      select: { userId: true },
    });
    if (account?.userId !== user.id) {
      throw new Error('Signup Google account no longer matches the approved user');
    }

    if (device.subscription) {
      await registerSignupSubscription(tx, user.id, device.subscription);
    }
    await tx.session.create({
      data: {
        userId: user.id,
        sessionToken: token,
        expires: new Date(Date.now() + sessionMaxAge * 1_000),
      },
    });
    return true;
  });
  if (activated) {
    setCookie(res, sessionCookie(), token, sessionMaxAge);
    setCookie(res, deviceCookie(), '', 0);
  }
  return activated;
};
