import { neon } from '@neondatabase/serverless';
export default async function handler(req: any, res: any) {
  try {
    const sql = neon(process.env.DATABASE_URL || '');
    res.status(200).json({ ok: true, message: 'auth with neon works' });
  } catch (e: any) {
    res.status(500).json({ ok: false, error: e.message });
  }
}
