import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const OAUTH_SESSION_COOKIE = 'oauth_session';
export const OAUTH_STATE_NONCE_COOKIE = 'oauth_state_nonce';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface InstagramLinkedAccount {
  igUserId: string;
  username: string;
  name: string;
  profilePictureUrl?: string;
  pageId: string;
  pageName: string;
  pageAccessToken: string;
}

export interface InstagramOAuthSession {
  userAccessToken: string;
  accounts: InstagramLinkedAccount[];
  connectedAt: string;
  expiresAt: number;
}

interface PendingStateEntry {
  nonce: string;
  expiresAt: number;
}

const g = globalThis as unknown as {
  __fortOAuthPendingStates?: Map<string, PendingStateEntry>;
  __fortOAuthSessions?: Map<string, InstagramOAuthSession>;
};

const pendingStates: Map<string, PendingStateEntry> =
  g.__fortOAuthPendingStates ?? (g.__fortOAuthPendingStates = new Map());
const sessions: Map<string, InstagramOAuthSession> =
  g.__fortOAuthSessions ?? (g.__fortOAuthSessions = new Map());

export function getAppUrl(): string {
  const raw = (process.env['APP_URL'] || 'http://localhost:3000').trim();
  return raw.replace(/\/+$/, '');
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  try {
    const incoming = new URL(originHeader).origin;
    const allowed = new URL(getAppUrl()).origin;
    if (incoming === allowed) return true;
    if (
      process.env['NODE_ENV'] !== 'production' &&
      (incoming === 'http://localhost:3000' || incoming === 'http://127.0.0.1:3000')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  pendingStates.set(state, { nonce, expiresAt: now + STATE_TTL_MS });
  return { state, nonce };
}

export function verifyAndConsumeOAuthState(
  state: string | undefined,
  nonceCookie: string | undefined
): boolean {
  if (!state || !nonceCookie) return false;
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!entry || entry.expiresAt <= Date.now()) return false;
  const a = Buffer.from(entry.nonce);
  const b = Buffer.from(nonceCookie);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function setOAuthStateCookie(res: Response, nonce: string): void {
  res.cookie(OAUTH_STATE_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: STATE_TTL_MS,
  });
}

export function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_NONCE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
  });
}

export function createSession(
  data: Omit<InstagramOAuthSession, 'expiresAt'>
): string {
  const now = Date.now();
  for (const [k, v] of sessions) {
    if (v.expiresAt <= now) sessions.delete(k);
  }
  const sessionId = crypto.randomBytes(32).toString('base64url');
  sessions.set(sessionId, {
    ...data,
    expiresAt: now + SESSION_TTL_MS,
  });
  return sessionId;
}

export function getSessionFromRequest(req: Request): {
  sessionId: string;
  session: InstagramOAuthSession;
} | null {
  const sessionId =
    typeof req.cookies?.[OAUTH_SESSION_COOKIE] === 'string'
      ? req.cookies[OAUTH_SESSION_COOKIE]
      : undefined;
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return { sessionId, session };
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function setOAuthSessionCookie(res: Response, sessionId: string): void {
  res.cookie(OAUTH_SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearOAuthSessionCookie(res: Response): void {
  res.clearCookie(OAUTH_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
}

export function renderOAuthCallbackHtml(result: {
  ok: boolean;
  error?: string;
  accountsCount?: number;
}): string {
  const targetOrigin = new URL(getAppUrl()).origin;
  const payload = JSON.stringify({
    type: result.ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    provider: 'instagram',
    error: result.error || undefined,
    accountsCount: result.accountsCount ?? 0,
  }).replace(/</g, '\\u003c');

  const safeTitle = result.ok
    ? 'Instagram conectado com sucesso'
    : 'Não foi possível concluir a conexão';
  const safeDesc = result.ok
    ? 'Esta janela será fechada automaticamente.'
    : (result.error || 'Tente novamente no painel FortMídia.').replace(/[<>&"]/g, '');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0A0A0A; color: #F5F5F7; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
    .card { max-width: 420px; border: 1px solid rgba(255,255,255,0.12); background: #141418; border-radius: 14px; padding: 24px; }
    h1 { font-size: 17px; margin: 0 0 8px; color: ${result.ok ? '#34d399' : '#f87171'}; }
    p { font-size: 13px; color: #a1a1aa; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safeDesc}</p>
  </div>
  <script>
    (function () {
      var msg = ${payload};
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(msg, ${JSON.stringify(targetOrigin)});
        } catch (e) {}
      }
      setTimeout(function () { window.close(); }, ${result.ok ? 400 : 2500});
    })();
  </script>
</body>
</html>`;
}
