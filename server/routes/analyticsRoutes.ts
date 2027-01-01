import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { STATE_FILE } from '../config/env.ts';
import { getAnalyticsSummary, recordFunnelEvent, saveContactInquiry } from '../services/analyticsStore.ts';

export const analyticsRouter = express.Router();

const USERS_FILE = path.join(path.dirname(STATE_FILE), 'app_users.json');

const EventSchema = z.object({
  event: z.enum([
    'homepage_visit',
    'page_view',
    'signup_started',
    'signup_completed',
    'first_video_submitted',
    'analysis_completed',
    'first_clip_generated',
    'clip_downloaded',
    'share_clicked',
  ]),
  path: z.string().trim().max(160).optional().default('/'),
  sessionId: z.string().trim().max(100).optional(),
  userId: z.string().trim().max(80).optional(),
  referrer: z.string().trim().max(180).optional(),
});

const ContactSchema = z.object({
  name: z.string().trim().min(1, 'Please enter your name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  message: z.string().trim().min(5, 'Please share a short message.').max(3000),
});

const buckets = new Map<string, { count: number; resetAt: number }>();

function rateAllow(req: express.Request, scope: string, max: number, windowMs = 15 * 60 * 1000): boolean {
  const ip = String(req.header('x-forwarded-for') || req.ip || 'local').split(',')[0].trim();
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (b.count >= max) return false;
  b.count += 1;
  return true;
}

function hashSession(raw?: string): string {
  if (!raw) return 'anon';
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function countRegisteredUsers(): number {
  try {
    if (!fs.existsSync(USERS_FILE)) return 0;
    const list = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) as unknown;
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
}

analyticsRouter.post('/event', (req, res) => {
  if (!rateAllow(req, 'event', 180)) {
    return res.status(429).json({ error: 'Rate limit exceeded.' });
  }
  const parsed = EventSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid analytics event payload.' });
  }
  recordFunnelEvent({
    event: parsed.data.event,
    path: parsed.data.path,
    sessionHash: hashSession(parsed.data.sessionId),
    userId: parsed.data.userId,
    referrer: parsed.data.referrer,
  });
  res.status(202).json({ ok: true });
});

analyticsRouter.post('/contact', (req, res) => {
  if (!rateAllow(req, 'contact', 10)) {
    return res.status(429).json({ error: 'Too many messages sent. Please wait a few minutes.' });
  }
  const parsed = ContactSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact form data.' });
  }
  const saved = saveContactInquiry(parsed.data);
  res.status(201).json({ ok: true, id: saved.id, createdAt: saved.createdAt });
});

analyticsRouter.get('/summary', (req, res) => {
  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (adminEmails.length > 0) {
    const reqEmail = String(req.header('x-admin-email') || '').trim().toLowerCase();
    if (!reqEmail || !adminEmails.includes(reqEmail)) {
      return res.status(403).json({
        error: 'Access restricted. Sign in with an email listed in ADMIN_EMAILS on the server.',
      });
    }
  }
  res.json(getAnalyticsSummary(countRegisteredUsers()));
});
