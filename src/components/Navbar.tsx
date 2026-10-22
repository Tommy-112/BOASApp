import React, { useState } from 'react';
import { 
  ShieldCheck, 
  UserCheck, 
  User,
  LogOut,
  Lock, 
  Eye, 
  EyeOff, 
  Menu, 
  X, 
  RefreshCw,
  HeartHandshake,
  Baby,
  ChevronDown
} from 'lucide-react';
import { UserAccount, AppMode, UserRole, PenjadwalanKlien, FormulirKlien, JadwalPengasuh, DataBayi, ActiveTab, PasswordResetRequest } from '../types';
import { NotificationDropdown } from './common/NotificationDropdown';

/**
 * =============================================================================
 * NAVBAR NAVIGATION & ROLE MANAGEMENT
 * =============================================================================
 * Komponen navigasi utama untuk sistem terpadu BOAS & RUTH:
 * - Mengelola pergantian Akun Aktif (Test Account, Counselor Boas, Pengasuh Ruth).
 * - Mengelola pergantian mode operasional antara BOAS (Konseling) dan RUTH.
 * - Menyediakan sakelar privasi (Sensor PHI) untuk presentasi dan berbagi layar aman.
 * - Pusat Notifikasi Real-time (Janji Temu Menunggu & Pengingat Mingguan Klien / Jadwal Bayi / Reset Password).
 * =============================================================================
 */

