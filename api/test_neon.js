import { neon } from '@neondatabase/serverless';
module.exports = async (req, res) => {
  try {
    const sql = neon(process.env.DATABASE_URL || '');
    res.status(200).json({ ok: true, message: 'neon import works' });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
};
