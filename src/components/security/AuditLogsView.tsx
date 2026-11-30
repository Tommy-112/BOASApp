import React, { useState, useMemo } from 'react';
import { 
  History, 
  Search, 
  Download, 
  ShieldCheck, 
  Clock, 
  User, 
  FileText, 
  Filter, 
  Eye, 
  PlusCircle, 
  Edit2, 
  Trash2, 
  Database, 
  Calendar, 
  CalendarDays, 
  FileCode, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Sparkles, 
  Layers, 
  ArrowRight,
  Folder,
  FolderOpen,
  ArrowLeft,
  ChevronRight,
  FileDown
} from 'lucide-react';
import { AppMode, AuditLog, UserAccount } from '../../types';
import { exportAuditLogsToPdf } from '../../utils/auditPdfExport';
import { logExportAudit } from '../../utils/authFetch';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface AuditLogsViewProps {
  logs: AuditLog[];
  currentUser?: UserAccount;
  appMode?: AppMode;
  showToast?: (text: string, type?: 'success' | 'error') => void;
  onBulkDelete?: (ids: string[]) => Promise<void>;
}

const MONTH_NAMES_ID: { [key: string]: string } = {
  '01': 'Januari',
  '02': 'Februari',
  '03': 'Maret',
  '04': 'April',
  '05': 'Mei',
  '06': 'Juni',
  '07': 'Juli',
  '08': 'Agustus',
  '09': 'September',
  '10': 'Oktober',
  '11': 'November',
  '12': 'Desember',
};

