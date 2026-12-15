import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Navbar } from './components/Navbar';
import { HamburgerMenuDrawer } from './components/HamburgerMenuDrawer';
import { KonselorAccountInfoModal } from './components/boas/KonselorAccountInfoModal';
import { setAuthToken, getAuthToken, clearAuthToken, setOnSessionExpiredHandler } from './utils/authFetch';
import { setActiveSearchContext } from './utils/searchHistory';

const PenjadwalanKlienView = lazy(() => import('./components/boas/PenjadwalanKlienView').then((m) => ({ default: m.PenjadwalanKlienView })));
const DaftarKonselorView = lazy(() => import('./components/boas/DaftarKonselorView').then((m) => ({ default: m.DaftarKonselorView })));
const CalonKonselorView = lazy(() => import('./components/boas/CalonKonselorView').then((m) => ({ default: m.CalonKonselorView })));
const LaporanSesiKonselingView = lazy(() => import('./components/boas/LaporanSesiKonselingView').then((m) => ({ default: m.LaporanSesiKonselingView })));
const FormulirKlienView = lazy(() => import('./components/boas/FormulirKlienView').then((m) => ({ default: m.FormulirKlienView })));
const DashboardCalendarView = lazy(() => import('./components/dashboard/DashboardCalendarView').then((m) => ({ default: m.DashboardCalendarView })));
const DataPengasuhView = lazy(() => import('./components/ruth/DataPengasuhView').then((m) => ({ default: m.DataPengasuhView })));
const DataBayiView = lazy(() => import('./components/ruth/DataBayiView').then((m) => ({ default: m.DataBayiView })));
const JadwalPengasuhView = lazy(() => import('./components/ruth/JadwalPengasuhView').then((m) => ({ default: m.JadwalPengasuhView })));
const ArchiveView = lazy(() => import('./components/archive/ArchiveView').then((m) => ({ default: m.ArchiveView })));
const SecurityBackupView = lazy(() => import('./components/security/SecurityBackupView').then((m) => ({ default: m.SecurityBackupView })));
const AuditLogsView = lazy(() => import('./components/security/AuditLogsView').then((m) => ({ default: m.AuditLogsView })));

import { 
  UserAccount, 
  AppMode, 
  ActiveTab,
  PenjadwalanKlien, 
  CalonKonselor, 
  DaftarKonselor,
  FolderKlien,
  LaporanSesiKonseling, 
  FormulirKlien, 
  DataPengasuh, 
  DataBayi, 
  JadwalPengasuh, 
  AuditLog, 
  ArchivedItem,
  PasswordResetRequest
} from './types';

import { 
  ShieldCheck, 
  Lock, 
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  X,
  KeyRound,
  Send,
  UserPlus,
  Upload
} from 'lucide-react';

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
const ACTIVE_PING_INTERVAL_MS = 2 * 60 * 1000;

