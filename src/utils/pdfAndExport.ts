import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import type {InvoiceRecord, OrderRecord, ShopPublicRecord, ShopRecord} from '../shared/types';

// Configure PDF.js worker using Vite bundled URL
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export async function detectPdfPageCountClient(file: File): Promise<number> {
  try {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({data: buffer}).promise;
    return pdf.numPages || 1;
  } catch {
    return 1;
  }
}

export async function renderPdfFirstPagePreview(
  file: File,
  canvas: HTMLCanvasElement,
): Promise<{numPages: number; orientation: 'portrait' | 'landscape'}> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({data: buffer}).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({scale: 1.0});
  const targetWidth = 340;
  const scale = targetWidth / viewport.width;
  const scaled = page.getViewport({scale});

  canvas.width = scaled.width;
  canvas.height = scaled.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    await page.render({canvasContext: ctx, viewport: scaled, canvas}).promise;
  }
  return {
    numPages: pdf.numPages,
    orientation: viewport.width > viewport.height ? 'landscape' : 'portrait',
  };
}

export async function generateShopQrPng(shopUrl: string): Promise<string> {
  return QRCode.toDataURL(shopUrl, {
    width: 600,
    margin: 2,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export async function downloadShopQrPng(shopUrl: string, shopCode: string) {
  const dataUrl = await generateShopQrPng(shopUrl);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${shopCode}_QR.png`;
  a.click();
}

export async function downloadShopQrPosterPdf(
  shop: Pick<ShopRecord | ShopPublicRecord, 'shopCode' | 'shopName' | 'address' | 'city' | 'province'> & {
    contactPhone?: string;
    mobile?: string;
    logoUrl?: string;
  },
  shopUrl: string,
) {
  const qrDataUrl = await generateShopQrPng(shopUrl);
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});

  // Header blue band
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, 210, 44, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text('AL MAJEED SMART PRINT', 105, 20, {align: 'center'});
  doc.setFontSize(11);
  doc.text('SCAN  •  UPLOAD  •  PAY  •  PRINT', 105, 31, {align: 'center'});

  // Optional Shop Logo
  if (shop.logoUrl) {
    try {
      const imgData = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('No canvas context'));
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = shop.logoUrl as string;
      });
      doc.addImage(imgData, 'PNG', 16, 50, 24, 24);
    } catch {
      // Fallback cleanly without blocking poster download
    }
  }

  // Shop card
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(20);
  doc.text(shop.shopName, 105, 62, {align: 'center'});
  doc.setFontSize(12);
  doc.setTextColor(71, 85, 105);
  doc.text(`Shop ID: ${shop.shopCode}`, 105, 71, {align: 'center'});

  // QR Frame
  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(1.2);
  doc.roundedRect(47.5, 82, 115, 115, 6, 6);
  doc.addImage(qrDataUrl, 'PNG', 55, 89.5, 100, 100);

  // Instructions
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text('Scan QR Code with Your Phone Camera to Print Instantly', 105, 214, {align: 'center'});
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('PDF • Word • Photocopy • CNIC Layout • Passport Photo • Scanning', 105, 224, {align: 'center'});

  // Footer contact details
  doc.setDrawColor(226, 232, 240);
  doc.line(20, 242, 190, 242);
  const phone = shop.contactPhone || shop.mobile || '';
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Contact: ${phone}`, 105, 254, {align: 'center'});
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`${shop.address}, ${shop.city}, ${shop.province}`, 105, 263, {align: 'center'});
  doc.setFontSize(9);
  doc.text(shopUrl, 105, 275, {align: 'center'});

  doc.save(`${shop.shopCode}_Poster.pdf`);
}

export function downloadCustomerReceiptPdf(order: OrderRecord) {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a5'});
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, 148, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text('AL MAJEED SMART PRINT — RECEIPT', 74, 14, {align: 'center'});

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`Order #: ${order.orderNumber}`, 12, 34);
  doc.text(`Shop: ${order.shopName} (${order.shopCode})`, 12, 41);
  doc.text(`Customer: ${order.customerName} (${order.customerMobile})`, 12, 48);
  doc.text(`Payment: ${order.paymentMethod.toUpperCase()} — ${order.paymentStatus}`, 12, 55);
  doc.text(`Order Status: ${order.orderStatus}`, 12, 62);
  if (order.transactionId) {
    doc.text(`Transaction ID: ${order.transactionId}`, 12, 69);
  }

  let y = 80;
  doc.setDrawColor(203, 213, 225);
  doc.line(12, y - 4, 136, y - 4);
  doc.setFontSize(10);
  doc.text('Items:', 12, y);
  y += 6;

  for (const item of order.items) {
    const label = `${item.fileName.slice(0, 28)} (${item.pageCount}p x ${item.copies}, ${item.paperSize}, ${item.colorMode.toUpperCase()})`;
    doc.text(label, 12, y);
    doc.text(`PKR ${item.itemTotal}`, 136, y, {align: 'right'});
    y += 6;
  }

  doc.line(12, y + 2, 136, y + 2);
  y += 9;
  doc.text(`Subtotal: PKR ${order.subtotal}`, 136, y, {align: 'right'});
  y += 6;
  doc.text(`Service Charges: PKR ${order.serviceCharges}`, 136, y, {align: 'right'});
  y += 6;
  if (order.discountAmount > 0) {
    doc.text(`Discount: -PKR ${order.discountAmount}`, 136, y, {align: 'right'});
    y += 6;
  }
  doc.text(`Tax: PKR ${order.taxAmount}`, 136, y, {align: 'right'});
  y += 8;
  doc.setFontSize(12);
  doc.text(`TOTAL: PKR ${order.totalAmount}`, 136, y, {align: 'right'});

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Tracking Key: ${order.orderNumber} + Last 4 Digits (${order.customerMobileLast4})`, 74, 195, {
    align: 'center',
  });

  doc.save(`${order.orderNumber}_Receipt.pdf`);
}

export function downloadJobTicketPdf(order: OrderRecord) {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a5'});
  doc.setFontSize(14);
  doc.text(`PRINT JOB TICKET — ${order.orderNumber}`, 12, 16);
  doc.setFontSize(10);
  doc.text(`Shop: ${order.shopName} (${order.shopCode})`, 12, 24);
  doc.text(`Customer: ${order.customerName} | ${order.customerMobile}`, 12, 30);
  doc.text(`Payment Status: ${order.paymentStatus} (${order.paymentMethod})`, 12, 36);

  let y = 46;
  for (const item of order.items) {
    doc.text(
      `• [${item.serviceCategory}] ${item.fileName} — ${item.pageCount}pg x ${item.copies} copies | ${item.paperSize} | ${item.colorMode} | ${item.sides} | ${item.orientation} | ${item.paperQuality}`,
      12,
      y,
      {maxWidth: 124},
    );
    y += 12;
  }
  if (order.notes) {
    doc.text(`Customer Notes: ${order.notes}`, 12, y + 4, {maxWidth: 124});
  }
  doc.save(`${order.orderNumber}_JobTicket.pdf`);
}

export function downloadInvoicePdf(invoice: InvoiceRecord, shopName: string) {
  const doc = new jsPDF();
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('AL MAJEED SMART PRINT — TAX / BILLING INVOICE', 15, 19);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Invoice Number: ${invoice.invoiceNumber}`, 15, 44);
  doc.text(`Type: ${invoice.invoiceType.toUpperCase()}`, 15, 52);
  doc.text(`Shop: ${shopName}`, 15, 60);
  doc.text(`Status: ${invoice.status}`, 15, 68);
  doc.text(`Summary: ${invoice.summary || 'Platform printing / subscription billing'}`, 15, 78, {maxWidth: 180});
  doc.setFontSize(14);
  doc.text(`Total Amount: PKR ${invoice.amount.toLocaleString()}`, 15, 100);
  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function exportRowsToExcel(rows: Array<Record<string, unknown>>, sheetName: string, fileName: string) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportFinancialReportPdf(
  title: string,
  summaryLines: string[],
  tableRows: string[][],
  fileName: string,
) {
  const doc = new jsPDF();
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(title, 14, 17);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  let y = 36;
  for (const line of summaryLines) {
    doc.text(line, 14, y);
    y += 6;
  }
  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, 196, y);
  y += 7;
  for (const row of tableRows.slice(0, 35)) {
    doc.text(row.join('  |  ').slice(0, 110), 14, y);
    y += 6;
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
  }
  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export async function composeCnicSinglePagePdfFile(
  frontFile: File,
  backFile: File,
): Promise<File> {
  const loadImg = (file: File) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });

  const [frontImg, backImg] = await Promise.all([loadImg(frontFile), loadImg(backFile)]);
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});

  // Standard CNIC card size: 85.6mm x 54mm centered on A4
  const cardW = 90;
  const cardH = 57;
  const x = (210 - cardW) / 2;

  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text('CNIC Copy — Front & Back Layout (Al Majeed Smart Print)', 105, 22, {align: 'center'});

  const toCanvasData = (img: HTMLImageElement) => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  };

  doc.addImage(toCanvasData(frontImg), 'JPEG', x, 40, cardW, cardH);
  doc.addImage(toCanvasData(backImg), 'JPEG', x, 115, cardW, cardH);

  const blob = doc.output('blob');
  return new File([blob], `CNIC_Front_Back_${Date.now()}.pdf`, {type: 'application/pdf'});
}

