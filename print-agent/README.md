# Al Majeed Smart Print — Windows Automatic Print Agent

Connects a shop's Windows PC (USB or networked Epson, HP, Canon, Brother printers) to the shop's **Al Majeed Smart Print** queue.

## Prerequisites
1. Windows 10 / Windows 11 with Node.js 20+ installed.
2. Installed and tested printer driver in Windows (`Devices & Printers`).
   *Note: Printer capabilities (duplex, color, tray sizes) depend on the manufacturer's Windows driver.*
3. Recommended for silent PDF printing: Install **SumatraPDF** (`C:\Program Files\SumatraPDF\SumatraPDF.exe`).

## Configuration (`.env`)
Create `.env` inside `print-agent/` using the credentials shown in your Shop Owner Dashboard -> **Printers & Print Agent**:

```env
SMART_PRINT_SERVER_URL=https://your-deployed-domain.example.com
SHOP_CODE=ASP-000001
SHOP_ID=shop_xxxxxxxx
AGENT_SECRET=your_shop_agent_secret_min_8_chars
POLL_INTERVAL_MS=5000
SUMATRA_PDF_PATH=C:\Program Files\SumatraPDF\SumatraPDF.exe
```

## Run Commands
```bash
npm install
npm run build
npm start
```

## Running as a Windows Background Service
Use `pm2` (`npm i -g pm2 && pm2 start dist/index.js --name smartprint-agent`) or `nssm` (Non-Sucking Service Manager) to run automatically on Windows boot.
