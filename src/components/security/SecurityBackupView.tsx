import React, { useState, useEffect } from 'react';
import { authFetch as fetch, logExportAudit } from '../../utils/authFetch';
import { 
  ShieldCheck, 
  Lock, 
  Key, 
  Download, 
  Upload, 
  CheckCircle2, 
  AlertTriangle, 
  FileCheck, 
  RefreshCw, 
  Database,
  Eye,
  EyeOff,
  Sliders,
  Sparkles,
  Server,
  Copy,
  Check,
  Layers,
  GitFork,
  Users,
  UserPlus,
  KeyRound,
  Trash2,
  Edit,
  Clock,
  Send,
  HelpCircle,
  Building2,
  ShieldAlert,
  Link2,
  FileJson,
  Laptop,
  Search,
  X
} from 'lucide-react';
import { UserRole, DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest, AppMode, UserPermissions, DaftarKonselor } from '../../types';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from '../../schema/dbdiagram';
import { formatDate } from '../../utils/formatters';

interface SecurityBackupViewProps {
  userRole: UserRole;
  currentUser: UserAccount;
  availableUsers: UserAccount[];
  daftarKonselor?: DaftarKonselor[];
  onCreateBackup: (passphrase: string, scope?: 'ALL' | 'BOAS' | 'RUTH') => Promise<any>;
  onRestoreBackup: (encryptedData: any, passphrase: string) => Promise<any>;
  onVerifyIntegrity: () => Promise<any>;
  onRefreshUsers?: () => Promise<void>;
  showToast?: (text: string, type?: 'success' | 'error') => void;
  passwordResetRequests?: PasswordResetRequest[];
  onRefreshPasswordResetRequests?: () => Promise<void>;
  initialSubTab?: 'security' | 'accounts' | 'password-reset';
}