interface NavbarProps {
  currentUser: UserAccount;
  availableUsers: UserAccount[];
  appMode: AppMode;
  onSwitchMode: (mode: AppMode) => void;
  onSwitchUser: (userId: string) => void;
  onLogout?: () => void;
  isMaskedPHI: boolean;
  onToggleMaskPHI: () => void;
  isMobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  penjadwalanKlien?: PenjadwalanKlien[];
  formulirKlien?: FormulirKlien[];
  jadwalPengasuh?: JadwalPengasuh[];
  dataBayi?: DataBayi[];
  passwordResetRequests?: PasswordResetRequest[];
  onSelectTab?: (tab: ActiveTab) => void;
  onReloadData?: () => Promise<void> | void;
  onOpenAccountInfo?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  availableUsers,
  appMode,
  onSwitchMode,
  onSwitchUser,
  onLogout,
  isMaskedPHI,
  onToggleMaskPHI,
  isMobileMenuOpen,
  onToggleMobileMenu,
  onOpenAccountInfo,
  penjadwalanKlien = [],
  formulirKlien = [],
  jadwalPengasuh = [],
  dataBayi = [],
  passwordResetRequests = [],
  onSelectTab = () => {},
  onReloadData,
}) => {
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return { label: 'Head Admin', bg: 'bg-amber-100 text-amber-900 border-amber-300' };
      case 'boas_counselor':
        return { label: 'Konselor BOAS', bg: 'bg-indigo-100 text-indigo-900 border-indigo-300' };
      case 'counselor':
        return { label: 'Konselor (BOAS & RUTH)', bg: 'bg-indigo-100 text-indigo-900 border-indigo-300' };
      case 'counselor_boas':
        return { label: 'Admin BOAS', bg: 'bg-purple-100 text-purple-900 border-purple-300' };
      case 'counselor_ruth':
        return { label: 'Admin RUTH', bg: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
      case 'ruth_coordinator':
        return { label: 'Koordinator Pengasuh', bg: 'bg-teal-100 text-teal-900 border-teal-300' };
      default:
        return { label: 'Staf', bg: 'bg-gray-100 text-gray-900 border-gray-300' };
    }
  };

  const roleInfo = getRoleBadge(currentUser.role);

  return (
    <header className="sticky top-0 z-50 bg-[#3E0F8D] text-white shadow-md border-b-2 border-[#9564DD]/40 w-full max-w-full">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2">
          
          {/* Brand & Mode Switcher */}
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
            {/* Hamburger Navigation Menu button */}
            <button
              id="hamburger-menu-toggle-btn"
              onClick={onToggleMobileMenu}
              className="p-1.5 sm:px-3 sm:py-2 rounded-xl text-white hover:bg-[#9564DD]/40 bg-[#28095E]/80 border border-[#9564DD]/40 transition-all flex items-center space-x-1.5 sm:space-x-2 cursor-pointer shadow-xs focus:ring-2 focus:ring-[#E4DA72] shrink-0"
              aria-label="Toggle Navigation Menu"
              title="Buka Menu Navigasi"
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5 text-[#E4DA72]" />
              ) : (
                <Menu className="w-5 h-5 text-[#E4DA72]" />
              )}
              <span className="text-xs font-extrabold text-white hidden sm:inline">
                Menu
              </span>
            </button>

            <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white flex items-center justify-center shadow-md p-1 border border-purple-200 shrink-0">
                {appMode === 'BOAS' ? (
                  <img
                    src="/assets/boas-logo.jpeg"
                    alt="Logo BOAS Peduli Generasi"
                    className="w-6 h-6 sm:w-8 sm:h-8 object-contain rounded-lg shrink-0"
                  />
                ) : (
                  <img
                    src="/assets/ruth-logo.jpeg"
                    alt="Logo Yayasan Rumah Tumbuh Harapan Bandung"
                    className="w-6 h-6 sm:w-8 sm:h-8 object-contain rounded-lg shrink-0"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5 sm:space-x-2">
                  <span className="font-extrabold text-base sm:text-xl tracking-tight text-white shrink-0">
                    {appMode === 'BOAS' ? 'BOAS' : 'RUTH'}
                  </span>
                  <span className="hidden sm:inline-block text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-[#E4DA72] text-[#3E0F8D] uppercase tracking-wider truncate">
                    {appMode === 'BOAS' ? 'Konseling' : 'Pengasuhan Bayi'}
                  </span>
                </div>
                <p className="text-[11px] text-purple-200 hidden md:block font-medium truncate">
                  {appMode === 'BOAS' ? 'BOAS Peduli Generasi' : 'Yayasan Rumah Tumbuh Harapan Bandung'}
                </p>
              </div>
            </div>
          </div>

          {/* Right Action Bar - Sensor Eye Button & Clean Active Profile Badge */}
          <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
            <button
              id="toggle-sensor-data-btn"
              type="button"
              onClick={onToggleMaskPHI}
              title={isMaskedPHI ? 'Nonaktifkan Sensor Data (Tampilkan Informasi)' : 'Sensor Data (Sembunyikan Informasi Sensitif)'}
              aria-label="Toggle Sensor Data"
              className={`p-1.5 sm:p-2.5 rounded-xl border transition-all flex items-center justify-center cursor-pointer shadow-xs ${
                isMaskedPHI
                  ? 'bg-[#E4DA72] text-[#3E0F8D] border-[#E4DA72] ring-2 ring-[#E4DA72]/40'
                  : 'bg-[#28095E]/80 text-white hover:bg-[#9564DD]/40 border-[#9564DD]/40'
              }`}
            >
              {isMaskedPHI ? (
                <EyeOff className="w-4 h-4 sm:w-5 sm:h-5 text-[#3E0F8D]" />
              ) : (
                <Eye className="w-4 h-4 sm:w-5 sm:h-5 text-[#E4DA72]" />
              )}
            </button>

            {/* Notification Bell Dropdown (Pending Appointments, Unscheduled Clients, Unscheduled Babies & Password Reset Requests) */}
            <NotificationDropdown
              penjadwalanKlien={penjadwalanKlien}
              formulirKlien={formulirKlien}
              jadwalPengasuh={jadwalPengasuh}
              dataBayi={dataBayi}
              passwordResetRequests={passwordResetRequests}
              currentUser={currentUser}
              appMode={appMode}
              isMaskedPHI={isMaskedPHI}
              onSelectTab={onSelectTab}
              onSwitchMode={onSwitchMode}
              onReloadData={onReloadData}
            />

            <div
              id="active-user-profile-badge"
              onClick={onOpenAccountInfo}
              onDoubleClick={onOpenAccountInfo}
              title="Klik dua kali untuk melihat & mengedit Info Akun Profil"
              className="flex items-center space-x-2 bg-[#28095E]/80 border border-[#9564DD]/40 hover:border-[#E4DA72] rounded-xl p-1 sm:px-3 sm:py-1.5 text-left shadow-xs cursor-pointer transition-all select-none"
            >
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-7 h-7 rounded-full object-cover border border-[#E4DA72] shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-gray-200 border border-gray-300 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-gray-500" />
                </div>
              )}
              <div className="hidden md:block max-w-[150px] truncate">
                <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
                <div className="text-[10px] text-purple-300 font-medium truncate">{roleInfo.label}</div>
              </div>
            </div>

            {onLogout && (
              <button
                id="navbar-logout-btn"
                type="button"
                onClick={onLogout}
                title="Keluar / Logout"
                aria-label="Logout"
                className="p-1.5 sm:p-2.5 rounded-xl bg-[#28095E]/80 text-white hover:bg-rose-700 border border-[#9564DD]/40 transition-all flex items-center justify-center cursor-pointer shadow-xs"
              >
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5 text-purple-200" />
              </button>
            )}
          </div>

        </div>
      </div>
    </header>
  );
};
