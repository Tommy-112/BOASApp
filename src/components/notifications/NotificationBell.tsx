import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Bell, 
  CalendarClock, 
  AlertTriangle, 
  UserX, 
  CheckCheck, 
  X, 
  ChevronRight, 
  Clock,
  Sparkles,
  Info
} from 'lucide-react';
import { PenjadwalanKlien, FormulirKlien, ActiveTab, AppMode } from '../../types';
import { formatDate, maskPHI } from '../../utils/formatters';

export interface AppNotification {
  id: string;
  type: 'pending_appointment' | 'unscheduled_client';
  title: string;
  subtitle: string;
  clientName: string;
  dateStr?: string;
  timeStr?: string;
  counselorName?: string;
  triase?: string;
  isWeeklyOverdue?: boolean;
  daysAwaiting?: number;
  targetTab: ActiveTab;
  createdAt: string;
}

interface NotificationBellProps {
  penjadwalanKlien: PenjadwalanKlien[];
  formulirKlien: FormulirKlien[];
  isMaskedPHI: boolean;
  appMode: AppMode;
  onNavigateToTab?: (tab: ActiveTab) => void;
}

const STORAGE_KEY = 'boas_ruth_read_notifications_v1';

export const NotificationBell: React.FC<NotificationBellProps> = ({
  penjadwalanKlien = [],
  formulirKlien = [],
  isMaskedPHI,
  appMode: _appMode,
  onNavigateToTab,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'pending_appointment' | 'unscheduled_client'>('all');
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const dropdownRef = useRef<HTMLDivElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);

  // Sync readIds to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(readIds));
    } catch (e) {
      console.error('Failed to save read notifications to localStorage', e);
    }
  }, [readIds]);

  // Click-outside listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        bellButtonRef.current &&
        !bellButtonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Derive notifications from live application data
  const notifications = useMemo(() => {
    const list: AppNotification[] = [];
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // 1. Unscheduled Clients (Intake clients not yet scheduled in Penjadwalan Klien)
    formulirKlien.forEach((fk) => {
      // Check if this intake client has already been scheduled in Penjadwalan Klien
      const isScheduled = penjadwalanKlien.some((pk) => {
        if (pk.formulir_klien_id && pk.formulir_klien_id === fk.id) return true;
        if (pk.nama && fk.nama_lengkap && pk.nama.trim().toLowerCase() === fk.nama_lengkap.trim().toLowerCase()) return true;
        if (pk.email && fk.email && pk.email.trim().toLowerCase() === fk.email.trim().toLowerCase()) return true;
        return false;
      });

      if (!isScheduled) {
        let diffDays = 0;
        let createdIso = new Date().toISOString();
        if (fk.timestamp) {
          const intakeDate = new Date(fk.timestamp.replace(' ', 'T'));
          if (!isNaN(intakeDate.getTime())) {
            createdIso = intakeDate.toISOString();
            diffDays = Math.max(0, Math.floor((today.getTime() - intakeDate.getTime()) / (1000 * 60 * 60 * 24)));
          }
        }
        const isWeekly = diffDays >= 7;

        list.push({
          id: `unscheduled-${fk.id}`,
          type: 'unscheduled_client',
          title: 'Klien Belum Dijadwalkan',
          subtitle: isWeekly 
            ? `Pengingat Mingguan: Mendaftar ${diffDays} hari lalu dan belum masuk jadwal konseling.`
            : `Mendaftar ${diffDays === 0 ? 'hari ini' : `${diffDays} hari lalu`}, belum dialokasikan ke jadwal konselor.`,
          clientName: fk.nama_lengkap || 'Klien Baru',
          dateStr: fk.timestamp ? fk.timestamp.split(' ')[0] : todayStr,
          isWeeklyOverdue: isWeekly,
          daysAwaiting: diffDays,
          targetTab: 'penjadwalan-klien',
          createdAt: createdIso,
        });
      }
    });

    // 2. Pending Appointments (Jadwal dengan status 'Menunggu Sesi' atau janji temu aktif mendatang)
    penjadwalanKlien.forEach((pk) => {
      const scheduleDate = pk.tanggal_jadwal || pk.tgl_masuk || '';
      const isPending = pk.status_sesi === 'Menunggu Sesi' || (scheduleDate && scheduleDate >= todayStr && pk.status_sesi !== 'Selesai');

      if (isPending) {
        const isToday = scheduleDate === todayStr;
        const isFuture = scheduleDate > todayStr;
        
        let labelTiming = 'Janji Temu Menunggu Sesi';
        if (isToday) {
          labelTiming = 'Janji Temu Hari Ini';
        } else if (isFuture) {
          labelTiming = 'Janji Temu Mendatang';
        }

        list.push({
          id: `pending-appt-${pk.id}`,
          type: 'pending_appointment',
          title: labelTiming,
          subtitle: `Jadwal: ${formatDate(scheduleDate)} • Pukul: ${pk.jam_sesi || 'Slot jam belum ditentukan'}`,
          clientName: pk.nama || 'Klien Konseling',
          dateStr: scheduleDate,
          timeStr: pk.jam_sesi,
          counselorName: pk.pj_konselor || 'Belum ditunjuk',
          triase: pk.status_triase || 'Belum Ditentukan',
          targetTab: 'penjadwalan-klien',
          createdAt: pk.created_at || scheduleDate || new Date().toISOString(),
        });
      }
    });

    // Sort: Unscheduled weekly reminders first, then today's appointments, then newest
    return list.sort((a, b) => {
      if (a.isWeeklyOverdue && !b.isWeeklyOverdue) return -1;
      if (!a.isWeeklyOverdue && b.isWeeklyOverdue) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [formulirKlien, penjadwalanKlien]);

  // Unread count (notifications whose IDs are not in readIds)
  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !readIds.includes(n.id)).length;
  }, [notifications, readIds]);

  // Filtered notifications
  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    return notifications.filter((n) => n.type === activeFilter);
  }, [notifications, activeFilter]);

  const handleMarkAllAsRead = () => {
    const allIds = notifications.map((n) => n.id);
    setReadIds(Array.from(new Set([...readIds, ...allIds])));
  };

  const handleItemClick = (notification: AppNotification) => {
    // Mark this specific item as read
    if (!readIds.includes(notification.id)) {
      setReadIds((prev) => [...prev, notification.id]);
    }
    setIsOpen(false);
    if (onNavigateToTab) {
      onNavigateToTab(notification.targetTab);
    }
  };

  const toggleReadStatus = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (readIds.includes(id)) {
      setReadIds((prev) => prev.filter((item) => item !== id));
    } else {
      setReadIds((prev) => [...prev, id]);
    }
  };

  const getTriaseBadge = (status?: string) => {
    switch (status) {
      case 'Kode Merah':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'Kode Kuning':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Kode Hijau':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Kode Hitam':
        return 'bg-gray-800 text-white border-gray-700';
      default:
        return 'bg-purple-100 text-purple-800 border-purple-200';
    }
  };

  return (
    <div className="relative inline-block">
      {/* Bell Trigger Button */}
      <button
        ref={bellButtonRef}
        id="navbar-notification-bell-btn"
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title="Notifikasi Sistem (Janji Temu & Klien Belum Dijadwalkan)"
        aria-label="Buka Notifikasi Sistem"
        className={`relative p-2 sm:p-2.5 rounded-xl border transition-all flex items-center justify-center cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-[#E4DA72] ${
          isOpen
            ? 'bg-[#E4DA72] text-[#3E0F8D] border-[#E4DA72] ring-2 ring-[#E4DA72]/40'
            : 'bg-[#28095E]/80 text-white hover:bg-[#9564DD]/40 border-[#9564DD]/40'
        }`}
      >
        <Bell className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform ${isOpen ? 'rotate-12 text-[#3E0F8D]' : 'text-[#E4DA72]'}`} />
        
        {/* Unread Badge Counter */}
        {unreadCount > 0 && (
          <span 
            id="notification-badge-counter"
            className="absolute -top-1 -right-1 flex items-center justify-center min-w-5 h-5 px-1 text-[11px] font-black text-white bg-rose-600 border-2 border-[#3E0F8D] rounded-full shadow-sm animate-in zoom-in"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown Popover */}
      {isOpen && (
        <div
          ref={dropdownRef}
          id="navbar-notification-dropdown"
          className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2.5 sm:w-[420px] max-w-sm sm:max-w-none bg-white rounded-2xl shadow-2xl border border-gray-200 text-gray-900 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="p-4 bg-gradient-to-r from-[#3E0F8D] to-[#5C16C5] text-white flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center border border-white/20">
                <Bell className="w-4 h-4 text-[#E4DA72]" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm sm:text-base leading-tight flex items-center space-x-1.5">
                  <span>Pemberitahuan Sistem</span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#E4DA72] text-[#3E0F8D]">
                      {unreadCount} Baru
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-purple-200">
                  Janji temu & pengingat klien belum dijadwalkan
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-1">
              {unreadCount > 0 && (
                <button
                  id="btn-mark-all-read"
                  type="button"
                  onClick={handleMarkAllAsRead}
                  title="Tandai Semua Dibaca"
                  className="p-1.5 hover:bg-white/10 text-purple-200 hover:text-white rounded-lg transition-colors text-xs font-semibold flex items-center space-x-1 cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4 text-[#E4DA72]" />
                  <span className="hidden sm:inline text-[11px]">Tandai Dibaca</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-purple-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2 bg-gray-50/90 text-xs gap-1">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                activeFilter === 'all'
                  ? 'bg-[#3E0F8D] text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-200/60'
              }`}
            >
              Semua ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('pending_appointment')}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                activeFilter === 'pending_appointment'
                  ? 'bg-[#3E0F8D] text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-200/60'
              }`}
            >
              <span>Janji Temu ({notifications.filter(n => n.type === 'pending_appointment').length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('unscheduled_client')}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                activeFilter === 'unscheduled_client'
                  ? 'bg-[#3E0F8D] text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-200/60'
              }`}
            >
              <span>Belum Dijadwalkan ({notifications.filter(n => n.type === 'unscheduled_client').length})</span>
            </button>
          </div>

          {/* Notifications List Body */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-gray-100">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-2.5">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                  <Sparkles className="w-6 h-6 text-emerald-600" />
                </div>
                <h4 className="text-sm font-bold text-gray-800">
                  Semua Notifikasi Bersih!
                </h4>
                <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                  Tidak ada janji temu yang tertunda atau klien formulir yang belum dijadwalkan saat ini.
                </p>
              </div>
            ) : (
              filteredNotifications.map((notif) => {
                const isRead = readIds.includes(notif.id);
                const isUnscheduled = notif.type === 'unscheduled_client';
                const isPendingAppt = notif.type === 'pending_appointment';

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleItemClick(notif)}
                    className={`p-3.5 sm:p-4 transition-colors cursor-pointer flex items-start space-x-3 text-left group ${
                      isRead ? 'bg-white hover:bg-gray-50 opacity-80' : 'bg-purple-50/40 hover:bg-purple-50/80'
                    }`}
                  >
                    {/* Icon Accent */}
                    <div className="mt-0.5 shrink-0">
                      {isUnscheduled ? (
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                          notif.isWeeklyOverdue
                            ? 'bg-rose-100 text-rose-700 border-rose-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}>
                          {notif.isWeeklyOverdue ? (
                            <AlertTriangle className="w-4 h-4 text-rose-700" />
                          ) : (
                            <UserX className="w-4 h-4 text-amber-700" />
                          )}
                        </div>
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center border border-purple-200">
                          <CalendarClock className="w-4 h-4 text-[#3E0F8D]" />
                        </div>
                      )}
                    </div>

                    {/* Content Details */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
                          isUnscheduled
                            ? notif.isWeeklyOverdue
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-purple-50 text-purple-800 border-purple-200'
                        }`}>
                          {notif.isWeeklyOverdue 
                            ? 'Pengingat Mingguan' 
                            : isUnscheduled 
                            ? 'Formulir Masuk' 
                            : 'Janji Temu Sesi'}
                        </span>

                        <span className="text-[10px] text-gray-400 font-medium">
                          {formatDate(notif.dateStr)}
                        </span>
                      </div>

                      <h5 className="text-xs sm:text-sm font-extrabold text-gray-900 group-hover:text-[#3E0F8D] transition-colors truncate">
                        {maskPHI(notif.clientName, isMaskedPHI)}
                      </h5>

                      <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                        {notif.subtitle}
                      </p>

                      {/* Extra Meta Badges */}
                      <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {isPendingAppt && notif.counselorName && (
                          <span className="inline-flex items-center text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md font-medium">
                            Konselor: <strong className="ml-1 text-gray-800">{maskPHI(notif.counselorName, isMaskedPHI)}</strong>
                          </span>
                        )}

                        {isPendingAppt && notif.triase && (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-bold border ${getTriaseBadge(notif.triase)}`}>
                            {notif.triase}
                          </span>
                        )}

                        {isUnscheduled && notif.daysAwaiting !== undefined && (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-bold border ${
                            notif.isWeeklyOverdue
                              ? 'bg-rose-100 text-rose-900 border-rose-300'
                              : 'bg-gray-100 text-gray-700 border-gray-200'
                          }`}>
                            <Clock className="w-3 h-3 mr-1 text-gray-500 inline" />
                            {notif.daysAwaiting === 0 ? 'Baru masuk hari ini' : `Menunggu ${notif.daysAwaiting} hari`}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Quick Action Arrow & Toggle Read */}
                    <div className="flex flex-col items-end space-y-2 shrink-0 self-center">
                      <button
                        type="button"
                        onClick={(e) => toggleReadStatus(e, notif.id)}
                        title={isRead ? 'Tandai belum dibaca' : 'Tandai sudah dibaca'}
                        className="text-gray-400 hover:text-purple-700 p-1 rounded-md hover:bg-gray-100 transition-colors"
                      >
                        <div className={`w-2 h-2 rounded-full ${isRead ? 'bg-gray-300' : 'bg-rose-500 ring-2 ring-rose-200'}`} />
                      </button>
                      <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#3E0F8D] group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="p-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span className="flex items-center space-x-1 text-[11px]">
              <Info className="w-3.5 h-3.5 text-[#3E0F8D]" />
              <span>Klik kartu untuk buka data terkait</span>
            </span>

            {onNavigateToTab && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onNavigateToTab('penjadwalan-klien');
                }}
                className="font-bold text-[#3E0F8D] hover:underline cursor-pointer text-xs"
              >
                Ke Penjadwalan →
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