export async function composePassportPhotoSheetFile(
  photoFile: File,
  count: 4 | 6 | 8 | 12,
  bgColor: string,
): Promise<File> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = URL.createObjectURL(photoFile);
  });

  // Render cropped portrait canvas with chosen background fill
  const cellW = 413; // ~35mm at 300dpi
  const cellH = 531; // ~45mm at 300dpi
  const cols = count === 4 ? 2 : count === 6 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const gap = 28;
  const margin = 40;

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = margin * 2 + cols * cellW + (cols - 1) * gap;
  sheetCanvas.height = margin * 2 + rows * cellH + (rows - 1) * gap;
  const ctx = sheetCanvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);

  // Center-crop source image to 35:45 ratio
  const targetRatio = cellW / cellH;
  const srcRatio = img.width / img.height;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (srcRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }

  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const dx = margin + c * (cellW + gap);
    const dy = margin + r * (cellH + gap);

    ctx.fillStyle = bgColor;
    ctx.fillRect(dx, dy, cellW, cellH);
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, cellW, cellH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, cellW, cellH);
  }

  const dataUrl = sheetCanvas.toDataURL('image/jpeg', 0.94);
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a6'});
  doc.addImage(dataUrl, 'JPEG', 4, 4, 140, 97);
  const blob = doc.output('blob');
  return new File([blob], `Passport_Sheet_${count}up_${Date.now()}.pdf`, {type: 'application/pdf'});
}

export async function convertImagesToSinglePdf(files: File[]): Promise<File> {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  for (let i = 0; i < files.length; i++) {
    if (i > 0) doc.addPage();
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = URL.createObjectURL(files[i]);
    });
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const ratio = Math.min(186 / img.width, 267 / img.height);
    const w = img.width * ratio;
    const h = img.height * ratio;
    doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w) / 2, 15, w, h);
  }
  const blob = doc.output('blob');
  return new File([blob], `Scanned_Merged_${Date.now()}.pdf`, {type: 'application/pdf'});
}
