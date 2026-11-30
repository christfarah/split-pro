import { z } from 'zod';

export const PushMessageSchema = z.object({
  title: z.string(),
  message: z.string(),
  data: z
    .object({
      url: z.string().optional(),
    })
    .optional(),
});

export type PushMessage = z.infer<typeof PushMessageSchema>;

export const PushSubscriptionSchema = z.object({
  endpoint: z.string().min(1),
  keys: z.object({
    auth: z.string(),
    p256dh: z.string(),
  }),
});

export const SubscriptionEndpointSchema = z.object({
  endpoint: z.string().min(1),
});

export const UploadResponseSchema = z.object({
  key: z.string(),
});

export const parsePushMessage = (value: unknown) => PushMessageSchema.safeParse(value);

export const parsePushMessageJson = (text: string) => {
  try {
    const value: unknown = JSON.parse(text);
    return parsePushMessage(value);
  } catch {
    return null;
  }
};

export const getNotificationUrl = (value: unknown): string => {
  if ('object' !== typeof value || null === value || !('url' in value)) {
    return '/';
  }

  return 'string' === typeof value.url ? value.url : '/';
};

// Preapproval subscriptions can only deliver through supported browser push services.
export const signupPushSubscriptionSchema = PushSubscriptionSchema.extend({
  endpoint: z.string().max(2048).url().refine((value) => {
    if (!URL.canParse(value)) {
      return false;
    }
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && (url.hostname.endsWith('.push.apple.com')
        || url.hostname === 'fcm.googleapis.com'
        || url.hostname === 'updates.push.services.mozilla.com');
  }),
  keys: z.object({
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  }),
});

export const parseSignupSubscription = (serialized: string) => {
  const result = signupPushSubscriptionSchema.safeParse(JSON.parse(serialized) as unknown);
  return result.success ? result.data : null;
};
