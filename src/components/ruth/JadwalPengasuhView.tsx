import React, { useState, useMemo } from 'react';
import { 
  CalendarClock, 
  Search, 
  Plus, 
  Edit3, 
  Archive, 
  Clock, 
  Calendar, 
  User, 
  Baby,
  CheckCircle2, 
  X, 
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Users,
  AlertTriangle,
  Moon,
  Sun,
  Trash2,
  Download,
  FileSpreadsheet
} from 'lucide-react';
import { JadwalPengasuh, DataPengasuh, DataBayi, UserAccount } from '../../types';
import { formatDate, maskPHI } from '../../utils/formatters';
import {
  computeBaby24HourCoverage,
  calculateShiftDurationHours,
  computePengasuhHoursSummary,
  computeCaregiverWeeklyWorkDays,
  getExpiringRuthScheduleWeeks,
  getMondaySundayWeek,
  CaregiverWeeklyWorkDaysResult,
  Baby24HourCoverageResult
} from '../../utils/shiftCoverage';
import {
  exportRuthWeeklyScheduleToPdf,
  exportRuthWeeklyScheduleToCsv
} from '../../utils/ruthScheduleExport';
import { logExportAudit } from '../../utils/authFetch';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface JadwalPengasuhViewProps {
  data: JadwalPengasuh[];
  pengasuhList: DataPengasuh[];
  bayiList?: DataBayi[];
  onAdd: (item: Omit<JadwalPengasuh, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<JadwalPengasuh>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
  currentUser?: UserAccount;
}

// Shift roster presets according to yayasan operational schedule
export const RUTH_SHIFTS = [
  { time: '00:00 - 09:00', label: '00:00 - 09:00' },
  { time: '20:00 - 24:00', label: '20:00 - 24:00' },
  { time: '00:00 - 08:00', label: '00:00 - 08:00' },
  { time: '09:00 - 20:00', label: '09:00 - 20:00' },
  { time: '09:00 - 14:00', label: '09:00 - 14:00' },
  { time: '17:00 - 24:00', label: '17:00 - 24:00' },
  { time: '08:00 - 17:00', label: '08:00 - 17:00' },
  { time: '09:00 - 17:00', label: '09:00 - 17:00' },
  { time: '09:00 - 15:00', label: '09:00 - 15:00' },
  { time: '17:00 - 20:00', label: '17:00 - 20:00' },
  { time: '08:00 - 09:00', label: '08:00 - 09:00' },
];

export const JadwalPengasuhView: React.FC<JadwalPengasuhViewProps> = ({
  data,
  pengasuhList,
  bayiList = [],
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  isMaskedPHI,
  canEdit,
  canDelete = false,
  currentUser,
}) => {
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('date_asc');

  // Weekly Monitoring Navigation
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(() => {
    const todayDay = new Date().getDay();
    // Monday is index 0, Sunday is index 6
    return todayDay === 0 ? 6 : todayDay - 1;
  });

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<JadwalPengasuh | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    nama_pengasuh: '',
    shift_jam_manual: '00:00 - 09:00',
    durasi_jam: 9,
    status: 'Hadir' as JadwalPengasuh['status'],
    tanggal: new Date().toISOString().split('T')[0],
    bayi_1: '',
    bayi_2: '',
    bayi_3: '',
    catatan: '',
  });

  // Calculate 7 dates of current selected week (Monday to Sunday)
  const currentWeekDays = useMemo(() => {
    const today = new Date();
    const currentDay = today.getDay();
    const diffToMonday = today.getDate() - currentDay + (currentDay === 0 ? -6 : 1);
    const monday = new Date(today);
    monday.setDate(diffToMonday + weekOffset * 7);

    const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayNum = String(d.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${dayNum}`;
      days.push({
        dateObj: d,
        dateStr,
        dayName: dayNames[i],
      });
    }
    return days;
  }, [weekOffset]);

  const weekStartStr = currentWeekDays[0]?.dateStr || '';
  const weekEndStr = currentWeekDays[6]?.dateStr || '';

  // Weeks that are approaching the 1-month auto-delete cutoff (within 7 days)
  const expiringWeeks = useMemo(() => {
    return getExpiringRuthScheduleWeeks(data || []);
  }, [data]);

  const currentWeekShifts = useMemo(() => {
    const weekSet = new Set(currentWeekDays.map((d) => d.dateStr));
    return (data || []).filter((j) => j?.tanggal && weekSet.has(j.tanggal.slice(0, 10)));
  }, [data, currentWeekDays]);

  const handleJumpToWeek = (targetMondayStr: string) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const currentMondayStr = getMondaySundayWeek(todayStr).mondayStr;
    const [cy, cm, cd] = currentMondayStr.split('-').map(Number);
    const [ty, tm, td] = targetMondayStr.split('-').map(Number);
    const currentMonday = new Date(cy, cm - 1, cd);
    const targetMonday = new Date(ty, tm - 1, td);
    const diffWeeks = Math.round((targetMonday.getTime() - currentMonday.getTime()) / (7 * 24 * 60 * 60 * 1000));
    setWeekOffset(diffWeeks);
  };

  const handleDownloadWeekPdf = async (
    shiftsToExport: JadwalPengasuh[],
    startStr: string,
    endStr: string,
    retentionNote?: string
  ) => {
    await exportRuthWeeklyScheduleToPdf({
      shifts: shiftsToExport,
      weekStartStr: startStr,
      weekEndStr: endStr,
      downloadedBy: currentUser?.name || currentUser?.username || 'Admin RUTH',
      downloadedRole: currentUser?.role || 'counselor_ruth',
      isMaskedPHI,
      retentionNote,
    });
    void logExportAudit({
      format: 'PDF',
      entityType: 'Jadwal Pengasuh',
      details: `Ekspor jadwal mingguan RUTH (PDF) periode ${startStr} s/d ${endStr} (${shiftsToExport.length} shift)`,
    });
  };

  const handleDownloadWeekCsv = (
    shiftsToExport: JadwalPengasuh[],
    startStr: string,
    endStr: string
  ) => {
    exportRuthWeeklyScheduleToCsv({
      shifts: shiftsToExport,
      weekStartStr: startStr,
      weekEndStr: endStr,
      isMaskedPHI,
    });
    void logExportAudit({
      format: 'CSV',
      entityType: 'Jadwal Pengasuh',
      details: `Ekspor jadwal mingguan RUTH (CSV) periode ${startStr} s/d ${endStr} (${shiftsToExport.length} shift)`,
    });
  };

  // Active babies (Status: Tinggal Di Yayasan)
  const activeBabies = useMemo(() => {
    return (bayiList || []).filter((b) => b.status === 'Tinggal Di Yayasan' || !b.status);
  }, [bayiList]);

  // Selected inspection day in the weekly audit
  const currentInspectionDay = currentWeekDays[selectedDayIndex] || currentWeekDays[0];

  // Daily coverage analysis for all 7 days of the week (24-hour full coverage check)
  const dailyCoverage = useMemo(() => {
    return currentWeekDays.map(({ dateObj, dateStr, dayName }) => {
      const dayShifts = (data || []).filter((j) => j.tanggal === dateStr);
      const babyCoverageById: Record<string, Baby24HourCoverageResult> = {};

      activeBabies.forEach((b) => {
        babyCoverageById[b.id] = computeBaby24HourCoverage(b.nama, dayShifts);
      });

      const unassignedBabies = activeBabies.filter(
        (b) => !babyCoverageById[b.id]?.isFullyCovered24h
      );
      const assignedBabies = activeBabies.filter(
        (b) => Boolean(babyCoverageById[b.id]?.isFullyCovered24h)
      );

      // Shortage calculation: 1 pengasuh handles up to 3 babies
      const shortageCaregivers = Math.ceil(unassignedBabies.length / 3);

      return {
        dateObj,
        dateStr,
        dayName,
        shifts: dayShifts,
        shiftsCount: dayShifts.length,
        assignedBabies,
        unassignedBabies,
        unassignedCount: unassignedBabies.length,
        shortageCaregivers,
        isFullyCovered: unassignedBabies.length === 0,
        babyCoverageById,
      };
    });
  }, [currentWeekDays, data, activeBabies]);

  const selectedDayCoverage = dailyCoverage[selectedDayIndex] || dailyCoverage[0];

  // Caregiver weekly work days tracker (Counter instead of limiter: Green <= 5, Yellow = 6, Red = 7)
  const caregiverWorkStats = useMemo(() => {
    return (pengasuhList || []).map((caregiver) => {
      const workCheck = computeCaregiverWeeklyWorkDays(
        caregiver.nama,
        weekStartStr,
        data || []
      );
      const hoursSummary = computePengasuhHoursSummary(caregiver, data || []);

      return {
        caregiver,
        workCheck,
        workDaysCount: workCheck.workDaysCount,
        trackerLevel: workCheck.trackerLevel,
        statusLabel: workCheck.statusLabel,
        remainingDays: workCheck.remainingDays,
        totalHours: hoursSummary.totalHours,
        scheduledHours: hoursSummary.scheduledHours,
        workDates: workCheck.workDates,
        offDates: workCheck.offDates,
      };
    });
  }, [pengasuhList, data, weekStartStr]);

  const greenCaregivers = caregiverWorkStats.filter((c) => c.trackerLevel === 'green');
  const yellowCaregivers = caregiverWorkStats.filter((c) => c.trackerLevel === 'yellow');
  const redCaregivers = caregiverWorkStats.filter((c) => c.trackerLevel === 'red');

  // Shifts on the currently selected form date (excluding the shift being edited)
  const dayShiftsOnFormDate = useMemo(() => {
    return (data || []).filter(
      (j) => j.tanggal === formData.tanggal && (!editingItem || j.id !== editingItem.id)
    );
  }, [data, formData.tanggal, editingItem]);

  // Real-time 24-hour coverage status for each baby on the modal's selected date
  const modalBabyCoverageByName = useMemo(() => {
    const map: Record<string, Baby24HourCoverageResult> = {};
    activeBabies.forEach((b) => {
      map[b.nama] = computeBaby24HourCoverage(b.nama, dayShiftsOnFormDate);
    });
    return map;
  }, [activeBabies, dayShiftsOnFormDate]);

  const openAddModal = (initialDate?: string, initialPengasuh?: string) => {
    setEditingItem(null);
    const targetDate = initialDate || currentInspectionDay.dateStr;
    const shiftsOnTargetDate = (data || []).filter((j) => j.tanggal === targetDate);
    const usedShiftTimes = new Set(
      shiftsOnTargetDate.map((s) => (s.shift_jam_manual || s.jam_shift || s.shift || '').trim())
    );
    const firstUnusedShift =
      RUTH_SHIFTS.find((sh) => !usedShiftTimes.has(sh.time))?.time || '00:00 - 09:00';

    setFormData({
      nama_pengasuh: initialPengasuh || pengasuhList[0]?.nama || '',
      shift_jam_manual: firstUnusedShift,
      durasi_jam: calculateShiftDurationHours(firstUnusedShift),
      status: 'Hadir',
      tanggal: targetDate,
      bayi_1: '',
      bayi_2: '',
      bayi_3: '',
      catatan: '-',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: JadwalPengasuh) => {
    setEditingItem(item);
    const shiftTime = item.shift_jam_manual || item.jam_shift || item.shift || '00:00 - 09:00';
    setFormData({
      nama_pengasuh: item.nama_pengasuh || item.pengasuh || '',
      shift_jam_manual: shiftTime,
      durasi_jam: calculateShiftDurationHours(shiftTime, item.durasi_jam),
      status: (item.status || 'Hadir') as any,
      tanggal: item.tanggal,
      bayi_1: item.bayi_1 || '',
      bayi_2: item.bayi_2 || '',
      bayi_3: item.bayi_3 || '',
      catatan: item.catatan && item.catatan.trim() ? item.catatan.trim() : '-',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formData.nama_pengasuh.trim()) {
      setFormError('Harap pilih nama pengasuh bertugas.');
      return;
    }

    const computedHours = calculateShiftDurationHours(
      formData.shift_jam_manual,
      formData.durasi_jam
    );

    const payload = {
      ...formData,
      pengasuh: formData.nama_pengasuh,
      jam_shift: formData.shift_jam_manual,
      shift: formData.shift_jam_manual as any,
      durasi_jam: computedHours,
      catatan: formData.catatan?.trim() ? formData.catatan.trim() : '-',
    };

    if (editingItem) {
      await onEdit(editingItem.id, payload);
    } else {
      await onAdd(payload);
    }
    setIsModalOpen(false);
  };

  const filteredData = (data || [])
    .filter((j) => {
      if (!j) return false;
      const term = (searchTerm || '').toLowerCase();
      const name = (j.nama_pengasuh || j.pengasuh || '').toLowerCase();
      const shift = (j.shift_jam_manual || j.jam_shift || j.shift || '').toLowerCase();
      const b1 = (j.bayi_1 || '').toLowerCase();
      const b2 = (j.bayi_2 || '').toLowerCase();
      const b3 = (j.bayi_3 || '').toLowerCase();

      const matchesSearch =
        name.includes(term) ||
        shift.includes(term) ||
        b1.includes(term) ||
        b2.includes(term) ||
        b3.includes(term);

      const matchesDate = !filterDate || j.tanggal === filterDate;
      const matchesStatus = filterStatus === 'ALL' || j.status === filterStatus;
      return matchesSearch && matchesDate && matchesStatus;
    })
    .sort((a, b) => {
      if (sortBy === 'date_asc') return (a.tanggal || '').localeCompare(b.tanggal || '');
      if (sortBy === 'date_desc') return (b.tanggal || '').localeCompare(a.tanggal || '');
      if (sortBy === 'name_asc') return (a.nama_pengasuh || '').localeCompare(b.nama_pengasuh || '');
      return 0;
    });

  const activeFiltersCount = [
    Boolean(filterDate),
    filterStatus !== 'ALL',
    sortBy !== 'date_asc',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterDate('');
    setFilterStatus('ALL');
    setSortBy('date_asc');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterDate) activeFilterChips.push({ key: 'date', label: `Tanggal: ${filterDate}`, onRemove: () => setFilterDate('') });
  if (filterStatus !== 'ALL') activeFilterChips.push({ key: 'status', label: `Status: ${filterStatus}`, onRemove: () => setFilterStatus('ALL') });
  if (sortBy !== 'date_asc') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('date_asc') });

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'Hadir':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'Izin':
        return 'bg-indigo-100 text-indigo-800 border-indigo-300';
      case 'Tukar Shift':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'Cuti':
        return 'bg-gray-200 text-gray-700 border-gray-300';
      default:
        return 'bg-purple-100 text-[#3E0F8D] border-purple-300';
    }
  };

  // Selected pengasuh info in modal
  const selectedPengasuhObj = pengasuhList.find((p) => p.nama === formData.nama_pengasuh);
  const selectedPengasuhHours = useMemo(() => {
    const schedulesExcludingCurrent = (data || []).filter(
      (j) => !editingItem || j.id !== editingItem.id
    );
    return computePengasuhHoursSummary(
      selectedPengasuhObj || { nama: formData.nama_pengasuh, jam_manual: 0 },
      schedulesExcludingCurrent
    );
  }, [selectedPengasuhObj, formData.nama_pengasuh, data, editingItem]);

  // Modal tracker for caregiver weekly shifts (Green <= 5, Yellow = 6, Red = 7)
  const modalWorkDaysCheck = useMemo(() => {
    if (!formData.nama_pengasuh || !formData.tanggal) return null;
    return computeCaregiverWeeklyWorkDays(
      formData.nama_pengasuh,
      formData.tanggal,
      data || [],
      editingItem?.id
    );
  }, [formData.nama_pengasuh, formData.tanggal, data, editingItem]);

  return (
    <div className="space-y-6">
      {/* ========================================================================= */}
      {/* PENGINGAT PENGHAPUSAN OTOMATIS JADWAL RUTH (RETENSI 1 BULAN)              */}
      {/* ========================================================================= */}
      {expiringWeeks.length > 0 && (
        <div
          id="ruth-retention-reminder-banner"
          className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
        >
          <div className="flex items-start space-x-3">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-amber-950">
                  Pengingat Penghapusan Otomatis Jadwal Mingguan (Retensi 1 Bulan)
                </h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                  {expiringWeeks.length} Minggu Segera Dihapus
                </span>
              </div>
              <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                Untuk mencegah penumpukan data pada database, sistem secara otomatis menghapus jadwal shift RUTH yang telah melewati <strong>1 bulan</strong>. Silakan unduh data jadwal minggu di bawah ini jika Anda masih memerlukannya sebelum terhapus otomatis.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {expiringWeeks.map((week) => (
              <div
                key={week.weekStartStr}
                className="bg-white rounded-xl border border-amber-200 p-3 sm:p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-gray-900">
                      Minggu: {formatDate(week.weekStartStr)} s/d {formatDate(week.weekEndStr)}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-[#3E0F8D] border border-purple-200">
                      {week.shifts.length} Jadwal Shift
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                      week.daysUntilDeletion <= 2
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : 'bg-amber-100 text-amber-900 border-amber-300'
                    }`}>
                      {week.daysUntilDeletion === 0
                        ? 'Akan dihapus hari ini'
                        : `Mulai dihapus ${week.daysUntilDeletion} hari lagi (${formatDate(week.firstDeletionDateStr)})`}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Rentang penghapusan otomatis shift minggu ini: {formatDate(week.firstDeletionDateStr)} s/d {formatDate(week.lastDeletionDateStr)}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleJumpToWeek(week.weekStartStr)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Lihat Minggu
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownloadWeekPdf(
                        week.shifts,
                        week.weekStartStr,
                        week.weekEndStr,
                        `Diunduh sebelum penghapusan otomatis retensi 1 bulan (${formatDate(week.firstDeletionDateStr)})`
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#3E0F8D] hover:bg-[#28095E] text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#E4DA72]" />
                    <span>Unduh Jadwal (PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadWeekCsv(week.shifts, week.weekStartStr, week.weekEndStr)}
                    className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Unduh CSV</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* AUDIT PENJADWALAN MINGGUAN & KESIAPAN RELAWAN (UI BOX)                   */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl shadow-sm border border-purple-200 overflow-hidden">
        {/* Box Header */}
        <div className="p-5 bg-gradient-to-r from-[#3E0F8D] via-[#5416BE] to-[#9564DD] text-white">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-md bg-[#E4DA72] text-[#3E0F8D] text-xs font-black uppercase tracking-wide">
                  Pelacak Shift RUTH
                </span>
                <span className="text-xs bg-white/20 px-2 py-0.5 rounded-md backdrop-blur-xs font-mono">
                  🟢 ≤5 Hari • 🟡 6 Hari • 🔴 7 Hari
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black mt-1.5 flex items-center space-x-2">
                <CalendarClock className="w-5 h-5 text-[#E4DA72]" />
                <span>Monitoring Penjadwalan Mingguan & Pelacak Shift Pengasuh</span>
              </h2>
              <p className="text-xs text-purple-100 mt-1 max-w-2xl leading-relaxed">
                Pelacak rotasi kerja pengasuh berbasis counter: Hijau (≤ 5 hari), Kuning (6 hari - shift ekstra jika pengasuh bersedia), Merah (7 hari berturut-turut).
              </p>
            </div>

            {/* Week navigation */}
            <div className="flex items-center space-x-2 bg-black/20 p-1.5 rounded-xl border border-white/20 shrink-0">
              <button
                onClick={() => setWeekOffset((prev) => prev - 1)}
                title="Minggu Sebelumnya"
                className="p-1.5 hover:bg-white/20 text-white rounded-lg transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-3 py-1 text-center">
                <div className="text-[10px] uppercase font-bold text-purple-200">Periode Audit</div>
                <div className="text-xs font-extrabold whitespace-nowrap font-mono">
                  {formatDate(weekStartStr)} - {formatDate(weekEndStr)}
                </div>
              </div>
              <button
                onClick={() => setWeekOffset((prev) => prev + 1)}
                title="Minggu Berikutnya"
                className="p-1.5 hover:bg-white/20 text-white rounded-lg transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {weekOffset !== 0 && (
                <button
                  onClick={() => setWeekOffset(0)}
                  className="text-[10px] font-bold px-2 py-1 bg-white/20 hover:bg-white/30 rounded-md transition-colors text-white"
                >
                  Minggu Ini
                </button>
              )}
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/15">
            <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/10">
              <div className="text-[11px] text-purple-200 font-medium">Bayi Belum Kehandle Hari Ini:</div>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className={`text-xl font-black ${selectedDayCoverage.unassignedCount > 0 ? 'text-[#E4DA72]' : 'text-emerald-300'}`}>
                  {selectedDayCoverage.unassignedCount} Bayi
                </span>
                <span className="text-[11px] text-purple-200">
                  (dari {activeBabies.length} bayi di yayasan)
                </span>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/10">
              <div className="text-[11px] text-purple-200 font-medium">Kekurangan Pengasuh Hari Ini:</div>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className={`text-xl font-black ${selectedDayCoverage.shortageCaregivers > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {selectedDayCoverage.shortageCaregivers} Pengasuh
                </span>
                <span className="text-[11px] text-purple-200">
                  {selectedDayCoverage.shortageCaregivers > 0 ? 'diperlukan segera' : 'kebutuhan tercukupi'}
                </span>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/10">
              <div className="text-[11px] text-purple-200 font-medium">Pelacak Hari Kerja Pengasuh:</div>
              <div className="flex items-center space-x-2 mt-1 flex-wrap gap-1">
                <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-200 border border-emerald-400/30">
                  🟢 {greenCaregivers.length} Normal (≤5 Hari)
                </span>
                <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-amber-500/30 text-amber-200 border border-amber-400/30">
                  🟡 {yellowCaregivers.length} 6 Hari
                </span>
                {redCaregivers.length > 0 && (
                  <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-rose-500/30 text-rose-200 border border-rose-400/30">
                    🔴 {redCaregivers.length} 7 Hari
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 7-Day Interactive Coverage Strip */}
        <div className="p-4 bg-purple-50/50 border-b border-purple-100">
          <div className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wider mb-2.5 flex items-center justify-between">
            <span>Pilih Hari Audit (Senin s/d Minggu):</span>
            <span className="text-[11px] font-normal text-gray-500">
              Klik hari untuk melihat bayi belum kehandle & jadwal
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {dailyCoverage.map((day, idx) => {
              const isSelected = selectedDayIndex === idx;
              const hasGaps = day.unassignedCount > 0;

              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() => setSelectedDayIndex(idx)}
                  className={`p-2.5 rounded-xl text-left transition-all border cursor-pointer ${
                    isSelected
                      ? 'bg-white border-[#3E0F8D] shadow-md ring-2 ring-[#3E0F8D]/20'
                      : 'bg-white/80 hover:bg-white border-gray-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-900">{day.dayName}</span>
                    <span className="text-[10px] font-mono text-gray-500">
                      {day.dateStr.slice(8)}/{day.dateStr.slice(5, 7)}
                    </span>
                  </div>

                  <div className="mt-2">
                    {hasGaps ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                          <span>{day.unassignedCount} Bayi Terlewat</span>
                        </span>
                        <div className="text-[10px] text-gray-500 font-medium leading-tight">
                          Kurang <strong className="text-rose-600">{day.shortageCaregivers}</strong> pengasuh
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                          <span>Lengkap</span>
                        </span>
                        <div className="text-[10px] text-gray-500 font-medium">
                          {day.shiftsCount} shift aktif
                        </div>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detailed Breakdown for Selected Day + Available Volunteers Box */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white">
          {/* Column Left: Status Bayi pada Hari Terpilih */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-gray-900 text-sm flex items-center space-x-2">
                  <Baby className="w-4 h-4 text-[#3E0F8D]" />
                  <span>
                    Audit Bayi: {selectedDayCoverage.dayName}, {formatDate(selectedDayCoverage.dateStr)}
                  </span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Pemeriksaan status bayi yang tinggal di yayasan pada tanggal ini.
                </p>
              </div>

              {canEdit && selectedDayCoverage.unassignedCount > 0 && (
                <button
                  onClick={() => openAddModal(selectedDayCoverage.dateStr)}
                  className="px-3 py-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center space-x-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Shift Hari Ini</span>
                </button>
              )}
            </div>

            {/* If there are unassigned babies */}
            {selectedDayCoverage.unassignedCount > 0 ? (
              <div className="p-4 bg-amber-50/80 rounded-xl border border-amber-200 space-y-3">
                <div className="flex items-start space-x-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold text-amber-900 text-xs">
                      Perhatian: {selectedDayCoverage.unassignedCount} Bayi Belum Memiliki Pengasuh Terjadwal!
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                      Sistem mendeteksi kekurangan minimal <strong>{selectedDayCoverage.shortageCaregivers} pengasuh</strong> untuk mengasuh bayi-bayi di bawah ini pada hari {selectedDayCoverage.dayName}:
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {selectedDayCoverage.unassignedBabies.map((b) => {
                    const cov = selectedDayCoverage.babyCoverageById?.[b.id];
                    const uncoveredText = cov?.uncoveredRanges?.length
                      ? cov.uncoveredRanges.join(' & ')
                      : '00:00 - 24:00';
                    return (
                      <div
                        key={b.id}
                        className="bg-white p-2.5 rounded-lg border border-amber-300/70 shadow-xs flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-pink-100 text-pink-700 flex items-center justify-center text-xs font-black shrink-0">
                            {b.nama.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-900 truncate">
                              {maskPHI(b.nama, isMaskedPHI)}
                            </div>
                            <div className="text-[10px] text-rose-700 font-semibold leading-snug">
                              Belum terhandle pada jam: {uncoveredText}
                            </div>
                            <div className="text-[10px] text-gray-500 truncate">
                              TTL: {maskPHI(b.tempat_tanggal_lahir || 'Data TTL belum ada', isMaskedPHI)}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded shrink-0">
                          Belum Kehandle
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center space-x-3 text-xs text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <strong className="block font-bold">Semua Bayi Telah Tercover!</strong>
                  <span>Seluruh {activeBabies.length} bayi yang tinggal di yayasan telah dialokasikan ke jadwal pengasuh untuk hari ini.</span>
                </div>
              </div>
            )}

            {/* List of babies already assigned on this day */}
            {selectedDayCoverage.assignedBabies.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-gray-700 block">
                  Bayi yang Sudah Terjadwal ({selectedDayCoverage.assignedBabies.length} Bayi):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDayCoverage.assignedBabies.map((b) => (
                    <span
                      key={b.id}
                      className="text-[11px] bg-purple-50 text-[#3E0F8D] font-medium px-2.5 py-1 rounded-lg border border-purple-200 flex items-center space-x-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>{maskPHI(b.nama, isMaskedPHI)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Column Right: Caregiver Work Days Quota Box (Maks. 5 Hari Kerja / Minggu, Wajib 2 Hari Libur) */}
          <div className="lg:col-span-5 bg-purple-50/60 p-4 rounded-xl border border-purple-200 space-y-3 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-extrabold text-[#3E0F8D] text-xs flex items-center space-x-1.5 uppercase tracking-wide">
                  <Users className="w-4 h-4 text-[#3E0F8D]" />
                  <span>Pelacak Hari Kerja Pengasuh Minggu Ini</span>
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-[#3E0F8D] text-[#E4DA72] rounded-full">
                  Pelacak Rotasi Shift
                </span>
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed">
                Pelacak rotasi kerja pengasuh (counter): status tetap <strong>Hijau</strong> jika ≤ 5 hari, <strong>Kuning</strong> bila 6 hari (jika pengasuh ingin clock in 6 hari), dan <strong>Merah</strong> saat 7 hari.
              </p>

              {/* List of Caregivers with Work Day Status */}
              <div className="mt-3 space-y-2">
                {caregiverWorkStats.map(({ caregiver, workDaysCount, remainingDays, trackerLevel, totalHours, workDates, offDates }) => (
                  <div
                    key={caregiver.id}
                    className={`p-3 rounded-xl border transition-all ${
                      trackerLevel === 'red'
                        ? 'bg-rose-50/70 border-rose-300 shadow-xs'
                        : trackerLevel === 'yellow'
                        ? 'bg-amber-50/70 border-amber-300 shadow-xs'
                        : 'bg-emerald-50/30 border-emerald-200/80 shadow-xs hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0 pr-2">
                        <div className="flex items-center space-x-1.5">
                          <h4 className="text-xs font-bold text-gray-900 leading-tight truncate">
                            {maskPHI(caregiver.nama, isMaskedPHI)}
                          </h4>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-gray-100 text-gray-700 shrink-0 font-medium">
                            {caregiver.tipe || 'Pengasuh'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {trackerLevel === 'red' ? (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                              🔴 7 Hari Kerja (Merah • Penuh 7 Hari)
                            </span>
                          ) : trackerLevel === 'yellow' ? (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                              🟡 6 Hari Kerja (Kuning • Shift Ekstra 6 Hari)
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                              🟢 {workDaysCount} Hari Kerja (Hijau • Normal Aman)
                            </span>
                          )}
                        </div>

                        {/* Off Days / Work Days Detail */}
                        <div className="mt-1.5 text-[10px]">
                          {trackerLevel === 'red' ? (
                            <span className="text-rose-700 font-semibold">
                              Bertugas penuh 7 hari minggu ini tanpa hari libur.
                            </span>
                          ) : trackerLevel === 'yellow' ? (
                            <span className="text-amber-800 font-semibold">
                              Clock in 6 hari (Libur: {offDates.map(o => o.dayName).join(', ') || '-'})
                            </span>
                          ) : (
                            <span className="text-gray-500">
                              Hari Libur Tersisa: {offDates.map(o => o.dayName).join(', ')} ({offDates.length} hari)
                            </span>
                          )}
                        </div>
                      </div>

                      {canEdit && (
                        <div className="shrink-0">
                          <button
                            type="button"
                            onClick={() => openAddModal(selectedDayCoverage.dateStr, caregiver.nama)}
                            className="px-2.5 py-1 bg-purple-100 hover:bg-[#3E0F8D] hover:text-white text-[#3E0F8D] rounded-lg text-[11px] font-bold transition-all shrink-0 cursor-pointer shadow-xs"
                          >
                            + Tugaskan
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Work Days Progress Bar (7-Day Counter) */}
                    <div className="mt-2 pt-2 border-t border-gray-100">
                      <div className="flex items-center justify-between text-[10px] text-gray-600 mb-1">
                        <span>
                          Pelacak Shift Minggu Ini: <strong>{workDaysCount}</strong> / 7 Hari
                        </span>
                        <span className={`font-bold ${
                          trackerLevel === 'red'
                            ? 'text-rose-600'
                            : trackerLevel === 'yellow'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}>
                          {trackerLevel === 'red'
                            ? '🔴 Merah (7 Hari)'
                            : trackerLevel === 'yellow'
                            ? '🟡 Kuning (6 Hari)'
                            : `🟢 Hijau (Sisa: ${remainingDays} hari)`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-gray-200/80 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            trackerLevel === 'red'
                              ? 'bg-rose-500'
                              : trackerLevel === 'yellow'
                              ? 'bg-amber-400'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, (workDaysCount / 7) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Yellow and Red Caregivers Notice */}
              {(yellowCaregivers.length > 0 || redCaregivers.length > 0) && (
                <div className="mt-3 pt-3 border-t border-purple-200/60 space-y-1.5">
                  {yellowCaregivers.length > 0 && (
                    <div>
                      <span className="text-[11px] font-bold text-amber-900 block mb-0.5">
                        Pengasuh Clock In 6 Hari (Status Kuning):
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {yellowCaregivers.map(({ caregiver, offDates }) => (
                          <span
                            key={caregiver.id}
                            className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-medium"
                          >
                            {maskPHI(caregiver.nama, isMaskedPHI)} (6 Hari • Libur: {offDates.map(o => o.dayName).join(', ')})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {redCaregivers.length > 0 && (
                    <div>
                      <span className="text-[11px] font-bold text-rose-900 block mb-0.5">
                        Pengasuh Bertugas 7 Hari Penuh (Status Merah):
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {redCaregivers.map(({ caregiver }) => (
                          <span
                            key={caregiver.id}
                            className="text-[10px] px-2 py-0.5 rounded bg-rose-50 text-rose-900 border border-rose-200 font-medium"
                          >
                            {maskPHI(caregiver.nama, isMaskedPHI)} (7 Hari Penuh)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="text-[10px] text-gray-500 bg-white/70 p-2 rounded-lg border border-purple-100">
              💡 <strong>Pelacak Shift RUTH:</strong> Berfungsi sebagai counter/pelacak rotasi. Hijau (≤ 5 hari), Kuning (6 hari jika pengasuh ingin clock in 6 hari), dan Merah (7 hari). Pengasuh tetap dapat dijadwalkan sesuai kesediaan.
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SHIFT SCHEDULE LIST & CONTROLS                                            */}
      {/* ========================================================================= */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Daftar Jadwal Shift Pengasuh</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {filteredData.length} Jadwal
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Roster Jadwal Shift Operasional Yayasan RUTH (Tersedia 11 Pilihan Shift Pengasuhan • Auto-hapus otomatis setelah 1 bulan).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            <button
              type="button"
              onClick={() =>
                void handleDownloadWeekPdf(
                  currentWeekShifts,
                  weekStartStr,
                  weekEndStr
                )
              }
              disabled={currentWeekShifts.length === 0}
              title={`Unduh jadwal minggu ${formatDate(weekStartStr)} - ${formatDate(weekEndStr)} (PDF)`}
              className="flex items-center justify-center space-x-1.5 bg-purple-50 hover:bg-purple-100 disabled:opacity-50 disabled:cursor-not-allowed text-[#3E0F8D] border border-purple-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Minggu Ini (PDF)</span>
            </button>
            {canEdit && (
              <button
                id="btn-add-jadwal"
                onClick={() => openAddModal()}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all cursor-pointer w-full sm:w-auto"
              >
                <Plus className="w-4 h-4 text-[#E4DA72]" />
                <span>Buat Jadwal Shift</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Date Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-jadwal-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama pengasuh, jam shift, nama bayi..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Jadwal Shift"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="TANGGAL SHIFT">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-gray-600">
                    Pilih Tanggal Spesifik
                  </label>
                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className={`w-full py-2 px-3 bg-gray-50 hover:bg-gray-100/80 focus:bg-white border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#9564DD] transition-all cursor-pointer ${
                      filterDate ? 'border-purple-300 font-bold text-[#3E0F8D] bg-purple-50/40' : 'border-gray-200 text-gray-700'
                    }`}
                  />
                </div>
              </FilterColumn>

              <FilterColumn title="STATUS SHIFT">
                <FilterSelect
                  label="Status Kehadiran"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={[
                    { label: 'Semua Status', value: 'ALL' },
                    { label: 'Hadir', value: 'Hadir' },
                    { label: 'Tukar Shift', value: 'Tukar Shift' },
                    { label: 'Izin', value: 'Izin' },
                    { label: 'Cuti', value: 'Cuti' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Tanggal Terdekat', value: 'date_asc' },
                    { label: 'Tanggal Terjauh', value: 'date_desc' },
                    { label: 'Nama Pengasuh (A - Z)', value: 'name_asc' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Grid of Shift Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredData.map((j) => (
          <div
            key={j.id}
            id={`jadwal-card-${j.id}`}
            className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] font-extrabold flex items-center justify-center text-sm border border-purple-200 shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-gray-900 text-sm sm:text-base leading-tight truncate">
                      {maskPHI(j.nama_pengasuh || j.pengasuh || 'Pengasuh', isMaskedPHI)}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadge(j.status)}`}>
                        {j.status || 'Hadir'}
                      </span>
                      <span className="text-[11px] font-semibold text-[#9564DD] bg-purple-50 px-2 py-0.5 rounded border border-purple-200 font-mono">
                        {j.shift_jam_manual || j.jam_shift || j.shift || '00:00 - 09:00'}
                      </span>
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center space-x-1 shrink-0 self-end sm:self-start">
                    <button
                      id={`edit-jadwal-${j.id}`}
                      onClick={() => openEditModal(j)}
                      title="Edit Jadwal Shift"
                      className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      id={`archive-jadwal-${j.id}`}
                      onClick={() => setArchiveTarget({ id: j.id, nama: `${j.nama_pengasuh || j.pengasuh} (${j.tanggal})` })}
                      title="Arsipkan Jadwal"
                      className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    {canDelete && (
                      <button
                        id={`delete-jadwal-${j.id}`}
                        onClick={() => setDeleteTarget({ id: j.id, nama: `${j.nama_pengasuh || j.pengasuh} (${j.tanggal})` })}
                        title="Hapus Permanen Jadwal (Admin RUTH Only)"
                        className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Date & Shift Info */}
              <div className="mt-4 space-y-2 text-xs text-gray-600 border-t border-gray-100 pt-3">
                <div className="flex items-center space-x-2">
                  <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="text-gray-500">Tanggal:</span>
                  <span className="text-gray-900 font-bold">{formatDate(j.tanggal)}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Clock className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                  <span className="text-gray-500">Waktu & Durasi:</span>
                  <span className="text-purple-800 font-extrabold font-mono">
                    {j.shift_jam_manual || j.jam_shift || j.shift || '00:00 - 09:00'} ({calculateShiftDurationHours(j.shift_jam_manual || j.jam_shift || j.shift, j.durasi_jam)} Jam)
                  </span>
                </div>
              </div>

              {/* Bayi Yang Diasuh */}
              <div className="mt-3 p-3 bg-purple-50/60 rounded-xl border border-purple-100 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#3E0F8D]">
                  <span className="flex items-center space-x-1">
                    <Baby className="w-3.5 h-3.5" />
                    <span>Bayi Asuhan Hari Ini:</span>
                  </span>
                  <span className="text-[10px] text-gray-500">
                    Maks. 3 Bayi
                  </span>
                </div>

                <div className="space-y-1 pt-1">
                  {j.bayi_1 && (
                    <div className="text-xs bg-white px-2.5 py-1 rounded-md border border-purple-200/80 font-medium text-gray-900 flex items-center justify-between">
                      <span>Bayi 1: {maskPHI(j.bayi_1, isMaskedPHI)}</span>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    </div>
                  )}
                  {j.bayi_2 && (
                    <div className="text-xs bg-white px-2.5 py-1 rounded-md border border-purple-200/80 font-medium text-gray-900 flex items-center justify-between">
                      <span>Bayi 2: {maskPHI(j.bayi_2, isMaskedPHI)}</span>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    </div>
                  )}
                  {j.bayi_3 && (
                    <div className="text-xs bg-white px-2.5 py-1 rounded-md border border-purple-200/80 font-medium text-gray-900 flex items-center justify-between">
                      <span>Bayi 3: {maskPHI(j.bayi_3, isMaskedPHI)}</span>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    </div>
                  )}
                  {!j.bayi_1 && !j.bayi_2 && !j.bayi_3 && (
                    <div className="text-[11px] text-amber-700 italic bg-amber-50 p-1.5 rounded border border-amber-200">
                      Belum ada bayi yang dialokasikan ke shift ini.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3 text-xs text-gray-500 bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                <span className="font-semibold text-gray-700">Catatan:</span> {maskPHI(j.catatan && j.catatan.trim() ? j.catatan : '-', isMaskedPHI)}
              </div>
            </div>

            {/* Card Footer */}
            <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
              <span className="text-gray-400 text-[10px]">ID: {j.id}</span>
              <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full font-semibold">Shift Terjadwal</span>
            </div>
          </div>
        ))}
      </div>

      {filteredData.length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
          <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-bold text-gray-700">Tidak ada jadwal shift yang cocok</p>
          <p className="text-xs text-gray-500 mt-1">Gunakan tombol "Buat Jadwal Shift" di atas untuk menambahkan jadwal.</p>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL INPUT / EDIT JADWAL SHIFT (3-HOUR SYSTEM)                           */}
      {/* ========================================================================= */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-black text-[#3E0F8D]">
                  {editingItem ? 'Edit Jadwal Shift Pengasuh' : 'Buat Jadwal Shift Baru RUTH'}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Tersedia 11 opsi shift operasional pengasuhan yayasan.
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 mt-4 text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-bold flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}
              {/* Tanggal & Kehadiran */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tanggal Shift *</label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal}
                    onChange={(e) => setFormData({ ...formData, tanggal: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                  <span className="text-[10px] text-gray-400 block mt-0.5">
                    Alokasi bayi dievaluasi per hari (00:00)
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status Kehadiran *</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Hadir">Hadir</option>
                    <option value="Tukar Shift">Tukar Shift</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                  </select>
                </div>
              </div>

              {/* Pengasuh Picker with Training, Total Hours & Quota Indicators */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">Pilih Pengasuh Bertugas *</label>
                <select
                  required
                  value={formData.nama_pengasuh}
                  onChange={(e) => setFormData({ ...formData, nama_pengasuh: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                >
                  <option value="">
                    {pengasuhList.length === 0
                      ? '-- Belum ada data pengasuh (Tambahkan di tab Data Pengasuh) --'
                      : '-- Pilih Pengasuh --'}
                  </option>
                  {pengasuhList.map((p) => {
                    const pCheck = computeCaregiverWeeklyWorkDays(p.nama, formData.tanggal, data || [], editingItem?.id);
                    const icon = pCheck.trackerLevel === 'green' ? '🟢' : pCheck.trackerLevel === 'yellow' ? '🟡' : '🔴';
                    const levelText = pCheck.trackerLevel === 'green' ? 'Hijau' : pCheck.trackerLevel === 'yellow' ? 'Kuning (6 Hari)' : 'Merah (7 Hari)';
                    return (
                      <option key={p.id} value={p.nama}>
                        {p.nama} ({p.tipe || 'Tetap'} • {pCheck.workDaysCount} Hari [{icon} {levelText}])
                      </option>
                    );
                  })}
                </select>

                {/* Live Total Hours Summary for Selected Pengasuh */}
                {formData.nama_pengasuh && (
                  <div className="mt-2 p-2.5 bg-emerald-50/80 border border-emerald-200 rounded-xl text-[11px] flex items-center justify-between">
                    <div>
                      <span className="font-bold text-emerald-900 block">
                        Akumulasi Jam Mengasuh Bayi ({formData.nama_pengasuh}):
                      </span>
                      <span className="text-emerald-800">
                        Saat ini: <strong>{selectedPengasuhHours.totalHours} Jam</strong> + Shift ini (<strong>{Number(formData.durasi_jam || 0)} Jam</strong>)
                      </span>
                    </div>
                    <span className="font-black text-emerald-900 bg-white px-2.5 py-1 rounded-lg border border-emerald-300 font-mono shrink-0">
                      Total: {Number((selectedPengasuhHours.totalHours + Number(formData.durasi_jam || 0)).toFixed(1))} Jam
                    </span>
                  </div>
                )}

                {/* Live Shift Counter & Status Indicator in Modal (Green <=5, Yellow 6, Red 7) */}
                {formData.nama_pengasuh && modalWorkDaysCheck && (
                  <div className={`mt-2 p-2.5 rounded-xl border text-[11px] ${
                    modalWorkDaysCheck.trackerLevel === 'red'
                      ? 'bg-rose-50 border-rose-300 text-rose-950'
                      : modalWorkDaysCheck.trackerLevel === 'yellow'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  }`}>
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center space-x-1">
                        <CalendarClock className={`w-3.5 h-3.5 ${
                          modalWorkDaysCheck.trackerLevel === 'red'
                            ? 'text-rose-600'
                            : modalWorkDaysCheck.trackerLevel === 'yellow'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`} />
                        <span>Pelacak Rotasi Shift ({formatDate(modalWorkDaysCheck.weekStartStr)} - {formatDate(modalWorkDaysCheck.weekEndStr)}):</span>
                      </span>
                      <span className={`font-mono px-2 py-0.5 rounded text-[10px] font-extrabold ${
                        modalWorkDaysCheck.trackerLevel === 'red'
                          ? 'bg-rose-200 text-rose-900 border border-rose-300'
                          : modalWorkDaysCheck.trackerLevel === 'yellow'
                          ? 'bg-amber-200 text-amber-900 border border-amber-300'
                          : 'bg-emerald-200 text-emerald-900 border border-emerald-300'
                      }`}>
                        {modalWorkDaysCheck.trackerLevel === 'green' && `🟢 ${modalWorkDaysCheck.workDaysCount} Hari (Hijau - Aman)`}
                        {modalWorkDaysCheck.trackerLevel === 'yellow' && `🟡 ${modalWorkDaysCheck.workDaysCount} Hari (Kuning - 6 Hari)`}
                        {modalWorkDaysCheck.trackerLevel === 'red' && `🔴 ${modalWorkDaysCheck.workDaysCount} Hari (Merah - 7 Hari)`}
                      </span>
                    </div>

                    <div className="mt-1 text-gray-700 space-y-0.5">
                      <p>
                        Hari kerja terjadwal: <strong>{modalWorkDaysCheck.workDates.length > 0 ? modalWorkDaysCheck.workDates.map(d => formatDate(d)).join(', ') : 'Belum ada jadwal'}</strong>.
                      </p>
                      {modalWorkDaysCheck.trackerLevel === 'yellow' && (
                        <p className="text-amber-800 font-semibold">
                          🟡 Pengasuh mengambil 6 hari kerja. Penjadwalan shift tetap diizinkan.
                        </p>
                      )}
                      {modalWorkDaysCheck.trackerLevel === 'red' && (
                        <p className="text-rose-700 font-semibold">
                          🔴 Pengasuh telah mengambil 7 hari penuh minggu ini. Harap perhatikan kesehatan pengasuh.
                        </p>
                      )}
                      {modalWorkDaysCheck.offDates.length > 0 && (
                        <p className="text-gray-500">
                          Hari libur tersisa ({modalWorkDaysCheck.offDaysCount} hari): {modalWorkDaysCheck.offDates.map(o => o.dayName).join(', ')}.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Preset Shift Selection Buttons */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-gray-700">
                    Pilih Jam Shift Roster *
                  </label>
                  <span className="text-[10px] text-purple-700 font-bold bg-purple-50 px-2 py-0.5 rounded">
                    11 Pilihan Shift
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {RUTH_SHIFTS.map((sh) => {
                    const isSelected = formData.shift_jam_manual === sh.time;
                    const shHours = calculateShiftDurationHours(sh.time);
                    return (
                      <button
                        key={sh.time}
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            shift_jam_manual: sh.time,
                            durasi_jam: shHours,
                          })
                        }
                        className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#3E0F8D] text-white border-[#3E0F8D] shadow-xs ring-2 ring-[#3E0F8D]/30'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="font-extrabold text-xs font-mono">{sh.time}</div>
                        <div className={`text-[10px] ${isSelected ? 'text-purple-200' : 'text-gray-400'}`}>
                          {shHours} Jam
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Manual Input field fallback & Inputable Duration Hours */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-[10px] text-gray-500 block mb-1">
                      Konfirmasi Waktu Jam Shift:
                    </span>
                    <input
                      type="text"
                      required
                      value={formData.shift_jam_manual}
                      onChange={(e) => {
                        const newVal = e.target.value;
                        setFormData({
                          ...formData,
                          shift_jam_manual: newVal,
                          durasi_jam: calculateShiftDurationHours(newVal),
                        });
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none font-bold text-[#3E0F8D] font-mono"
                    />
                  </div>

                  <div>
                    <span className="text-[10px] text-gray-500 block mb-1">
                      Durasi Jam Mengasuh Shift Ini (Jam) *:
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="24"
                      required
                      value={formData.durasi_jam}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setFormData({
                          ...formData,
                          durasi_jam: isNaN(val) ? 0 : val,
                        });
                      }}
                      className="w-full px-3 py-2 border border-purple-300 bg-purple-50/40 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none font-black text-[#3E0F8D] font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Bayi Dropdowns (Bayi 1, Bayi 2, Bayi 3) - Available across all shift hours */}
              <div className="bg-purple-50/70 p-4 rounded-xl border border-purple-200 space-y-3">
                <div>
                  <h4 className="font-extrabold text-[#3E0F8D] uppercase tracking-wide text-[11px]">
                    Penugasan Bayi (Maksimal 3 Bayi per Pengasuh)
                  </h4>
                  <p className="text-[11px] text-gray-600 mt-0.5">
                    Bayi dapat dipilih kembali pada jam shift lainnya di hari yang sama hingga penuh 24 jam (00:00 - 24:00).
                  </p>
                </div>

                {/* Bayi 1 Dropdown */}
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Pilih Bayi 1</label>
                  <select
                    value={formData.bayi_1}
                    onChange={(e) => setFormData({ ...formData, bayi_1: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="">-- Tidak ada / Kosongkan --</option>
                    {activeBabies.map((b) => {
                      const isSelectedInB2 = formData.bayi_2 === b.nama;
                      const isSelectedInB3 = formData.bayi_3 === b.nama;
                      const isDisabled = isSelectedInB2 || isSelectedInB3;
                      const cov = modalBabyCoverageByName[b.nama];
                      const statusLabel = isDisabled
                        ? '(Sudah dipilih di slot lain)'
                        : !cov?.hasAnyShift
                        ? '(Belum ada jadwal hari ini • Kosong: 00:00 - 24:00)'
                        : !cov.isFullyCovered24h
                        ? `(Belum terhandle jam: ${cov.uncoveredRanges.join(' & ')})`
                        : '(Sudah tercover 24 jam hari ini)';

                      return (
                        <option
                          key={b.id}
                          value={b.nama}
                          disabled={isDisabled}
                        >
                          {b.nama} {statusLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Bayi 2 Dropdown */}
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Pilih Bayi 2</label>
                  <select
                    value={formData.bayi_2}
                    onChange={(e) => setFormData({ ...formData, bayi_2: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="">-- Tidak ada / Kosongkan --</option>
                    {activeBabies.map((b) => {
                      const isSelectedInB1 = formData.bayi_1 === b.nama;
                      const isSelectedInB3 = formData.bayi_3 === b.nama;
                      const isDisabled = isSelectedInB1 || isSelectedInB3;
                      const cov = modalBabyCoverageByName[b.nama];
                      const statusLabel = isDisabled
                        ? '(Sudah dipilih di slot lain)'
                        : !cov?.hasAnyShift
                        ? '(Belum ada jadwal hari ini • Kosong: 00:00 - 24:00)'
                        : !cov.isFullyCovered24h
                        ? `(Belum terhandle jam: ${cov.uncoveredRanges.join(' & ')})`
                        : '(Sudah tercover 24 jam hari ini)';

                      return (
                        <option
                          key={b.id}
                          value={b.nama}
                          disabled={isDisabled}
                        >
                          {b.nama} {statusLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Bayi 3 Dropdown */}
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Pilih Bayi 3</label>
                  <select
                    value={formData.bayi_3}
                    onChange={(e) => setFormData({ ...formData, bayi_3: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="">-- Tidak ada / Kosongkan --</option>
                    {activeBabies.map((b) => {
                      const isSelectedInB1 = formData.bayi_1 === b.nama;
                      const isSelectedInB2 = formData.bayi_2 === b.nama;
                      const isDisabled = isSelectedInB1 || isSelectedInB2;
                      const cov = modalBabyCoverageByName[b.nama];
                      const statusLabel = isDisabled
                        ? '(Sudah dipilih di slot lain)'
                        : !cov?.hasAnyShift
                        ? '(Belum ada jadwal hari ini • Kosong: 00:00 - 24:00)'
                        : !cov.isFullyCovered24h
                        ? `(Belum terhandle jam: ${cov.uncoveredRanges.join(' & ')})`
                        : '(Sudah tercover 24 jam hari ini)';

                      return (
                        <option
                          key={b.id}
                          value={b.nama}
                          disabled={isDisabled}
                        >
                          {b.nama} {statusLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Catatan Shift */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">Catatan Khusus Shift</label>
                <textarea
                  rows={2}
                  value={formData.catatan}
                  onChange={(e) => setFormData({ ...formData, catatan: e.target.value })}
                  placeholder="Contoh: Jadwal mandi pagi, jadwal minum susu hypoallergenic, dll."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all flex items-center space-x-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white cursor-pointer"
                >
                  <span>{editingItem ? 'Simpan Perubahan' : 'Jadwalkan Shift'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Modal */}
      {archiveTarget && (
        <ArchiveConfirmModal
          isOpen={true}
          title="Arsipkan Jadwal Shift"
          itemName={archiveTarget.nama}
          module="RUTH"
          category="Jadwal Pengasuh"
          onClose={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }}
        />
      )}

      {/* Delete Permanent Confirmation Modal (Admin RUTH Only) */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={true}
          title="Hapus Permanen Jadwal Pengasuh"
          itemName={deleteTarget.nama}
          module="RUTH"
          category="Jadwal Pengasuh"
          onClose={() => setDeleteTarget(null)}
          onConfirm={async (reason) => {
            if (onPermanentDelete) {
              setIsDeletingPermanent(true);
              try {
                await onPermanentDelete(deleteTarget.id, reason);
              } finally {
                setIsDeletingPermanent(false);
                setDeleteTarget(null);
              }
            }
          }}
          isLoading={isDeletingPermanent}
        />
      )}
    </div>
  );
};
