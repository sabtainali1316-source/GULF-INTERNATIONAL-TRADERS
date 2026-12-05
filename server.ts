import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type { LedgerState } from './src/types/ledger.ts';
import { migrateKarachiBillsInState } from './src/utils/cashLedgerSync.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRIMARY_DATA_DIR = path.resolve(__dirname, 'data');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), 'gulf-ledger-data');
const LEDGER_FILENAME = 'gulf-ledger.json';
const AUTH_FILENAME = 'gulf-auth.json';
let activeDataDir = PRIMARY_DATA_DIR;
let dataDirResolved = false;
let memoryLedgerCache: Record<string, unknown> | null = null;
let ledgerClearedInMemory = false;
const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PROOF_BASE64_CHARS = Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 128;
const PROOF_ID_PATTERN = /^proof_[a-f0-9]{32}\.(jpg|png|webp|gif)$/;
const PROOF_MIME_BY_EXT: Record<string, 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface StoredAuth {
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface LoginAttemptBucket {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, LoginAttemptBucket>();

function canWriteDirectory(dir: string): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const probe = path.join(
      dir,
      `.write-probe.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
    );
    fs.writeFileSync(probe, 'ok', 'utf-8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function getWritableDataDir(): string {
  if (!dataDirResolved) {
    if (canWriteDirectory(PRIMARY_DATA_DIR)) {
      activeDataDir = PRIMARY_DATA_DIR;
    } else {
      activeDataDir = FALLBACK_DATA_DIR;
      if (!fs.existsSync(FALLBACK_DATA_DIR)) {
        try {
          fs.mkdirSync(FALLBACK_DATA_DIR, { recursive: true });
        } catch {
          // Handled per-write via in-memory fallback
        }
      }
      console.warn(
        `Primary data directory (${PRIMARY_DATA_DIR}) is not writable; using fallback directory (${FALLBACK_DATA_DIR}).`
      );
    }
    dataDirResolved = true;
  }
  return activeDataDir;
}

function writeFileAtomic(targetFile: string, content: string | Buffer): void {
  const dir = path.dirname(targetFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tempFile = `${targetFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    if (typeof content === 'string') {
      fs.writeFileSync(tempFile, content, 'utf-8');
    } else {
      fs.writeFileSync(tempFile, content);
    }
    try {
      fs.renameSync(tempFile, targetFile);
    } catch (renameErr) {
      // Some container overlays disallow renaming across layers; fall back to direct write
      if (typeof content === 'string') {
        fs.writeFileSync(targetFile, content, 'utf-8');
      } else {
        fs.writeFileSync(targetFile, content);
      }
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // Ignore temp cleanup errors
      }
      void renameErr;
    }
  } catch (err) {
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // Ignore temp cleanup errors
    }
    throw err;
  }
}

function readAuthFile(): StoredAuth | null {
  const candidates =
    activeDataDir === FALLBACK_DATA_DIR
      ? [path.join(FALLBACK_DATA_DIR, AUTH_FILENAME), path.join(PRIMARY_DATA_DIR, AUTH_FILENAME)]
      : [path.join(PRIMARY_DATA_DIR, AUTH_FILENAME), path.join(FALLBACK_DATA_DIR, AUTH_FILENAME)];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw) as Partial<StoredAuth>;
      if (typeof parsed.passwordHash === 'string' && parsed.passwordHash.includes(':')) {
        return parsed as StoredAuth;
      }
    } catch {
      continue;
    }
  }
  return null;
}

function writeAuthFile(record: StoredAuth): void {
  const serialized = JSON.stringify(record, null, 2);
  const dir = getWritableDataDir();
  try {
    writeFileAtomic(path.join(dir, AUTH_FILENAME), serialized);
  } catch (err) {
    if (dir !== FALLBACK_DATA_DIR) {
      activeDataDir = FALLBACK_DATA_DIR;
      writeFileAtomic(path.join(FALLBACK_DATA_DIR, AUTH_FILENAME), serialized);
      return;
    }
    throw err;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptPassword(password: string, storedHash: string): boolean {
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function verifyEnvPassword(password: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function getAuthMode(): { configured: boolean; mode: 'env' | 'claimed' | 'unclaimed' } {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    return { configured: true, mode: 'env' };
  }
  const stored = readAuthFile();
  if (stored) {
    return { configured: true, mode: 'claimed' };
  }
  return { configured: false, mode: 'unclaimed' };
}

function signSessionToken(): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: 'admin', exp }), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub?: string;
      exp?: number;
    };
    return decoded.sub === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = loginAttempts.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > 12;
}

