import React, { useState, useRef, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  User,
  Baby,
  HeartHandshake,
  CalendarDays,
  Sparkles,
  Info,
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Users,
  Award,
  ArrowRight,
  X,
  Plus,
  MapPin,
  Lock,
  List,
  Search,
  ExternalLink,
  RefreshCw,
  Check,
  MessageCircle,
  Download,
  FileSpreadsheet,
  Activity
} from 'lucide-react';
import { KirimJadwalWAModal } from '../ruth/KirimJadwalWAModal';
import {
  initGoogleCalendarAuth,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  syncBoasScheduleToGoogle,
  syncRuthShiftToGoogle,
} from '../../services/googleCalendarService';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AppMode,
  LaporanSesiKonseling,
  JadwalPengasuh,
  PenjadwalanKlien,
  FormulirKlien,
  DaftarKonselor,
  DataPengasuh,
  DataBayi,
  UserAccount,
  TipeKlien,
  StatusTriase,
  PasswordResetRequest
} from '../../types';
import { SearchHistoryDropdown } from '../common/SearchFilterBar';
import { recordSearchHistory } from '../../utils/searchHistory';
import {
  computeBaby24HourCoverage,
  parseTimeRangeToMinutes,
  formatMinutesToHHMM,
  calculateShiftDurationHours,
  computePengasuhHoursSummary,
  computeCaregiverWeeklyWorkDays,
  getExpiringRuthScheduleWeeks
} from '../../utils/shiftCoverage';
import {
  exportRuthWeeklyScheduleToPdf,
  exportRuthWeeklyScheduleToCsv
} from '../../utils/ruthScheduleExport';
import { formatDate, maskPHI } from '../../utils/formatters';
import { logExportAudit } from '../../utils/authFetch';

interface DashboardCalendarViewProps {
  appMode: AppMode;
  laporanSesiKonseling: LaporanSesiKonseling[];
  jadwalPengasuh: JadwalPengasuh[];
  penjadwalanKlien: PenjadwalanKlien[];
  formulirKlien?: FormulirKlien[];
  daftarKonselor?: DaftarKonselor[];
  dataPengasuh: DataPengasuh[];
  dataBayi: DataBayi[];
  passwordResetRequests?: PasswordResetRequest[];
  currentUser: UserAccount;
  canEdit?: boolean;
  isMaskedPHI?: boolean;
  onAddPenjadwalanKlien?: (item: Omit<PenjadwalanKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onNavigateToTab?: (tab: any) => void;
}

const TIME_SLOTS_30MIN = Array.from({ length: 48 }, (_, i) => {
  const mins = i * 30;
  return {
    index: i,
    minutes: mins,
    label: formatMinutesToHHMM(mins),
  };
});

export const DashboardCalendarView: React.FC<DashboardCalendarViewProps> = ({
  appMode,
  laporanSesiKonseling: _laporanSesiKonseling,
  jadwalPengasuh,
  penjadwalanKlien,
  formulirKlien = [],
  daftarKonselor = [],
  dataPengasuh,
  dataBayi,
  passwordResetRequests = [],
  currentUser,
  canEdit = true,
  isMaskedPHI = false,
  onAddPenjadwalanKlien,
  onNavigateToTab,
}) => {
  // Calendar state
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [selectedBoasSchedule, setSelectedBoasSchedule] = useState<PenjadwalanKlien | null>(null);
  const [selectedRuthItem, setSelectedRuthItem] = useState<JadwalPengasuh | null>(null);

  // Day Timeline View state for BOAS (triggered on double-click of a day cell)
  const [dayTimelineModalDate, setDayTimelineModalDate] = useState<string | null>(null);
  const [isDraggingSlot, setIsDraggingSlot] = useState(false);
  const [dragStartSlot, setDragStartSlot] = useState<number>(18); // Default 09:00 (18 * 30 = 540)
  const [dragEndSlot, setDragEndSlot] = useState<number>(19); // Default 10:00 (1 hour duration = 20 * 30 = 600)
  const [quickDurationMinutes, setQuickDurationMinutes] = useState<number>(60); // Default 1 hour duration
  const [isSubmittingQuickSchedule, setIsSubmittingQuickSchedule] = useState(false);
  const [quickScheduleSuccess, setQuickScheduleSuccess] = useState<string | null>(null);
  // Mobile & view mode states
  const [boasViewMode, setBoasViewMode] = useState<'month' | 'agenda'>('month');
  const [selectedMobileDate, setSelectedMobileDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [agendaSearch, setAgendaSearch] = useState<string>('');
  const [isAgendaHistoryOpen, setIsAgendaHistoryOpen] = useState<boolean>(false);
  const [timelineModalMobileTab, setTimelineModalMobileTab] = useState<'timeline' | 'form'>('timeline');

  // Google Calendar Integration states
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [isGoogleModalOpen, setIsGoogleModalOpen] = useState(false);
  const [isWAModalOpen, setIsWAModalOpen] = useState(false);
  const [googleSyncLoadingId, setGoogleSyncLoadingId] = useState<string | null>(null);
  const [googleSyncFeedback, setGoogleSyncFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    link?: string;
  } | null>(null);
  const [bulkSyncProgress, setBulkSyncProgress] = useState<{
    total: number;
    current: number;
    success: number;
    failed: number;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleCalendarAuth(
      (user) => setGoogleUser(user),
      () => setGoogleUser(null)
    );
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const clean = agendaSearch.trim();
    if (clean.length < 2) return;
    const timer = window.setTimeout(() => {
      recordSearchHistory(
        {
          query: clean,
          module: 'BOAS',
          tab: 'dashboard',
          tabLabel: 'Dashboard (Agenda)',
        },
        currentUser?.id || currentUser?.username || 'default'
      );
    }, 900);
    return () => window.clearTimeout(timer);
  }, [agendaSearch, currentUser?.id, currentUser?.username]);

  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const isAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.role === 'counselor_boas' ||
    currentUser?.account_type === 'admin';

  const isBoasCounselor = !isAdmin;

  const isOwnBoasSchedule = (k: PenjadwalanKlien): boolean => {
    if (!isBoasCounselor) return true;
    if (k.konselor_id && currentUser?.id && String(k.konselor_id) === String(currentUser.id)) {
      return true;
    }

    const linkedRecord = daftarKonselor.find(
      (dk) => dk.account_id && currentUser?.id && String(dk.account_id) === String(currentUser.id)
    );
    const cf = (k.pj_konselor || '').trim().toLowerCase();
    if (!cf) return false;

    const candidateNames = [
      (currentUser?.name || '').trim().toLowerCase(),
      (currentUser?.username || '').trim().toLowerCase(),
      (linkedRecord?.nama || '').trim().toLowerCase(),
      (linkedRecord?.nama_lengkap || '').trim().toLowerCase(),
    ].filter(Boolean);

    return candidateNames.some((cand) => {
      const candClean = cand.replace(/^kak/, '').trim();
      const parts = cand.split(/\s+/).filter((p) => p.length > 2 && p !== 'kak');
      return (
        cf.includes(cand) ||
        cand.includes(cf) ||
        (candClean.length > 2 && (cf.includes(candClean) || candClean.includes(cf))) ||
        parts.some((part) => cf.includes(part) || part.includes(cf))
      );
    });
  };

  const visiblePenjadwalanKlien = isBoasCounselor
    ? penjadwalanKlien.filter(isOwnBoasSchedule)
    : penjadwalanKlien;

  const [quickForm, setQuickForm] = useState({
    formulir_klien_id: '',
    nama: '',
    pj_konselor: daftarKonselor[0]?.nama || '',
    startTime: '09:00',
    endTime: '10:00',
    tipe_klien: 'Klien External' as TipeKlien,
    status_triase: 'Belum Ditentukan' as StatusTriase,
    status_sesi: 'Menunggu Sesi' as PenjadwalanKlien['status_sesi'],
    online_offline: 'Offline',
    tempat_konseling: '',
    catatan_jadwal: '',
    email: '',
    alamat: '',
    kelamin: 'P' as 'L' | 'P',
  });

  // Floating bottom-right corner widget state for RUTH
  const [isRosterDrawerOpen, setIsRosterDrawerOpen] = useState(true);
  const [rosterDrawerTab, setRosterDrawerTab] = useState<'bayi' | 'pengasuh'>('bayi');

  // Auto-scroll day timeline to 08:00 when modal opens
  useEffect(() => {
    if (dayTimelineModalDate && timelineScrollRef.current) {
      // 08:00 is slot 16 -> 16 * 28px = 448px
      timelineScrollRef.current.scrollTop = 420;
    }
  }, [dayTimelineModalDate]);

  // Month navigation helpers for BOAS
  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const prevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Week navigation helpers for RUTH
  const nextWeek = () => {
    const next = new Date(currentDate);
    next.setDate(next.getDate() + 7);
    setCurrentDate(next);
  };

  const prevWeek = () => {
    const prev = new Date(currentDate);
    prev.setDate(prev.getDate() - 7);
    setCurrentDate(prev);
  };

  // Get days of month for BOAS
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const startingDayOfWeek = (firstDayOfMonth.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = lastDayOfMonth.getDate();

  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  // Get 7 days of current week for RUTH
  const getWeekDates = (date: Date) => {
    const curr = new Date(date);
    const day = curr.getDay();
    const diff = curr.getDate() - day + (day === 0 ? -6 : 1); // Monday is first day
    const monday = new Date(curr.setDate(diff));

    const week: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const nextDay = new Date(monday);
      nextDay.setDate(monday.getDate() + i);
      week.push(nextDay);
    }
    return week;
  };

  const weekDays = getWeekDates(currentDate);
  const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

  // Helper to format date YYYY-MM-DD
  const formatDateISO = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Scheduled sessions map for BOAS (scoped to own schedule for Konselor BOAS; full for Admin)
  const currentMonthSchedules = visiblePenjadwalanKlien.filter((k) => {
    const dateVal = k.tanggal_jadwal || k.tgl_masuk;
    if (!dateVal) return false;
    const sessionDate = new Date(dateVal);
    return sessionDate.getFullYear() === year && sessionDate.getMonth() === month;
  });

  // Week calculations for RUTH (24-Hour Full Coverage Check)
  const weekDateStrings = weekDays.map((d) => formatDateISO(d));
  const weekShifts = jadwalPengasuh.filter((j) => weekDateStrings.includes(j.tanggal));
  const expiringRuthWeeks = appMode === 'RUTH' ? getExpiringRuthScheduleWeeks(jadwalPengasuh || []) : [];

  // Active babies (status 'Tinggal Di Yayasan' or undefined)
  const activeBabies = dataBayi.filter((b) => b.status === 'Tinggal Di Yayasan' || !b.status);

  // Unassigned babies audit for each baby across this week (requires full 24h coverage per day)
  const unassignedBabiesAudit = activeBabies.map((baby) => {
    const unhandledDays: string[] = [];
    const unhandledDayDetails: string[] = [];
    let completelyEmptyDaysCount = 0;

    weekDays.forEach((dayDate) => {
      const dateStr = formatDateISO(dayDate);
      const shiftsOnDay = weekShifts.filter((s) => s.tanggal === dateStr);
      const cov = computeBaby24HourCoverage(baby.nama, shiftsOnDay);
      const dayLabel = dayNames[(dayDate.getDay() + 6) % 7];

      if (!cov.isFullyCovered24h) {
        unhandledDays.push(dayLabel);
        unhandledDayDetails.push(`${dayLabel} (${cov.uncoveredRanges.join(' & ')})`);
      }
      if (!cov.hasAnyShift) {
        completelyEmptyDaysCount += 1;
      }
    });

    // Also compute today's (or first unhandled day's) specific hour gaps for quick display
    const todayStr = formatDateISO(currentDate);
    const shiftsToday = jadwalPengasuh.filter((s) => s.tanggal === todayStr);
    const todayCoverage = computeBaby24HourCoverage(baby.nama, shiftsToday);

    const isCompletelyUnassigned = completelyEmptyDaysCount === 7;
    return {
      baby,
      unhandledDays,
      unhandledDayDetails,
      todayUncoveredRanges: todayCoverage.uncoveredRanges,
      isTodayFullyCovered: todayCoverage.isFullyCovered24h,
      isCompletelyUnassigned,
      unhandledCount: unhandledDays.length,
    };
  });

  // Filter only babies that have at least 1 day without full 24h assigned coverage
  const babiesNeedingCare = unassignedBabiesAudit.filter((b) => b.unhandledCount > 0);

  // Pengasuh weekly work days quota & assignment audit (Rule: Max 5 work days per week, mandatory 2 off days)
  const currentWeekMondayStr = weekDateStrings[0] || formatDateISO(currentDate);
  const pengasuhWeeklyAudit = dataPengasuh.map((pengasuh) => {
    const workCheck = computeCaregiverWeeklyWorkDays(
      pengasuh.nama,
      currentWeekMondayStr,
      jadwalPengasuh
    );
    const pName = pengasuh.nama.trim().toLowerCase();
    const assignedShifts = weekShifts.filter((s) => {
      const sName = (s.nama_pengasuh || s.pengasuh || '').trim().toLowerCase();
      return sName === pName;
    });
    const workDaysCount = workCheck.workDaysCount;
    const trackerLevel = workCheck.trackerLevel; // 'green' | 'yellow' | 'red'
    const isMaxedOut = workCheck.trackerLevel === 'red';
    const isUnassigned = workDaysCount === 0;
    const remainingDays = workCheck.remainingDays;
    const shiftCount = assignedShifts.length;
    const hoursSummary = computePengasuhHoursSummary(pengasuh, jadwalPengasuh);
    const weekHours = Number(
      assignedShifts
        .reduce(
          (sum, s) =>
            sum + calculateShiftDurationHours(s.shift_jam_manual || s.jam_shift || s.shift, s.durasi_jam),
          0
        )
        .toFixed(1)
    );

    return {
      pengasuh,
      workCheck,
      workDaysCount,
      trackerLevel,
      remainingDays,
      shiftCount,
      isMaxedOut,
      isUnassigned,
      remainingShifts: remainingDays,
      assignedShifts,
      totalHours: hoursSummary.totalHours,
      weekHours,
    };
  });

  const unassignedPengasuhList = pengasuhWeeklyAudit.filter((p) => p.isUnassigned);

  // Top System Status Summary Card Metrics (scoped by appMode and user role, zero unmasked PII)
  const todayIsoStr = formatDateISO(new Date());
  const isHeadAdminUser = currentUser?.role === 'admin';
  const canHandleBoasResets =
    isHeadAdminUser || currentUser?.role === 'counselor_boas' || Boolean(currentUser?.permissions?.can_reset_password);
  const canHandleRuthResets =
    isHeadAdminUser || currentUser?.role === 'counselor_ruth' || Boolean(currentUser?.permissions?.can_reset_password);

  const pendingBoasResetsCount = canHandleBoasResets
    ? passwordResetRequests.filter(
        (r) =>
          r.status === 'Menunggu Reset' &&
          (r.mode === 'BOAS' || (isHeadAdminUser && (r.mode === 'HEAD_ADMIN' || r.mode === 'ALL' || !r.mode)))
      ).length
    : 0;

  const pendingRuthResetsCount = canHandleRuthResets
    ? passwordResetRequests.filter(
        (r) =>
          r.status === 'Menunggu Reset' &&
          (r.mode === 'RUTH' || (isHeadAdminUser && (r.mode === 'HEAD_ADMIN' || r.mode === 'ALL' || !r.mode)))
      ).length
    : 0;

  const systemSummary = (() => {
    if (appMode === 'BOAS') {
      const activeSessionsCount = visiblePenjadwalanKlien.filter(
        (k) => k.status_sesi === 'Aktif Konseling'
      ).length;
      const todaySessionsCount = visiblePenjadwalanKlien.filter(
        (k) => (k.tanggal_jadwal || k.tgl_masuk) === todayIsoStr && k.status_sesi !== 'Selesai'
      ).length;

      const pendingSessionsCount = visiblePenjadwalanKlien.filter(
        (k) => k.status_sesi === 'Menunggu Sesi'
      ).length;

      let unscheduledClientsCount = 0;
      let weeklyUnscheduledAlertsCount = 0;
      if (isAdmin) {
        const scheduledIds = new Set(
          penjadwalanKlien
            .map((p) => p.formulir_klien_id || p.client_external_id || '')
            .filter(Boolean)
        );
        const scheduledNames = new Set(
          penjadwalanKlien
            .map((p) => (p.nama || '').trim().toLowerCase())
            .filter(Boolean)
        );
        const nowMs = Date.now();
        formulirKlien.forEach((client) => {
          const nameKey = (client.nama_lengkap || client.nama_panggilan || '').trim().toLowerCase();
          const isScheduled =
            (client.id && scheduledIds.has(client.id)) ||
            (nameKey && scheduledNames.has(nameKey));
          if (!isScheduled) {
            unscheduledClientsCount += 1;
            const regDateStr = client.timestamp || client.input_timestamp || client.created_at || '';
            if (regDateStr) {
              const regDate = new Date(regDateStr);
              if (!isNaN(regDate.getTime())) {
                const daysDiff = Math.floor((nowMs - regDate.getTime()) / (1000 * 60 * 60 * 24));
                if (daysDiff >= 7) {
                  weeklyUnscheduledAlertsCount += 1;
                }
              }
            }
          }
        });
      }

      const urgentScheduleAlerts = visiblePenjadwalanKlien.filter((k) => {
        if (k.status_sesi === 'Selesai') return false;
        const isOverdueOrTodayPending =
          k.status_sesi === 'Menunggu Sesi' &&
          typeof k.tanggal_jadwal === 'string' &&
          k.tanggal_jadwal.length > 0 &&
          k.tanggal_jadwal <= todayIsoStr;
        const isCriticalTriase = k.status_triase === 'Kode Merah' || k.status_triase === 'Kode Hitam';
        return isOverdueOrTodayPending || isCriticalTriase;
      }).length;

      const pendingTasksCount = pendingSessionsCount + unscheduledClientsCount + pendingBoasResetsCount;
      const recentAlertsCount = urgentScheduleAlerts + weeklyUnscheduledAlertsCount + pendingBoasResetsCount;

      return {
        activeSessions: {
          count: activeSessionsCount,
          subtext: `${todaySessionsCount} sesi terjadwal hari ini`,
          targetTab: 'penjadwalan-klien' as const,
        },
        pendingTasks: {
          count: pendingTasksCount,
          subtext: isAdmin
            ? `${pendingSessionsCount} menunggu sesi • ${unscheduledClientsCount} belum terjadwal`
            : `${pendingSessionsCount} jadwal menunggu sesi`,
          targetTab:
            pendingSessionsCount === 0 && unscheduledClientsCount === 0 && pendingBoasResetsCount > 0
              ? ('security-backup' as const)
              : ('penjadwalan-klien' as const),
        },
        recentAlerts: {
          count: recentAlertsCount,
          subtext:
            recentAlertsCount === 0
              ? 'Tidak ada peringatan mendesak'
              : `${urgentScheduleAlerts} sesi prioritas • ${pendingBoasResetsCount + weeklyUnscheduledAlertsCount} pengingat sistem`,
          targetTab:
            urgentScheduleAlerts === 0 && weeklyUnscheduledAlertsCount === 0 && pendingBoasResetsCount > 0
              ? ('security-backup' as const)
              : ('penjadwalan-klien' as const),
        },
      };
    }

    // RUTH Mode
    const activeTodayShiftsCount = jadwalPengasuh.filter(
      (j) =>
        j.tanggal === todayIsoStr &&
        (!j.status || j.status === 'Hadir' || j.status === 'Tukar Shift')
    ).length;

    const scheduledBabyNames = new Set<string>();
    const scheduledBabyIds = new Set<string>();
    jadwalPengasuh.forEach((j) => {
      if (j.bayi_1) scheduledBabyNames.add(j.bayi_1.trim().toLowerCase());
      if (j.bayi_2) scheduledBabyNames.add(j.bayi_2.trim().toLowerCase());
      if (j.bayi_3) scheduledBabyNames.add(j.bayi_3.trim().toLowerCase());
      if (j.bayi_1_id) scheduledBabyIds.add(String(j.bayi_1_id));
      if (j.bayi_2_id) scheduledBabyIds.add(String(j.bayi_2_id));
      if (j.bayi_3_id) scheduledBabyIds.add(String(j.bayi_3_id));
    });

    const unscheduledResidentBabiesCount = dataBayi.filter((b) => {
      if (b.status !== 'Tinggal Di Yayasan') return false;
      const nameKey = (b.nama || '').trim().toLowerCase();
      return !(
        (b.id && scheduledBabyIds.has(String(b.id))) ||
        (nameKey && scheduledBabyNames.has(nameKey))
      );
    }).length;

    const shiftAlertsCount = jadwalPengasuh.filter(
      (j) => j.status === 'Tukar Shift' || j.status === 'Izin'
    ).length;

    const pendingTasksCount =
      babiesNeedingCare.length + unassignedPengasuhList.length + pendingRuthResetsCount;
    const recentAlertsCount =
      unscheduledResidentBabiesCount +
      shiftAlertsCount +
      expiringRuthWeeks.length +
      pendingRuthResetsCount;

    return {
      activeSessions: {
        count: activeTodayShiftsCount,
        subtext: `${activeBabies.length} bayi aktif • ${weekShifts.length} shift minggu ini`,
        targetTab: 'jadwal-pengasuh' as const,
      },
      pendingTasks: {
        count: pendingTasksCount,
        subtext: `${babiesNeedingCare.length} bayi butuh 24j • ${unassignedPengasuhList.length} pengasuh kosong`,
        targetTab:
          babiesNeedingCare.length === 0 && unassignedPengasuhList.length === 0 && pendingRuthResetsCount > 0
            ? ('security-backup' as const)
            : ('jadwal-pengasuh' as const),
      },
      recentAlerts: {
        count: recentAlertsCount,
        subtext:
          recentAlertsCount === 0
            ? 'Semua jadwal & shift aman'
            : `${shiftAlertsCount} perubahan shift • ${unscheduledResidentBabiesCount + expiringRuthWeeks.length} jadwal/retensi`,
        targetTab:
          unscheduledResidentBabiesCount === 0 &&
          shiftAlertsCount === 0 &&
          expiringRuthWeeks.length === 0 &&
          pendingRuthResetsCount > 0
            ? ('security-backup' as const)
            : ('jadwal-pengasuh' as const),
      },
    };
  })();

  // Helpers for BOAS Day Timeline Modal (Default 1 Jam / 60 Menit)
  const openDayTimelineModal = (dateStr: string) => {
    setDayTimelineModalDate(dateStr);
    setQuickDurationMinutes(60);
    setDragStartSlot(18); // 09:00
    setDragEndSlot(19);   // 10:00 (1 jam default)
    setQuickScheduleSuccess(null);
    setQuickForm((prev) => ({
      ...prev,
      pj_konselor: isBoasCounselor ? (currentUser.name || 'Kak Eriska') : (prev.pj_konselor || daftarKonselor[0]?.nama || ''),
      startTime: '09:00',
      endTime: '10:00',
    }));
  };

  const handleQuickDurationChange = (durMin: number) => {
    setQuickDurationMinutes(durMin);
    const slotsNeeded = Math.max(1, Math.round(durMin / 30));
    const targetEnd = Math.min(47, dragStartSlot + slotsNeeded - 1);
    setDragEndSlot(targetEnd);
    updateTimeFromSlots(dragStartSlot, targetEnd);
  };

  const updateTimeFromSlots = (sSlot: number, eSlot: number) => {
    const minSlot = Math.min(sSlot, eSlot);
    const maxSlot = Math.max(sSlot, eSlot);
    const startMins = minSlot * 30;
    const endMins = Math.min(1440, (maxSlot + 1) * 30);
    setQuickForm((prev) => ({
      ...prev,
      startTime: formatMinutesToHHMM(startMins),
      endTime: formatMinutesToHHMM(endMins),
    }));
  };

  const handleSlotMouseDown = (slotIdx: number) => {
    if (!isAdmin) return;
    setIsDraggingSlot(true);
    setDragStartSlot(slotIdx);
    const slotsNeeded = Math.max(1, Math.round(quickDurationMinutes / 30));
    const targetEnd = Math.min(47, slotIdx + slotsNeeded - 1);
    setDragEndSlot(targetEnd);
    updateTimeFromSlots(slotIdx, targetEnd);
    setQuickScheduleSuccess(null);
  };

  const handleSlotMouseEnter = (slotIdx: number) => {
    if (!isAdmin || !isDraggingSlot) return;
    setDragEndSlot(slotIdx);
    updateTimeFromSlots(dragStartSlot, slotIdx);
  };

  const handleSlotMouseUp = () => {
    if (isDraggingSlot) {
      setIsDraggingSlot(false);
    }
  };

  const handleSelectExistingIntakeInQuickForm = (intakeId: string) => {
    if (!intakeId) {
      setQuickForm((prev) => ({ ...prev, formulir_klien_id: '' }));
      return;
    }
    const found = formulirKlien.find((d) => d.id === intakeId);
    if (found) {
      setQuickForm((prev) => ({
        ...prev,
        formulir_klien_id: found.id,
        nama: found.nama_lengkap,
        email: found.email || '',
        alamat: found.alamat || '',
        kelamin: found.kelamin || 'P',
      }));
    }
  };

  const handleQuickScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !onAddPenjadwalanKlien || !dayTimelineModalDate || !quickForm.nama.trim()) return;

