import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide only when already running as an installed standalone PWA
  if (isInstalled) return null;

  // Compact header/sidebar variants only appear when directly installable or iOS
  if (variant !== 'banner' && !isInstallable && !isIOS) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'banner' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[48px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg ring-1 ring-white/20 transition-all active:scale-[0.99]"
        >
          <Smartphone className="w-4 h-4 text-cyan-100 shrink-0" />
          <span>Install Aplikasi di HP</span>
          <Download className="w-4 h-4 text-cyan-100 shrink-0" />
        </button>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[38px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Aplikasi</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label="Install Aplikasi ke HP"
          className="min-h-[36px] px-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isIOS ? 'Install di iPhone / iPad' : 'Install PAMDES Ops di HP'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan"
                className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed list-decimal list-inside">
                <li>
                  Pastikan halaman ini dibuka menggunakan browser <strong>Safari</strong>.
                </li>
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
                  Ketuk <strong className="text-slate-900">Tambah</strong> agar ikon{' '}
                  <strong>PAMDES Ops</strong> muncul di layar HP.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed list-decimal list-inside">
                <li>
                  Jika dibuka dari dalam WhatsApp/Instagram, ketuk menu{' '}
                  <strong className="inline-flex items-center gap-0.5 text-slate-900">
                    <MoreVertical className="w-3.5 h-3.5 text-brand-600" />
                    Titik Tiga
                  </strong>{' '}
                  lalu pilih <strong className="text-slate-900">Buka di Chrome</strong>.
                </li>
                <li>
                  Di Chrome/Edge/Browser HP, ketuk menu{' '}
                  <strong className="inline-flex items-center gap-0.5 text-slate-900">
                    <MoreVertical className="w-3.5 h-3.5 text-brand-600" />
                    Titik Tiga
                  </strong>{' '}
                  di pojok kanan atas.
                </li>
                <li>
                  Pilih{' '}
                  <strong className="text-slate-900">
                    Instal aplikasi / Tambahkan ke layar utama
                  </strong>
                  .
                </li>
                <li>
                  Ketuk <strong className="text-slate-900">Instal</strong> agar ikon{' '}
                  <strong>PAMDES Ops</strong> terpasang seperti aplikasi biasa.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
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
