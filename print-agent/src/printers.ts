import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

export interface DetectedPrinter {
  printerId: string;
  name: string;
  driverBrand: 'Epson' | 'HP' | 'Canon' | 'Brother' | 'Generic';
  connectionType: 'USB' | 'Network' | 'Windows Spooler';
  isDefault: boolean;
  supportsColor: boolean;
  supportsDuplex: boolean;
  status: 'Online' | 'Offline' | 'Error' | 'Driver Unverified';
  updatedAt: string;
}

function inferBrand(name: string, driverName: string): DetectedPrinter['driverBrand'] {
  const combined = `${name} ${driverName}`.toLowerCase();
  if (combined.includes('epson')) return 'Epson';
  if (combined.includes('hp') || combined.includes('hewlett')) return 'HP';
  if (combined.includes('canon')) return 'Canon';
  if (combined.includes('brother')) return 'Brother';
  return 'Generic';
}

function inferConnection(portName: string): DetectedPrinter['connectionType'] {
  const p = portName.toLowerCase();
  if (p.startsWith('usb')) return 'USB';
  if (p.includes('.') || p.startsWith('wsd') || p.startsWith('ip_')) return 'Network';
  return 'Windows Spooler';
}

export async function detectInstalledWindowsPrinters(): Promise<DetectedPrinter[]> {
  if (process.platform !== 'win32') {
    return [];
  }

  const psScript =
    'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus,Default | ConvertTo-Json -Compress';

  const {stdout} = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {timeout: 10000},
  );

  const trimmed = stdout.trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed) as
    | Record<string, unknown>
    | Array<Record<string, unknown>>;
  const list = Array.isArray(parsed) ? parsed : [parsed];

  return list.map((item, idx) => {
    const name = String(item.Name || `Printer_${idx + 1}`);
    const driverName = String(item.DriverName || '');
    const portName = String(item.PortName || '');
    const rawStatus = String(item.PrinterStatus || '').toLowerCase();
    const isDefault = Boolean(item.Default);

    let status: DetectedPrinter['status'] = 'Driver Unverified';
    if (rawStatus === 'normal' || rawStatus === '0') status = 'Online';
    else if (rawStatus.includes('offline')) status = 'Offline';
    else if (rawStatus.includes('error') || rawStatus.includes('paper')) status = 'Error';

    return {
      printerId: name.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64),
      name,
      driverBrand: inferBrand(name, driverName),
      connectionType: inferConnection(portName),
      isDefault,
      supportsColor: /color|l3|l8|ink|pixma|deskjet|officejet|ecotank/i.test(`${name} ${driverName}`),
      supportsDuplex: /duplex|d\b|dn\b|dw\b/i.test(`${name} ${driverName}`),
      status,
      updatedAt: new Date().toISOString(),
    };
  });
}
