import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';
import { compressDataUrlToLimit, drawTimestampWatermark } from '@/src/lib/mediaStore';

interface CameraModalProps {
  isOpen: boolean;
  title: string;
  defaultFacingMode?: 'user' | 'environment';
  watermarkLabel: string;
  allowGallery?: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
  onFallbackGallery?: () => void;
}

export function CameraModal({
  isOpen,
  title,
  defaultFacingMode = 'environment',
  watermarkLabel,
  allowGallery = true,
  onClose,
  onCapture,
  onFallbackGallery,
}: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(defaultFacingMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFacingMode(defaultFacingMode);
    }
  }, [isOpen, defaultFacingMode]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setReady(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Kamera langsung tidak didukung di perangkat atau browser ini.');
      return;
    }

    let cancelled = false;
    setErrorMsg(null);
    setReady(false);

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Izin kamera ditolak atau kamera tidak tersedia. Pastikan izin kamera aktif.');
        }
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, facingMode, stopStream]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;

    const maxDim = 520;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, w, h);
    }

    drawTimestampWatermark(ctx, w, h, watermarkLabel);
    const dataUrl = compressDataUrlToLimit(canvas);
    stopStream();
    onCapture(dataUrl);
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950 flex flex-col">
      <div className="px-4 py-3.5 flex items-center justify-between text-white border-b border-white/10">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Camera className="w-4 h-4 text-brand-300" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            stopStream();
            onClose();
          }}
          aria-label="Tutup kamera"
          className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 relative bg-black flex items-center justify-center overflow-hidden">
        {errorMsg ? (
          <div className="max-w-xs text-center space-y-4 px-6">
            <p className="text-sm text-slate-200 leading-relaxed">{errorMsg}</p>
            {allowGallery && onFallbackGallery && (
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                  onFallbackGallery();
                }}
                className="min-h-[44px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors"
              >
                Pilih dari Galeri
              </button>
            )}
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {!errorMsg && (
        <div className="px-6 py-5 bg-slate-950 flex items-center justify-between max-w-md w-full mx-auto safe-bottom">
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            aria-label="Ganti kamera"
            className="min-w-[48px] min-h-[48px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <RefreshCw className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleCapture}
            disabled={!ready}
            aria-label="Ambil foto sekarang"
            className="w-16 h-16 rounded-full bg-white border-4 border-brand-500 disabled:opacity-40 active:scale-95 transition-transform"
          />

          <div className="w-12" />
        </div>
      )}
    </div>
  );
}