function readLedgerFile(): Record<string, unknown> | null {
  if (ledgerClearedInMemory) {
    return null;
  }
  const dir = getWritableDataDir();
  const candidates =
    dir === FALLBACK_DATA_DIR
      ? [path.join(FALLBACK_DATA_DIR, LEDGER_FILENAME), path.join(PRIMARY_DATA_DIR, LEDGER_FILENAME)]
      : [path.join(PRIMARY_DATA_DIR, LEDGER_FILENAME), path.join(FALLBACK_DATA_DIR, LEDGER_FILENAME)];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      memoryLedgerCache = parsed;
      return parsed;
    } catch (err) {
      console.error(`Failed to read ledger file (${filePath}):`, err);
    }
  }
  return memoryLedgerCache;
}

function writeLedgerFile(payload: Record<string, unknown>): 'disk' | 'tmp' | 'memory' {
  ledgerClearedInMemory = false;
  memoryLedgerCache = payload;
  const serialized = JSON.stringify(payload, null, 2);
  const dir = getWritableDataDir();
  try {
    writeFileAtomic(path.join(dir, LEDGER_FILENAME), serialized);
    return dir === PRIMARY_DATA_DIR ? 'disk' : 'tmp';
  } catch (primaryErr) {
    console.error(`Failed to save ledger in ${dir}:`, primaryErr);
    if (dir !== FALLBACK_DATA_DIR) {
      try {
        activeDataDir = FALLBACK_DATA_DIR;
        writeFileAtomic(path.join(FALLBACK_DATA_DIR, LEDGER_FILENAME), serialized);
        return 'tmp';
      } catch (fallbackErr) {
        console.error(`Failed to save ledger in fallback ${FALLBACK_DATA_DIR}:`, fallbackErr);
      }
    }
    return 'memory';
  }
}

function getActiveProofsDir(): string {
  return path.join(getWritableDataDir(), 'proofs');
}

function ensureProofsDir(): string {
  const dir = getActiveProofsDir();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  } catch (err) {
    if (activeDataDir !== FALLBACK_DATA_DIR) {
      activeDataDir = FALLBACK_DATA_DIR;
      const fallbackProofs = path.join(FALLBACK_DATA_DIR, 'proofs');
      if (!fs.existsSync(fallbackProofs)) {
        fs.mkdirSync(fallbackProofs, { recursive: true });
      }
      return fallbackProofs;
    }
    throw err;
  }
}

function detectImageFormatFromBuffer(buf: Buffer): {
  ext: 'jpg' | 'png' | 'webp' | 'gif';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
} | null {
  if (buf.byteLength < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { ext: 'gif', mimeType: 'image/gif' };
  }
  return null;
}

function resolveConfinedProofPathInDir(
  baseDir: string,
  rawId: string
): { id: string; fullPath: string; mimeType: string } | null {
  const id = (rawId || '').trim();
  if (!PROOF_ID_PATTERN.test(id)) return null;
  const ext = id.split('.').pop() || '';
  const mimeType = PROOF_MIME_BY_EXT[ext];
  if (!mimeType) return null;
  const resolvedBase = path.resolve(baseDir);
  const fullPath = path.resolve(resolvedBase, id);
  if (!fullPath.startsWith(`${resolvedBase}${path.sep}`)) return null;
  return { id, fullPath, mimeType };
}

function resolveConfinedProofPath(
  rawId: string,
  forRead = false
): { id: string; fullPath: string; mimeType: string } | null {
  const activeDir = getActiveProofsDir();
  const activeResolved = resolveConfinedProofPathInDir(activeDir, rawId);
  if (!activeResolved) return null;
  if (!forRead || fs.existsSync(activeResolved.fullPath)) {
    return activeResolved;
  }
  const alternateBase =
    activeDataDir === FALLBACK_DATA_DIR
      ? path.join(PRIMARY_DATA_DIR, 'proofs')
      : path.join(FALLBACK_DATA_DIR, 'proofs');
  const altResolved = resolveConfinedProofPathInDir(alternateBase, rawId);
  if (altResolved && fs.existsSync(altResolved.fullPath)) {
    return altResolved;
  }
  return activeResolved;
}

