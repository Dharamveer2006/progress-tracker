interface VercelLikeReq {
  method?: string;
}

interface VercelLikeRes {
  status: (code: number) => VercelLikeRes;
  json: (payload: Record<string, unknown>) => void;
  setHeader: (name: string, value: string) => void;
}

export default function handler(req: VercelLikeReq, res: VercelLikeRes) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  res.status(200).json({
    ok: true,
    service: 'progress-tracker-api',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
