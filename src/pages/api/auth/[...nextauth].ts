import { type NextApiHandler } from 'next';
import NextAuth from 'next-auth';

import { authOptionsForRequest } from '~/server/auth';

const handler: NextApiHandler = (req, res) => NextAuth(req, res, authOptionsForRequest(res));

export default handler;