export const SecurityBackupView: React.FC<SecurityBackupViewProps> = ({
  userRole,
  currentUser,
  availableUsers = [],
  daftarKonselor = [],
  onCreateBackup,
  onRestoreBackup,
  onVerifyIntegrity,
  onRefreshUsers,
  showToast,
  passwordResetRequests = [],
  onRefreshPasswordResetRequests,
  initialSubTab = 'security',
}) => {
  // Main Sub-Tab State: 'security' | 'accounts' | 'password-reset'
  const [currentSubTab, setCurrentSubTab] = useState<'security' | 'accounts' | 'password-reset'>(initialSubTab);

  const isHeadAdmin = currentUser.role === 'admin';
  const lockedBackupScope: 'BOAS' | 'RUTH' =
    currentUser.role === 'counselor_ruth' || (currentUser.role !== 'counselor_boas' && currentUser.mode === 'RUTH')
      ? 'RUTH'
      : 'BOAS';

  // Backup & Restore State
  const [selectedBackupScope, setSelectedBackupScope] = useState<'ALL' | 'BOAS' | 'RUTH'>(
    isHeadAdmin ? 'ALL' : lockedBackupScope
  );
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [showBackupPassphrase, setShowBackupPassphrase] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupResult, setBackupResult] = useState<any | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedBackupScope(isHeadAdmin ? 'ALL' : lockedBackupScope);
  }, [isHeadAdmin, lockedBackupScope]);

  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [showRestorePassphrase, setShowRestorePassphrase] = useState(false);
  const [restorePayload, setRestorePayload] = useState('');
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [isConfirmRestoreOpen, setIsConfirmRestoreOpen] = useState(false);

  // Device-Only Local JSON Viewer State (Zero Database Upload)
  const [isReadingLocalJson, setIsReadingLocalJson] = useState(false);
  const [localViewerError, setLocalViewerError] = useState<string | null>(null);
  const [localViewerState, setLocalViewerState] = useState<{
    fileName: string;
    isEncrypted: boolean;
    checksumVerified: boolean;
    scope?: string;
    exportedAt?: string;
    data: any;
  } | null>(null);
  const [localViewerCollection, setLocalViewerCollection] = useState<string>('ALL_KEYS');
  const [localViewerSearch, setLocalViewerSearch] = useState('');
  const [localViewerMode, setLocalViewerMode] = useState<'table' | 'raw'>('table');

  // Dbdiagram Schema Viewer State
  const [activeSchemaTab, setActiveSchemaTab] = useState<'tables' | 'relations' | 'ddl'>('tables');
  const [selectedSchemaTable, setSelectedSchemaTable] = useState<string>(DBDATAGRAM_TABLES[0].name);
  const [isCopiedDdl, setIsCopiedDdl] = useState(false);

  // Account Management State
  const [userFilterMode, setUserFilterMode] = useState<'ALL' | 'BOAS' | 'RUTH'>('ALL');
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [selectedUserForPasswordReset, setSelectedUserForPasswordReset] = useState<UserAccount | null>(null);
  const [newDirectPassword, setNewDirectPassword] = useState('');
  const [showDirectPassword, setShowDirectPassword] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserAccount | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Manage Access State (Head Admin only)
  const [userToManageAccess, setUserToManageAccess] = useState<UserAccount | null>(null);
  const [isManageAccessModalOpen, setIsManageAccessModalOpen] = useState(false);
  const [managedRole, setManagedRole] = useState<UserRole>('counselor_boas');
  const [managedPermissions, setManagedPermissions] = useState<UserPermissions>({});
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  const getDefaultNewUserForm = () => ({
    name: '',
    username: '',
    password: '',
    mode: (isHeadAdmin ? (currentUser.mode === 'RUTH' ? 'RUTH' : 'BOAS') : lockedBackupScope) as AppMode,
    role: (!isHeadAdmin && lockedBackupScope === 'RUTH' ? 'ruth_coordinator' : 'counselor') as UserRole,
    account_type: 'counselor',
    email: '',
    kelamin: 'P' as 'L' | 'P',
    no_wa: '',
    tempat_tgl_lahir: '',
    posisi: !isHeadAdmin && lockedBackupScope === 'RUTH' ? '' : 'Konselor',
    keahlian_spesialisasi: '',
    alamat: '',
  });

  // New Account Form State
  const [newUserData, setNewUserData] = useState(getDefaultNewUserForm);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [isSubmittingNewUser, setIsSubmittingNewUser] = useState(false);

  // Resolve Password Reset Request State
  const [selectedResetRequest, setSelectedResetRequest] = useState<PasswordResetRequest | null>(null);
  const [resolveNewPassword, setResolveNewPassword] = useState('');
  const [isResolvingReset, setIsResolvingReset] = useState(false);

  // Check if current user is an Admin
  // BOAS Admin: counselor_boas, admin
  // RUTH Admin: counselor_ruth, admin
  const isAdminUser = 
    currentUser.role === 'admin' ||
    currentUser.role === 'counselor_boas' ||
    currentUser.role === 'counselor_ruth';

  const scopedResetRequests = isHeadAdmin
    ? passwordResetRequests || []
    : (passwordResetRequests || []).filter((r) => {
        if (r.mode !== lockedBackupScope) return false;
        const target = availableUsers.find(
          (u) =>
            u.username.toLowerCase() === r.username.toLowerCase() ||
            (r.email && u.email && u.email.toLowerCase() === r.email.toLowerCase())
        );
        const isTargetAdmin =
          target?.role === 'admin' ||
          target?.role === 'counselor_boas' ||
          target?.role === 'counselor_ruth' ||
          target?.account_type === 'admin';
        return !isTargetAdmin;
      });

  // Count pending reset requests
  const pendingResetCount = scopedResetRequests.filter(
    (r) => r.status === 'Menunggu Reset'
  ).length;

  const handleCopyDdl = () => {
    const ddl = generateSqlDdlSchema();
    navigator.clipboard.writeText(ddl);
    setIsCopiedDdl(true);
    setTimeout(() => setIsCopiedDdl(false), 2500);
  };

  const downloadBackupFile = () => {
    const backupObj = backupResult?.backup || (backupResult?.packageData ? { meta: backupResult.meta, packageData: backupResult.packageData } : backupResult);
    if (!backupObj) return;
    const blob = new Blob([JSON.stringify(backupObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = backupResult?.meta?.filename || backupResult?.filename || `backup_boas_ruth_${new Date().toISOString().split('T')[0]}.json`;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    void logExportAudit({
      format: 'JSON',
      entityType: 'Database Backup',
      details: `Unduh snapshot cadangan database JSON: ${filename}`,
      recordId: backupResult?.meta?.id,
    });
  };

  const effectiveBackupScope: 'ALL' | 'BOAS' | 'RUTH' = isHeadAdmin ? selectedBackupScope : lockedBackupScope;

  const generateBackupPassphrase = () => {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
    const bytes = new Uint32Array(20);
    window.crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += charset[bytes[i] % charset.length];
    }
    setBackupPassphrase(out);
    setShowBackupPassphrase(true);
    setBackupError(null);
  };

  const handleCreateBackup = async () => {
    if (backupPassphrase.trim().length < 8) {
      setBackupError('Kunci passphrase enkripsi minimal 8 karakter.');
      return;
    }
    setIsBackingUp(true);
    setBackupResult(null);
    setBackupError(null);
    try {
      const res = await onCreateBackup(backupPassphrase.trim(), effectiveBackupScope);
      setBackupResult(res);
      showToast?.(`Snapshot cadangan database (${effectiveBackupScope}) terenkripsi AES-256 berhasil dibuat!`, 'success');

      // Automatically trigger browser download of the backup JSON file
      const backupToDownload = res?.backup || (res?.packageData ? { meta: res.meta, packageData: res.packageData } : res);
      if (backupToDownload) {
        const blob = new Blob([JSON.stringify(backupToDownload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const defaultPrefix = effectiveBackupScope === 'BOAS' ? 'backup_boas' : effectiveBackupScope === 'RUTH' ? 'backup_ruth' : 'backup_boas_ruth';
        const filename = res?.meta?.filename || res?.filename || `${defaultPrefix}_${new Date().toISOString().split('T')[0]}.json`;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        void logExportAudit({
          format: 'JSON',
          entityType: 'Database Backup',
          details: `Ekspor otomatis snapshot cadangan database JSON (${effectiveBackupScope}): ${filename}`,
          recordId: res?.meta?.id,
        });
      }
    } catch (err: any) {
      setBackupError('Gagal membuat backup: ' + (err.message || 'Terjadi kesalahan sistem'));
      showToast?.(err.message || 'Gagal membuat backup.', 'error');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleLocalJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreFileName(file.name);
    setLocalViewerError(null);
    setRestoreStatus(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = typeof ev.target?.result === 'string' ? ev.target.result : '';
      setRestorePayload(text);
      showToast?.(`File "${file.name}" dimuat secara lokal di memori browser.`, 'success');
    };
    reader.onerror = () => {
      showToast?.('Gagal membaca file JSON dari perangkat.', 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const hexToBytes = (hex: string): Uint8Array => {
    const clean = hex.trim();
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  };

  const bytesToHex = (buf: ArrayBuffer): string => {
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const handleInspectLocalJson = async () => {
    if (!restorePayload.trim()) {
      showToast?.('Unggah file .json atau tempelkan isi JSON terlebih dahulu.', 'error');
      return;
    }

    setIsReadingLocalJson(true);
    setLocalViewerError(null);

    try {
      const parsed = JSON.parse(restorePayload);
      const pkg = parsed?.packageData?.encryptedData ? parsed.packageData : parsed?.encryptedData ? parsed : null;

      // Case 1: Plain unencrypted JSON file (e.g. Audit JSON, exported table, or raw JSON)
      if (!pkg) {
        const collections = !Array.isArray(parsed) && typeof parsed === 'object' && parsed !== null
          ? Object.keys(parsed).filter((k) => Array.isArray(parsed[k]))
          : [];
        setLocalViewerState({
          fileName: restoreFileName || 'data-lokal.json',
          isEncrypted: false,
          checksumVerified: false,
          scope: parsed?.scope || parsed?.module || undefined,
          exportedAt: parsed?.exportedAt || parsed?.generated_at || undefined,
          data: parsed,
        });
        setLocalViewerCollection(collections[0] || 'ALL_KEYS');
        setLocalViewerSearch('');
        setLocalViewerMode('table');
        return;
      }

      // Case 2: Encrypted AES-256-GCM snapshot
      if (!restorePassphrase.trim()) {
        throw new Error('Passphrase diperlukan untuk mendekripsi file backup terenkripsi di perangkat.');
      }
      if (pkg.kdf !== 'pbkdf2-sha256' || !pkg.salt) {
        throw new Error(
          'File backup ini menggunakan format enkripsi server versi lama tanpa parameter salt PBKDF2 portabel, sehingga hanya dapat didekripsi via Pemulihan Server atau buat backup baru.'
        );
      }
      if (typeof window === 'undefined' || !window.crypto?.subtle) {
        throw new Error('Browser tidak mendukung WebCrypto SubtleCrypto untuk dekripsi lokal.');
      }

      const enc = new TextEncoder();
      const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(restorePassphrase),
        'PBKDF2',
        false,
        ['deriveKey']
      );

      const saltBytes = hexToBytes(pkg.salt);
      const ivBytes = hexToBytes(pkg.iv);
      const cipherBytes = hexToBytes(pkg.encryptedData);
      const tagBytes = hexToBytes(pkg.authTag);
      const combined = new Uint8Array(cipherBytes.length + tagBytes.length);
      combined.set(cipherBytes);
      combined.set(tagBytes, cipherBytes.length);

      const aesKey = await window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: saltBytes.buffer as ArrayBuffer,
          iterations: pkg.iterations || 100000,
          hash: 'SHA-256',
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );

      let decryptedBuffer: ArrayBuffer;
      try {
        decryptedBuffer = await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes.buffer as ArrayBuffer },
          aesKey,
          combined.buffer as ArrayBuffer
        );
      } catch {
        throw new Error('Gagal mendekripsi file: Passphrase salah atau file backup telah dimodifikasi.');
      }

      const actualChecksumBuf = await window.crypto.subtle.digest('SHA-256', decryptedBuffer);
      const actualChecksum = bytesToHex(actualChecksumBuf);
      if (pkg.checksum && actualChecksum !== pkg.checksum) {
        throw new Error('Verifikasi checksum SHA-256 gagal: File rusak atau tidak utuh.');
      }

      const decryptedText = new TextDecoder().decode(decryptedBuffer);
      const decryptedJson = JSON.parse(decryptedText);

      const collections = Object.keys(decryptedJson).filter((k) => Array.isArray(decryptedJson[k]));
      setLocalViewerState({
        fileName: restoreFileName || parsed?.meta?.filename || 'backup-terdekripsi.json',
        isEncrypted: true,
        checksumVerified: true,
        scope: decryptedJson?.scope || parsed?.meta?.scope || 'ALL',
        exportedAt: decryptedJson?.exportedAt || parsed?.meta?.timestamp,
        data: decryptedJson,
      });
      setLocalViewerCollection(collections[0] || 'ALL_KEYS');
      setLocalViewerSearch('');
      setLocalViewerMode('table');
    } catch (err: any) {
      const msg = err?.message || 'Gagal membaca file JSON secara lokal.';
      setLocalViewerError(msg);
      showToast?.(msg, 'error');
    } finally {
      setIsReadingLocalJson(false);
    }
  };

  const handleRestore = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!restorePayload.trim()) {
      showToast?.('Silakan unggah atau tempelkan data cadangan JSON terlebih dahulu.', 'error');
      return;
    }
    if (!restorePassphrase.trim()) {
      showToast?.('Kunci passphrase dekripsi diperlukan.', 'error');
      return;
    }
    try {
      JSON.parse(restorePayload);
    } catch {
      showToast?.('Format data backup tidak valid. Harus berupa JSON yang sah.', 'error');
      return;
    }
    setIsConfirmRestoreOpen(true);
  };

  const executeConfirmedRestore = async () => {
    setIsRestoring(true);
    setRestoreStatus(null);
    try {
      const parsedData = JSON.parse(restorePayload);
      const res = await onRestoreBackup(parsedData, restorePassphrase);
      setRestoreStatus('Pemulihan berhasil! ' + (res?.message || res?.result?.recordsCount ? `${res.result.recordsCount} rekaman dipulihkan.` : 'Database telah dipulihkan.'));
      showToast?.('Database berhasil dipulihkan dari snapshot cadangan!', 'success');
      setIsConfirmRestoreOpen(false);
      setRestorePayload('');
      setRestoreFileName(null);
    } catch (err: any) {
      setRestoreStatus('Gagal memulihkan: ' + (err.message || 'Kunci passphrase salah atau data rusak'));
      showToast?.(err.message || 'Gagal memulihkan database. Periksa passphrase, ruang lingkup akun, dan isi file backup.', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  // Generate random safe password
  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    let res = '';
    for (let i = 0; i < 8; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res + '1!';
  };

  // Submit New User Account Creation
  const handleCreateNewUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserData.username.trim() || !newUserData.name.trim() || !newUserData.password) {
      showToast?.('Harap lengkapi semua field yang berbintang merah.', 'error');
      return;
    }

    const isCounselorRole =
      newUserData.role === 'admin' ||
      newUserData.role === 'counselor_boas' ||
      newUserData.role === 'boas_counselor' ||
      newUserData.role === 'counselor';

    setIsSubmittingNewUser(true);
    try {
      const effectiveMode: AppMode = isHeadAdmin ? newUserData.mode : lockedBackupScope;
      const payload = {
        ...newUserData,
        mode: effectiveMode,
        actor: currentUser,
        ...(isCounselorRole
          ? {
              counselor_data: {
                nama: newUserData.name,
                kelamin: newUserData.kelamin,
                no_wa: newUserData.no_wa,
                tempat_tgl_lahir: newUserData.tempat_tgl_lahir,
                email: newUserData.email,
                posisi: newUserData.posisi,
                keahlian_spesialisasi: newUserData.keahlian_spesialisasi,
                alamat: newUserData.alamat,
              },
            }
          : {}),
      };
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal membuat akun');
      }

      showToast?.(data.message || `Akun ${newUserData.username} berhasil dibuat!`, 'success');
      setIsCreateUserModalOpen(false);
      setNewUserData(getDefaultNewUserForm());
      if (onRefreshUsers) {
        await onRefreshUsers();
      }
    } catch (err: any) {
      showToast?.(err.message || 'Terjadi kesalahan saat membuat akun.', 'error');
    } finally {
      setIsSubmittingNewUser(false);
    }
  };

  // Direct Password Update
  const handleUpdateDirectPassword = async () => {
    if (!selectedUserForPasswordReset || !newDirectPassword) return;
    if (selectedUserForPasswordReset.role === 'admin' && currentUser.role !== 'admin') {
      showToast?.('Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.', 'error');
      return;
    }
    try {
      const res = await fetch(`/api/auth/users/${selectedUserForPasswordReset.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: newDirectPassword, actor: currentUser }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memperbarui password');
      }
      showToast?.(`Password untuk akun ${selectedUserForPasswordReset.username} berhasil diperbarui!`, 'success');
      setIsResetPasswordModalOpen(false);
      setSelectedUserForPasswordReset(null);
      setNewDirectPassword('');
      if (onRefreshUsers) {
        await onRefreshUsers();
      }
    } catch (err: any) {
      showToast?.(err.message || 'Gagal mengubah password.', 'error');
    }
  };

  // Delete User (Head Admin can delete normal admins like Admin BOAS & Admin RUTH, plus counselors)
  const handleDeleteUser = async (user: UserAccount) => {
    if (user.id === currentUser.id) {
      showToast?.('Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.', 'error');
      return;
    }
    if (user.role === 'admin') {
      showToast?.('Akun Head Admin utama yayasan terproteksi dan tidak dapat dihapus.', 'error');
      return;
    }
    const isTargetNormalAdmin =
      user.role === 'counselor_boas' ||
      user.role === 'counselor_ruth' ||
      user.account_type === 'admin';

    if (isTargetNormalAdmin && currentUser.role !== 'admin') {
      showToast?.('Akses Ditolak: Hanya Head Admin yang memiliki wewenang untuk menghapus akun Admin normal (Admin BOAS & Admin RUTH).', 'error');
      return;
    }

    setUserToDelete(user);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      setIsDeletingUser(true);
      const res = await fetch(`/api/auth/users/${userToDelete.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: currentUser }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menghapus pengguna');
      }
      showToast?.(`Akun ${userToDelete.username} berhasil dihapus dari sistem.`, 'success');
      setUserToDelete(null);
      if (onRefreshUsers) {
        await onRefreshUsers();
      }
    } catch (err: any) {
      showToast?.(err.message || 'Gagal menghapus akun.', 'error');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Resolve Forgot Password Request
  const handleResolvePasswordReset = async () => {
    if (!selectedResetRequest) return;
    const isTargetHeadAdmin = availableUsers.some(
      (u: UserAccount) => u.username.toLowerCase() === selectedResetRequest.username.toLowerCase() && u.role === 'admin'
    );
    if (isTargetHeadAdmin && currentUser.role !== 'admin') {
      showToast?.('Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.', 'error');
      return;
    }
    const finalPassword = resolveNewPassword.trim() || generateRandomPassword();
    setIsResolvingReset(true);
    try {
      const res = await fetch(`/api/auth/password-reset-requests/${selectedResetRequest.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newPassword: finalPassword,
          resolvedBy: currentUser.name || currentUser.username,
          actor: currentUser,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menyelesaikan reset password');
      }
      showToast?.(`Reset password untuk ${selectedResetRequest.username} selesai! Password baru: ${finalPassword}`, 'success');
      setSelectedResetRequest(null);
      setResolveNewPassword('');
      if (onRefreshPasswordResetRequests) {
        await onRefreshPasswordResetRequests();
      }
      if (onRefreshUsers) {
        await onRefreshUsers();
      }
    } catch (err: any) {
      showToast?.(err.message || 'Gagal memproses reset password.', 'error');
    } finally {
      setIsResolvingReset(false);
    }
  };

  const handleOpenManageAccess = (user: UserAccount) => {
    setUserToManageAccess(user);
    setManagedRole(user.role === 'boas_counselor' ? 'counselor' : user.role);
    const isTargetAdmin = user.role === 'admin';
    setManagedPermissions({
      can_view_audit_trail: isTargetAdmin,
      can_create_account: user.permissions?.can_create_account ?? isTargetAdmin,
      can_reset_password: user.permissions?.can_reset_password ?? isTargetAdmin,
      can_manage_backup: user.permissions?.can_manage_backup ?? isTargetAdmin,
      can_delete_account: user.permissions?.can_delete_account ?? isTargetAdmin,
    });
    setIsManageAccessModalOpen(true);
  };

  const handleSaveManageAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userToManageAccess) return;
    setIsSavingAccess(true);
    try {
      const res = await fetch(`/api/auth/users/${userToManageAccess.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: managedRole,
          permissions: managedPermissions,
          actor: currentUser,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memperbarui hak akses pengguna.');
      }
      showToast?.(data.message || `Hak akses untuk ${userToManageAccess.name} berhasil diperbarui.`, 'success');
      if (onRefreshUsers) {
        await onRefreshUsers();
      }
      setIsManageAccessModalOpen(false);
      setUserToManageAccess(null);
    } catch (err: any) {
      showToast?.(err.message || 'Terjadi kesalahan saat menyimpan hak akses.', 'error');
    } finally {
      setIsSavingAccess(false);
    }
  };

  const scopedUsers = isHeadAdmin
    ? availableUsers
    : availableUsers.filter((u) => u.mode === lockedBackupScope);

  const filteredUsers = scopedUsers.filter((u) => {
    if (!isHeadAdmin || userFilterMode === 'ALL') return true;
    return u.mode === userFilterMode;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner with Sub-Navigation Tabs */}
      <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200">
        <div className="pb-4 border-b border-gray-100">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-7 h-7 text-[#3E0F8D]" />
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">
                Sistem & Audit Keamanan Terpadu
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-gray-600 max-w-3xl">
              {isHeadAdmin
                ? 'Pusat kendali privasi data rekam medis (BOAS), operasional pengasuhan anak (RUTH), manajemen akun pengguna staf/konselor/pengasuh, konfigurasi hak akses, dan snapshot cadangan terenkripsi AES-256-GCM.'
                : lockedBackupScope === 'BOAS'
                ? 'Pusat kendali privasi data rekam medis BOAS, manajemen akun staf/konselor BOAS, dan snapshot cadangan terenkripsi AES-256-GCM.'
                : 'Pusat kendali operasional pengasuhan anak RUTH, manajemen akun staf/pengasuh RUTH, dan snapshot cadangan terenkripsi AES-256-GCM.'}
            </p>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="flex items-center space-x-2 pt-4 overflow-x-auto">
          <button
            type="button"
            onClick={() => setCurrentSubTab('security')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
              currentSubTab === 'security'
                ? 'bg-[#3E0F8D] text-white shadow-xs'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Keamanan, Backup & Enkripsi Data</span>
          </button>

          <button
            type="button"
            id="tab-user-management"
            onClick={() => setCurrentSubTab('accounts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
              currentSubTab === 'accounts'
                ? 'bg-[#3E0F8D] text-white shadow-xs'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{isHeadAdmin ? 'Manajemen Akun BOAS & RUTH' : `Manajemen Akun ${lockedBackupScope}`}</span>
            <span className="text-[10px] bg-white/20 px-1.5 py-0.2 rounded-full font-bold">
              {scopedUsers.length}
            </span>
          </button>

          <button
            type="button"
            id="tab-password-reset"
            onClick={() => setCurrentSubTab('password-reset')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer relative ${
              currentSubTab === 'password-reset'
                ? 'bg-[#3E0F8D] text-white shadow-xs'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Permintaan Reset Password</span>
            {pendingResetCount > 0 && (
              <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full animate-pulse">
                {pendingResetCount} Menunggu
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* KEAMANAN, ENKRIPSI, BACKUP & INTEGRITAS                                   */}
      {/* ========================================================================= */}
      {currentSubTab === 'security' && (
        <div className="space-y-6">
          {/* Main Dual Grid: Backup Generator & Restore Console */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Card 1: Encrypted Backup Generator */}
            <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2 pb-4 border-b border-gray-100">
                  <div className="p-2 bg-purple-100 rounded-xl text-[#3E0F8D]">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 text-base">Buat Backup Database Terenkripsi</h3>
                    <p className="text-xs text-gray-500">Algoritma AES-256-GCM dengan PBKDF2-SHA256 &amp; Salt 128-bit</p>
                  </div>
                </div>

                <div className="mt-4 space-y-4 text-xs">
                  {isHeadAdmin && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1.5">
                        Pilih Cakupan Database Backup (Khusus Head Admin)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'ALL', label: 'BOAS & RUTH' },
                            { id: 'BOAS', label: 'BOAS Saja' },
                            { id: 'RUTH', label: 'RUTH Saja' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedBackupScope(opt.id)}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                              selectedBackupScope === opt.id
                                ? 'bg-[#3E0F8D] text-white border-[#3E0F8D] shadow-xs'
                                : 'bg-white text-gray-700 border-gray-200 hover:bg-purple-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-gray-700">
                        Kunci Enkripsi Master / Passphrase * (min. 8 karakter)
                      </label>
                      <button
                        type="button"
                        onClick={generateBackupPassphrase}
                        className="text-[11px] font-bold text-[#3E0F8D] hover:underline cursor-pointer"
                      >
                        Buat Passphrase Acak
                      </button>
                    </div>
                    <div className="relative">
                      <Key className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                      <input
                        id="backup-passphrase-input"
                        type={showBackupPassphrase ? 'text' : 'password'}
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        placeholder="Masukkan passphrase unik minimal 8 karakter..."
                        className="w-full pl-9 pr-9 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBackupPassphrase((p) => !p)}
                        className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-700 cursor-pointer"
                        title={showBackupPassphrase ? 'Sembunyikan' : 'Tampilkan'}
                      >
                        {showBackupPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Kunci ini mendrive derivasi kunci PBKDF2-SHA256 (100.000 iterasi). Simpan kunci ini dengan aman karena diperlukan saat memulihkan backup.
                    </p>
                  </div>

                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-600 space-y-1">
                    <p className="font-semibold text-gray-800">Cakupan Data Cadangan ({effectiveBackupScope === 'ALL' ? 'BOAS & RUTH' : effectiveBackupScope}):</p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                      {(effectiveBackupScope === 'ALL' || effectiveBackupScope === 'BOAS') && (
                        <li>Database BOAS (Klien, Calon Konselor, Daftar Konselor, Sesi PHI, GForm, Arsip BOAS &amp; Akun BOAS)</li>
                      )}
                      {(effectiveBackupScope === 'ALL' || effectiveBackupScope === 'RUTH') && (
                        <li>Database RUTH (Pengasuh, Bayi, Jadwal Shift, Arsip RUTH &amp; Akun RUTH)</li>
                      )}
                      {effectiveBackupScope === 'ALL' && (
                        <li>Log Audit Trail &amp; Kredensial Akun Ter-hash untuk pemulihan darurat lengkap</li>
                      )}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-100 space-y-3">
                <button
                  id="btn-create-backup"
                  onClick={handleCreateBackup}
                  disabled={isBackingUp || backupPassphrase.trim().length < 8}
                  className="w-full flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#2e096d] text-white py-2.5 rounded-xl font-bold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isBackingUp
                      ? 'Memproses Enkripsi AES-256...'
                      : `Generate & Download Backup ${effectiveBackupScope === 'ALL' ? 'BOAS & RUTH' : effectiveBackupScope}`}
                  </span>
                </button>

                {backupError && (
                  <p className="text-xs font-semibold text-rose-600">{backupError}</p>
                )}

                {backupResult && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs space-y-2">
                    <div className="flex items-center space-x-2 text-emerald-800 font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Backup {backupResult?.meta?.scope || effectiveBackupScope} Berhasil Dibuat! ({backupResult?.meta?.records_count || backupResult?.backup?.data_records_count || backupResult?.records_count || 0} records)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={downloadBackupFile}
                      className="w-full py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold text-xs flex items-center justify-center space-x-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Ulang File Cadangan (.json)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Restore Console + Device-Only JSON Reader */}
            <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2 pb-4 border-b border-gray-100">
                  <div className="p-2 bg-amber-100 rounded-xl text-amber-800">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 text-base">Pemulihan Basis Data</h3>
                    <p className="text-xs text-gray-500">Unggah file .json untuk dibaca di perangkat saja atau dipulihkan ke server</p>
                  </div>
                </div>

                <form onSubmit={handleRestore} className="mt-4 space-y-3.5 text-xs">
                  {/* Upload File JSON dari Perangkat */}
                  <div className="p-3 bg-purple-50/50 border border-dashed border-purple-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center space-x-2 min-w-0">
                      <FileJson className="w-5 h-5 text-[#3E0F8D] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-gray-800 truncate">
                          {restoreFileName ? restoreFileName : 'Unggah File Backup / Audit (.json)'}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          Dibaca di browser perangkat — tidak otomatis masuk ke database.
                        </p>
                      </div>
                    </div>
                    <label
                      htmlFor="restore-json-file-input"
                      className="px-3 py-1.5 bg-white hover:bg-purple-100 text-[#3E0F8D] border border-purple-300 rounded-lg font-bold text-[11px] cursor-pointer shrink-0 text-center transition-colors"
                    >
                      Pilih File .json
                    </label>
                    <input
                      id="restore-json-file-input"
                      type="file"
                      accept=".json,application/json"
                      onChange={handleLocalJsonFileUpload}
                      className="hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Kunci Passphrase Dekripsi * <span className="font-normal text-gray-400">(untuk file backup terenkripsi)</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showRestorePassphrase ? 'text' : 'password'}
                        value={restorePassphrase}
                        onChange={(e) => setRestorePassphrase(e.target.value)}
                        placeholder="Masukkan passphrase yang digunakan saat backup dibuat..."
                        className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRestorePassphrase((p) => !p)}
                        className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-700 cursor-pointer"
                        title={showRestorePassphrase ? 'Sembunyikan' : 'Tampilkan'}
                      >
                        {showRestorePassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-gray-700">
                        Isi File JSON / Backup Terenkripsi *
                      </label>
                      {restorePayload && (
                        <button
                          type="button"
                          onClick={() => {
                            setRestorePayload('');
                            setRestoreFileName(null);
                            setLocalViewerError(null);
                          }}
                          className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                        >
                          Bersihkan
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      value={restorePayload}
                      onChange={(e) => setRestorePayload(e.target.value)}
                      placeholder='Pilih file .json di atas atau tempelkan isi JSON backup di sini...'
                      className="w-full p-2.5 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </form>
              </div>

              <div className="mt-5 pt-4 border-t border-gray-100 space-y-2.5">
                {/* Option 1: Device-only inspection without DB upload */}
                <button
                  id="btn-inspect-local-json"
                  type="button"
                  onClick={handleInspectLocalJson}
                  disabled={isReadingLocalJson || !restorePayload.trim()}
                  className="w-full flex items-center justify-center space-x-2 bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 rounded-xl font-bold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Laptop className="w-4 h-4" />
                  <span>
                    {isReadingLocalJson
                      ? 'Mendekripsi di Perangkat...'
                      : 'Buka & Baca File JSON di Perangkat Saja (Tanpa Upload ke Database)'}
                  </span>
                </button>

                {/* Option 2: Server DB Restore */}
                <button
                  id="btn-open-restore-confirm"
                  type="button"
                  onClick={handleRestore}
                  disabled={isRestoring || !restorePayload.trim() || !restorePassphrase}
                  className="w-full flex items-center justify-center space-x-2 bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl font-bold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Server className="w-4 h-4" />
                  <span>
                    {isRestoring
                      ? 'Memverifikasi...'
                      : `Pulihkan ke Database (${isHeadAdmin ? 'BOAS & RUTH' : lockedBackupScope})...`}
                  </span>
                </button>

                {localViewerError && (
                  <p className="text-xs font-semibold text-rose-600 text-center mt-1">
                    {localViewerError}
                  </p>
                )}

                {restoreStatus && (
                  <p className="text-xs font-semibold text-center text-gray-700 mt-1">
                    {restoreStatus}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Database Schema Visualizer (dbdiagram) */}
          <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2">
                <Database className="w-5 h-5 text-[#3E0F8D]" />
                <h3 className="font-bold text-gray-900 text-base">
                  Arsitektur Basis Data Relasional (dbdiagram Schema)
                </h3>
              </div>

              <div className="flex items-center space-x-1 bg-gray-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveSchemaTab('tables')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    activeSchemaTab === 'tables' ? 'bg-white text-[#3E0F8D] shadow-xs' : 'text-gray-600'
                  }`}
                >
                  Tabel ({DBDATAGRAM_TABLES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSchemaTab('relations')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    activeSchemaTab === 'relations' ? 'bg-white text-[#3E0F8D] shadow-xs' : 'text-gray-600'
                  }`}
                >
                  Relasi FK ({DBDATAGRAM_RELATIONS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSchemaTab('ddl')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    activeSchemaTab === 'ddl' ? 'bg-white text-[#3E0F8D] shadow-xs' : 'text-gray-600'
                  }`}
                >
                  SQL DDL Script
                </button>
              </div>
            </div>

            {/* Tab 1: Tables Schema Details */}
            {activeSchemaTab === 'tables' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 space-y-1">
                  <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-1">
                    Pilih Entitas Tabel:
                  </span>
                  <div className="space-y-1 max-h-[380px] overflow-y-auto pr-1">
                    {DBDATAGRAM_TABLES.map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        onClick={() => setSelectedSchemaTable(t.name)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-mono transition-all flex items-center justify-between ${
                          selectedSchemaTable === t.name
                            ? 'bg-[#3E0F8D] text-white font-bold shadow-xs'
                            : 'bg-gray-50 hover:bg-gray-100 text-gray-800'
                        }`}
                      >
                        <span className="truncate">{t.name}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          selectedSchemaTable === t.name ? 'bg-[#5b24b8] text-white' : 'bg-gray-200 text-gray-600'
                        }`}>
                          {t.columns.length} col
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-8">
                  {(() => {
                    const currentTable = DBDATAGRAM_TABLES.find((t) => t.name === selectedSchemaTable) || DBDATAGRAM_TABLES[0];
                    return (
                      <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50">
                        <div className="flex items-center justify-between pb-3 border-b border-gray-200 mb-3">
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-mono text-sm font-bold text-[#3E0F8D]">
                                Table {currentTable.name}
                              </span>
                              <span className="text-[10px] bg-purple-100 text-[#3E0F8D] px-2 py-0.5 rounded-full font-bold">
                                {currentTable.category}
                              </span>
                            </div>
                            <p className="text-xs text-gray-600 mt-0.5">{currentTable.description}</p>
                          </div>
                        </div>

                        <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-white text-gray-600 border-b border-gray-200 sticky top-0">
                                <th className="p-2 font-bold">Kolom</th>
                                <th className="p-2 font-bold">Tipe Data</th>
                                <th className="p-2 font-bold">Atribut</th>
                                <th className="p-2 font-bold">Catatan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200 font-mono text-[11px]">
                              {currentTable.columns.map((col, idx) => (
                                <tr key={idx} className="hover:bg-white transition-colors">
                                  <td className="p-2 font-semibold text-gray-900">
                                    {col.name}
                                    {col.primaryKey && (
                                      <span className="ml-1.5 text-[9px] bg-amber-100 text-amber-900 px-1 py-0.5 rounded font-sans font-bold">
                                        PK
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2 text-purple-700">{col.type}</td>
                                  <td className="p-2">
                                    {col.foreignKey ? (
                                      <span className="text-[10px] text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200 font-sans">
                                        FK → {typeof col.foreignKey === 'object' ? `${col.foreignKey.table}.${col.foreignKey.column}` : String(col.foreignKey)}
                                      </span>
                                    ) : col.nullable ? (
                                      <span className="text-[10px] text-gray-400 font-sans">nullable</span>
                                    ) : (
                                      <span className="text-[10px] text-gray-700 font-sans font-bold">not null</span>
                                    )}
                                  </td>
                                  <td className="p-2 text-gray-500 font-sans text-[11px]">{col.note || '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Tab 2: Foreign Key Relations */}
            {activeSchemaTab === 'relations' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-purple-50 text-[#3E0F8D] font-bold border-b border-purple-100">
                      <th className="p-2.5">Tabel Sumber</th>
                      <th className="p-2.5">Kolom FK</th>
                      <th className="p-2.5">Relasi</th>
                      <th className="p-2.5">Tabel Tujuan</th>
                      <th className="p-2.5">Kolom Target</th>
                      <th className="p-2.5">Keterangan / Fungsi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-700 font-mono text-[11px]">
                    {DBDATAGRAM_RELATIONS.map((rel, idx) => (
                      <tr key={idx} className="hover:bg-gray-50 transition-colors">
                        <td className="p-2.5 font-bold text-gray-900">{rel.fromTable}</td>
                        <td className="p-2.5 text-purple-700">{rel.fromColumn}</td>
                        <td className="p-2.5 font-sans font-bold text-gray-400">→</td>
                        <td className="p-2.5 font-bold text-[#3E0F8D]">{rel.toTable}</td>
                        <td className="p-2.5 text-purple-700">{rel.toColumn}</td>
                        <td className="p-2.5 font-sans text-gray-600 text-xs">{rel.note || 'Foreign Key Constraint'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 3: DDL SQL */}
            {activeSchemaTab === 'ddl' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-600">
                    Skrip SQL DDL standar PostgreSQL yang dapat dieksekusi langsung pada Cloud SQL atau PostgreSQL database:
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyDdl}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#3E0F8D] hover:bg-[#2e096d] text-white text-xs font-semibold rounded-xl transition-all shadow-xs cursor-pointer"
                  >
                    {isCopiedDdl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Tersalin ke Clipboard!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Script SQL</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 bg-gray-900 text-emerald-300 rounded-xl text-[11px] font-mono overflow-x-auto max-h-[350px] leading-relaxed border border-gray-800">
                  {generateSqlDdlSchema()}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MANAJEMEN AKUN BOAS & RUTH (NEW USER REGISTRATION)                        */}
      {/* ========================================================================= */}
      {currentSubTab === 'accounts' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Header Card */}
          <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <Users className="w-6 h-6 text-[#3E0F8D]" />
                <h3 className="text-base font-extrabold text-[#3E0F8D]">
                  {isHeadAdmin
                    ? 'Manajemen Akun Pengguna (BOAS & RUTH)'
                    : `Manajemen Akun Pengguna ${lockedBackupScope}`}
                </h3>
              </div>
              <p className="text-xs text-gray-600 mt-1 max-w-2xl">
                {isHeadAdmin
                  ? 'Wewenang Administrator: Admin BOAS dan Admin RUTH dapat membuat akun baru untuk staf konselor atau pengasuh yayasan.'
                  : lockedBackupScope === 'BOAS'
                  ? 'Wewenang Administrator BOAS: Mengelola dan membuat akun baru khusus staf & konselor BOAS Peduli Generasi.'
                  : 'Wewenang Administrator RUTH: Mengelola dan membuat akun baru khusus staf, koordinator, dan pengasuh Yayasan RUTH Bandung.'}
              </p>
            </div>

            <div className="flex items-center space-x-3 shrink-0">
              {currentUser.role === 'admin' ||
              currentUser.role === 'counselor_boas' ||
              Boolean(currentUser.permissions?.can_create_account) ? (
                <button
                  type="button"
                  id="btn-open-create-account"
                  onClick={() => {
                    setNewUserData(getDefaultNewUserForm());
                    setIsCreateUserModalOpen(true);
                  }}
                  className="flex items-center space-x-1.5 px-4 py-2.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#E4DA72]" />
                  <span>
                    {isHeadAdmin
                      ? 'Buat Akun Baru (BOAS / RUTH)'
                      : currentUser.role === 'counselor_boas'
                      ? 'Buat Akun Konselor'
                      : `Buat Akun Baru (${lockedBackupScope})`}
                  </span>
                </button>
              ) : (
                <div className="px-3 py-2 bg-gray-100 text-gray-500 rounded-xl text-xs font-semibold border border-gray-200 flex items-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 text-gray-400" />
                  <span>Pembuatan Akun (Wewenang Head Admin)</span>
                </div>
              )}
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            {isHeadAdmin ? (
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-600">Filter Yayasan:</span>
                <button
                  type="button"
                  onClick={() => setUserFilterMode('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    userFilterMode === 'ALL'
                      ? 'bg-[#3E0F8D] text-white shadow-xs'
                      : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Semua ({scopedUsers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilterMode('BOAS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    userFilterMode === 'BOAS'
                      ? 'bg-[#3E0F8D] text-white shadow-xs'
                      : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  BOAS Peduli Generasi ({scopedUsers.filter((u) => u.mode === 'BOAS').length})
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilterMode('RUTH')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    userFilterMode === 'RUTH'
                      ? 'bg-[#3E0F8D] text-white shadow-xs'
                      : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Yayasan RUTH Bandung ({scopedUsers.filter((u) => u.mode === 'RUTH').length})
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-gray-600">Ruang Lingkup Yayasan:</span>
                <span className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#3E0F8D] text-white shadow-xs">
                  {lockedBackupScope === 'BOAS'
                    ? `BOAS Peduli Generasi (${scopedUsers.length})`
                    : `Yayasan RUTH Bandung (${scopedUsers.length})`}
                </span>
              </div>
            )}

            <p className="text-[11px] text-gray-500">
              Menampilkan {filteredUsers.length} akun pengguna terdaftar.
            </p>
          </div>

          {/* Accounts Table */}
          <div className="bg-white rounded-2xl shadow-xs border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50/80 text-gray-600 font-bold border-b border-gray-200 uppercase tracking-wider text-[11px]">
                    <th className="p-3.5">Pengguna & Username</th>
                    <th className="p-3.5">Yayasan / Mode</th>
                    <th className="p-3.5">Hak Akses / Peran</th>
                    <th className="p-3.5">Email Kontak</th>
                    <th className="p-3.5">Terdaftar Sejak</th>
                    <th className="p-3.5 text-right">Aksi Administrator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-800">
                  {filteredUsers.map((user) => {
                    const isHeadAdminUser = currentUser.role === 'admin';
                    const isSelf = user.id === currentUser.id;
                    const isTargetHeadAdmin = user.role === 'admin';
                    const isTargetNormalAdmin =
                      user.role === 'counselor_boas' ||
                      user.role === 'counselor_ruth' ||
                      (user.account_type === 'admin' && !isTargetHeadAdmin);

                    // Head Admin can delete normal admins (Both Admin BOAS & Admin RUTH) and other staff.
                    // Normal admin cannot delete Head Admin or other normal admins.
                    const canDeleteThisUser = !isSelf && !isTargetHeadAdmin && (isHeadAdminUser || (Boolean(currentUser.permissions?.can_delete_account) && !isTargetNormalAdmin));

                    return (
                      <tr key={user.id} className="hover:bg-purple-50/30 transition-colors">
                        <td className="p-3.5">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-8 h-8 rounded-full bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-bold text-xs shrink-0">
                              {user.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-gray-900 text-xs flex items-center space-x-1.5">
                                <span>{user.name}</span>
                                {isTargetHeadAdmin && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold">
                                    Head Admin
                                  </span>
                                )}
                                {isTargetNormalAdmin && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-100 text-[#3E0F8D] border border-purple-200 font-bold">
                                    {user.role === 'counselor_boas' ? 'Admin BOAS' : 'Admin RUTH'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-500 font-mono">
                                @{user.username}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="p-3.5">
                          {user.mode === 'BOAS' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-[#3E0F8D] border border-purple-200">
                              BOAS (Konseling)
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              RUTH (Pengasuhan Bayi)
                            </span>
                          )}
                        </td>

                        <td className="p-3.5">
                          <div>
                            <span className="font-medium text-xs text-gray-700">
                              {user.role === 'admin'
                                ? 'Head Admin'
                                : user.role === 'boas_counselor' || user.role === 'counselor'
                                ? 'Konselor'
                                : user.role === 'counselor_boas'
                                ? 'Admin BOAS'
                                : user.role === 'counselor_ruth'
                                ? 'Admin RUTH'
                                : user.role === 'ruth_coordinator'
                                ? 'Koordinator Pengasuh / Relawan'
                                : user.role}
                            </span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {user.role === 'admin' && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  Eksklusif Audit Trail
                                </span>
                              )}
                              {user.permissions?.can_create_account && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                                  + Buat Akun
                                </span>
                              )}
                              {user.permissions?.can_reset_password && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
                                  + Reset Pass
                                </span>
                              )}
                              {user.permissions?.can_manage_backup && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                  + Backup
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="p-3.5 text-gray-600">
                          <div>{user.email || <span className="text-gray-400 italic">Tidak ada email</span>}</div>
                          {(() => {
                            const isRuthOnly = user.role === 'counselor_ruth' || user.role === 'ruth_coordinator';
                            const linked = !isRuthOnly
                              ? daftarKonselor.find((k) => k.account_id && String(k.account_id) === String(user.id))
                              : null;
                            return linked ? (
                              <span className="mt-1 inline-flex items-center space-x-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                <Link2 className="w-2.5 h-2.5" />
                                <span>Konselor: {linked.posisi || linked.nama}</span>
                              </span>
                            ) : null;
                          })()}
                        </td>

                        <td className="p-3.5 text-gray-500 text-[11px]">
                          {user.created_at ? formatDate(user.created_at) : 'Bawaan Sistem'}
                        </td>

                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end space-x-1.5">
                            {isHeadAdminUser && (
                              <button
                                type="button"
                                onClick={() => handleOpenManageAccess(user)}
                                title="Kelola Peran & Wewenang Hak Akses Akun"
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg text-[11px] font-bold border border-amber-300 transition-colors flex items-center space-x-1 cursor-pointer"
                              >
                                <Sliders className="w-3 h-3 text-amber-700" />
                                <span>Kelola Akses</span>
                              </button>
                            )}

                            {(() => {
                              const canResetThisUser = isHeadAdminUser || (!isTargetHeadAdmin && Boolean(currentUser.permissions?.can_reset_password));
                              return canResetThisUser ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedUserForPasswordReset(user);
                                    setNewDirectPassword('');
                                    setIsResetPasswordModalOpen(true);
                                  }}
                                  title="Reset Password Akun Ini"
                                  className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-[#3E0F8D] rounded-lg text-[11px] font-bold border border-purple-200 transition-colors flex items-center space-x-1 cursor-pointer"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span>Reset Password</span>
                                </button>
                              ) : (
                                <span
                                  title={isTargetHeadAdmin ? 'Hanya Head Admin yang dapat mereset password akun Head Admin' : 'Wewenang reset password dibatasi Head Admin'}
                                  className="px-2.5 py-1 bg-gray-100 text-gray-400 rounded-lg text-[11px] font-semibold border border-gray-200 flex items-center space-x-1 cursor-not-allowed select-none"
                                >
                                  <Lock className="w-3 h-3 text-gray-400" />
                                  <span>Terkunci</span>
                                </span>
                              );
                            })()}

                            {canDeleteThisUser ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(user)}
                                title={
                                  isTargetNormalAdmin
                                    ? `Hapus Akun ${user.role === 'counselor_boas' ? 'Admin BOAS' : 'Admin RUTH'} (Wewenang Head Admin)`
                                    : 'Hapus Akun Pengguna'
                                }
                                className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : isTargetHeadAdmin ? (
                              <span
                                title="Akun Head Admin utama sistem terproteksi dari penghapusan"
                                className="p-1 text-gray-300 cursor-not-allowed select-none"
                              >
                                <Lock className="w-3.5 h-3.5 text-gray-300" />
                              </span>
                            ) : isSelf ? (
                              <span
                                title="Tidak dapat menghapus akun Anda sendiri yang sedang aktif"
                                className="p-1 text-gray-300 cursor-not-allowed select-none"
                              >
                                <Lock className="w-3.5 h-3.5 text-gray-300" />
                              </span>
                            ) : (
                              <span
                                title="Hanya Head Admin yang berhak menghapus akun Admin normal"
                                className="p-1 text-gray-300 cursor-not-allowed select-none"
                              >
                                <Lock className="w-3.5 h-3.5 text-gray-300" />
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PERMINTAAN RESET PASSWORD DARI HALAMAN LOGIN                              */}
      {/* ========================================================================= */}
      {currentSubTab === 'password-reset' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <KeyRound className="w-6 h-6 text-[#3E0F8D]" />
                <h3 className="text-base font-extrabold text-[#3E0F8D]">
                  Antrian Permintaan Reset Password
                </h3>
              </div>
              <p className="text-xs text-gray-600 mt-1 max-w-2xl">
                Notifikasi masuk dari pengguna yang menekan tombol <strong>Forgot Password</strong> di tab login.{' '}
                {isHeadAdmin
                  ? 'Permintaan akun Admin diarahkan khusus ke Head Admin, akun BOAS ke Admin BOAS, dan akun RUTH ke Admin RUTH.'
                  : `Admin ${lockedBackupScope} hanya menerima permintaan reset password untuk akun ${lockedBackupScope}.`}
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (onRefreshPasswordResetRequests) await onRefreshPasswordResetRequests();
                showToast?.('Daftar permintaan reset berhasil refresh.', 'success');
              }}
              className="flex items-center space-x-1.5 px-3 py-2 bg-purple-50 hover:bg-purple-100 text-[#3E0F8D] rounded-xl text-xs font-bold border border-purple-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {scopedResetRequests.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl shadow-xs border border-gray-200 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
              <h4 className="font-extrabold text-sm text-gray-900">
                Tidak Ada Permintaan Reset Password Aktif
              </h4>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Semua akun pengguna beroperasi normal. Jika staf lupa kata sandi di halaman login, permohonan mereka akan muncul di sini secara otomatis.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {scopedResetRequests.map((req) => {
                const isPending = req.status === 'Menunggu Reset';
                return (
                  <div
                    key={req.id}
                    className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                      isPending
                        ? 'bg-amber-50/70 border-amber-300 shadow-xs'
                        : 'bg-white border-gray-200 shadow-2xs opacity-80'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono text-gray-400 block mb-0.5">
                            ID: {req.id}
                          </span>
                          <h4 className="font-extrabold text-sm text-gray-900 flex items-center space-x-1.5">
                            <span>Akun: @{req.username}</span>
                            {req.mode && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-100 text-[#3E0F8D] border border-purple-200">
                                {req.mode === 'HEAD_ADMIN' ? 'HEAD ADMIN' : req.mode}
                              </span>
                            )}
                          </h4>
                        </div>

                        {isPending ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
                            Menunggu Reset
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            Selesai Direset
                          </span>
                        )}
                      </div>

                      <div className="mt-3 p-3 bg-white/90 rounded-xl border border-gray-200/80 text-xs space-y-1.5">
                        <div className="flex items-center justify-between text-gray-500 text-[11px]">
                          <span>Waktu Pengajuan:</span>
                          <span className="font-medium text-gray-700">{formatDate(req.created_at)}</span>
                        </div>
                        {req.email && (
                          <div className="flex items-center justify-between text-gray-500 text-[11px]">
                            <span>Email Kontak:</span>
                            <span className="font-mono text-gray-800">{req.email}</span>
                          </div>
                        )}
                        {req.catatan?.trim() &&
                          req.catatan.trim() !== 'Permintaan reset password diajukan dari halaman login.' && (
                            <div className="text-gray-700 text-xs pt-1 border-t border-gray-100">
                              <span className="text-gray-400 text-[10px] block">Catatan Pengguna:</span>
                              <p className="italic text-gray-800 mt-0.5 leading-snug">
                                "{req.catatan.trim()}"
                              </p>
                            </div>
                          )}
                      </div>

                      {req.resolved_at && (
                        <div className="mt-2 text-[10px] text-emerald-800 font-semibold flex items-center space-x-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            Direset oleh {req.resolved_by || 'Admin'} pada {formatDate(req.resolved_at)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-200 flex items-center justify-end space-x-2">
                      {isPending ? (() => {
                        const isReqAdmin =
                          req.mode === 'HEAD_ADMIN' ||
                          availableUsers.some(
                            (u: UserAccount) =>
                              u.username.toLowerCase() === req.username.toLowerCase() &&
                              (u.role === 'admin' ||
                                u.role === 'counselor_boas' ||
                                u.role === 'counselor_ruth' ||
                                u.account_type === 'admin')
                          );
                        const canResolveThisRequest = !isReqAdmin || currentUser.role === 'admin';
                        return canResolveThisRequest ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedResetRequest(req);
                              setResolveNewPassword(generateRandomPassword());
                            }}
                            className="px-3.5 py-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#E4DA72]" />
                            <span>Setel Password Baru</span>
                          </button>
                        ) : (
                          <span
                            title="Hanya Head Admin yang dapat memproses reset password akun Admin / Head Admin"
                            className="px-3 py-1.5 bg-gray-100 text-gray-400 rounded-xl text-xs font-semibold border border-gray-200 flex items-center space-x-1.5 cursor-not-allowed select-none"
                          >
                            <Lock className="w-3.5 h-3.5 text-gray-400" />
                            <span>Khusus Head Admin</span>
                          </span>
                        );
                      })() : (
                        <span className="text-[11px] text-gray-500 font-medium">
                          Sudah ditangani
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: BUAT AKUN BARU BOAS / RUTH                                       */}
      {/* ========================================================================= */}
      {isCreateUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-purple-200 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-bold">
                  <UserPlus className="w-5 h-5 text-[#3E0F8D]" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Buat Akun Pengguna Baru
                  </h3>
                  <p className="text-xs text-gray-500">
                    {isHeadAdmin
                      ? 'Admin BOAS & Admin RUTH'
                      : lockedBackupScope === 'BOAS'
                      ? 'Khusus Pembuatan Akun Konselor'
                      : 'Khusus Yayasan RUTH Bandung'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateUserModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNewUser} className="py-4 space-y-3.5 text-xs">
              {/* Yayasan Mode Selection */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Basis Yayasan / Modul Akun *
                </label>
                {isHeadAdmin ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNewUserData((prev) => ({
                          ...prev,
                          mode: 'BOAS',
                        }));
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        newUserData.mode === 'BOAS'
                          ? 'bg-purple-50 border-[#3E0F8D] text-[#3E0F8D] font-bold shadow-xs'
                          : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <Building2 className="w-4 h-4" />
                        <span>BOAS Peduli Generasi</span>
                      </div>
                      <span className="text-[10px] text-gray-500 font-normal block mt-0.5">
                        Konseling Kesehatan Mental
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewUserData((prev) => ({
                          ...prev,
                          mode: 'RUTH',
                        }));
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        newUserData.mode === 'RUTH'
                          ? 'bg-purple-50 border-[#3E0F8D] text-[#3E0F8D] font-bold shadow-xs'
                          : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <Building2 className="w-4 h-4" />
                        <span>Yayasan RUTH</span>
                      </div>
                      <span className="text-[10px] text-gray-500 font-normal block mt-0.5">
                        Perawatan Bayi
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl border bg-purple-50 border-[#3E0F8D] text-[#3E0F8D] font-bold shadow-xs flex items-center justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Building2 className="w-4 h-4" />
                        <span>{lockedBackupScope === 'BOAS' ? 'BOAS Peduli Generasi' : 'Yayasan RUTH Bandung'}</span>
                      </div>
                      <span className="text-[10px] text-gray-600 font-normal block mt-0.5">
                        {lockedBackupScope === 'BOAS'
                          ? 'Konseling Kesehatan Mental (Terkunci sesuai akun BOAS)'
                          : 'Perawatan Bayi & Pengasuhan (Terkunci sesuai akun RUTH)'}
                      </span>
                    </div>
                    <Lock className="w-4 h-4 text-[#3E0F8D] shrink-0" />
                  </div>
                )}
              </div>

              {/* Full Name */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Nama Lengkap Pengguna *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Kak Sarah Pramudita, S.Psi."
                  value={newUserData.name}
                  onChange={(e) => setNewUserData({ ...newUserData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              {/* Username */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Username Login *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: KakSarah (tanpa spasi)"
                  value={newUserData.username}
                  onChange={(e) => setNewUserData({ ...newUserData, username: e.target.value.replace(/\s+/g, '') })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-gray-700">
                    Kata Sandi (Password) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewUserData({ ...newUserData, password: generateRandomPassword() })}
                    className="text-[11px] text-[#3E0F8D] hover:underline font-bold"
                  >
                    Generate Password Aman
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewUserPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={newUserData.password}
                    onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })}
                    className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewUserPassword(!showNewUserPassword)}
                    className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    {showNewUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Role Selection - Konselor is unified for both BOAS & RUTH */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Peran & Hak Akses *
                </label>
                <select
                  value={newUserData.role}
                  onChange={(e) => {
                    const r = e.target.value as UserRole;
                    const nextMode =
                      r === 'counselor_ruth' || r === 'ruth_coordinator'
                        ? 'RUTH'
                        : r === 'counselor_boas' || r === 'boas_counselor' || r === 'counselor'
                        ? 'BOAS'
                        : newUserData.mode;
                    setNewUserData({
                      ...newUserData,
                      role: r,
                      mode: nextMode,
                      account_type: r === 'admin' || r === 'counselor_boas' || r === 'counselor_ruth' ? 'admin' : 'counselor',
                    });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                >
                  {(isHeadAdmin || lockedBackupScope === 'BOAS') && (
                    <option value="counselor">Konselor (Dashboard Kalender & Laporan Konseling)</option>
                  )}
                  {isHeadAdmin && (
                    <option value="admin">Head Admin</option>
                  )}
                  {isHeadAdmin && (
                    <option value="counselor_boas">Admin BOAS</option>
                  )}
                  {isHeadAdmin && (
                    <option value="counselor_ruth">Admin RUTH (Pengasuhan Bayi - Bukan Konselor)</option>
                  )}
                  {(isHeadAdmin || lockedBackupScope === 'RUTH') && (
                    <option value="ruth_coordinator">Koordinator Pengasuh / Relawan (RUTH - Bukan Konselor)</option>
                  )}
                </select>
                {newUserData.role === 'counselor_ruth' || newUserData.role === 'ruth_coordinator' ? (
                  <div className="mt-1.5 p-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex items-center space-x-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                    <span>
                      <strong>Admin / Koordinator RUTH (Pengasuhan Bayi):</strong> Peran ini khusus mengelola operasional RUTH (pengasuh &amp; bayi) dan <strong>tidak</strong> didaftarkan ke Daftar Konselor.
                    </span>
                  </div>
                ) : (
                  <div className="mt-1.5 p-2 bg-purple-50 border border-purple-100 rounded-lg text-[11px] text-[#3E0F8D] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#3E0F8D]" />
                    <span>
                      <strong>Profil Konselor:</strong> Akun ini otomatis terhubung dengan data di tab Daftar Konselor.
                    </span>
                  </div>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Alamat Email (Opsional)
                </label>
                <input
                  type="email"
                  placeholder="nama.anda@rumahruth.or.id"
                  value={newUserData.email}
                  onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              {/* Data Profil Konselor (Terhubung ke Akun - Khusus Konselor & Admin BOAS) */}
              {newUserData.role !== 'counselor_ruth' && newUserData.role !== 'ruth_coordinator' && (
                <div className="p-3 bg-purple-50/60 border border-purple-200 rounded-xl space-y-2.5">
                  <p className="text-[11px] font-extrabold text-[#3E0F8D] uppercase tracking-wider flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Data Profil Konselor (Terhubung Otomatis)</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Jenis Kelamin</label>
                      <select
                        value={newUserData.kelamin}
                        onChange={(e) => setNewUserData({ ...newUserData, kelamin: e.target.value as 'L' | 'P' })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="P">Perempuan</option>
                        <option value="L">Laki-laki</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">No. WhatsApp</label>
                      <input
                        type="text"
                        placeholder="08xxxxxxxxxx"
                        value={newUserData.no_wa}
                        onChange={(e) => setNewUserData({ ...newUserData, no_wa: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Posisi / Jabatan</label>
                      <input
                        type="text"
                        placeholder="Konselor"
                        value={newUserData.posisi}
                        onChange={(e) => setNewUserData({ ...newUserData, posisi: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Bidang Keahlian</label>
                      <input
                        type="text"
                        placeholder="Contoh: Keluarga, Remaja"
                        value={newUserData.keahlian_spesialisasi}
                        onChange={(e) => setNewUserData({ ...newUserData, keahlian_spesialisasi: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Tempat &amp; Tgl Lahir</label>
                      <input
                        type="text"
                        placeholder="Kota, DD Bulan YYYY"
                        value={newUserData.tempat_tgl_lahir}
                        onChange={(e) => setNewUserData({ ...newUserData, tempat_tgl_lahir: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Alamat Domisili</label>
                      <input
                        type="text"
                        placeholder="Alamat lengkap"
                        value={newUserData.alamat}
                        onChange={(e) => setNewUserData({ ...newUserData, alamat: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsCreateUserModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNewUser}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingNewUser ? 'Menyimpan Akun...' : 'Simpan & Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: RESET PASSWORD LANGSUNG (ADMIN ACTION)                           */}
      {/* ========================================================================= */}
      {isResetPasswordModalOpen && selectedUserForPasswordReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-purple-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-bold">
                  <KeyRound className="w-5 h-5 text-[#3E0F8D]" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Reset Password Pengguna
                  </h3>
                  <p className="text-xs text-gray-500">
                    Akun: <strong>@{selectedUserForPasswordReset.username}</strong> ({selectedUserForPasswordReset.name})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsResetPasswordModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-3.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-gray-700">Password Baru *</label>
                  <button
                    type="button"
                    onClick={() => setNewDirectPassword(generateRandomPassword())}
                    className="text-[11px] text-[#3E0F8D] hover:underline font-bold"
                  >
                    Generate Password Acak
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showDirectPassword ? 'text' : 'password'}
                    required
                    value={newDirectPassword}
                    onChange={(e) => setNewDirectPassword(e.target.value)}
                    placeholder="Ketik password baru pengguna..."
                    className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDirectPassword(!showDirectPassword)}
                    className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    {showDirectPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 mt-1">
                  Pengguna dapat langsung menggunakan password ini untuk masuk di tab login.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsResetPasswordModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!newDirectPassword || newDirectPassword.length < 4}
                  onClick={handleUpdateDirectPassword}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Simpan Password Baru
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: SELESAIKAN PERMINTAAN RESET (DARI HALAMAN LOGIN)                 */}
      {/* ========================================================================= */}
      {selectedResetRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-purple-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-bold">
                  <KeyRound className="w-5 h-5 text-[#3E0F8D]" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Proses Reset Password Pengguna
                  </h3>
                  <p className="text-xs text-gray-500">
                    Permintaan untuk: <strong>@{selectedResetRequest.username}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResetRequest(null)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-3.5 text-xs">
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-700 space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-gray-500">Waktu Pengajuan:</span>
                  <span className="font-medium">{formatDate(selectedResetRequest.created_at)}</span>
                </div>
                <div className="text-[11px]">
                  <span className="text-gray-500">Catatan:</span>
                  <p className="italic text-gray-800 mt-0.5">
                    "{selectedResetRequest.catatan || 'Lupa kata sandi dari login'}"
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-gray-700">Tentukan Password Baru *</label>
                  <button
                    type="button"
                    onClick={() => setResolveNewPassword(generateRandomPassword())}
                    className="text-[11px] text-[#3E0F8D] hover:underline font-bold"
                  >
                    Generate Acak
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={resolveNewPassword}
                  onChange={(e) => setResolveNewPassword(e.target.value)}
                  placeholder="Ketik password baru pengguna..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Password ini akan segera aktif di database dan dapat digunakan pengguna untuk login kembali.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setSelectedResetRequest(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isResolvingReset || !resolveNewPassword.trim()}
                  onClick={handleResolvePasswordReset}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isResolvingReset ? 'Menyimpan...' : 'Selesaikan & Terapkan Password'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Database Restore Modal */}
      {isConfirmRestoreOpen && (
        <div
          id="confirm-db-restore-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-amber-200 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center border border-amber-200 shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Konfirmasi Pemulihan Database
                  </h3>
                  <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    Peringatan Sistem
                  </span>
                </div>
              </div>
            </div>

            <div className="py-4 space-y-3">
              <p className="text-sm text-gray-700">
                Apakah Anda yakin ingin memulihkan seluruh basis data dari file cadangan terenkripsi ini?
              </p>
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-start space-x-2 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <p>
                  Data aktif saat ini akan digantikan oleh snapshot cadangan yang didekripsi. Pastikan kunci passphrase dan file backup sudah benar.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setIsConfirmRestoreOpen(false)}
                disabled={isRestoring}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeConfirmedRestore}
                disabled={isRestoring}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Server className="w-3.5 h-3.5" />
                <span>{isRestoring ? 'Memulihkan...' : 'Ya, Pulihkan Database'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: KONFIRMASI HAPUS PENGGUNA                                         */}
      {/* ========================================================================= */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Hapus Akun Pengguna
                  </h3>
                  <p className="text-xs text-gray-500">
                    Konfirmasi pencabutan akun pengguna
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={isDeletingUser}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-3 text-xs">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 font-medium">
                {userToDelete.role === 'counselor_boas' || userToDelete.role === 'counselor_ruth' || userToDelete.account_type === 'admin' ? (
                  <p className="font-bold">
                    PERINGATAN HEAD ADMIN: Anda akan menghapus akun {userToDelete.role === 'counselor_boas' ? 'Admin BOAS' : 'Admin RUTH'} <strong>@{userToDelete.username}</strong> ({userToDelete.name}). Tindakan ini akan mencabut seluruh akses administrasi yayasan.
                  </p>
                ) : (
                  <p>
                    Apakah Anda yakin ingin menghapus akun <strong>@{userToDelete.username}</strong> ({userToDelete.name})? Tindakan ini tidak dapat dibatalkan.
                  </p>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={isDeletingUser}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingUser ? 'Menghapus...' : 'Ya, Hapus Akun'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: KELOLA PERAN & HAK AKSES PENGGUNA (HEAD ADMIN ONLY)              */}
      {/* ========================================================================= */}
      {isManageAccessModalOpen && userToManageAccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-amber-300 animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold">
                  <Sliders className="w-5 h-5 text-amber-800" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Kelola Peran & Hak Akses Akun
                  </h3>
                  <p className="text-xs text-gray-500">
                    Akun: <strong>@{userToManageAccess.username}</strong> ({userToManageAccess.name})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsManageAccessModalOpen(false);
                  setUserToManageAccess(null);
                }}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveManageAccess} className="py-4 space-y-4 text-xs overflow-y-auto flex-1 pr-1">
              {/* User Identity Preview */}
              <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-500 font-semibold block uppercase">Nama Staf</span>
                  <span className="font-bold text-gray-900">{userToManageAccess.name}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-gray-500 font-semibold block uppercase">Mode Yayasan</span>
                  <span className="font-bold text-[#3E0F8D]">{userToManageAccess.mode === 'BOAS' ? 'BOAS (Konseling)' : 'RUTH (Pengasuhan)'}</span>
                </div>
              </div>

              {/* Role Selection */}
              <div>
                <label className="block font-bold text-gray-800 mb-1">
                  Peran Utama Sistem (Role) *
                </label>
                <select
                  value={managedRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setManagedRole(nextRole);
                    if (nextRole === 'admin') {
                      setManagedPermissions({
                        can_view_audit_trail: true,
                        can_create_account: true,
                        can_reset_password: true,
                        can_manage_backup: true,
                        can_delete_account: true,
                      });
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                >
                  <option value="counselor_boas">Admin BOAS (Operasional & Penjadwalan Konseling)</option>
                  <option value="counselor_ruth">Admin RUTH (Operasional & Penjadwalan Bayi/Pengasuh)</option>
                  <option value="admin">Head Admin (Super Admin Akses Penuh)</option>
                  <option value="counselor">Konselor (Dashboard Kalender & Laporan Konseling)</option>
                  <option value="ruth_coordinator">Koordinator Pengasuh / Relawan (RUTH)</option>
                </select>
              </div>

              {/* Notice Banner */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-950 text-[11px] space-y-1">
                <p className="font-bold flex items-center space-x-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                  <span>Kebijakan Default Akses Admin:</span>
                </p>
                <p className="text-amber-900 leading-relaxed">
                  Secara default, Admin BOAS dan Admin RUTH difokuskan pada <strong>sistem penjadwalan & operasional</strong>. 
                  Centang opsi di bawah ini jika Anda ingin memberikan wewenang administratif tambahan untuk akun ini.
                </p>
              </div>

              {/* Granular Permissions Checkboxes */}
              <div className="space-y-2.5 pt-1">
                <span className="font-extrabold text-gray-800 text-xs block">
                  Penugasan Hak Akses Khusus:
                </span>

                {/* 1. Audit Trail Locked Notice (Head Admin Only) */}
                <div className="flex items-start space-x-3 p-3 rounded-xl border border-amber-200 bg-amber-50/50">
                  <Lock className="w-4 h-4 text-amber-800 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Modul Audit Trail (Eksklusif Head Admin)
                    </span>
                    <span className="text-[11px] text-gray-600 leading-snug block mt-0.5">
                      Log aktivitas dan riwayat keamanan Audit Trail hanya dapat diakses oleh akun berstatus Head Admin demi kepatuhan privasi.
                    </span>
                  </div>
                </div>

                {/* 2. Account Creation Access */}
                <label className="flex items-start space-x-3 p-3 rounded-xl border border-gray-200 hover:bg-gray-50/80 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(managedPermissions.can_create_account)}
                    onChange={(e) =>
                      setManagedPermissions({
                        ...managedPermissions,
                        can_create_account: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Akses Pembuatan Akun Baru
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan pendaftaran akun pengguna baru untuk staf konselor atau pengasuh.
                    </span>
                  </div>
                </label>

                {/* 3. Password Reset Access */}
                <label className="flex items-start space-x-3 p-3 rounded-xl border border-gray-200 hover:bg-gray-50/80 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(managedPermissions.can_reset_password)}
                    onChange={(e) =>
                      setManagedPermissions({
                        ...managedPermissions,
                        can_reset_password: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Akses Reset Kata Sandi
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan mereset password akun staf lain dan memproses tiket permohonan reset kata sandi.
                    </span>
                  </div>
                </label>

                {/* 4. Backup & Restore Access */}
                <label className="flex items-start space-x-3 p-3 rounded-xl border border-gray-200 hover:bg-gray-50/80 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(managedPermissions.can_manage_backup)}
                    onChange={(e) =>
                      setManagedPermissions({
                        ...managedPermissions,
                        can_manage_backup: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Akses Kelola Cadangan Data (Backup &amp; Restore Sesuai Yayasan)
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan mengunduh file cadangan terenkripsi dan melakukan pemulihan sesuai lingkup yayasan akun (BOAS atau RUTH).
                    </span>
                  </div>
                </label>

                {/* 5. Delete Account Access */}
                <label className="flex items-start space-x-3 p-3 rounded-xl border border-gray-200 hover:bg-gray-50/80 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(managedPermissions.can_delete_account)}
                    onChange={(e) =>
                      setManagedPermissions({
                        ...managedPermissions,
                        can_delete_account: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Akses Hapus Akun Pengguna
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan menghapus akun staf atau konselor non-utama dari sistem.
                    </span>
                  </div>
                </label>
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setManagedPermissions({
                      can_view_audit_trail: false,
                      can_create_account: false,
                      can_reset_password: false,
                      can_manage_backup: false,
                      can_delete_account: false,
                    })
                  }
                  className="text-[11px] text-purple-700 hover:underline font-bold"
                >
                  Reset ke Default (Hanya Jadwal)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setManagedPermissions({
                      can_view_audit_trail: managedRole === 'admin',
                      can_create_account: true,
                      can_reset_password: true,
                      can_manage_backup: true,
                      can_delete_account: true,
                    })
                  }
                  className="text-[11px] text-purple-700 hover:underline font-bold"
                >
                  Pilih Semua Wewenang
                </button>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsManageAccessModalOpen(false);
                    setUserToManageAccess(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingAccess}
                  className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Sliders className="w-3.5 h-3.5 text-[#E4DA72]" />
                  <span>{isSavingAccess ? 'Menyimpan...' : 'Simpan Perubahan Hak Akses'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: DEVICE-ONLY LOCAL JSON VIEWER (ZERO DATABASE UPLOAD)             */}
      {/* ========================================================================= */}
      {localViewerState && (() => {
        const rootData = localViewerState.data;
        const arrayCollections =
          !Array.isArray(rootData) && typeof rootData === 'object' && rootData !== null
            ? Object.keys(rootData).filter((k) => Array.isArray(rootData[k]))
            : [];

        const activeRows: any[] = Array.isArray(rootData)
          ? rootData
          : localViewerCollection !== 'ALL_KEYS' && Array.isArray(rootData?.[localViewerCollection])
          ? rootData[localViewerCollection]
          : [];

        const query = localViewerSearch.trim().toLowerCase();
        const filteredRows = query
          ? activeRows.filter((row) => JSON.stringify(row).toLowerCase().includes(query))
          : activeRows;

        const columnKeys: string[] = Array.from(
          filteredRows.slice(0, 20).reduce((acc: Set<string>, row: any) => {
            if (row && typeof row === 'object') {
              Object.keys(row).forEach((k) => {
                if (k !== 'password' && k !== 'raw_data' && k !== 'data_hash') acc.add(k);
              });
            }
            return acc;
          }, new Set<string>())
        ).slice(0, 7);

        return (
          <div
            id="local-json-viewer-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
          >
            <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-emerald-200 overflow-hidden">
              <div className="p-5 bg-gradient-to-r from-[#28095E] via-[#3E0F8D] to-[#2e6b56] text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="p-2.5 bg-white/15 rounded-2xl border border-white/20 shrink-0">
                    <Laptop className="w-6 h-6 text-[#E4DA72]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-extrabold truncate">
                      Pembaca File JSON Lokal (Perangkat Saja)
                    </h3>
                    <p className="text-xs text-purple-100 truncate">
                      File: <strong>{localViewerState.fileName}</strong>
                      {localViewerState.scope ? ` • Scope: ${localViewerState.scope}` : ''}
                      {localViewerState.exportedAt ? ` • Diekspor: ${formatDate(localViewerState.exportedAt)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLocalViewerState(null)}
                  className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-xl cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 shrink-0">
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <strong>Privasi &amp; Isolasi Database Terjamin:</strong> Data didekripsi dan dibaca 100% di memori perangkat ini — <strong>tidak diunggah ke PostgreSQL</strong>.
                  </span>
                </div>
                {localViewerState.isEncrypted && localViewerState.checksumVerified && (
                  <span className="px-2 py-0.5 bg-emerald-700 text-white rounded-full text-[10px] font-bold">
                    AES-256-GCM &amp; SHA-256 Terverifikasi
                  </span>
                )}
              </div>

              <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
                {/* Collection Tabs + Search + Mode Switch */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center flex-wrap gap-1.5">
                    {arrayCollections.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => {
                          setLocalViewerCollection(col);
                          setLocalViewerMode('table');
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          localViewerCollection === col && localViewerMode === 'table'
                            ? 'bg-[#3E0F8D] text-white shadow-xs'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                        }`}
                      >
                        {col} ({Array.isArray(rootData[col]) ? rootData[col].length : 0})
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLocalViewerMode(localViewerMode === 'raw' ? 'table' : 'raw')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        localViewerMode === 'raw'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                      }`}
                    >
                      {localViewerMode === 'raw' ? 'Tampilan Tabel' : 'Raw JSON'}
                    </button>
                  </div>

                  {localViewerMode === 'table' && (
                    <div className="relative w-full md:w-64">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
                      <input
                        type="text"
                        value={localViewerSearch}
                        onChange={(e) => setLocalViewerSearch(e.target.value)}
                        placeholder="Cari di data lokal..."
                        className="w-full pl-8 pr-3 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#3E0F8D] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {localViewerMode === 'raw' || (arrayCollections.length === 0 && !Array.isArray(rootData)) ? (
                  <pre className="p-4 bg-gray-900 text-emerald-300 rounded-2xl text-[11px] font-mono overflow-auto max-h-[430px] border border-gray-800 leading-relaxed">
                    {JSON.stringify(rootData, null, 2)}
                  </pre>
                ) : filteredRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-500 bg-gray-50 rounded-2xl border border-gray-200">
                    Tidak ada baris data pada bagian <strong>{localViewerCollection}</strong> yang cocok.
                  </div>
                ) : (
                  <div className="border border-gray-200 rounded-2xl overflow-hidden bg-white">
                    <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-gray-100 sticky top-0 text-gray-700 font-bold border-b border-gray-200">
                          <tr>
                            <th className="p-2.5 w-10 text-center">#</th>
                            {columnKeys.map((colKey) => (
                              <th key={colKey} className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                                {colKey}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredRows.slice(0, 100).map((row, idx) => (
                            <tr key={idx} className="hover:bg-purple-50/40">
                              <td className="p-2.5 text-center text-gray-400 font-mono text-[11px]">{idx + 1}</td>
                              {columnKeys.map((colKey) => {
                                const val = row?.[colKey];
                                const strVal =
                                  val === null || val === undefined
                                    ? '-'
                                    : typeof val === 'object'
                                    ? JSON.stringify(val)
                                    : String(val);
                                return (
                                  <td key={colKey} className="p-2.5 max-w-[220px] truncate text-gray-800" title={strVal}>
                                    {strVal}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {filteredRows.length > 100 && (
                      <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 text-[11px] text-gray-500">
                        Menampilkan 100 dari {filteredRows.length} rekaman (gunakan kotak pencarian atau Raw JSON untuk melihat seluruh data).
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="p-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between gap-3 shrink-0">
                <span className="text-[11px] text-gray-500">
                  Total baris pada tampilan aktif: <strong>{filteredRows.length}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setLocalViewerState(null)}
                  className="px-4 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Tutup Pembaca Lokal
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
