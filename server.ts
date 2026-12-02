import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import {computeOrderPrice} from './src/shared/pricing.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const UPLOADS_DIR = path.resolve(process.cwd(), 'private_uploads');
const DATA_DIR = path.resolve(process.cwd(), 'private_data');
const LOGOS_DIR = path.resolve(DATA_DIR, 'logos');

fs.mkdirSync(UPLOADS_DIR, {recursive: true});
fs.mkdirSync(DATA_DIR, {recursive: true});
fs.mkdirSync(LOGOS_DIR, {recursive: true});

const FILE_SIGNING_SECRET =
  process.env.FILE_SIGNING_SECRET && process.env.FILE_SIGNING_SECRET.length >= 16
    ? process.env.FILE_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredFileMeta {
  fileId: string;
  shopId: string;
  originalName: string;
  safeDiskName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  orientation: 'portrait' | 'landscape' | 'unknown';
  createdAt: number;
  expiresAt: number;
}

interface AgentBridgeShopState {
  shopId: string;
  shopCode: string;
  agentSecretHash: string;
  printers: Array<{
    printerId: string;
    name: string;
    driverBrand: string;
    connectionType: string;
    isDefault: boolean;
    supportsColor: boolean;
    supportsDuplex: boolean;
    status: string;
    updatedAt: string;
  }>;
  jobs: Array<{
    jobId: string;
    orderId: string;
    orderNumber: string;
    printerName: string;
    copies: number;
    paperSize: string;
    colorMode: string;
    sides: string;
    fileId: string;
    fileToken: string;
    fileName: string;
    status: string;
    lastError?: string;
    updatedAt: string;
  }>;
  logs: Array<{timestamp: string; level: string; message: string}>;
  lastHeartbeatAt: string | null;
}

const fileRegistry = new Map<string, StoredFileMeta>();
const qrAnalytics = new Map<string, {totalScans: number; lastScanAt: string}>();
const agentBridge = new Map<string, AgentBridgeShopState>();
const rateLimitBuckets = new Map<string, {count: number; resetAt: number}>();

// Load persisted file metadata if available
const FILE_INDEX_PATH = path.join(DATA_DIR, 'file-index.json');
const QR_INDEX_PATH = path.join(DATA_DIR, 'qr-analytics.json');

try {
  if (fs.existsSync(FILE_INDEX_PATH)) {
    const raw = JSON.parse(fs.readFileSync(FILE_INDEX_PATH, 'utf8')) as StoredFileMeta[];
    for (const item of raw) {
      if (item.expiresAt > Date.now()) {
        fileRegistry.set(item.fileId, item);
      }
    }
  }
  if (fs.existsSync(QR_INDEX_PATH)) {
    const raw = JSON.parse(fs.readFileSync(QR_INDEX_PATH, 'utf8')) as Record<
      string,
      {totalScans: number; lastScanAt: string}
    >;
    for (const [k, v] of Object.entries(raw)) {
      qrAnalytics.set(k, v);
    }
  }
} catch {
  // Ignore corrupted index on boot
}

function persistFileIndex() {
  try {
    fs.writeFileSync(FILE_INDEX_PATH, JSON.stringify(Array.from(fileRegistry.values()), null, 2));
  } catch {
    // Non-fatal
  }
}

function persistQrAnalytics() {
  try {
    fs.writeFileSync(QR_INDEX_PATH, JSON.stringify(Object.fromEntries(qrAnalytics.entries()), null, 2));
  } catch {
    // Non-fatal
  }
}

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function signFileToken(fileId: string, shopId: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', FILE_SIGNING_SECRET)
    .update(`${fileId}:${shopId}:${expiresAt}`)
    .digest('hex');
}

