import authHandler from './auth';
import webhooksHandler from './webhooks';
import dataHandler from './data';

export default async function handler(req: any, res: any) {
  const url = new URL(req.url || '', `http://localhost`);
  const path = url.pathname;

  if (path.startsWith('/api/auth')) {
    return authHandler(req, res);
  }
  if (path.startsWith('/api/webhooks')) {
    return webhooksHandler(req, res);
  }
  if (path.startsWith('/api/data')) {
    return dataHandler(req, res);
  }

  res.status(404).json({ error: 'Not found' });
}