export default function App() {
  // Authentication & Session State
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [sessionTimeoutNotice, setSessionTimeoutNotice] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [bootstrapStatus, setBootstrapStatus] = useState<{
    needsSetup: boolean;
    hasAccounts: boolean;
    hasAdmin: boolean;
  } | null>(null);
  const [authScreenMode, setAuthScreenMode] = useState<'login' | 'setup-admin' | 'bootstrap-restore'>('login');
  const [setupName, setSetupName] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [isSubmittingSetup, setIsSubmittingSetup] = useState(false);
  const [bootstrapBackupJson, setBootstrapBackupJson] = useState<any>(null);
  const [bootstrapBackupFilename, setBootstrapBackupFilename] = useState('');
  const [bootstrapBackupPassphrase, setBootstrapBackupPassphrase] = useState('');
  const [showBootstrapPassphrase, setShowBootstrapPassphrase] = useState(false);
  const [bootstrapRestoreError, setBootstrapRestoreError] = useState('');
  const [bootstrapRestoreSuccess, setBootstrapRestoreSuccess] = useState('');
  const [isBootstrappingRestore, setIsBootstrappingRestore] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastPingRef = useRef<number>(Date.now());
  const isLoggingOutRef = useRef<boolean>(false);

  const emptyUser: UserAccount = {
    id: '',
    username: '',
    name: '',
    email: '',
    role: 'security_auditor',
    mode: 'BOAS',
    avatar: '',
  };
  const [currentUser, setCurrentUser] = useState<UserAccount>(emptyUser);
  const [availableUsers, setAvailableUsers] = useState<UserAccount[]>([]);
  const [appMode, setAppMode] = useState<AppMode>('BOAS');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMaskedPHI, setIsMaskedPHI] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Application Data States
  const [penjadwalanKlien, setPenjadwalanKlien] = useState<PenjadwalanKlien[]>([]);
  const [calonKonselor, setCalonKonselor] = useState<CalonKonselor[]>([]);
  const [daftarKonselor, setDaftarKonselor] = useState<DaftarKonselor[]>([]);
  const [foldersKlien, setFoldersKlien] = useState<FolderKlien[]>([]);
  const [laporanSesiKonseling, setLaporanSesiKonseling] = useState<LaporanSesiKonseling[]>([]);
  const [formulirKlien, setFormulirKlien] = useState<FormulirKlien[]>([]);
  const [dataPengasuh, setDataPengasuh] = useState<DataPengasuh[]>([]);
  const [dataBayi, setDataBayi] = useState<DataBayi[]>([]);
  const [jadwalPengasuh, setJadwalPengasuh] = useState<JadwalPengasuh[]>([]);
  const [archivedBoas, setArchivedBoas] = useState<ArchivedItem[]>([]);
  const [archivedRuth, setArchivedRuth] = useState<ArchivedItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [passwordResetRequests, setPasswordResetRequests] = useState<PasswordResetRequest[]>([]);

  // Forgot Password Modal State
  const [isForgotPasswordModalOpen, setIsForgotPasswordModalOpen] = useState(false);
  const [forgotUsernameInput, setForgotUsernameInput] = useState('');
  const [forgotEmailInput, setForgotEmailInput] = useState('');
  const [forgotNotesInput, setForgotNotesInput] = useState('');
  const [isSubmittingForgot, setIsSubmittingForgot] = useState(false);
  const [forgotSuccessMessage, setForgotPasswordSuccessMessage] = useState<string | null>(null);
  const [forgotRecipients, setForgotRecipients] = useState<string[]>([]);

  // Counselor Account Info Modal State (Accessible directly via Navbar/Drawer profile)
  const [isNavbarAccountModalOpen, setIsNavbarAccountModalOpen] = useState(false);
  const [navbarAccountTarget, setNavbarAccountTarget] = useState<DaftarKonselor | null>(null);

  const handleOpenNavbarAccountInfo = () => {
    const clean = (s?: string) => (s || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const currNameClean = clean(currentUser.name);
    const currUserClean = clean(currentUser.username);

    const found = daftarKonselor.find((c) => {
      if (currentUser.email && c.email && c.email.toLowerCase() === currentUser.email.toLowerCase()) return true;
      if (c.account_id && String(c.account_id) === String(currentUser.id)) return true;
      const cNameClean = clean(c.nama);
      if (currNameClean && cNameClean && (cNameClean === currNameClean || cNameClean.includes(currNameClean) || currNameClean.includes(cNameClean))) return true;
      if (currUserClean && cNameClean && (cNameClean === currUserClean || cNameClean.includes(currUserClean) || currUserClean.includes(cNameClean))) return true;
      return false;
    });

    const target: DaftarKonselor = found || {
      id: 'temp-' + currentUser.id,
      nama: currentUser.name,
      kelamin: 'P',
      no_wa: '',
      email: currentUser.email || '',
      posisi: currentUser.role === 'admin' ? 'Head Admin' : 'Konselor',
      status_aktif: 'Aktif',
      keahlian_spesialisasi: '',
      alamat: '',
    };
    setNavbarAccountTarget(target);
    setIsNavbarAccountModalOpen(true);
  };

  const handleSaveNavbarAccountInfo = async (id: string, data: Partial<DaftarKonselor>) => {
    try {
      if (id.startsWith('temp-')) {
        const created = await handleAddDaftarKonselor({
          ...data,
          nama: data.nama || currentUser.name,
          kelamin: data.kelamin || 'P',
          no_wa: data.no_wa || '',
          email: data.email || currentUser.email || '',
          status_aktif: data.status_aktif || 'Aktif',
          account_id: currentUser.id,
        } as any);
        if (created && created.id) {
          setNavbarAccountTarget(created);
        }
      } else {
        await handleEditDaftarKonselor(id, data);
        setNavbarAccountTarget((prev) => (prev ? { ...prev, ...data } : null));
      }
      if (data.nama && data.nama.trim()) {
        setCurrentUser((prev) => ({ ...prev, name: data.nama! }));
      }
      showToast('Informasi profil akun konselor berhasil disimpan!', 'success');
      loadData();
    } catch (err: any) {
      console.error('Error saving navbar account info:', err);
      showToast(err.message || 'Gagal menyimpan profil akun konselor', 'error');
      throw err;
    }
  };

  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Role boundary helper for restricted BOAS counselor
  const isBoasCounselorUser = (user: UserAccount) =>
    user.role === 'boas_counselor' ||
    user.role === 'counselor' ||
    user.account_type === 'counselor';

  // Enforce role boundary on currentUser change
  useEffect(() => {
    if (isBoasCounselorUser(currentUser)) {
      setAppMode('BOAS');
      const counselorAllowedTabs: ActiveTab[] = ['dashboard', 'laporan-sesi-konseling'];
      if (!counselorAllowedTabs.includes(activeTab)) {
        setActiveTab('laporan-sesi-konseling');
      }
    } else if (currentUser.role === 'counselor_boas') {
      setAppMode('BOAS');
      const boasValidTabs: ActiveTab[] = [
        'penjadwalan-klien',
        'daftar-konselor',
        'calon-konselor',
        'laporan-sesi-konseling',
        'formulir-klien',
        'arsip-boas',
        'dashboard',
        'security-backup',
      ];
      if (!boasValidTabs.includes(activeTab)) {
        setActiveTab('penjadwalan-klien');
      }
    } else if (currentUser.role === 'counselor_ruth') {
      setAppMode('RUTH');
      const ruthValidTabs: ActiveTab[] = [
        'data-pengasuh',
        'data-bayi',
        'jadwal-pengasuh',
        'arsip-ruth',
        'dashboard',
        'security-backup',
      ];
      if (!ruthValidTabs.includes(activeTab)) {
        setActiveTab('data-bayi');
      }
    } else if (currentUser.role !== 'admin' && activeTab === 'audit-logs') {
      setActiveTab('dashboard');
    }
  }, [currentUser, activeTab]);

  useEffect(() => {
    setActiveSearchContext({
      userKey: currentUser?.id || currentUser?.username || 'guest',
      module: appMode,
      tab: activeTab,
    });
  }, [currentUser?.id, currentUser?.username, appMode, activeTab]);

  const performLogout = useCallback((reason: 'manual' | 'idle_timeout' = 'manual') => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;

    const currentToken = getAuthToken();
    if (currentToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`,
        },
        body: JSON.stringify({ reason }),
        keepalive: true,
      }).catch(() => {});
    }

    clearAuthToken();
    setIsAuthenticated(false);
    setCurrentUser({
      id: '',
      username: '',
      name: '',
      email: '',
      role: 'security_auditor',
      mode: 'BOAS',
      avatar: '',
    });
    setAvailableUsers([]);
    setPenjadwalanKlien([]);
    setCalonKonselor([]);
    setDaftarKonselor([]);
    setFoldersKlien([]);
    setLaporanSesiKonseling([]);
    setFormulirKlien([]);
    setDataPengasuh([]);
    setDataBayi([]);
    setJadwalPengasuh([]);
    setArchivedBoas([]);
    setArchivedRuth([]);
    setAuditLogs([]);
    setPasswordResetRequests([]);
    setLoginUsername('');
    setLoginPassword('');
    setLoginError('');
    setToastMessage(null);
    setIsMobileMenuOpen(false);
    setIsNavbarAccountModalOpen(false);
    setNavbarAccountTarget(null);
    setIsForgotPasswordModalOpen(false);
    setSessionTimeoutNotice(
      reason === 'idle_timeout'
        ? 'Sesi Anda telah berakhir otomatis karena tidak ada aktivitas selama 15 menit. Silakan login kembali untuk keamanan data.'
        : ''
    );
  }, []);

  const authFetch = useCallback(async (url: string, init?: RequestInit) => {
    const token = getAuthToken();
    const existingHeaders = (init?.headers || {}) as Record<string, string>;
    const headers: Record<string, string> = {
      ...existingHeaders,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(url, { ...init, headers });
    if (
      token &&
      response.status === 401 &&
      !url.includes('/api/auth/login') &&
      !url.includes('/api/auth/logout')
    ) {
      performLogout('idle_timeout');
    }
    return response;
  }, [performLogout]);

  useEffect(() => {
    if (!isAuthenticated) {
      setOnSessionExpiredHandler(null);
      return;
    }

    isLoggingOutRef.current = false;
    const nowInit = Date.now();
    lastActivityRef.current = nowInit;
    lastPingRef.current = nowInit;

    setOnSessionExpiredHandler(() => {
      performLogout('idle_timeout');
    });

    const handleUserActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
        performLogout('idle_timeout');
        return;
      }
      lastActivityRef.current = now;
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
        performLogout('idle_timeout');
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, handleUserActivity, { passive: true })
    );
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const idleElapsed = now - lastActivityRef.current;

      if (idleElapsed >= INACTIVITY_TIMEOUT_MS) {
        performLogout('idle_timeout');
        return;
      }

      if (
        idleElapsed < ACTIVE_PING_INTERVAL_MS &&
        now - lastPingRef.current >= ACTIVE_PING_INTERVAL_MS
      ) {
        lastPingRef.current = now;
        const token = getAuthToken();
        if (token) {
          fetch('/api/auth/ping', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((res) => {
              if (res.status === 401) {
                performLogout('idle_timeout');
              }
            })
            .catch(() => {});
        }
      }
    }, 10000);

    return () => {
      setOnSessionExpiredHandler(null);
      window.clearInterval(intervalId);
      activityEvents.forEach((evt) =>
        window.removeEventListener(evt, handleUserActivity)
      );
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isAuthenticated, performLogout]);

  // Fetch all initial data from backend API based on user role permissions
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      const safeFetchJson = async (url: string) => {
        try {
          const res = await authFetch(url);
          if (!res.ok) return null;
          return JSON.parse(await res.text());
        } catch {
          return null;
        }
      };

      const normalizeList = (res: any, key?: string) => {
        let items: any[] = [];
        if (Array.isArray(res)) items = res;
        else if (res && key && Array.isArray(res[key])) items = res[key];
        else if (res && Array.isArray(res.data)) items = res.data;
        else if (res && Array.isArray(res.records)) items = res.records;
        else if (res && Array.isArray(res.logs)) items = res.logs;
        else if (res && Array.isArray(res.users)) items = res.users;

        return items.map((x) => (x && x.item && typeof x.item === 'object' ? { ...x, ...x.item } : x));
      };

      const canLoadBoas = currentUser.role !== 'counselor_ruth';
      const canLoadRuth = currentUser.role !== 'counselor_boas' && !isBoasCounselorUser(currentUser);
      const canLoadAudit = currentUser.role === 'admin';

      const [
        usersRes,
        penjadwalanRes,
        calonRes,
        daftarKonselorRes,
        foldersRes,
        laporanSesiRes,
        formulirRes,
        pengasuhRes,
        bayiRes,
        jadwalRes,
        arsipBoasRes,
        arsipRuthRes,
        auditRes,
        resetRequestsRes,
      ] = await Promise.all([
        safeFetchJson('/api/auth/users'),
        canLoadBoas ? safeFetchJson('/api/boas/penjadwalan-klien') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/calon-konselor') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/daftar-konselor') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/folders-klien') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/laporan-sesi-konseling') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/formulir-klien') : Promise.resolve(null),
        canLoadRuth ? safeFetchJson('/api/ruth/pengasuh') : Promise.resolve(null),
        canLoadRuth ? safeFetchJson('/api/ruth/bayi') : Promise.resolve(null),
        canLoadRuth ? safeFetchJson('/api/ruth/jadwal') : Promise.resolve(null),
        canLoadBoas ? safeFetchJson('/api/boas/arsip') : Promise.resolve(null),
        canLoadRuth ? safeFetchJson('/api/ruth/arsip') : Promise.resolve(null),
        canLoadAudit ? safeFetchJson('/api/security/audit-logs') : Promise.resolve(null),
        safeFetchJson('/api/auth/password-reset-requests'),
      ]);

      if (usersRes) {
        const uList = normalizeList(usersRes, 'users');
        setAvailableUsers(uList);
        setCurrentUser((curr) => {
          const match = uList.find((u: UserAccount) => u.id === curr.id);
          return match ? { ...curr, ...match } : curr;
        });
      }
      if (resetRequestsRes) setPasswordResetRequests(normalizeList(resetRequestsRes, 'requests'));
      if (penjadwalanRes) setPenjadwalanKlien(normalizeList(penjadwalanRes, 'data'));
      if (calonRes) setCalonKonselor(normalizeList(calonRes, 'data'));
      if (daftarKonselorRes) setDaftarKonselor(normalizeList(daftarKonselorRes, 'data'));
      if (foldersRes) setFoldersKlien(normalizeList(foldersRes, 'data'));
      if (laporanSesiRes) setLaporanSesiKonseling(normalizeList(laporanSesiRes, 'data'));
      if (formulirRes) setFormulirKlien(normalizeList(formulirRes, 'data'));
      if (pengasuhRes) setDataPengasuh(normalizeList(pengasuhRes, 'data'));
      if (bayiRes) setDataBayi(normalizeList(bayiRes, 'data'));
      if (jadwalRes) setJadwalPengasuh(normalizeList(jadwalRes, 'data'));
      if (arsipBoasRes) setArchivedBoas(normalizeList(arsipBoasRes, 'data'));
      if (arsipRuthRes) setArchivedRuth(normalizeList(arsipRuthRes, 'data'));
      if (auditRes) setAuditLogs(normalizeList(auditRes, 'logs'));
    } catch (err: any) {
      console.error('Failed to load initial data:', err);
      showToast('Gagal memuat data dari server', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [authFetch, currentUser.role, currentUser.account_type, currentUser.username]);

  const fetchBootstrapStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap-status');
      const data = await res.json();
      if (res.ok && data.success) {
        const status = {
          needsSetup: Boolean(data.needsSetup),
          hasAccounts: Boolean(data.hasAccounts),
          hasAdmin: Boolean(data.hasAdmin),
        };
        setBootstrapStatus(status);
        setAuthScreenMode((prev) => {
          if (status.needsSetup) {
            return prev === 'login' ? 'setup-admin' : prev;
          }
          return 'login';
        });
      }
    } catch {
      // Keep default login screen on transient network errors
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      fetchBootstrapStatus();
    }
  }, [isAuthenticated, fetchBootstrapStatus]);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [loadData, isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);

    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json();

      if (res.ok && data.success && data.user) {
        if (data.token) {
          setAuthToken(data.token);
        }
        const loggedInUser: UserAccount = {
          ...data.user,
          avatar: '',
        };
        setCurrentUser(loggedInUser);
        setAppMode(loggedInUser.mode);
        if (isBoasCounselorUser(loggedInUser)) {
          setActiveTab('laporan-sesi-konseling');
        } else {
          setActiveTab('dashboard');
        }
        isLoggingOutRef.current = false;
        const now = Date.now();
        lastActivityRef.current = now;
        lastPingRef.current = now;
        setSessionTimeoutNotice('');
        setIsAuthenticated(true);
        setLoginUsername('');
        setLoginPassword('');
      } else {
        setLoginError(data.error || 'Username atau password salah.');
      }
    } catch {
      setLoginError('Gagal menghubungi server. Silakan coba lagi.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    if (setupPassword.length < 8) {
      setSetupError('Password Head Admin minimal 8 karakter.');
      return;
    }
    setIsSubmittingSetup(true);
    try {
      const res = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: setupName.trim(),
          username: setupUsername.trim(),
          email: setupEmail.trim(),
          password: setupPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        if (data.token) {
          setAuthToken(data.token);
        }
        const createdAdmin: UserAccount = {
          ...data.user,
          avatar: '',
        };
        setCurrentUser(createdAdmin);
        setAppMode(createdAdmin.mode || 'BOAS');
        setActiveTab('dashboard');
        isLoggingOutRef.current = false;
        const now = Date.now();
        lastActivityRef.current = now;
        lastPingRef.current = now;
        setSessionTimeoutNotice('');
        setSetupName('');
        setSetupUsername('');
        setSetupEmail('');
        setSetupPassword('');
        setBootstrapStatus({ needsSetup: false, hasAccounts: true, hasAdmin: true });
        setAuthScreenMode('login');
        setIsAuthenticated(true);
        showToast('Akun Head Admin pertama berhasil dibuat!');
      } else {
        setSetupError(data.error || 'Gagal membuat akun Head Admin awal.');
      }
    } catch {
      setSetupError('Gagal menghubungi server. Silakan coba lagi.');
    } finally {
      setIsSubmittingSetup(false);
    }
  };

  const handleBootstrapRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBootstrapRestoreError('');
    setBootstrapRestoreSuccess('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Struktur JSON tidak valid.');
        }
        setBootstrapBackupJson(parsed);
        setBootstrapBackupFilename(file.name);
      } catch {
        setBootstrapBackupJson(null);
        setBootstrapBackupFilename('');
        setBootstrapRestoreError('File backup tidak valid. Pastikan file merupakan snapshot .json yang diekspor sistem.');
      }
    };
    reader.readAsText(file);
  };

  const handleBootstrapRestoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootstrapRestoreError('');
    setBootstrapRestoreSuccess('');
    if (!bootstrapBackupJson) {
      setBootstrapRestoreError('Unggah file backup .json terlebih dahulu.');
      return;
    }
    if (!bootstrapBackupPassphrase.trim()) {
      setBootstrapRestoreError('Passphrase dekripsi wajib diisi.');
      return;
    }
    setIsBootstrappingRestore(true);
    try {
      const res = await fetch('/api/auth/bootstrap-restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          encryptedData: bootstrapBackupJson,
          passphrase: bootstrapBackupPassphrase,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memulihkan database dari backup.');
      }
      setBootstrapBackupJson(null);
      setBootstrapBackupFilename('');
      setBootstrapBackupPassphrase('');
      setBootstrapRestoreSuccess(
        data.message || 'Database & akun berhasil dipulihkan. Silakan login menggunakan akun yang dipulihkan.'
      );
      await fetchBootstrapStatus();
      setAuthScreenMode('login');
    } catch (err: any) {
      setBootstrapRestoreError(err?.message || 'Gagal memulihkan database dari backup.');
    } finally {
      setIsBootstrappingRestore(false);
    }
  };

  const handleLogout = useCallback(() => {
    performLogout('manual');
  }, [performLogout]);

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotUsernameInput.trim()) return;
    setIsSubmittingForgot(true);
    try {
      const res = await authFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: forgotUsernameInput,
          email: forgotEmailInput,
          catatan: forgotNotesInput,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengirim permintaan reset password.');
      }
      setForgotRecipients(Array.isArray(data.recipients) ? data.recipients : []);
      setForgotPasswordSuccessMessage(
        data.message || 'Permintaan reset password telah berhasil dikirim ke Administrator terkait.'
      );
    } catch (err: any) {
      showToast(err.message || 'Terjadi kesalahan sistem.', 'error');
    } finally {
      setIsSubmittingForgot(false);
    }
  };

  // App mode switching with strict permission checks
  const handleSwitchMode = (mode: AppMode) => {
    if (isBoasCounselorUser(currentUser) && mode === 'RUTH') {
      showToast('Akses Ditolak: Akun Konselor tidak memiliki izin ke modul Pengasuhan Bayi RUTH', 'error');
      return;
    }
    if (currentUser.role === 'counselor_boas' && mode === 'RUTH') {
      showToast('Akses Ditolak: Admin BOAS difokuskan pada modul BOAS', 'error');
      return;
    }
    if (currentUser.role === 'counselor_ruth' && mode === 'BOAS') {
      showToast('Akses Ditolak: Admin RUTH difokuskan pada modul RUTH', 'error');
      return;
    }
    setAppMode(mode);
    if (mode === 'BOAS') {
      setActiveTab(isBoasCounselorUser(currentUser) ? 'laporan-sesi-konseling' : 'penjadwalan-klien');
    } else {
      setActiveTab('data-pengasuh');
    }
  };

  // Tab selection with strict permission checks
  const handleSelectTab = (tab: ActiveTab) => {
    if (isBoasCounselorUser(currentUser)) {
      const counselorAllowedTabs: ActiveTab[] = ['dashboard', 'laporan-sesi-konseling'];
      if (!counselorAllowedTabs.includes(tab)) {
        showToast('Akses Ditolak: Konselor hanya memiliki akses ke Dashboard Kalender & Laporan Konseling', 'error');
        return;
      }
      setActiveTab(tab);
      return;
    }

    const boasTabs: ActiveTab[] = [
      'penjadwalan-klien',
      'daftar-konselor',
      'calon-konselor',
      'laporan-sesi-konseling',
      'formulir-klien',
      'arsip-boas',
    ];
    const ruthTabs: ActiveTab[] = [
      'data-pengasuh',
      'data-bayi',
      'jadwal-pengasuh',
      'arsip-ruth',
    ];
    const adminOnlyTabs: ActiveTab[] = ['security-backup', 'audit-logs'];

    const isSuperAdmin = currentUser.role === 'admin';
    const isBoasAdmin = currentUser.role === 'counselor_boas' || isSuperAdmin;
    const isRuthAdmin = currentUser.role === 'counselor_ruth' || isSuperAdmin;

    if (currentUser.role === 'counselor_boas' && ruthTabs.includes(tab)) {
      showToast('Akses Ditolak: Admin BOAS difokuskan pada modul BOAS & Keamanan Akun', 'error');
      return;
    }
    if (currentUser.role === 'counselor_ruth' && boasTabs.includes(tab)) {
      showToast('Akses Ditolak: Admin RUTH difokuskan pada modul RUTH & Keamanan Akun', 'error');
      return;
    }
    if (adminOnlyTabs.includes(tab) && !(isSuperAdmin || isBoasAdmin || isRuthAdmin)) {
      showToast('Akses Ditolak: Hanya Administrator yang dapat mengakses Sistem Keamanan', 'error');
      return;
    }
    if (tab === 'audit-logs' && !isSuperAdmin) {
      showToast('Akses Ditolak: Audit Trail hanya dapat diakses oleh Head Admin.', 'error');
      return;
    }

    if (boasTabs.includes(tab) && appMode !== 'BOAS') {
      setAppMode('BOAS');
    } else if (ruthTabs.includes(tab) && appMode !== 'RUTH') {
      setAppMode('RUTH');
    }

    setActiveTab(tab);
  };

  const canEdit = currentUser.role !== 'security_auditor';

  // --- BOAS API Operations ---
  const handleAddPenjadwalanKlien = async (item: any) => {
    try {
      const res = await authFetch('/api/boas/penjadwalan-klien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setPenjadwalanKlien((prev) => [data.data, ...prev]);
        showToast('Penjadwalan Klien berhasil disimpan ke Database BOAS');
        loadData();
      }
    } catch (err: any) {
      showToast('Gagal menyimpan penjadwalan klien', 'error');
    }
  };

  const handleEditPenjadwalanKlien = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/penjadwalan-klien/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setPenjadwalanKlien((prev) => prev.map((k) => (k.id === id ? data.data : k)));
        showToast('Penjadwalan Klien berhasil diperbarui');
        loadData();
      }
    } catch (err: any) {
      showToast('Gagal memperbarui penjadwalan klien', 'error');
    }
  };

  const handleDeletePenjadwalanKlien = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/boas/penjadwalan-klien/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setPenjadwalanKlien((prev) => prev.filter((k) => k.id !== id));
        showToast('Penjadwalan Klien telah diarsipkan');
        loadData();
      }
    } catch (err: any) {
      showToast('Gagal mengarsipkan penjadwalan klien', 'error');
    }
  };

  // Calon Konselor
  const handleAddCalon = async (item: any) => {
    try {
      const res = await authFetch('/api/boas/calon-konselor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setCalonKonselor((prev) => [data.data, ...prev]);
        if (data.konselor) {
          setDaftarKonselor((prev) => [data.konselor, ...prev.filter((k) => k.id !== data.konselor.id)]);
        }
        showToast('Data Calon Konselor disimpan ke Database BOAS');
        loadData();
        return { calon: data.data, konselor: data.konselor };
      }
    } catch (err) {
      showToast('Gagal input calon konselor', 'error');
    }
  };

  const handleEditCalon = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/calon-konselor/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setCalonKonselor((prev) => prev.map((c) => (c.id === id ? data.data : c)));
        if (data.konselor) {
          setDaftarKonselor((prev) => {
            const exists = prev.some((k) => k.id === data.konselor.id);
            return exists ? prev.map((k) => (k.id === data.konselor.id ? data.konselor : k)) : [data.konselor, ...prev];
          });
        }
        if (updates.status_seleksi === 'Lolos Seleksi') {
          showToast('Calon Konselor lolos seleksi & otomatis ditambahkan ke Daftar Konselor!');
        } else {
          showToast('Data Calon Konselor berhasil diperbarui');
        }
        loadData();
        return { calon: data.data, konselor: data.konselor };
      }
    } catch (err) {
      showToast('Gagal update calon konselor', 'error');
    }
  };

  const handleDeleteCalon = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/boas/calon-konselor/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setCalonKonselor((prev) => prev.filter((c) => c.id !== id));
        showToast('Calon konselor diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan calon konselor', 'error');
    }
  };

  // Daftar Konselor (Resmi)
  const handleAddDaftarKonselor = async (item: any) => {
    try {
      const res = await authFetch('/api/boas/daftar-konselor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDaftarKonselor((prev) => [data.data, ...prev]);
        showToast('Konselor berhasil ditambahkan ke Daftar Konselor');
        loadData();
        return data.data;
      } else {
        throw new Error(data.error || 'Gagal menambahkan konselor');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal menambahkan konselor', 'error');
      throw err;
    }
  };

  const handleEditDaftarKonselor = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/daftar-konselor/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDaftarKonselor((prev) => prev.map((k) => (k.id === id ? data.data : k)));
        showToast('Data Konselor diperbarui');
        loadData();
        return data.data;
      } else {
        throw new Error(data.error || 'Gagal update konselor');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal update konselor', 'error');
      throw err;
    }
  };

  const handleDeleteDaftarKonselor = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/boas/daftar-konselor/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setDaftarKonselor((prev) => prev.filter((k) => k.id !== id));
        showToast('Konselor berhasil diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan konselor', 'error');
    }
  };

  const handleCreateLinkedAccount = async (payload: any) => {
    const res = await authFetch('/api/auth/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, actor: currentUser }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.error || 'Gagal membuat akun terhubung', 'error');
      throw new Error(data.error || 'Gagal membuat akun terhubung');
    }
    if (data.user) {
      setAvailableUsers((prev) => [...prev.filter((u) => u.id !== data.user.id), data.user]);
    }
    if (data.counselor) {
      setDaftarKonselor((prev) => {
        const exists = prev.some((k) => k.id === data.counselor.id);
        return exists ? prev.map((k) => (k.id === data.counselor.id ? data.counselor : k)) : [data.counselor, ...prev];
      });
    }
    showToast(data.message || 'Akun berhasil dibuat & dihubungkan ke Daftar Konselor');
    await loadData();
  };

  // Folder Klien
  const handleAddFolder = async (folder: any) => {
    try {
      const res = await authFetch('/api/boas/folders-klien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: folder, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setFoldersKlien((prev) => [data.data, ...prev]);
        showToast('Folder Klien berhasil dibuat');
        loadData();
      }
    } catch (err) {
      showToast('Gagal membuat folder klien', 'error');
    }
  };

  const handleEditFolder = async (folderId: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/folders-klien/${folderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data?.error || 'Gagal memperbarui pengaturan folder klien', 'error');
        return;
      }
      setFoldersKlien((prev) => prev.map((f) => (f.id === folderId ? data.data : f)));
      showToast('Pengaturan akses folder berhasil diperbarui');
      loadData();
    } catch (err) {
      showToast('Gagal memperbarui pengaturan folder klien', 'error');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    try {
      const res = await authFetch(`/api/boas/folders-klien/${folderId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setFoldersKlien((prev) => prev.filter((f) => f.id !== folderId));
        showToast('Folder Klien dihapus');
        loadData();
      }
    } catch (err) {
      showToast('Gagal menghapus folder', 'error');
    }
  };

  // Laporan Konseling
  const handleAddLaporanSesi = async (item: any) => {
    try {
      const res = await authFetch('/api/boas/laporan-sesi-konseling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setLaporanSesiKonseling((prev) => [data.data, ...prev]);
        showToast('Laporan Konseling berhasil disimpan ke folder klien');
        loadData();
      }
    } catch (err) {
      showToast('Gagal input sesi konseling', 'error');
    }
  };

  const handleEditLaporanSesi = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/laporan-sesi-konseling/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setLaporanSesiKonseling((prev) => prev.map((r) => (r.id === id ? data.data : r)));
        showToast('Catatan Sesi Konseling berhasil diperbarui');
        loadData();
      }
    } catch (err) {
      showToast('Gagal update laporan sesi konseling', 'error');
    }
  };

  const handleDeleteLaporanSesi = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/boas/laporan-sesi-konseling/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setLaporanSesiKonseling((prev) => prev.filter((r) => r.id !== id));
        showToast('Sesi konseling telah diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan sesi', 'error');
    }
  };

  // Formulir Klien (GForm Intake)
  const handleAddFormulirKlien = async (item: any) => {
    try {
      const res = await authFetch('/api/boas/formulir-klien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setFormulirKlien((prev) => [data.data, ...prev]);
        showToast('Data Formulir Klien berhasil disimpan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal input formulir klien', 'error');
    }
  };

  const handleEditFormulirKlien = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/boas/formulir-klien/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setFormulirKlien((prev) => prev.map((d) => (d.id === id ? data.data : d)));
        showToast('Data Formulir Klien diperbarui');
        loadData();
      }
    } catch (err) {
      showToast('Gagal update formulir klien', 'error');
    }
  };

  const handleDeleteFormulirKlien = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/boas/formulir-klien/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setFormulirKlien((prev) => prev.filter((d) => d.id !== id));
        showToast('Data formulir klien diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan formulir klien', 'error');
    }
  };

  const handleSyncGForm = async (): Promise<{ success: boolean; pulledCount: number }> => {
    await loadData();
    return { success: true, pulledCount: 0 };
  };

  // --- RUTH API Operations ---
  const handleAddPengasuh = async (item: any) => {
    try {
      const res = await authFetch('/api/ruth/pengasuh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDataPengasuh((prev) => [data.data, ...prev]);
        showToast('Data Pengasuh berhasil disimpan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal input data pengasuh', 'error');
    }
  };

  const handleEditPengasuh = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/ruth/pengasuh/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDataPengasuh((prev) => prev.map((p) => (p.id === id ? data.data : p)));
        showToast('Data Pengasuh diperbarui');
        loadData();
      }
    } catch (err) {
      showToast('Gagal update data pengasuh', 'error');
    }
  };

  const handleDeletePengasuh = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/ruth/pengasuh/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setDataPengasuh((prev) => prev.filter((p) => p.id !== id));
        showToast('Data Pengasuh diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan data pengasuh', 'error');
    }
  };

  // Bayi
  const handleAddBayi = async (item: any) => {
    try {
      const res = await authFetch('/api/ruth/bayi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDataBayi((prev) => [data.data, ...prev]);
        showToast('Data Bayi terekam di Database RUTH');
        loadData();
      }
    } catch (err) {
      showToast('Gagal input data bayi', 'error');
    }
  };

  const handleEditBayi = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/ruth/bayi/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setDataBayi((prev) => prev.map((b) => (b.id === id ? data.data : b)));
        showToast('Data Bayi diperbarui');
        loadData();
      }
    } catch (err) {
      showToast('Gagal update data bayi', 'error');
    }
  };

  const handleDeleteBayi = async (id: string, reason?: string, withoutTrace?: boolean) => {
    try {
      const res = await authFetch(`/api/ruth/bayi/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason, withoutTrace }),
      });
      const data = await res.json();
      if (data.success) {
        setDataBayi((prev) => prev.filter((b) => b.id !== id));
        showToast(withoutTrace ? 'Data Bayi dihapus permanen tanpa jejak' : 'Data Bayi diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal memproses penghapusan data bayi', 'error');
    }
  };

  // Jadwal Pengasuh
  const handleAddJadwal = async (item: any) => {
    try {
      const res = await authFetch('/api/ruth/jadwal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setJadwalPengasuh((prev) => [data.data, ...prev]);
        showToast('Jadwal Shift & Alokasi Bayi berhasil disimpan di Database RUTH');
        loadData();
      }
    } catch (err) {
      showToast('Gagal input jadwal', 'error');
    }
  };

  const handleEditJadwal = async (id: string, updates: any) => {
    try {
      const res = await authFetch(`/api/ruth/jadwal/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        setJadwalPengasuh((prev) => prev.map((j) => (j.id === id ? data.data : j)));
        showToast('Perubahan Jadwal Pengasuh berhasil disimpan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal update jadwal', 'error');
    }
  };

  const handleDeleteJadwal = async (id: string, reason?: string) => {
    try {
      const res = await authFetch(`/api/ruth/jadwal/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser, reason }),
      });
      const data = await res.json();
      if (data.success) {
        setJadwalPengasuh((prev) => prev.filter((j) => j.id !== id));
        showToast('Jadwal pengasuh diarsipkan');
        loadData();
      }
    } catch (err) {
      showToast('Gagal mengarsipkan jadwal', 'error');
    }
  };

  // --- Archive Handlers (BOAS & RUTH) ---
  const handleRestoreBoas = async (id: string) => {
    try {
      const res = await authFetch(`/api/boas/arsip/${id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Data berhasil dipulihkan dari Arsip BOAS ke daftar aktif!');
        await loadData();
      } else {
        throw new Error(data.message || 'Gagal memulihkan data');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal memulihkan item dari arsip', 'error');
      throw err;
    }
  };

  const handlePermanentDeleteBoas = async (id: string) => {
    try {
      const res = await authFetch(`/api/boas/arsip/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Data arsip telah dihapus secara permanen.');
        await loadData();
      } else {
        throw new Error(data.message || 'Gagal menghapus permanen');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus item secara permanen', 'error');
      throw err;
    }
  };

  const handleRestoreRuth = async (id: string) => {
    try {
      const res = await authFetch(`/api/ruth/arsip/${id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Data berhasil dipulihkan dari Arsip RUTH ke daftar aktif!');
        await loadData();
      } else {
        throw new Error(data.message || 'Gagal memulihkan data');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal memulihkan item dari arsip', 'error');
      throw err;
    }
  };

  const handlePermanentDeleteRuth = async (id: string) => {
    try {
      const res = await authFetch(`/api/ruth/arsip/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Data arsip telah dihapus secara permanen.');
        await loadData();
      } else {
        throw new Error(data.error || data.message || 'Gagal menghapus permanen');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus item secara permanen', 'error');
      throw err;
    }
  };

  const handleBulkRestoreBoas = async (ids: string[]) => {
    const res = await authFetch('/api/boas/arsip/bulk-restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.error || data.message || 'Gagal memulihkan data terpilih';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    showToast(`${data.restoredCount ?? ids.length} data berhasil dipulihkan dari Arsip BOAS!`);
    await loadData();
  };

  const handleBulkPermanentDeleteBoas = async (ids: string[]) => {
    const res = await authFetch('/api/boas/arsip/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.error || data.message || 'Gagal menghapus permanen data terpilih';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    showToast(`${data.deletedCount ?? ids.length} data arsip BOAS telah dihapus permanen.`);
    await loadData();
  };

  const handleBulkRestoreRuth = async (ids: string[]) => {
    const res = await authFetch('/api/ruth/arsip/bulk-restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.error || data.message || 'Gagal memulihkan data terpilih';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    showToast(`${data.restoredCount ?? ids.length} data berhasil dipulihkan dari Arsip RUTH!`);
    await loadData();
  };

  const handleBulkPermanentDeleteRuth = async (ids: string[]) => {
    const res = await authFetch('/api/ruth/arsip/bulk-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.error || data.message || 'Gagal menghapus permanen data terpilih';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    showToast(`${data.deletedCount ?? ids.length} data arsip RUTH telah dihapus permanen.`);
    await loadData();
  };

  // --- Security API Operations (Admin Only) ---
  const handleCreateBackup = async (passphrase: string, scope?: 'ALL' | 'BOAS' | 'RUTH') => {
    const res = await authFetch('/api/security/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase, scope, actor: currentUser }),
    });
    const data = await res.json();
    if (data.success) {
      showToast('Cadangan Database terenkripsi berhasil dibuat!');
      loadData();
      return data;
    }
    throw new Error(data.error || data.message || 'Gagal membuat backup database');
  };

  const handleRestoreBackup = async (encryptedData: any, passphrase: string) => {
    const res = await authFetch('/api/security/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encryptedData, passphrase, actor: currentUser }),
    });
    const data = await res.json();
    if (data.success) {
      showToast('Database berhasil dipulihkan dari cadangan terenkripsi!');
      await loadData();
      return data;
    }
    throw new Error(data.error || data.message || 'Gagal memulihkan database');
  };

  const handleVerifyIntegrity = async () => {
    const res = await authFetch('/api/security/verify-integrity');
    const data = await res.json();
    if (data.success) {
      showToast('Audit integritas selesai: 100% Valid');
      return data;
    }
    throw new Error(data.message);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex flex-col justify-between items-center p-6 font-sans relative overflow-hidden">
        {/* Semi-transparent zoomed scrolling background layer */}
        <div
          className="absolute inset-0 login-scrolling-bg opacity-35 pointer-events-none"
          aria-hidden="true"
        />

        {/* Top Middle: BOAS & RUTH Logos in a Rounded Rectangle Background */}
        <div className="w-full flex justify-center pt-2 z-10">
          <div className="bg-white/95 backdrop-blur-xs border border-gray-200 rounded-2xl px-6 py-3.5 shadow-md flex items-center justify-center gap-6">
            <img
              src="/assets/boas-logo.jpeg"
              alt="Logo BOAS"
              className="h-14 w-auto object-contain rounded-lg"
            />
            <div className="h-10 w-px bg-gray-200" />
            <img
              src="/assets/ruth-logo.jpeg"
              alt="Logo RUTH"
              className="h-14 w-auto object-contain rounded-lg"
            />
          </div>
        </div>

        {/* Center: Login / First-Run Bootstrap Card */}
        <div className="w-full flex justify-center my-auto py-6 z-10">
          {bootstrapStatus?.needsSetup && authScreenMode !== 'login' ? (
            <div className="bg-white/95 backdrop-blur-xs border border-gray-300 rounded-xl p-6 w-full max-w-sm space-y-4 shadow-lg">
              <div className="text-center space-y-1">
                <h1 className="text-lg font-bold text-gray-900">
                  {authScreenMode === 'setup-admin' ? 'Inisialisasi Head Admin' : 'Pemulihan Database Awal'}
                </h1>
                <p className="text-[11px] text-gray-600">
                  {bootstrapStatus.hasAccounts
                    ? 'Belum ada akun Head Admin aktif. Buat Head Admin awal untuk mengelola sistem.'
                    : 'Database masih kosong. Buat Head Admin pertama atau pulihkan dari file backup .json.'}
                </p>
              </div>

              {!bootstrapStatus.hasAccounts && (
                <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthScreenMode('setup-admin');
                      setBootstrapRestoreError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      authScreenMode === 'setup-admin'
                        ? 'bg-white text-[#3E0F8D] shadow-2xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Head Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthScreenMode('bootstrap-restore');
                      setSetupError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      authScreenMode === 'bootstrap-restore'
                        ? 'bg-white text-[#3E0F8D] shadow-2xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pulihkan Backup</span>
                  </button>
                </div>
              )}

              {authScreenMode === 'setup-admin' ? (
                <form onSubmit={handleBootstrapAdmin} className="space-y-3">
                  {setupError && (
                    <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 text-center">
                      {setupError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Nama Lengkap *
                    </label>
                    <input
                      id="setup-admin-name"
                      type="text"
                      required
                      value={setupName}
                      onChange={(e) => setSetupName(e.target.value)}
                      placeholder="Contoh: Administrator Utama"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Username *
                    </label>
                    <input
                      id="setup-admin-username"
                      type="text"
                      required
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      placeholder="Contoh: headadmin"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Email (Opsional)
                    </label>
                    <input
                      id="setup-admin-email"
                      type="email"
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="admin@yayasan.org"
                      className="w-full px-3 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Password Awal (min. 8 karakter) *
                    </label>
                    <div className="relative">
                      <input
                        id="setup-admin-password"
                        type={showSetupPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSetupPassword((prev) => !prev)}
                        className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-700 cursor-pointer"
                        aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                      >
                        {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    id="setup-admin-submit-btn"
                    type="submit"
                    disabled={isSubmittingSetup}
                    className="w-full py-2 px-4 bg-[#3E0F8D] hover:bg-[#28095E] text-white text-sm font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingSetup ? 'Membuat Akun...' : 'Buat Head Admin Pertama'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleBootstrapRestoreSubmit} className="space-y-3">
                  {bootstrapRestoreError && (
                    <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 text-center">
                      {bootstrapRestoreError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      File Backup Terenkripsi (.json) *
                    </label>
                    <input
                      id="bootstrap-restore-file"
                      type="file"
                      accept=".json,application/json"
                      onChange={handleBootstrapRestoreFile}
                      className="w-full text-xs text-gray-700 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-[#3E0F8D] hover:file:bg-purple-100 cursor-pointer"
                    />
                    {bootstrapBackupFilename && (
                      <p className="text-[11px] text-emerald-700 font-medium mt-1">
                        File siap: {bootstrapBackupFilename}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Passphrase Dekripsi Backup *
                    </label>
                    <div className="relative">
                      <input
                        id="bootstrap-restore-passphrase"
                        type={showBootstrapPassphrase ? 'text' : 'password'}
                        required
                        value={bootstrapBackupPassphrase}
                        onChange={(e) => setBootstrapBackupPassphrase(e.target.value)}
                        className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBootstrapPassphrase((prev) => !prev)}
                        className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-700 cursor-pointer"
                        aria-label={showBootstrapPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                      >
                        {showBootstrapPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    id="bootstrap-restore-submit-btn"
                    type="submit"
                    disabled={isBootstrappingRestore || !bootstrapBackupJson}
                    className="w-full py-2 px-4 bg-[#3E0F8D] hover:bg-[#28095E] text-white text-sm font-semibold rounded cursor-pointer disabled:opacity-50"
                  >
                    {isBootstrappingRestore ? 'Memulihkan Database...' : 'Pulihkan Database & Akun'}
                  </button>
                </form>
              )}

              {bootstrapStatus.hasAccounts && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setAuthScreenMode('login')}
                    className="text-xs text-[#3E0F8D] hover:underline font-medium cursor-pointer"
                  >
                    Sudah punya akun? Kembali ke Login
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleLogin}
              className="bg-white/95 backdrop-blur-xs border border-gray-300 rounded-xl p-6 w-full max-w-xs space-y-4 shadow-lg"
            >
              <h1 className="text-lg font-bold text-gray-900 text-center">Login</h1>

              {bootstrapRestoreSuccess && (
                <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg p-2.5 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{bootstrapRestoreSuccess}</span>
                </div>
              )}

              {sessionTimeoutNotice && (
                <div
                  id="session-timeout-notice"
                  className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg p-2.5 flex items-start gap-2"
                >
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{sessionTimeoutNotice}</span>
                </div>
              )}

              {loginError && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 text-center">
                  {loginError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Username
                </label>
                <input
                  id="login-username-input"
                  type="text"
                  required
                  autoFocus
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password-input"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded text-sm bg-white focus:outline-none focus:border-gray-500"
                  />
                  <button
                    id="toggle-login-password-btn"
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-700 cursor-pointer"
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    title={showLoginPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="flex justify-end mt-1.5">
                  <button
                    type="button"
                    id="btn-forgot-password-link"
                    onClick={() => {
                      setForgotUsernameInput(loginUsername || '');
                      setForgotPasswordSuccessMessage(null);
                      setForgotRecipients([]);
                      setIsForgotPasswordModalOpen(true);
                    }}
                    className="text-xs text-[#3E0F8D] hover:underline font-medium cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>

              <button
                id="login-submit-btn"
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-2 px-4 bg-[#3E0F8D] hover:bg-[#28095E] text-white text-sm font-semibold rounded cursor-pointer disabled:opacity-50"
              >
                {isLoggingIn ? 'Loading...' : 'Login'}
              </button>

              {bootstrapStatus?.needsSetup && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setAuthScreenMode('setup-admin')}
                    className="text-xs text-[#3E0F8D] hover:underline font-medium cursor-pointer"
                  >
                    Inisialisasi Head Admin / Pulihkan Backup
                  </button>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Forgot Password Modal */}
        {isForgotPasswordModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-purple-200 animate-in zoom-in-95 duration-150">
              <div className="flex items-start justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center space-x-2.5">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-bold">
                    <KeyRound className="w-5 h-5 text-[#3E0F8D]" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                      Permintaan Reset Kata Sandi
                    </h3>
                    <p className="text-xs text-gray-500">
                      Notifikasi akan dikirimkan langsung ke Administrator
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPasswordModalOpen(false);
                    setForgotPasswordSuccessMessage(null);
                  }}
                  className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {forgotSuccessMessage ? (
                <div className="py-6 space-y-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-sm text-gray-900">Permintaan Berhasil Terkirim!</h4>
                    <p className="text-xs text-gray-600 leading-relaxed max-w-sm mx-auto">
                      {forgotSuccessMessage}
                    </p>
                  </div>
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-100 text-[11px] text-purple-900 text-left space-y-1">
                    <span className="font-bold block">Pemberitahuan telah masuk ke:</span>
                    <ul className="list-disc list-inside space-y-0.5 text-gray-700">
                      {(forgotRecipients.length > 0 ? forgotRecipients : ['Administrator Terkait']).map((rec) => (
                        <li key={rec}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPasswordModalOpen(false);
                      setForgotPasswordSuccessMessage(null);
                      setForgotRecipients([]);
                    }}
                    className="w-full py-2.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Kembali ke Login
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPasswordSubmit} className="py-4 space-y-3.5 text-xs text-left">
                  <p className="text-gray-600 leading-relaxed">
                    Masukkan username atau alamat email Anda. Permintaan akan diteruskan khusus kepada{' '}
                    <strong>Admin BOAS</strong> untuk akun BOAS, <strong>Admin RUTH</strong> untuk akun RUTH, atau{' '}
                    <strong>Head Admin</strong> untuk akun Admin.
                  </p>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Username atau Email Terdaftar *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: username atau nama.anda@rumahruth.or.id"
                      value={forgotUsernameInput}
                      onChange={(e) => setForgotUsernameInput(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Catatan Tambahan (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Contoh: Lupa password shift malam, mohon hubungi nomor WA 0812xxxx"
                      value={forgotNotesInput}
                      onChange={(e) => setForgotNotesInput(e.target.value)}
                      className="w-full p-2.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setIsForgotPasswordModalOpen(false)}
                      className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingForgot || !forgotUsernameInput.trim()}
                      className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSubmittingForgot ? 'Mengirim...' : 'Kirim Permintaan ke Admin'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Bottom Middle: Copyright */}
        <footer className="w-full text-center pb-1 z-10">
          <p className="text-xs font-semibold text-gray-700 bg-white/80 backdrop-blur-xs inline-block px-4 py-1.5 rounded-full border border-gray-200/80 shadow-2xs">
            � {new Date().getFullYear()} BOAS & RUTH. All rights reserved.
          </p>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#EEEEEE] text-gray-900 flex flex-col font-sans overflow-x-hidden w-full max-w-full relative">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-3 sm:right-4 left-3 sm:left-auto max-w-md z-50 animate-in slide-in-from-right duration-200">
          <div className={`flex items-center space-x-2 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${
            toastMessage.type === 'success'
              ? 'bg-emerald-800 text-white border-emerald-700'
              : 'bg-rose-800 text-white border-rose-700'
          }`}>
            {toastMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#E4DA72]" />
            ) : (
              <AlertCircle className="w-4 h-4 text-white" />
            )}
            <span className="break-words flex-1">{toastMessage.text}</span>
            <button onClick={() => setToastMessage(null)} className="ml-2 hover:opacity-80 shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Navbar (clean header with hamburger menu button & clean active profile) */}
      <Navbar
        currentUser={currentUser}
        appMode={appMode}
        onSwitchMode={handleSwitchMode}
        onLogout={handleLogout}
        isMaskedPHI={isMaskedPHI}
        onToggleMaskPHI={() => setIsMaskedPHI(!isMaskedPHI)}
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        penjadwalanKlien={penjadwalanKlien}
        formulirKlien={formulirKlien}
        jadwalPengasuh={jadwalPengasuh}
        dataBayi={dataBayi}
        passwordResetRequests={passwordResetRequests}
        onSelectTab={handleSelectTab}
        onOpenAccountInfo={handleOpenNavbarAccountInfo}
      />

      {/* Hamburger Navigation Drawer (Full module selector with strict RBAC) */}
      <HamburgerMenuDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        appMode={appMode}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onSwitchMode={handleSwitchMode}
        onLogout={handleLogout}
        currentUser={currentUser}
        onOpenAccountInfo={handleOpenNavbarAccountInfo}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-6 lg:px-8 py-3.5 sm:py-8 min-w-0 max-w-full overflow-x-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-12 h-12 border-4 border-[#3E0F8D] border-t-[#E4DA72] rounded-full animate-spin mb-4" />
            <p className="text-sm font-bold text-[#3E0F8D]">Memuat Database Sistem...</p>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="flex flex-col items-center justify-center py-20">
                <div className="w-10 h-10 border-4 border-[#3E0F8D] border-t-[#E4DA72] rounded-full animate-spin mb-3" />
                <p className="text-xs font-bold text-[#3E0F8D]">Memuat Halaman...</p>
              </div>
            }
          >
            <div>
            {/* Unified Dashboard & Visual Calendar */}
            {activeTab === 'dashboard' && (
              <DashboardCalendarView
                appMode={appMode}
                laporanSesiKonseling={laporanSesiKonseling}
                jadwalPengasuh={jadwalPengasuh}
                penjadwalanKlien={penjadwalanKlien}
                formulirKlien={formulirKlien}
                daftarKonselor={daftarKonselor}
                dataPengasuh={dataPengasuh}
                dataBayi={dataBayi}
                passwordResetRequests={passwordResetRequests}
                currentUser={currentUser}
                canEdit={canEdit}
                isMaskedPHI={isMaskedPHI}
                onAddPenjadwalanKlien={
                  (!isBoasCounselorUser(currentUser) &&
                    (currentUser.role === 'admin' ||
                      (currentUser.role === 'counselor_boas' && currentUser.account_type === 'admin')))
                    ? handleAddPenjadwalanKlien
                    : undefined
                }
                onNavigateToTab={handleSelectTab}
              />
            )}

            {/* BOAS Views */}
            {activeTab === 'penjadwalan-klien' && (
              <PenjadwalanKlienView
                data={penjadwalanKlien}
                formulirKlien={formulirKlien}
                daftarKonselor={daftarKonselor}
                onAdd={handleAddPenjadwalanKlien}
                onEdit={handleEditPenjadwalanKlien}
                onDelete={handleDeletePenjadwalanKlien}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
              />
            )}

            {activeTab === 'daftar-konselor' && (
              <DaftarKonselorView
                data={daftarKonselor}
                onAdd={handleAddDaftarKonselor}
                onEdit={handleEditDaftarKonselor}
                onDelete={handleDeleteDaftarKonselor}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
                currentUser={currentUser}
                onAccountInfoSave={handleEditDaftarKonselor}
                availableUsers={availableUsers}
                canCreateAccount={
                  currentUser.role === 'admin' ||
                  currentUser.role === 'counselor_boas' ||
                  Boolean(currentUser.permissions?.can_create_account)
                }
                onCreateLinkedAccount={handleCreateLinkedAccount}
              />
            )}

            {activeTab === 'calon-konselor' && (
              <CalonKonselorView
                data={calonKonselor}
                onAdd={handleAddCalon}
                onEdit={handleEditCalon}
                onDelete={handleDeleteCalon}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
                daftarKonselor={daftarKonselor}
                availableUsers={availableUsers}
                canCreateAccount={
                  currentUser.role === 'admin' ||
                  currentUser.role === 'counselor_boas' ||
                  Boolean(currentUser.permissions?.can_create_account)
                }
                isHeadAdmin={currentUser.role === 'admin'}
                onCreateLinkedAccount={handleCreateLinkedAccount}
                onRefreshData={loadData}
              />
            )}

            {activeTab === 'laporan-sesi-konseling' && (
              <LaporanSesiKonselingView
                data={laporanSesiKonseling}
                folders={foldersKlien}
                penjadwalanKlien={penjadwalanKlien}
                daftarKonselor={daftarKonselor}
                onAddFolder={handleAddFolder}
                onEditFolder={handleEditFolder}
                onDeleteFolder={handleDeleteFolder}
                onAdd={handleAddLaporanSesi}
                onEdit={handleEditLaporanSesi}
                onDelete={handleDeleteLaporanSesi}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
                currentUser={currentUser}
              />
            )}

            {activeTab === 'formulir-klien' && (
              <FormulirKlienView
                data={formulirKlien}
                onAdd={handleAddFormulirKlien}
                onEdit={handleEditFormulirKlien}
                onDelete={handleDeleteFormulirKlien}
                onSyncGForm={handleSyncGForm}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
              />
            )}

            {/* Archive BOAS View */}
            {activeTab === 'arsip-boas' && (
              <ArchiveView
                module="BOAS"
                currentUser={currentUser}
                archivedItems={archivedBoas}
                onRestore={handleRestoreBoas}
                onPermanentDelete={handlePermanentDeleteBoas}
                onBulkRestore={handleBulkRestoreBoas}
                onBulkPermanentDelete={handleBulkPermanentDeleteBoas}
                isMaskedPHI={isMaskedPHI}
              />
            )}

            {/* RUTH Views */}
            {activeTab === 'data-pengasuh' && (
              <DataPengasuhView
                data={dataPengasuh}
                jadwalList={jadwalPengasuh}
                onAdd={handleAddPengasuh}
                onEdit={handleEditPengasuh}
                onDelete={handleDeletePengasuh}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
              />
            )}

            {activeTab === 'data-bayi' && (
              <DataBayiView
                data={dataBayi}
                onAdd={handleAddBayi}
                onEdit={handleEditBayi}
                onDelete={handleDeleteBayi}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
                isAdmin={currentUser.role === 'admin' || currentUser.role === 'counselor_ruth'}
              />
            )}

            {activeTab === 'jadwal-pengasuh' && (
              <JadwalPengasuhView
                data={jadwalPengasuh}
                pengasuhList={dataPengasuh}
                bayiList={dataBayi}
                onAdd={handleAddJadwal}
                onEdit={handleEditJadwal}
                onDelete={handleDeleteJadwal}
                isMaskedPHI={isMaskedPHI}
                canEdit={canEdit}
                currentUser={currentUser}
              />
            )}

            {/* Archive RUTH View */}
            {activeTab === 'arsip-ruth' && (
              <ArchiveView
                module="RUTH"
                currentUser={currentUser}
                archivedItems={archivedRuth}
                onRestore={handleRestoreRuth}
                onPermanentDelete={handlePermanentDeleteRuth}
                onBulkRestore={handleBulkRestoreRuth}
                onBulkPermanentDelete={handleBulkPermanentDeleteRuth}
                isMaskedPHI={isMaskedPHI}
              />
            )}

            {/* Security & Audit Views - Admin BOAS and Admin RUTH */}
            {activeTab === 'security-backup' && (
              currentUser.role === 'admin' ||
              currentUser.role === 'counselor_boas' ||
              currentUser.role === 'counselor_ruth'
            ) && (
              <SecurityBackupView
                userRole={currentUser.role}
                currentUser={currentUser}
                availableUsers={availableUsers}
                daftarKonselor={daftarKonselor}
                passwordResetRequests={passwordResetRequests}
                onRefreshUsers={loadData}
                onRefreshPasswordResetRequests={loadData}
                showToast={showToast}
                onCreateBackup={handleCreateBackup}
                onRestoreBackup={handleRestoreBackup}
                onVerifyIntegrity={handleVerifyIntegrity}
              />
            )}

            {activeTab === 'audit-logs' && currentUser.role === 'admin' && (
              <AuditLogsView
                logs={auditLogs}
                currentUser={currentUser}
                appMode={appMode}
                showToast={showToast}
              />
            )}
            </div>
          </Suspense>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="bg-white border-t border-gray-200 mt-auto py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-gray-500 gap-2">
            <p>
              &copy; {new Date().getFullYear()} Sistem Informasi Terpadu Yayasan BOAS & RUTH.
            </p>
            <div className="flex items-center space-x-4">
              <span className="flex items-center space-x-1">
                <Lock className="w-3.5 h-3.5 text-[#3E0F8D]" />
                <span>Enkripsi Database</span>
              </span>
              <span className="flex items-center space-x-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Integritas Terverifikasi</span>
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Counselor Account Info Modal - Opened from Navbar or Drawer Profile */}
      <KonselorAccountInfoModal
        isOpen={isNavbarAccountModalOpen}
        konselor={navbarAccountTarget}
        currentUser={currentUser}
        canEdit={true}
        onClose={() => {
          setIsNavbarAccountModalOpen(false);
          setNavbarAccountTarget(null);
        }}
        onSave={handleSaveNavbarAccountInfo}
      />

    </div>
  );
}



