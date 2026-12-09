export function getMessage(): string {
  return 'local module works';
}

export default async function handler(req: any, res: any) {
  res.status(200).json({ ok: true, message: getMessage() });
}
