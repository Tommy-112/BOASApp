import React, { useState, useEffect } from 'react';
import { authFetch as fetch } from '../../utils/authFetch';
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
  ShieldAlert
} from 'lucide-react';
import { UserRole, DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest, AppMode, UserPermissions } from '../../types';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from '../../schema/dbdiagram';
import { formatDate } from '../../utils/formatters';

interface SecurityBackupViewProps {
  userRole: UserRole;
  currentUser: UserAccount;
  availableUsers: UserAccount[];
  onCreateBackup: (passphrase: string) => Promise<any>;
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

  // Backup & Restore State
  const [backupPassphrase, setBackupPassphrase] = useState('BoasRuthSecurePass2026!');
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupResult, setBackupResult] = useState<any | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);


  const [restorePassphrase, setRestorePassphrase] = useState('BoasRuthSecurePass2026!');
  const [restorePayload, setRestorePayload] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [isConfirmRestoreOpen, setIsConfirmRestoreOpen] = useState(false);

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

  // New Account Form State
  const [newUserData, setNewUserData] = useState({
    name: '',
    username: '',
    password: '',
    mode: (currentUser.mode === 'RUTH' ? 'RUTH' : 'BOAS') as AppMode,
    role: 'counselor' as UserRole,
    account_type: 'counselor',
    email: '',
  });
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

  // Count pending reset requests
  const pendingResetCount = (passwordResetRequests || []).filter(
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
  };

  const handleCreateBackup = async () => {
    setIsBackingUp(true);
    setBackupResult(null);
    setBackupError(null);
    try {
      const res = await onCreateBackup(backupPassphrase);
      setBackupResult(res);
      showToast?.('Snapshot cadangan database terenkripsi AES-256 berhasil dibuat!', 'success');

      // Automatically trigger browser download of the backup JSON file
      const backupToDownload = res?.backup || (res?.packageData ? { meta: res.meta, packageData: res.packageData } : res);
      if (backupToDownload) {
        const blob = new Blob([JSON.stringify(backupToDownload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const filename = res?.meta?.filename || res?.filename || `backup_boas_ruth_${new Date().toISOString().split('T')[0]}.json`;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      setBackupError('Gagal membuat backup: ' + (err.message || 'Terjadi kesalahan sistem'));
      showToast?.('Gagal membuat backup.', 'error');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRestore = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!restorePayload.trim()) {
      showToast?.('Silakan tempelkan data cadangan JSON terlebih dahulu.', 'error');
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
    } catch (err: any) {
      setRestoreStatus('Gagal memulihkan: ' + (err.message || 'Kunci passphrase salah atau data rusak'));
      showToast?.('Gagal memulihkan database. Periksa passphrase dan isi file backup.', 'error');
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

    setIsSubmittingNewUser(true);
    try {
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUserData),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal membuat akun');
      }

      showToast?.(data.message || `Akun ${newUserData.username} berhasil dibuat!`, 'success');
      setIsCreateUserModalOpen(false);
      setNewUserData({
        name: '',
        username: '',
        password: '',
        mode: currentUser.mode === 'RUTH' ? 'RUTH' : 'BOAS',
        role: 'counselor',
        account_type: 'counselor',
        email: '',
      });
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
    if (user.role === 'admin' || user.id === 'usr-lael') {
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
    ) || selectedResetRequest.username.toLowerCase() === 'kaklael';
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
    setManagedRole(user.role);
    const isTargetAdmin = user.role === 'admin';
    setManagedPermissions({
      can_view_audit_trail: user.permissions?.can_view_audit_trail ?? isTargetAdmin,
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

  const filteredUsers = availableUsers.filter((u) => {
    if (userFilterMode === 'ALL') return true;
    return u.mode === userFilterMode;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner with Sub-Navigation Tabs */}
      <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-7 h-7 text-[#3E0F8D]" />
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">
                Sistem & Audit Keamanan Terpadu
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-gray-600 max-w-3xl">
              Pusat kendali privasi data rekam medis (BOAS), operasional pengasuhan anak (RUTH),
              manajemen akun pengguna staf/konselor/pengasuh, konfigurasi hak akses, dan snapshot cadangan terenkripsi AES-256-GCM.
            </p>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <div className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-[#3E0F8D] flex items-center space-x-1.5">
              <Users className="w-3.5 h-3.5 text-[#3E0F8D]" />
              <span>Login: <strong>{currentUser.name}</strong> ({currentUser.role})</span>
            </div>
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
            <span>Manajemen Akun BOAS & RUTH</span>
            <span className="text-[10px] bg-white/20 px-1.5 py-0.2 rounded-full font-bold">
              {availableUsers.length}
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
                    <p className="text-xs text-gray-500">Algoritma AES-256-GCM dengan Otentikasi Tag & Salt 256-bit</p>
                  </div>
                </div>

                <div className="mt-4 space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Kunci Enkripsi Master / Passphrase *
                    </label>
                    <div className="relative">
                      <Key className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                      <input
                        id="backup-passphrase-input"
                        type="text"
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Kunci ini mendrive derivasi kunci PBKDF2 (100.000 iterasi). Simpan kunci ini di brankas aman.
                    </p>
                  </div>

                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-600 space-y-1">
                    <p className="font-semibold text-gray-800">Cakupan Data Cadangan:</p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                      <li>Seluruh Database BOAS (Klien, Calon Konselor, Riwayat PHI, GForm)</li>
                      <li>Seluruh Database RUTH (Pengasuh, Bayi, Jadwal Shift)</li>
                      <li>Audit Trail Log Aktivitas & Rekam Keamanan</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-100 space-y-3">
                <button
                  id="btn-create-backup"
                  onClick={handleCreateBackup}
                  disabled={isBackingUp || !backupPassphrase}
                  className="w-full flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#2e096d] text-white py-2.5 rounded-xl font-bold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{isBackingUp ? 'Memproses Enkripsi AES-256...' : 'Generate & Enkripsi Database Sekarang'}</span>
                </button>

                {backupResult && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs space-y-2">
                    <div className="flex items-center space-x-2 text-emerald-800 font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Backup Berhasil Dibuat! ({backupResult?.meta?.records_count || backupResult?.backup?.data_records_count || backupResult?.records_count || 0} records)</span>
                    </div>
                    <button
                      type="button"
                      onClick={downloadBackupFile}
                      className="w-full py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold text-xs flex items-center justify-center space-x-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download File Cadangan (.json)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Restore Console */}
            <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2 pb-4 border-b border-gray-100">
                  <div className="p-2 bg-amber-100 rounded-xl text-amber-800">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 text-base">Pemulihan Basis Data (Restore Snapshot)</h3>
                    <p className="text-xs text-gray-500">Dekripsi ciphertext AES-256-GCM dan verifikasi tag otentikasi</p>
                  </div>
                </div>

                <form onSubmit={handleRestore} className="mt-4 space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Kunci Passphrase Dekripsi *
                    </label>
                    <input
                      type="text"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Isi File Backup Terenkripsi (JSON) *
                    </label>
                    <textarea
                      rows={4}
                      value={restorePayload}
                      onChange={(e) => setRestorePayload(e.target.value)}
                      placeholder='Tempelkan isi JSON backup terenkripsi di sini...'
                      className="w-full p-2.5 border border-gray-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </form>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-100 space-y-2">
                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={isRestoring || !restorePayload.trim() || !restorePassphrase}
                  className="w-full flex items-center justify-center space-x-2 bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl font-bold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Server className="w-4 h-4" />
                  <span>{isRestoring ? 'Memverifikasi...' : 'Verifikasi & Buka Modal Konfirmasi Restore'}</span>
                </button>

                {restoreStatus && (
                  <p className="text-xs font-semibold text-center text-gray-700 mt-2">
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
                  Manajemen Akun Pengguna (BOAS & RUTH)
                </h3>
              </div>
              <p className="text-xs text-gray-600 mt-1 max-w-2xl">
                Wewenang Administrator: Admin BOAS dan Admin RUTH dapat membuat akun baru untuk staf konselor atau pengasuh yayasan.
              </p>
            </div>

            <div className="flex items-center space-x-3 shrink-0">
              {currentUser.role === 'admin' || Boolean(currentUser.permissions?.can_create_account) ? (
                <button
                  type="button"
                  id="btn-open-create-account"
                  onClick={() => setIsCreateUserModalOpen(true)}
                  className="flex items-center space-x-1.5 px-4 py-2.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#E4DA72]" />
                  <span>Buat Akun Baru (BOAS / RUTH)</span>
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
                Semua ({availableUsers.length})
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
                BOAS Peduli Generasi ({availableUsers.filter((u) => u.mode === 'BOAS').length})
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
                Yayasan RUTH Bandung ({availableUsers.filter((u) => u.mode === 'RUTH').length})
              </button>
            </div>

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
                    const isTargetHeadAdmin = user.role === 'admin' || user.id === 'usr-lael';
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
                                : user.role === 'boas_counselor'
                                ? 'Konselor BOAS'
                                : user.role === 'counselor'
                                ? 'Konselor (BOAS & RUTH)'
                                : user.role === 'counselor_boas'
                                ? 'Admin BOAS'
                                : user.role === 'counselor_ruth'
                                ? 'Admin RUTH'
                                : user.role === 'ruth_coordinator'
                                ? 'Koordinator Pengasuh / Relawan'
                                : user.role}
                            </span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {user.permissions?.can_view_audit_trail && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  + Audit Trail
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
                          {user.email || <span className="text-gray-400 italic">Tidak ada email</span>}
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
                Notifikasi masuk dari pengguna yang menekan tombol <strong>Forgot Password</strong> di tab login. 
                Admin BOAS dan RUTH dapat meninjau permintaan, menetapkan password baru, dan menginformasikannya kepada pengguna.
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

          {passwordResetRequests.length === 0 ? (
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
              {passwordResetRequests.map((req) => {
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
                                {req.mode}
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
                        <div className="text-gray-700 text-xs pt-1 border-t border-gray-100">
                          <span className="text-gray-400 text-[10px] block">Catatan Pengguna:</span>
                          <p className="italic text-gray-800 mt-0.5 leading-snug">
                            "{req.catatan || 'Pengguna mengajukan reset kata sandi dari formulir login.'}"
                          </p>
                        </div>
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
                        const isReqHeadAdmin = availableUsers.some(
                          (u: UserAccount) => u.username.toLowerCase() === req.username.toLowerCase() && u.role === 'admin'
                        ) || req.username.toLowerCase() === 'kaklael';
                        const canResolveThisRequest = !isReqHeadAdmin || currentUser.role === 'admin';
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
                            title="Hanya Head Admin yang dapat memproses reset password akun Head Admin"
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
                    Admin BOAS & Admin RUTH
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
                    placeholder="Minimal 4 karakter"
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
                    setNewUserData({
                      ...newUserData,
                      role: r,
                      account_type: r === 'admin' ? 'admin' : 'counselor',
                    });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                >
                  <option value="boas_counselor">Konselor BOAS (Khusus Dashboard Kalender & Laporan Sesi Konseling)</option>
                  <option value="counselor">Konselor (Sama untuk BOAS & RUTH)</option>
                  <option value="admin">Head Admin</option>
                  <option value="counselor_boas">Admin BOAS</option>
                  <option value="counselor_ruth">Admin RUTH</option>
                  <option value="ruth_coordinator">Koordinator Pengasuh / Relawan (RUTH)</option>
                </select>
                <div className="mt-1.5 p-2 bg-purple-50 border border-purple-100 rounded-lg text-[11px] text-[#3E0F8D] flex items-center space-x-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#3E0F8D]" />
                  <span>
                    <strong>Konselor sama untuk BOAS & RUTH:</strong> Konselor dapat menangani sesi konseling serta operasional kedua yayasan tanpa dipisahkan.
                  </span>
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Alamat Email (Opsional)
                </label>
                <input
                  type="email"
                  placeholder="staf@yayasan.org"
                  value={newUserData.email}
                  onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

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
                  <option value="boas_counselor">Konselor BOAS (Dashboard & Laporan Sesi Klinis)</option>
                  <option value="counselor">Konselor (BOAS & RUTH)</option>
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

                {/* 1. Audit Trail Access */}
                <label className="flex items-start space-x-3 p-3 rounded-xl border border-gray-200 hover:bg-gray-50/80 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={Boolean(managedPermissions.can_view_audit_trail)}
                    onChange={(e) =>
                      setManagedPermissions({
                        ...managedPermissions,
                        can_view_audit_trail: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-gray-900 block leading-tight">
                      Akses Modul Audit Trail
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan pengguna ini untuk melihat log akses, riwayat aktivitas sistem, dan mengunduh berkas laporan audit.
                    </span>
                  </div>
                </label>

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
                      Akses Kelola Cadangan Data (Backup & Restore)
                    </span>
                    <span className="text-[11px] text-gray-500 leading-snug block mt-0.5">
                      Mengizinkan mengunduh file cadangan terenkripsi dan melakukan pemulihan basis data.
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
                      can_view_audit_trail: true,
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
    </div>
  );
};