function formatMonthLabel(ym: string): string {
  if (!ym || ym.length < 7) return ym;
  const [year, month] = ym.split('-');
  const monthName = MONTH_NAMES_ID[month] || month;
  return `${monthName} ${year}`;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  logs,
  currentUser,
  appMode = 'BOAS',
  showToast,
  onBulkDelete,
}) => {
  // Folder Navigation State (null = folder grid view, or string ym like '2026-10')
  const [selectedFolderMonth, setSelectedFolderMonth] = useState<string | null>(null);

  // Bulk Selection states
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Table search & filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAction, setFilterAction] = useState<string>('ALL');
  const [filterMonth, setFilterMonth] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'actor_asc'>('newest');

  // Export Modal states
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'json'>('pdf');
  const [exportHeaderModule, setExportHeaderModule] = useState<AppMode>(appMode);
  const [rangeType, setRangeType] = useState<'monthly' | 'custom' | 'all'>('monthly');

  React.useEffect(() => {
    setExportHeaderModule(appMode);
  }, [appMode]);

  // Current year-month as default (e.g. '2026-10')
  const currentYM = new Date().toISOString().slice(0, 7);
  const [selectedExportMonth, setSelectedExportMonth] = useState<string>(currentYM);

  // Custom date range defaults
  const todayStr = new Date().toISOString().split('T')[0];
  const firstDayOfMonthStr = `${currentYM}-01`;
  const [customStartDate, setCustomStartDate] = useState<string>(firstDayOfMonthStr);
  const [customEndDate, setCustomEndDate] = useState<string>(todayStr);

  // Audit action options for export checkboxes
  const AUDIT_ACTION_OPTIONS = useMemo(() => [
    { id: 'CREATE', label: 'CREATE (Input Data Baru)', desc: 'Penambahan klien, jadwal, staf' },
    { id: 'UPDATE', label: 'UPDATE (Modifikasi & Edit Data)', desc: 'Perubahan status, edit jadwal, reset password' },
    { id: 'DELETE', label: 'DELETE (Penghapusan Data)', desc: 'Penghapusan berkas, jadwal, akun staf' },
    { id: 'EXPORT', label: 'EXPORT (Ekspor PDF / CSV / JSON)', desc: 'Unduhan laporan PDF, CSV, dan backup JSON' },
    { id: 'LOGIN', label: 'LOGIN (Akses Masuk Sistem)', desc: 'Riwayat otentikasi pengguna ke sistem' },
    { id: 'BACKUP', label: 'BACKUP & RESTORE Database', desc: 'Pembuatan cadangan terenkripsi, pemulihan & cek integritas' },
  ], []);

  const [selectedExportActions, setSelectedExportActions] = useState<string[]>([
    'CREATE',
    'UPDATE',
    'DELETE',
    'EXPORT',
    'LOGIN',
    'BACKUP',
  ]);

  const toggleExportAction = (actionId: string) => {
    setSelectedExportActions((prev) =>
      prev.includes(actionId)
        ? prev.filter((a) => a !== actionId)
        : [...prev, actionId]
    );
  };

  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Extract distinct available months from logs
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    // Always include current month
    monthSet.add(currentYM);
    (logs || []).forEach((log) => {
      if (log?.timestamp && log.timestamp.length >= 7) {
        const ym = log.timestamp.slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym)) {
          monthSet.add(ym);
        }
      }
    });
    // Sort descending (latest month first)
    return Array.from(monthSet).sort().reverse();
  }, [logs, currentYM]);

  // Summaries per month for automatic folder system
  const monthlyFolderSummaries = useMemo(() => {
    return availableMonths.map((ym) => {
      const monthLogs = (logs || []).filter((log) => log?.timestamp && log.timestamp.slice(0, 7) === ym);
      const creates = monthLogs.filter((l) => (l.action || l.action_type || '').toUpperCase() === 'CREATE').length;
      const updates = monthLogs.filter((l) => (l.action || l.action_type || '').toUpperCase() === 'UPDATE').length;
      const deletes = monthLogs.filter((l) => (l.action || l.action_type || '').toUpperCase() === 'DELETE').length;
      const exports = monthLogs.filter((l) => (l.action || l.action_type || '').toUpperCase() === 'EXPORT').length;
      const logins = monthLogs.filter((l) => (l.action || l.action_type || '').toUpperCase() === 'LOGIN').length;
      const backups = monthLogs.filter((l) => {
        const act = (l.action || l.action_type || '').toUpperCase();
        return act.includes('BACKUP') || act.includes('RESTORE') || act === 'SECURITY_CHECK';
      }).length;
      const latestEntry = monthLogs[0];
      return {
        monthKey: ym,
        label: formatMonthLabel(ym),
        totalLogs: monthLogs.length,
        creates,
        updates,
        deletes,
        exports,
        logins,
        backups,
        latestEntry,
      };
    });
  }, [availableMonths, logs]);

  // Filtered monthly folder summaries for folder grid
  const filteredFolderSummaries = useMemo(() => {
    return monthlyFolderSummaries.filter((f) => {
      if (filterMonth !== 'ALL' && f.monthKey !== filterMonth) return false;
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      const matchLabel = f.label.toLowerCase().includes(term);
      const matchYm = f.monthKey.includes(term);
      const hasMatchingLog = (logs || []).some(
        (l) =>
          l.timestamp?.slice(0, 7) === f.monthKey &&
          ((l.actor_name || '').toLowerCase().includes(term) ||
           (l.details || '').toLowerCase().includes(term) ||
           (l.entity || l.entity_type || '').toLowerCase().includes(term))
      );
      return matchLabel || matchYm || hasMatchingLog;
    });
  }, [monthlyFolderSummaries, filterMonth, searchTerm, logs]);

  // Filtered logs for in-page table viewing (inside selected folder or filtered)
  const filteredLogs = useMemo(() => {
    const targetMonth = selectedFolderMonth || (filterMonth !== 'ALL' ? filterMonth : null);

    return (logs || []).filter((log) => {
      if (!log) return false;
      const term = (searchTerm || '').toLowerCase();
      const entity = (log.entity || log.entity_type || '').toLowerCase();
      const action = (log.action || log.action_type || '').toUpperCase();
      const actor = (log.actor_name || '').toLowerCase();
      const details = (log.details || '').toLowerCase();

      const matchesSearch =
        actor.includes(term) ||
        entity.includes(term) ||
        details.includes(term);

      const matchesAction =
        filterAction === 'ALL' ||
        (filterAction === 'BACKUP'
          ? action.includes('BACKUP') || action.includes('RESTORE') || action === 'SECURITY_CHECK'
          : action === filterAction.toUpperCase());

      let matchesMonth = true;
      if (targetMonth && log.timestamp) {
        matchesMonth = log.timestamp.slice(0, 7) === targetMonth;
      }

      return matchesSearch && matchesAction && matchesMonth;
    }).sort((a, b) => {
      if (sortBy === 'newest') return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      if (sortBy === 'oldest') return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      if (sortBy === 'actor_asc') return (a.actor_name || '').localeCompare(b.actor_name || '');
      return 0;
    });
  }, [logs, selectedFolderMonth, filterMonth, searchTerm, filterAction, sortBy]);

  // Filter parity items
  const activeFiltersCount = [
    filterAction !== 'ALL',
    filterMonth !== 'ALL',
    sortBy !== 'newest',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterAction('ALL');
    setFilterMonth('ALL');
    setSortBy('newest');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterAction !== 'ALL') {
    activeFilterChips.push({
      key: 'action',
      label: `Aksi: ${filterAction}`,
      onRemove: () => setFilterAction('ALL'),
    });
  }
  if (filterMonth !== 'ALL') {
    activeFilterChips.push({
      key: 'month',
      label: `Bulan: ${formatMonthLabel(filterMonth)}`,
      onRemove: () => {
        setFilterMonth('ALL');
        setSelectedFolderMonth(null);
      },
    });
  }
  if (sortBy !== 'newest') {
    activeFilterChips.push({
      key: 'sort',
      label: 'Urutan Kustom',
      onRemove: () => setSortBy('newest'),
    });
  }

  // Logs matching current export settings in the modal
  const exportCandidateLogs = useMemo(() => {
    return (logs || []).filter((log) => {
      if (!log) return false;
      const logDate = new Date(log.timestamp);
      if (isNaN(logDate.getTime())) return false;

      // 1. Time range check
      if (rangeType === 'monthly') {
        const logMonth = log.timestamp.slice(0, 7);
        if (logMonth !== selectedExportMonth) return false;
      } else if (rangeType === 'custom') {
        if (customStartDate) {
          const start = new Date(customStartDate + 'T00:00:00');
          if (logDate < start) return false;
        }
        if (customEndDate) {
          const end = new Date(customEndDate + 'T23:59:59');
          if (logDate > end) return false;
        }
      }

      // 2. Action filter check using selected checkboxes
      const act = (log.action || log.action_type || '').toUpperCase();
      const matchesAction = selectedExportActions.some((allowed) => {
        if (allowed === 'VIEW') return act === 'VIEW' || act === 'READ';
        if (allowed === 'BACKUP') return act.includes('BACKUP') || act.includes('RESTORE') || act === 'SECURITY_CHECK';
        return act === allowed;
      });
      if (!matchesAction) return false;

      return true;
    });
  }, [logs, rangeType, selectedExportMonth, customStartDate, customEndDate, selectedExportActions]);

  // Formatted period label for export
  const exportPeriodLabel = useMemo(() => {
    if (rangeType === 'monthly') {
      return `Bulan ${formatMonthLabel(selectedExportMonth)}`;
    }
    if (rangeType === 'custom') {
      const fromStr = customStartDate ? new Date(customStartDate + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Awal';
      const toStr = customEndDate ? new Date(customEndDate + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Kini';
      return `${fromStr} - ${toStr}`;
    }
    return 'Semua Riwayat Aktivitas';
  }, [rangeType, selectedExportMonth, customStartDate, customEndDate]);

  const getActionBadge = (action?: string) => {
    const act = (action || 'UPDATE').toUpperCase();
    switch (act) {
      case 'CREATE':
        return { bg: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: PlusCircle };
      case 'UPDATE':
        return { bg: 'bg-blue-100 text-blue-800 border-blue-300', icon: Edit2 };
      case 'DELETE':
        return { bg: 'bg-red-100 text-red-800 border-red-300', icon: Trash2 };
      case 'EXPORT':
        return { bg: 'bg-indigo-100 text-indigo-800 border-indigo-300', icon: Download };
      case 'LOGIN':
        return { bg: 'bg-purple-100 text-[#3E0F8D] border-purple-300', icon: ShieldCheck };
      case 'LOGOUT':
        return { bg: 'bg-slate-100 text-slate-700 border-slate-300', icon: Clock };
      case 'SECURITY_CHECK':
        return { bg: 'bg-teal-100 text-teal-800 border-teal-300', icon: ShieldCheck };
      case 'VIEW':
      case 'READ':
        return { bg: 'bg-purple-100 text-[#3E0F8D] border-purple-300', icon: Eye };
      case 'BACKUP':
      case 'BACKUP_CREATE':
        return { bg: 'bg-amber-100 text-amber-800 border-amber-300', icon: Database };
      case 'RESTORE':
      case 'BACKUP_RESTORE':
        return { bg: 'bg-rose-100 text-rose-800 border-rose-300', icon: Database };
      default:
        return { bg: 'bg-gray-100 text-gray-800 border-gray-300', icon: FileText };
    }
  };

  // Quick download helper from folder top-right button
  const handleOpenExportForFolder = (ym: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedExportMonth(ym);
    setRangeType('monthly');
    setIsExportModalOpen(true);
  };

  // Perform export execution
  const handleExecuteExport = async () => {
    if (exportCandidateLogs.length === 0) {
      showToast?.('Tidak ada data audit yang sesuai dengan filter yang dipilih.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      if (exportFormat === 'pdf') {
        await exportAuditLogsToPdf({
          logs: exportCandidateLogs,
          module: exportHeaderModule,
          title: 'LAPORAN RESMI AUDIT TRAIL & LOG KEAMANAN SISTEM',
          periodLabel: exportPeriodLabel,
          downloadedBy: currentUser?.name || 'Administrator',
          downloadedRole: currentUser?.role === 'admin' ? 'Head Admin' : (currentUser?.role || 'admin'),
        });
        showToast?.(`Laporan Audit PDF (${exportPeriodLabel}) berhasil diunduh!`, 'success');
      } else {
        // JSON Export with metadata
        const payload = {
          judul: 'Laporan Audit Trail & Log Akses Keamanan',
          yayasan: 'Sistem Informasi Terpadu Yayasan BOAS & Yayasan RUTH',
          periode: exportPeriodLabel,
          tanggal_unduh: new Date().toISOString(),
          diunduh_oleh: currentUser?.name || 'Administrator',
          peran_pengunduh: currentUser?.role || 'admin',
          total_entri: exportCandidateLogs.length,
          catatan: 'Dokumen audit log bersifat immutable (tidak dapat dimanipulasi).',
          data: exportCandidateLogs,
        };

        const cleanName = exportPeriodLabel
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit-trail-${cleanName || 'export'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast?.(`File JSON Audit (${exportCandidateLogs.length} data) berhasil diunduh!`, 'success');
      }

      void logExportAudit({
        format: exportFormat === 'pdf' ? 'PDF' : 'JSON',
        entityType: 'Audit Trail',
        details: `Ekspor laporan Audit Trail (${exportFormat.toUpperCase()}) periode ${exportPeriodLabel} — ${exportCandidateLogs.length} entri`,
      });

      setIsExportModalOpen(false);
    } catch (err: any) {
      console.error('Error generating export:', err);
      showToast?.(`Gagal mengekspor data: ${err.message || 'Terjadi kesalahan sistem'}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // Quick preset dates for custom range
  const setQuickRange = (preset: 'today' | '7days' | '30days' | 'thisMonth') => {
    const today = new Date();
    const todayISO = today.toISOString().split('T')[0];

    if (preset === 'today') {
      setCustomStartDate(todayISO);
      setCustomEndDate(todayISO);
    } else if (preset === '7days') {
      const past = new Date(today);
      past.setDate(past.getDate() - 7);
      setCustomStartDate(past.toISOString().split('T')[0]);
      setCustomEndDate(todayISO);
    } else if (preset === '30days') {
      const past = new Date(today);
      past.setDate(past.getDate() - 30);
      setCustomStartDate(past.toISOString().split('T')[0]);
      setCustomEndDate(todayISO);
    } else if (preset === 'thisMonth') {
      const firstDay = `${todayISO.slice(0, 7)}-01`;
      setCustomStartDate(firstDay);
      setCustomEndDate(todayISO);
    }
  };

  // Sync selectedIds when logs update
  React.useEffect(() => {
    const validIds = new Set((logs || []).map((l) => l.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [logs]);

  const toggleSelectLog = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getMonthLogIds = (ym: string) =>
    (logs || []).filter((l) => l?.timestamp && l.timestamp.slice(0, 7) === ym).map((l) => l.id);

  const toggleSelectMonthFolder = (ym: string) => {
    const monthIds = getMonthLogIds(ym);
    if (monthIds.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = monthIds.every((id) => next.has(id));
      if (allSelected) {
        monthIds.forEach((id) => next.delete(id));
      } else {
        monthIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const visibleScopeIds = useMemo(() => {
    if (selectedFolderMonth) {
      return filteredLogs.map((l) => l.id);
    }
    const visibleMonths = new Set(filteredFolderSummaries.map((f) => f.monthKey));
    return (logs || [])
      .filter((l) => l?.timestamp && visibleMonths.has(l.timestamp.slice(0, 7)))
      .map((l) => l.id);
  }, [selectedFolderMonth, filteredLogs, filteredFolderSummaries, logs]);

  const allVisibleSelected =
    visibleScopeIds.length > 0 && visibleScopeIds.every((id) => selectedIds.has(id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleScopeIds.forEach((id) => next.delete(id));
      } else {
        visibleScopeIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectedLogObjects = useMemo(
    () => (logs || []).filter((l) => selectedIds.has(l.id)),
    [logs, selectedIds]
  );

  const handleBulkExportSelected = async (fmt: 'pdf' | 'json') => {
    if (selectedLogObjects.length === 0) return;
    setIsExporting(true);
    try {
      const periodLabel = `${selectedLogObjects.length} Entri Terpilih`;
      if (fmt === 'pdf') {
        await exportAuditLogsToPdf({
          logs: selectedLogObjects,
          module: exportHeaderModule,
          title: 'LAPORAN AUDIT TRAIL TERPILIH SISTEM',
          periodLabel,
          downloadedBy: currentUser?.name || 'Administrator',
          downloadedRole: currentUser?.role === 'admin' ? 'Head Admin' : (currentUser?.role || 'admin'),
        });
        showToast?.(`PDF ${selectedLogObjects.length} log audit terpilih berhasil diunduh!`, 'success');
      } else {
        const payload = {
          judul: 'Laporan Audit Trail Terpilih',
          yayasan: 'Sistem Informasi Terpadu Yayasan BOAS & Yayasan RUTH',
          periode: periodLabel,
          tanggal_unduh: new Date().toISOString(),
          diunduh_oleh: currentUser?.name || 'Administrator',
          total_entri: selectedLogObjects.length,
          data: selectedLogObjects,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit-trail-selected-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast?.(`JSON ${selectedLogObjects.length} log audit terpilih berhasil diunduh!`, 'success');
      }
      void logExportAudit({
        format: fmt === 'pdf' ? 'PDF' : 'JSON',
        entityType: 'Audit Trail',
        details: `Ekspor ${selectedLogObjects.length} entri Audit Trail terpilih (${fmt.toUpperCase()})`,
      });
    } catch (err: any) {
      showToast?.(`Gagal mengekspor log terpilih: ${err?.message || 'Error'}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!onBulkDelete || selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    setIsBulkDeleting(true);
    try {
      await onBulkDelete(ids);
      setSelectedIds(new Set());
      setIsBulkDeleteConfirmOpen(false);
    } catch (err: any) {
      showToast?.(err?.message || 'Gagal menghapus log audit terpilih', 'error');
    } finally {
      setIsBulkDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <History className="w-6 h-6 text-[#3E0F8D]" />
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">
                Audit Trail & Log Akses
              </h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {selectedFolderMonth 
                  ? `${filteredLogs.length} Entri di ${formatMonthLabel(selectedFolderMonth)}`
                  : `${availableMonths.length} Folder Bulanan • ${(logs || []).length} Total Log`}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Sistem folder otomatis bulanan untuk jejak audit tidak dapat diubah (immutable log).
            </p>
          </div>

          {/* Primary Action Buttons Kept on the top */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedIds.size > 0 && (
              <>
                <button
                  id="btn-audit-bulk-export-pdf"
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleBulkExportSelected('pdf')}
                  className="flex items-center space-x-1 px-3 py-2.5 text-xs font-bold text-[#3E0F8D] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  title={`Unduh PDF (${selectedIds.size} dipilih)`}
                >
                  <FileDown className="w-4 h-4" />
                  <span>PDF ({selectedIds.size})</span>
                </button>
                <button
                  id="btn-audit-bulk-export-json"
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleBulkExportSelected('json')}
                  className="flex items-center space-x-1 px-3 py-2.5 text-xs font-bold text-[#3E0F8D] bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  title={`Unduh JSON (${selectedIds.size} dipilih)`}
                >
                  <FileCode className="w-4 h-4" />
                  <span>JSON ({selectedIds.size})</span>
                </button>
              </>
            )}
            {onBulkDelete && (
              <button
                id="btn-audit-bulk-delete"
                type="button"
                disabled={selectedIds.size === 0 || isBulkDeleting}
                onClick={() => setIsBulkDeleteConfirmOpen(true)}
                className={`flex items-center space-x-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  selectedIds.size > 0
                    ? 'bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-xs cursor-pointer'
                    : 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                title={selectedIds.size > 0 ? `Hapus permanen ${selectedIds.size} log terpilih` : 'Centang log di samping untuk menghapus'}
              >
                <Trash2 className="w-4 h-4" />
                {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
              </button>
            )}
            <button
              id="btn-export-audit-logs"
              type="button"
              onClick={() => {
                setRangeType('monthly');
                setIsExportModalOpen(true);
              }}
              className="flex items-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#E4DA72]" />
              <span>Unduh Laporan Audit (PDF / JSON)</span>
            </button>
          </div>
        </div>

        {/* Filter bar with parity using SearchFilterBar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-audit-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder={
              selectedFolderMonth
                ? "Cari aktor, entitas, rincian aktivitas di folder ini..."
                : "Cari bulan, aktor, entitas, rincian aktivitas audit..."
            }
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title={selectedFolderMonth ? `Filter Log ${formatMonthLabel(selectedFolderMonth)}` : "Filter Log Audit"}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="TIPE AKSI AUDIT">
                <FilterSelect
                  id="filter-audit-action-select"
                  label="Aksi Audit"
                  value={filterAction}
                  onChange={setFilterAction}
                  options={[
                    { label: 'Semua Aksi', value: 'ALL' },
                    { label: 'CREATE (Input Data Baru)', value: 'CREATE' },
                    { label: 'UPDATE (Modifikasi Data)', value: 'UPDATE' },
                    { label: 'DELETE (Penghapusan)', value: 'DELETE' },
                    { label: 'EXPORT (Ekspor PDF / CSV / JSON)', value: 'EXPORT' },
                    { label: 'LOGIN (Akses Masuk Sistem)', value: 'LOGIN' },
                    { label: 'BACKUP & RESTORE', value: 'BACKUP' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="BULAN AUDIT">
                <FilterSelect
                  id="filter-audit-month-select"
                  label="Pilih Bulan"
                  value={filterMonth}
                  onChange={(v) => {
                    setFilterMonth(v);
                    if (v !== 'ALL') setSelectedFolderMonth(v);
                    else setSelectedFolderMonth(null);
                  }}
                  options={[
                    { label: 'Semua Bulan (All Months)', value: 'ALL' },
                    ...availableMonths.map((ym) => ({
                      label: `${formatMonthLabel(ym)}${ym === currentYM ? ' (Bulan Ini)' : ''}`,
                      value: ym,
                    })),
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  id="filter-audit-sort-select"
                  label="Urutan Log"
                  value={sortBy}
                  onChange={(v) => setSortBy(v as 'newest' | 'oldest' | 'actor_asc')}
                  options={[
                    { label: 'Waktu Terbaru (Terakhir)', value: 'newest' },
                    { label: 'Waktu Terlama (Awal)', value: 'oldest' },
                    { label: 'Aktor (A - Z)', value: 'actor_asc' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1. FOLDER SYSTEM GRID VIEW (WHEN NO FOLDER IS OPENED)                      */}
      {/* ========================================================================= */}
      {!selectedFolderMonth && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-3">
              {visibleScopeIds.length > 0 && (
                <label className="flex items-center space-x-2 text-xs font-bold text-[#3E0F8D] bg-white px-3 py-1.5 rounded-xl border border-purple-200 cursor-pointer select-none">
                  <input
                    id="checkbox-audit-select-all-folders"
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer"
                  />
                  <span>Pilih Semua</span>
                </label>
              )}
              <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider flex items-center space-x-2">
                <FolderOpen className="w-4 h-4 text-[#3E0F8D]" />
                <span>Daftar Folder Arsip Audit Bulanan</span>
              </h3>
            </div>
            <span className="text-xs text-gray-500">
              Folder dibuat otomatis per bulan • Klik folder untuk membuka rincian log audit
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredFolderSummaries.map((summary) => {
              const isCurrent = summary.monthKey === currentYM;
              const monthIds = getMonthLogIds(summary.monthKey);
              const selectedInMonth = monthIds.filter((id) => selectedIds.has(id)).length;
              const allInMonthSelected = monthIds.length > 0 && selectedInMonth === monthIds.length;

              return (
                <div
                  key={summary.monthKey}
                  id={`folder-audit-card-${summary.monthKey}`}
                  className={`bg-white rounded-2xl border transition-all p-5 flex flex-col justify-between group cursor-pointer ${
                    allInMonthSelected
                      ? 'border-[#3E0F8D] ring-2 ring-[#9564DD]/30 shadow-md'
                      : 'border-gray-200 hover:border-[#3E0F8D] hover:shadow-md'
                  }`}
                  onClick={() => setSelectedFolderMonth(summary.monthKey)}
                >
                  <div>
                    {/* Top row: always-visible checkbox + folder icon + TOP RIGHT DOWNLOAD AUDIT */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2">
                        <div onClick={(e) => e.stopPropagation()} className="flex items-center">
                          <input
                            type="checkbox"
                            checked={allInMonthSelected}
                            disabled={monthIds.length === 0}
                            onChange={() => toggleSelectMonthFolder(summary.monthKey)}
                            aria-label={`Pilih folder audit ${summary.label}`}
                            className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer disabled:opacity-40"
                          />
                        </div>
                        <div className="p-3 rounded-xl bg-purple-50 group-hover:bg-[#3E0F8D] text-[#3E0F8D] group-hover:text-white transition-colors">
                          <Folder className="w-6 h-6" />
                        </div>
                      </div>

                      {/* Top right download button + badge */}
                      <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          id={`btn-download-folder-audit-${summary.monthKey}`}
                          type="button"
                          onClick={(e) => handleOpenExportForFolder(summary.monthKey, e)}
                          className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-[#3E0F8D] text-[#3E0F8D] hover:text-white border border-purple-200 hover:border-[#3E0F8D] text-xs font-bold transition-all shadow-2xs cursor-pointer"
                          title={`Unduh Laporan Audit ${summary.label} (PDF/JSON)`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Unduh Audit</span>
                        </button>

                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          isCurrent 
                            ? 'bg-amber-100 text-amber-900 border border-amber-200' 
                            : 'bg-purple-100 text-[#3E0F8D]'
                        }`}>
                          {selectedInMonth > 0 ? `${selectedInMonth}/` : ''}{summary.totalLogs} Log
                        </span>
                      </div>
                    </div>

                    <h4 className="font-extrabold text-gray-900 text-base mt-3.5 leading-snug group-hover:text-[#3E0F8D] transition-colors">
                      Folder Audit: {summary.label}
                    </h4>

                    {isCurrent && (
                      <span className="inline-block mt-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Periode Berjalan (Bulan Ini)
                      </span>
                    )}

                    {/* Breakdown pill badges */}
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      {summary.creates > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                          {summary.creates} Create
                        </span>
                      )}
                      {summary.updates > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                          {summary.updates} Update
                        </span>
                      )}
                      {summary.deletes > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-800 border border-red-200 font-medium">
                          {summary.deletes} Delete
                        </span>
                      )}
                      {summary.exports > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-medium">
                          {summary.exports} Export
                        </span>
                      )}
                      {summary.logins > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-50 text-[#3E0F8D] border border-purple-200 font-medium">
                          {summary.logins} Login
                        </span>
                      )}
                      {summary.backups > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                          {summary.backups} Backup
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                    <span>
                      {summary.latestEntry?.timestamp 
                        ? `Aktivitas: ${new Date(summary.latestEntry.timestamp).toLocaleDateString('id-ID')}`
                        : 'Belum ada aktivitas'}
                    </span>
                    <span className="font-bold text-[#3E0F8D] flex items-center space-x-1 group-hover:translate-x-1 transition-transform">
                      <span>Buka Folder Audit</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredFolderSummaries.length === 0 && (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-dashed border-gray-300 p-8">
                <History className="w-12 h-12 text-purple-300 mx-auto mb-3" />
                <h4 className="text-base font-bold text-gray-800">Tidak Ada Folder Audit yang Cocok</h4>
                <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                  Coba sesuaikan kata kunci pencarian atau reset filter di bagian atas.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. INSIDE A MONTHLY AUDIT FOLDER (LOGS TABLE & DETAILS)                   */}
      {/* ========================================================================= */}
      {selectedFolderMonth && (
        <div className="space-y-4">
          {/* Back button and folder header bar */}
          <div className="bg-purple-50 rounded-2xl p-4 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <button
                id="btn-back-to-audit-folders"
                onClick={() => setSelectedFolderMonth(null)}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-white text-gray-700 hover:text-[#3E0F8D] hover:bg-purple-100 border border-purple-200 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Daftar Folder</span>
              </button>

              <div className="flex items-center space-x-2">
                <FolderOpen className="w-5 h-5 text-[#3E0F8D]" />
                <span className="font-bold text-sm text-[#3E0F8D]">
                  Folder Audit: {formatMonthLabel(selectedFolderMonth)}
                </span>
                <span className="text-xs font-bold text-purple-800 bg-purple-200/70 px-2 py-0.5 rounded-full">
                  {filteredLogs.length} Entri
                </span>
              </div>
            </div>

            {/* Top Right Trash & Export Icons + Download Audit in Folder Header */}
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.size > 0 && (
                <>
                  <button
                    id="btn-folder-audit-bulk-export-pdf"
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleBulkExportSelected('pdf')}
                    className="flex items-center space-x-1 px-2.5 py-2 text-xs font-bold text-[#3E0F8D] bg-white hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    title={`Unduh PDF (${selectedIds.size} dipilih)`}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>PDF ({selectedIds.size})</span>
                  </button>
                  <button
                    id="btn-folder-audit-bulk-export-json"
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleBulkExportSelected('json')}
                    className="flex items-center space-x-1 px-2.5 py-2 text-xs font-bold text-[#3E0F8D] bg-white hover:bg-purple-100 border border-purple-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    title={`Unduh JSON (${selectedIds.size} dipilih)`}
                  >
                    <FileCode className="w-3.5 h-3.5" />
                    <span>JSON ({selectedIds.size})</span>
                  </button>
                </>
              )}
              {onBulkDelete && (
                <button
                  id="btn-folder-audit-bulk-delete"
                  type="button"
                  disabled={selectedIds.size === 0 || isBulkDeleting}
                  onClick={() => setIsBulkDeleteConfirmOpen(true)}
                  className={`flex items-center space-x-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                    selectedIds.size > 0
                      ? 'bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-xs cursor-pointer'
                      : 'bg-white text-gray-400 border-purple-200 cursor-not-allowed'
                  }`}
                  title={selectedIds.size > 0 ? `Hapus permanen ${selectedIds.size} log terpilih` : 'Centang log di bawah untuk menghapus'}
                >
                  <Trash2 className="w-4 h-4" />
                  {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
                </button>
              )}
              <button
                id="btn-download-active-folder-audit"
                type="button"
                onClick={() => handleOpenExportForFolder(selectedFolderMonth)}
                className="flex items-center space-x-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#E4DA72]" />
                <span>Unduh Audit {formatMonthLabel(selectedFolderMonth)}</span>
              </button>
            </div>
          </div>

          {/* Logs Table */}
          <div className="bg-white rounded-2xl shadow-xs border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-purple-50 text-[#3E0F8D] font-bold border-b border-purple-100">
                    <th className="p-3.5 w-10 text-center">
                      <input
                        id="btn-audit-select-all"
                        type="checkbox"
                        checked={allVisibleSelected}
                        disabled={filteredLogs.length === 0}
                        onChange={toggleSelectAllVisible}
                        aria-label="Pilih semua log di folder ini"
                        className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer"
                      />
                    </th>
                    <th className="p-3.5">Waktu (WIB)</th>
                    <th className="p-3.5">Aksi</th>
                    <th className="p-3.5">Aktor & Peran</th>
                    <th className="p-3.5">Tabel / Entitas</th>
                    <th className="p-3.5">Rincian Perubahan & Integritas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-gray-500">
                        <p className="font-semibold text-gray-600">Tidak ada log aktivitas audit pada folder bulan ini yang sesuai filter.</p>
                        <p className="text-xs text-gray-400 mt-1">Coba sesuaikan kata kunci pencarian atau tipe aksi.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const actionBadgeKey = log.action || log.action_type;
                      const actionInfo = getActionBadge(actionBadgeKey);
                      const Icon = actionInfo.icon;
                      const entityName = log.entity || log.entity_type || 'Sistem';
                      const recordId = log.entity_id || log.record_id;
                      const isRowChecked = selectedIds.has(log.id);
                      return (
                        <tr
                          key={log.id}
                          className={`transition-colors ${
                            isRowChecked ? 'bg-purple-50/70' : 'hover:bg-gray-50'
                          }`}
                        >
                          <td className="p-3.5 text-center">
                            <input
                              type="checkbox"
                              checked={isRowChecked}
                              onChange={() => toggleSelectLog(log.id)}
                              aria-label={`Pilih log ${log.id}`}
                              className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer"
                            />
                          </td>
                          <td className="p-3.5 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString('id-ID')}
                          </td>
                          <td className="p-3.5">
                            <span className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${actionInfo.bg}`}>
                              <Icon className="w-3 h-3" />
                              <span>{actionBadgeKey || 'VIEW'}</span>
                            </span>
                          </td>
                          <td className="p-3.5">
                            <div className="font-semibold text-gray-900">{log.actor_name}</div>
                            <span className="text-[10px] text-gray-400 capitalize">{log.actor_role?.replace('_', ' ')}</span>
                          </td>
                          <td className="p-3.5 font-medium text-purple-900">
                            {entityName}
                          </td>
                          <td className="p-3.5">
                            <p className="text-gray-800 leading-snug">{log.details}</p>
                            {recordId && (
                              <span className="text-[10px] text-gray-400 font-mono">Entity ID: {recordId}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EXPORT MODAL WITH SELECT OPTIONS FOR FILTERS (AS REQUESTED)               */}
      {/* ========================================================================= */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#3E0F8D] to-[#591CBE] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Download className="w-5 h-5 text-[#E4DA72]" />
                <div>
                  <h3 className="text-sm font-bold">Unduh & Ekspor Laporan Audit</h3>
                  <p className="text-[11px] text-purple-200">
                    Pilihan format resmi PDF atau dataset JSON dengan rentang waktu
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4.5 text-xs text-gray-700 max-h-[80vh] overflow-y-auto">
              {/* 1. Format Selection as clean select option */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">
                  1. Pilih Format Unduhan *
                </label>
                <select
                  id="export-format-select"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'pdf' | 'json')}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                >
                  <option value="pdf">Dokumen Resmi PDF (.pdf) — Dengan Kop Surat Resmi Yayasan</option>
                  <option value="json">Dataset Terstruktur JSON (.json) — Data Mentah Lengkap</option>
                </select>
                <p className="text-[11px] text-gray-500 mt-1">
                  {exportFormat === 'pdf'
                    ? `Laporan tabel resmi (A4 Landscape) siap cetak dengan kop surat resmi ${exportHeaderModule === 'RUTH' ? 'Yayasan Rumah Tumbuh Harapan Bandung' : 'BOAS Peduli Generasi'}.`
                    : 'File data mentah JSON lengkap dengan metadata untuk arsip teknis.'}
                </p>
              </div>

              {/* Official foundation letterhead selector & info */}
              {exportFormat === 'pdf' && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block font-bold text-gray-800 mb-1.5">
                      Kop Surat Resmi Yayasan (Header PDF) *
                    </label>
                    <select
                      id="export-header-module-select"
                      value={exportHeaderModule}
                      onChange={(e) => setExportHeaderModule(e.target.value as AppMode)}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                    >
                      <option value="BOAS">BOAS — BOAS Peduli Generasi</option>
                      <option value="RUTH">RUTH — Yayasan Rumah Tumbuh Harapan Bandung</option>
                    </select>
                  </div>

                  <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl text-[11px] text-purple-950 flex items-start space-x-2">
                    <ShieldCheck className="w-4 h-4 text-[#3E0F8D] shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <strong className="font-bold">Kop Surat Resmi Terintegrasi ({exportHeaderModule}):</strong>
                      <p className="mt-0.5 text-purple-900/80">
                        Bagian atas PDF otomatis menggunakan kop surat resmi{' '}
                        {exportHeaderModule === 'RUTH'
                          ? 'Yayasan Rumah Tumbuh Harapan Bandung'
                          : 'BOAS Peduli Generasi'}
                        .
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Range Selection as SELECT OPTION (as explicitly requested by user) */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">
                  2. Filter Rentang Waktu Audit *
                </label>
                <select
                  id="export-range-type-select"
                  value={rangeType}
                  onChange={(e) => setRangeType(e.target.value as 'monthly' | 'custom' | 'all')}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                >
                  <option value="monthly">Per Bulan (Pilihan Bulan Otomatis)</option>
                  <option value="custom">Rentang Tanggal Khusus (Dari - Sampai)</option>
                  <option value="all">Semua Riwayat (All Time / Tanpa Batasan)</option>
                </select>

                {/* Sub-form based on RangeType */}
                {rangeType === 'monthly' && (
                  <div className="space-y-1.5 mt-2.5">
                    <label className="block font-semibold text-gray-700 text-[11px]">
                      Pilih Bulan Audit:
                    </label>
                    <select
                      id="export-month-select"
                      value={selectedExportMonth}
                      onChange={(e) => setSelectedExportMonth(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                    >
                      {availableMonths.map((ym) => (
                        <option key={ym} value={ym}>
                          {formatMonthLabel(ym)} {ym === currentYM ? '— (Bulan Ini)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {rangeType === 'custom' && (
                  <div className="space-y-2 mt-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-gray-700 text-[11px] mb-1">
                          Dari Tanggal:
                        </label>
                        <input
                          type="date"
                          value={customStartDate}
                          onChange={(e) => setCustomStartDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-gray-700 text-[11px] mb-1">
                          Sampai Tanggal:
                        </label>
                        <input
                          type="date"
                          value={customEndDate}
                          onChange={(e) => setCustomEndDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Quick Range Presets */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[10px] text-gray-400 self-center mr-1">Pintasan:</span>
                      <button
                        type="button"
                        onClick={() => setQuickRange('today')}
                        className="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-medium cursor-pointer"
                      >
                        Hari Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickRange('7days')}
                        className="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-medium cursor-pointer"
                      >
                        7 Hari Terakhir
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickRange('30days')}
                        className="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-medium cursor-pointer"
                      >
                        30 Hari Terakhir
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickRange('thisMonth')}
                        className="px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-medium cursor-pointer"
                      >
                        Bulan Ini
                      </button>
                    </div>
                  </div>
                )}

                {rangeType === 'all' && (
                  <div className="p-3 mt-2 bg-gray-50 border border-gray-200 rounded-xl text-[11px] text-gray-600">
                    Mengekspor seluruh riwayat audit trail sejak sistem pertama kali diinisialisasi.
                  </div>
                )}
              </div>

              {/* 3. Action Type Filter as CHECKBOXES */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-gray-800 text-xs">
                    3. Filter Tipe Aksi Audit yang Ingin Diunduh *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedExportActions.length === AUDIT_ACTION_OPTIONS.length) {
                        setSelectedExportActions([]);
                      } else {
                        setSelectedExportActions(AUDIT_ACTION_OPTIONS.map((o) => o.id));
                      }
                    }}
                    className="text-[11px] font-bold text-[#3E0F8D] hover:underline cursor-pointer"
                  >
                    {selectedExportActions.length === AUDIT_ACTION_OPTIONS.length
                      ? 'Batal Pilih Semua'
                      : 'Pilih Semua'}
                  </button>
                </div>

                <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-2.5">
                  <p className="text-[11px] text-gray-500">
                    Centang tipe aksi audit trail yang ingin dimasukkan ke dalam berkas unduhan:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {AUDIT_ACTION_OPTIONS.map((actionOpt) => {
                      const isChecked = selectedExportActions.includes(actionOpt.id);
                      const countInCandidateLogs = (logs || []).filter((l) => {
                        const act = (l.action || l.action_type || '').toUpperCase();
                        if (actionOpt.id === 'VIEW') return act === 'VIEW' || act === 'READ';
                        if (actionOpt.id === 'BACKUP') return act.includes('BACKUP') || act.includes('RESTORE') || act === 'SECURITY_CHECK';
                        return act === actionOpt.id;
                      }).length;

                      return (
                        <label
                          key={actionOpt.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                            isChecked
                              ? 'bg-purple-50/80 border-[#9564DD] text-[#3E0F8D] shadow-2xs'
                              : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleExportAction(actionOpt.id)}
                              className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer shrink-0"
                            />
                            <div className="truncate">
                              <span className="text-xs font-semibold block truncate">{actionOpt.label}</span>
                              <span className="text-[10px] text-gray-400 block truncate">{actionOpt.desc}</span>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ml-1.5 ${
                              isChecked ? 'bg-purple-200/80 text-[#3E0F8D]' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {countInCandidateLogs}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {selectedExportActions.length === 0 && (
                    <div className="text-[11px] text-rose-600 font-semibold flex items-center space-x-1 pt-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Harap centang minimal 1 tipe aksi audit untuk diunduh.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Preview Summary Box */}
              <div className="p-3.5 bg-purple-50/60 rounded-xl border border-purple-200 text-[11px] text-purple-950 space-y-1">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-[#3E0F8D] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-700 inline" />
                    <span>Ringkasan Data Siap Diunduh</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-900 font-extrabold text-[11px]">
                    {exportCandidateLogs.length} Entri Ditemukan
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-gray-600">
                  <div>
                    <span className="text-gray-400">Format:</span> <strong>{exportFormat.toUpperCase()}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400">Periode:</span> <strong>{exportPeriodLabel}</strong>
                  </div>
                  <div className="col-span-2 border-t border-purple-100 pt-1 text-[10.5px]">
                    <span className="text-gray-400">Tipe Aksi Terpilih:</span>{' '}
                    <strong className="text-[#3E0F8D]">
                      {selectedExportActions.length === AUDIT_ACTION_OPTIONS.length
                        ? 'Semua Tipe Aksi (CREATE, UPDATE, DELETE, EXPORT, LOGIN, BACKUP)'
                        : selectedExportActions.length === 0
                        ? 'Belum Ada Dipilih'
                        : selectedExportActions.join(', ')}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                disabled={isExporting || exportCandidateLogs.length === 0 || selectedExportActions.length === 0}
                onClick={handleExecuteExport}
                className="px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5 text-[#E4DA72]" />
                <span>
                  {isExporting
                    ? 'Menyiapkan Unduhan...'
                    : `Unduh Laporan (${exportFormat.toUpperCase()})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Audit Logs Confirmation Modal */}
      {isBulkDeleteConfirmOpen && (
        <div
          id="audit-bulk-delete-modal"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-red-100 text-red-600">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Hapus Permanen {selectedIds.size} Log Audit
                  </h3>
                  <span className="text-xs text-gray-500">Khusus Head Admin</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkDeleteConfirmOpen(false)}
                disabled={isBulkDeleting}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-gray-700 leading-relaxed">
              Apakah Anda yakin ingin menghapus secara permanen{' '}
              <strong className="text-red-700">{selectedIds.size} entri log audit terpilih</strong> dari database?
              Tindakan ini tidak dapat dibatalkan.
            </p>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setIsBulkDeleteConfirmOpen(false)}
                disabled={isBulkDeleting}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                id="btn-confirm-audit-bulk-delete"
                type="button"
                onClick={handleConfirmBulkDelete}
                disabled={isBulkDeleting}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isBulkDeleting ? 'Menghapus...' : `Ya, Hapus (${selectedIds.size})`}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
