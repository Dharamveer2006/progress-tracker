import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runCoachAnalyze,
  runCoachChat,
  runCoachQuickPrompt,
} from './api/_lib/coachHandler.ts';
import { isTokenAdmin, requireAdmin, requireAuth } from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import {
  createNamedBackup,
  deleteAllAccountData,
  deleteBackupById,
  getOrCreateUser,
  getUserDetailForAdmin,
  listAllUsersForAdmin,
  listBackupsForUser,
  loadFullUserData,
  replaceCoachMessages,
  rollbackSnapshotToBackup,
  saveUserSnapshotState,
} from './src/db/dataStore.ts';
import type { BackupTrigger } from './src/db/dataStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function resolveDbUser(req: AuthRequest) {
  const tokenUser = req.user!;
  const email = (tokenUser.email || '').trim().toLowerCase();
  const displayName =
    typeof tokenUser.name === 'string' && tokenUser.name.trim()
      ? tokenUser.name.trim()
      : email.split('@')[0] || 'Progress Tracker User';
  const photoUrl = typeof tokenUser.picture === 'string' ? tokenUser.picture : '';
  const emailVerified = Boolean(tokenUser.email_verified);
  const userRow = await getOrCreateUser({
    uid: tokenUser.uid,
    email,
    displayName,
    photoUrl,
    emailVerified,
  });
  return { userRow, emailVerified };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'progress-tracker-api',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Load user's full persisted state, backup history, and AI chat messages from PostgreSQL
  app.get('/api/data/state', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const data = await loadFullUserData(userRow.id, userRow.email, emailVerified);
      res.json({
        ...data,
        accountEmail: userRow.email,
      });
    } catch (error) {
      console.error('GET /api/data/state failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to load saved data.';
      res.status(500).json({ error: message });
    }
  });

  // Auto-sync live snapshot (optionally creating a rolling auto-backup checkpoint)
  app.put('/api/data/state', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await saveUserSnapshotState(userRow, body.snapshot ?? body, {
        autoBackup: body.autoBackup !== false,
        emailVerified,
      });
      res.json(result);
    } catch (error) {
      console.error('PUT /api/data/state failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to save progress.';
      res.status(500).json({ error: message });
    }
  });

  // List Gmail-linked backup history for rollback
  app.get('/api/data/backups', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const backups = await listBackupsForUser(userRow.id, userRow.email, emailVerified);
      res.json({ backups, accountEmail: userRow.email });
    } catch (error) {
      console.error('GET /api/data/backups failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to load backup history.';
      res.status(500).json({ error: message });
    }
  });

  // Create a versioned backup snapshot (manual, pre-reset, pre-import, etc.)
  app.post('/api/data/backups', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const label = typeof body.label === 'string' ? body.label : undefined;
      const trigger = typeof body.trigger === 'string' ? (body.trigger as BackupTrigger) : 'manual';
      const result = await createNamedBackup(userRow, body.snapshot, {
        label,
        trigger,
        emailVerified,
      });
      res.status(201).json(result);
    } catch (error) {
      console.error('POST /api/data/backups failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to create backup.';
      res.status(500).json({ error: message });
    }
  });

  // Roll back active state to a chosen backup (automatically creates a pre-rollback safety backup)
  app.post('/api/data/backups/:id/restore', requireAuth, async (req: AuthRequest, res: Response) => {
    const backupId = Number(req.params.id);
    if (!Number.isInteger(backupId) || backupId <= 0) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const result = await rollbackSnapshotToBackup(userRow, backupId, emailVerified);
      if (!result.found) {
        res.status(404).json({ error: 'Backup version not found for this account.' });
        return;
      }
      res.json({
        snapshot: result.snapshot,
        restoredFrom: result.restoredFrom,
        backups: result.backups,
        safetyBackupCreated: result.safetyBackupCreated,
      });
    } catch (error) {
      console.error('POST /api/data/backups/:id/restore failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to roll back right now.';
      res.status(500).json({ error: message });
    }
  });

  // Delete a single historical backup version
  app.delete('/api/data/backups/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const backupId = Number(req.params.id);
    if (!Number.isInteger(backupId) || backupId <= 0) {
      res.status(400).json({ error: 'Invalid backup identifier.' });
      return;
    }
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const ok = await deleteBackupById(userRow, backupId, emailVerified);
      if (!ok) {
        res.status(404).json({ error: 'Backup version not found.' });
        return;
      }
      const backups = await listBackupsForUser(userRow.id, userRow.email, emailVerified);
      res.json({ ok: true, backups });
    } catch (error) {
      console.error('DELETE /api/data/backups/:id failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to delete backup.';
      res.status(500).json({ error: message });
    }
  });

  // Persist AI chat conversation history
  app.put('/api/data/coach', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      await replaceCoachMessages(userRow, body.messages, emailVerified);
      res.json({ ok: true });
    } catch (error) {
      console.error('PUT /api/data/coach failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to save AI chat history.';
      res.status(500).json({ error: message });
    }
  });

  // Delete all user-owned data (snapshot, backups, AI chat history)
  app.delete('/api/data/all', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { userRow, emailVerified } = await resolveDbUser(req);
      await deleteAllAccountData(userRow, emailVerified);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/data/all failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to delete cloud data.';
      res.status(500).json({ error: message });
    }
  });

  // Admin routes (strictly gated by verified Firebase ID token matching ADMIN_EMAIL)
  app.get('/api/admin/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ isAdmin: isTokenAdmin(req.user) });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const overview = await listAllUsersForAdmin();
      res.json(overview);
    } catch (error) {
      console.error('GET /api/admin/users failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to load user directory.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/admin/users/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    const targetUserId = Number(req.params.userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    try {
      const detail = await getUserDetailForAdmin(targetUserId);
      if (!detail) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json(detail);
    } catch (error) {
      console.error('GET /api/admin/users/:userId failed:', error);
      const message = error instanceof Error ? error.message : 'Unable to load user details.';
      res.status(500).json({ error: message });
    }
  });

  // AI Assistant routes
  app.post('/api/coach/chat', async (req: Request, res: Response) => {
    const result = await runCoachChat(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/coach/analyze', async (req: Request, res: Response) => {
    const result = await runCoachAnalyze(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/coach/quick-prompt', async (req: Request, res: Response) => {
    const result = await runCoachQuickPrompt(req.body);
    res.status(result.status).json(result.json);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Progress Tracker server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Progress Tracker server:', err);
  process.exit(1);
});
