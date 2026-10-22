import React, { useEffect } from 'react';
import { 
  Users, 
  User,
  LogOut,
  UserPlus, 
  FileText, 
  ClipboardList, 
  HeartHandshake, 
  Baby, 
  CalendarClock, 
  Calendar,
  ShieldCheck, 
  History,
  X,
  ChevronRight,
  Shield,
  Lock,
  FolderArchive
} from 'lucide-react';
import { AppMode, UserAccount, ActiveTab } from '../types';

/**
 * =============================================================================
 * HAMBURGER MENU NAVIGATION DRAWER
 * =============================================================================
 * Drawer navigasi utama yang diakses melalui tombol hamburger.
 * Menampung seluruh daftar modul BOAS, modul RUTH, serta utilitas keamanan & audit.
 * =============================================================================
 */

interface HamburgerMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  appMode: AppMode;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSwitchMode: (mode: AppMode) => void;
  onLogout?: () => void;
  currentUser: UserAccount;
  onOpenAccountInfo?: () => void;
}

export const HamburgerMenuDrawer: React.FC<HamburgerMenuDrawerProps> = ({
  isOpen,
  onClose,
  appMode,
  activeTab,
  onSelectTab,
  onSwitchMode,
  onLogout,
  currentUser,
  onOpenAccountInfo,
}) => {
  // Close drawer on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Prevent background body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isSuperAdmin = currentUser.role === 'admin';
  const isBoasCounselor =
    currentUser.role === 'boas_counselor' ||
    (currentUser.role === 'counselor' && currentUser.mode === 'BOAS') ||
    currentUser.username.toLowerCase() === 'kakeriska';
  const isUnifiedCounselor = currentUser.role === 'counselor';
  const isCounselorBoas = currentUser.role === 'counselor_boas';
  const isCounselorRuth = currentUser.role === 'counselor_ruth';

  // Role permissions:
  // - Head Admin (Kak Lael): Akses seluruh modul
  // - Konselor BOAS (Kak Eriska): Akses khusus Dashboard Kalender & Laporan Sesi Konseling
  // - Konselor Terpadu: Modul klinis & pengasuhan kedua yayasan
  // - BOAS Admin (Kak Grace): Modul BOAS & Keamanan
  // - RUTH Admin (Kak Conny): Modul RUTH & Keamanan
  const canSeeBoas = isSuperAdmin || isBoasCounselor || isUnifiedCounselor || isCounselorBoas;
  const canSeeRuth = !isBoasCounselor && (isSuperAdmin || isUnifiedCounselor || isCounselorRuth);
  const canSeeSecurity = !isBoasCounselor && (isSuperAdmin || isCounselorBoas || isCounselorRuth);

  const allBoasModules = [
    { id: 'penjadwalan-klien' as ActiveTab, label: 'Penjadwalan Klien', icon: CalendarClock, desc: 'Jadwal Sesi Klien, P.J. Konselor & Triase' },
    { id: 'formulir-klien' as ActiveTab, label: 'Formulir Klien', icon: ClipboardList, desc: 'Data Klien Dari Google Form' },
    { id: 'daftar-konselor' as ActiveTab, label: 'Daftar Konselor', icon: UserPlus, desc: 'Data Resmi Konselor Yayasan' },
    { id: 'calon-konselor' as ActiveTab, label: 'Calon Konselor', icon: UserPlus, desc: 'Calon Konselor Yang Sudah Daftar' },
    { id: 'laporan-sesi-konseling' as ActiveTab, label: 'Laporan Sesi Konseling', icon: FileText, desc: 'Logbook Konselor & Folder Klien' },
    { id: 'arsip-boas' as ActiveTab, label: 'Arsip BOAS', icon: FolderArchive, desc: 'Berkas Klinis & Rekam Terarsip' },
  ];

  const boasModules = isBoasCounselor
    ? allBoasModules.filter((m) => m.id === 'laporan-sesi-konseling')
    : allBoasModules;

  const ruthModules = [
    { id: 'data-pengasuh' as ActiveTab, label: 'Data Pengasuh', icon: Users, desc: 'Profil & Status Pengasuh' },
    { id: 'data-bayi' as ActiveTab, label: 'Data Bayi', icon: Baby, desc: 'Data Rawat, Medis & Observasi' },
    { id: 'jadwal-pengasuh' as ActiveTab, label: 'Jadwal Pengasuh', icon: CalendarClock, desc: 'Jadwal Shift & Roster Jaga' },
    { id: 'arsip-ruth' as ActiveTab, label: 'Arsip RUTH', icon: FolderArchive, desc: 'Berkas & Riwayat Terarsip' },
  ];

  const securityModules = [
    { id: 'security-backup' as ActiveTab, label: 'Keamanan & Backup', icon: ShieldCheck, desc: 'Snapshot & Audit Integritas' },
    { id: 'audit-logs' as ActiveTab, label: 'Audit Trail', icon: History, desc: 'Log Akses & Keamanan Sistem' },
  ];

  const handleItemClick = (tabId: ActiveTab, targetMode?: AppMode) => {
    if (targetMode && targetMode !== appMode) {
      onSwitchMode(targetMode);
    }
    onSelectTab(tabId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-200" id="hamburger-menu-drawer-backdrop">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 left-0 max-w-full flex">
        <div 
          className="w-full max-w-xs sm:max-w-md bg-white shadow-2xl flex flex-col transform transition-transform ease-in-out duration-300 animate-in slide-in-from-left"
          id="hamburger-navigation-panel"
        >
          
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-[#28095E] via-[#3E0F8D] to-[#9564DD] px-5 py-4.5 text-white flex items-center justify-between border-b border-[#9564DD]/40">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-inner p-1 border border-[#E4DA72] shrink-0">
                {appMode === 'BOAS' ? (
                  <img
                    src="/assets/boas-logo.jpeg"
                    alt="Logo BOAS Peduli Generasi"
                    className="w-8 h-8 object-contain rounded-lg shrink-0"
                  />
                ) : (
                  <img
                    src="/assets/ruth-logo.jpeg"
                    alt="Logo Yayasan Rumah Tumbuh Harapan Bandung"
                    className="w-8 h-8 object-contain rounded-lg shrink-0"
                  />
                )}
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-extrabold text-lg text-white tracking-tight">
                    {appMode === 'BOAS' ? 'BOAS' : 'RUTH'}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#E4DA72] text-[#3E0F8D] uppercase">
                    {appMode === 'BOAS' ? 'Konseling' : 'Pengasuhan Bayi'}
                  </span>
                </div>
                <p className="text-[11px] text-purple-200 font-medium">
                  {appMode === 'BOAS' ? 'BOAS Peduli Generasi' : 'Yayasan Rumah Tumbuh Harapan Bandung'}
                </p>
              </div>
            </div>

            <button
              id="close-hamburger-drawer-btn"
              onClick={onClose}
              className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Tutup Menu"
              title="Tutup Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mode Switcher inside Menu - Only for Administrator */}
          {isSuperAdmin && (
            <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200">
              <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-2">
                Pilih Ruang Lingkup Sistem:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="drawer-switch-boas-btn"
                  onClick={() => {
                    onSwitchMode('BOAS');
                    if (activeTab === 'data-pengasuh' || activeTab === 'data-bayi' || activeTab === 'jadwal-pengasuh') {
                      onSelectTab('penjadwalan-klien');
                    }
                  }}
                  className={`flex items-center justify-center space-x-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    appMode === 'BOAS'
                      ? 'bg-[#3E0F8D] text-white shadow-sm border border-[#E4DA72]'
                      : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100 hover:text-[#3E0F8D]'
                  }`}
                >
                  <HeartHandshake className="w-4 h-4" />
                  <span>Akun BOAS</span>
                </button>

                <button
                  id="drawer-switch-ruth-btn"
                  onClick={() => {
                    onSwitchMode('RUTH');
                    if (activeTab === 'penjadwalan-klien' || activeTab === 'calon-konselor' || activeTab === 'laporan-sesi-konseling' || activeTab === 'formulir-klien' || activeTab === 'daftar-konselor') {
                      onSelectTab('data-pengasuh');
                    }
                  }}
                  className={`flex items-center justify-center space-x-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    appMode === 'RUTH'
                      ? 'bg-[#3E0F8D] text-white shadow-sm border border-[#E4DA72]'
                      : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100 hover:text-[#3E0F8D]'
                  }`}
                >
                  <Baby className="w-4 h-4" />
                  <span>Akun RUTH</span>
                </button>
              </div>
            </div>
          )}

          {/* Navigation List Container */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
            
            {/* Dashboard & Calendar Visual Link */}
            <div>
              <button
                id="drawer-tab-dashboard"
                onClick={() => handleItemClick('dashboard')}
                className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-all group ${
                  activeTab === 'dashboard'
                    ? 'bg-gradient-to-r from-[#3E0F8D] to-[#9564DD] text-white font-bold shadow-md border border-[#E4DA72]'
                    : 'bg-purple-50 hover:bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200'
                }`}
              >
                <div
                onClick={() => {
                  if (onOpenAccountInfo) {
                    onOpenAccountInfo();
                    onClose();
                  }
                }}
                title="Buka Info Akun Profil Konselor"
                className="flex items-center space-x-3 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-purple-100/60 transition-colors"
              >
                  <div className="p-2 rounded-lg bg-[#E4DA72] text-[#3E0F8D] shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold truncate">
                      Dashboard & Visual Kalender
                    </p>
                    <p className={`text-[11px] truncate ${activeTab === 'dashboard' ? 'text-purple-100' : 'text-purple-700'}`}>
                      {appMode === 'BOAS' ? 'Kalender Bulanan Sesi Konseling' : 'Kalender Mingguan Shift RUTH'}
                    </p>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 shrink-0 ml-2 ${activeTab === 'dashboard' ? 'text-[#E4DA72]' : 'text-[#3E0F8D]'}`} />
              </button>
            </div>

            {/* BOAS Modules Group */}
            {canSeeBoas && (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center space-x-1.5">
                    <HeartHandshake className="w-4 h-4 text-[#3E0F8D]" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#3E0F8D]">
                      Modul BOAS (Konseling)
                    </span>
                  </div>
                  {appMode === 'BOAS' && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D]">
                      Aktif
                    </span>
                  )}
                </div>

                <div className="space-y-1.5" id="hamburger-boas-list">
                  {boasModules.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id && appMode === 'BOAS';
                    return (
                      <button
                        key={item.id}
                        id={`drawer-tab-${item.id}`}
                        onClick={() => handleItemClick(item.id, 'BOAS')}
                        className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-all group ${
                          isActive
                            ? 'bg-[#3E0F8D] text-white font-bold shadow-sm border border-[#E4DA72]'
                            : 'bg-white hover:bg-purple-50 text-gray-700 hover:text-[#3E0F8D] border border-gray-100'
                        }`}
                      >
                        <div
                onClick={() => {
                  if (onOpenAccountInfo) {
                    onOpenAccountInfo();
                    onClose();
                  }
                }}
                title="Buka Info Akun Profil Konselor"
                className="flex items-center space-x-3 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-purple-100/60 transition-colors"
              >
                          <div className={`p-2 rounded-lg ${
                            isActive ? 'bg-[#9564DD] text-white' : 'bg-purple-50 text-[#3E0F8D] group-hover:bg-purple-100'
                          }`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold truncate leading-tight">
                              {item.label}
                            </p>
                            <p className={`text-[11px] truncate ${isActive ? 'text-purple-200' : 'text-gray-400 group-hover:text-purple-700'}`}>
                              {item.desc}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ml-2 transition-transform ${
                          isActive ? 'text-[#E4DA72] translate-x-0.5' : 'text-gray-300 group-hover:text-[#3E0F8D] group-hover:translate-x-0.5'
                        }`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* RUTH Modules Group */}
            {canSeeRuth && (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center space-x-1.5">
                    <Baby className="w-4 h-4 text-[#3E0F8D]" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#3E0F8D]">
                      Modul RUTH (Pengasuhan Bayi)
                    </span>
                  </div>
                  {appMode === 'RUTH' && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D]">
                      Aktif
                    </span>
                  )}
                </div>

                <div className="space-y-1.5" id="hamburger-ruth-list">
                  {ruthModules.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id && appMode === 'RUTH';
                    return (
                      <button
                        key={item.id}
                        id={`drawer-tab-${item.id}`}
                        onClick={() => handleItemClick(item.id, 'RUTH')}
                        className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-all group ${
                          isActive
                            ? 'bg-[#3E0F8D] text-white font-bold shadow-sm border border-[#E4DA72]'
                            : 'bg-white hover:bg-purple-50 text-gray-700 hover:text-[#3E0F8D] border border-gray-100'
                        }`}
                      >
                        <div
                onClick={() => {
                  if (onOpenAccountInfo) {
                    onOpenAccountInfo();
                    onClose();
                  }
                }}
                title="Buka Info Akun Profil Konselor"
                className="flex items-center space-x-3 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-purple-100/60 transition-colors"
              >
                          <div className={`p-2 rounded-lg ${
                            isActive ? 'bg-[#9564DD] text-white' : 'bg-purple-50 text-[#3E0F8D] group-hover:bg-purple-100'
                          }`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold truncate leading-tight">
                              {item.label}
                            </p>
                            <p className={`text-[11px] truncate ${isActive ? 'text-purple-200' : 'text-gray-400 group-hover:text-purple-700'}`}>
                              {item.desc}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ml-2 transition-transform ${
                          isActive ? 'text-[#E4DA72] translate-x-0.5' : 'text-gray-300 group-hover:text-[#3E0F8D] group-hover:translate-x-0.5'
                        }`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Security & Audit Group - Only for Admin */}
            {canSeeSecurity && (
              <div>
                <div className="flex items-center space-x-1.5 mb-2.5">
                  <Shield className="w-4 h-4 text-emerald-700" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                    Sistem & Audit Keamanan
                  </span>
                </div>

                <div className="space-y-1.5" id="hamburger-security-list">
                  {securityModules.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        id={`drawer-tab-${item.id}`}
                        onClick={() => handleItemClick(item.id)}
                        className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-all group ${
                          isActive
                            ? 'bg-[#9564DD] text-white font-bold shadow-sm border border-[#E4DA72]'
                            : 'bg-white hover:bg-purple-50 text-gray-700 hover:text-[#3E0F8D] border border-gray-100'
                        }`}
                      >
                        <div
                onClick={() => {
                  if (onOpenAccountInfo) {
                    onOpenAccountInfo();
                    onClose();
                  }
                }}
                title="Buka Info Akun Profil Konselor"
                className="flex items-center space-x-3 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-purple-100/60 transition-colors"
              >
                          <div className={`p-2 rounded-lg ${
                            isActive ? 'bg-[#3E0F8D] text-white' : 'bg-gray-100 text-gray-600 group-hover:bg-purple-100 group-hover:text-[#3E0F8D]'
                          }`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold truncate leading-tight">
                              {item.label}
                            </p>
                            <p className={`text-[11px] truncate ${isActive ? 'text-purple-100' : 'text-gray-400 group-hover:text-purple-700'}`}>
                              {item.desc}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ml-2 transition-transform ${
                          isActive ? 'text-[#E4DA72] translate-x-0.5' : 'text-gray-300 group-hover:text-[#3E0F8D] group-hover:translate-x-0.5'
                        }`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          </div>

          {/* Footer of Drawer */}
          <div className="p-4 bg-gray-50 border-t border-gray-200">
            <div className="flex items-center justify-between gap-3">
              <div
                onClick={() => {
                  if (onOpenAccountInfo) {
                    onOpenAccountInfo();
                    onClose();
                  }
                }}
                title="Buka Info Akun Profil Konselor"
                className="flex items-center space-x-3 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-purple-100/60 transition-colors"
              >
                {currentUser.avatar ? (
                  <img 
                    src={currentUser.avatar} 
                    alt={currentUser.name} 
                    className="w-9 h-9 rounded-full object-cover border border-purple-300"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-gray-200 border border-gray-300 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-gray-500" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">
                    {currentUser.name}
                  </p>
                  <div className="flex items-center space-x-1.5 text-[10px] text-gray-500">
                    <Lock className="w-3 h-3 text-[#3E0F8D]" />
                    <span>
                      {currentUser.role === 'admin'
                        ? 'Head Admin'
                        : currentUser.role === 'boas_counselor'
                        ? 'Konselor BOAS'
                        : currentUser.role === 'counselor'
                        ? 'Konselor (BOAS & RUTH)'
                        : currentUser.role === 'counselor_boas'
                        ? 'Admin BOAS'
                        : currentUser.role === 'counselor_ruth'
                        ? 'Admin RUTH'
                        : currentUser.role === 'ruth_coordinator'
                        ? 'Koordinator Pengasuh'
                        : currentUser.role}
                    </span>
                  </div>
                </div>
              </div>

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gray-200 hover:bg-rose-600 hover:text-white text-gray-700 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
