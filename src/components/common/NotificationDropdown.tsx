import React, { useState, useRef, useEffect, useMemo } from 'react';
import { authFetch as fetch } from '../../utils/authFetch';
import { 
  Bell, 
  Calendar, 
  Clock, 
  CheckCircle2, 
  X, 
  ChevronRight, 
  AlertTriangle,
  RotateCcw,
  Baby,
  CalendarClock,
  RefreshCw,
  Sparkles,
  KeyRound,
  Trash2,
  Database
} from 'lucide-react';
import { 
  PenjadwalanKlien, 
  FormulirKlien, 
  JadwalPengasuh, 
  DataBayi,
  ActiveTab, 
  AppMode,
  PasswordResetRequest,
  UserAccount
} from '../../types';
import { formatDate, maskPHI } from '../../utils/formatters';

export interface AppNotification {
  id: string;
  type: 'pending_appointment' | 'unscheduled_client' | 'shift_alert' | 'unscheduled_baby' | 'password_reset';
  title: string;
  message: string;
  timestamp: string;
  dateStr?: string;
  targetTab: ActiveTab;
  clientName?: string;
  counselorName?: string;
  babyName?: string;
  badgeLabel?: string;
  badgeColor?: string;
  priority?: 'high' | 'medium' | 'normal';
}

interface NotificationDropdownProps {
  penjadwalanKlien: PenjadwalanKlien[];
  formulirKlien: FormulirKlien[];
  jadwalPengasuh?: JadwalPengasuh[];
  dataBayi?: DataBayi[];
  passwordResetRequests?: PasswordResetRequest[];
  currentUser?: UserAccount;
  appMode: AppMode;
  isMaskedPHI: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onSwitchMode?: (mode: AppMode) => void;
  onReloadData?: () => Promise<void> | void;
}

