import React, {useEffect, useRef, useState} from 'react';
import jsQR from 'jsqr';
import {Camera, QrCode, Upload, X} from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  onDetectedShopCode: (shopCode: string) => void;
}

function extractShopCode(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    const param = url.searchParams.get('shop');
    if (param) return param.toUpperCase();
  } catch {
    // Not a URL, check direct code
  }
  const match = trimmed.toUpperCase().match(/ASP-\d{3,10}/);
  return match ? match[0] : trimmed.length >= 4 ? trimmed.toUpperCase() : null;
}

export const QRScannerModal: React.FC<Props> = ({open, onClose, onDetectedShopCode}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) {
      setCameraActive(false);
      setCameraError('');
      return;
    }

    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API unavailable in this browser. Upload a QR image or enter Shop ID.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: 'environment'},
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraActive(true);

          const scanFrame = () => {
            if (cancelled || !videoRef.current || !canvasRef.current) return;
            const video = videoRef.current;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
              const canvas = canvasRef.current;
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imageData.data, imageData.width, imageData.height);
                if (code?.data) {
                  const extracted = extractShopCode(code.data);
                  if (extracted) {
                    onDetectedShopCode(extracted);
                    onClose();
                    return;
                  }
                }
              }
            }
            rafId = requestAnimationFrame(scanFrame);
          };
          rafId = requestAnimationFrame(scanFrame);
        }
      } catch {
        setCameraError('Camera permission denied or unavailable. Upload a QR photo or enter Shop ID below.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, onClose, onDetectedShopCode]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      if (code?.data) {
        const extracted = extractShopCode(code.data);
        if (extracted) {
          onDetectedShopCode(extracted);
          onClose();
          return;
        }
      }
      setCameraError('No valid QR code found in the selected image.');
    };
    img.src = URL.createObjectURL(file);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Scan Shop QR Code
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-video relative flex items-center justify-center">
          <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
          <canvas ref={canvasRef} className="hidden" />
          {!cameraActive && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-xs gap-2">
              <Camera className="h-6 w-6 text-blue-400" />
              <span>Initializing camera...</span>
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 p-4 text-center text-xs text-amber-300">
              {cameraError}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <label className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="h-4 w-4" />
            <span>Scan QR From Gallery Image</span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const extracted = extractShopCode(manualCode);
              if (extracted) {
                onDetectedShopCode(extracted);
                onClose();
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Enter Shop Code (e.g. ASP-000001)"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              Open Shop
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
