import {execFile} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

export interface SpoolJobParams {
  filePath: string;
  mimeType?: string;
  printerName: string;
  copies: number;
  paperSize: string;
  colorMode: string;
  sides: string;
  sumatraPdfPath?: string;
}

export async function dispatchToWindowsPrinter(params: SpoolJobParams): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Windows Print Spooler execution requires a Windows host (win32).');
  }

  if (!fs.existsSync(params.filePath)) {
    throw new Error(`Downloaded print file not found: ${params.filePath}`);
  }

  const ext = path.extname(params.filePath).toLowerCase();
  const safeCopies = Math.max(1, Math.min(999, Math.floor(params.copies || 1)));

  // Prefer SumatraPDF CLI when installed for silent PDF printing with duplex/color/paper controls
  const sumatraPath =
    params.sumatraPdfPath ||
    process.env.SUMATRA_PDF_PATH ||
    'C:\\Program Files\\SumatraPDF\\SumatraPDF.exe';

  if (ext === '.pdf' && fs.existsSync(sumatraPath)) {
    const settingsParts = [
      `${safeCopies}x`,
      params.colorMode === 'bw' ? 'monochrome' : 'color',
      params.sides === 'double' ? 'duplexlong' : 'simplex',
      `paper=${params.paperSize || 'A4'}`,
    ];

    await execFileAsync(
      sumatraPath,
      ['-print-to', params.printerName, '-print-settings', settingsParts.join(','), '-silent', params.filePath],
      {timeout: 60000},
    );
    return;
  }

  // Fallback for images using Windows Paint / Shell print verb
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
    for (let i = 0; i < safeCopies; i++) {
      await execFileAsync('mspaint.exe', ['/pt', params.filePath, params.printerName], {
        timeout: 45000,
      });
    }
    return;
  }

  // Generic Windows Shell Start-Process PrintTo fallback
  const escapedFile = params.filePath.replace(/'/g, "''");
  const escapedPrinter = params.printerName.replace(/'/g, "''");
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Start-Process -FilePath '${escapedFile}' -Verb PrintTo -ArgumentList '${escapedPrinter}' -PassThru | Out-Null`,
    ],
    {timeout: 45000},
  );
}