    setIsSubmittingQuickSchedule(true);
    setQuickScheduleSuccess(null);
    try {
      const jamSesi = `${quickForm.startTime} - ${quickForm.endTime}`;
      const selectedIntake = formulirKlien.find((d) => d.id === quickForm.formulir_klien_id);

      await onAddPenjadwalanKlien({
        nama: quickForm.nama.trim(),
        pj_konselor: quickForm.pj_konselor || daftarKonselor[0]?.nama || 'Konselor',
        tanggal_jadwal: dayTimelineModalDate,
        jam_sesi: jamSesi,
        tgl_masuk: dayTimelineModalDate,
        alamat: quickForm.alamat || selectedIntake?.alamat || '-',
        email: quickForm.email || selectedIntake?.email || '-',
        kelamin: quickForm.kelamin || selectedIntake?.kelamin || 'P',
        tipe_klien: quickForm.tipe_klien,
        status_triase: quickForm.status_triase,
        status_sesi: quickForm.status_sesi,
        online_offline: quickForm.online_offline,
        tempat_konseling: quickForm.tempat_konseling,
        catatan_jadwal: quickForm.catatan_jadwal,
        jumlah_sesi: 1,
        formulir_klien_id: quickForm.formulir_klien_id || undefined,
        no_wa: selectedIntake?.no_wa,
        tempat_tanggal_lahir: selectedIntake?.tempat_tanggal_lahir,
        usia: selectedIntake?.usia,
        agama: selectedIntake?.agama,
        suku_bangsa: selectedIntake?.suku_bangsa,
        pendidikan_terakhir: selectedIntake?.pendidikan_terakhir,
        pekerjaan: selectedIntake?.pekerjaan,
        status_perkawinan: selectedIntake?.status_perkawinan,
        masalah_utama: selectedIntake?.masalah_utama,
      });

      setQuickScheduleSuccess(`Jadwal "${quickForm.nama}" (${jamSesi}) berhasil ditambahkan!`);
      setQuickForm((prev) => ({
        ...prev,
        formulir_klien_id: '',
        nama: '',
        tempat_konseling: '',
        catatan_jadwal: '',
      }));
    } finally {
      setIsSubmittingQuickSchedule(false);
    }
  };

  // Google Calendar Connection & Sync Handlers (Admin Only)
  const handleConnectGoogle = async () => {
    if (!isAdmin) {
      setGoogleSyncFeedback({
        type: 'error',
        message: 'Akses Dibatasi: Hanya Administrator yang berwenang menghubungkan dan mengelola sinkronisasi Google Calendar.',
      });
      return;
    }
    setIsConnectingGoogle(true);
    setGoogleSyncFeedback(null);
    try {
      const res = await signInWithGoogleCalendar();
      if (res?.user) {
        setGoogleUser(res.user);
        setGoogleSyncFeedback({
          type: 'success',
          message: `Berhasil terhubung ke Google Calendar dengan email ${res.user.email}!`,
        });
      } else {
        setGoogleSyncFeedback({
          type: 'error',
          message: 'Login Google dibatalkan karena jendela pop-up ditutup sebelum selesai.',
        });
      }
    } catch (err: any) {
      setGoogleSyncFeedback({
        type: 'error',
        message: err.message || 'Gagal menghubungkan Google Calendar.',
      });
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!isAdmin) return;
    await signOutGoogleCalendar();
    setGoogleUser(null);
    setGoogleSyncFeedback({
      type: 'success',
      message: 'Akun Google Calendar berhasil diputuskan.',
    });
  };

  const handleSyncSingleBoas = async (schedule: PenjadwalanKlien) => {
    if (!isAdmin) {
      setGoogleSyncFeedback({
        type: 'error',
        message: 'Akses Dibatasi: Hanya Administrator yang dapat menyinkronkan jadwal ke Google Calendar.',
      });
      return;
    }
    if (!googleUser) {
      setIsGoogleModalOpen(true);
      return;
    }
    setGoogleSyncLoadingId(schedule.id);
    setGoogleSyncFeedback(null);
    try {
      const res = await syncBoasScheduleToGoogle(schedule);
      if (res.success) {
        setGoogleSyncFeedback({
          type: 'success',
          message: `Sesi konseling untuk "${schedule.nama}" berhasil disinkronkan ke Google Calendar (${googleUser.email})!`,
          link: res.htmlLink,
        });
      } else {
        throw new Error(res.error);
      }
    } catch (err: any) {
      setGoogleSyncFeedback({
        type: 'error',
        message: err.message || 'Gagal menyinkronkan sesi ke Google Calendar.',
      });
    } finally {
      setGoogleSyncLoadingId(null);
    }
  };

  const handleSyncSingleRuth = async (shift: JadwalPengasuh) => {
    if (!isAdmin) {
      setGoogleSyncFeedback({
        type: 'error',
        message: 'Akses Dibatasi: Hanya Administrator yang dapat menyinkronkan shift ke Google Calendar.',
      });
      return;
    }
    if (!googleUser) {
      setIsGoogleModalOpen(true);
      return;
    }
    setGoogleSyncLoadingId(shift.id);
    setGoogleSyncFeedback(null);
    try {
      const res = await syncRuthShiftToGoogle(shift);
      if (res.success) {
        setGoogleSyncFeedback({
          type: 'success',
          message: `Shift pengasuh "${shift.nama_pengasuh || shift.pengasuh}" berhasil disinkronkan ke Google Calendar (${googleUser.email})!`,
          link: res.htmlLink,
        });
      } else {
        throw new Error(res.error);
      }
    } catch (err: any) {
      setGoogleSyncFeedback({
        type: 'error',
        message: err.message || 'Gagal menyinkronkan shift ke Google Calendar.',
      });
    } finally {
      setGoogleSyncLoadingId(null);
    }
  };

  const handleBulkSyncMonth = async () => {
    if (!isAdmin) {
      setGoogleSyncFeedback({
        type: 'error',
        message: 'Akses Dibatasi: Hanya Administrator yang dapat menyinkronkan kalender.',
      });
      return;
    }
    if (!googleUser) {
      setIsGoogleModalOpen(true);
      return;
    }
    const countToSync = appMode === 'BOAS' ? currentMonthSchedules.length : jadwalPengasuh.length;
    if (countToSync === 0) {
      setGoogleSyncFeedback({
        type: 'error',
        message: 'Tidak ada jadwal pada periode ini untuk disinkronkan ke Google Calendar.',
      });
      return;
    }

    setBulkSyncProgress({ total: countToSync, current: 0, success: 0, failed: 0 });
    let successCount = 0;
    let failedCount = 0;

    if (appMode === 'BOAS') {
      for (let i = 0; i < currentMonthSchedules.length; i++) {
        const item = currentMonthSchedules[i];
        setBulkSyncProgress({ total: countToSync, current: i + 1, success: successCount, failed: failedCount });
        const res = await syncBoasScheduleToGoogle(item);
        if (res.success) successCount++;
        else failedCount++;
      }
    } else {
      for (let i = 0; i < jadwalPengasuh.length; i++) {
        const item = jadwalPengasuh[i];
        setBulkSyncProgress({ total: countToSync, current: i + 1, success: successCount, failed: failedCount });
        const res = await syncRuthShiftToGoogle(item);
        if (res.success) successCount++;
        else failedCount++;
      }
    }

    setBulkSyncProgress(null);
    setGoogleSyncFeedback({
      type: 'success',
      message: `Sinkronisasi Selesai: ${successCount} jadwal berhasil ditambahkan ke Google Calendar (${failedCount} gagal).`,
    });
  };

  const getTriaseColorClasses = (triase?: StatusTriase) => {
    switch (triase) {
      case 'Kode Merah':
        return 'bg-rose-50/80 border-rose-200/70 text-rose-700';
      case 'Kode Kuning':
        return 'bg-amber-50/80 border-amber-200/70 text-amber-700';
      case 'Kode Hijau':
        return 'bg-emerald-50/80 border-emerald-200/70 text-emerald-700';
      case 'Kode Hitam':
        return 'bg-slate-800 border-slate-700 text-white';
      default:
        return 'bg-slate-100 border-slate-200 text-slate-700';
    }
  };

  return (
    <div className="space-y-4" onMouseUp={handleSlotMouseUp}>
      {/* System Status Summary Card */}
      <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
        <div className="px-3.5 sm:px-5 py-2 bg-purple-50/70 border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-[#3E0F8D]" />
            <h2 className="text-[11px] sm:text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wider">
              Ringkasan Status Sistem ({appMode})
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border ${
              systemSummary.recentAlerts.count > 0
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {systemSummary.recentAlerts.count > 0 ? (
              <>
                <AlertTriangle className="w-3 h-3" />
                <span>{systemSummary.recentAlerts.count} Peringatan Perlu Tinjauan</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" />
                <span>Semua Sistem Terkendali</span>
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-purple-100/70">
          {/* Active Sessions */}
          <button
            type="button"
            onClick={() => onNavigateToTab?.(systemSummary.activeSessions.targetTab)}
            disabled={!onNavigateToTab}
            className={`px-3.5 sm:px-5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
              onNavigateToTab ? 'hover:bg-purple-50/40 cursor-pointer' : 'cursor-default'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Sesi Aktif
                </p>
                <span className="text-lg sm:text-xl font-black text-[#3E0F8D] tabular-nums leading-none">
                  {systemSummary.activeSessions.count}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {systemSummary.activeSessions.subtext}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-[#3E0F8D] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-4 h-4" />
            </div>
          </button>

          {/* Pending Tasks */}
          <button
            type="button"
            onClick={() => onNavigateToTab?.(systemSummary.pendingTasks.targetTab)}
            disabled={!onNavigateToTab}
            className={`px-3.5 sm:px-5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
              onNavigateToTab ? 'hover:bg-amber-50/40 cursor-pointer' : 'cursor-default'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Tugas Tertunda
                </p>
                <span className="text-lg sm:text-xl font-black text-amber-600 tabular-nums leading-none">
                  {systemSummary.pendingTasks.count}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {systemSummary.pendingTasks.subtext}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </button>

          {/* Recent Alerts */}
          <button
            type="button"
            onClick={() => onNavigateToTab?.(systemSummary.recentAlerts.targetTab)}
            disabled={!onNavigateToTab}
            className={`px-3.5 sm:px-5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
              onNavigateToTab ? 'hover:bg-rose-50/40 cursor-pointer' : 'cursor-default'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Peringatan Terbaru
                </p>
                <span
                  className={`text-lg sm:text-xl font-black tabular-nums leading-none ${
                    systemSummary.recentAlerts.count > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {systemSummary.recentAlerts.count}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {systemSummary.recentAlerts.subtext}
              </p>
            </div>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                systemSummary.recentAlerts.count > 0
                  ? 'bg-rose-100 text-rose-600'
                  : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              {systemSummary.recentAlerts.count > 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Top Banner / Header */}
      <div className="bg-gradient-to-r from-[#3E0F8D] via-[#5C16C5] to-[#9564DD] rounded-2xl p-4 sm:px-5 sm:py-4 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-md p-1 border border-purple-200 shrink-0">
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
              <div className="inline-flex items-center space-x-2 px-2.5 py-0.5 rounded-full bg-white/10 text-white text-[11px] font-semibold mb-0.5">
                {appMode === 'BOAS' ? (
                  <span>BOAS Peduli Generasi • Visual Penjadwalan Klien</span>
                ) : (
                  <span>Yayasan RUTH Bandung • Jadwal Shift Pengasuh (24 Jam)</span>
                )}
              </div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight">
                {appMode === 'BOAS'
                  ? 'Kalender Bulanan Penjadwalan Klien'
                  : 'Kalender Mingguan Shift RUTH (Detail Jadwal)'}
              </h1>
              <p className="text-xs text-purple-100 mt-0.5 max-w-xl">
                {appMode === 'BOAS'
                  ? 'Terhubung langsung ke tab Penjadwalan Klien.'
                  : 'Kalendar visual seluruh shift kerja, penugasan bayi 24 jam, dan status kehadiran.'}
              </p>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center space-x-2 sm:space-x-2.5 shrink-0">
            {appMode === 'BOAS' ? (
              <div className="bg-white/10 backdrop-blur-xs rounded-xl px-3.5 py-2 text-center border border-white/15">
                <span className="block text-xl font-black text-[#E4DA72] tabular-nums tracking-tight leading-tight">
                  {currentMonthSchedules.length}
                </span>
                <span className="text-[10px] text-purple-200 uppercase font-semibold tracking-wider">
                  Jadwal Bulan Ini
                </span>
              </div>
            ) : (
              <>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl px-3 py-2 text-center border border-white/15">
                  <span className="block text-xl font-black text-[#E4DA72] tabular-nums tracking-tight leading-tight">
                    {jadwalPengasuh.length}
                  </span>
                  <span className="text-[10px] text-purple-200 uppercase font-semibold tracking-wider">
                    Total Shift
                  </span>
                </div>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl px-3 py-2 text-center border border-white/15">
                  <span className="block text-xl font-black text-white tabular-nums tracking-tight leading-tight">
                    {dataBayi.length}
                  </span>
                  <span className="text-[10px] text-purple-200 uppercase font-semibold tracking-wider">
                    Bayi Terdaftar
                  </span>
                </div>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl px-3 py-2 text-center border border-white/15">
                  <span className="block text-xl font-black text-white tabular-nums tracking-tight leading-tight">
                    {dataPengasuh.length}
                  </span>
                  <span className="text-[10px] text-purple-200 uppercase font-semibold tracking-wider">
                    Pengasuh
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* BOAS: MONTHLY CALENDAR VIEW (TIED TO PENJADWALAN KLIEN + DOUBLE CLICK)    */}
      {/* ========================================================================= */}
      {appMode === 'BOAS' && (
        <div
          className={`bg-white rounded-2xl shadow-xs border border-purple-100 ${
            boasViewMode === 'agenda' ? 'overflow-visible' : 'overflow-hidden'
          }`}
        >
          {/* Controls Bar */}
          <div className="p-3.5 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
            <div className="flex items-center space-x-3">
              <div className="p-2 sm:p-2.5 rounded-xl bg-purple-50 text-[#3E0F8D] shrink-0">
                <CalendarIcon className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                  {monthNames[month]} {year}
                </h2>
                <p className="text-[11px] sm:text-xs text-gray-500">
                  {isAdmin
                    ? 'Kelola dan jadwalkan sesi konseling klien'
                    : `Menampilkan jadwal sesi konseling khusus untuk Anda (${currentUser?.name || 'Konselor'})`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Mobile / Desktop View Mode Toggle */}
              <div className="flex items-center bg-purple-50/80 p-0.5 rounded-xl border border-purple-200">
                <button
                  type="button"
                  onClick={() => setBoasViewMode('month')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center space-x-1 cursor-pointer ${
                    boasViewMode === 'month'
                      ? 'bg-[#3E0F8D] text-white shadow-2xs'
                      : 'text-[#3E0F8D] hover:bg-purple-100/60'
                  }`}
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Kalender</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoasViewMode('agenda')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center space-x-1 cursor-pointer ${
                    boasViewMode === 'agenda'
                      ? 'bg-[#3E0F8D] text-white shadow-2xs'
                      : 'text-[#3E0F8D] hover:bg-purple-100/60'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Agenda</span>
                </button>
              </div>

              <button
                onClick={goToToday}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-purple-200 text-[#3E0F8D] hover:bg-purple-50 transition-colors cursor-pointer"
              >
                Hari Ini
              </button>
              <div className="flex items-center space-x-0.5 border border-gray-200 rounded-lg p-0.5">
                <button
                  onClick={prevMonth}
                  aria-label="Bulan Sebelumnya"
                  className="p-1.5 rounded text-gray-600 hover:text-[#3E0F8D] hover:bg-gray-100 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={nextMonth}
                  aria-label="Bulan Berikutnya"
                  className="p-1.5 rounded text-gray-600 hover:text-[#3E0F8D] hover:bg-gray-100 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Google Calendar Sync Button (Khusus Admin) */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setIsGoogleModalOpen(true)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center space-x-1.5 cursor-pointer ${
                    googleUser
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-2xs'
                      : 'bg-white border-purple-200 text-[#3E0F8D] hover:bg-purple-50'
                  }`}
                  title={googleUser ? `Terhubung ke Google Calendar (${googleUser.email})` : 'Hubungkan ke Google Calendar'}
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span className="hidden sm:inline">
                    {googleUser ? 'Google Calendar' : 'Sinkronkan Google Calendar'}
                  </span>
                  <span className="sm:hidden">
                    {googleUser ? 'G-Cal ✓' : 'G-Cal'}
                  </span>
                </button>
              )}

              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab(isBoasCounselor ? 'laporan-sesi-konseling' : 'penjadwalan-klien')}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-[#3E0F8D] text-white hover:bg-[#5C16C5] shadow-xs transition-colors flex items-center space-x-1 cursor-pointer"
                >
                  <span>{isBoasCounselor ? 'Laporan Konseling' : 'Penjadwalan Klien'}</span>
                </button>
              )}
            </div>
          </div>

          {/* VIEW MODE 1: MONTHLY GRID */}
          {boasViewMode === 'month' ? (
            <>
              {/* Days of week header */}
              <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50/70 text-center py-2 text-xs font-bold text-gray-600">
                {dayNames.map((d, i) => (
                  <div key={d}>
                    <span className="hidden sm:inline">{d}</span>
                    <span className="sm:hidden">{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'][i]}</span>
                  </div>
                ))}
              </div>

              {/* Grid Cells */}
              <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-gray-100">
                {/* Blank offset days */}
                {Array.from({ length: startingDayOfWeek }).map((_, i) => (
                  <div key={`blank-${i}`} className="min-h-[52px] sm:min-h-[115px] p-1 sm:p-2 bg-gray-50/30 text-gray-300" />
                ))}

                {/* Days of current month */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const isToday =
                    new Date().getDate() === dayNum &&
                    new Date().getMonth() === month &&
                    new Date().getFullYear() === year;
                  const isSelected = selectedMobileDate === dateStr;

                  const schedulesOnDay = visiblePenjadwalanKlien.filter(
                    (k) => (k.tanggal_jadwal || k.tgl_masuk) === dateStr
                  );

                  return (
                    <div
                      key={`day-${dayNum}`}
                      onClick={() => setSelectedMobileDate(dateStr)}
                      onDoubleClick={() => openDayTimelineModal(dateStr)}
                      className={`min-h-[52px] sm:min-h-[115px] p-1.5 sm:p-2 transition-all flex flex-col justify-between group cursor-pointer select-none ${
                        isSelected
                          ? 'bg-purple-100/70 ring-2 ring-inset ring-[#3E0F8D]'
                          : isToday
                          ? 'bg-purple-50/40 ring-1 ring-inset ring-[#9564DD]'
                          : 'hover:bg-purple-50/25'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-0.5 sm:mb-1">
                        <span
                          className={`text-xs font-bold inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full ${
                            isSelected
                              ? 'bg-[#3E0F8D] text-white shadow-2xs'
                              : isToday
                              ? 'bg-purple-200 text-[#3E0F8D]'
                              : 'text-gray-700 group-hover:bg-purple-100 group-hover:text-[#3E0F8D]'
                          }`}
                        >
                          {dayNum}
                        </span>
                        <div className="flex items-center space-x-1">
                          {schedulesOnDay.length > 0 && (
                            <span className="hidden sm:inline-block text-[10px] font-bold text-[#3E0F8D] bg-purple-100 px-1.5 py-0.5 rounded-full">
                              {schedulesOnDay.length} Jadwal
                            </span>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDayTimelineModal(dateStr);
                              }}
                              title="Tambah jadwal klien pada tanggal ini"
                              className="hidden sm:inline-block opacity-0 group-hover:opacity-100 p-0.5 rounded bg-purple-100 text-[#3E0F8D] hover:bg-[#3E0F8D] hover:text-white transition-all cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Mobile indicator pill/dot */}
                      {schedulesOnDay.length > 0 && (
                        <div className="sm:hidden flex items-center justify-center mt-0.5">
                          <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-[#3E0F8D] text-white">
                            {schedulesOnDay.length}
                          </span>
                        </div>
                      )}

                      {/* Desktop Scheduled Klien List in cell */}
                      <div className="hidden sm:block space-y-1 overflow-y-auto max-h-[85px]">
                        {schedulesOnDay.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedBoasSchedule(k);
                            }}
                            className={`w-full text-left p-1.5 rounded-lg border hover:shadow-xs transition-all text-[11px] block cursor-pointer ${getTriaseColorClasses(
                              k.status_triase
                            )}`}
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span className="truncate">{maskPHI(k.nama, isMaskedPHI)}</span>
                              <span className="text-[9px] opacity-80 font-mono shrink-0 ml-1">
                                {(k.jam_sesi || '09:00').split('-')[0].trim()}
                              </span>
                            </div>
                            <p className="text-[10px] opacity-75 truncate">
                              PJ: {maskPHI(k.pj_konselor || 'Belum ditentukan', isMaskedPHI)}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mobile & Tablet Day Details Panel (Focus on selected day) */}
              {(() => {
                const selectedDaySchedules = visiblePenjadwalanKlien.filter(
                  (k) => (k.tanggal_jadwal || k.tgl_masuk) === selectedMobileDate
                );
                const selectedDateObj = new Date(selectedMobileDate + 'T00:00:00');
                const selectedDateFormatted = selectedDateObj.toLocaleDateString('id-ID', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric'
                });

                return (
                  <div className="border-t border-purple-100 p-3.5 sm:p-4 bg-gradient-to-b from-purple-50/50 to-white">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-purple-100">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wide shrink-0">
                            Jadwal Terpilih:
                          </span>
                          <span className="text-sm font-extrabold text-gray-900 break-words">
                            {selectedDateFormatted}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] shrink-0">
                            {selectedDaySchedules.length} Sesi
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-500 mt-0.5 sm:hidden">
                          Ketuk tanggal di kalender atas untuk melihat jadwal hari lain.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={() => openDayTimelineModal(selectedMobileDate)}
                          className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-purple-100 hover:bg-purple-200 text-[#3E0F8D] font-bold text-xs flex items-center space-x-1.5 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Garis Waktu 24 Jam</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openDayTimelineModal(selectedMobileDate)}
                            className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#3E0F8D] hover:bg-[#5C16C5] text-white font-bold text-xs flex items-center space-x-1.5 shadow-2xs transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Jadwalkan Klien</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Schedule List for the Selected Day */}
                    <div className="pt-3">
                      {selectedDaySchedules.length === 0 ? (
                        <div className="py-5 px-3 text-center text-gray-400 bg-white rounded-xl border border-dashed border-gray-200">
                          <CalendarCheck className="w-7 h-7 mx-auto text-gray-300 mb-1" />
                          <p className="text-xs font-medium">Tidak ada jadwal konseling pada tanggal ini.</p>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openDayTimelineModal(selectedMobileDate)}
                              className="mt-2 inline-flex items-center space-x-1.5 text-xs text-[#3E0F8D] font-bold hover:underline cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5 text-[#3E0F8D]" />
                              <span>Buka Garis Waktu untuk Menjadwalkan Sesi</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {selectedDaySchedules.map((k) => {
                            const isKodeHitam = k.status_triase === 'Kode Hitam';
                            return (
                              <div
                                key={k.id}
                                onClick={() => setSelectedBoasSchedule(k)}
                                className={`p-3 rounded-xl border transition-all cursor-pointer hover:shadow-xs space-y-1.5 ${getTriaseColorClasses(
                                  k.status_triase
                                )}`}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <span
                                    className={`font-extrabold text-xs truncate ${
                                      isKodeHitam ? 'text-white' : 'text-gray-900'
                                    }`}
                                  >
                                    {maskPHI(k.nama, isMaskedPHI)}
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                                      isKodeHitam
                                        ? 'bg-white text-slate-900 border-slate-200'
                                        : 'bg-white/90 text-gray-900 border-gray-200'
                                    }`}
                                  >
                                    {k.jam_sesi || '09:00 - 10:00'}
                                  </span>
                                </div>
                                <div
                                  className={`text-[11px] flex items-center space-x-1.5 ${
                                    isKodeHitam ? 'text-slate-200' : 'text-gray-700'
                                  }`}
                                >
                                  <User
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isKodeHitam ? 'text-[#E4DA72]' : 'text-[#3E0F8D]'
                                    }`}
                                  />
                                  <span className="truncate">
                                    PJ: {maskPHI(k.pj_konselor || 'Belum ditentukan', isMaskedPHI)}
                                  </span>
                                </div>
                                <div
                                  className={`flex items-center justify-between text-[10px] pt-1 border-t ${
                                    isKodeHitam ? 'border-slate-700' : 'border-purple-200/50'
                                  }`}
                                >
                                  <span
                                    className={`font-bold px-1.5 py-0.5 rounded border ${
                                      isKodeHitam
                                        ? 'bg-slate-950 text-white border-slate-500'
                                        : 'bg-white/80 text-gray-900 border-gray-200'
                                    }`}
                                  >
                                    {k.status_triase || 'Belum Ditentukan'}
                                  </span>
                                  <span
                                    className={`font-medium ${
                                      isKodeHitam ? 'text-slate-300' : 'text-gray-600'
                                    }`}
                                  >
                                    {k.online_offline || 'Offline'} • {k.status_sesi || 'Menunggu'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Bottom legend */}
              <div className="p-3 bg-gray-50 border-t border-gray-100 text-xs text-gray-500 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center space-x-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#3E0F8D]"></span>
                  <span>Hari ini / Terpilih ditandai dengan lingkaran & kotak ungu</span>
                </span>
              </div>
            </>
          ) : (
            /* VIEW MODE 2: AGENDA LIST VIEW (HIGHLY OPTIMIZED FOR MOBILE SCREENS) */
            <div className="p-3 sm:p-5 space-y-4">
              {/* Agenda Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={agendaSearch}
                    onChange={(e) => setAgendaSearch(e.target.value)}
                    onFocus={() => setIsAgendaHistoryOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (agendaSearch.trim().length >= 2) {
                          recordSearchHistory(
                            {
                              query: agendaSearch.trim(),
                              module: 'BOAS',
                              tab: 'dashboard',
                              tabLabel: 'Dashboard (Agenda)',
                            },
                            currentUser?.id || currentUser?.username || 'default'
                          );
                        }
                        setIsAgendaHistoryOpen(false);
                      } else if (e.key === 'Escape') {
                        setIsAgendaHistoryOpen(false);
                      }
                    }}
                    onBlur={() => {
                      if (agendaSearch.trim().length >= 2) {
                        recordSearchHistory(
                          {
                            query: agendaSearch.trim(),
                            module: 'BOAS',
                            tab: 'dashboard',
                            tabLabel: 'Dashboard (Agenda)',
                          },
                          currentUser?.id || currentUser?.username || 'default'
                        );
                      }
                      setIsAgendaHistoryOpen(false);
                    }}
                    placeholder="Cari nama klien atau konselor..."
                    autoComplete="off"
                    className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-[#9564DD]/30 focus:border-[#3E0F8D]"
                  />
                  {agendaSearch && (
                    <button
                      type="button"
                      onClick={() => setAgendaSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <SearchHistoryDropdown
                    isOpen={isAgendaHistoryOpen}
                    userKey={currentUser?.id || currentUser?.username || 'default'}
                    onSelectQuery={(entry) => {
                      setAgendaSearch(entry.query);
                      recordSearchHistory(
                        {
                          query: entry.query,
                          module: entry.module,
                          tab: entry.tab,
                          tabLabel: entry.tabLabel,
                        },
                        currentUser?.id || currentUser?.username || 'default'
                      );
                      setIsAgendaHistoryOpen(false);
                    }}
                  />
                </div>

                <div className="text-xs text-gray-500">
                  Menampilkan agenda sesi konseling untuk bulan <span className="font-bold text-gray-800">{monthNames[month]} {year}</span>
                </div>
              </div>

              {/* Agenda Schedule Cards */}
              {(() => {
                const monthSchedulesFiltered = currentMonthSchedules
                  .filter((s) => {
                    if (!agendaSearch.trim()) return true;
                    const q = agendaSearch.toLowerCase();
                    return (
                      (s.nama || '').toLowerCase().includes(q) ||
                      (s.pj_konselor || '').toLowerCase().includes(q) ||
                      (s.catatan_jadwal || '').toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) => {
                    const dateA = a.tanggal_jadwal || a.tgl_masuk || '';
                    const dateB = b.tanggal_jadwal || b.tgl_masuk || '';
                    if (dateA !== dateB) return dateA.localeCompare(dateB);
                    return (a.jam_sesi || '').localeCompare(b.jam_sesi || '');
                  });

                if (monthSchedulesFiltered.length === 0) {
                  return (
                    <div className="py-12 text-center text-gray-400 bg-gray-50/60 rounded-2xl border border-dashed border-gray-200">
                      <CalendarCheck className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                      <p className="text-sm font-semibold text-gray-600">
                        {agendaSearch
                          ? 'Tidak ada sesi konseling yang cocok dengan kata kunci pencarian.'
                          : 'Tidak ada sesi konseling yang terjadwal di bulan ini.'}
                      </p>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openDayTimelineModal(selectedMobileDate)}
                          className="mt-3 px-3 py-1.5 rounded-lg bg-[#3E0F8D] text-white text-xs font-bold hover:bg-[#5C16C5] transition-colors inline-flex items-center space-x-1.5 cursor-pointer shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Jadwalkan Klien Sekarang</span>
                        </button>
                      )}
                    </div>
                  );
                }

                // Group by date
                const groupedByDate: Record<string, PenjadwalanKlien[]> = {};
                monthSchedulesFiltered.forEach((s) => {
                  const d = s.tanggal_jadwal || s.tgl_masuk || 'Tanpa Tanggal';
                  if (!groupedByDate[d]) groupedByDate[d] = [];
                  groupedByDate[d].push(s);
                });

                return (
                  <div className="space-y-4">
                    {Object.entries(groupedByDate).map(([dateKey, items]) => {
                      const isDateToday =
                        dateKey ===
                        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
                      const dateObj = new Date(dateKey + 'T00:00:00');
                      const dateLabel = isNaN(dateObj.getTime())
                        ? dateKey
                        : dateObj.toLocaleDateString('id-ID', {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          });

                      return (
                        <div key={dateKey} className="bg-white rounded-xl border border-purple-100 overflow-hidden shadow-2xs">
                          {/* Group Date Header */}
                          <div className={`px-4 py-2 flex items-center justify-between border-b ${
                            isDateToday ? 'bg-[#3E0F8D] text-white' : 'bg-purple-50/70 text-gray-800'
                          }`}>
                            <div className="flex items-center space-x-2">
                              <CalendarIcon className="w-4 h-4" />
                              <span className="font-extrabold text-xs">{dateLabel}</span>
                              {isDateToday && (
                                <span className="text-[10px] font-bold bg-[#E4DA72] text-[#3E0F8D] px-1.5 py-0.2 rounded-full">
                                  HARI INI
                                </span>
                              )}
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                isDateToday ? 'bg-white/20 text-white' : 'bg-purple-100 text-[#3E0F8D]'
                              }`}>
                                {items.length} Sesi
                              </span>
                              <button
                                type="button"
                                onClick={() => openDayTimelineModal(dateKey)}
                                className={`text-[10px] font-bold hover:underline cursor-pointer ${
                                  isDateToday ? 'text-purple-200 hover:text-white' : 'text-[#3E0F8D]'
                                }`}
                              >
                                Garis Waktu
                              </button>
                            </div>
                          </div>

                          {/* Sessions in Date Group */}
                          <div className="p-3 divide-y divide-gray-100 space-y-2">
                            {items.map((s) => (
                              <div
                                key={s.id}
                                onClick={() => setSelectedBoasSchedule(s)}
                                className="pt-2 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-purple-50/30 p-2 rounded-lg transition-colors cursor-pointer"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center space-x-2">
                                    <span className="font-bold text-xs text-gray-900 truncate">
                                      {maskPHI(s.nama, isMaskedPHI)}
                                    </span>
                                    <span className="text-[10px] font-mono font-bold bg-purple-50 text-[#3E0F8D] border border-purple-200 px-1.5 py-0.2 rounded">
                                      {s.jam_sesi || '09:00 - 10:00'}
                                    </span>
                                    <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${getTriaseColorClasses(s.status_triase)}`}>
                                      {s.status_triase || 'Triase'}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="flex items-center space-x-1">
                                      <User className="w-3 h-3 text-[#3E0F8D]" />
                                      <span>PJ: {maskPHI(s.pj_konselor || 'Belum Ditentukan', isMaskedPHI)}</span>
                                    </span>
                                    <span>•</span>
                                    <span>{s.online_offline || 'Offline'}</span>
                                    <span>•</span>
                                    <span className="font-medium text-gray-700">{s.status_sesi || 'Menunggu Sesi'}</span>
                                  </div>
                                </div>

                                <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedBoasSchedule(s);
                                    }}
                                    className="px-2.5 py-1 text-xs font-bold rounded-lg border border-purple-200 text-[#3E0F8D] hover:bg-purple-50 transition-colors"
                                  >
                                    Detail Sesi
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* RUTH: WEEKLY CALENDAR VIEW (24-HOUR COVERAGE)                             */}
      {/* ========================================================================= */}
      {appMode === 'RUTH' && (
        <div className="space-y-4">
          {expiringRuthWeeks.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-xs space-y-2.5">
              <div className="flex items-start space-x-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-black text-amber-950">
                      Pengingat Penghapusan Otomatis Jadwal RUTH (Retensi 1 Bulan)
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                      {expiringRuthWeeks.length} Minggu Segera Dihapus
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                    Sistem menghapus otomatis jadwal RUTH setelah 1 bulan untuk menjaga kebersihan database. Unduh jadwal minggu di bawah ini jika masih diperlukan:
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {expiringRuthWeeks.map((week) => (
                  <div
                    key={week.weekStartStr}
                    className="bg-white rounded-xl border border-amber-200 p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-extrabold text-gray-900">
                        {formatDate(week.weekStartStr)} s/d {formatDate(week.weekEndStr)}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-50 text-[#3E0F8D] border border-purple-200">
                        {week.shifts.length} Shift
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                        {week.daysUntilDeletion === 0
                          ? 'Dihapus hari ini'
                          : `Dihapus ${week.daysUntilDeletion} hari lagi (${formatDate(week.firstDeletionDateStr)})`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const [y, m, d] = week.weekStartStr.split('-').map(Number);
                          setCurrentDate(new Date(y, m - 1, d));
                        }}
                        className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-[11px] font-semibold cursor-pointer"
                      >
                        Lihat Minggu
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await exportRuthWeeklyScheduleToPdf({
                            shifts: week.shifts,
                            weekStartStr: week.weekStartStr,
                            weekEndStr: week.weekEndStr,
                            downloadedBy: currentUser?.name || currentUser?.username || 'Admin RUTH',
                            downloadedRole: currentUser?.role || 'counselor_ruth',
                            isMaskedPHI,
                            retentionNote: `Diunduh sebelum penghapusan otomatis retensi 1 bulan (${formatDate(week.firstDeletionDateStr)})`,
                          });
                          void logExportAudit({
                            format: 'PDF',
                            entityType: 'Jadwal Pengasuh',
                            details: `Ekspor jadwal mingguan RUTH (PDF) periode ${week.weekStartStr} s/d ${week.weekEndStr} (${week.shifts.length} shift, pengingat retensi)`,
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#3E0F8D] hover:bg-[#28095E] text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#E4DA72]" />
                        <span>Unduh PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportRuthWeeklyScheduleToCsv({
                            shifts: week.shifts,
                            weekStartStr: week.weekStartStr,
                            weekEndStr: week.weekEndStr,
                            isMaskedPHI,
                          });
                          void logExportAudit({
                            format: 'CSV',
                            entityType: 'Jadwal Pengasuh',
                            details: `Ekspor jadwal mingguan RUTH (CSV) periode ${week.weekStartStr} s/d ${week.weekEndStr} (${week.shifts.length} shift, pengingat retensi)`,
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Controls Bar */}
          <div className="bg-white rounded-2xl shadow-xs border border-purple-100 p-3.5 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="p-2 sm:p-2.5 rounded-xl bg-purple-50 text-[#3E0F8D] shrink-0">
                <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                  Minggu: {weekDays[0].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} -{' '}
                  {weekDays[6].toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                </h2>
                <p className="text-[11px] sm:text-xs text-gray-500">
                  Tinjauan Roster Shift Pengasuhan & Alokasi Asuhan Bayi (Wajib Penuh 24 Jam: 00:00 - 24:00)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={goToToday}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-purple-200 text-[#3E0F8D] hover:bg-purple-50 transition-colors cursor-pointer"
              >
                Minggu Ini
              </button>
              <div className="flex items-center space-x-1 border border-gray-200 rounded-lg p-0.5">
                <button
                  onClick={prevWeek}
                  aria-label="Minggu Sebelumnya"
                  className="p-1.5 rounded text-gray-600 hover:text-[#3E0F8D] hover:bg-gray-100 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={nextWeek}
                  aria-label="Minggu Berikutnya"
                  className="p-1.5 rounded text-gray-600 hover:text-[#3E0F8D] hover:bg-gray-100 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Google Calendar Sync Button (Khusus Admin) */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setIsGoogleModalOpen(true)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center space-x-1.5 cursor-pointer ${
                    googleUser
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-2xs'
                      : 'bg-white border-purple-200 text-[#3E0F8D] hover:bg-purple-50'
                  }`}
                  title={googleUser ? `Terhubung ke Google Calendar (${googleUser.email})` : 'Hubungkan ke Google Calendar'}
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span className="hidden sm:inline">
                    {googleUser ? 'Google Calendar' : 'Sinkronkan Google Calendar'}
                  </span>
                  <span className="sm:hidden">
                    {googleUser ? 'G-Cal ✓' : 'G-Cal'}
                  </span>
                </button>
              )}

              {/* Download Weekly Schedule PDF Button */}
              <button
                type="button"
                disabled={weekShifts.length === 0}
                onClick={async () => {
                  const startStr = weekDateStrings[0] || '';
                  const endStr = weekDateStrings[6] || '';
                  await exportRuthWeeklyScheduleToPdf({
                    shifts: weekShifts,
                    weekStartStr: startStr,
                    weekEndStr: endStr,
                    downloadedBy: currentUser?.name || currentUser?.username || 'Admin RUTH',
                    downloadedRole: currentUser?.role || 'counselor_ruth',
                    isMaskedPHI,
                  });
                  void logExportAudit({
                    format: 'PDF',
                    entityType: 'Jadwal Pengasuh',
                    details: `Ekspor jadwal mingguan RUTH (PDF) periode ${startStr} s/d ${endStr} (${weekShifts.length} shift)`,
                  });
                }}
                className="px-2.5 py-1 text-xs font-bold rounded-lg border border-purple-200 bg-purple-50 text-[#3E0F8D] hover:bg-purple-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs"
                title="Unduh Jadwal Shift Mingguan (PDF)"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Unduh PDF</span>
              </button>

              {/* WhatsApp Weekly Rundown Button */}
              <button
                type="button"
                onClick={() => setIsWAModalOpen(true)}
                className="px-2.5 py-1 text-xs font-bold rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs"
                title="Kirim Rundown Jadwal Mingguan Pengasuh via WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="hidden sm:inline">Kirim via WA</span>
                <span className="sm:hidden">WA</span>
              </button>

              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab('jadwal-pengasuh')}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-[#3E0F8D] text-white hover:bg-[#5C16C5] shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
                >
                  <span>Kelola Roster Shift</span>
                </button>
              )}
            </div>
          </div>

          {/* 7 Columns Weekly Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
            {weekDays.map((dayDate, idx) => {
              const dateStr = formatDateISO(dayDate);
              const isToday = formatDateISO(new Date()) === dateStr;
              const shiftsOnDay = jadwalPengasuh.filter((j) => j.tanggal === dateStr);

              // Calculate unhandled babies on this day using 24-hour full coverage check
              const activeBabiesInShelter = dataBayi.filter((b) => b.status === 'Tinggal Di Yayasan' || !b.status);
              const unassignedBabies = activeBabiesInShelter.filter(
                (b) => !computeBaby24HourCoverage(b.nama, shiftsOnDay).isFullyCovered24h
              );
              const shortageCount = Math.ceil(unassignedBabies.length / 3);

              return (
                <div
                  key={dateStr}
                  className={`bg-white rounded-xl border flex flex-col transition-all ${
                    isToday
                      ? 'border-[#9564DD] ring-2 ring-[#9564DD]/30 shadow-sm'
                      : 'border-gray-200'
                  }`}
                >
                  {/* Day Column Header */}
                  <div
                    className={`p-3 border-b text-center rounded-t-xl ${
                      isToday ? 'bg-[#3E0F8D] text-white' : 'bg-gray-50 text-gray-800'
                    }`}
                  >
                    <p className={`text-xs font-bold uppercase tracking-wider ${isToday ? 'text-purple-200' : 'text-gray-500'}`}>
                      {dayNames[idx]}
                    </p>
                    <p className="text-base font-black">
                      {dayDate.getDate()}{' '}
                      <span className="text-xs font-normal">
                        {monthNames[dayDate.getMonth()].slice(0, 3)}
                      </span>
                    </p>
                    <div className="mt-1 flex flex-col items-center gap-1">
                      <span
                        className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          isToday
                            ? 'bg-[#E4DA72] text-[#3E0F8D]'
                            : shiftsOnDay.length > 0
                            ? 'bg-purple-100 text-[#3E0F8D]'
                            : 'bg-gray-200 text-gray-500'
                        }`}
                      >
                        {shiftsOnDay.length} Jadwal
                      </span>

                      {unassignedBabies.length > 0 ? (
                        <span className="inline-block text-[9px] px-1.5 py-0.5 rounded font-bold bg-rose-100 text-rose-800 border border-rose-200 leading-tight">
                          ⚠ {unassignedBabies.length} Bayi Kosong (Kurang {shortageCount})
                        </span>
                      ) : (
                        <span className="inline-block text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-800 leading-tight">
                          ✓ Bayi Terhandle
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Day Shifts List - Full Details */}
                  <div className="p-2 space-y-2.5 flex-1 min-h-[160px] bg-slate-50/50">
                    {shiftsOnDay.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center py-6 text-center text-gray-400">
                        <CalendarCheck className="w-6 h-6 text-gray-300 mb-1" />
                        <span className="text-[11px]">Kosong</span>
                      </div>
                    ) : (
                      shiftsOnDay.map((shift) => (
                        <div
                          key={shift.id}
                          onClick={() => setSelectedRuthItem(shift)}
                          className="bg-white rounded-xl p-2.5 border border-purple-100 hover:border-[#3E0F8D] shadow-2xs hover:shadow-xs transition-all cursor-pointer group space-y-2"
                        >
                          {/* Pengasuh Name & Status */}
                          <div className="flex items-start justify-between gap-1">
                            <div className="flex items-center space-x-1.5 min-w-0">
                              <div className="w-5 h-5 rounded-full bg-purple-100 text-[#3E0F8D] flex items-center justify-center font-black text-[10px] shrink-0">
                                {(shift.nama_pengasuh || shift.pengasuh || 'P').charAt(0)}
                              </div>
                              <span className="text-xs font-bold text-gray-900 truncate">
                                {maskPHI(shift.nama_pengasuh || shift.pengasuh || 'Pengasuh', isMaskedPHI)}
                              </span>
                            </div>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                shift.status === 'Hadir'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : shift.status === 'Tukar Shift'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {shift.status || 'Hadir'}
                            </span>
                          </div>

                          {/* Jam Kerja Manual & Tipe */}
                          <div className="text-[11px] space-y-1">
                            <div className="flex items-center space-x-1 text-gray-600 bg-gray-50 px-1.5 py-0.5 rounded">
                              <Clock className="w-3 h-3 text-[#3E0F8D] shrink-0" />
                              <span className="font-semibold text-gray-800 truncate">
                                {shift.shift_jam_manual || shift.jam_shift || shift.shift || '00:00 - 09:00'}
                              </span>
                            </div>

                            {shift.tipe_pengasuh && (
                              <p className="text-[10px] text-gray-500 italic">
                                Tipe: {shift.tipe_pengasuh}
                              </p>
                            )}
                          </div>

                          {/* Bayi Yang Diasuh (Bayi 1, 2, 3) */}
                          <div className="pt-1 border-t border-gray-100 space-y-1">
                            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tight block">
                              Asuhan Bayi:
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {shift.bayi_1 && (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-semibold bg-purple-50 text-[#3E0F8D] px-1.5 py-0.5 rounded border border-purple-200">
                                  <Baby className="w-2.5 h-2.5 text-[#3E0F8D]" />
                                  <span className="truncate max-w-[85px]">{maskPHI(shift.bayi_1, isMaskedPHI)}</span>
                                </span>
                              )}
                              {shift.bayi_2 && (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-semibold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200">
                                  <Baby className="w-2.5 h-2.5 text-blue-700" />
                                  <span className="truncate max-w-[85px]">{maskPHI(shift.bayi_2, isMaskedPHI)}</span>
                                </span>
                              )}
                              {shift.bayi_3 && (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200">
                                  <Baby className="w-2.5 h-2.5 text-emerald-700" />
                                  <span className="truncate max-w-[85px]">{maskPHI(shift.bayi_3, isMaskedPHI)}</span>
                                </span>
                              )}
                              {!shift.bayi_1 && !shift.bayi_2 && !shift.bayi_3 && (
                                <span className="text-[10px] text-gray-400 italic">
                                  Belum diassign
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Catatan crumb */}
                          {shift.catatan && (
                            <p className="text-[10px] text-gray-500 line-clamp-1 italic bg-amber-50/70 p-1 rounded border border-amber-100">
                              "{maskPHI(shift.catatan, isMaskedPHI)}"
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ========================================================================= */}
          {/* EMBEDDED WEEKLY AUDIT: UNASSIGNED BABIES (24H) & PENGASUH 5-SHIFT QUOTA   */}
          {/* ========================================================================= */}
          <div className="mt-8 pt-6 border-t border-gray-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 rounded-lg bg-purple-100 text-[#3E0F8D]">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  </div>
                  <h3 className="text-base font-extrabold text-gray-900">
                    Audit Penugasan Roster Minggu Ini ({weekDays[0].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} - {weekDays[6].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })})
                  </h3>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Memantau bayi yang belum tercover penuh 24 jam dan batas maksimal 5 shift per minggu untuk setiap pengasuh.
                </p>
              </div>

              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab('jadwal-pengasuh')}
                  className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#3E0F8D] hover:bg-[#5C16C5] text-white text-xs font-bold rounded-xl transition-all shadow-xs shrink-0 cursor-pointer"
                >
                  <span>Atur Jadwal Shift RUTH</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Box Kiri: Bayi Belum Terjadwal */}
              <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-amber-200/70 pb-2">
                  <div className="flex items-center space-x-2">
                    <Baby className="w-4 h-4 text-amber-700" />
                    <h4 className="text-xs font-extrabold text-amber-900 uppercase tracking-wide">
                      Bayi Belum Terjadwal ({babiesNeedingCare.length} dari {activeBabies.length} Bayi)
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                    Perlu Penugasan
                  </span>
                </div>

                {babiesNeedingCare.length === 0 ? (
                  <div className="p-4 bg-white/70 rounded-xl text-center border border-amber-100 space-y-1">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
                    <p className="text-xs font-bold text-emerald-900">Semua Bayi Tercover Aman (24 Jam)</p>
                    <p className="text-[11px] text-gray-500">Seluruh bayi di shelter telah terjadwal penuh 24 jam setiap hari minggu ini.</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {babiesNeedingCare.map(({ baby, unhandledDayDetails, todayUncoveredRanges, isCompletelyUnassigned, unhandledCount }) => (
                      <div
                        key={baby.id}
                        className="bg-white p-3 rounded-xl border border-amber-200 shadow-2xs flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="font-extrabold text-gray-900 text-xs truncate">
                              {maskPHI(baby.nama, isMaskedPHI)}
                            </span>
                            {isCompletelyUnassigned ? (
                              <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded border border-rose-200">
                                0 Shift (7 Hari Kosong)
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                                Belum Penuh 24 Jam ({unhandledCount} Hari)
                              </span>
                            )}
                          </div>
                          {todayUncoveredRanges.length > 0 && (
                            <p className="text-[11px] text-rose-700 font-semibold mt-0.5">
                              Belum terhandle hari ini pada jam: {todayUncoveredRanges.join(' & ')}
                            </p>
                          )}
                          <p className="text-[10px] text-gray-500 mt-0.5 line-clamp-2">
                            {isCompletelyUnassigned
                              ? 'Belum pernah dijadwalkan sama sekali di minggu ini (00:00 - 24:00).'
                              : `Detail jam kosong: ${unhandledDayDetails.join(' • ')}`}
                          </p>
                        </div>

                        {onNavigateToTab && (
                          <button
                            onClick={() => onNavigateToTab('jadwal-pengasuh')}
                            className="px-2.5 py-1 bg-purple-100 hover:bg-purple-200 text-[#3E0F8D] font-bold text-[11px] rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            Jadwalkan
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Box Kanan: Status Kuota Pengasuh (Max 5 Shift & Greyed Out) */}
              <div className="bg-purple-50/50 border border-purple-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-purple-200/70 pb-2">
                  <div className="flex items-center space-x-2">
                    <Users className="w-4 h-4 text-[#3E0F8D]" />
                    <h4 className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide">
                      Status Kuota Pengasuh ({dataPengasuh.length} Pengasuh)
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full border border-purple-200">
                    Batas: Maks 5 Hari Kerja / Minggu (Wajib 2 Hari Libur)
                  </span>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {pengasuhWeeklyAudit.map(({ pengasuh, workDaysCount, remainingDays, isMaxedOut, isUnassigned, totalHours, weekHours }) => (
                    <div
                      key={pengasuh.id}
                      className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                        isMaxedOut
                          ? 'bg-rose-50/70 border-rose-300 shadow-2xs'
                          : isUnassigned
                          ? 'bg-amber-50/80 border-amber-300 shadow-2xs'
                          : 'bg-white border-purple-100 shadow-2xs'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`font-extrabold text-xs truncate ${
                              isMaxedOut ? 'text-rose-900' : 'text-gray-900'
                            }`}
                          >
                            {maskPHI(pengasuh.nama, isMaskedPHI)}
                          </span>
                          <span className="text-[10px] text-gray-500">
                            ({pengasuh.tipe || 'Volunteer'})
                          </span>
                        </div>

                        <div className="flex items-center space-x-2 mt-1">
                          <div className="w-24 bg-gray-200 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isMaxedOut ? 'bg-rose-500 w-full' : workDaysCount === 0 ? 'bg-gray-300 w-0' : 'bg-[#9564DD]'
                              }`}
                              style={{ width: `${Math.min(100, (workDaysCount / 5) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-gray-500 font-medium">
                            <strong className="text-gray-900 font-bold">{workDaysCount}/5 Hari Kerja</strong> ({workDaysCount}/5 days) · <strong className="text-[#3E0F8D]">{totalHours} Jam Total</strong> ({weekHours}J mgg ini)
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        {isMaxedOut ? (
                          <span className="text-[10px] font-black bg-rose-100 text-rose-800 px-2 py-0.5 rounded-md border border-rose-300 block">
                            5/5 Hari (Maksimal • Wajib Libur 2 Hari)
                          </span>
                        ) : isUnassigned ? (
                          <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md border border-amber-300 block">
                            0/5 Hari (Belum Ditugaskan)
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-300 block">
                            {workDaysCount}/5 Hari · Sisa {remainingDays} Hari
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div
            id="ruth-floating-corner-box"
            className={`fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-4 sm:right-4 z-40 transition-all duration-300 ease-in-out ${
              isRosterDrawerOpen
                ? 'w-auto sm:w-[410px] max-w-full bg-white rounded-2xl shadow-2xl border-2 border-[#9564DD] overflow-hidden'
                : 'w-auto'
            }`}
          >
            {!isRosterDrawerOpen ? (
              <button
                onClick={() => setIsRosterDrawerOpen(true)}
                className="flex items-center space-x-2.5 px-4 py-3 bg-gradient-to-r from-[#3E0F8D] to-[#9564DD] text-white rounded-2xl shadow-xl hover:opacity-95 transition-all cursor-pointer border border-[#E4DA72]/50 group"
              >
                <div className="relative">
                  <AlertTriangle className="w-4 h-4 text-[#E4DA72]" />
                  {(babiesNeedingCare.length > 0 || unassignedPengasuhList.length > 0) && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  )}
                </div>
                <div className="text-left">
                  <div className="text-xs font-black leading-tight">
                    Audit Roster RUTH
                  </div>
                  <div className="text-[10px] text-purple-100 font-medium">
                    {babiesNeedingCare.length} Bayi · {unassignedPengasuhList.length} Pengasuh Unassigned
                  </div>
                </div>
                <ChevronUp className="w-4 h-4 text-purple-200 group-hover:translate-y-[-1px] transition-transform ml-1" />
              </button>
            ) : (
              <div className="flex flex-col max-h-[82vh]">
                {/* Header */}
                <div className="bg-gradient-to-r from-[#3E0F8D] to-[#5C16C5] text-white p-3.5 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="p-1 rounded-lg bg-[#E4DA72] text-[#3E0F8D]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black tracking-tight">
                        Audit Roster: Unassigned & Batas 5 Shift
                      </h4>
                      <p className="text-[10px] text-purple-200">
                        Minggu: {weekDays[0].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} - {weekDays[6].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setIsRosterDrawerOpen(false)}
                    aria-label="Tutup Box Audit"
                    className="p-1 rounded-lg text-purple-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                {/* Segmented Control Tabs */}
                <div className="p-2 bg-gray-100 flex items-center gap-1 border-b border-gray-200">
                  <button
                    type="button"
                    onClick={() => setRosterDrawerTab('bayi')}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center space-x-1.5 cursor-pointer ${
                      rosterDrawerTab === 'bayi'
                        ? 'bg-white text-[#3E0F8D] shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Baby className="w-3.5 h-3.5" />
                    <span>Bayi Belum Terjadwal</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      babiesNeedingCare.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {babiesNeedingCare.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRosterDrawerTab('pengasuh')}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center space-x-1.5 cursor-pointer ${
                      rosterDrawerTab === 'pengasuh'
                        ? 'bg-white text-[#3E0F8D] shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Status Pengasuh</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 text-[#3E0F8D]">
                      {dataPengasuh.length}
                    </span>
                  </button>
                </div>

                {/* Body Content */}
                <div className="p-3 overflow-y-auto max-h-[300px] space-y-2 text-xs">
                  {rosterDrawerTab === 'bayi' && (
                    <div className="space-y-2">
                      {babiesNeedingCare.length === 0 ? (
                        <div className="p-4 bg-emerald-50 rounded-xl text-center border border-emerald-200 space-y-1">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
                          <p className="font-bold text-emerald-900 text-xs">Semua Bayi Tercover (24 Jam)</p>
                          <p className="text-[11px] text-gray-500">Tidak ada bayi yang terlewatkan tanpa jadwal pengasuh.</p>
                        </div>
                      ) : (
                        babiesNeedingCare.map(({ baby, unhandledDayDetails, todayUncoveredRanges, isCompletelyUnassigned, unhandledCount }) => (
                          <div
                            key={baby.id}
                            className="p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-extrabold text-gray-900 truncate">
                                  {maskPHI(baby.nama, isMaskedPHI)}
                                </span>
                                {isCompletelyUnassigned ? (
                                  <span className="text-[9px] font-black bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">
                                    7 Hari Kosong
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                    {unhandledCount} Hari Belum 24J
                                  </span>
                                )}
                              </div>
                              {todayUncoveredRanges.length > 0 && (
                                <p className="text-[10px] text-rose-700 font-semibold mt-0.5">
                                  Belum terhandle pada jam: {todayUncoveredRanges.join(' & ')}
                                </p>
                              )}
                              <p className="text-[10px] text-gray-500 mt-0.5 line-clamp-2">
                                {isCompletelyUnassigned
                                  ? 'Belum ada shift minggu ini (00:00 - 24:00)'
                                  : `Kosong: ${unhandledDayDetails.join(' • ')}`}
                              </p>
                            </div>

                            {onNavigateToTab && (
                              <button
                                onClick={() => onNavigateToTab('jadwal-pengasuh')}
                                className="px-2 py-1 bg-[#3E0F8D] hover:bg-[#5C16C5] text-white font-bold text-[10px] rounded-lg transition-colors shrink-0 cursor-pointer"
                              >
                                Jadwalkan
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {rosterDrawerTab === 'pengasuh' && (
                    <div className="space-y-2">
                      <div className="p-2 bg-purple-50 rounded-lg border border-purple-100 text-[11px] text-purple-900 leading-snug">
                        <strong>Pelacak Shift Pengasuh:</strong> 🟢 Hijau (≤ 5 hari), 🟡 Kuning (6 hari jika ingin clock in 6 hari), 🔴 Merah (7 hari).
                      </div>

                      {pengasuhWeeklyAudit.map(({ pengasuh, workDaysCount, remainingDays, trackerLevel, isUnassigned, totalHours }) => (
                        <div
                          key={pengasuh.id}
                          className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                            trackerLevel === 'red'
                              ? 'bg-rose-50/70 border-rose-300'
                              : trackerLevel === 'yellow'
                              ? 'bg-amber-50/80 border-amber-300 shadow-2xs'
                              : isUnassigned
                              ? 'bg-gray-50 border-gray-200'
                              : 'bg-emerald-50/40 border-emerald-200 shadow-2xs'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5">
                              <span
                                className={`font-extrabold truncate ${
                                  trackerLevel === 'red' ? 'text-rose-900' : 'text-gray-900'
                                }`}
                              >
                                {maskPHI(pengasuh.nama, isMaskedPHI)}
                              </span>
                              <span className="text-[9px] text-gray-400">
                                ({pengasuh.tipe || 'Volunteer'})
                              </span>
                            </div>
                            <div className="flex items-center space-x-1.5 mt-0.5">
                              <span className="text-[10px] text-gray-500 font-medium">
                                <strong className="text-gray-800">{workDaysCount} Hari Kerja</strong> · <strong className="text-[#3E0F8D]">{totalHours} Jam</strong>
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            {trackerLevel === 'red' ? (
                              <span className="text-[9px] font-black bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded border border-rose-300">
                                🔴 7 Hari (Merah • Penuh)
                              </span>
                            ) : trackerLevel === 'yellow' ? (
                              <span className="text-[9px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-300">
                                🟡 6 Hari (Kuning • Ekstra)
                              </span>
                            ) : isUnassigned ? (
                              <span className="text-[9px] font-medium bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded border border-gray-200">
                                0 Hari (Belum Ditugaskan)
                              </span>
                            ) : (
                              <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded border border-emerald-300">
                                🟢 {workDaysCount} Hari (Hijau)
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer Action */}
                {onNavigateToTab && (
                  <div className="p-2.5 bg-gray-50 border-t border-gray-200 flex justify-between items-center text-xs">
                    <span className="text-[11px] text-gray-500">
                      Roster Yayasan RUTH
                    </span>
                    <button
                      onClick={() => onNavigateToTab('jadwal-pengasuh')}
                      className="inline-flex items-center space-x-1 text-[#3E0F8D] hover:text-[#5C16C5] font-black text-xs cursor-pointer"
                    >
                      <span>Buka Kelola Jadwal Pengasuh</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DAY TIMELINE (BOAS DOUBLE-CLICK DAY VIEW)                           */}
      {/* ========================================================================= */}
      {dayTimelineModalDate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-purple-200 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#3E0F8D] to-[#5C16C5] text-white flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="p-2 rounded-xl bg-white/15 text-[#E4DA72]">
                  <CalendarIcon className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base sm:text-lg font-black">
                      Jadwal Harian BOAS: {new Date(dayTimelineModalDate + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </h3>
                  </div>
                  <p className="text-xs text-purple-200 mt-0.5">
                    {isAdmin
                      ? 'Gulir (scroll) garis waktu 24 jam di kiri, lalu klik atau tarik (drag) pada rentang jam untuk menjadwalkan klien.'
                      : 'Tinjauan garis waktu 24 jam jadwal sesi konseling yang telah diatur oleh Admin.'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setDayTimelineModalDate(null)}
                className="p-1.5 rounded-xl text-purple-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Tab Switcher for Admin */}
            {isAdmin && (
              <div className="flex lg:hidden border-b border-gray-200 bg-gray-50 text-xs font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => setTimelineModalMobileTab('timeline')}
                  className={`flex-1 py-2.5 text-center transition-colors border-b-2 flex items-center justify-center space-x-1.5 cursor-pointer ${
                    timelineModalMobileTab === 'timeline'
                      ? 'border-[#3E0F8D] text-[#3E0F8D] bg-white'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Garis Waktu (24 Jam)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineModalMobileTab('form')}
                  className={`flex-1 py-2.5 text-center transition-colors border-b-2 flex items-center justify-center space-x-1.5 cursor-pointer ${
                    timelineModalMobileTab === 'form'
                      ? 'border-[#3E0F8D] text-[#3E0F8D] bg-white'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Form Penjadwalan Cepat</span>
                </button>
              </div>
            )}

            {/* Modal Body: 2-Column 24-Hour Timeline + Quick Schedule Form */}
            <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-gray-200">
              {/* Left Column: 24-Hour Interactive Timeline */}
              <div className={`lg:col-span-7 flex flex-col overflow-hidden bg-slate-50/40 ${isAdmin && timelineModalMobileTab !== 'timeline' ? 'hidden lg:flex' : 'flex'}`}>
                <div className="px-4 py-2.5 bg-gray-100 border-b border-gray-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-gray-700 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#3E0F8D]" />
                    <span>
                      {isAdmin 
                        ? 'Garis Waktu 24 Jam (Klik / Drag Rentang Jam)' 
                        : 'Garis Waktu 24 Jam Jadwal Konseling (Mode Lihat)'}
                    </span>
                  </span>
                  {isAdmin && (
                    <span className="text-[11px] font-mono font-bold text-[#3E0F8D] bg-purple-100 px-2 py-0.5 rounded">
                      Terpilih: {quickForm.startTime} - {quickForm.endTime}
                    </span>
                  )}
                </div>

                <div
                  ref={timelineScrollRef}
                  className="flex-1 overflow-y-auto relative select-none max-h-[58vh] lg:max-h-[72vh]"
                >
                  <div className="relative min-h-[1344px]">
                    {/* 48 Half-Hour Grid Rows (28px each = 56px per hour) */}
                    {TIME_SLOTS_30MIN.map((slot) => {
                      const isHourMark = slot.minutes % 60 === 0;
                      const minSelected = Math.min(dragStartSlot, dragEndSlot);
                      const maxSelected = Math.max(dragStartSlot, dragEndSlot);
                      const isSlotSelected = slot.index >= minSelected && slot.index <= maxSelected;
                      const isLastSlot = slot.index === TIME_SLOTS_30MIN.length - 1;

                      return (
                        <div
                          key={slot.index}
                          onMouseDown={() => handleSlotMouseDown(slot.index)}
                          onMouseEnter={() => handleSlotMouseEnter(slot.index)}
                          className={`h-[28px] flex items-stretch border-t transition-colors ${
                            isAdmin ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            isHourMark
                              ? 'border-gray-300'
                              : 'border-gray-200 border-dashed'
                          } ${isLastSlot ? 'border-b border-b-gray-300' : ''} ${
                            isAdmin && isSlotSelected
                              ? 'bg-purple-200/60'
                              : isAdmin
                              ? 'hover:bg-purple-50/70'
                              : ''
                          }`}
                        >
                          <div className="w-16 pr-2.5 text-right shrink-0 select-none flex items-center justify-end">
                            {isHourMark ? (
                              <span className="text-[10px] font-mono font-bold text-gray-600 leading-none">
                                {slot.label}
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono text-gray-400 leading-none">
                                {slot.label}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 h-full border-l border-gray-200 pl-2 flex items-center">
                            {isAdmin && slot.index === minSelected && (
                              <span className="text-[10px] font-extrabold text-[#3E0F8D] bg-white/95 px-2 py-0.5 rounded shadow-2xs border border-purple-300">
                                Jadwal Baru: {quickForm.startTime} - {quickForm.endTime}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Render Existing Scheduled Sessions on this Day */}
                    {visiblePenjadwalanKlien
                      .filter((k) => (k.tanggal_jadwal || k.tgl_masuk) === dayTimelineModalDate)
                      .map((sched) => {
                        const [sMin, eMin] = parseTimeRangeToMinutes(sched.jam_sesi || '09:00 - 10:00');
                        const topPx = (sMin / 30) * 28;
                        const heightPx = Math.max(28, ((eMin - sMin) / 30) * 28);

                        return (
                          <div
                            key={sched.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedBoasSchedule(sched);
                            }}
                            style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                            className={`absolute left-18 right-3 rounded-xl p-2 border shadow-sm cursor-pointer transition-all hover:shadow-md overflow-hidden z-10 ${getTriaseColorClasses(
                              sched.status_triase
                            )}`}
                          >
                            <div className="flex items-center justify-between text-xs font-extrabold">
                              <span className="truncate">{maskPHI(sched.nama, isMaskedPHI)}</span>
                              <span className="text-[10px] font-mono shrink-0 ml-1">
                                {sched.jam_sesi || '09:00 - 10:00'}
                              </span>
                            </div>
                            <div className="text-[10px] opacity-85 truncate">
                              P.J. Konselor: {maskPHI(sched.pj_konselor || '-', isMaskedPHI)} • {sched.status_triase || 'Belum Ditentukan'}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>

              {/* Right Column: Quick Add Schedule Form for Admin vs Read-Only for Counselor */}
              <div className={`lg:col-span-5 p-4 sm:p-5 overflow-y-auto max-h-[65vh] lg:max-h-[76vh] bg-white ${isAdmin && timelineModalMobileTab !== 'form' ? 'hidden lg:block' : 'block'}`}>
                {isAdmin ? (
                  <form onSubmit={handleQuickScheduleSubmit} className="space-y-3.5 text-xs">
                  <div className="border-b border-gray-100 pb-2.5">
                    <h4 className="text-sm font-extrabold text-[#3E0F8D]">
                      Tambah Jadwal Sesi Konseling
                    </h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Pilih klien dari Formulir Klien atau isi manual untuk jam yang dipilih.
                    </p>
                  </div>

                  {quickScheduleSuccess && (
                    <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-900 font-semibold flex items-center space-x-2 animate-in fade-in">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{quickScheduleSuccess}</span>
                    </div>
                  )}

                  {/* Selected Time Range & Duration (Default 1 Jam) */}
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block font-extrabold text-[#3E0F8D] uppercase tracking-wide text-[11px]">
                        Waktu & Durasi Sesi Konseling
                      </label>
                      <span className="text-[10px] bg-purple-200/70 text-[#3E0F8D] px-2 py-0.5 rounded-full font-bold">
                        Default 1 Jam
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <span className="text-[10px] text-gray-500 block mb-0.5">Durasi Sesi</span>
                        <select
                          value={quickDurationMinutes}
                          onChange={(e) => handleQuickDurationChange(Number(e.target.value))}
                          className="w-full px-2 py-1.5 bg-white border border-purple-300 rounded-lg text-xs font-bold text-[#3E0F8D]"
                        >
                          <option value={60}>1 Jam (Standar - Default)</option>
                          <option value={90}>1 Jam 30 Menit</option>
                          <option value={45}>45 Menit</option>
                          <option value={120}>2 Jam</option>
                        </select>
                      </div>
                      <div>
                        <span className="text-[10px] text-gray-500 block mb-0.5">Jam Mulai</span>
                        <input
                          type="time"
                          value={quickForm.startTime}
                          onChange={(e) => {
                            const newStart = e.target.value;
                            setQuickForm((prev) => {
                              const updated = { ...prev, startTime: newStart };
                              if (newStart) {
                                const [h, m] = newStart.split(':').map(Number);
                                if (!isNaN(h) && !isNaN(m)) {
                                  const totalEnd = Math.min(1440, h * 60 + m + quickDurationMinutes);
                                  updated.endTime = formatMinutesToHHMM(totalEnd);
                                }
                              }
                              return updated;
                            });
                            if (newStart) {
                              const [h, m] = newStart.split(':').map(Number);
                              if (!isNaN(h) && !isNaN(m)) {
                                const newStartSlot = Math.max(0, Math.min(47, Math.floor((h * 60 + m) / 30)));
                                setDragStartSlot(newStartSlot);
                                const slotsNeeded = Math.max(1, Math.round(quickDurationMinutes / 30));
                                setDragEndSlot(Math.min(47, newStartSlot + slotsNeeded - 1));
                              }
                            }
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-lg font-mono font-bold text-[#3E0F8D]"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-gray-500 block mb-0.5">Jam Selesai</span>
                        <input
                          type="time"
                          value={quickForm.endTime === '24:00' ? '23:59' : quickForm.endTime}
                          onChange={(e) => {
                            const newEnd = e.target.value;
                            setQuickForm({ ...quickForm, endTime: newEnd });
                            if (newEnd) {
                              const [h, m] = newEnd.split(':').map(Number);
                              if (!isNaN(h) && !isNaN(m)) {
                                const endMin = h * 60 + m;
                                const newEndSlot = Math.max(0, Math.min(47, Math.ceil(endMin / 30) - 1));
                                setDragEndSlot(Math.max(dragStartSlot, newEndSlot));
                              }
                            }
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-lg font-mono font-bold text-[#3E0F8D]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Select from existing Formulir Klien */}
                  {formulirKlien.length > 0 && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Pilih dari Formulir Klien (Data Google Form)
                      </label>
                      <select
                        value={quickForm.formulir_klien_id}
                        onChange={(e) => handleSelectExistingIntakeInQuickForm(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-xl text-xs font-semibold text-gray-800 focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="">-- Atau Ketik Nama Klien Baru di Bawah --</option>
                        {formulirKlien.map((dk) => (
                          <option key={dk.id} value={dk.id}>
                            {dk.nama_lengkap} ({dk.no_wa})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Nama Klien */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Nama Lengkap Klien *</label>
                    <input
                      type="text"
                      required
                      value={quickForm.nama}
                      onChange={(e) => setQuickForm({ ...quickForm, nama: e.target.value })}
                      placeholder="Masukkan nama klien..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>

                  {/* P. Jawab Konselor */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      P. Jawab Konselor (Head of Klien) *
                    </label>
                    {daftarKonselor.length > 0 ? (
                      <select
                        value={quickForm.pj_konselor}
                        onChange={(e) => setQuickForm({ ...quickForm, pj_konselor: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-xl font-semibold text-[#3E0F8D] focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="">-- Pilih P.J. Konselor --</option>
                        {daftarKonselor.map((k) => (
                          <option key={k.id} value={k.nama}>
                            {k.nama}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={quickForm.pj_konselor}
                        onChange={(e) => setQuickForm({ ...quickForm, pj_konselor: e.target.value })}
                        placeholder="Nama P.J. Konselor..."
                        className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    )}
                  </div>

                  {/* Kategori & Triase */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Kategori Klien</label>
                      <select
                        value={quickForm.tipe_klien}
                        onChange={(e) => setQuickForm({ ...quickForm, tipe_klien: e.target.value as TipeKlien })}
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="Klien External">Klien External</option>
                        <option value="Klien Ruth">Klien Ruth</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Status Triase</label>
                      <select
                        value={quickForm.status_triase}
                        onChange={(e) => setQuickForm({ ...quickForm, status_triase: e.target.value as StatusTriase })}
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="Belum Ditentukan">Belum Ditentukan</option>
                        <option value="Kode Hijau">Kode Hijau</option>
                        <option value="Kode Kuning">Kode Kuning</option>
                        <option value="Kode Merah">Kode Merah</option>
                        <option value="Kode Hitam">Kode Hitam</option>
                      </select>
                    </div>
                  </div>

                  {/* Online/Offline & Place */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Online / Offline</label>
                      <select
                        value={quickForm.online_offline}
                        onChange={(e) => setQuickForm({ ...quickForm, online_offline: e.target.value })}
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="Offline">Offline</option>
                        <option value="Online">Online</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Place</label>
                      <input
                        type="text"
                        value={quickForm.tempat_konseling}
                        onChange={(e) =>
                          setQuickForm({
                            ...quickForm,
                            tempat_konseling: e.target.value,
                          })
                        }
                        placeholder="Tempat Perjanjian"
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Catatan Jadwal */}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Catatan Jadwal (Opsional)</label>
                    <textarea
                      rows={2}
                      value={quickForm.catatan_jadwal}
                      onChange={(e) => setQuickForm({ ...quickForm, catatan_jadwal: e.target.value })}
                      placeholder="Catatan singkat sesi..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>

                    <div className="pt-2 flex items-center justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => setDayTimelineModalDate(null)}
                        className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 cursor-pointer"
                      >
                        Tutup
                      </button>
                      {canEdit && onAddPenjadwalanKlien && (
                        <button
                          type="submit"
                          disabled={isSubmittingQuickSchedule}
                          className="px-4 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                        >
                          {isSubmittingQuickSchedule ? 'Menyimpan...' : 'Simpan ke Jadwal'}
                        </button>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="p-4 bg-purple-50 rounded-2xl border border-purple-200 space-y-2">
                      <div className="flex items-center space-x-2 text-[#3E0F8D]">
                        <Lock className="w-4 h-4 shrink-0 text-[#3E0F8D]" />
                        <h4 className="font-extrabold text-sm">Hak Akses: Khusus Admin</h4>
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed">
                        Hanya Admin yang memiliki wewenang untuk membuat atau mengatur janji temu sesi konseling klien untuk konselor. Konselor hanya bertugas menjalankan sesi konseling yang telah diagendakan oleh Admin.
                      </p>
                    </div>

                      <div>
                        <h5 className="font-bold text-gray-800 text-xs mb-2 flex items-center justify-between">
                          <span>Sesi Terjadwal Tanggal Ini:</span>
                          <span className="text-[11px] font-semibold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">
                            {
                              visiblePenjadwalanKlien.filter(
                                (k) => (k.tanggal_jadwal || k.tgl_masuk) === dayTimelineModalDate
                              ).length
                            } Sesi
                          </span>
                        </h5>

                        {visiblePenjadwalanKlien.filter(
                          (k) => (k.tanggal_jadwal || k.tgl_masuk) === dayTimelineModalDate
                        ).length === 0 ? (
                          <div className="p-6 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200 text-xs text-gray-500">
                            Tidak ada jadwal sesi konseling yang tercatat pada tanggal ini.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                            {visiblePenjadwalanKlien
                              .filter((k) => (k.tanggal_jadwal || k.tgl_masuk) === dayTimelineModalDate)
                            .map((sched) => (
                              <div
                                key={sched.id}
                                onClick={() => setSelectedBoasSchedule(sched)}
                                className="p-3 bg-white rounded-xl border border-gray-200 hover:border-[#3E0F8D] hover:shadow-xs transition-all cursor-pointer"
                              >
                                <div className="flex items-center justify-between font-bold text-xs text-gray-900">
                                  <span>{maskPHI(sched.nama, isMaskedPHI)}</span>
                                  <span className="font-mono text-[#3E0F8D] text-[11px] bg-purple-50 px-2 py-0.5 rounded">
                                    {sched.jam_sesi || '09:00 - 10:00'}
                                  </span>
                                </div>
                                <div className="mt-1.5 text-[11px] text-gray-500 flex items-center justify-between">
                                  <span>PJ: {maskPHI(sched.pj_konselor || '-', isMaskedPHI)}</span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getTriaseColorClasses(sched.status_triase)}`}>
                                    {sched.status_triase || 'Triase'}
                                  </span>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-gray-100 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setDayTimelineModalDate(null)}
                        className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DETAIL: BOAS JADWAL KLIEN                                           */}
      {/* ========================================================================= */}
      {selectedBoasSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-purple-100 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <span className="text-xs font-bold text-[#3E0F8D] bg-purple-100 px-2 py-0.5 rounded-full">
                  Detail Penjadwalan Klien BOAS
                </span>
                <h3 className="text-lg font-black text-gray-900 mt-1">
                  Klien: {maskPHI(selectedBoasSchedule.nama, isMaskedPHI)}
                </h3>
              </div>
              <button
                onClick={() => setSelectedBoasSchedule(null)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Tanggal Jadwal</span>
                <span className="font-bold text-gray-900">
                  {selectedBoasSchedule.tanggal_jadwal || selectedBoasSchedule.tgl_masuk}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Waktu / Jam Sesi</span>
                <span className="font-bold text-gray-900">
                  {selectedBoasSchedule.jam_sesi || '09:00 - 10:00'}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">P. Jawab Konselor</span>
                <span className="font-bold text-[#3E0F8D]">
                  {maskPHI(selectedBoasSchedule.pj_konselor || '-', isMaskedPHI)}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Status Triase</span>
                <span className="font-bold text-gray-900">
                  {selectedBoasSchedule.status_triase || 'Belum Ditentukan'}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Online / Offline: </span>
                <span className="font-bold text-gray-900">
                  {selectedBoasSchedule.online_offline === 'Online'
                    ? 'Online'
                    : selectedBoasSchedule.online_offline === 'Offline'
                    ? 'Offline'
                    : selectedBoasSchedule.online_offline || 'Offline'}
                  {selectedBoasSchedule.tempat_konseling
                    ? ` • ${selectedBoasSchedule.tempat_konseling}`
                    : ''}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Status Sesi</span>
                <span className="font-bold text-gray-900">
                  {selectedBoasSchedule.status_sesi || 'Menunggu Sesi'}
                </span>
              </div>
            </div>

            {selectedBoasSchedule.catatan_jadwal && (
              <div className="text-xs">
                <span className="font-bold text-gray-700 block mb-1">Catatan Penjadwalan:</span>
                <p className="p-3 bg-purple-50/50 rounded-xl text-gray-800 leading-relaxed border border-purple-100">
                  {maskPHI(selectedBoasSchedule.catatan_jadwal, isMaskedPHI)}
                </p>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleSyncSingleBoas(selectedBoasSchedule)}
                    disabled={googleSyncLoadingId === selectedBoasSchedule.id}
                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                    title="Sinkronkan sesi konseling ini ke Google Calendar"
                  >
                    <CalendarIcon className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      {googleSyncLoadingId === selectedBoasSchedule.id
                        ? 'Menyinkronkan...'
                        : 'Sinkron ke Google Calendar'}
                    </span>
                  </button>
                )}
                {onNavigateToTab && (
                  <button
                    onClick={() => {
                      setSelectedBoasSchedule(null);
                      onNavigateToTab(isBoasCounselor ? 'laporan-sesi-konseling' : 'penjadwalan-klien');
                    }}
                    className="text-xs font-bold text-[#3E0F8D] hover:underline cursor-pointer"
                  >
                    {isBoasCounselor ? 'Laporan Sesi →' : 'Penjadwalan Klien →'}
                  </button>
                )}
              </div>
              <button
                onClick={() => setSelectedBoasSchedule(null)}
                className="px-4 py-2 bg-[#3E0F8D] text-white rounded-xl text-xs font-bold hover:bg-[#5C16C5] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DETAIL: RUTH JADWAL SHIFT                                           */}
      {/* ========================================================================= */}
      {selectedRuthItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-purple-100 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <span className="text-xs font-bold text-[#3E0F8D] bg-purple-100 px-2 py-0.5 rounded-full">
                  Detail Shift Asuhan RUTH
                </span>
                <h3 className="text-lg font-black text-gray-900 mt-1">
                  Pengasuh: {maskPHI(selectedRuthItem.nama_pengasuh || selectedRuthItem.pengasuh || 'Pengasuh', isMaskedPHI)}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRuthItem(null)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Tanggal Shift</span>
                <span className="font-bold text-gray-900">{selectedRuthItem.tanggal}</span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Jam Shift Kerja (Manual)</span>
                <span className="font-bold text-gray-900">
                  {selectedRuthItem.shift_jam_manual || selectedRuthItem.jam_shift || selectedRuthItem.shift || '00:00 - 09:00'}
                </span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Status Kehadiran</span>
                <span className="font-bold text-gray-900">{selectedRuthItem.status || 'Hadir'}</span>
              </div>
              <div className="p-3 bg-gray-50 rounded-xl">
                <span className="text-gray-500 block mb-0.5">Tipe Pengasuh</span>
                <span className="font-bold text-gray-900">{selectedRuthItem.tipe_pengasuh || '-'}</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <span className="font-bold text-gray-700 block">Daftar Bayi Yang Diasuh:</span>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-100 text-center">
                  <span className="text-[10px] text-gray-500 block font-semibold">Bayi 1</span>
                  <span className="font-bold text-[#3E0F8D] mt-0.5 block truncate">
                    {maskPHI(selectedRuthItem.bayi_1 || '-', isMaskedPHI)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-center">
                  <span className="text-[10px] text-gray-500 block font-semibold">Bayi 2</span>
                  <span className="font-bold text-blue-700 mt-0.5 block truncate">
                    {maskPHI(selectedRuthItem.bayi_2 || '-', isMaskedPHI)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
                  <span className="text-[10px] text-gray-500 block font-semibold">Bayi 3</span>
                  <span className="font-bold text-emerald-700 mt-0.5 block truncate">
                    {maskPHI(selectedRuthItem.bayi_3 || '-', isMaskedPHI)}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-xs">
              <span className="font-bold text-gray-700 block mb-1">Catatan Penugasan:</span>
              <p className="p-3 bg-gray-50 rounded-xl text-gray-800 leading-relaxed">
                {selectedRuthItem.catatan && selectedRuthItem.catatan.trim() ? selectedRuthItem.catatan : '-'}
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleSyncSingleRuth(selectedRuthItem)}
                  disabled={googleSyncLoadingId === selectedRuthItem.id}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  title="Sinkronkan shift pengasuh ini ke Google Calendar"
                >
                  <CalendarIcon className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {googleSyncLoadingId === selectedRuthItem.id
                      ? 'Menyinkronkan...'
                      : 'Sinkron ke Google Calendar'}
                  </span>
                </button>
              )}
              <button
                onClick={() => setSelectedRuthItem(null)}
                className="px-4 py-2 bg-[#3E0F8D] text-white rounded-xl text-xs font-bold hover:bg-[#5C16C5] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SINKRONISASI GOOGLE CALENDAR                                       */}
      {/* ========================================================================= */}
      {isGoogleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-purple-100 space-y-4 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center border border-purple-200 shrink-0">
                  <svg className="w-6 h-6" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    Sinkronisasi Google Calendar
                  </h3>
                  <p className="text-[11px] sm:text-xs text-gray-500">
                    {appMode === 'BOAS'
                      ? 'Integrasi jadwal sesi konseling klien ke kalender Google pribadi'
                      : 'Integrasi jadwal shift kerja 24 jam pengasuh RUTH ke kalender Google'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsGoogleModalOpen(false);
                  setGoogleSyncFeedback(null);
                }}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Notification / Feedback Banner */}
            {googleSyncFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                  googleSyncFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-1.5 font-bold">
                    {googleSyncFeedback.type === 'success' ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{googleSyncFeedback.message}</span>
                  </div>
                  {googleSyncFeedback.link && (
                    <a
                      href={googleSyncFeedback.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center space-x-1 text-emerald-700 font-bold hover:underline"
                    >
                      <span>Lihat Acara di Google Calendar</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGoogleSyncFeedback(null)}
                  className="text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Connection Status Section */}
            {!googleUser ? (
              <div className="p-4 bg-purple-50/60 rounded-2xl border border-purple-100 space-y-3.5 text-center">
                <div className="w-12 h-12 mx-auto rounded-full bg-white shadow-2xs flex items-center justify-center border border-purple-200">
                  <CalendarDays className="w-6 h-6 text-[#3E0F8D]" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-gray-900">
                    Akun Google Belum Terhubung
                  </h4>
                  <p className="text-xs text-gray-600 mt-1 max-w-sm mx-auto leading-relaxed">
                    Hubungkan akun Google Anda untuk mengizinkan aplikasi menambahkan jadwal sesi konseling dan shift kerja langsung ke Google Calendar Anda.
                  </p>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleConnectGoogle}
                    disabled={isConnectingGoogle}
                    className="inline-flex items-center justify-center space-x-2.5 px-4 py-2.5 bg-white border border-gray-300 hover:border-gray-400 text-gray-800 font-bold text-xs rounded-xl shadow-xs hover:shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>
                      {isConnectingGoogle
                        ? 'Menghubungkan ke Google...'
                        : 'Masuk dengan Google (Minta Izin Kalender)'}
                    </span>
                  </button>
                </div>

                {/* Helpful Note for Personal Google Accounts (@gmail.com) & Error Troubleshooting */}
                <div className="mt-3 p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-left text-xs text-amber-900 space-y-1.5">
                  <div className="flex items-center space-x-1.5 font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Catatan Penting Akun Pribadi (@gmail.com):</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Jika muncul pesan <strong>"Error 403: access_denied"</strong> atau <em>"Aplikasi ini belum diverifikasi"</em> saat login dengan akun pribadi, hal itu karena aplikasi Google Cloud masih berstatus <strong>"Testing"</strong>.
                  </p>
                  <div className="text-[11px] text-amber-900 bg-amber-100/70 p-2 rounded-lg space-y-1 font-medium">
                    <p className="font-bold">Langkah Solusi Admin:</p>
                    <p>1. Buka <strong>Google Cloud Console</strong> &rarr; <em>APIs & Services</em> &rarr; <em>OAuth consent screen</em>.</p>
                    <p>2. Pada bagian <strong>Test Users</strong>, klik <strong>+ ADD USERS</strong>.</p>
                    <p>3. Masukkan email pribadi pengguna (misal: <code>nama@gmail.com</code>), lalu klik <strong>Save</strong>.</p>
                    <p>4. Setelah disimpan, akun pribadi tersebut langsung dapat login & menyinkronkan Google Calendar!</p>
                  </div>
                </div>

                <p className="text-[10px] text-gray-400">
                  🔒 Izin hanya digunakan untuk menambahkan dan memperbarui acara kalender terkait yayasan.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Connected User Card */}
                <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 flex items-center justify-between">
                  <div className="flex items-center space-x-3 min-w-0">
                    {googleUser.photoURL ? (
                      <img
                        src={googleUser.photoURL}
                        alt="Avatar"
                        className="w-10 h-10 rounded-full border border-emerald-300 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-emerald-200 text-emerald-900 flex items-center justify-center font-bold text-sm shrink-0">
                        {googleUser.email?.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs font-bold text-gray-900 truncate">
                          {googleUser.displayName || 'Akun Google'}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-200 text-emerald-900">
                          Terhubung
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-600 block truncate">
                        {googleUser.email}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnectGoogle}
                    className="text-[11px] text-rose-600 font-bold hover:underline shrink-0 ml-2 cursor-pointer"
                  >
                    Putuskan
                  </button>
                </div>

                {/* Bulk Synchronization Card */}
                <div className="p-4 bg-white rounded-2xl border border-purple-100 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wide">
                      Sinkronisasi Periode Ini
                    </span>
                    <span className="text-xs font-mono font-bold bg-purple-100 text-[#3E0F8D] px-2 py-0.5 rounded-full">
                      {appMode === 'BOAS'
                        ? `${currentMonthSchedules.length} Sesi`
                        : `${jadwalPengasuh.length} Shift`}
                    </span>
                  </div>

                  <p className="text-xs text-gray-600 leading-relaxed">
                    {appMode === 'BOAS'
                      ? `Tambahkan sekaligus seluruh ${currentMonthSchedules.length} jadwal sesi konseling klien bulan ${monthNames[month]} ${year} ke Google Calendar akun ${googleUser.email}.`
                      : `Tambahkan sekaligus seluruh ${jadwalPengasuh.length} shift pengasuhan bayi ke Google Calendar akun ${googleUser.email}.`}
                  </p>

                  {/* Progress Indicator */}
                  {bulkSyncProgress && (
                    <div className="p-2.5 bg-purple-50 rounded-xl space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#3E0F8D]">
                        <span>Menyinkronkan ke Google Calendar...</span>
                        <span>
                          {bulkSyncProgress.current} / {bulkSyncProgress.total}
                        </span>
                      </div>
                      <div className="w-full bg-purple-200 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-[#3E0F8D] h-full transition-all duration-300"
                          style={{
                            width: `${(bulkSyncProgress.current / bulkSyncProgress.total) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-1 flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleBulkSyncMonth}
                      disabled={Boolean(bulkSyncProgress)}
                      className="flex-1 px-4 py-2.5 bg-[#3E0F8D] hover:bg-[#5C16C5] text-white rounded-xl text-xs font-bold shadow-xs hover:shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          bulkSyncProgress ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {bulkSyncProgress
                          ? 'Sedang Menyinkronkan...'
                          : `Sinkronkan ${
                              appMode === 'BOAS' ? 'Jadwal Konseling' : 'Shift RUTH'
                            } ke Kalender`}
                      </span>
                    </button>

                    <a
                      href="https://calendar.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5"
                    >
                      <span>Buka Kalender</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl text-[11px] text-gray-600 space-y-1.5">
                  <p className="font-bold text-purple-900 flex items-center space-x-1">
                    <span>🛡️ Akses Eksklusif Administrator & Future-Proofing:</span>
                  </p>
                  <p className="leading-relaxed">
                    • Hanya <strong>Admin</strong> yang memiliki akses untuk menyinkronkan ke Google Calendar yayasan.
                  </p>
                  <p className="leading-relaxed">
                    • <strong>Undang Konselor Manual:</strong> Dari Google Calendar, Admin dapat menambahkan email konselor yang bertugas pada sesi terkait sebagai tamu (guest). Hal ini memastikan apabila seorang konselor berhenti, Admin dapat langsung mencabut aksesnya tanpa risiko informasi tetap terkirim otomatis.
                  </p>
                  <p className="text-gray-500 pt-0.5">
                    • Jam sesi, nama klien/konselor, tempat, dan catatan akan otomatis tercatat rapi di Google Calendar.
                  </p>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsGoogleModalOpen(false);
                  setGoogleSyncFeedback(null);
                }}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Schedule Rundown Modal for RUTH */}
      <KirimJadwalWAModal
        isOpen={isWAModalOpen}
        onClose={() => setIsWAModalOpen(false)}
        dataPengasuh={dataPengasuh}
        jadwalPengasuh={jadwalPengasuh}
        weekDays={weekDays}
        weekLabel={`${weekDays[0].toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} - ${weekDays[6].toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`}
      />
    </div>
  );
};