function verifyFileToken(fileId: string, shopId: string, expiresAt: number, token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const expected = signFileToken(fileId, shopId, expiresAt);
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(token, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, {count: 1, resetAt: now + windowMs});
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

function validateMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.docx') {
    return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  }
  if (ext === '.doc') {
    return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  }
  if (ext === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function estimatePdfPageCount(buffer: Buffer): number {
  const text = buffer.toString('latin1');
  const pageMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  if (pageMatches && pageMatches.length > 0) {
    return pageMatches.length;
  }
  const countMatches = text.match(/\/Count\s+(\d+)/g);
  if (countMatches && countMatches.length > 0) {
    const nums = countMatches
      .map((m) => Number(m.replace(/[^\d]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0 && n < 5000);
    if (nums.length > 0) return Math.max(...nums);
  }
  return 1;
}

// Retention cleanup job (runs every 10 minutes)
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [fileId, meta] of fileRegistry.entries()) {
    if (meta.expiresAt <= now) {
      const targetPath = path.resolve(UPLOADS_DIR, meta.safeDiskName);
      if (targetPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // ignore
        }
      }
      fileRegistry.delete(fileId);
      changed = true;
    }
  }
  if (changed) persistFileIndex();
}, 10 * 60 * 1000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '35mb'}));

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Al Majeed Smart Print API',
      uploadsCount: fileRegistry.size,
      timestamp: new Date().toISOString(),
    });
  });

  // Secure Private File Upload (confined directory + magic bytes + HMAC signed token)
  app.post('/api/files/upload', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`upload:${ip}`, 40, 60 * 1000)) {
      res.status(429).json({error: 'Too many uploads. Please wait a minute and retry.'});
      return;
    }

    const {fileName, mimeType, dataBase64, shopId, retentionHours, clientPageCount, orientation} =
      req.body || {};

    if (
      typeof fileName !== 'string' ||
      typeof mimeType !== 'string' ||
      typeof dataBase64 !== 'string' ||
      typeof shopId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(shopId)
    ) {
      res.status(400).json({error: 'Invalid upload payload or shopId.'});
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({error: 'Unsupported file type. Allowed: PDF, DOC, DOCX, JPG, PNG.'});
      return;
    }

    const base64Clean = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Clean, 'base64');

    if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
      res.status(400).json({error: 'File size must be between 1 byte and 25 MB.'});
      return;
    }

    if (!validateMagicBytes(buffer, ext)) {
      res.status(400).json({error: 'File content signature does not match the declared file type.'});
      return;
    }

    const fileId = `f_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const safeDiskName = `${fileId}${ext}`;
    const resolvedPath = path.resolve(UPLOADS_DIR, safeDiskName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({error: 'Invalid storage path.'});
      return;
    }

    fs.writeFileSync(resolvedPath, buffer);

    const hours = Math.min(720, Math.max(1, Number(retentionHours) || 72));
    const expiresAt = Date.now() + hours * 60 * 60 * 1000;
    const detectedPages =
      ext === '.pdf'
        ? Math.max(Number(clientPageCount) || 0, estimatePdfPageCount(buffer))
        : Math.max(1, Number(clientPageCount) || 1);

    const meta: StoredFileMeta = {
      fileId,
      shopId,
      originalName: path.basename(fileName).slice(0, 120),
      safeDiskName,
      mimeType,
      sizeBytes: buffer.length,
      pageCount: detectedPages,
      orientation:
        orientation === 'portrait' || orientation === 'landscape' ? orientation : 'unknown',
      createdAt: Date.now(),
      expiresAt,
    };

    fileRegistry.set(fileId, meta);
    persistFileIndex();

    const signedToken = signFileToken(fileId, shopId, expiresAt);
    res.json({
      fileId,
      fileName: meta.originalName,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      pageCount: meta.pageCount,
      orientation: meta.orientation,
      expiresAt,
      signedToken,
    });
  });

  // Authorized Private File Download (HMAC signed token required)
  app.get('/api/files/:fileId', (req, res) => {
    const {fileId} = req.params;
    const token = String(req.query.token || '');
    const shopId = String(req.query.shopId || '');
    const mode = String(req.query.mode || 'download');

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(fileId)) {
      res.status(400).json({error: 'Invalid fileId.'});
      return;
    }

    const meta = fileRegistry.get(fileId);
    if (!meta || meta.expiresAt <= Date.now()) {
      res.status(404).json({error: 'File not found or expired under retention policy.'});
      return;
    }

    if (meta.shopId !== shopId || !verifyFileToken(fileId, shopId, meta.expiresAt, token)) {
      res.status(403).json({error: 'Forbidden: invalid or missing signed download token.'});
      return;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, meta.safeDiskName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({error: 'File missing on disk.'});
      return;
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `${mode === 'inline' ? 'inline' : 'attachment'}; filename="${meta.originalName.replace(/"/g, '')}"`,
    );
    res.sendFile(resolvedPath);
  });

  // Delete temporary file before order confirmation
  app.delete('/api/files/:fileId', (req, res) => {
    const {fileId} = req.params;
    const token = String(req.query.token || '');
    const shopId = String(req.query.shopId || '');

    const meta = fileRegistry.get(fileId);
    if (!meta) {
      res.json({deleted: true});
      return;
    }

    if (meta.shopId !== shopId || !verifyFileToken(fileId, shopId, meta.expiresAt, token)) {
      res.status(403).json({error: 'Forbidden: invalid file deletion token.'});
      return;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, meta.safeDiskName);
    if (resolvedPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolvedPath)) {
      fs.unlinkSync(resolvedPath);
    }
    fileRegistry.delete(fileId);
    persistFileIndex();
    res.json({deleted: true});
  });

  // Shop Logo Upload (permanent local asset under private_data/logos/)
  const ALLOWED_LOGO_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
  const ALLOWED_LOGO_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

  app.post('/api/logos/upload', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`logo:${ip}`, 30, 60 * 1000)) {
      res.status(429).json({error: 'Too many logo uploads. Please wait a minute and retry.'});
      return;
    }

    const {fileName, mimeType, dataBase64} = req.body || {};
    if (typeof fileName !== 'string' || typeof mimeType !== 'string' || typeof dataBase64 !== 'string') {
      res.status(400).json({error: 'Invalid logo upload payload.'});
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    if (!ALLOWED_LOGO_EXT.has(ext) || !ALLOWED_LOGO_MIME.has(mimeType)) {
      res.status(400).json({error: 'Logo must be PNG, JPG, or WEBP.'});
      return;
    }

    const base64Clean = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({error: 'Shop logo must be between 1 byte and 2 MB.'});
      return;
    }

    if (!validateMagicBytes(buffer, ext)) {
      res.status(400).json({error: 'Logo image content signature does not match file extension.'});
      return;
    }

    const logoId = `logo_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
    const resolvedPath = path.resolve(LOGOS_DIR, logoId);
    if (!resolvedPath.startsWith(LOGOS_DIR + path.sep)) {
      res.status(400).json({error: 'Invalid logo path.'});
      return;
    }

    fs.writeFileSync(resolvedPath, buffer);
    res.json({
      logoId,
      logoUrl: `/api/logos/${logoId}`,
    });
  });

  app.get('/api/logos/:logoId', (req, res) => {
    const {logoId} = req.params;
    if (!/^[a-zA-Z0-9_-]{4,80}\.(png|jpg|jpeg|webp)$/.test(logoId)) {
      res.status(400).json({error: 'Invalid logoId.'});
      return;
    }

    const resolvedPath = path.resolve(LOGOS_DIR, logoId);
    if (!resolvedPath.startsWith(LOGOS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({error: 'Logo not found.'});
      return;
    }

    const ext = path.extname(logoId).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolvedPath);
  });

  // Server-Side Price Calculation & Validation
  app.post('/api/pricing/calculate', (req, res) => {
    const {items, pricing, discountAmount} = req.body || {};
    if (!Array.isArray(items) || items.length === 0 || items.length > 20 || !pricing) {
      res.status(400).json({error: 'Invalid pricing calculation request.'});
      return;
    }
    const breakdown = computeOrderPrice(items, pricing, Number(discountAmount) || 0);
    res.json(breakdown);
  });

  // QR Scan Telemetry
  app.post('/api/qr/scan', (req, res) => {
    const {shopCode} = req.body || {};
    if (typeof shopCode !== 'string' || !/^[A-Z0-9-]{3,32}$/.test(shopCode)) {
      res.status(400).json({error: 'Invalid shopCode.'});
      return;
    }
    const existing = qrAnalytics.get(shopCode) || {totalScans: 0, lastScanAt: ''};
    const updated = {
      totalScans: existing.totalScans + 1,
      lastScanAt: new Date().toISOString(),
    };
    qrAnalytics.set(shopCode, updated);
    persistQrAnalytics();
    res.json(updated);
  });

  app.get('/api/qr/analytics/:shopCode', (req, res) => {
    const {shopCode} = req.params;
    res.json(qrAnalytics.get(shopCode) || {totalScans: 0, lastScanAt: null});
  });

  // Windows Automatic Print Agent Bridge Endpoints
  app.post('/api/agent/sync-bridge', (req, res) => {
    const {shopId, shopCode, agentSecret, jobs} = req.body || {};
    if (
      typeof shopId !== 'string' ||
      typeof shopCode !== 'string' ||
      typeof agentSecret !== 'string' ||
      agentSecret.length < 8
    ) {
      res.status(400).json({error: 'Valid shopId, shopCode, and agentSecret (>= 8 chars) required.'});
      return;
    }
    const secretHash = hashSecret(agentSecret);
    const current = agentBridge.get(shopCode) || {
      shopId,
      shopCode,
      agentSecretHash: secretHash,
      printers: [],
      jobs: [],
      logs: [],
      lastHeartbeatAt: null,
    };
    current.agentSecretHash = secretHash;
    current.shopId = shopId;
    if (Array.isArray(jobs)) {
      current.jobs = jobs;
    }
    agentBridge.set(shopCode, current);
    res.json({
      ok: true,
      shopCode,
      queuedJobs: current.jobs.length,
      printers: current.printers,
      lastHeartbeatAt: current.lastHeartbeatAt,
      logs: current.logs.slice(-25),
    });
  });

  function authenticateAgent(req: express.Request, res: express.Response): AgentBridgeShopState | null {
    const shopCode = String(req.query.shopCode || req.body?.shopCode || '');
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const state = agentBridge.get(shopCode);
    if (!state || !bearer || hashSecret(bearer) !== state.agentSecretHash) {
      res.status(401).json({error: 'Unauthorized Print Agent credentials.'});
      return null;
    }
    return state;
  }

  app.post('/api/agent/heartbeat', (req, res) => {
    const state = authenticateAgent(req, res);
    if (!state) return;
    state.lastHeartbeatAt = new Date().toISOString();
    if (Array.isArray(req.body?.printers)) {
      state.printers = req.body.printers;
    }
    if (typeof req.body?.logMessage === 'string') {
      state.logs.push({
        timestamp: new Date().toISOString(),
        level: String(req.body.level || 'info'),
        message: req.body.logMessage.slice(0, 300),
      });
      if (state.logs.length > 100) state.logs = state.logs.slice(-100);
    }
    res.json({ok: true, serverTime: state.lastHeartbeatAt});
  });

  app.get('/api/agent/jobs', (req, res) => {
    const state = authenticateAgent(req, res);
    if (!state) return;
    const pending = state.jobs.filter((j) => j.status === 'Queued');
    res.json({shopCode: state.shopCode, jobs: pending});
  });

  app.post('/api/agent/jobs/:jobId/status', (req, res) => {
    const state = authenticateAgent(req, res);
    if (!state) return;
    const {jobId} = req.params;
    const {status, lastError} = req.body || {};
    const job = state.jobs.find((j) => j.jobId === jobId);
    if (!job) {
      res.status(404).json({error: 'Job not found.'});
      return;
    }
    job.status = String(status || job.status);
    if (typeof lastError === 'string') {
      job.lastError = lastError.slice(0, 300);
    }
    job.updatedAt = new Date().toISOString();
    state.logs.push({
      timestamp: job.updatedAt,
      level: job.status === 'Failed' ? 'error' : 'info',
      message: `Job ${job.orderNumber} (${job.jobId}) -> ${job.status}${job.lastError ? ': ' + job.lastError : ''}`,
    });
    res.json({ok: true, job});
  });

  // Vite dev middleware or static dist serving
  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false, ws: false, allowedHosts: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/Smart-print', express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Al Majeed Smart Print server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
