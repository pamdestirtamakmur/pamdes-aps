import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FIREBASE_CONSOLE_DATA_URL } from '@/src/lib/firebase';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuota: boolean;
  isPermission: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuota: false,
      isPermission: false,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    const raw = error?.message || 'Terjadi kesalahan pada aplikasi.';
    let readable = raw;
    let isQuota = false;
    let isPermission = false;

    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = `${parsed.error} (${parsed.operationType || 'operasi'} · ${parsed.path || '-'})`;
      }
    } catch {
      // keep raw message
    }

    const lower = readable.toLowerCase();
    if (lower.includes('quota exceeded') || lower.includes('free daily')) {
      isQuota = true;
    }
    if (lower.includes('insufficient permissions') || lower.includes('permission_denied')) {
      isPermission = true;
    }

    return {
      hasError: true,
      message: readable,
      isQuota,
      isPermission,
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '', isQuota: false, isPermission: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900">
                {this.state.isQuota
                  ? 'Kuota Database Tercapai'
                  : this.state.isPermission
                    ? 'Akses Data Dibatasi'
                    : 'Terjadi Gangguan Sistem'}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.isQuota
                  ? 'Batas harian gratis Firestore telah tercapai dan akan direset besok tengah malam waktu Pasifik.'
                  : this.state.isPermission
                    ? 'Akun Anda tidak memiliki izin untuk mengakses atau mengubah data ini. Pastikan akun Google Anda aktif dan telah terverifikasi.'
                    : 'Aplikasi mengalami kendala saat memproses permintaan. Silakan muat ulang halaman.'}
              </p>
            </div>
            <p className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 break-words">
              {this.state.message}
            </p>
            {this.state.isQuota && (
              <a
                href={FIREBASE_CONSOLE_DATA_URL}
                target="_blank"
                rel="noreferrer"
                className="block text-center text-xs font-semibold text-brand-700 hover:text-brand-800 underline"
              >
                Buka Firebase Console untuk informasi kuota
              </a>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
