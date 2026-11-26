import React, { useState, useMemo } from 'react';
import { 
  Archive, 
  RotateCcw, 
  Search, 
  ShieldCheck, 
  FileText, 
  User, 
  Baby, 
  Calendar, 
  Clock, 
  Trash2, 
  Eye, 
  AlertCircle,
  AlertTriangle,
  Filter,
  CheckCircle2,
  FolderArchive,
  Folder,
  FolderOpen,
  ArrowLeft,
  ChevronRight,
  Download,
  FileCode,
  X
} from 'lucide-react';
import { ArchivedItem, AppMode, UserAccount } from '../../types.ts';
import { maskPHI } from '../../utils/formatters';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';
import { exportArchivedItemsToPdf } from '../../utils/archivePdfExport';
import { logExportAudit } from '../../utils/authFetch';

interface ArchiveViewProps {
  module: AppMode;
  currentUser: UserAccount;
  archivedItems: ArchivedItem[];
  onRestore: (id: string) => Promise<void>;
  onPermanentDelete?: (id: string) => Promise<void>;
  onBulkRestore?: (ids: string[]) => Promise<void>;
  onBulkPermanentDelete?: (ids: string[]) => Promise<void>;
  isMaskedPHI?: boolean;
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

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  module,
  currentUser,
  archivedItems = [],
  onRestore,
  onPermanentDelete,
  onBulkRestore,
  onBulkPermanentDelete,
  isMaskedPHI = false,
}) => {
  // Folder Navigation State (null = folder grid view, string ym like '2026-10' = opened folder)
  const [selectedMonthFolder, setSelectedMonthFolder] = useState<string | null>(null);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [filterMonth, setFilterMonth] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('latest');

  // Bulk Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkActionModal, setBulkActionModal] = useState<'restore' | 'delete' | null>(null);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);

  // Modal states for inspecting, restore, and delete
  const [inspectItem, setInspectItem] = useState<ArchivedItem | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<ArchivedItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivedItem | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Export Modal states for audit download
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'json'>('pdf');
  const [rangeType, setRangeType] = useState<'monthly' | 'custom' | 'all'>('monthly');

  const currentYM = new Date().toISOString().slice(0, 7);
  const [selectedExportMonth, setSelectedExportMonth] = useState<string>(currentYM);

  const todayStr = new Date().toISOString().split('T')[0];
  const firstDayOfMonthStr = `${currentYM}-01`;
  const [customStartDate, setCustomStartDate] = useState<string>(firstDayOfMonthStr);
  const [customEndDate, setCustomEndDate] = useState<string>(todayStr);

  // Available categories depending on module
  const categories = module === 'BOAS' 
    ? ['Semua', 'Penjadwalan Klien', 'Calon Konselor', 'Laporan Sesi Konseling', 'Formulir Klien']
    : ['Semua', 'Data Pengasuh', 'Data Bayi', 'Jadwal Pengasuh'];

  // Filter items safely with defensive checks
  const safeItems = Array.isArray(archivedItems) ? archivedItems : [];

  const distinctDataTypes = useMemo(() => {
    const baseCats = module === 'BOAS'
      ? ['Penjadwalan Klien', 'Calon Konselor', 'Laporan Sesi Konseling', 'Formulir Klien']
      : ['Data Pengasuh', 'Data Bayi', 'Jadwal Pengasuh'];
    const set = new Set(baseCats);
    safeItems.forEach((it) => {
      if (it?.category && it.category !== 'Semua') {
        set.add(it.category);
      }
    });
    return Array.from(set);
  }, [module, safeItems]);

  const [selectedExportCategories, setSelectedExportCategories] = useState<string[]>(
    module === 'BOAS'
      ? ['Penjadwalan Klien', 'Calon Konselor', 'Laporan Sesi Konseling', 'Formulir Klien']
      : ['Data Pengasuh', 'Data Bayi', 'Jadwal Pengasuh']
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const toggleExportCategory = (catName: string) => {
    setSelectedExportCategories((prev) =>
      prev.includes(catName) ? prev.filter((c) => c !== catName) : [...prev, catName]
    );
  };

  // Available distinct months extracted from archived_at timestamps
  const availableArchiveMonths = useMemo(() => {
    const monthSet = new Set<string>();
    monthSet.add(currentYM);
    safeItems.forEach((item) => {
      if (item?.archived_at && item.archived_at.length >= 7) {
        const ym = item.archived_at.slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym)) {
          monthSet.add(ym);
        }
      }
    });
    return Array.from(monthSet).sort().reverse();
  }, [safeItems, currentYM]);

  // Summaries per month for automatic folder system
  const monthlyFolderSummaries = useMemo(() => {
    return availableArchiveMonths.map((ym) => {
      const monthItems = safeItems.filter((item) => {
        const itemYm = item.archived_at ? item.archived_at.slice(0, 7) : currentYM;
        return itemYm === ym;
      });

      // Group categories count
      const catCountMap: { [cat: string]: number } = {};
      monthItems.forEach((item) => {
        const c = item.category || 'Lainnya';
        catCountMap[c] = (catCountMap[c] || 0) + 1;
      });

      return {
        monthKey: ym,
        label: formatMonthLabel(ym),
        totalItems: monthItems.length,
        catCountMap,
        latestItem: monthItems[0],
      };
    });
  }, [availableArchiveMonths, safeItems, currentYM]);

  // Filtered monthly folder summaries for folder grid
  const filteredFolderSummaries = useMemo(() => {
    return monthlyFolderSummaries.filter((f) => {
      if (filterMonth !== 'ALL' && f.monthKey !== filterMonth) return false;
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      const matchLabel = f.label.toLowerCase().includes(term);
      const matchYm = f.monthKey.includes(term);
      const hasMatchingItem = safeItems.some((item) => {
        const itemYm = item.archived_at ? item.archived_at.slice(0, 7) : currentYM;
        if (itemYm !== f.monthKey) return false;
        return (
          (item.title || '').toLowerCase().includes(term) ||
          (item.subtitle || '').toLowerCase().includes(term) ||
          (item.category || '').toLowerCase().includes(term) ||
          (item.reason || '').toLowerCase().includes(term) ||
          (item.archived_by || '').toLowerCase().includes(term)
        );
      });
      return matchLabel || matchYm || hasMatchingItem;
    });
  }, [monthlyFolderSummaries, filterMonth, searchTerm, safeItems, currentYM]);

  // Filtered individual archive items for table/list inside opened folder (or filtered view)
  const filteredItems = useMemo(() => {
    const targetMonth = selectedMonthFolder || (filterMonth !== 'ALL' ? filterMonth : null);

    return safeItems
      .filter((item) => {
        if (!item) return false;

        // Month filter
        if (targetMonth) {
          const itemYm = item.archived_at ? item.archived_at.slice(0, 7) : currentYM;
          if (itemYm !== targetMonth) return false;
        }

        const matchCat = selectedCategory === 'Semua' || item.category === selectedCategory;
        const term = (searchTerm || '').toLowerCase();
        const title = (item.title || '').toLowerCase();
        const subtitle = (item.subtitle || '').toLowerCase();
        const cat = (item.category || '').toLowerCase();
        const archivedBy = (item.archived_by || '').toLowerCase();
        const id = (item.id || '').toLowerCase();
        const reason = (item.reason || '').toLowerCase();

        const matchSearch = 
          title.includes(term) ||
          subtitle.includes(term) ||
          cat.includes(term) ||
          archivedBy.includes(term) ||
          id.includes(term) ||
          reason.includes(term);

        return matchCat && matchSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'latest') return new Date(b.archived_at || 0).getTime() - new Date(a.archived_at || 0).getTime();
        if (sortBy === 'oldest') return new Date(a.archived_at || 0).getTime() - new Date(b.archived_at || 0).getTime();
        if (sortBy === 'title_asc') return (a.title || '').localeCompare(b.title || '');
        return 0;
      });
  }, [safeItems, selectedMonthFolder, filterMonth, selectedCategory, searchTerm, sortBy, currentYM]);

  const activeFiltersCount = [
    selectedCategory !== 'Semua',
    filterMonth !== 'ALL',
    sortBy !== 'latest',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setSelectedCategory('Semua');
    setFilterMonth('ALL');
    setSortBy('latest');
  };

  const activeFilterChips: FilterChip[] = [];
  if (selectedCategory !== 'Semua') {
    activeFilterChips.push({
      key: 'cat',
      label: `Kategori: ${selectedCategory}`,
      onRemove: () => setSelectedCategory('Semua'),
    });
  }
  if (filterMonth !== 'ALL') {
    activeFilterChips.push({
      key: 'month',
      label: `Bulan: ${formatMonthLabel(filterMonth)}`,
      onRemove: () => {
        setFilterMonth('ALL');
        setSelectedMonthFolder(null);
      },
    });
  }
  if (sortBy !== 'latest') {
    activeFilterChips.push({
      key: 'sort',
      label: `Urutan Kustom`,
      onRemove: () => setSortBy('latest'),
    });
  }

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    const item = restoreTarget;

    setActionLoadingId(item.id);
    try {
      await onRestore(item.id);
      showNotification(`Berkas "${item.title}" berhasil dipulihkan ke modul aktif.`);
      setRestoreTarget(null);
      if (inspectItem?.id === item.id) {
        setInspectItem(null);
      }
    } catch (err: any) {
      showNotification(err.message || 'Gagal memulihkan arsip', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!deleteTarget || !onPermanentDelete) return;
    const item = deleteTarget;

    setActionLoadingId(item.id);
    try {
      await onPermanentDelete(item.id);
      showNotification(`Berkas "${item.title}" telah dihapus permanen.`, 'success');
      setDeleteTarget(null);
      if (inspectItem?.id === item.id) {
        setInspectItem(null);
      }
    } catch (err: any) {
      showNotification(err.message || 'Gagal menghapus permanen', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Keep selectedIds synced with existing items
  React.useEffect(() => {
    const validIds = new Set(safeItems.map((it) => it.id));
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
  }, [safeItems]);

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getMonthItemIds = (ym: string) =>
    safeItems
      .filter((item) => (item.archived_at ? item.archived_at.slice(0, 7) : currentYM) === ym)
      .map((item) => item.id);

  const toggleSelectMonthFolder = (ym: string) => {
    const monthIds = getMonthItemIds(ym);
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
    if (selectedMonthFolder) {
      return filteredItems.map((it) => it.id);
    }
    const visibleMonths = new Set(filteredFolderSummaries.map((f) => f.monthKey));
    return safeItems
      .filter((it) => visibleMonths.has(it.archived_at ? it.archived_at.slice(0, 7) : currentYM))
      .map((it) => it.id);
  }, [selectedMonthFolder, filteredItems, filteredFolderSummaries, safeItems, currentYM]);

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

  const handleConfirmBulkAction = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkActionModal) return;
    setIsBulkProcessing(true);
    try {
      if (bulkActionModal === 'restore' && onBulkRestore) {
        await onBulkRestore(ids);
        showNotification(`${ids.length} berkas berhasil dipulihkan ke modul aktif.`);
      } else if (bulkActionModal === 'delete' && onBulkPermanentDelete) {
        await onBulkPermanentDelete(ids);
        showNotification(`${ids.length} berkas arsip telah dihapus secara permanen.`);
      }
      setSelectedIds(new Set());
      setBulkActionModal(null);
    } catch (err: any) {
      showNotification(err?.message || 'Gagal memproses tindakan massal', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Open export modal pre-configured for a specific folder month
  const handleOpenExportForFolder = (ym: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedExportMonth(ym);
    setRangeType('monthly');
    setSelectedExportCategories([...distinctDataTypes]);
    setIsExportModalOpen(true);
  };

  const handleOpenTopExportModal = () => {
    setSelectedExportMonth(selectedMonthFolder || currentYM);
    setRangeType('monthly');
    setSelectedExportCategories([...distinctDataTypes]);
    setIsExportModalOpen(true);
  };

  // Items matching export settings
  const exportCandidateItems = useMemo(() => {
    return safeItems.filter((item) => {
      if (!item) return false;
      const itemDate = new Date(item.archived_at || 0);

      // 1. Time range check
      if (rangeType === 'monthly') {
        const itemMonth = item.archived_at ? item.archived_at.slice(0, 7) : currentYM;
        if (itemMonth !== selectedExportMonth) return false;
      } else if (rangeType === 'custom') {
        if (customStartDate) {
          const start = new Date(customStartDate + 'T00:00:00');
          if (itemDate < start) return false;
        }
        if (customEndDate) {
          const end = new Date(customEndDate + 'T23:59:59');
          if (itemDate > end) return false;
        }
      }

      // 2. Category check: must match one of the selected checkboxes
      if (selectedExportCategories.length > 0) {
        if (!selectedExportCategories.includes(item.category)) return false;
      } else {
        return false;
      }

      return true;
    });
  }, [safeItems, rangeType, selectedExportMonth, customStartDate, customEndDate, selectedExportCategories, currentYM]);

  const exportPeriodLabel = useMemo(() => {
    if (rangeType === 'monthly') {
      return `Bulan ${formatMonthLabel(selectedExportMonth)}`;
    }
    if (rangeType === 'custom') {
      const fromStr = customStartDate ? new Date(customStartDate + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Awal';
      const toStr = customEndDate ? new Date(customEndDate + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Kini';
      return `${fromStr} - ${toStr}`;
    }
    return 'Semua Riwayat Arsip';
  }, [rangeType, selectedExportMonth, customStartDate, customEndDate]);

  // Execute archive audit export
  const handleExecuteArchiveExport = async () => {
    if (exportCandidateItems.length === 0 || selectedExportCategories.length === 0) {
      showNotification('Pilih minimal 1 tipe data arsip dan pastikan data tersedia.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      const selectedCatsLabel =
        selectedExportCategories.length === distinctDataTypes.length
          ? 'Semua Tipe Data'
          : selectedExportCategories.join(', ');

      if (exportFormat === 'pdf') {
        await exportArchivedItemsToPdf({
          items: exportCandidateItems,
          module,
          periodLabel: `${exportPeriodLabel} (${selectedCatsLabel})`,
          downloadedBy: currentUser?.name || 'Administrator',
          downloadedRole: currentUser?.role === 'admin' ? 'Head Admin' : (currentUser?.role || 'admin'),
        });
        showNotification(`Laporan Audit Arsip PDF (${exportPeriodLabel}) berhasil diunduh!`, 'success');
      } else {
        const payload = {
          judul: `Laporan Audit & Inventarisasi Arsip Berkas ${module}`,
          yayasan: 'Sistem Informasi Terpadu Yayasan BOAS & Yayasan RUTH',
          modul: module,
          periode: exportPeriodLabel,
          kategori_terpilih: selectedExportCategories,
          ringkasan_kategori: selectedCatsLabel,
          tanggal_unduh: new Date().toISOString(),
          diunduh_oleh: currentUser?.name || 'Administrator',
          peran_pengunduh: currentUser?.role === 'admin' ? 'Head Admin' : (currentUser?.role || 'Head Admin'),
          total_berkas: exportCandidateItems.length,
          data: exportCandidateItems,
        };

        const cleanName = exportPeriodLabel
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit-arsip-${module.toLowerCase()}-${cleanName || 'export'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showNotification(`File JSON Audit Arsip (${exportCandidateItems.length} data) berhasil diunduh!`, 'success');
      }

      void logExportAudit({
        format: exportFormat === 'pdf' ? 'PDF' : 'JSON',
        entityType: `Arsip ${module}`,
        details: `Ekspor data Arsip ${module} (${exportFormat.toUpperCase()}) periode ${exportPeriodLabel} — ${exportCandidateItems.length} berkas`,
      });

      setIsExportModalOpen(false);
    } catch (err: any) {
      console.error('Error exporting archive:', err);
      showNotification(`Gagal mengunduh arsip: ${err.message || 'Terjadi kesalahan sistem'}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const getCategoryBadgeClass = (category: string) => {
    switch (category) {
      case 'Penjadwalan Klien':
        return 'bg-purple-100 text-[#3E0F8D] border-purple-200';
      case 'Calon Konselor':
        return 'bg-blue-100 text-blue-900 border-blue-200';
      case 'Laporan Sesi Konseling':
        return 'bg-indigo-100 text-indigo-900 border-indigo-200';
      case 'Formulir Klien':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      case 'Data Pengasuh':
        return 'bg-emerald-100 text-emerald-900 border-emerald-200';
      case 'Data Bayi':
        return 'bg-cyan-100 text-cyan-900 border-cyan-200';
      case 'Jadwal Pengasuh':
        return 'bg-teal-100 text-teal-900 border-teal-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const formatTimestamp = (iso?: string) => {
    if (!iso) return '-';
    try {
      const d = new Date(iso);
      return d.toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <div 
          id="archive-toast-notification"
          className={`fixed top-5 right-5 z-50 flex items-center space-x-2 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold transition-all ${
            notification.type === 'success' 
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300' 
              : 'bg-red-50 text-red-900 border-red-300'
          }`}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <FolderArchive className="w-7 h-7 text-[#3E0F8D]" />
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">
                {module === 'BOAS' ? 'Arsip Berkas BOAS' : 'Arsip Berkas RUTH'}
              </h2>
              <span className="bg-amber-100 text-amber-900 border border-amber-200 text-xs px-2.5 py-0.5 rounded-full font-bold">
                {selectedMonthFolder
                  ? `${filteredItems.length} Data di ${formatMonthLabel(selectedMonthFolder)}`
                  : `${availableArchiveMonths.length} Folder Bulanan • ${safeItems.length} Data Diarsipkan`}
              </span>
            </div>
            <p className="text-sm text-gray-600 max-w-3xl">
              {module === 'BOAS'
                ? 'Sistem folder otomatis per bulan untuk penyimpanan aman data klien, konselor, catatan riwayat sesi, dan formulir intake terarsip.'
                : 'Sistem folder otomatis per bulan untuk penyimpanan aman data pengasuh, riwayat bayi, dan jadwal jaga terarsip.'}
            </p>
          </div>

          {/* Top action buttons: Restore & Trash icons + Download button kept on top */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onBulkRestore && (
              <button
                id="btn-archive-bulk-restore"
                type="button"
                disabled={selectedIds.size === 0 || isBulkProcessing}
                onClick={() => setBulkActionModal('restore')}
                className={`flex items-center space-x-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  selectedIds.size > 0
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs cursor-pointer'
                    : 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                title={selectedIds.size > 0 ? `Pulihkan ${selectedIds.size} berkas terpilih` : 'Centang berkas di samping untuk memulihkan'}
              >
                <RotateCcw className="w-4 h-4" />
                {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
              </button>
            )}
            {onBulkPermanentDelete && (
              <button
                id="btn-archive-bulk-delete"
                type="button"
                disabled={selectedIds.size === 0 || isBulkProcessing}
                onClick={() => setBulkActionModal('delete')}
                className={`flex items-center space-x-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  selectedIds.size > 0
                    ? 'bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-xs cursor-pointer'
                    : 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                title={selectedIds.size > 0 ? `Hapus permanen ${selectedIds.size} berkas terpilih` : 'Centang berkas di samping untuk menghapus permanen'}
              >
                <Trash2 className="w-4 h-4" />
                {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
              </button>
            )}
            <button
              id="btn-export-archive-audit"
              type="button"
              onClick={handleOpenTopExportModal}
              className="flex items-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#E4DA72]" />
              <span>Unduh Laporan Audit Arsip (PDF / JSON)</span>
            </button>
            <span className="text-xs bg-purple-50 text-[#3E0F8D] border border-purple-200 px-3 py-2 rounded-xl font-medium hidden sm:flex items-center space-x-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Arsip Terproteksi</span>
            </span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar with Parity */}
      <div className="bg-white p-4 rounded-2xl shadow-xs border border-gray-200">
        <SearchFilterBar
          searchId="archive-search-input"
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder={
            selectedMonthFolder
              ? "Cari judul, ID, kategori, atau alasan di folder ini..."
              : "Cari nama folder bulan, judul, ID, atau kategori arsip..."
          }
          activeFiltersCount={activeFiltersCount}
          onResetFilters={handleResetFilters}
          activeFilterChips={activeFilterChips}
          title={selectedMonthFolder ? `Filter Arsip ${formatMonthLabel(selectedMonthFolder)}` : "Filter Pencarian Arsip"}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            <FilterColumn title="KATEGORI ARSIP">
              <FilterSelect
                label="Kategori Berkas"
                value={selectedCategory}
                onChange={setSelectedCategory}
                options={categories.map((c) => ({ label: c, value: c }))}
              />
            </FilterColumn>

            <FilterColumn title="BULAN ARSIP">
              <FilterSelect
                label="Pilih Bulan"
                value={filterMonth}
                onChange={(v) => {
                  setFilterMonth(v);
                  if (v !== 'ALL') setSelectedMonthFolder(v);
                  else setSelectedMonthFolder(null);
                }}
                options={[
                  { label: 'Semua Bulan (All Months)', value: 'ALL' },
                  ...availableArchiveMonths.map((ym) => ({
                    label: `${formatMonthLabel(ym)}${ym === currentYM ? ' (Bulan Ini)' : ''}`,
                    value: ym,
                  })),
                ]}
              />
            </FilterColumn>

            <FilterColumn title="URUTKAN DATA">
              <FilterSelect
                label="Urutkan Berdasarkan"
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { label: 'Terbaru Diarsipkan', value: 'latest' },
                  { label: 'Terlama Diarsipkan', value: 'oldest' },
                  { label: 'Judul / Nama (A - Z)', value: 'title_asc' },
                ]}
              />
            </FilterColumn>
          </div>
        </SearchFilterBar>
      </div>

      {/* ========================================================================= */}
      {/* 1. FOLDER SYSTEM GRID (WHEN NO MONTH FOLDER IS OPENED)                     */}
      {/* ========================================================================= */}
      {!selectedMonthFolder && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-3">
              {visibleScopeIds.length > 0 && (
                <label className="flex items-center space-x-2 text-xs font-bold text-[#3E0F8D] bg-white px-3 py-1.5 rounded-xl border border-purple-200 cursor-pointer select-none">
                  <input
                    id="checkbox-archive-select-all-folders"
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
                <span>Daftar Folder Arsip Bulanan</span>
              </h3>
            </div>
            <span className="text-xs text-gray-500">
              Folder dibuat otomatis per bulan • Klik folder untuk membuka berkas arsip
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredFolderSummaries.map((summary) => {
              const isCurrent = summary.monthKey === currentYM;
              const monthIds = getMonthItemIds(summary.monthKey);
              const selectedInMonth = monthIds.filter((id) => selectedIds.has(id)).length;
              const allInMonthSelected = monthIds.length > 0 && selectedInMonth === monthIds.length;

              return (
                <div
                  key={summary.monthKey}
                  id={`folder-archive-card-${summary.monthKey}`}
                  className={`bg-white rounded-2xl border transition-all p-5 flex flex-col justify-between group cursor-pointer ${
                    allInMonthSelected
                      ? 'border-[#3E0F8D] ring-2 ring-[#9564DD]/30 shadow-md'
                      : 'border-gray-200 hover:border-[#3E0F8D] hover:shadow-md'
                  }`}
                  onClick={() => setSelectedMonthFolder(summary.monthKey)}
                >
                  <div>
                    {/* Top row: always-visible checkbox + folder icon + TOP RIGHT DOWNLOAD AUDIT BUTTON */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2">
                        <div onClick={(e) => e.stopPropagation()} className="flex items-center">
                          <input
                            type="checkbox"
                            checked={allInMonthSelected}
                            disabled={monthIds.length === 0}
                            onChange={() => toggleSelectMonthFolder(summary.monthKey)}
                            aria-label={`Pilih folder ${summary.label}`}
                            className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer disabled:opacity-40"
                          />
                        </div>
                        <div className="p-3 rounded-xl bg-purple-50 group-hover:bg-[#3E0F8D] text-[#3E0F8D] group-hover:text-white transition-colors">
                          <Folder className="w-6 h-6" />
                        </div>
                      </div>

                      {/* Top right download audit button */}
                      <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          id={`btn-download-folder-archive-${summary.monthKey}`}
                          type="button"
                          onClick={(e) => handleOpenExportForFolder(summary.monthKey, e)}
                          className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-[#3E0F8D] text-[#3E0F8D] hover:text-white border border-purple-200 hover:border-[#3E0F8D] text-xs font-bold transition-all shadow-2xs cursor-pointer"
                          title={`Unduh Laporan Audit Arsip ${summary.label} (PDF/JSON)`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Unduh Audit</span>
                        </button>

                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          isCurrent 
                            ? 'bg-amber-100 text-amber-900 border border-amber-200' 
                            : 'bg-purple-100 text-[#3E0F8D]'
                        }`}>
                          {selectedInMonth > 0 ? `${selectedInMonth}/` : ''}{summary.totalItems} Berkas
                        </span>
                      </div>
                    </div>

                    <h4 className="font-extrabold text-gray-900 text-base mt-3.5 leading-snug group-hover:text-[#3E0F8D] transition-colors">
                      Folder Arsip: {summary.label}
                    </h4>

                    {isCurrent && (
                      <span className="inline-block mt-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Bulan Berjalan
                      </span>
                    )}

                    {/* Breakdown category badges */}
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      {Object.entries(summary.catCountMap).slice(0, 3).map(([cat, count]) => (
                        <span 
                          key={cat}
                          className="px-2 py-0.5 rounded-md bg-gray-50 text-gray-700 border border-gray-200 font-medium"
                        >
                          {cat}: {count}
                        </span>
                      ))}
                      {Object.keys(summary.catCountMap).length > 3 && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-50 text-[#3E0F8D] font-bold">
                          +{Object.keys(summary.catCountMap).length - 3} lainnya
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                    <span>
                      {summary.latestItem?.archived_at
                        ? `Terakhir: ${new Date(summary.latestItem.archived_at).toLocaleDateString('id-ID')}`
                        : 'Belum ada berkas'}
                    </span>
                    <span className="font-bold text-[#3E0F8D] flex items-center space-x-1 group-hover:translate-x-1 transition-transform">
                      <span>Buka Folder Arsip</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredFolderSummaries.length === 0 && (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-dashed border-gray-300 p-8">
                <Archive className="w-12 h-12 text-purple-300 mx-auto mb-3" />
                <h4 className="text-base font-bold text-gray-800">Tidak Ada Folder Arsip yang Cocok</h4>
                <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                  Coba sesuaikan kata kunci pencarian atau reset filter di bagian atas.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. INSIDE A MONTHLY ARCHIVE FOLDER (RECORDS LIST)                         */}
      {/* ========================================================================= */}
      {selectedMonthFolder && (
        <div className="space-y-4">
          {/* Back button and folder header bar */}
          <div className="bg-purple-50 rounded-2xl p-4 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                id="btn-back-to-archive-folders"
                onClick={() => setSelectedMonthFolder(null)}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-white text-gray-700 hover:text-[#3E0F8D] hover:bg-purple-100 border border-purple-200 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Daftar Folder</span>
              </button>

              <div className="flex items-center space-x-2">
                <FolderOpen className="w-5 h-5 text-[#3E0F8D]" />
                <span className="font-bold text-sm text-[#3E0F8D]">
                  Folder Arsip: {formatMonthLabel(selectedMonthFolder)}
                </span>
                <span className="text-xs font-bold text-purple-800 bg-purple-200/70 px-2 py-0.5 rounded-full">
                  {filteredItems.length} Berkas
                </span>
              </div>
            </div>

            {/* Top Right Restore & Trash Icons + Download Audit in Folder Header */}
            <div className="flex flex-wrap items-center gap-2">
              {onBulkRestore && (
                <button
                  id="btn-folder-archive-bulk-restore"
                  type="button"
                  disabled={selectedIds.size === 0 || isBulkProcessing}
                  onClick={() => setBulkActionModal('restore')}
                  className={`flex items-center space-x-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                    selectedIds.size > 0
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs cursor-pointer'
                      : 'bg-white text-gray-400 border-purple-200 cursor-not-allowed'
                  }`}
                  title={selectedIds.size > 0 ? `Pulihkan ${selectedIds.size} berkas terpilih` : 'Centang berkas di bawah untuk memulihkan'}
                >
                  <RotateCcw className="w-4 h-4" />
                  {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
                </button>
              )}
              {onBulkPermanentDelete && (
                <button
                  id="btn-folder-archive-bulk-delete"
                  type="button"
                  disabled={selectedIds.size === 0 || isBulkProcessing}
                  onClick={() => setBulkActionModal('delete')}
                  className={`flex items-center space-x-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                    selectedIds.size > 0
                      ? 'bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-xs cursor-pointer'
                      : 'bg-white text-gray-400 border-purple-200 cursor-not-allowed'
                  }`}
                  title={selectedIds.size > 0 ? `Hapus permanen ${selectedIds.size} berkas terpilih` : 'Centang berkas di bawah untuk menghapus permanen'}
                >
                  <Trash2 className="w-4 h-4" />
                  {selectedIds.size > 0 && <span>{selectedIds.size}</span>}
                </button>
              )}
              <button
                id="btn-download-active-folder-archive"
                type="button"
                onClick={() => handleOpenExportForFolder(selectedMonthFolder)}
                className="flex items-center space-x-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#E4DA72]" />
                <span>Unduh Audit {formatMonthLabel(selectedMonthFolder)}</span>
              </button>
            </div>
          </div>

          {/* Archived Records List */}
          <div className="bg-white rounded-2xl shadow-xs border border-gray-200 overflow-hidden">
            {filteredItems.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
                  <Archive className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-gray-900">
                  Tidak Ada Berkas Arsip di Folder Ini
                </h3>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Coba sesuaikan kata kunci pencarian atau kategori pada filter di atas.
                </p>
              </div>
            ) : (
              <div>
                <div className="px-4 sm:px-5 py-2.5 bg-purple-50/50 border-b border-gray-100 flex items-center justify-between text-xs">
                  <label className="flex items-center space-x-3 font-bold text-[#3E0F8D] cursor-pointer select-none">
                    <input
                      id="btn-archive-select-all"
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer"
                    />
                    <span>Pilih Semua ({filteredItems.length})</span>
                  </label>
                  {selectedIds.size > 0 && (
                    <span className="font-bold text-[#3E0F8D] bg-purple-100 px-2.5 py-0.5 rounded-full">
                      {selectedIds.size} dipilih
                    </span>
                  )}
                </div>
                <div className="divide-y divide-gray-100">
                {filteredItems.map((item) => {
                  const isChecked = selectedIds.has(item.id);
                  return (
                  <div 
                    key={item.id}
                    id={`archive-card-${item.id}`}
                    className={`p-4 sm:p-5 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                      isChecked ? 'bg-purple-50/60' : 'hover:bg-gray-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1 w-full">
                      <div className="pt-1 shrink-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectItem(item.id)}
                          aria-label={`Pilih ${item.title}`}
                          className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${getCategoryBadgeClass(item.category)}`}>
                            {item.category}
                          </span>
                          <span className="text-xs font-mono text-gray-400">
                            ID: {item.original_id}
                          </span>
                          <span className="text-xs text-gray-400 flex items-center space-x-1">
                            <Clock className="w-3 h-3" />
                            <span>{formatTimestamp(item.archived_at)}</span>
                          </span>
                        </div>

                      <h4 className="text-sm font-bold text-gray-900 truncate">
                        {maskPHI(item.title, isMaskedPHI)}
                      </h4>

                      <p className="text-xs text-gray-600 line-clamp-2">
                        {maskPHI(item.subtitle, isMaskedPHI)}
                      </p>

                      {item.reason && (
                        <div className="text-[11px] text-amber-800 bg-amber-50/80 px-2.5 py-1 rounded-lg border border-amber-100 inline-block">
                          <span className="font-semibold">Catatan Arsip:</span> {maskPHI(item.reason, isMaskedPHI)}
                        </div>
                      )}

                      <div className="text-[11px] text-gray-400">
                        Diarsipkan oleh: <span className="font-medium text-gray-600">{item.archived_by || 'Sistem'}</span>
                      </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div
                      className="flex items-center space-x-2 shrink-0 self-end md:self-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        id={`btn-inspect-archive-${item.id}`}
                        onClick={() => setInspectItem(item)}
                        className="flex items-center space-x-1 px-3 py-1.5 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
                        title="Lihat Snapshot Data Arsip"
                      >
                        <Eye className="w-3.5 h-3.5 text-gray-500" />
                        <span>Lihat Detail</span>
                      </button>

                      <button
                        id={`btn-restore-archive-${item.id}`}
                        disabled={actionLoadingId === item.id}
                        onClick={() => setRestoreTarget(item)}
                        className="flex items-center space-x-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl transition-all shadow-xs cursor-pointer disabled:opacity-50"
                        title="Pulihkan data kembali ke tabel aktif"
                      >
                        <RotateCcw className={`w-3.5 h-3.5 ${actionLoadingId === item.id ? 'animate-spin' : ''}`} />
                        <span>Pulihkan</span>
                      </button>

                      {onPermanentDelete && (
                        <button
                          id={`btn-delete-perm-archive-${item.id}`}
                          disabled={actionLoadingId === item.id}
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-gray-400 hover:text-red-700 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                          title="Hapus Permanen dari Basis Data"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Snapshot Inspect Modal */}
      {inspectItem && (
        <div 
          id="archive-inspect-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col border border-gray-200 overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-purple-50/50">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <Archive className="w-5 h-5 text-[#3E0F8D]" />
                  <h3 className="text-base font-bold text-[#3E0F8D]">
                    Snapshot Berkas Arsip: {maskPHI(inspectItem.title, isMaskedPHI)}
                  </h3>
                </div>
                <div className="flex items-center space-x-2 text-xs text-gray-500">
                  <span className={`px-2 py-0.5 rounded font-bold border ${getCategoryBadgeClass(inspectItem.category)}`}>
                    {inspectItem.category}
                  </span>
                  <span>•</span>
                  <span>Diarsipkan: {formatTimestamp(inspectItem.archived_at)}</span>
                  <span>•</span>
                  <span>Oleh: {inspectItem.archived_by}</span>
                </div>
              </div>

              <button
                id="close-archive-modal-btn"
                onClick={() => setInspectItem(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-2">
                <h5 className="font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                  Rincian Atribut Berkas
                </h5>
                <div className="bg-gray-50 rounded-xl p-3 border border-gray-200 space-y-2">
                  {Object.entries(inspectItem.data || {}).map(([key, val]) => {
                    if (typeof val === 'object' && val !== null) {
                      return (
                        <div key={key} className="flex flex-col space-y-1">
                          <span className="font-semibold text-gray-600 font-mono text-[11px]">{key}:</span>
                          <pre className="bg-white p-2 rounded border border-gray-200 text-[10px] overflow-x-auto">
                            {JSON.stringify(val, null, 2)}
                          </pre>
                        </div>
                      );
                    }
                    return (
                      <div key={key} className="flex flex-col sm:flex-row sm:items-center justify-between py-1 border-b border-gray-100 last:border-b-0 text-[11px]">
                        <span className="font-semibold text-gray-600 font-mono">{key}:</span>
                        <span className="text-gray-900 font-medium break-all sm:text-right">{maskPHI(String(val), isMaskedPHI)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {inspectItem.reason && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900">
                  <span className="font-bold">Alasan Pengarsipan:</span> {inspectItem.reason}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end space-x-2">
              <button
                id="modal-cancel-btn"
                onClick={() => setInspectItem(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
              >
                Tutup
              </button>

              {onPermanentDelete && (
                <button
                  id="modal-delete-perm-btn"
                  onClick={() => setDeleteTarget(inspectItem)}
                  className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Permanen</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {restoreTarget && (
        <div 
          id="archive-restore-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-gray-900">
                  Konfirmasi Pemulihan Berkas
                </h3>
                <span className="text-xs text-gray-500">
                  Kembalikan berkas ke modul aktif
                </span>
              </div>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              Apakah Anda yakin ingin memulihkan berkas{' '}
              <strong className="text-gray-900 font-bold">"{maskPHI(restoreTarget.title, isMaskedPHI)}"</strong>{' '}
              kembali ke modul aktif <span className="font-bold text-[#3E0F8D]">{restoreTarget.category}</span>? Data akan langsung muncul pada tabel aktif.
            </p>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setRestoreTarget(null)}
                disabled={actionLoadingId === restoreTarget.id}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmRestore}
                disabled={actionLoadingId === restoreTarget.id}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${actionLoadingId === restoreTarget.id ? 'animate-spin' : ''}`} />
                <span>Ya, Pulihkan Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Permanent Confirmation Modal */}
      {deleteTarget && (
        <div 
          id="archive-delete-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-red-100 text-red-600">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Hapus Permanen dari Arsip
                  </h3>
                  <span className="text-[11px] font-bold text-red-800 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                    Peringatan Penghapusan Permanen
                  </span>
                </div>
              </div>
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={actionLoadingId === deleteTarget.id}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3">
              <p className="text-sm text-gray-700">
                Apakah Anda yakin ingin menghapus permanen berkas{' '}
                <span className="font-bold text-gray-900 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                  {maskPHI(deleteTarget.title, isMaskedPHI)}
                </span>{' '}
                dari <span className="font-bold text-gray-900">Arsip {module}</span>?
              </p>

              <div className="p-3 bg-red-50 rounded-xl border border-red-200 flex items-start space-x-2 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <p>
                  <span className="font-bold">PERINGATAN:</span> Tindakan ini bersifat permanen dan{' '}
                  <span className="font-bold underline">tidak dapat dibatalkan</span>. Data akan dihapus sepenuhnya dari basis data dan tidak dapat dipulihkan kembali.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={actionLoadingId === deleteTarget.id}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmPermanentDelete}
                disabled={actionLoadingId === deleteTarget.id}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Permanen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Restore / Delete Confirmation Modal */}
      {bulkActionModal && (
        <div
          id="archive-bulk-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-gray-200 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-2.5">
                <div
                  className={`p-2 rounded-xl ${
                    bulkActionModal === 'restore'
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-red-100 text-red-600'
                  }`}
                >
                  {bulkActionModal === 'restore' ? (
                    <RotateCcw className="w-5 h-5" />
                  ) : (
                    <Trash2 className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    {bulkActionModal === 'restore'
                      ? `Pulihkan ${selectedIds.size} Berkas Terpilih`
                      : `Hapus Permanen ${selectedIds.size} Berkas Terpilih`}
                  </h3>
                  <span className="text-xs text-gray-500">
                    Arsip {module} • Tindakan massal
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBulkActionModal(null)}
                disabled={isBulkProcessing}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-gray-700 leading-relaxed">
              {bulkActionModal === 'restore' ? (
                <>
                  Apakah Anda yakin ingin memulihkan{' '}
                  <strong className="text-gray-900">{selectedIds.size} berkas arsip terpilih</strong>{' '}
                  kembali ke modul aktif masing-masing?
                </>
              ) : (
                <>
                  Apakah Anda yakin ingin menghapus secara permanen{' '}
                  <strong className="text-red-700">{selectedIds.size} berkas arsip terpilih</strong> dari{' '}
                  <strong>Arsip {module}</strong>? Data yang dihapus permanen tidak dapat dikembalikan.
                </>
              )}
            </p>

            {bulkActionModal === 'delete' && (
              <div className="p-3 bg-red-50 rounded-xl border border-red-200 flex items-start space-x-2 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>Tindakan ini permanen dan akan langsung menghapus seluruh berkas terpilih dari database.</span>
              </div>
            )}

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setBulkActionModal(null)}
                disabled={isBulkProcessing}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                id="btn-confirm-archive-bulk-action"
                type="button"
                onClick={handleConfirmBulkAction}
                disabled={isBulkProcessing}
                className={`flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 ${
                  bulkActionModal === 'restore'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {bulkActionModal === 'restore' ? (
                  <RotateCcw className={`w-3.5 h-3.5 ${isBulkProcessing ? 'animate-spin' : ''}`} />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBulkProcessing
                    ? 'Memproses...'
                    : bulkActionModal === 'restore'
                    ? `Ya, Pulihkan (${selectedIds.size})`
                    : `Ya, Hapus Permanen (${selectedIds.size})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EXPORT AUDIT MODAL WITH SELECT OPTIONS                                    */}
      {/* ========================================================================= */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#3E0F8D] to-[#591CBE] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Download className="w-5 h-5 text-[#E4DA72]" />
                <div>
                  <h3 className="text-sm font-bold">Unduh Laporan Audit Arsip {module}</h3>
                  <p className="text-[11px] text-purple-200">
                    Ekspor inventarisasi dan jejak audit berkas yang diarsipkan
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
              {/* 1. Format Selection as SELECT OPTION */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">
                  1. Pilih Format Unduhan *
                </label>
                <select
                  id="archive-export-format-select"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'pdf' | 'json')}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                >
                  <option value="pdf">Dokumen Resmi PDF (.pdf) — Dengan Kop Surat Resmi {module}</option>
                  <option value="json">Dataset Terstruktur JSON (.json) — Data Mentah Lengkap</option>
                </select>
              </div>

              {exportFormat === 'pdf' && (
                <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl text-[11px] text-purple-950 flex items-start space-x-2">
                  <ShieldCheck className="w-4 h-4 text-[#3E0F8D] shrink-0 mt-0.5" />
                  <div className="leading-snug">
                    <strong className="font-bold">Kop Surat Resmi Yayasan ({module}):</strong>
                    <p className="mt-0.5 text-purple-900/80">
                      Bagian atas PDF otomatis menyertakan kop surat resmi{' '}
                      {module === 'RUTH'
                        ? 'Yayasan Rumah Tumbuh Harapan Bandung'
                        : 'BOAS Peduli Generasi'}
                      .
                    </p>
                  </div>
                </div>
              )}

              {/* 2. Range Selection as SELECT OPTION (as explicitly requested by user) */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">
                  2. Filter Rentang Waktu Arsip *
                </label>
                <select
                  id="archive-export-range-type-select"
                  value={rangeType}
                  onChange={(e) => setRangeType(e.target.value as 'monthly' | 'custom' | 'all')}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                >
                  <option value="monthly">Per Bulan (Pilihan Bulan Otomatis)</option>
                  <option value="custom">Rentang Tanggal Khusus (Dari - Sampai)</option>
                  <option value="all">Semua Riwayat (All Time / Seluruh Berkas)</option>
                </select>

                {rangeType === 'monthly' && (
                  <div className="space-y-1.5 mt-2.5">
                    <label className="block font-semibold text-gray-700 text-[11px]">
                      Pilih Bulan Arsip:
                    </label>
                    <select
                      id="archive-export-month-select"
                      value={selectedExportMonth}
                      onChange={(e) => setSelectedExportMonth(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                    >
                      {availableArchiveMonths.map((ym) => (
                        <option key={ym} value={ym}>
                          {formatMonthLabel(ym)} {ym === currentYM ? '— (Bulan Ini)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {rangeType === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 mt-2.5">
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
                )}
              </div>

              {/* 3. Category Filter as CHECKBOXES */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-gray-800 text-xs">
                    3. Tipe Data Arsip yang Ingin Diunduh *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedExportCategories.length === distinctDataTypes.length) {
                        setSelectedExportCategories([]);
                      } else {
                        setSelectedExportCategories([...distinctDataTypes]);
                      }
                    }}
                    className="text-[11px] font-bold text-[#3E0F8D] hover:underline cursor-pointer"
                  >
                    {selectedExportCategories.length === distinctDataTypes.length
                      ? 'Batal Pilih Semua'
                      : 'Pilih Semua'}
                  </button>
                </div>

                <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-2.5">
                  <p className="text-[11px] text-gray-500">
                    Centang tipe data arsip yang ingin dimasukkan ke dalam berkas unduhan:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {distinctDataTypes.map((catName) => {
                      const isChecked = selectedExportCategories.includes(catName);
                      const countInItems = safeItems.filter((it) => it.category === catName).length;

                      return (
                        <label
                          key={catName}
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
                              onChange={() => toggleExportCategory(catName)}
                              className="w-4 h-4 rounded text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 cursor-pointer shrink-0"
                            />
                            <span className="text-xs font-semibold truncate">{catName}</span>
                          </div>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ml-1.5 ${
                              isChecked ? 'bg-purple-200/80 text-[#3E0F8D]' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {countInItems}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {selectedExportCategories.length === 0 && (
                    <div className="text-[11px] text-rose-600 font-semibold flex items-center space-x-1 pt-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Harap centang minimal 1 tipe data arsip untuk diunduh.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Preview Summary Box */}
              <div className="p-3.5 bg-purple-50/60 rounded-xl border border-purple-200 text-[11px] text-purple-950 space-y-1.5">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-[#3E0F8D] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-700 inline" />
                    <span>Ringkasan Data Siap Diunduh</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-900 font-extrabold text-[11px]">
                    {exportCandidateItems.length} Berkas Ditemukan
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
                    <span className="text-gray-400">Tipe Data Terpilih:</span>{' '}
                    <strong className="text-[#3E0F8D]">
                      {selectedExportCategories.length === distinctDataTypes.length
                        ? 'Semua Tipe Data'
                        : selectedExportCategories.length === 0
                        ? 'Belum Ada Dipilih'
                        : selectedExportCategories.join(', ')}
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
                disabled={isExporting || exportCandidateItems.length === 0 || selectedExportCategories.length === 0}
                onClick={handleExecuteArchiveExport}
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
    </div>
  );
};
