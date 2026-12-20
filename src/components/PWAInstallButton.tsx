import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
        >
          <Smartphone className="w-4 h-4 text-cyan-200 shrink-0" />
          <span>Install Aplikasi di HP</span>
          <Download className="w-3.5 h-3.5 text-cyan-200 shrink-0" />
        </button>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[38px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Aplikasi</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install Aplikasi ke HP"
          className="min-h-[36px] px-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">Install di iPhone / iPad</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup panduan"
                className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed list-decimal list-inside">
              <li>
                Ketuk tombol{' '}
                <strong className="inline-flex items-center gap-1 text-slate-900">
                  <Share className="w-3.5 h-3.5 text-brand-600" />
                  Bagikan (Share)
                </strong>{' '}
                di bilah bawah Safari.
              </li>
              <li>
                Gulir ke bawah lalu pilih{' '}
                <strong className="text-slate-900">Tambah ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>
                Ketuk <strong className="text-slate-900">Tambah</strong> di pojok kanan atas untuk menyimpan ikon{' '}
                <strong>PAMDES Ops</strong> di layar HP.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
