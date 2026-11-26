import React, { useState } from 'react';
import { 
  FileText, 
  Search, 
  Plus, 
  Edit3, 
  Archive, 
  Clock, 
  Calendar, 
  UserCheck, 
  Folder, 
  FolderPlus, 
  ArrowLeft, 
  ChevronRight, 
  CheckCircle2, 
  X, 
  AlertCircle,
  FolderOpen,
  Trash2,
  FileDown,
  Download,
  Sparkles,
  Lock,
  Users
} from 'lucide-react';
import { LaporanSesiKonseling, FolderKlien, PenjadwalanKlien, DaftarKonselor, UserAccount } from '../../types';
import { formatDate, maskPHI } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { exportLogbookToPdf } from '../../utils/pdfExport';
import { logExportAudit } from '../../utils/authFetch';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface LaporanSesiKonselingViewProps {
  data: LaporanSesiKonseling[];
  folders?: FolderKlien[];
  penjadwalanKlien?: PenjadwalanKlien[];
  daftarKonselor?: DaftarKonselor[];
  currentUser?: UserAccount;
  onAddFolder?: (folder: Omit<FolderKlien, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEditFolder?: (folderId: string, updates: Partial<FolderKlien>) => Promise<void>;
  onDeleteFolder?: (folderId: string) => Promise<void>;
  onAdd: (item: Omit<LaporanSesiKonseling, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<LaporanSesiKonseling>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
}

export const LaporanSesiKonselingView: React.FC<LaporanSesiKonselingViewProps> = ({
  data,
  folders = [],
  penjadwalanKlien = [],
  daftarKonselor = [],
  currentUser,
  onAddFolder,
  onEditFolder,
  onDeleteFolder,
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  isMaskedPHI,
  canEdit,
  canDelete = false,
}) => {
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderKlien | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSesiLanjutan, setFilterSesiLanjutan] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('session_order');

  // Foldering Navigation State
  const [selectedFolder, setSelectedFolder] = useState<FolderKlien | null>(null);

  // Folder Modal State
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderData, setNewFolderData] = useState({
    klien_id: '',
    nama_klien: '',
    nama_folder: '',
    catatan: '',
    pj_konselor: '',
    allowed_counselors: [] as string[],
  });

  // Folder Access Settings Modal State
  const [accessFolderTarget, setAccessFolderTarget] = useState<FolderKlien | null>(null);
  const [accessAllowedCounselors, setAccessAllowedCounselors] = useState<string[]>([]);
  const [isSavingFolderAccess, setIsSavingFolderAccess] = useState(false);

  // Session Log Modal State
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LaporanSesiKonseling | null>(null);

  // PDF Export State
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfSuccessMessage, setPdfSuccessMessage] = useState<string | null>(null);

  // Check if current user is a restricted clinical counselor (role: 'boas_counselor')
  const isRestrictedCounselor =
    currentUser?.role === 'boas_counselor' ||
    (currentUser?.role === 'counselor' && currentUser?.account_type !== 'admin') ||
    currentUser?.username?.toLowerCase() === 'kakeriska';
  const counselorName = (currentUser?.name || '').trim().toLowerCase();
  const counselorUsername = (currentUser?.username || '').trim().toLowerCase();

  // Strict helper to match counselor name / username / parts
  const isMatchingCounselor = (counselorField?: string): boolean => {
    if (!counselorField) return false;
    const cf = counselorField.trim().toLowerCase();
    if (!cf) return false;
    const usernameClean = counselorUsername.replace(/^kak/, '').trim();
    const nameParts = counselorName.split(/\s+/).filter((p) => p.length > 2 && p !== 'kak');
    return (
      cf.includes(counselorName) ||
      counselorName.includes(cf) ||
      cf.includes(counselorUsername) ||
      counselorUsername.includes(cf) ||
      (usernameClean.length > 2 && (cf.includes(usernameClean) || usernameClean.includes(cf))) ||
      nameParts.some((part) => cf.includes(part) || part.includes(cf))
    );
  };

  const defaultCounselor =
    currentUser?.name || (daftarKonselor.length > 0 ? daftarKonselor[0].nama : 'Konselor BOAS');

  const [formData, setFormData] = useState({
    jadwal_id: '',
    folder_id: '',
    klien_id: '',
    jam_mulai: '09:00',
    jam_selesai: '10:00', // 1 hour session default
    inisial_klien: '',
    tanggal: new Date().toISOString().split('T')[0],
    nama_konselor: defaultCounselor,
    keluhan_awal: '',
    hasil_konseling: '',
    intervensi: '', // NOT REQUIRED
    riwayat_obat: '', // Riwayat obat / pengobatan sebelumnya
    sesi_lanjutan: 'Ya' as 'Ya' | 'Tidak',
    alasan_keterangan: '',
    catatan: '',
    sesi_ke: 1,
  });

  // Helper to parse jam_sesi like "09:00 - 10:00" into jam_mulai and jam_selesai (1 hour default)
  const parseJamSesi = (jamSesi?: string): { jam_mulai: string; jam_selesai: string } => {
    if (!jamSesi) return { jam_mulai: '09:00', jam_selesai: '10:00' };
    const parts = jamSesi.split('-').map((s) => s.trim());
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return { jam_mulai: parts[0], jam_selesai: parts[1] };
    }
    return { jam_mulai: parts[0] || '09:00', jam_selesai: '10:00' };
  };

  // Helper to check if a folder is strictly assigned to this counselor
  const isFolderAssignedToCounselor = (f: FolderKlien): boolean => {
    if (!isRestrictedCounselor) return true; // Admins can see all folders

    // 1. Direct check on folder.pj_konselor
    if (f.pj_konselor && isMatchingCounselor(f.pj_konselor)) {
      return true;
    }

    // 1b. Check explicit shared folder access list (second/additional counselors)
    if (
      Array.isArray(f.allowed_counselors) &&
      f.allowed_counselors.some(
        (c) =>
          isMatchingCounselor(c) ||
          (currentUser?.id && String(c).trim() === String(currentUser.id).trim())
      )
    ) {
      return true;
    }

    // 2. Check linked client in penjadwalanKlien
    const linkedClient = penjadwalanKlien.find(
      (k) =>
        k.id === f.klien_id ||
        k.nama.trim().toLowerCase() === f.nama_klien.trim().toLowerCase()
    );
    if (linkedClient?.pj_konselor && isMatchingCounselor(linkedClient.pj_konselor)) {
      return true;
    }

    // 3. Check if any session log in this folder belongs to this counselor
    const hasLogByCounselor = data.some(
      (log) =>
        (log.folder_id === f.id || log.klien_id === f.klien_id) &&
        isMatchingCounselor(log.nama_konselor)
    );
    if (hasLogByCounselor) return true;

    return false;
  };

  // Only folders assigned to this counselor are accessible
  const accessibleFolders = folders.filter(isFolderAssignedToCounselor);

  // Keep selectedFolder synced with updated folders & revoke immediately if access removed
  React.useEffect(() => {
    if (!selectedFolder) return;
    const latest = folders.find((f) => f.id === selectedFolder.id);
    if (!latest || !isFolderAssignedToCounselor(latest)) {
      setSelectedFolder(null);
      return;
    }
    if (latest !== selectedFolder) {
      setSelectedFolder(latest);
    }
  }, [folders, selectedFolder, currentUser]);

  // Schedules available for selection (filtered strictly to assigned clients if restricted,
  // or matching the currently opened shared folder's client)
  const baseSchedules = isRestrictedCounselor
    ? penjadwalanKlien.filter((k) => isMatchingCounselor(k.pj_konselor))
    : penjadwalanKlien;

  const availableSchedules = selectedFolder
    ? penjadwalanKlien.filter(
        (k) =>
          k.id === selectedFolder.klien_id ||
          k.nama.trim().toLowerCase() === selectedFolder.nama_klien.trim().toLowerCase()
      )
    : baseSchedules;

  const isScheduleLogged = (jadwal: PenjadwalanKlien) =>
    data.some(
      (r) =>
        (r.jadwal_id && r.jadwal_id === jadwal.id) ||
        ((r.klien_id === jadwal.id ||
          r.inisial_klien.trim().toLowerCase() === jadwal.nama.trim().toLowerCase()) &&
          r.tanggal === (jadwal.tanggal_jadwal || jadwal.tgl_masuk))
    );

  const handleSelectJadwalForLog = (jadwalId: string) => {
    const selectedJadwal = penjadwalanKlien.find((k) => k.id === jadwalId);
    if (!selectedJadwal) {
      setFormData((prev) => ({ ...prev, jadwal_id: '' }));
      return;
    }

    const { jam_mulai, jam_selesai } = parseJamSesi(selectedJadwal.jam_sesi);
    const matchingFolder =
      selectedFolder ||
      folders.find(
        (f) =>
          f.klien_id === selectedJadwal.id ||
          f.nama_klien.trim().toLowerCase() === selectedJadwal.nama.trim().toLowerCase()
      );
    const clientLogsCount = data.filter(
      (r) =>
        r.klien_id === selectedJadwal.id ||
        r.inisial_klien.trim().toLowerCase() === selectedJadwal.nama.trim().toLowerCase()
    ).length;

    setFormData((prev) => ({
      ...prev,
      jadwal_id: selectedJadwal.id,
      folder_id: matchingFolder ? matchingFolder.id : prev.folder_id,
      klien_id: selectedJadwal.id,
      inisial_klien: selectedJadwal.nama,
      tanggal: selectedJadwal.tanggal_jadwal || selectedJadwal.tgl_masuk || prev.tanggal,
      jam_mulai: selectedJadwal.jam_mulai || jam_mulai,
      jam_selesai: selectedJadwal.jam_selesai || jam_selesai,
      nama_konselor: selectedJadwal.pj_konselor || defaultCounselor,
      sesi_ke: selectedJadwal.jumlah_sesi || clientLogsCount + 1,
      keluhan_awal:
        prev.keluhan_awal ||
        selectedJadwal.catatan_jadwal ||
        selectedJadwal.masalah_utama ||
        '',
    }));
  };

  // Handle client selection in folder modal
  const handleClientSelectInFolder = (klienId: string) => {
    const selected = penjadwalanKlien.find((k) => k.id === klienId);
    if (selected) {
      setNewFolderData({
        ...newFolderData,
        klien_id: selected.id,
        nama_klien: selected.nama,
        nama_folder: `Berkas Konseling - ${selected.nama}`,
      });
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderData.nama_folder.trim() || !newFolderData.klien_id) return;

    const assignedCounselor = isRestrictedCounselor
      ? (currentUser?.name || 'Kak Eriska')
      : (newFolderData.pj_konselor || currentUser?.name || 'Konselor BOAS');

    if (onAddFolder) {
      await onAddFolder({
        klien_id: newFolderData.klien_id,
        nama_klien: newFolderData.nama_klien,
        nama_folder: newFolderData.nama_folder,
        pj_konselor: assignedCounselor,
        catatan: newFolderData.catatan,
        allowed_counselors: newFolderData.allowed_counselors,
      });
    }
    setIsFolderModalOpen(false);
    setNewFolderData({
      klien_id: '',
      nama_klien: '',
      nama_folder: '',
      catatan: '',
      pj_konselor: '',
      allowed_counselors: [],
    });
  };

  const openFolderAccessModal = (folder: FolderKlien) => {
    setAccessFolderTarget(folder);
    setAccessAllowedCounselors(Array.isArray(folder.allowed_counselors) ? [...folder.allowed_counselors] : []);
  };

  const handleToggleAccessCounselor = (counselorNameVal: string) => {
    setAccessAllowedCounselors((prev) =>
      prev.some((c) => c.toLowerCase() === counselorNameVal.toLowerCase())
        ? prev.filter((c) => c.toLowerCase() !== counselorNameVal.toLowerCase())
        : [...prev, counselorNameVal]
    );
  };

  const handleSaveFolderAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessFolderTarget || !onEditFolder) return;
    setIsSavingFolderAccess(true);
    try {
      await onEditFolder(accessFolderTarget.id, {
        allowed_counselors: accessAllowedCounselors,
      });
      setAccessFolderTarget(null);
    } finally {
      setIsSavingFolderAccess(false);
    }
  };

  const openAddLogModal = () => {
    setEditingItem(null);
    const existingLogs = selectedFolder
      ? data.filter((r) => r.folder_id === selectedFolder.id || r.klien_id === selectedFolder.klien_id)
      : [];

    // Strictly restrict candidate schedules for restricted clinical counselors
    const candidateSchedules = isRestrictedCounselor
      ? (availableSchedules.length > 0 ? availableSchedules : baseSchedules)
      : (availableSchedules.length > 0 ? availableSchedules : penjadwalanKlien);
    const defaultJadwal =
      candidateSchedules.find((k) => !isScheduleLogged(k)) || candidateSchedules[0];

    if (defaultJadwal) {
      const { jam_mulai, jam_selesai } = parseJamSesi(defaultJadwal.jam_sesi);
      const matchingFolder =
        selectedFolder ||
        folders.find(
          (f) =>
            f.klien_id === defaultJadwal.id ||
            f.nama_klien.trim().toLowerCase() === defaultJadwal.nama.trim().toLowerCase()
        );
      setFormData({
        jadwal_id: defaultJadwal.id,
        folder_id: matchingFolder ? matchingFolder.id : '',
        klien_id: defaultJadwal.id,
        jam_mulai: defaultJadwal.jam_mulai || jam_mulai,
        jam_selesai: defaultJadwal.jam_selesai || jam_selesai,
        inisial_klien: defaultJadwal.nama,
        tanggal: defaultJadwal.tanggal_jadwal || defaultJadwal.tgl_masuk || new Date().toISOString().split('T')[0],
        nama_konselor: defaultJadwal.pj_konselor || (daftarKonselor.length > 0 ? daftarKonselor[0].nama : 'Konselor BOAS'),
        keluhan_awal: defaultJadwal.catatan_jadwal || defaultJadwal.masalah_utama || '',
        hasil_konseling: '',
        intervensi: '',
        riwayat_obat: '',
        sesi_lanjutan: 'Ya',
        alasan_keterangan: '',
        catatan: '',
        sesi_ke: defaultJadwal.jumlah_sesi || existingLogs.length + 1,
      });
    } else {
      setFormData({
        jadwal_id: '',
        folder_id: selectedFolder ? selectedFolder.id : '',
        klien_id: selectedFolder ? selectedFolder.klien_id : '',
        jam_mulai: '09:00',
        jam_selesai: '10:00',
        inisial_klien: selectedFolder ? selectedFolder.nama_klien : 'Klien',
        tanggal: new Date().toISOString().split('T')[0],
        nama_konselor: isRestrictedCounselor && currentUser?.name ? currentUser.name : (daftarKonselor.length > 0 ? daftarKonselor[0].nama : 'Konselor BOAS'),
        keluhan_awal: '',
        hasil_konseling: '',
        intervensi: '',
        riwayat_obat: '',
        sesi_lanjutan: 'Ya',
        alasan_keterangan: '',
        catatan: '',
        sesi_ke: existingLogs.length + 1,
      });
    }
    setIsLogModalOpen(true);
  };

  const openEditLogModal = (item: LaporanSesiKonseling) => {
    setEditingItem(item);
    const matchedJadwal =
      penjadwalanKlien.find((k) => k.id === item.jadwal_id) ||
      penjadwalanKlien.find(
        (k) =>
          (k.id === item.klien_id || k.nama.trim().toLowerCase() === item.inisial_klien.trim().toLowerCase()) &&
          (k.tanggal_jadwal || k.tgl_masuk) === item.tanggal
      );
    setFormData({
      jadwal_id: item.jadwal_id || matchedJadwal?.id || '',
      folder_id: item.folder_id || (selectedFolder ? selectedFolder.id : ''),
      klien_id: item.klien_id || (selectedFolder ? selectedFolder.klien_id : ''),
      jam_mulai: item.jam_mulai,
      jam_selesai: item.jam_selesai,
      inisial_klien: item.inisial_klien,
      tanggal: item.tanggal,
      nama_konselor: item.nama_konselor,
      keluhan_awal: item.keluhan_awal,
      hasil_konseling: item.hasil_konseling,
      intervensi: item.intervensi || '',
      riwayat_obat: item.riwayat_obat || '',
      sesi_lanjutan: item.sesi_lanjutan,
      alasan_keterangan: item.alasan_keterangan || '',
      catatan: item.catatan || '',
      sesi_ke: item.sesi_ke || 1,
    });
    setIsLogModalOpen(true);
  };

  const handleSubmitLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.keluhan_awal.trim() || !formData.hasil_konseling.trim()) return;

    if (editingItem) {
      await onEdit(editingItem.id, formData);
    } else {
      await onAdd(formData);
    }
    setIsLogModalOpen(false);
  };

  // Filter logs for selected folder
  const currentFolderLogs = selectedFolder
    ? data.filter(
        (r) =>
          r.folder_id === selectedFolder.id ||
          r.klien_id === selectedFolder.klien_id ||
          r.inisial_klien.toLowerCase() === selectedFolder.nama_klien.toLowerCase()
      )
    : data;

  const filteredLogs = currentFolderLogs.filter((r) => {
    const matchesSearch =
      r.nama_konselor.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.inisial_klien.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.keluhan_awal || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.hasil_konseling || '').toLowerCase().includes(searchTerm.toLowerCase());

    const matchesSesi =
      filterSesiLanjutan === 'ALL' || r.sesi_lanjutan === filterSesiLanjutan;

    return matchesSearch && matchesSesi;
  });

  const filteredFolders = accessibleFolders.filter((f) =>
    f.nama_folder.toLowerCase().includes(searchTerm.toLowerCase()) ||
    f.nama_klien.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Sorted logs inside current active folder
  const sortedFolderLogs = [...currentFolderLogs].sort((a, b) => {
    if (a.sesi_ke && b.sesi_ke) return a.sesi_ke - b.sesi_ke;
    return new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime();
  });

  const lastLog = sortedFolderLogs.length > 0 ? sortedFolderLogs[sortedFolderLogs.length - 1] : null;

  const linkedClient = selectedFolder
    ? penjadwalanKlien.find(
        (k) =>
          k.id === selectedFolder.klien_id ||
          k.nama.toLowerCase() === selectedFolder.nama_klien.toLowerCase()
      )
    : undefined;

  // A folder's counseling sessions are only finished/exportable when the latest session log explicitly marks sesi_lanjutan === 'Tidak'
  const isSessionFinished = Boolean(
    lastLog && lastLog.sesi_lanjutan === 'Tidak'
  );

  const handleExportPdf = async () => {
    if (!selectedFolder) return;
    try {
      setIsExportingPdf(true);
      await exportLogbookToPdf({
        folder: selectedFolder,
        logs: sortedFolderLogs,
        client: linkedClient,
      });
      void logExportAudit({
        format: 'PDF',
        entityType: 'Laporan Sesi Konseling',
        details: `Ekspor logbook konseling PDF untuk klien ${selectedFolder.nama_klien} (${sortedFolderLogs.length} sesi)`,
        recordId: selectedFolder.id,
      });
      setPdfSuccessMessage(`Logbook ${selectedFolder.nama_klien} berhasil diunduh sebagai PDF!`);
      setTimeout(() => setPdfSuccessMessage(null), 5000);
    } catch (err: any) {
      console.error('PDF export error:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleMarkLastSessionFinished = async () => {
    if (!lastLog) return;
    await onEdit(lastLog.id, {
      sesi_lanjutan: 'Tidak',
      alasan_keterangan: 'Rangkaian sesi konseling telah selesai (terminasi lengkap).',
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Laporan Konseling</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {selectedFolder ? `${currentFolderLogs.length} Catatan Sesi` : `${accessibleFolders.length} Folder Klien`}
              </span>
              {isRestrictedCounselor && (
                <span className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 flex items-center space-x-1">
                  <Lock className="w-3 h-3 text-amber-700" />
                  <span>Kerahasiaan Klien: Khusus Tugas {currentUser?.name}</span>
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Logbook Konselor Untuk Sesi Konseling
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
            {canEdit && !selectedFolder && (
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <button
                  id="btn-add-folder-klien"
                  onClick={() => {
                    if (baseSchedules.length > 0) {
                      handleClientSelectInFolder(baseSchedules[0].id);
                    }
                    setIsFolderModalOpen(true);
                  }}
                  className="flex items-center justify-center space-x-2 bg-purple-50 hover:bg-purple-100 text-[#3E0F8D] border border-purple-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer w-full sm:w-auto"
                >
                  <FolderPlus className="w-4 h-4 text-[#3E0F8D]" />
                  <span>Tambah Folder Klien</span>
                </button>
                <button
                  id="btn-add-sesi-log"
                  onClick={openAddLogModal}
                  className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer w-full sm:w-auto"
                >
                  <Plus className="w-4 h-4 text-[#E4DA72]" />
                  <span>Catat Sesi Konseling Baru</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-sesi-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder={
              selectedFolder
                ? 'Cari konselor, keluhan, hasil sesi...'
                : 'Cari nama folder atau nama klien...'
            }
            activeFiltersCount={
              [
                selectedFolder && filterSesiLanjutan !== 'ALL',
                sortBy !== 'session_order',
              ].filter(Boolean).length
            }
            onResetFilters={() => {
              setFilterSesiLanjutan('ALL');
              setSortBy('session_order');
            }}
            activeFilterChips={
              [
                selectedFolder && filterSesiLanjutan !== 'ALL'
                  ? {
                      key: 'lanjutan',
                      label: `Lanjutan: ${filterSesiLanjutan === 'Ya' ? 'Perlu' : 'Tidak'}`,
                      onRemove: () => setFilterSesiLanjutan('ALL'),
                    }
                  : null,
                sortBy !== 'session_order'
                  ? {
                      key: 'sort',
                      label: 'Urutan Kustom',
                      onRemove: () => setSortBy('session_order'),
                    }
                  : null,
              ].filter(Boolean) as FilterChip[]
            }
            title={selectedFolder ? 'Filter Sesi Konseling' : 'Filter Folder Klien'}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {selectedFolder && (
                <FilterColumn title="SESI LANJUTAN">
                  <FilterSelect
                    id="filter-sesi-select"
                    label="Status Sesi Lanjutan"
                    value={filterSesiLanjutan}
                    onChange={setFilterSesiLanjutan}
                    options={[
                      { label: 'Semua Sesi', value: 'ALL' },
                      { label: 'Perlu Sesi Lanjutan', value: 'Ya' },
                      { label: 'Tidak Perlu Sesi Lanjutan', value: 'Tidak' },
                    ]}
                  />
                </FilterColumn>
              )}

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={
                    selectedFolder
                      ? [
                          { label: 'Urutan Sesi (Sesi 1 -> Akhir)', value: 'session_order' },
                          { label: 'Sesi Terbaru (Paling Akhir)', value: 'latest' },
                          { label: 'Tanggal Sesi Terlama', value: 'oldest' },
                        ]
                      : [
                          { label: 'Standar Folder', value: 'session_order' },
                          { label: 'Nama Folder (A - Z)', value: 'name_asc' },
                          { label: 'Nama Klien (A - Z)', value: 'client_asc' },
                        ]
                  }
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* LIST OF FOLDERS (FOLDERING SYSTEM)                                        */}
      {/* ========================================================================= */}
      {!selectedFolder && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider flex items-center space-x-2">
              <FolderOpen className="w-4 h-4 text-[#3E0F8D]" />
              <span>Daftar Folder Berkas Klien</span>
            </h3>
            <span className="text-xs text-gray-500">
              Pilih folder untuk membuka logbook sesi konseling
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredFolders.map((folder) => {
              const sessionCount = data.filter(
                (r) =>
                  r.folder_id === folder.id ||
                  r.klien_id === folder.klien_id ||
                  r.inisial_klien.toLowerCase() === folder.nama_klien.toLowerCase()
              ).length;

              return (
                <div
                  key={folder.id}
                  className="bg-white rounded-2xl border border-gray-200 hover:border-[#3E0F8D] hover:shadow-md transition-all p-5 flex flex-col justify-between group cursor-pointer"
                  onClick={() => setSelectedFolder(folder)}
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div className="p-3 rounded-xl bg-purple-50 group-hover:bg-[#3E0F8D] text-[#3E0F8D] group-hover:text-white transition-colors">
                        <Folder className="w-6 h-6" />
                      </div>
                      <div className="flex items-center space-x-1" onClick={(e) => e.stopPropagation()}>
                        {onEditFolder && canEdit && (
                          <button
                            type="button"
                            onClick={() => openFolderAccessModal(folder)}
                            className="p-1.5 text-gray-400 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                            title="Pengaturan Akses Konselor Folder"
                          >
                            <Users className="w-4 h-4" />
                          </button>
                        )}
                        {onDeleteFolder && canEdit && (
                          <button
                            onClick={() => setDeleteFolderTarget(folder)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Hapus Folder"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">
                          {sessionCount} Sesi
                        </span>
                      </div>
                    </div>

                    <h4 className="font-extrabold text-gray-900 text-base mt-3 leading-snug group-hover:text-[#3E0F8D] transition-colors">
                      {maskPHI(folder.nama_folder, isMaskedPHI)}
                    </h4>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-gray-50 border border-gray-200 text-xs">
                        <span className="text-gray-500">Klien:</span>
                        <span className="font-bold text-gray-800">{maskPHI(folder.nama_klien, isMaskedPHI)}</span>
                      </div>
                      {Array.isArray(folder.allowed_counselors) && folder.allowed_counselors.length > 0 && (
                        <span
                          className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-purple-50 border border-purple-200 text-[11px] font-bold text-[#3E0F8D]"
                          title={`Dibagikan ke: ${folder.allowed_counselors.join(', ')}`}
                        >
                          <Users className="w-3 h-3" />
                          <span>+{folder.allowed_counselors.length} Konselor</span>
                        </span>
                      )}
                    </div>

                    {folder.catatan && (
                      <p className="text-xs text-gray-500 mt-2 line-clamp-2">
                        {maskPHI(folder.catatan, isMaskedPHI)}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                    <span>{formatDate(folder.created_at)}</span>
                    <span className="font-bold text-[#3E0F8D] flex items-center space-x-1 group-hover:translate-x-1 transition-transform">
                      <span>Buka Berkas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredFolders.length === 0 && (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-dashed border-gray-300 p-8">
                <FolderPlus className="w-12 h-12 text-purple-300 mx-auto mb-3" />
                <h4 className="text-base font-bold text-gray-800">Belum Ada Folder Klien</h4>
                <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                  Sistem BOAS menggunakan sistem folder per klien. Klik tombol di bawah untuk membuat folder pertama Anda dari Data Klien.
                </p>
                {canEdit && (
                  <button
                    onClick={() => {
                      if (baseSchedules.length > 0) {
                        handleClientSelectInFolder(baseSchedules[0].id);
                      }
                      setIsFolderModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-[#3E0F8D] text-white text-xs font-bold hover:bg-[#5C16C5]"
                  >
                    <FolderPlus className="w-4 h-4 text-[#E4DA72]" />
                    <span>Buat Folder Klien Pertama</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* INSIDE A CLIENT FOLDER (SESSION LOGS)                                     */}
      {/* ========================================================================= */}
      {selectedFolder && (
        <div className="space-y-4">
          {/* Back button and folder header */}
          <div className="bg-purple-50 rounded-2xl p-4 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setSelectedFolder(null)}
                className="p-2 rounded-xl bg-white text-[#3E0F8D] hover:bg-[#3E0F8D] hover:text-white transition-all shadow-xs border border-purple-200"
                title="Kembali ke Daftar Folder"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-[#3E0F8D] text-white px-2 py-0.5 rounded-full">
                    Folder Aktif
                  </span>
                  <span className="text-xs font-semibold text-purple-800">
                    Klien: {maskPHI(selectedFolder.nama_klien, isMaskedPHI)}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-gray-900 mt-0.5">
                  {maskPHI(selectedFolder.nama_folder, isMaskedPHI)}
                </h3>
                {Array.isArray(selectedFolder.allowed_counselors) && selectedFolder.allowed_counselors.length > 0 && (
                  <p className="text-[11px] text-purple-800 font-semibold mt-0.5 flex items-center space-x-1">
                    <Users className="w-3 h-3 shrink-0" />
                    <span>Akses Tambahan: {selectedFolder.allowed_counselors.join(', ')}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && onEditFolder && (
                <button
                  type="button"
                  onClick={() => openFolderAccessModal(selectedFolder)}
                  className="inline-flex items-center space-x-1.5 bg-white text-[#3E0F8D] border border-purple-200 px-3 py-2 rounded-xl text-xs font-bold hover:bg-purple-100 shadow-2xs shrink-0 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    Atur Akses Folder
                    {selectedFolder.allowed_counselors && selectedFolder.allowed_counselors.length > 0
                      ? ` (${selectedFolder.allowed_counselors.length})`
                      : ''}
                  </span>
                </button>
              )}
              {canEdit && (
                <button
                  onClick={openAddLogModal}
                  className="inline-flex items-center space-x-2 bg-[#3E0F8D] text-white px-3.5 py-2 rounded-xl text-xs font-bold hover:bg-[#5C16C5] shadow-xs shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#E4DA72]" />
                  <span>Catat Sesi Konseling</span>
                </button>
              )}
            </div>
          </div>

          {/* Success Notification for PDF Export */}
          {pdfSuccessMessage && (
            <div className="bg-emerald-800 text-white px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between shadow-md border border-emerald-700 animate-in fade-in">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-[#E4DA72]" />
                <span>{pdfSuccessMessage}</span>
              </div>
              <button onClick={() => setPdfSuccessMessage(null)} className="hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Banner Status Sesi Selesai & Download PDF Action */}
          {isSessionFinished && (
            <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 rounded-2xl p-4 sm:p-5 border-2 border-emerald-300 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 animate-in fade-in">
              <div className="flex items-start space-x-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <CheckCircle2 className="w-6 h-6 text-[#E4DA72]" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] uppercase font-black tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-200 text-emerald-900 border border-emerald-300">
                      Sesi Selesai • Terminasi Lengkap
                    </span>
                    <span className="text-xs text-emerald-800 font-bold">
                      {sortedFolderLogs.length} Sesi Terdata
                    </span>
                  </div>
                  <h4 className="text-base font-extrabold text-gray-900 mt-1">
                    Logbook Konseling Klien {maskPHI(selectedFolder.nama_klien, isMaskedPHI)} Telah Selesai
                  </h4>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Logbook telah mencapai sesi selesai pada rekam sesi terakhir. Dokumen resmi logbook siap diunduh dan diekspor ke format PDF Yayasan BOAS Peduli Generasi.
                  </p>
                </div>
              </div>

              <button
                id="btn-export-logbook-pdf-main"
                onClick={handleExportPdf}
                disabled={isExportingPdf}
                className="flex items-center justify-center space-x-2 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black shadow-md hover:shadow-lg transition-all shrink-0 cursor-pointer border border-emerald-600"
              >
                <FileDown className="w-4.5 h-4.5 text-[#E4DA72]" />
                <span>{isExportingPdf ? 'Mengekspor Dokumen PDF...' : 'Download & Export Logbook sebagai PDF'}</span>
              </button>
            </div>
          )}

          {/* Quick Helper if sessions exist but last session is not marked selesai yet */}
          {!isSessionFinished && sortedFolderLogs.length > 0 && canEdit && (
            <div className="bg-white rounded-2xl p-3.5 px-4 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center space-x-2 text-gray-600">
                <Sparkles className="w-4 h-4 text-[#C39A26] shrink-0" />
                <span>
                  Logbook sesi masih berlangsung. Jika sesi terakhir (#{lastLog?.sesi_ke || sortedFolderLogs.length}) adalah sesi penutup, klik tombol di samping untuk menandai selesai dan mengaktifkan ekspor PDF.
                </span>
              </div>
              <button
                onClick={handleMarkLastSessionFinished}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200 shrink-0 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Tandai Sesi Selesai (Terminasi)</span>
              </button>
            </div>
          )}

          {/* Session Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredLogs.map((r) => (
              <div
                key={r.id}
                className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200 hover:border-[#3E0F8D] transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D]">
                          Sesi #{r.sesi_ke || 1}
                        </span>
                        <h4 className="font-extrabold text-gray-900 text-base">
                          {maskPHI(r.inisial_klien, isMaskedPHI)}
                        </h4>
                      </div>
                      <div className="flex items-center space-x-2 mt-1 text-xs text-gray-500">
                        <UserCheck className="w-3.5 h-3.5 text-[#3E0F8D]" />
                        <span className="font-semibold text-gray-700">{maskPHI(r.nama_konselor, isMaskedPHI)}</span>
                      </div>
                    </div>

                    {canEdit && (
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => openEditLogModal(r)}
                          className="p-1.5 text-gray-400 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors"
                          title="Edit Catatan Sesi"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setArchiveTarget({ id: r.id, nama: `Sesi ${r.inisial_klien}` })}
                          className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                          title="Arsipkan Catatan Sesi"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                        {canDelete && (
                          <button
                            id={`delete-sesi-${r.id}`}
                            onClick={() => setDeleteTarget({ id: r.id, nama: `Sesi ${r.inisial_klien}` })}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Hapus Permanen Sesi (Admin BOAS Only)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Sesi details */}
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                    <div className="flex items-center space-x-1.5 text-gray-700">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      <span>{formatDate(r.tanggal)}</span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-gray-700">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      <span>{r.jam_mulai} - {r.jam_selesai}</span>
                    </div>
                  </div>

                  {/* Keluhan & Hasil */}
                  <div className="mt-3 space-y-2 text-xs">
                    <div>
                      <span className="font-bold text-gray-700 block mb-0.5">Keluhan Awal / Topik:</span>
                      <p className="text-gray-600 bg-gray-50/70 p-2 rounded-lg leading-relaxed">
                        {maskPHI(r.keluhan_awal, isMaskedPHI)}
                      </p>
                    </div>

                    <div>
                      <span className="font-bold text-gray-700 block mb-0.5">Hasil Konseling & Observasi:</span>
                      <p className="text-gray-600 bg-purple-50/40 p-2 rounded-lg border border-purple-100/60 leading-relaxed">
                        {maskPHI(r.hasil_konseling, isMaskedPHI)}
                      </p>
                    </div>

                    {r.intervensi && (
                      <div>
                        <span className="font-bold text-gray-700 block mb-0.5">Intervensi Terapi (Opsional):</span>
                        <p className="text-gray-600 bg-gray-50 p-2 rounded-lg">
                          {maskPHI(r.intervensi, isMaskedPHI)}
                        </p>
                      </div>
                    )}

                    {r.riwayat_obat && (
                      <div className="p-2.5 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs">
                        <span className="font-bold text-amber-900 block mb-0.5">💊 Riwayat Obat / Pengobatan Sebelumnya:</span>
                        <p className="text-amber-800 leading-relaxed">
                          {maskPHI(r.riwayat_obat, isMaskedPHI)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                  <span
                    className={`font-bold px-2 py-0.5 rounded-full ${
                      r.sesi_lanjutan === 'Ya'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {r.sesi_lanjutan === 'Ya' ? 'Perlu Sesi Lanjutan' : 'Sesi Selesai'}
                  </span>
                  {r.alasan_keterangan && (
                    <span className="text-gray-500 truncate max-w-[180px] italic">
                      {maskPHI(r.alasan_keterangan, isMaskedPHI)}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {filteredLogs.length === 0 && (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-gray-200">
                <FileText className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="text-gray-500 font-semibold text-sm">Belum ada catatan sesi di folder ini</p>
                <p className="text-xs text-gray-400 mt-1">
                  Klik "Catat Sesi Konseling" di atas untuk menambahkan catatan logbook pertama klien ini.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* BUAT FOLDER BERKAS KLIEN BARU                                             */}
      {/* ========================================================================= */}
      {isFolderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-purple-100 space-y-4">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-gray-900">Buat Folder Klien Baru</h3>
                <p className="text-xs text-gray-500">
                  Pilih data dari Data Klien untuk membuat folder logbook
                </p>
              </div>
              <button
                onClick={() => setIsFolderModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFolder} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Pilih Klien dari Penjadwalan Klien *
                </label>
                {penjadwalanKlien.length === 0 ? (
                  <p className="p-3 bg-amber-50 text-amber-800 rounded-xl border border-amber-200">
                    Belum ada data klien terdaftar di tab Penjadwalan Klien. Silakan input data klien terlebih dahulu.
                  </p>
                ) : (
                  <select
                    required
                    value={newFolderData.klien_id}
                    onChange={(e) => handleClientSelectInFolder(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  >
                    <option value="">-- Pilih Klien Terdaftar --</option>
                    {(isRestrictedCounselor ? baseSchedules : penjadwalanKlien).map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama} ({k.status_triase} - {k.status_sesi})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Nama Folder *</label>
                <input
                  type="text"
                  required
                  value={newFolderData.nama_folder}
                  onChange={(e) => setNewFolderData({ ...newFolderData, nama_folder: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Catatan Pembuka Folder</label>
                <textarea
                  rows={2}
                  value={newFolderData.catatan}
                  onChange={(e) => setNewFolderData({ ...newFolderData, catatan: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              {daftarKonselor.length > 0 && (
                <div>
                  <label className="font-bold text-gray-700 block mb-1">
                    Akses Konselor Tambahan (Opsional)
                  </label>
                  <div className="max-h-28 overflow-y-auto space-y-1.5 p-2.5 bg-gray-50 border border-gray-200 rounded-xl">
                    {daftarKonselor.map((k) => {
                      const checked = newFolderData.allowed_counselors.some(
                        (c) => c.toLowerCase() === k.nama.toLowerCase()
                      );
                      return (
                        <label key={k.id} className="flex items-center space-x-2 cursor-pointer text-xs text-gray-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setNewFolderData((prev) => ({
                                ...prev,
                                allowed_counselors: checked
                                  ? prev.allowed_counselors.filter((c) => c.toLowerCase() !== k.nama.toLowerCase())
                                  : [...prev.allowed_counselors, k.nama],
                              }))
                            }
                            className="w-3.5 h-3.5 text-[#3E0F8D] rounded"
                          />
                          <span className="font-medium">{k.nama}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsFolderModalOpen(false)}
                  className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!newFolderData.klien_id}
                  className="px-5 py-2 bg-[#3E0F8D] disabled:opacity-50 text-white rounded-xl font-bold hover:bg-[#5C16C5] shadow-sm"
                >
                  Buat Folder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CATATAN SESI / LOGBOOK KONSELOR                                           */}
      {/* ========================================================================= */}
      {isLogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-purple-100 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-gray-900">
                  {editingItem ? 'Edit Catatan Sesi' : 'Catat Sesi Konseling Baru'}
                </h3>
                <p className="text-xs text-gray-500">
                  Folder: {selectedFolder?.nama_folder || 'Umum'} • Klien: {formData.inisial_klien}
                </p>
              </div>
              <button
                onClick={() => setIsLogModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitLog} className="space-y-3.5 text-xs">
              {/* Dropdown Jadwal Konseling yang Perlu Diisi Logbook */}
              <div className="bg-purple-50/70 p-3.5 rounded-xl border border-purple-200 space-y-3">
                <div>
                  <label className="font-extrabold text-[#3E0F8D] block mb-1">
                    Pilih Jadwal Sesi Konseling *
                  </label>
                  <p className="text-[11px] text-gray-600 mb-2">
                    Pilih jadwal konseling yang ingin diisi logbook-nya. Tanggal, jam sesi, klien, dan konselor akan terhubung secara otomatis.
                  </p>
                  {(isRestrictedCounselor ? availableSchedules : (availableSchedules.length > 0 ? availableSchedules : penjadwalanKlien)).length === 0 ? (
                    <div className="p-3 bg-amber-50 text-amber-800 rounded-xl border border-amber-200 text-xs">
                      Belum ada jadwal konseling untuk klien ini di menu <strong>Penjadwalan Klien</strong>. Silakan jadwalkan sesi terlebih dahulu.
                    </div>
                  ) : (
                    <select
                      required={!editingItem}
                      value={formData.jadwal_id}
                      onChange={(e) => handleSelectJadwalForLog(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white border border-purple-300 rounded-xl font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#3E0F8D]"
                    >
                      <option value="">-- Pilih Jadwal Konseling --</option>
                      {(isRestrictedCounselor ? availableSchedules : (availableSchedules.length > 0 ? availableSchedules : penjadwalanKlien)).map((jadwal) => {
                        const alreadyLogged = isScheduleLogged(jadwal);
                        const tgl = formatDate(jadwal.tanggal_jadwal || jadwal.tgl_masuk);
                        const jam = jadwal.jam_sesi || '09:00 - 10:00';
                        return (
                          <option key={jadwal.id} value={jadwal.id}>
                            {alreadyLogged ? '[Sudah Diisi] ' : '[Perlu Diisi Logbook] '}
                            {tgl} • {jam} — {jadwal.nama} (Konselor: {jadwal.pj_konselor || '-'}) • Sesi #{jadwal.jumlah_sesi || 1}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>

                {/* Auto-linked Schedule Info Summary */}
                {formData.jadwal_id && (
                  <div className="bg-white p-3 rounded-xl border border-purple-100 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div>
                      <span className="text-gray-400 block font-semibold">Klien</span>
                      <span className="font-bold text-gray-900 truncate block">{formData.inisial_klien}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block font-semibold">Tanggal & Jam</span>
                      <span className="font-bold text-[#3E0F8D] block">
                        {formatDate(formData.tanggal)} ({formData.jam_mulai} - {formData.jam_selesai})
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 block font-semibold">Konselor P.J.</span>
                      <span className="font-bold text-gray-900 truncate block">{formData.nama_konselor}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 block font-semibold">Urutan Sesi</span>
                      <span className="font-bold text-purple-800 block">Sesi Ke-{formData.sesi_ke}</span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Keluhan Awal / Topik Bahasan *</label>
                <textarea
                  rows={2}
                  required
                  value={formData.keluhan_awal}
                  onChange={(e) => setFormData({ ...formData, keluhan_awal: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Hasil Konseling & Observasi *</label>
                <textarea
                  rows={3}
                  required
                  value={formData.hasil_konseling}
                  onChange={(e) => setFormData({ ...formData, hasil_konseling: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>
              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Intervensi Terapi <span className="font-normal text-gray-400"></span>
                </label>
                <input
                  type="text"
                  value={formData.intervensi}
                  onChange={(e) => setFormData({ ...formData, intervensi: e.target.value })}
                  placeholder="Contoh: Cognitive Restructuring, Deep Breathing, Mindfulness..."
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Riwayat Obat / Pengobatan Sebelumnya <span className="font-normal text-gray-400">(Opsional)</span>
                </label>
                <textarea
                  rows={2}
                  value={formData.riwayat_obat}
                  onChange={(e) => setFormData({ ...formData, riwayat_obat: e.target.value })}
                  placeholder="Riwayat obat / psikofarmaka / resep yang pernah digunakan dari konselor atau psikiater sebelumnya..."
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Perlu Sesi Lanjutan?</label>
                  <select
                    value={formData.sesi_lanjutan}
                    onChange={(e) => setFormData({ ...formData, sesi_lanjutan: e.target.value as 'Ya' | 'Tidak' })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  >
                    <option value="Ya">Ya, Perlu Sesi Lanjutan</option>
                    <option value="Tidak">Tidak, Sesi Cukup / Selesai</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Keterangan / Alasan</label>
                  <input
                    type="text"
                    value={formData.alasan_keterangan}
                    onChange={(e) => setFormData({ ...formData, alasan_keterangan: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsLogModalOpen(false)}
                  className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#3E0F8D] text-white rounded-xl font-bold hover:bg-[#5C16C5] shadow-sm"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Simpan Catatan Sesi'}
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
          title="Arsipkan Catatan Sesi Konseling"
          itemName={archiveTarget.nama}
          module="BOAS"
          category="Laporan Sesi Konseling"
          onClose={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }}
        />
      )}

      {/* Delete Permanent Confirmation Modal (Admin BOAS Only) */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={true}
          title="Hapus Permanen Sesi Konseling"
          itemName={deleteTarget.nama}
          module="BOAS"
          category="Laporan Sesi Konseling"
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

      {/* Delete Folder Warning Box Modal */}
      {deleteFolderTarget && onDeleteFolder && (
        <div
          id="delete-folder-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center border border-red-200 shrink-0">
                  <Trash2 className="w-5 h-5 text-red-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                    Hapus Folder Klien
                  </h3>
                  <span className="text-[11px] font-bold text-red-800 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                    Peringatan Penghapusan Folder
                  </span>
                </div>
              </div>
              <button
                onClick={() => setDeleteFolderTarget(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3">
              <p className="text-sm text-gray-700">
                Apakah Anda yakin ingin menghapus folder{' '}
                <span className="font-bold text-gray-900 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                  {maskPHI(deleteFolderTarget.nama_folder, isMaskedPHI)}
                </span>
                ?
              </p>

              <div className="p-3 bg-red-50 rounded-xl border border-red-200 flex items-start space-x-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <p>
                  Folder klien ini akan dihapus dari daftar folder. Pastikan Anda tidak lagi membutuhkan pengelompokan folder ini.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setDeleteFolderTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteFolder(deleteFolderTarget.id);
                  setDeleteFolderTarget(null);
                }}
                className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Folder</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Folder Counselor Access Settings Modal */}
      {accessFolderTarget && onEditFolder && (
        <div
          id="folder-access-settings-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-purple-100 space-y-4">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] flex items-center justify-center border border-purple-200 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-gray-900">Pengaturan Akses Folder</h3>
                  <p className="text-xs text-gray-500">
                    Izinkan konselor lain melihat &amp; mengakses folder ini
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAccessFolderTarget(null)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFolderAccess} className="space-y-4 text-xs">
              <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-200 space-y-1">
                <div className="font-extrabold text-gray-900">
                  {maskPHI(accessFolderTarget.nama_folder, isMaskedPHI)}
                </div>
                <div className="text-gray-600">
                  Klien: <span className="font-bold text-gray-800">{maskPHI(accessFolderTarget.nama_klien, isMaskedPHI)}</span>
                </div>
                <div className="text-gray-600">
                  PJ Utama: <span className="font-bold text-[#3E0F8D]">{accessFolderTarget.pj_konselor || '-'}</span>
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-2">
                  Pilih Konselor Tambahan yang Diizinkan Melihat Folder:
                </label>
                {daftarKonselor.length === 0 ? (
                  <p className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-500">
                    Belum ada daftar konselor tersedia.
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 p-2.5 bg-gray-50 border border-gray-200 rounded-xl">
                    {daftarKonselor.map((k) => {
                      const isPrimary =
                        Boolean(accessFolderTarget.pj_konselor) &&
                        accessFolderTarget.pj_konselor!.trim().toLowerCase() === k.nama.trim().toLowerCase();
                      const isChecked =
                        isPrimary ||
                        accessAllowedCounselors.some(
                          (c) => c.trim().toLowerCase() === k.nama.trim().toLowerCase()
                        );
                      return (
                        <label
                          key={k.id}
                          className={`flex items-center justify-between p-2 rounded-lg border transition-colors ${
                            isPrimary
                              ? 'bg-purple-50/60 border-purple-200 cursor-default'
                              : isChecked
                              ? 'bg-white border-[#3E0F8D] cursor-pointer'
                              : 'bg-white border-gray-200 hover:border-purple-300 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isPrimary}
                              onChange={() => !isPrimary && handleToggleAccessCounselor(k.nama)}
                              className="w-4 h-4 text-[#3E0F8D] rounded"
                            />
                            <div>
                              <span className="font-bold text-gray-900 block">{k.nama}</span>
                              {k.posisi && <span className="text-[10px] text-gray-500">{k.posisi}</span>}
                            </div>
                          </div>
                          {isPrimary && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D]">
                              PJ Utama
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setAccessFolderTarget(null)}
                  className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingFolderAccess}
                  className="px-5 py-2 bg-[#3E0F8D] disabled:opacity-50 text-white rounded-xl font-bold hover:bg-[#5C16C5] shadow-sm cursor-pointer"
                >
                  {isSavingFolderAccess ? 'Menyimpan...' : 'Simpan Akses Folder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
