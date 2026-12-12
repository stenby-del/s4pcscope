import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../src/shared/defaults';
import { fsGetDoc, getFirebaseServerConfig } from './firestoreRest';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  idToken: string;
  role?: 'admin' | 'consultant';
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

function getAdminAuth() {
  const cfg = getFirebaseServerConfig();
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: cfg.projectId });
  return getAuth(app);
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({ error: 'Empty Firebase ID token.' });
      return;
    }

    // verifyIdToken(token) validates the JWT signature against Google public keys (no IAM required).
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({
        error: 'Email verification is required before using protected workbench endpoints.',
      });
      return;
    }

    req.authUser = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName: decoded.name ?? decoded.email ?? 'Consultant',
      emailVerified: Boolean(decoded.email_verified),
      idToken,
    };

    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid authentication token';
    res.status(401).json({ error: `Authentication failed: ${message}` });
  }
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const { uid, email, emailVerified, idToken } = req.authUser;
    if (emailVerified && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      req.authUser.role = 'admin';
      next();
      return;
    }

    const profile = await fsGetDoc<{ role?: string }>('users', uid, idToken);
    if (profile?.role === 'admin') {
      req.authUser.role = 'admin';
      next();
      return;
    }

    res.status(403).json({ error: 'Administrator privileges are required for this endpoint.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authorization check failed';
    res.status(403).json({ error: `Admin verification failed: ${message}` });
  }
}