export const NotificationDropdown: React.FC<NotificationDropdownProps> = ({
  penjadwalanKlien,
  formulirKlien,
  jadwalPengasuh = [],
  dataBayi = [],
  passwordResetRequests = [],
  currentUser,
  appMode,
  isMaskedPHI,
  onSelectTab,
  onSwitchMode,
  onReloadData,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [isResettingData, setIsResettingData] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('boas_ruth_read_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Keep filter sane when appMode switches
  useEffect(() => {
    setActiveFilter('all');
  }, [appMode]);

  // Sync read IDs with localStorage
  const handleMarkAsRead = (id: string) => {
    if (!readIds.includes(id)) {
      const updated = [...readIds, id];
      setReadIds(updated);
      try {
        localStorage.setItem('boas_ruth_read_notifications', JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleMarkAllAsRead = (notifs: AppNotification[]) => {
    const allIds = Array.from(new Set([...readIds, ...notifs.map((n) => n.id)]));
    setReadIds(allIds);
    try {
      localStorage.setItem('boas_ruth_read_notifications', JSON.stringify(allIds));
    } catch {
      // ignore storage errors
    }
  };

  const handleResetReadStatus = () => {
    setReadIds([]);
    try {
      localStorage.removeItem('boas_ruth_read_notifications');
    } catch {
      // ignore storage errors
    }
  };

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // 1. Compute BOAS Notifications
  const boasNotifications = useMemo(() => {
    const list: AppNotification[] = [];
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    // 1a. Pending Appointments (Janji Temu Menunggu Sesi)
    const pendingAppointments = (penjadwalanKlien || []).filter(
      (item) => item.status_sesi === 'Menunggu Sesi'
    );

    pendingAppointments.forEach((item) => {
      const displayName = maskPHI(item.nama || 'Klien', isMaskedPHI);
      const counselor = item.pj_konselor || item.nama_lengkap || 'Konselor BOAS';
      const scheduleDateStr = item.tanggal_jadwal || '';
      let timeLabel = 'Menunggu Sesi';
      let priority: 'high' | 'medium' | 'normal' = 'medium';

      if (scheduleDateStr) {
        if (scheduleDateStr === todayStr) {
          timeLabel = 'Hari Ini';
          priority = 'high';
        } else if (scheduleDateStr > todayStr) {
          const scheduleDate = new Date(scheduleDateStr);
          const daysAway = Math.ceil((scheduleDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          if (daysAway === 1) {
            timeLabel = 'Besok';
            priority = 'high';
          } else {
            timeLabel = `${daysAway} hari lagi`;
          }
        } else {
          timeLabel = 'Sesi Terlewat';
          priority = 'high';
        }
      }

      list.push({
        id: `pending-apt-${item.id}`,
        type: 'pending_appointment',
        title: `Janji Temu: ${displayName}`,
        message: `Sesi ${item.jam_sesi || (item.jam_mulai ? `${item.jam_mulai} - ${item.jam_selesai}` : '09:00')} bersama ${counselor}. Tanggal: ${formatDate(item.tanggal_jadwal)}.`,
        timestamp: item.tanggal_jadwal || item.created_at || now.toISOString(),
        dateStr: formatDate(item.tanggal_jadwal),
        targetTab: 'penjadwalan-klien',
        clientName: displayName,
        counselorName: counselor,
        badgeLabel: timeLabel,
        badgeColor:
          priority === 'high'
            ? 'bg-rose-100 text-rose-800 border-rose-300'
            : 'bg-purple-100 text-purple-800 border-purple-300',
        priority,
      });
    });

    // 1b. Unscheduled Clients (Weekly Reminder: Klien Belum Terjadwal)
    const scheduledIds = new Set(
      (penjadwalanKlien || [])
        .map((p) => p.formulir_klien_id || p.client_external_id || '')
        .filter(Boolean)
    );
    const scheduledNames = new Set(
      (penjadwalanKlien || [])
        .map((p) => (p.nama || '').trim().toLowerCase())
        .filter(Boolean)
    );

    (formulirKlien || []).forEach((client) => {
      const nameKey = (client.nama_lengkap || client.nama_panggilan || '').trim().toLowerCase();
      const isScheduled =
        (client.id && scheduledIds.has(client.id)) ||
        (nameKey && scheduledNames.has(nameKey));

      if (!isScheduled) {
        const regDateStr = client.timestamp || client.input_timestamp || client.created_at || '';
        let daysDiff = 0;
        if (regDateStr) {
          const regDate = new Date(regDateStr);
          if (!isNaN(regDate.getTime())) {
            daysDiff = Math.max(0, Math.floor((now.getTime() - regDate.getTime()) / (1000 * 60 * 60 * 24)));
          }
        }

        const isWeeklyReminder = daysDiff >= 7;
        const displayName = maskPHI(client.nama_lengkap || client.nama_panggilan || 'Klien Baru', isMaskedPHI);

        list.push({
          id: `unscheduled-client-${client.id}`,
          type: 'unscheduled_client',
          title: isWeeklyReminder
            ? `Pengingat Mingguan: ${displayName} Belum Terjadwal`
            : `Klien Belum Dijadwalkan: ${displayName}`,
          message: isWeeklyReminder
            ? `Klien telah menunggu jadwal selama ${daysDiff} hari sejak terdaftar (${formatDate(regDateStr)}). Harap segera atur jadwal konseling.`
            : `Klien terdaftar pada ${formatDate(regDateStr)} dan belum memiliki jadwal konseling.`,
          timestamp: regDateStr || now.toISOString(),
          dateStr: formatDate(regDateStr),
          targetTab: 'penjadwalan-klien',
          clientName: displayName,
          badgeLabel: isWeeklyReminder ? 'Pengingat Mingguan' : 'Belum Terjadwal',
          badgeColor: isWeeklyReminder
            ? 'bg-amber-100 text-amber-900 border-amber-400 font-bold'
            : 'bg-indigo-100 text-indigo-800 border-indigo-300',
          priority: isWeeklyReminder ? 'high' : 'medium',
        });
      }
    });

    // Password Reset Requests for BOAS
    (passwordResetRequests || [])
      .filter((r) => r.status === 'Menunggu Reset' && (r.mode === 'BOAS' || r.mode === 'ALL'))
      .forEach((r) => {
        list.push({
          id: `pwd-reset-${r.id}`,
          type: 'password_reset',
          title: `Permintaan Reset Password: @${r.username}`,
          message: `Pengguna @${r.username} meminta reset kata sandi akun (${r.mode}). Catatan: "${r.catatan || 'Lupa kata sandi'}". Klik untuk menyetel kata sandi baru di tab Keamanan.`,
          timestamp: r.created_at || now.toISOString(),
          dateStr: formatDate(r.created_at),
          targetTab: 'security-backup',
          badgeLabel: 'Reset Password',
          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
          priority: 'high',
        });
      });

    return list.sort((a, b) => {
      if (a.priority === 'high' && b.priority !== 'high') return -1;
      if (b.priority === 'high' && a.priority !== 'high') return 1;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
  }, [penjadwalanKlien, formulirKlien, passwordResetRequests, isMaskedPHI]);

  // 2. Compute RUTH Notifications ("Semua and Jadwal Bayi Belum Terjadwal")
  const ruthNotifications = useMemo(() => {
    const list: AppNotification[] = [];
    const now = new Date();

    // 2a. Jadwal Bayi Belum Terjadwal:
    // Babies residing in Yayasan (status === 'Tinggal Di Yayasan') without an assigned shift in jadwalPengasuh
    const residentBabies = (dataBayi || []).filter(
      (b) => b.status === 'Tinggal Di Yayasan'
    );

    const scheduledBabyNames = new Set<string>();
    const scheduledBabyIds = new Set<string>();

    (jadwalPengasuh || []).forEach((j) => {
      if (j.bayi_1) scheduledBabyNames.add(j.bayi_1.trim().toLowerCase());
      if (j.bayi_2) scheduledBabyNames.add(j.bayi_2.trim().toLowerCase());
      if (j.bayi_3) scheduledBabyNames.add(j.bayi_3.trim().toLowerCase());
      if (j.bayi_1_id) scheduledBabyIds.add(String(j.bayi_1_id));
      if (j.bayi_2_id) scheduledBabyIds.add(String(j.bayi_2_id));
      if (j.bayi_3_id) scheduledBabyIds.add(String(j.bayi_3_id));
    });

    residentBabies.forEach((bayi) => {
      const nameKey = (bayi.nama || '').trim().toLowerCase();
      const isScheduled =
        (bayi.id && scheduledBabyIds.has(String(bayi.id))) ||
        (nameKey && scheduledBabyNames.has(nameKey));

      if (!isScheduled) {
        const masukDateStr = bayi.tanggal_masuk || bayi.created_at || '';
        let daysSinceMasuk = 0;
        if (masukDateStr) {
          const masukDate = new Date(masukDateStr);
          if (!isNaN(masukDate.getTime())) {
            daysSinceMasuk = Math.max(0, Math.floor((now.getTime() - masukDate.getTime()) / (1000 * 60 * 60 * 24)));
          }
        }

        const displayName = maskPHI(bayi.nama || 'Bayi Yayasan', isMaskedPHI);

        list.push({
          id: `unscheduled-baby-${bayi.id}`,
          type: 'unscheduled_baby',
          title: `Jadwal Bayi Belum Terjadwal: ${displayName}`,
          message: `Bayi ${displayName} (Tinggal di Yayasan sejak ${formatDate(masukDateStr)}${
            daysSinceMasuk > 0 ? `, ${daysSinceMasuk} hari lalu` : ''
          }) belum memiliki alokasi shift pengasuh. Harap segera atur jadwal.`,
          timestamp: masukDateStr || now.toISOString(),
          dateStr: formatDate(masukDateStr),
          targetTab: 'jadwal-pengasuh',
          babyName: displayName,
          badgeLabel: 'Jadwal Belum Ada',
          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
          priority: 'high',
        });
      }
    });

    // 2b. Shift Alerts for RUTH (e.g. Tukar Shift, Izin)
    (jadwalPengasuh || [])
      .filter((j) => j.status === 'Tukar Shift' || j.status === 'Izin')
      .forEach((j) => {
        const pengasuhName = j.nama_pengasuh || j.pengasuh || 'Pengasuh RUTH';
        list.push({
          id: `shift-alert-${j.id}`,
          type: 'shift_alert',
          title: `Perubahan Shift: ${pengasuhName}`,
          message: `Pengasuh ${pengasuhName} berstatus ${j.status} pada jadwal ${formatDate(j.tanggal)} (${j.jam_shift || j.shift || 'Shift'}). Catatan: ${j.catatan || 'Perlu penyesuaian shift.'}`,
          timestamp: j.tanggal || now.toISOString(),
          dateStr: formatDate(j.tanggal),
          targetTab: 'jadwal-pengasuh',
          badgeLabel: j.status || 'Perubahan Shift',
          badgeColor: 'bg-amber-100 text-amber-800 border-amber-300 font-bold',
          priority: 'medium',
        });
      });

    // Password Reset Requests for RUTH
    (passwordResetRequests || [])
      .filter((r) => r.status === 'Menunggu Reset' && (r.mode === 'RUTH' || r.mode === 'ALL'))
      .forEach((r) => {
        list.push({
          id: `pwd-reset-${r.id}`,
          type: 'password_reset',
          title: `Permintaan Reset Password: @${r.username}`,
          message: `Pengguna @${r.username} meminta reset kata sandi akun (${r.mode}). Catatan: "${r.catatan || 'Lupa kata sandi'}". Klik untuk menyetel kata sandi baru di tab Keamanan.`,
          timestamp: r.created_at || now.toISOString(),
          dateStr: formatDate(r.created_at),
          targetTab: 'security-backup',
          badgeLabel: 'Reset Password',
          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
          priority: 'high',
        });
      });

    return list.sort((a, b) => {
      if (a.priority === 'high' && b.priority !== 'high') return -1;
      if (b.priority === 'high' && a.priority !== 'high') return 1;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
  }, [dataBayi, jadwalPengasuh, passwordResetRequests, isMaskedPHI]);

  // Active notifications list based on appMode
  const activeModeNotifications = useMemo(() => {
    return appMode === 'RUTH' ? ruthNotifications : boasNotifications;
  }, [appMode, ruthNotifications, boasNotifications]);

  // Filtered notifications
  const filteredNotifications = useMemo(() => {
    if (appMode === 'RUTH') {
      if (activeFilter === 'unscheduled_baby') {
        return activeModeNotifications.filter((n) => n.type === 'unscheduled_baby');
      }
      return activeModeNotifications;
    } else {
      if (activeFilter === 'appointments') {
        return activeModeNotifications.filter((n) => n.type === 'pending_appointment');
      }
      if (activeFilter === 'unscheduled') {
        return activeModeNotifications.filter((n) => n.type === 'unscheduled_client');
      }
      return activeModeNotifications;
    }
  }, [appMode, activeFilter, activeModeNotifications]);

  // Counts
  const unreadCount = useMemo(() => {
    return activeModeNotifications.filter((n) => !readIds.includes(n.id)).length;
  }, [activeModeNotifications, readIds]);

  const appointmentsCount = useMemo(() => {
    return boasNotifications.filter((n) => n.type === 'pending_appointment').length;
  }, [boasNotifications]);

  const unscheduledClientsCount = useMemo(() => {
    return boasNotifications.filter((n) => n.type === 'unscheduled_client').length;
  }, [boasNotifications]);

  const unscheduledBabiesCount = useMemo(() => {
    return ruthNotifications.filter((n) => n.type === 'unscheduled_baby').length;
  }, [ruthNotifications]);

  const handleNotificationClick = (item: AppNotification) => {
    handleMarkAsRead(item.id);
    if (item.targetTab === 'penjadwalan-klien') {
      if (appMode !== 'BOAS' && onSwitchMode) {
        onSwitchMode('BOAS');
      }
      onSelectTab('penjadwalan-klien');
    } else if (item.targetTab === 'jadwal-pengasuh') {
      if (appMode !== 'RUTH' && onSwitchMode) {
        onSwitchMode('RUTH');
      }
      onSelectTab('jadwal-pengasuh');
    } else {
      onSelectTab(item.targetTab);
    }
    setIsOpen(false);
  };

  // Clear Dummy Data from System
  const handleClearDummyData = async () => {
    try {
      setIsResettingData(true);
      setResetMessage(null);
      const res = await fetch('/api/system/clear-dummy-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        handleResetReadStatus();
        if (onReloadData) {
          await onReloadData();
        }
        setResetMessage('Seluruh data dummy berhasil dihapus!');
        setTimeout(() => setResetMessage(null), 3000);
      }
    } catch (e) {
      setResetMessage('Gagal menghapus data dummy.');
      setTimeout(() => setResetMessage(null), 3000);
    } finally {
      setIsResettingData(false);
    }
  };

  // Seed / Generate Dummy Data for Testing
  const handleSeedDummyData = async () => {
    try {
      setIsResettingData(true);
      setResetMessage(null);
      const res = await fetch('/api/system/seed-dummy-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        handleResetReadStatus();
        if (onReloadData) {
          await onReloadData();
        }
        setResetMessage('Data dummy berhasil dimuat (Siti Rahmawati 6 hari kerja)!');
        setTimeout(() => setResetMessage(null), 4000);
      }
    } catch (e) {
      setResetMessage('Gagal memuat data dummy.');
      setTimeout(() => setResetMessage(null), 3000);
    } finally {
      setIsResettingData(false);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        id="notification-bell-btn"
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title={unreadCount > 0 ? `${unreadCount} notifikasi baru (${appMode})` : `Notifikasi Sistem (${appMode})`}
        aria-label="Notifikasi Sistem"
        className={`relative p-2 sm:p-2.5 rounded-xl border transition-all flex items-center justify-center cursor-pointer shadow-xs focus:ring-2 focus:ring-[#E4DA72] ${
          isOpen
            ? 'bg-[#E4DA72] text-[#3E0F8D] border-[#E4DA72]'
            : 'bg-[#28095E]/80 text-white hover:bg-[#9564DD]/40 border-[#9564DD]/40'
        }`}
      >
        <Bell className={`w-4 h-4 sm:w-5 sm:h-5 ${isOpen ? 'text-[#3E0F8D]' : 'text-[#E4DA72]'}`} />
        
        {/* Unread Badge Counter */}
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold border-2 border-[#3E0F8D] shadow-sm animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Popover */}
      {isOpen && (
        <>
          {/* Mobile backdrop to dismiss dropdown cleanly */}
          <div
            className="fixed inset-0 bg-black/25 sm:hidden z-40 animate-in fade-in duration-150"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
          <div
            id="notification-dropdown-panel"
            className="fixed inset-x-3 top-16 mx-auto sm:mx-0 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto max-w-md sm:w-96 bg-white text-gray-900 rounded-2xl shadow-2xl border border-purple-200 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 origin-top"
          >
          {/* Header */}
          <div className="px-4 py-3 bg-[#3E0F8D] text-white flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Bell className="w-4 h-4 text-[#E4DA72]" />
              <h3 className="font-extrabold text-sm tracking-wide">
                Pusat Notifikasi {appMode === 'RUTH' ? 'RUTH' : 'BOAS'}
              </h3>
              {unreadCount > 0 && (
                <span className="bg-[#E4DA72] text-[#3E0F8D] text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                  {unreadCount} Baru
                </span>
              )}
            </div>

            <div className="flex items-center space-x-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleMarkAllAsRead(activeModeNotifications)}
                  className="text-[11px] text-purple-200 hover:text-white px-2 py-1 rounded hover:bg-[#28095E] transition-all flex items-center space-x-1"
                  title="Tandai semua sudah dibaca"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#E4DA72]" />
                  <span>Baca Semua</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-purple-200 hover:text-white hover:bg-[#28095E] transition-all"
                title="Tutup Notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mode Badge & Feedback Bar */}
          {resetMessage && (
            <div className="px-4 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center space-x-1.5 animate-in fade-in">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{resetMessage}</span>
            </div>
          )}

          {/* Filter Tabs */}
          {appMode === 'RUTH' ? (
            /* RUTH Tabs: "Semua" and "Jadwal Bayi Belum Terjadwal" */
            <div className="flex items-center border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-xs font-semibold gap-1.5">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all ${
                  activeFilter === 'all'
                    ? 'bg-white text-[#3E0F8D] shadow-xs font-bold border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Semua ({ruthNotifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('unscheduled_baby')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all ${
                  activeFilter === 'unscheduled_baby'
                    ? 'bg-white text-[#3E0F8D] shadow-xs font-bold border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Jadwal Bayi Belum Terjadwal ({unscheduledBabiesCount})
              </button>
            </div>
          ) : (
            /* BOAS Tabs: "Semua", "Janji Temu", "Belum Terjadwal" */
            <div className="flex items-center border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-xs font-semibold gap-1">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`flex-1 py-1.5 px-1.5 rounded-lg text-center transition-all ${
                  activeFilter === 'all'
                    ? 'bg-white text-[#3E0F8D] shadow-xs font-bold border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Semua ({boasNotifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('appointments')}
                className={`flex-1 py-1.5 px-1.5 rounded-lg text-center transition-all ${
                  activeFilter === 'appointments'
                    ? 'bg-white text-[#3E0F8D] shadow-xs font-bold border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Janji Temu ({appointmentsCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('unscheduled')}
                className={`flex-1 py-1.5 px-1.5 rounded-lg text-center transition-all ${
                  activeFilter === 'unscheduled'
                    ? 'bg-white text-[#3E0F8D] shadow-xs font-bold border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Belum Terjadwal ({unscheduledClientsCount})
              </button>
            </div>
          )}

          {/* Notification List */}
          <div className="max-h-80 sm:max-h-96 overflow-y-auto divide-y divide-gray-100 bg-white">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3 border border-emerald-200">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-gray-800">Semua Terkendali</h4>
                <p className="text-xs text-gray-500 mt-1 max-w-[260px] mx-auto">
                  {appMode === 'RUTH'
                    ? activeFilter === 'unscheduled_baby'
                      ? 'Semua bayi tinggal di yayasan telah memiliki jadwal shift pengasuh.'
                      : 'Tidak ada notifikasi shift atau jadwal bayi yang tertunda.'
                    : activeFilter === 'appointments'
                    ? 'Tidak ada janji temu konseling yang berstatus menunggu sesi.'
                    : activeFilter === 'unscheduled'
                    ? 'Semua formulir klien telah memiliki jadwal konseling aktif.'
                    : 'Tidak ada notifikasi konseling tertunda untuk saat ini.'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((item) => {
                const isRead = readIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => handleNotificationClick(item)}
                    className={`p-3.5 hover:bg-purple-50/60 cursor-pointer transition-colors relative flex items-start space-x-3 text-left ${
                      !isRead ? 'bg-purple-50/25' : 'bg-white opacity-80 hover:opacity-100'
                    }`}
                  >
                    {/* Unread indicator dot */}
                    {!isRead && (
                      <span className="absolute top-4 left-1.5 w-2 h-2 rounded-full bg-purple-600 ring-2 ring-purple-200" />
                    )}

                    {/* Icon by Type */}
                    <div className="shrink-0 mt-0.5">
                      {item.type === 'password_reset' ? (
                        <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center border border-rose-300">
                          <KeyRound className="w-4 h-4" />
                        </div>
                      ) : item.type === 'unscheduled_baby' ? (
                        <div className="w-8 h-8 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center border border-purple-200">
                          <Baby className="w-4 h-4" />
                        </div>
                      ) : item.type === 'shift_alert' ? (
                        <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center border border-amber-300">
                          <CalendarClock className="w-4 h-4" />
                        </div>
                      ) : item.type === 'pending_appointment' ? (
                        <div className="w-8 h-8 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center border border-purple-200">
                          <Calendar className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center border border-indigo-200">
                          <Clock className="w-4 h-4" />
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-xs font-bold text-gray-900 truncate">
                          {item.title}
                        </span>
                        {item.badgeLabel && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-md border shrink-0 font-bold ${
                              item.badgeColor || 'bg-gray-100 text-gray-700 border-gray-200'
                            }`}
                          >
                            {item.badgeLabel}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-gray-600 leading-relaxed line-clamp-2">
                        {item.message}
                      </p>

                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-gray-100/60">
                        <span className="text-[10px] text-gray-400 font-medium">
                          {item.dateStr || 'Terbaru'}
                        </span>
                        <span className="text-[10px] font-bold text-[#3E0F8D] flex items-center space-x-0.5 hover:underline">
                          <span>
                            {item.type === 'unscheduled_baby'
                              ? 'Atur Shift Bayi'
                              : item.type === 'unscheduled_client'
                              ? 'Jadwalkan Klien'
                              : item.type === 'shift_alert'
                              ? 'Lihat Roster Shift'
                              : 'Lihat Jadwal'}
                          </span>
                          <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Actions: Reset Read Status, Generate Dummy Data & Clear Dummy Data */}
          <div className="px-3.5 py-2.5 bg-gray-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={handleSeedDummyData}
                disabled={isResettingData}
                className="text-[#3E0F8D] hover:text-[#28095E] font-bold flex items-center space-x-1.5 hover:underline disabled:opacity-50 cursor-pointer"
                title="Muat data dummy pengujian (dengan Siti Rahmawati 6 hari kerja)"
              >
                <Database className="w-3.5 h-3.5 text-[#3E0F8D]" />
                <span>{isResettingData ? 'Memproses...' : 'Muat Data Dummy Testing'}</span>
              </button>

              <span className="text-gray-300">|</span>

              <button
                type="button"
                onClick={handleClearDummyData}
                disabled={isResettingData}
                className="text-rose-700 hover:text-rose-900 font-bold flex items-center space-x-1.5 hover:underline disabled:opacity-50 cursor-pointer"
                title="Hapus seluruh data dummy pengujian dari sistem"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>Hapus Data Dummy</span>
              </button>
            </div>

            {readIds.length > 0 && (
              <button
                type="button"
                onClick={handleResetReadStatus}
                className="text-[11px] text-gray-500 hover:text-[#3E0F8D] font-medium flex items-center space-x-1"
                title="Atur ulang status baca notifikasi"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Status</span>
              </button>
            )}
          </div>
        </div>
      </>
    )}
  </div>
  );
};
