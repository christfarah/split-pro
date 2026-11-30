import { type NextApiHandler } from 'next';
import { z } from 'zod';
import { env } from '~/env';
import { db } from '~/server/db';
import {
  activateSignupDevice,
  getSignupDevice,
  getSignupDeviceHash,
  submitSignupDevice,
} from '~/server/signupDevice';
import { signupPushSubscriptionSchema } from '~/types/notifications';

const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }),
  z.object({ action: z.literal('submit') }),
  z.object({ action: z.literal('activate') }),
  z.object({ action: z.literal('subscribe'), subscription: signupPushSubscriptionSchema }),
]);

const handler: NextApiHandler = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/json'
      || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    return res.status(403).end();
  }
  const action = input.safeParse(req.body);
  if (!action.success) {
    return res.status(400).end();
  }
  const tokenHash = getSignupDeviceHash(req.cookies);
  const device = tokenHash ? await getSignupDevice(tokenHash) : null;
  if (!tokenHash || !device) {
    return res.status(401).end();
  }

  switch (action.data.action) {
    case 'activate':
      if (!(await activateSignupDevice(tokenHash, res))) {
        return res.status(409).end();
      }
      return res.json({ status: 'active' });
    case 'subscribe': {
      if (!env.WEB_PUSH_PUBLIC_KEY || !env.WEB_PUSH_PRIVATE_KEY || !env.WEB_PUSH_EMAIL) {
        return res.status(503).end();
      }
      const { count } = await db.signupDevice.updateMany({
        where: { tokenHash, expiresAt: { gt: new Date() } },
        data: { subscription: JSON.stringify(action.data.subscription) },
      });
      return count ? res.json({ subscribed: true }) : res.status(401).end();
    }
    case 'submit':
      if (!(await submitSignupDevice(tokenHash))) {
        return res.status(401).end();
      }
      return res.json({ status: 'waiting' });
    case 'status':
      return res.json({
        status: device.request.approvedAt ? 'approved' : device.request.submittedAt ? 'waiting' : 'setup',
      });
  }
};

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default handler;
