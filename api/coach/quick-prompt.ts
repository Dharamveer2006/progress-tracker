import { parseVercelBody, runCoachQuickPrompt } from '../_lib/coachHandler.ts';

interface VercelLikeReq {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
}

interface VercelLikeRes {
  status: (code: number) => VercelLikeRes;
  json: (payload: Record<string, unknown>) => void;
  setHeader: (name: string, value: string) => void;
  end: () => void;
}

export default async function handler(req: VercelLikeReq, res: VercelLikeRes) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const body = await parseVercelBody(req);
  const result = await runCoachQuickPrompt(body);
  res.status(result.status).json(result.json);
}