function sanitizeProofDisplayName(rawName: unknown, ext: string): string {
  if (typeof rawName !== 'string') return `receipt.${ext}`;
  const base = path.basename(rawName).replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '').trim();
  if (!base) return `receipt.${ext}`;
  return base.slice(0, 120);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const httpErr = err as { status?: number; type?: string; message?: string } | undefined;
    if (httpErr?.type === 'entity.too.large' || httpErr?.status === 413) {
      res.status(413).json({ error: 'Ledger payload exceeds maximum server size (25 MB).' });
      return;
    }
    if (httpErr?.status === 400 && httpErr?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON payload sent to server.' });
      return;
    }
    next(err);
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/status', (req, res) => {
    const status = getAuthMode();
    const token = extractBearer(req);
    const authenticated = status.configured && verifySessionToken(token);
    res.json({
      configured: status.configured,
      mode: status.mode,
      authenticated,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const status = getAuthMode();
    if (status.configured) {
      res.status(409).json({ error: 'Admin password is already configured' });
      return;
    }
    const { password } = (req.body || {}) as { password?: unknown };
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters' });
      return;
    }
    const now = new Date().toISOString();
    writeAuthFile({
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    });
    const token = signSessionToken();
    res.json({ token, mode: 'claimed' });
  });

  app.post('/api/auth/login', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }
    const status = getAuthMode();
    if (!status.configured) {
      res.status(409).json({ error: 'Admin password is not configured yet' });
      return;
    }
    const { password } = (req.body || {}) as { password?: unknown };
    if (typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Password is required' });
      return;
    }

    let valid = false;
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (envPass) {
      valid = verifyEnvPassword(password, envPass);
    } else {
      const stored = readAuthFile();
      valid = stored ? verifyScryptPassword(password, stored.passwordHash) : false;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect password' });
      return;
    }

    loginAttempts.delete(clientIp);
    const token = signSessionToken();
    res.json({ token, mode: status.mode });
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const status = getAuthMode();
    if (status.mode === 'env') {
      res.status(403).json({
        error: 'Password is managed via ADMIN_PASSWORD environment variable',
      });
      return;
    }
    const { currentPassword, newPassword } = (req.body || {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.length < 6 ||
      newPassword.length > 128
    ) {
      res.status(400).json({
        error: 'New password must be between 6 and 128 characters',
      });
      return;
    }
    const stored = readAuthFile();
    if (!stored || !verifyScryptPassword(currentPassword, stored.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }
    writeAuthFile({
      passwordHash: hashPassword(newPassword),
      createdAt: stored.createdAt,
      updatedAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  });

  app.get('/api/ledger', requireAuth, (_req, res) => {
    const raw = readLedgerFile();
    if (
      raw &&
      Array.isArray(raw.parties) &&
      Array.isArray(raw.sales) &&
      Array.isArray(raw.payments) &&
      Array.isArray(raw.varieties)
    ) {
      try {
        const migrated = migrateKarachiBillsInState(raw as unknown as LedgerState);
        if (migrated.changed) {
          const persisted = {
            ...migrated.state,
            updatedAt: new Date().toISOString(),
          };
          try {
            writeLedgerFile(persisted as unknown as Record<string, unknown>);
          } catch (err) {
            console.error('Failed to persist Karachi bill migration:', err);
          }
          res.json({ data: persisted });
          return;
        }
      } catch (err) {
        console.error('Skipping Karachi bill migration on load due to error:', err);
      }
    }
    res.json({ data: raw });
  });

  const handleSaveLedger = (req: Request, res: Response): void => {
    const body = req.body as Record<string, unknown> | undefined;
    if (
      !body ||
      typeof body !== 'object' ||
      !Array.isArray(body.parties) ||
      !Array.isArray(body.sales)
    ) {
      res.status(400).json({ error: 'Invalid ledger payload shape' });
      return;
    }
    try {
      let baseState: unknown = body;
      if (Array.isArray(body.payments) && Array.isArray(body.varieties)) {
        try {
          baseState = migrateKarachiBillsInState(body as unknown as LedgerState).state;
        } catch (migrationErr) {
          console.error('Skipping Karachi bill migration during save:', migrationErr);
          baseState = body;
        }
      }
      const updated = {
        ...(baseState as Record<string, unknown>),
        updatedAt: new Date().toISOString(),
      };
      const storage = writeLedgerFile(updated);
      res.json({ ok: true, updatedAt: updated.updatedAt, storage });
    } catch (err) {
      console.error('Failed to save ledger:', err);
      res.status(500).json({ error: 'Unable to save ledger data to server' });
    }
  };

  app.put('/api/ledger', requireAuth, handleSaveLedger);
  app.post('/api/ledger', requireAuth, handleSaveLedger);

  app.delete('/api/ledger', requireAuth, (_req, res) => {
    memoryLedgerCache = null;
    ledgerClearedInMemory = true;
    const files = [
      path.join(PRIMARY_DATA_DIR, LEDGER_FILENAME),
      path.join(FALLBACK_DATA_DIR, LEDGER_FILENAME),
    ];
    for (const filePath of files) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (err) {
        console.warn(`Could not remove ledger file (${filePath}):`, err);
      }
    }
    res.json({ ok: true });
  });

  /* ==================== PAYMENT & DEPOSIT PROOF IMAGES ==================== */
  app.post('/api/proofs', requireAuth, (req, res) => {
    const body = (req.body || {}) as { fileName?: unknown; base64Data?: unknown };
    if (typeof body.base64Data !== 'string' || !body.base64Data.trim()) {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }

    let rawBase64 = body.base64Data.trim();
    if (rawBase64.startsWith('data:')) {
      const prefixMatch = rawBase64.match(
        /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i
      );
      if (!prefixMatch) {
        res.status(400).json({ error: 'Only JPEG, PNG, WebP, or GIF images are allowed.' });
        return;
      }
      rawBase64 = prefixMatch[2];
    }

    const compactBase64 = rawBase64.replace(/\s+/g, '');
    if (compactBase64.length === 0 || compactBase64.length > MAX_PROOF_BASE64_CHARS) {
      res.status(413).json({ error: 'Proof image must be under 5 MB.' });
      return;
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compactBase64) || compactBase64.length % 4 !== 0) {
      res.status(400).json({ error: 'Invalid base64 image payload.' });
      return;
    }

    const buffer = Buffer.from(compactBase64, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_PROOF_BYTES) {
      res.status(413).json({ error: 'Proof image must be under 5 MB.' });
      return;
    }

    const detected = detectImageFormatFromBuffer(buffer);
    if (!detected) {
      res.status(400).json({
        error: 'Unsupported image format. Please upload a valid JPEG, PNG, WebP, or GIF photo.',
      });
      return;
    }

    const id = `proof_${crypto.randomBytes(16).toString('hex')}.${detected.ext}`;

    try {
      const proofsDir = ensureProofsDir();
      const resolved = resolveConfinedProofPathInDir(proofsDir, id);
      if (!resolved) {
        res.status(500).json({ error: 'Unable to allocate proof storage path.' });
        return;
      }
      writeFileAtomic(resolved.fullPath, buffer);

      res.status(201).json({
        proof: {
          id: resolved.id,
          name: sanitizeProofDisplayName(body.fileName, detected.ext),
          mimeType: detected.mimeType,
          size: buffer.byteLength,
          uploadedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.error('Failed to save proof image:', err);
      res.status(500).json({ error: 'Unable to save proof image to server.' });
    }
  });

  app.get('/api/proofs/:proofId', requireAuth, (req, res) => {
    const resolved = resolveConfinedProofPath(String(req.params.proofId || ''), true);
    if (!resolved) {
      res.status(400).json({ error: 'Invalid proof attachment ID.' });
      return;
    }
    try {
      if (!fs.existsSync(resolved.fullPath)) {
        res.status(404).json({ error: 'Proof image not found.' });
        return;
      }
      const data = fs.readFileSync(resolved.fullPath);
      res.setHeader('Content-Type', resolved.mimeType);
      res.setHeader('Content-Length', String(data.byteLength));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `inline; filename="${resolved.id}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(data);
    } catch (err) {
      console.error('Failed to read proof image:', err);
      res.status(500).json({ error: 'Unable to load proof image.' });
    }
  });

  app.delete('/api/proofs/:proofId', requireAuth, (req, res) => {
    const resolved = resolveConfinedProofPath(String(req.params.proofId || ''), true);
    if (!resolved) {
      res.status(400).json({ error: 'Invalid proof attachment ID.' });
      return;
    }
    try {
      if (fs.existsSync(resolved.fullPath)) {
        fs.unlinkSync(resolved.fullPath);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Failed to delete proof image:', err);
      res.status(500).json({ error: 'Unable to delete proof image.' });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isProduction =
    (process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start') &&
    fs.existsSync(path.join(distDir, 'index.html'));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Gulf International Traders ledger server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
