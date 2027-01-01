import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { STATE_FILE } from '../config/env.ts';
import { recordFunnelEvent } from '../services/analyticsStore.ts';

const USERS_FILE = path.join(path.dirname(STATE_FILE), 'app_users.json');
const COOKIE_NAME = 'aiclip_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// In-memory random fallback avoids hardcoded signing keys; set AUTH_SESSION_SECRET in prod for restart persistence.
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface StoredUser {
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicAppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  emailVerified: boolean;
  provider: 'studio';
}

const RegisterSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(180),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters long.')
    .max(128, 'Password is too long.'),
});

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(180),
  password: z.string().min(1, 'Enter your password.').max(128),
});

function readUsers(): StoredUser[] {
  try {
    if (!fs.existsSync(USERS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredUser[]): void {
  const dir = path.dirname(USERS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2), 'utf8');
  fs.renameSync(tmp, USERS_FILE);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(uid: string): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): { uid: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!data.uid || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return { uid: data.uid };
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser): PublicAppUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: null,
    emailVerified: true,
    provider: 'studio',
  };
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    partitioned: true,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

function isTrustedOrigin(req: express.Request): boolean {
  if (req.header('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = req.header('origin');
  if (!origin) return true; // Non-browser clients / same-origin curl tests
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const fwdHost = String(req.header('x-forwarded-host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.header('host') || '').trim().toLowerCase();
    return Boolean(
      (fwdHost && originHost === fwdHost) || (host && originHost === host)
    );
  } catch {
    return false;
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: express.Request, scope: string, maxAttempts = 25): boolean {
  const ip = String(req.header('x-forwarded-for') || req.ip || 'local')
    .split(',')[0]
    .trim();
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (bucket.count >= maxAttempts) return false;
  bucket.count += 1;
  return true;
}

function extractToken(req: express.Request): string | undefined {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = (req as express.Request & { cookies?: Record<string, string> }).cookies;
  return cookies?.[COOKIE_NAME];
}

export const appAuthRouter = express.Router();

appAuthRouter.post('/register', (req, res) => {
  if (!isTrustedOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin request blocked.' });
    return;
  }
  if (!checkRateLimit(req, 'register')) {
    res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes.' });
    return;
  }
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }
  const users = readUsers();
  if (users.some((u) => u.email === parsed.data.email)) {
    res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });
    return;
  }
  const newUser: StoredUser = {
    uid: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    email: parsed.data.email,
    displayName: parsed.data.name,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: new Date().toISOString(),
  };
  users.push(newUser);
  writeUsers(users);
  recordFunnelEvent({ event: 'signup_completed', path: '/signup', userId: newUser.uid });

  const token = signSessionToken(newUser.uid);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.status(201).json({ user: toPublicUser(newUser), token });
});

appAuthRouter.post('/login', (req, res) => {
  if (!isTrustedOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin request blocked.' });
    return;
  }
  if (!checkRateLimit(req, 'login')) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
    return;
  }
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login credentials.' });
    return;
  }
  const users = readUsers();
  const user = users.find((u) => u.email === parsed.data.email);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }
  const token = signSessionToken(user.uid);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.json({ user: toPublicUser(user), token });
});

appAuthRouter.get('/me', (req, res) => {
  const token = extractToken(req);
  const verified = verifySessionToken(token);
  if (!verified) {
    res.json({ user: null });
    return;
  }
  const users = readUsers();
  const user = users.find((u) => u.uid === verified.uid);
  if (!user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: toPublicUser(user) });
});

appAuthRouter.post('/logout', (req, res) => {
  if (!isTrustedOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin request blocked.' });
    return;
  }
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
  res.json({ ok: true });
});
