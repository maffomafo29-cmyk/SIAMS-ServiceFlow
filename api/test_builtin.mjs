import crypto from 'crypto';
export default async function handler(req, res) {
  const hash = crypto.createHash('sha256').update('test').digest('hex');
  res.status(200).json({ ok: true, hash });
}
