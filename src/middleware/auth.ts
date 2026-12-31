import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'dharamveersharma8809@gmail.com'
)
  .trim()
  .toLowerCase();

export function isTokenAdmin(tokenUser?: DecodedIdToken): boolean {
  if (!tokenUser) return false;
  const email = (tokenUser.email || '').trim().toLowerCase();
  return Boolean(tokenUser.email_verified && email && email === ADMIN_EMAIL);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!isTokenAdmin(req.user)) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  next();
};
