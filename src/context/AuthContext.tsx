import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '@/src/lib/firebase';
import { hashAccessCode, normalizeAccessCode } from '@/src/lib/crypto';
import { clampString } from '@/src/lib/format';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ADMIN_CODE,
  LIMITS,
  type AccessCodeLookup,
  type AccessSession,
  type UserProfile,
  type UserRole,
} from '@/src/types/pamdes';

interface UnlockResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  accessSession: AccessSession | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  isAdmin: boolean;
  isActive: boolean;
  role: UserRole;
  signInWithGoogle: () => Promise<void>;
  signInAdminWithEmail: (email: string, password: string) => Promise<UnlockResult>;
  sendAdminPasswordReset: (email: string) => Promise<UnlockResult>;
  unlockWithAccessCode: (
    mode: 'admin' | 'operator',
    code: string,
    storedAdminCodeHash: string
  ) => Promise<UnlockResult>;
  lockSession: () => void;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionStorageKey(uid: string): string {
  return `pamdes_access_session_v3_${uid}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accessSession, setAccessSession] = useState<AccessSession | null>(null);
  const [hasAdminMarker, setHasAdminMarker] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingAdminAutoUnlockRef = useRef(false);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;
    let unsubscribeAdmin: (() => void) | null = null;

    const cleanupDocListeners = () => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      if (unsubscribeAdmin) {
        unsubscribeAdmin();
        unsubscribeAdmin = null;
      }
    };

    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      cleanupDocListeners();
      setAuthError(null);

      if (!fbUser) {
        setUser(null);
        setProfile(null);
        setAccessSession(null);
        setHasAdminMarker(false);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setUser(fbUser);
        setProfile(null);
        setAccessSession(null);
        setHasAdminMarker(false);
        setAuthError(
          'Email akun Google Anda belum terverifikasi. Silakan gunakan akun Google terverifikasi.'
        );
        setAuthReady(true);
        return;
      }

      setUser(fbUser);
      const isBootstrapped = fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
      const userDocRef = doc(db, 'users', fbUser.uid);
      const privateDocRef = doc(db, 'users', fbUser.uid, 'private', 'info');

      // Restore previous access session for this UID if valid
      try {
        const rawSession = localStorage.getItem(sessionStorageKey(fbUser.uid));
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as AccessSession;
          if (parsed && (parsed.mode === 'admin' || parsed.mode === 'operator') && parsed.name) {
            setAccessSession(parsed);
          }
        }
      } catch {
        // ignore invalid stored session
      }

      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          await setDoc(userDocRef, {
            uid: fbUser.uid,
            displayName: clampString(
              fbUser.displayName || fbUser.email?.split('@')[0] || 'Petugas',
              LIMITS.DISPLAY_NAME_MAX
            ),
            photoURL: clampString(fbUser.photoURL || '', LIMITS.PHOTO_URL_MAX),
            role: (isBootstrapped ? 'admin' : 'operator') as UserRole,
            status: 'active' as const,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const privSnap = await getDoc(privateDocRef);
        if (!privSnap.exists() && fbUser.email) {
          await setDoc(privateDocRef, {
            uid: fbUser.uid,
            email: clampString(fbUser.email, 200),
            updatedAt: serverTimestamp(),
          });
        }

        if (isBootstrapped) {
          setHasAdminMarker(true);
        } else {
          unsubscribeAdmin = onSnapshot(
            doc(db, 'admins', fbUser.uid),
            (adminSnap) => {
              setHasAdminMarker(adminSnap.exists());
            },
            (err) => {
              handleFirestoreError(err, OperationType.GET, `admins/${fbUser.uid}`);
            }
          );
        }

        unsubscribeProfile = onSnapshot(
          userDocRef,
          (profileSnap) => {
            if (profileSnap.exists()) {
              setProfile(profileSnap.data() as UserProfile);
            }
            setAuthReady(true);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('quota')) {
          setAuthError('Kuota harian database Firestore tercapai.');
          setAuthReady(true);
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
      }
    });

    return () => {
      cleanupDocListeners();
      unsubscribeAuth();
    };
  }, []);

  const isBootstrappedAdmin =
    Boolean(user?.emailVerified) && user?.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const isAdmin = isBootstrappedAdmin || hasAdminMarker;
  const isActive = isAdmin || profile?.status === 'active';
  const role: UserRole = isAdmin ? 'admin' : 'operator';

  // Ensure non-admin cannot keep an admin accessSession
  useEffect(() => {
    if (accessSession?.mode === 'admin' && authReady && !isAdmin) {
      setAccessSession(null);
      if (user) localStorage.removeItem(sessionStorageKey(user.uid));
    }
  }, [accessSession, authReady, isAdmin, user]);

  // Auto-open Admin panel immediately after verified Email/Password Admin sign-in
  useEffect(() => {
    if (!pendingAdminAutoUnlockRef.current || !authReady || !user) return;
    if (!user.emailVerified) {
      pendingAdminAutoUnlockRef.current = false;
      return;
    }
    if (isAdmin) {
      pendingAdminAutoUnlockRef.current = false;
      const nextSession: AccessSession = {
        mode: 'admin',
        employeeId: 'ADMIN',
        name: profile?.displayName || user.displayName || 'Admin',
        jabatan: 'Administrator',
      };
      setAccessSession(nextSession);
      localStorage.setItem(sessionStorageKey(user.uid), JSON.stringify(nextSession));
    }
  }, [authReady, user, isAdmin, profile]);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    pendingAdminAutoUnlockRef.current = false;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Jendela login diblokir browser. Izinkan pop-up lalu coba lagi.');
      } else {
        setAuthError('Gagal masuk dengan akun Google. Silakan coba kembali.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signInAdminWithEmail = async (
    rawEmail: string,
    password: string
  ): Promise<UnlockResult> => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { ok: false, error: 'Masukkan alamat email Admin yang valid.' };
    }
    if (!password || password.length < 6) {
      return { ok: false, error: 'Kata sandi/PIN Admin minimal 6 karakter.' };
    }

    setSigningIn(true);
    setAuthError(null);
    pendingAdminAutoUnlockRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (!cred.user.emailVerified) {
        pendingAdminAutoUnlockRef.current = false;
        return {
          ok: false,
          error:
            'Email ini belum terverifikasi. Cek kotak masuk email Anda atau gunakan tautan reset kata sandi untuk memverifikasi.',
        };
      }
      return { ok: true };
    } catch (err: unknown) {
      pendingAdminAutoUnlockRef.current = false;
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          error:
            'Login Email belum diaktifkan. Aktifkan di Firebase Console → Authentication → Sign-in method → Email/Password.',
        };
      }
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        return {
          ok: false,
          error:
            'Email atau kata sandi/PIN salah. Jika akun dibuat lewat Google, klik "Atur Kata Sandi" dulu.',
        };
      }
      if (code === 'auth/invalid-email') {
        return { ok: false, error: 'Format email tidak valid.' };
      }
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          error: 'Terlalu banyak percobaan gagal. Tunggu sebentar lalu coba lagi.',
        };
      }
      if (code === 'auth/network-request-failed') {
        return { ok: false, error: 'Koneksi internet bermasalah. Coba kembali.' };
      }
      return { ok: false, error: 'Gagal masuk dengan Email Admin. Silakan coba lagi.' };
    } finally {
      setSigningIn(false);
    }
  };

  const sendAdminPasswordReset = async (rawEmail: string): Promise<UnlockResult> => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { ok: false, error: 'Isi alamat email Admin terlebih dahulu.' };
    }
    try {
      await sendPasswordResetEmail(auth, email);
      return { ok: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          error:
            'Metode Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method.',
        };
      }
      if (code === 'auth/user-not-found') {
        return { ok: false, error: 'Email tersebut belum terdaftar di Firebase Auth.' };
      }
      if (code === 'auth/invalid-email') {
        return { ok: false, error: 'Format email tidak valid.' };
      }
      return { ok: false, error: 'Gagal mengirim link atur kata sandi. Coba lagi.' };
    }
  };

  const unlockWithAccessCode = useCallback(
    async (
      mode: 'admin' | 'operator',
      rawCode: string,
      storedAdminCodeHash: string
    ): Promise<UnlockResult> => {
      if (!user) return { ok: false, error: 'Silakan hubungkan akun Google terlebih dahulu.' };
      const clean = normalizeAccessCode(rawCode);
      if (clean.length < 4) {
        return { ok: false, error: 'Kode akses minimal 4 huruf/angka.' };
      }

      const codeHash = await hashAccessCode(clean);

      if (mode === 'admin') {
        if (!isAdmin) {
          return {
            ok: false,
            error: 'Akun Google ini tidak memiliki hak akses Admin.',
          };
        }
        const expectedHash =
          storedAdminCodeHash && storedAdminCodeHash.length === 64
            ? storedAdminCodeHash
            : await hashAccessCode(DEFAULT_ADMIN_CODE);

        if (codeHash !== expectedHash) {
          return { ok: false, error: 'Kode akses Admin tidak sesuai.' };
        }

        const nextSession: AccessSession = {
          mode: 'admin',
          employeeId: 'ADMIN',
          name: profile?.displayName || user.displayName || 'Admin',
          jabatan: 'Administrator',
        };
        setAccessSession(nextSession);
        localStorage.setItem(sessionStorageKey(user.uid), JSON.stringify(nextSession));
        return { ok: true };
      }

      // Operator mode: verify exact SHA-256 hash against /accessCodes/{codeHash}
      try {
        const lookupSnap = await getDoc(doc(db, 'accessCodes', codeHash));
        if (!lookupSnap.exists()) {
          return { ok: false, error: 'Kode akses Operator tidak ditemukan.' };
        }
        const lookup = lookupSnap.data() as AccessCodeLookup;
        if (!lookup.active) {
          return { ok: false, error: 'Kode akses ini sudah dinonaktifkan Admin.' };
        }
        if (lookup.kind !== 'operator') {
          return { ok: false, error: 'Gunakan tab Admin untuk kode ini.' };
        }

        const nextSession: AccessSession = {
          mode: 'operator',
          employeeId: lookup.employeeId,
          name: lookup.employeeName || profile?.displayName || 'Operator',
          jabatan: lookup.jabatan || 'Operator Lapangan',
        };
        setAccessSession(nextSession);
        localStorage.setItem(sessionStorageKey(user.uid), JSON.stringify(nextSession));
        return { ok: true };
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `accessCodes/${codeHash}`);
      }
    },
    [user, isAdmin, profile]
  );

  const lockSession = useCallback(() => {
    setAccessSession(null);
    if (user) {
      localStorage.removeItem(sessionStorageKey(user.uid));
    }
  }, [user]);

  const logout = async () => {
    if (user) {
      localStorage.removeItem(sessionStorageKey(user.uid));
    }
    setAccessSession(null);
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        accessSession,
        authReady,
        signingIn,
        authError,
        isAdmin,
        isActive,
        role,
        signInWithGoogle,
        signInAdminWithEmail,
        sendAdminPasswordReset,
        unlockWithAccessCode,
        lockSession,
        logout,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
