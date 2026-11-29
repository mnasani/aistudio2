import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, ScanBarcode, X } from 'lucide-react';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

interface BarcodeScannerModalProps {
  onClose: () => void;
  onDetected: (code: string) => void;
}

const SUPPORTED_FORMATS = [
  'code_128',
  'code_39',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'itf',
  'qr_code',
];

export function BarcodeScannerModal({ onClose, onDetected }: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);
  onCloseRef.current = onClose;
  onDetectedRef.current = onDetected;
  const [status, setStatus] = useState<'starting' | 'scanning' | 'unsupported' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    let intervalId: number | null = null;

    function stopCamera() {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    }

    async function startScanner() {
      if (!window.location.pathname.startsWith('/admin')) {
        return;
      }

      const win = window as Window & { BarcodeDetector?: BarcodeDetectorConstructor };

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!active) return;
        setStatus('error');
        setErrorMessage('المتصفح الحالي لا يدعم الوصول إلى الكاميرا. يمكنك إدخال الباركود يدوياً أو باستخدام قارئ USB.');
        return;
      }

      if (!win.BarcodeDetector) {
        if (!active) return;
        setStatus('unsupported');
        setErrorMessage(
          'متصفحك الحالي لا يدعم قراءة الباركود التلقائية عبر الكاميرا. استخدم متصفح Chrome أو Edge، أو أدخل الكود يدوياً / عبر جهاز قارئ الباركود.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const detector = new win.BarcodeDetector({ formats: SUPPORTED_FORMATS });
        setStatus('scanning');

        intervalId = window.setInterval(async () => {
          if (!active || detectedRef.current || !videoRef.current) return;
          if (videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            const match = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue.trim().length > 0);
            if (match?.rawValue) {
              detectedRef.current = true;
              const code = match.rawValue.trim();
              stopCamera();
              onDetectedRef.current(code);
              onCloseRef.current();
            }
          } catch {
            // Ignore transient frame decode errors while scanning
          }
        }, 250);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        const message =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'تم رفض إذن الوصول إلى الكاميرا. يرجى السماح بالكاميرا من إعدادات المتصفح (أو فتح لوحة الإدارة في تبويب مستقل) أو استخدام قارئ USB / الإدخال اليدوي.'
            : 'تعذر تشغيل الكاميرا. تأكد من توصيل الكاميرا أو استخدم الإدخال اليدوي / قارئ الباركود.';
        setErrorMessage(message);
      }
    }

    startScanner();

    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="مسح باركود المنتج بالكاميرا"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 bg-[#13111C] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-4 h-4 text-brand-400" />
            <h3 className="font-bold text-sm">مسح باركود المنتج بالكاميرا</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {status === 'scanning' || status === 'starting' ? (
            <>
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {/* Scanning target guide */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div className="w-full max-w-[260px] h-28 border-2 border-brand-400/90 rounded-xl relative shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]">
                    <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-brand-400" />
                  </div>
                </div>
                {status === 'starting' && (
                  <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-white text-xs">
                    <Camera className="w-6 h-6 text-brand-400" />
                    <span>جاري تشغيل الكاميرا...</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-600 text-center">
                وجّه الكاميرا نحو باركود القطعة ليتم إضافتها فوراً إلى سلة المشتريات.
              </p>
            </>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-900">
                  {status === 'unsupported' ? 'المسح التلقائي بالكاميرا غير مدعوم هنا' : 'تعذر تشغيل الكاميرا'}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">{errorMessage}</p>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold whitespace-nowrap transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
