import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {detectInstalledWindowsPrinters} from './printers.js';
import {dispatchToWindowsPrinter} from './spooler.js';

dotenv.config();

const SERVER_URL = (process.env.SMART_PRINT_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '');
const SHOP_CODE = process.env.SHOP_CODE || '';
const SHOP_ID = process.env.SHOP_ID || '';
const AGENT_SECRET = process.env.AGENT_SECRET || '';
const POLL_INTERVAL_MS = Math.max(3000, Number(process.env.POLL_INTERVAL_MS || 5000));
const MAX_RETRIES = 3;

const WORK_DIR = path.resolve(process.cwd(), 'agent_runtime');
const TEMP_FILES_DIR = path.join(WORK_DIR, 'temp_jobs');
const LOCK_FILE = path.join(WORK_DIR, 'printed-jobs.json');
const LOG_FILE = path.join(WORK_DIR, 'agent-activity.log');

fs.mkdirSync(TEMP_FILES_DIR, {recursive: true});

function logActivity(level: 'INFO' | 'WARN' | 'ERROR', msg: string) {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, `${line}\n`);
  } catch {
    // ignore log write failure
  }
}

function loadPrintedSet(): Set<string> {
  try {
    if (fs.existsSync(LOCK_FILE)) {
      const arr = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')) as string[];
      return new Set(arr);
    }
  } catch {
    // ignore
  }
  return new Set();
}

function savePrintedSet(set: Set<string>) {
  fs.writeFileSync(LOCK_FILE, JSON.stringify(Array.from(set).slice(-500), null, 2));
}

async function apiJson<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${SERVER_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${AGENT_SECRET}`,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

interface AgentJob {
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
}

const printedJobs = loadPrintedSet();
const retryCounts = new Map<string, number>();

async function syncHeartbeat() {
  try {
    const printers = await detectInstalledWindowsPrinters();
    await apiJson('/api/agent/heartbeat', {
      method: 'POST',
      body: JSON.stringify({
        shopCode: SHOP_CODE,
        printers,
        logMessage: `Heartbeat OK (${printers.length} printers detected on ${process.platform})`,
      }),
    });
  } catch (err) {
    logActivity('WARN', `Heartbeat failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function pollAndProcessJobs() {
  try {
    const data = await apiJson<{jobs: AgentJob[]}>(
      `/api/agent/jobs?shopCode=${encodeURIComponent(SHOP_CODE)}`,
    );

    for (const job of data.jobs) {
      if (printedJobs.has(job.jobId)) {
        logActivity('WARN', `Duplicate print prevented for job ${job.jobId} (${job.orderNumber})`);
        continue;
      }

      try {
        await apiJson(`/api/agent/jobs/${encodeURIComponent(job.jobId)}/status`, {
          method: 'POST',
          body: JSON.stringify({shopCode: SHOP_CODE, status: 'Downloading'}),
        });

        const downloadUrl = `${SERVER_URL}/api/files/${encodeURIComponent(job.fileId)}?token=${encodeURIComponent(job.fileToken)}&shopId=${encodeURIComponent(SHOP_ID)}`;
        const fileRes = await fetch(downloadUrl);
        if (!fileRes.ok) {
          throw new Error(`Failed to download print file (${fileRes.status})`);
        }
        const buf = Buffer.from(await fileRes.arrayBuffer());
        const safeName = `${job.jobId}_${path.basename(job.fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const localFile = path.resolve(TEMP_FILES_DIR, safeName);
        if (!localFile.startsWith(TEMP_FILES_DIR + path.sep)) {
          throw new Error('Blocked unsafe file path.');
        }
        fs.writeFileSync(localFile, buf);

        await apiJson(`/api/agent/jobs/${encodeURIComponent(job.jobId)}/status`, {
          method: 'POST',
          body: JSON.stringify({shopCode: SHOP_CODE, status: 'Printing'}),
        });

        logActivity(
          'INFO',
          `Printing ${job.orderNumber} (${job.copies}x ${job.paperSize} ${job.colorMode} ${job.sides}) -> ${job.printerName}`,
        );

        await dispatchToWindowsPrinter({
          filePath: localFile,
          printerName: job.printerName,
          copies: job.copies,
          paperSize: job.paperSize,
          colorMode: job.colorMode,
          sides: job.sides,
        });

        printedJobs.add(job.jobId);
        savePrintedSet(printedJobs);

        await apiJson(`/api/agent/jobs/${encodeURIComponent(job.jobId)}/status`, {
          method: 'POST',
          body: JSON.stringify({shopCode: SHOP_CODE, status: 'Completed'}),
        });

        // Remove temporary local print file immediately after completion
        if (fs.existsSync(localFile)) fs.unlinkSync(localFile);
        logActivity('INFO', `Completed job ${job.orderNumber} (${job.jobId})`);
      } catch (jobErr) {
        const message = jobErr instanceof Error ? jobErr.message : String(jobErr);
        const attempts = (retryCounts.get(job.jobId) || 0) + 1;
        retryCounts.set(job.jobId, attempts);
        logActivity('ERROR', `Job ${job.jobId} attempt ${attempts} failed: ${message}`);

        if (attempts >= MAX_RETRIES) {
          await apiJson(`/api/agent/jobs/${encodeURIComponent(job.jobId)}/status`, {
            method: 'POST',
            body: JSON.stringify({
              shopCode: SHOP_CODE,
              status: 'Failed',
              lastError: message,
            }),
          });
        }
      }
    }
  } catch (err) {
    logActivity('ERROR', `Queue poll error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  if (!SHOP_CODE || !SHOP_ID || !AGENT_SECRET) {
    console.error('Missing SHOP_CODE, SHOP_ID, or AGENT_SECRET in .env. Exiting.');
    process.exit(1);
  }
  logActivity('INFO', `Starting Al Majeed Print Agent for ${SHOP_CODE} -> ${SERVER_URL}`);
  await syncHeartbeat();
  setInterval(syncHeartbeat, 15000);
  setInterval(pollAndProcessJobs, POLL_INTERVAL_MS);
}

main();
