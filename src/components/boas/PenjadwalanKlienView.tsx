import React, { useState } from 'react';
import { 
  Plus, 
  Search, 
  Edit3, 
  Archive, 
  ShieldCheck, 
  AlertCircle, 
  Filter, 
  X,
  User,
  Calendar,
  Clock,
  MapPin,
  Mail,
  CheckCircle2,
  DownloadCloud,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Phone,
  Users,
  FileText,
  Eye,
  Info,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Heart,
  CalendarClock,
  Trash2
} from 'lucide-react';
import { PenjadwalanKlien, FormulirKlien, DaftarKonselor, TipeKlien, StatusTriase } from '../../types';
import { formatDate, maskPHI, maskEmail } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface PenjadwalanKlienViewProps {
  data: PenjadwalanKlien[];
  formulirKlien?: FormulirKlien[];
  daftarKonselor?: DaftarKonselor[];
  onAdd: (item: Omit<PenjadwalanKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<PenjadwalanKlien>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
}

export const PenjadwalanKlienView: React.FC<PenjadwalanKlienViewProps> = ({
  data,
  formulirKlien = [],
  daftarKonselor = [],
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
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTriase, setFilterTriase] = useState<string>('ALL');
  const [filterSesi, setFilterSesi] = useState<string>('ALL');
  const [filterTipe, setFilterTipe] = useState<string>('ALL');
  const [filterKonselor, setFilterKonselor] = useState<string>('ALL');
  const [filterGender, setFilterGender] = useState<string>('ALL');
  const [filterTimeRange, setFilterTimeRange] = useState<string>('ALL');
  const [filterMetode, setFilterMetode] = useState<string>('ALL');
  const [filterDate, setFilterDate] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('schedule_asc');
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PenjadwalanKlien | null>(null);
  const [inputMethod, setInputMethod] = useState<'manual' | 'gform'>('manual');
  
  // Quick triase change inline state
  const [triaseUpdatingId, setTriaseUpdatingId] = useState<string | null>(null);

  // Fetching state & notification (success / failure feedback)
  const [isFetchingGForm, setIsFetchingGForm] = useState(false);
  const [fetchNotification, setFetchNotification] = useState<{
    type: 'success' | 'error';
    title: string;
    message: string;
    data?: any;
  } | null>(null);

  const [detailPenjadwalanModal, setDetailPenjadwalanModal] = useState<PenjadwalanKlien | null>(null);

  const defaultFormData = {
    nama: '',
    pj_konselor: daftarKonselor[0]?.nama || '',
    tanggal_jadwal: new Date().toISOString().split('T')[0],
    jam_mulai: '09:00',
    jam_selesai: '10:00',
    jam_sesi: '09:00 - 10:00',
    tgl_masuk: new Date().toISOString().split('T')[0],
    alamat: '',
    email: '',
    kelamin: 'P' as 'L' | 'P',
    tipe_klien: 'Klien External' as TipeKlien,
    status_triase: 'Belum Ditentukan' as StatusTriase,
    status_sesi: 'Menunggu Sesi' as PenjadwalanKlien['status_sesi'],
    online_offline: 'Offline',
    tempat_konseling: '',
    catatan_jadwal: '',
    jumlah_sesi: 1,
    formulir_klien_id: '',
    // Relational fields from database (client_external & client_ruth)
    suku_bangsa: '',
    agama: '',
    no_wa: '',
    nama_panggilan: '',
    tempat_tanggal_lahir: '',
    usia: '' as string | number,
    pendidikan_terakhir: 'S1',
    pekerjaan: '',
    nama_instansi: '',
    semester_kelas: '',
    status_perkawinan: 'Belum Menikah',
    status_mengandung: 'Tidak',
    status_orang_tua: 'Lengkap Bersama',
    anak_keberapa: '',
    tinggal_dengan_siapa: 'Sendiri',
    permintaan_atas_siapa: 'Sendiri',
    masalah_utama: '',
    tanda_masalah: '',
    terakhir_ke_psikolog_psikiater: '',
    history_psikolog_psikiater_lama: '',
    riwayat_obat: '',
    file_bukti_pembayaran: '',
    informed_consent: true,
  };

  const [formData, setFormData] = useState(defaultFormData);

  // Pilihan Durasi Sesi Konseling - Default 1 Jam (60 Menit), bukan 1 Jam 30 Menit
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState<number>(60);

  const calculateEndTime = (startTimeStr: string, durationMin: number) => {
    const [h, m] = startTimeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return '10:00';
    const totalMin = h * 60 + m + durationMin;
    const endH = Math.floor(totalMin / 60) % 24;
    const endM = totalMin % 60;
    return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  };

  const handleDurationChange = (newDuration: number) => {
    setSessionDurationMinutes(newDuration);
    // Auto-update jam_sesi if current value has start time
    if (formData.jam_sesi) {
      const parts = formData.jam_sesi.split('-').map((s) => s.trim());
      const startTime = parts[0] || '09:00';
      const newEndTime = calculateEndTime(startTime, newDuration);
      setFormData((prev) => ({ ...prev, jam_sesi: `${startTime} - ${newEndTime}` }));
    }
  };

  /**
   * =============================================================================
   * DEVELOPER GOOGLE FORMS INTEGRATION HOOK
   * =============================================================================
   * Fungsi di bawah ini memfasilitasi penarikan live data dari Google Form
   * dan memberikan umpan balik notifikasi (berhasil / gagal) secara visual.
   * 
   * Petunjuk Integrasi Mandiri:
   * 1. Hubungkan URL webhook Google Apps Script Web App atau Google Sheets REST API.
   * 2. Endpoint backend /api/boas/klien/gform-fetch akan mengonversi respon ke DataKlien.
   * 3. Parameter simulateError disediakan untuk menguji tampilan notifikasi gagal.
   * =============================================================================
   */
  const handleFetchGForm = async (simulateError: boolean = false) => {
    setIsFetchingGForm(true);
    setFetchNotification(null);

    try {
      const res = await fetch('/api/boas/klien/gform-fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulateError }),
      });

      const result = await res.json();

      if (res.ok && result.success) {
        // Notifikasi Berhasil
        setFetchNotification({
          type: 'success',
          title: 'Berhasil Menarik Data dari Google Form!',
          message: result.message || '1 formulir pendaftaran baru berhasil disinkronkan ke database.',
          data: result.client,
        });

        // Masukkan data baru ke state klien jika disediakan
        if (result.client) {
          await onAdd({
            nama: result.client.nama,
            tgl_masuk: result.client.tgl_masuk,
            alamat: result.client.alamat,
            email: result.client.email,
            kelamin: result.client.kelamin,
            status_triase: result.client.status_triase,
            status_sesi: result.client.status_sesi,
            suku_bangsa: result.client.suku_bangsa || '',
            agama: result.client.agama || '',
            no_wa: result.client.no_wa || '',
          });
        }
      } else {
        // Notifikasi Gagal
        setFetchNotification({
          type: 'error',
          title: 'Gagal Menarik Data dari Google Form',
          message: result.error || 'Server Google Form tidak merespons. Pastikan endpoint webhook atau izin Google Sheets aktif.',
        });
      }
    } catch (err: any) {
      // Notifikasi Error Jaringan / Network Failure
      setFetchNotification({
        type: 'error',
        title: 'Gagal Menarik Data dari Google Form',
        message: 'Koneksi jaringan terputus atau URL Google Form tidak dapat dijangkau (Network Error).',
      });
    } finally {
      setIsFetchingGForm(false);
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setInputMethod('manual');
    setFetchNotification(null);
    setFormData({
      ...defaultFormData,
      pj_konselor: daftarKonselor[0]?.nama || 'Konselor Utama',
      tanggal_jadwal: new Date().toISOString().split('T')[0],
      jam_mulai: '09:00',
      jam_selesai: '10:00',
      jam_sesi: '09:00 - 10:00',
      status_triase: 'Belum Ditentukan',
      riwayat_obat: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: PenjadwalanKlien) => {
    setEditingItem(item);
    setInputMethod('manual');
    setFetchNotification(null);
    const jamSesiStr = item.jam_sesi || '09:00 - 10:00';
    const parts = jamSesiStr.split('-').map((s) => s.trim());
    const initialStart = item.jam_mulai || parts[0] || '09:00';
    const initialEnd = item.jam_selesai || parts[1] || '10:00';

    setFormData({
      nama: item.nama || '',
      pj_konselor: item.pj_konselor || daftarKonselor[0]?.nama || '',
      tanggal_jadwal: item.tanggal_jadwal || item.tgl_masuk || new Date().toISOString().split('T')[0],
      jam_mulai: initialStart,
      jam_selesai: initialEnd,
      jam_sesi: `${initialStart} - ${initialEnd}`,
      tgl_masuk: item.tgl_masuk || new Date().toISOString().split('T')[0],
      alamat: item.alamat || '',
      email: item.email || '',
      kelamin: item.kelamin || 'P',
      tipe_klien: item.tipe_klien || 'Klien External',
      status_triase: (item.status_triase || 'Belum Ditentukan') as StatusTriase,
      status_sesi: item.status_sesi || 'Menunggu Sesi',
      online_offline:
        item.online_offline === 'Online'
          ? 'Online'
          : item.online_offline === 'Offline'
          ? 'Offline'
          : item.online_offline || 'Offline',
      tempat_konseling: item.tempat_konseling || '',
      catatan_jadwal: item.catatan_jadwal || '',
      jumlah_sesi: item.jumlah_sesi || 1,
      formulir_klien_id: item.formulir_klien_id || '',
      suku_bangsa: item.suku_bangsa || '',
      agama: item.agama || '',
      no_wa: item.no_wa || '',
      nama_panggilan: item.nama_panggilan || '',
      tempat_tanggal_lahir: item.tempat_tanggal_lahir || '',
      usia: item.usia !== undefined ? item.usia : '',
      pendidikan_terakhir: item.pendidikan_terakhir || 'S1',
      pekerjaan: item.pekerjaan || '',
      nama_instansi: item.nama_instansi || '',
      semester_kelas: item.semester_kelas || '',
      status_perkawinan: item.status_perkawinan || 'Belum Menikah',
      status_mengandung: item.status_mengandung || 'Tidak',
      status_orang_tua: item.status_orang_tua || 'Lengkap Bersama',
      anak_keberapa: item.anak_keberapa || '',
      tinggal_dengan_siapa: item.tinggal_dengan_siapa || 'Sendiri',
      permintaan_atas_siapa: item.permintaan_atas_siapa || 'Sendiri',
      masalah_utama: item.masalah_utama || '',
      tanda_masalah: item.tanda_masalah || '',
      terakhir_ke_psikolog_psikiater: item.terakhir_ke_psikolog_psikiater || '',
      history_psikolog_psikiater_lama: item.history_psikolog_psikiater_lama || '',
      riwayat_obat: item.riwayat_obat || '',
      file_bukti_pembayaran: item.file_bukti_pembayaran || '',
      informed_consent: item.informed_consent ?? true,
    });
    setIsModalOpen(true);
  };

  const handleQuickUpdateTriase = async (client: PenjadwalanKlien, newStatus: StatusTriase) => {
    try {
      setTriaseUpdatingId(client.id);
      await onEdit(client.id, { status_triase: newStatus });
    } finally {
      setTriaseUpdatingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama.trim()) return;

    const startH = formData.jam_mulai || '09:00';
    const endH = formData.jam_selesai || '10:00';
    const combinedJamSesi = `${startH} - ${endH}`;

    let payload: any;
    if (formData.tipe_klien === 'Klien Ruth') {
      payload = {
        ...formData,
        nama: formData.nama.trim(),
        nama_lengkap: formData.nama.trim(),
        nama_panggilan: (formData.nama_panggilan || '').trim(),
        kelamin: 'P', // Selalu perempuan untuk klien RUTH
        jam_mulai: startH,
        jam_selesai: endH,
        jam_sesi: combinedJamSesi,
        usia: formData.usia !== '' ? Number(formData.usia) : null,
        agama: formData.agama ? formData.agama.trim() : null,
        status_mengandung: formData.status_mengandung ? formData.status_mengandung.trim() : null,
        // Sisanya null di database agar arsitektur database tetap sama
        no_wa: null,
        email: null,
        tempat_tanggal_lahir: null,
        alamat: null,
        pendidikan_terakhir: null,
        pekerjaan: null,
        nama_instansi: null,
        semester_kelas: null,
        status_perkawinan: null,
        status_orang_tua: null,
        anak_keberapa: null,
        tinggal_dengan_siapa: null,
        permintaan_atas_siapa: null,
        suku_bangsa: null,
        masalah_utama: 'Klien RUTH',
        tanda_masalah: null,
        terakhir_ke_psikolog_psikiater: null,
        history_psikolog_psikiater_lama: null,
        riwayat_obat: null,
        file_bukti_pembayaran: null,
      };
    } else {
      payload = {
        ...formData,
        jam_mulai: startH,
        jam_selesai: endH,
        jam_sesi: combinedJamSesi,
        usia: formData.usia !== '' ? Number(formData.usia) : 0,
      };
    }

    if (editingItem) {
      await onEdit(editingItem.id, payload);
    } else {
      await onAdd(payload);
    }
    setIsModalOpen(false);
  };

  const handleSelectFromFormulirKlien = (formulirKlienId: string) => {
    const selected = formulirKlien.find((fk) => fk.id === formulirKlienId);
    if (selected) {
      const tipeKlien: TipeKlien =
        selected.client_category === 'client_ruth' || (selected as any).tipe_klien === 'Klien Ruth'
          ? 'Klien Ruth'
          : 'Klien External';
      setFormData({
        ...formData,
        formulir_klien_id: selected.id,
        nama: selected.nama_lengkap,
        tipe_klien: tipeKlien,
        email: selected.email,
        alamat: (selected as any).alamat_domisili || selected.alamat || formData.alamat,
        kelamin: selected.kelamin || formData.kelamin,
        suku_bangsa: selected.suku_bangsa || '',
        agama: selected.agama || '',
        no_wa: selected.no_wa || '',
        nama_panggilan: selected.nama_panggilan || '',
        tempat_tanggal_lahir: selected.tempat_tanggal_lahir || '',
        usia: selected.usia !== undefined ? selected.usia : '',
        pendidikan_terakhir: selected.pendidikan_terakhir || 'S1',
        pekerjaan: selected.pekerjaan || '',
        nama_instansi: selected.nama_instansi || '',
        semester_kelas: selected.semester_kelas || '',
        status_perkawinan: selected.status_perkawinan || 'Belum Menikah',
        status_mengandung: tipeKlien === 'Klien Ruth' ? (selected.status_mengandung || 'Tidak') : 'Tidak',
        status_orang_tua: selected.status_orang_tua || 'Lengkap Bersama',
        anak_keberapa: selected.anak_keberapa || '',
        tinggal_dengan_siapa: selected.tinggal_dengan_siapa || 'Sendiri',
        permintaan_atas_siapa: selected.permintaan_atas_siapa || 'Sendiri',
        masalah_utama: selected.masalah_utama || '',
        tanda_masalah: selected.tanda_masalah || '',
        terakhir_ke_psikolog_psikiater: selected.terakhir_ke_psikolog_psikiater || '',
        history_psikolog_psikiater_lama: selected.history_psikolog_psikiater_lama || '',
        file_bukti_pembayaran: selected.file_bukti_pembayaran || '',
        informed_consent: selected.informed_consent ?? true,
      });
    }
  };

  const filteredData = React.useMemo(() => {
    return (data || [])
      .filter((item) => {
        if (!item) return false;
        const term = (searchTerm || '').toLowerCase();
        const nama = (item.nama || '').toLowerCase();
        const alamat = (item.alamat || '').toLowerCase();
        const email = (item.email || '').toLowerCase();
        const pj = (item.pj_konselor || '').toLowerCase();
        const place = (item.tempat_konseling || '').toLowerCase();
        const noWa = (item.no_wa || '').toLowerCase();

        const matchesSearch =
          nama.includes(term) ||
          alamat.includes(term) ||
          email.includes(term) ||
          pj.includes(term) ||
          place.includes(term) ||
          noWa.includes(term);

        const matchesTriase = filterTriase === 'ALL' || (item.status_triase || 'Belum Ditentukan') === filterTriase;
        const matchesSesi = filterSesi === 'ALL' || item.status_sesi === filterSesi;
        const matchesTipe = filterTipe === 'ALL' || (item.tipe_klien || 'Klien External') === filterTipe;
        const matchesKonselor = filterKonselor === 'ALL' || (item.pj_konselor || '') === filterKonselor;
        const matchesGender = filterGender === 'ALL' || item.kelamin === filterGender;
        const matchesMetode = filterMetode === 'ALL' || (item.online_offline || 'Offline') === filterMetode;

        const matchesDate = !filterDate || item.tanggal_jadwal === filterDate || item.tgl_masuk === filterDate;

        let matchesTimeRange = true;
        if (filterTimeRange !== 'ALL' && item.tanggal_jadwal) {
          const now = new Date();
          const itemDate = new Date(item.tanggal_jadwal);
          const todayStr = now.toISOString().split('T')[0];

          if (filterTimeRange === 'today') {
            matchesTimeRange = item.tanggal_jadwal === todayStr;
          } else if (filterTimeRange === 'this_week') {
            const startOfWeek = new Date(now);
            startOfWeek.setDate(now.getDate() - now.getDay());
            const endOfWeek = new Date(startOfWeek);
            endOfWeek.setDate(startOfWeek.getDate() + 6);
            matchesTimeRange = itemDate >= startOfWeek && itemDate <= endOfWeek;
          } else if (filterTimeRange === 'this_month') {
            matchesTimeRange = itemDate.getMonth() === now.getMonth() && itemDate.getFullYear() === now.getFullYear();
          } else if (filterTimeRange === 'upcoming') {
            matchesTimeRange = item.tanggal_jadwal >= todayStr;
          } else if (filterTimeRange === 'past') {
            matchesTimeRange = item.tanggal_jadwal < todayStr;
          }
        }

        return (
          matchesSearch &&
          matchesTriase &&
          matchesSesi &&
          matchesTipe &&
          matchesKonselor &&
          matchesGender &&
          matchesMetode &&
          matchesDate &&
          matchesTimeRange
        );
      })
      .sort((a, b) => {
        if (sortBy === 'schedule_asc') {
          return (a.tanggal_jadwal || '').localeCompare(b.tanggal_jadwal || '');
        }
        if (sortBy === 'created_desc') {
          return new Date(b.created_at || b.tgl_masuk || 0).getTime() - new Date(a.created_at || a.tgl_masuk || 0).getTime();
        }
        if (sortBy === 'created_asc') {
          return new Date(a.created_at || a.tgl_masuk || 0).getTime() - new Date(b.created_at || b.tgl_masuk || 0).getTime();
        }
        if (sortBy === 'name_asc') {
          return (a.nama || '').localeCompare(b.nama || '');
        }
        if (sortBy === 'name_desc') {
          return (b.nama || '').localeCompare(a.nama || '');
        }
        if (sortBy === 'triase_high') {
          const rank: Record<string, number> = {
            'Kode Hitam': 5,
            'Kode Merah': 4,
            'Kode Kuning': 3,
            'Kode Hijau': 2,
            'Belum Ditentukan': 1,
          };
          return (rank[b.status_triase || ''] || 0) - (rank[a.status_triase || ''] || 0);
        }
        return 0;
      });
  }, [
    data,
    searchTerm,
    filterTriase,
    filterSesi,
    filterTipe,
    filterKonselor,
    filterGender,
    filterMetode,
    filterDate,
    filterTimeRange,
    sortBy,
  ]);

  const activeFiltersCount = [
    filterTipe !== 'ALL',
    filterGender !== 'ALL',
    filterSesi !== 'ALL',
    filterTriase !== 'ALL',
    filterKonselor !== 'ALL',
    filterMetode !== 'ALL',
    filterTimeRange !== 'ALL',
    Boolean(filterDate),
    sortBy !== 'schedule_asc',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterTipe('ALL');
    setFilterGender('ALL');
    setFilterSesi('ALL');
    setFilterTriase('ALL');
    setFilterKonselor('ALL');
    setFilterMetode('ALL');
    setFilterTimeRange('ALL');
    setFilterDate('');
    setSortBy('schedule_asc');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterTipe !== 'ALL') activeFilterChips.push({ key: 'tipe', label: `Tipe: ${filterTipe}`, onRemove: () => setFilterTipe('ALL') });
  if (filterGender !== 'ALL') activeFilterChips.push({ key: 'gender', label: `Kelamin: ${filterGender === 'P' ? 'Perempuan' : 'Laki-laki'}`, onRemove: () => setFilterGender('ALL') });
  if (filterSesi !== 'ALL') activeFilterChips.push({ key: 'sesi', label: `Sesi: ${filterSesi}`, onRemove: () => setFilterSesi('ALL') });
  if (filterTriase !== 'ALL') activeFilterChips.push({ key: 'triase', label: `Triase: ${filterTriase}`, onRemove: () => setFilterTriase('ALL') });
  if (filterKonselor !== 'ALL') activeFilterChips.push({ key: 'konselor', label: `Konselor: ${filterKonselor}`, onRemove: () => setFilterKonselor('ALL') });
  if (filterMetode !== 'ALL') activeFilterChips.push({ key: 'metode', label: `Metode: ${filterMetode}`, onRemove: () => setFilterMetode('ALL') });
  if (filterTimeRange !== 'ALL') {
    const rangeLabels: Record<string, string> = {
      today: 'Hari Ini',
      this_week: 'Minggu Ini',
      this_month: 'Bulan Ini',
      upcoming: 'Mendatang',
      past: 'Lampau',
    };
    activeFilterChips.push({ key: 'timeRange', label: `Waktu: ${rangeLabels[filterTimeRange] || filterTimeRange}`, onRemove: () => setFilterTimeRange('ALL') });
  }
  if (filterDate) activeFilterChips.push({ key: 'date', label: `Tanggal: ${filterDate}`, onRemove: () => setFilterDate('') });
  if (sortBy !== 'schedule_asc') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('schedule_asc') });

  const getTriaseBadge = (status: PenjadwalanKlien['status_triase']) => {
    switch (status) {
      case 'Kode Merah':
        return 'bg-rose-50 text-rose-700 border-rose-200/80';
      case 'Kode Kuning':
        return 'bg-amber-50 text-amber-700 border-amber-200/80';
      case 'Kode Hijau':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
      case 'Kode Hitam':
        return 'bg-slate-800 text-white border-slate-700';
      case 'Belum Ditentukan':
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getSesiBadge = (status: PenjadwalanKlien['status_sesi']) => {
    switch (status) {
      case 'Menunggu Sesi':
        return 'bg-amber-50 text-amber-700 border-amber-200/80';
      case 'Aktif Konseling':
        return 'bg-purple-50 text-[#3E0F8D] border-purple-200/80';
      case 'Selesai':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Penjadwalan Klien</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {filteredData.length} Jadwal Sesi
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Jadwal Sesi Konseling Klien, Penanggung Jawab Konselor (Head of Klien), & Status Triase
            </p>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            {canEdit && (
              <button
                id="btn-add-klien"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all cursor-pointer w-full sm:w-auto"
              >
                <Plus className="w-4 h-4 text-[#E4DA72]" />
                <span>Jadwalkan Klien Baru</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar (Organized reference-style layout) */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-klien-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama klien, konselor, email, nomor WA..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Penjadwalan Klien"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
              {/* Column 1: TIPE & KATEGORI */}
              <FilterColumn title="TIPE & KATEGORI">
                <FilterSelect
                  id="filter-tipe-select"
                  label="Tipe Klien"
                  value={filterTipe}
                  onChange={setFilterTipe}
                  options={[
                    { label: 'Semua Tipe Klien', value: 'ALL' },
                    { label: 'Klien External', value: 'Klien External' },
                    { label: 'Klien Ruth', value: 'Klien Ruth' },
                  ]}
                />
                <FilterSelect
                  id="filter-gender-select"
                  label="Jenis Kelamin"
                  value={filterGender}
                  onChange={setFilterGender}
                  options={[
                    { label: 'Semua Kelamin', value: 'ALL' },
                    { label: 'Perempuan (P)', value: 'P' },
                    { label: 'Laki-laki (L)', value: 'L' },
                  ]}
                />
              </FilterColumn>

              {/* Column 2: STATUS & TRIASE */}
              <FilterColumn title="STATUS & TRIASE">
                <FilterSelect
                  id="filter-sesi-select"
                  label="Status Sesi"
                  value={filterSesi}
                  onChange={setFilterSesi}
                  options={[
                    { label: 'Semua Status Sesi', value: 'ALL' },
                    { label: 'Menunggu Sesi', value: 'Menunggu Sesi' },
                    { label: 'Aktif Konseling', value: 'Aktif Konseling' },
                    { label: 'Selesai', value: 'Selesai' },
                  ]}
                />
                <FilterSelect
                  id="filter-triase-select"
                  label="Kode Triase"
                  value={filterTriase}
                  onChange={setFilterTriase}
                  options={[
                    { label: 'Semua Kode Triase', value: 'ALL' },
                    { label: 'Belum Ditentukan', value: 'Belum Ditentukan' },
                    { label: 'Kode Hijau (Stabil)', value: 'Kode Hijau' },
                    { label: 'Kode Kuning (Perhatian)', value: 'Kode Kuning' },
                    { label: 'Kode Merah (Darurat)', value: 'Kode Merah' },
                    { label: 'Kode Hitam (Kritis)', value: 'Kode Hitam' },
                  ]}
                />
              </FilterColumn>

              {/* Column 3: WAKTU JADWAL */}
              <FilterColumn title="WAKTU JADWAL">
                <FilterSelect
                  id="filter-time-range-select"
                  label="Rentang Waktu"
                  value={filterTimeRange}
                  onChange={setFilterTimeRange}
                  options={[
                    { label: 'Semua Waktu', value: 'ALL' },
                    { label: 'Hari Ini', value: 'today' },
                    { label: 'Minggu Ini', value: 'this_week' },
                    { label: 'Bulan Ini', value: 'this_month' },
                    { label: 'Jadwal Mendatang', value: 'upcoming' },
                    { label: 'Sesi Terlewat / Lampau', value: 'past' },
                  ]}
                />
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-gray-600">
                    Tanggal Spesifik
                  </label>
                  <input
                    type="date"
                    id="filter-date-input"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className={`w-full py-2 px-3 bg-gray-50 hover:bg-gray-100/80 focus:bg-white border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#9564DD] transition-all cursor-pointer ${
                      filterDate ? 'border-purple-300 font-bold text-[#3E0F8D] bg-purple-50/40' : 'border-gray-200 text-gray-700'
                    }`}
                  />
                </div>
              </FilterColumn>

              {/* Column 4: KONSELOR & METODE */}
              <FilterColumn title="KONSELOR & METODE">
                <FilterSelect
                  id="filter-konselor-select"
                  label="P.J. Konselor"
                  value={filterKonselor}
                  onChange={setFilterKonselor}
                  options={[
                    { label: 'Semua Konselor', value: 'ALL' },
                    ...(daftarKonselor || []).map((k) => ({ label: k.nama, value: k.nama })),
                  ]}
                />
                <FilterSelect
                  id="filter-metode-select"
                  label="Metode Konseling"
                  value={filterMetode}
                  onChange={setFilterMetode}
                  options={[
                    { label: 'Semua Metode', value: 'ALL' },
                    { label: 'Online', value: 'Online' },
                    { label: 'Offline', value: 'Offline' },
                  ]}
                />
              </FilterColumn>

              {/* Column 5: URUTKAN & PRIORITAS */}
              <FilterColumn title="URUTKAN & PRIORITAS">
                <FilterSelect
                  id="filter-sort-select"
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Jadwal Terdekat (Mendatang)', value: 'schedule_asc' },
                    { label: 'Terbaru Ditambahkan', value: 'created_desc' },
                    { label: 'Terlama Ditambahkan', value: 'created_asc' },
                    { label: 'Nama Klien (A - Z)', value: 'name_asc' },
                    { label: 'Nama Klien (Z - A)', value: 'name_desc' },
                    { label: 'Prioritas Triase (Tinggi ke Rendah)', value: 'triase_high' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Client Schedule List (Responsive Grid Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4">
        {filteredData.map((item) => (
          <div
            key={item.id}
            id={`klien-card-${item.id}`}
            className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              {/* Schedule Date & Session Time Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3.5 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="flex items-center space-x-1.5 text-slate-700 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span className="tabular-nums">{formatDate(item.tanggal_jadwal || item.tgl_masuk)}</span>
                  </div>
                  <span className="text-slate-300">·</span>
                  <div className="flex items-center space-x-1 text-slate-600 font-mono text-xs tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item.jam_sesi || '09:00 - 10:00'}</span>
                  </div>
                </div>

                <div className="flex items-center space-x-1.5 shrink-0">
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${getSesiBadge(item.status_sesi)}`}>
                    {item.status_sesi || 'Menunggu Sesi'}
                  </span>
                </div>
              </div>

              {/* Client & Counselor Header Info */}
              <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
                <div className="flex items-start space-x-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-xs shrink-0 border border-slate-200/80">
                    {item.kelamin === 'L' ? 'L' : 'P'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-bold text-gray-900 text-base leading-tight break-words">
                        {maskPHI(item.nama, isMaskedPHI)}
                      </h3>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${
                          item.tipe_klien === 'Klien Ruth'
                            ? 'bg-purple-50 text-[#3E0F8D] border-purple-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {item.tipe_klien || 'Klien External'}
                      </span>
                    </div>

                    {/* Head of Klien (P. Jawab Konselor) */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <div className="flex items-center space-x-1 text-slate-700 font-medium">
                        <HeartHandshake className="w-3.5 h-3.5 text-slate-400" />
                        <span>PJ: {item.pj_konselor || 'Belum Ditugaskan'}</span>
                      </div>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        Sesi ke-{item.jumlah_sesi || 1}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center space-x-1 self-end sm:self-start shrink-0">
                  <button
                    id={`view-klien-${item.id}`}
                    onClick={() => setDetailPenjadwalanModal(item)}
                    title="Lihat Detail Lengkap Klien"
                    className="p-1.5 text-gray-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {canEdit && (
                    <>
                      <button
                        id={`edit-klien-${item.id}`}
                        onClick={() => openEditModal(item)}
                        title="Edit Jadwal Klien"
                        className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        id={`archive-klien-${item.id}`}
                        onClick={() => setArchiveTarget({ id: item.id, nama: item.nama })}
                        title="Arsipkan Jadwal"
                        className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      {canDelete && (
                        <button
                          id={`delete-klien-${item.id}`}
                          onClick={() => setDeleteTarget({ id: item.id, nama: item.nama })}
                          title="Hapus Permanen Jadwal Klien (Admin BOAS Only)"
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Status Triase & Inline Quick Update */}
              <div className="mt-3 p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/60 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] font-semibold text-gray-500">Status Triase:</span>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${getTriaseBadge(item.status_triase)}`}>
                    {item.status_triase || 'Belum Ditentukan'}
                  </span>
                </div>

                {canEdit && (
                  <div className="flex items-center space-x-1.5">
                    <span className="text-[10px] text-gray-400 font-medium">Ubah Triase:</span>
                    <select
                      value={item.status_triase || 'Belum Ditentukan'}
                      onChange={(e) => handleQuickUpdateTriase(item, e.target.value as StatusTriase)}
                      disabled={triaseUpdatingId === item.id}
                      className="text-[11px] font-bold py-1 px-2 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-[#3E0F8D]/20 cursor-pointer shadow-xs"
                    >
                      <option value="Belum Ditentukan">Belum Ditentukan</option>
                      <option value="Kode Hijau">Kode Hijau</option>
                      <option value="Kode Kuning">Kode Kuning</option>
                      <option value="Kode Merah">Kode Merah</option>
                      <option value="Kode Hitam">Kode Hitam</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Data Detail Fields */}
              <div className="mt-3 space-y-1.5 text-xs text-gray-600 border-t border-gray-100 pt-2.5">
                <div className="flex items-center space-x-2">
                  <span className="font-semibold text-gray-500">Online / Offline & Place:</span>
                  <span className="text-gray-900 font-bold">
                    {item.online_offline === 'Online'
                      ? 'Online'
                      : item.online_offline === 'Offline'
                      ? 'Offline'
                      : item.online_offline || 'Offline'}
                    {item.tempat_konseling
                      ? ` • ${item.tempat_konseling}`
                      : ''}
                  </span>
                </div>
                {item.catatan_jadwal && (
                  <p className="text-[11px] text-gray-600 bg-purple-50/50 p-2 rounded-lg border border-purple-100 italic">
                    "{maskPHI(item.catatan_jadwal, isMaskedPHI)}"
                  </p>
                )}
                {item.masalah_utama && (
                  <p className="text-[11px] text-gray-600 line-clamp-1">
                    <strong className="text-gray-700">Keluhan:</strong> {maskPHI(item.masalah_utama, isMaskedPHI)}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-gray-500">
                  {item.email && <span>Email: {maskEmail(item.email, isMaskedPHI)}</span>}
                  {item.no_wa && <span>WA: {maskPHI(item.no_wa, isMaskedPHI)}</span>}
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
              <span className="text-gray-400 text-[10px]">ID: {item.id}</span>
              <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full font-semibold">Tersimpan Aman</span>
            </div>
          </div>
        ))}
      </div>

      {filteredData.length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
          <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-bold text-gray-700">Tidak ada data klien yang cocok</p>
          <p className="text-xs text-gray-500 mt-1">Gunakan tombol "Input Data Klien" di atas untuk menambahkan data baru.</p>
        </div>
      )}

      {/* Input / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#3E0F8D] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CalendarClock className="w-5 h-5 text-[#E4DA72]" />
                <h3 className="font-bold text-base">
                  {editingItem ? 'Edit Penjadwalan Sesi Klien' : 'Penjadwalan Klien Baru (Konseling)'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* INPUT JADWAL FORM */}
            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* 1. Pilih dari Formulir Klien (Existing Intake) */}
              {!editingItem && formulirKlien.length > 0 && (
                <div className="p-3.5 bg-purple-50/90 rounded-xl border border-purple-200 space-y-1.5">
                  <label className="block text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide">
                    Pilih Klien dari Formulir Klien (Google Form Intake):
                  </label>
                  <select
                    value={formData.formulir_klien_id}
                    onChange={(e) => handleSelectFromFormulirKlien(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-purple-300 rounded-xl text-xs font-semibold text-gray-800 focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Atau Input Klien Baru Secara Manual --</option>
                    {formulirKlien.map((fk) => (
                      <option key={fk.id} value={fk.id}>
                        {fk.nama_lengkap} ({fk.no_wa} • {fk.email})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-purple-700">
                    💡 Memilih data intake akan otomatis mengisi nama lengkap, WhatsApp, email, dan biodata klien.
                  </p>
                </div>
              )}

              {/* 2. Informasi Klien */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Nama Lengkap Klien *</label>
                  <input
                    type="text"
                    required
                    value={formData.nama}
                    onChange={(e) => {
                      const typedName = e.target.value;
                      const matchedIntake = formulirKlien.find(
                        (fk) => fk.nama_lengkap.trim().toLowerCase() === typedName.trim().toLowerCase()
                      );
                      const derivedTipe: TipeKlien = matchedIntake
                        ? matchedIntake.client_category === 'client_ruth' || (matchedIntake as any).tipe_klien === 'Klien Ruth'
                          ? 'Klien Ruth'
                          : 'Klien External'
                        : formData.tipe_klien;
                      setFormData({ ...formData, nama: typedName, tipe_klien: derivedTipe });
                    }}
                    placeholder="Nama klien..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-gray-700">Kategori Klien (Preview)</label>
                    <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.2 rounded">
                      Dari Formulir
                    </span>
                  </div>
                  <div className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs flex items-center justify-between">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        formData.tipe_klien === 'Klien Ruth'
                          ? 'bg-pink-100 text-pink-800 border-pink-300'
                          : 'bg-purple-100 text-[#3E0F8D] border-purple-300'
                      }`}
                    >
                      {formData.tipe_klien || 'Klien External'}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {formData.tipe_klien === 'Klien Ruth' ? 'Klien RUTH' : 'Klien External'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. Penanggung Jawab Konselor (Head of Klien) */}
              <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-200 space-y-2">
                <div className="flex items-center space-x-1.5">
                  <HeartHandshake className="w-4 h-4 text-[#3E0F8D]" />
                  <label className="block text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide">
                    Penanggung Jawab Konselor (Head of Klien) *
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={formData.pj_konselor}
                    onChange={(e) => setFormData({ ...formData, pj_konselor: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-800 focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="">-- Pilih Konselor --</option>
                    {daftarKonselor.map((k) => (
                      <option key={k.id} value={k.nama}>
                        {k.nama} ({k.posisi || 'Konselor'})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={formData.pj_konselor}
                    onChange={(e) => setFormData({ ...formData, pj_konselor: e.target.value })}
                    placeholder="Atau ketik nama P.J. Konselor..."
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-gray-500">
                  Konselor penanggung jawab utama yang menangani kasus dan memimpin sesi konseling klien ini.
                </p>
              </div>

              {/* 4. Jadwal Sesi: Tanggal, Jam Mulai & Jam Selesai Terpisah */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tanggal Jadwal Konseling *</label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal_jadwal}
                    onChange={(e) => setFormData({ ...formData, tanggal_jadwal: e.target.value, tgl_masuk: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Jam Mulai Konseling *</label>
                  <input
                    type="time"
                    required
                    value={formData.jam_mulai}
                    onChange={(e) => {
                      const newStart = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        jam_mulai: newStart,
                        jam_sesi: `${newStart} - ${prev.jam_selesai || '10:00'}`,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-purple-300 rounded-xl text-xs font-mono font-bold text-[#3E0F8D] focus:ring-2 focus:ring-[#9564DD] focus:outline-none bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Jam Selesai Konseling *</label>
                  <input
                    type="time"
                    required
                    value={formData.jam_selesai}
                    onChange={(e) => {
                      const newEnd = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        jam_selesai: newEnd,
                        jam_sesi: `${prev.jam_mulai || '09:00'} - ${newEnd}`,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-purple-300 rounded-xl text-xs font-mono font-bold text-[#3E0F8D] focus:ring-2 focus:ring-[#9564DD] focus:outline-none bg-white"
                  />
                </div>
              </div>

              {/* 5. Status Triase & Status Sesi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-100">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-gray-700">Status Triase (Opsional)</label>
                    <span className="text-[10px] font-semibold text-purple-700 bg-purple-100 px-1.5 py-0.2 rounded">
                      Bisa Diisi Nanti
                    </span>
                  </div>
                  <select
                    value={formData.status_triase}
                    onChange={(e) => setFormData({ ...formData, status_triase: e.target.value as any })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Belum Ditentukan">Belum Ditentukan</option>
                    <option value="Kode Hijau">Kode Hijau</option>
                    <option value="Kode Kuning">Kode Kuning</option>
                    <option value="Kode Merah">Kode Merah</option>
                    <option value="Kode Hitam">Kode Hitam</option>
                  </select>
                  <p className="text-[10px] text-gray-400 mt-1">
                    Status dapat ditentukan nanti di tengah konseling; folder rekam medis akan otomatis tersinkronisasi.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-gray-700">Status Sesi (Otomatis Sistem)</label>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                      Auto Backend
                    </span>
                  </div>
                  {(() => {
                    const now = new Date();
                    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    const autoStatus =
                      editingItem?.status_sesi === 'Selesai'
                        ? 'Selesai'
                        : formData.tanggal_jadwal > todayStr
                        ? 'Menunggu Sesi'
                        : 'Aktif Konseling';
                    return (
                      <div className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs flex items-center justify-between">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${getSesiBadge(autoStatus)}`}>
                          {autoStatus}
                        </span>
                        <span className="text-[10px] text-gray-500">
                          {autoStatus === 'Menunggu Sesi'
                            ? 'Menunggu hingga tanggal jadwal'
                            : autoStatus === 'Aktif Konseling'
                            ? 'Sesi aktif pada tanggal jadwal'
                            : 'Logbook sesi telah selesai'}
                        </span>
                      </div>
                    );
                  })()}

                  <div className="mt-2">
                    <label className="block font-bold text-gray-700 mb-1">Jumlah / Sesi Ke-</label>
                    <input
                      type="number"
                      min={1}
                      value={formData.jumlah_sesi}
                      onChange={(e) => setFormData({ ...formData, jumlah_sesi: Number(e.target.value) || 1 })}
                      className="w-full px-3 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 6. Online/Offline & Place */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Online / Offline</label>
                  <select
                    value={formData.online_offline}
                    onChange={(e) => setFormData({ ...formData, online_offline: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Offline">Offline</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Place</label>
                  <input
                    type="text"
                    value={formData.tempat_konseling}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        tempat_konseling: e.target.value,
                      })
                    }
                    placeholder="Templat Perjanjian"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
              </div>

              {/* 7. Catatan Jadwal */}
              <div>
                <label className="block font-bold text-gray-700 mb-1">Catatan Jadwal / Topik Bahasan</label>
                <textarea
                  rows={2}
                  value={formData.catatan_jadwal}
                  onChange={(e) => setFormData({ ...formData, catatan_jadwal: e.target.value })}
                  placeholder="Catatan persiapan konselor, keluhan awal, atau instruksi sesi..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              {/* CONDITIONAL: KHUSUS KLIEN RUTH (HANYA DATA ESENSIAL) vs KLIEN EXTERNAL */}
              {formData.tipe_klien === 'Klien Ruth' ? (
                <div className="pt-4 border-t border-amber-200">
                  <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3.5">
                    <div className="flex items-center space-x-2 pb-2 border-b border-amber-200">
                      <Heart className="w-4 h-4 text-amber-700" />
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-950">
                        Data Konfidensial Klien RUTH
                      </h4>
                    </div>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      Sesuai privasi yayasan, hanya 5 data esensial yang dicatat: <strong>Nama Lengkap, Nama Panggilan, Usia, Agama, dan Saat Masuk RUTH Mengandung Berapa Bulan</strong>. Jenis kelamin otomatis Perempuan (P). Seluruh data non-esensial disimpan kosong (null) di database tanpa mengubah arsitektur tabel.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Nama Panggilan *</label>
                        <input
                          type="text"
                          required
                          value={formData.nama_panggilan}
                          onChange={(e) => setFormData({ ...formData, nama_panggilan: e.target.value })}
                          placeholder="Nama panggilan..."
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Usia (Tahun) *</label>
                        <input
                          type="number"
                          required
                          min={0}
                          value={formData.usia}
                          onChange={(e) => setFormData({ ...formData, usia: e.target.value === '' ? '' : Number(e.target.value) })}
                          placeholder="Contoh: 19"
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold text-gray-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Agama *</label>
                        <input
                          type="text"
                          required
                          list="ruth-sched-agama-opts"
                          value={formData.agama}
                          onChange={(e) => setFormData({ ...formData, agama: e.target.value })}
                          placeholder="Pilih atau ketik agama..."
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold text-gray-900"
                        />
                        <datalist id="ruth-sched-agama-opts">
                          <option value="Kristen Protestan" />
                          <option value="Katolik" />
                          <option value="Islam" />
                          <option value="Hindu" />
                          <option value="Buddha" />
                          <option value="Konghucu" />
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Saat Masuk RUTH Mengandung Berapa Bulan *
                        </label>
                        <input
                          type="text"
                          required
                          list="ruth-sched-kandungan-opts"
                          value={formData.status_mengandung}
                          onChange={(e) => setFormData({ ...formData, status_mengandung: e.target.value })}
                          placeholder="Contoh: 3 Bulan / 4 Bulan / Pasca Melahirkan"
                          className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                        <datalist id="ruth-sched-kandungan-opts">
                          <option value="1 Bulan" />
                          <option value="2 Bulan" />
                          <option value="3 Bulan" />
                          <option value="4 Bulan" />
                          <option value="5 Bulan" />
                          <option value="6 Bulan" />
                          <option value="7 Bulan" />
                          <option value="8 Bulan" />
                          <option value="9 Bulan" />
                          <option value="Trimester 1" />
                          <option value="Trimester 2" />
                          <option value="Trimester 3" />
                          <option value="Pasca Melahirkan" />
                        </datalist>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Kontak Klien Ringkas */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-100">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">No. WhatsApp Klien</label>
                  <input
                    type="text"
                    value={formData.no_wa}
                    onChange={(e) => setFormData({ ...formData, no_wa: e.target.value })}
                    placeholder="+628..."
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Email Klien</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="email@..."
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
              </div>

                <div className="pt-4 border-t border-gray-200">
                  <div className="flex items-center space-x-2 mb-3">
                    <Users className="w-4 h-4 text-[#3E0F8D]" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#3E0F8D]">
                      Data Demografi & Identitas Suku / Agama (Database)
                    </h4>
                  </div>

                  <div className="space-y-3 bg-gray-50/70 p-3.5 rounded-xl border border-gray-200">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Suku Bangsa</label>
                        <input
                          type="text"
                          value={formData.suku_bangsa}
                          onChange={(e) => setFormData({ ...formData, suku_bangsa: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Agama</label>
                        <select
                          value={formData.agama}
                          onChange={(e) => setFormData({ ...formData, agama: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        >
                          <option value="">-- Pilih Agama --</option>
                          <option value="Islam">Islam</option>
                          <option value="Kristen Protestan">Kristen Protestan</option>
                          <option value="Katolik">Katolik</option>
                          <option value="Hindu">Hindu</option>
                          <option value="Buddha">Buddha</option>
                          <option value="Konghucu">Konghucu</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Nomor WhatsApp / HP</label>
                        <input
                          type="text"
                          value={formData.no_wa}
                          onChange={(e) => setFormData({ ...formData, no_wa: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Nama Panggilan</label>
                        <input
                          type="text"
                          value={formData.nama_panggilan}
                          onChange={(e) => setFormData({ ...formData, nama_panggilan: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Tempat & Tanggal Lahir</label>
                        <input
                          type="text"
                          value={formData.tempat_tanggal_lahir}
                          onChange={(e) => setFormData({ ...formData, tempat_tanggal_lahir: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Usia (Tahun)</label>
                        <input
                          type="number"
                          min={0}
                          value={formData.usia}
                          onChange={(e) => setFormData({ ...formData, usia: e.target.value === '' ? '' : Number(e.target.value) })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Pendidikan Terakhir</label>
                        <select
                          value={formData.pendidikan_terakhir}
                          onChange={(e) => setFormData({ ...formData, pendidikan_terakhir: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        >
                          <option value="SD">SD</option>
                          <option value="SMP">SMP</option>
                          <option value="SMA/SMK">SMA/SMK</option>
                          <option value="Diploma">Diploma</option>
                          <option value="S1">S1</option>
                          <option value="S2">S2</option>
                          <option value="S3">S3</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Pekerjaan</label>
                        <input
                          type="text"
                          value={formData.pekerjaan}
                          onChange={(e) => setFormData({ ...formData, pekerjaan: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Nama Instansi / Lembaga</label>
                        <input
                          type="text"
                          value={formData.nama_instansi}
                          onChange={(e) => setFormData({ ...formData, nama_instansi: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Semester / Kelas</label>
                        <input
                          type="text"
                          value={formData.semester_kelas}
                          onChange={(e) => setFormData({ ...formData, semester_kelas: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Status Perkawinan</label>
                        <select
                          value={formData.status_perkawinan}
                          onChange={(e) => setFormData({ ...formData, status_perkawinan: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        >
                          <option value="Belum Menikah">Belum Menikah</option>
                          <option value="Menikah">Menikah</option>
                          <option value="Cerai Hidup">Cerai Hidup</option>
                          <option value="Cerai Mati">Cerai Mati</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Status Orang Tua</label>
                        <select
                          value={formData.status_orang_tua}
                          onChange={(e) => setFormData({ ...formData, status_orang_tua: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        >
                          <option value="Lengkap Bersama">Lengkap Bersama</option>
                          <option value="Orang Tua Cerai">Orang Tua Cerai</option>
                          <option value="Ayah Almarhum">Ayah Almarhum</option>
                          <option value="Ibu Almarhum">Ibu Almarhum</option>
                          <option value="Yatim Piatu">Yatim Piatu</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Anak Keberapa</label>
                        <input
                          type="text"
                          value={formData.anak_keberapa}
                          onChange={(e) => setFormData({ ...formData, anak_keberapa: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Tinggal Dengan Siapa</label>
                        <select
                          value={formData.tinggal_dengan_siapa}
                          onChange={(e) => setFormData({ ...formData, tinggal_dengan_siapa: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        >
                          <option value="Sendiri">Sendiri</option>
                          <option value="Orang Tua">Orang Tua</option>
                          <option value="Pasangan">Pasangan</option>
                          <option value="Kerabat/Wali">Kerabat/Wali</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Permintaan Atas Inisiatif Siapa?</label>
                        <input
                          type="text"
                          value={formData.permintaan_atas_siapa}
                          onChange={(e) => setFormData({ ...formData, permintaan_atas_siapa: e.target.value })}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-200">
                  <div className="flex items-center space-x-2 mb-3">
                    <FileText className="w-4 h-4 text-[#3E0F8D]" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#3E0F8D]">
                      Data Intake Masalah & Riwayat Konseling (Database)
                    </h4>
                  </div>

                  <div className="space-y-3 bg-gray-50/70 p-3.5 rounded-xl border border-gray-200">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Masalah / Keluhan Utama</label>
                      <textarea
                        rows={2}
                        value={formData.masalah_utama}
                        onChange={(e) => setFormData({ ...formData, masalah_utama: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Tanda / Gejala Masalah</label>
                      <textarea
                        rows={2}
                        value={formData.tanda_masalah}
                        onChange={(e) => setFormData({ ...formData, tanda_masalah: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Terakhir ke Psikolog / Psikiater</label>
                      <input
                        type="text"
                        value={formData.terakhir_ke_psikolog_psikiater}
                        onChange={(e) => setFormData({ ...formData, terakhir_ke_psikolog_psikiater: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Riwayat Penanganan Psikolog/Psikiater Sebelumnya</label>
                      <textarea
                        rows={2}
                        value={formData.history_psikolog_psikiater_lama}
                        onChange={(e) => setFormData({ ...formData, history_psikolog_psikiater_lama: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center space-x-1.5">
                        <span>💊 Riwayat Obat / Resep Sebelumnya</span>
                        <span className="font-normal text-gray-500 text-[11px]">(Diperlukan untuk mengetahui obat yang pernah digunakan dari konselor/psikiater sebelumnya)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={formData.riwayat_obat}
                        onChange={(e) => setFormData({ ...formData, riwayat_obat: e.target.value })}
                        placeholder="Riwayat obat / resep / psikofarmaka yang pernah digunakan dari konselor atau psikiater sebelumnya..."
                        className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center space-x-2 pt-1">
                      <input
                        type="checkbox"
                        id="form-informed-consent"
                        checked={formData.informed_consent}
                        onChange={(e) => setFormData({ ...formData, informed_consent: e.target.checked })}
                        className="w-4 h-4 text-[#3E0F8D] focus:ring-[#9564DD] border-gray-300 rounded"
                      />
                      <label htmlFor="form-informed-consent" className="text-xs font-semibold text-gray-700">
                        Informed Consent Disetujui
                      </label>
                    </div>
                  </div>
                </div>
              </>
            )}

                <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-purple-900 flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-[#3E0F8D] shrink-0 mt-0.5" />
                  <p>
                    Data tersimpan aman di Database BOAS.
                  </p>
                </div>

                <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-sm font-semibold shadow-sm transition-all cursor-pointer"
                  >
                    {editingItem ? 'Simpan Perubahan' : 'Jadwalkan Klien'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Modal Detail Lengkap Klien */}
      {detailPenjadwalanModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-purple-100 overflow-hidden max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 bg-gradient-to-r from-[#3E0F8D] to-[#5C1BB7] text-white flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center font-bold text-base">
                  {detailPenjadwalanModal.kelamin === 'L' ? 'L' : 'P'}
                </div>
                <div>
                  <h3 className="font-extrabold text-base leading-tight">
                    {maskPHI(detailPenjadwalanModal.nama, isMaskedPHI)}
                  </h3>
                  <div className="flex items-center space-x-2 text-xs text-purple-200 mt-0.5">
                    <span>{detailPenjadwalanModal.tipe_klien || 'Klien External'}</span>
                    <span>•</span>
                    <span>{detailPenjadwalanModal.status_triase}</span>
                    <span>•</span>
                    <span>{detailPenjadwalanModal.status_sesi}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setDetailPenjadwalanModal(null)}
                className="p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-gray-700">
              {detailPenjadwalanModal.tipe_klien === 'Klien Ruth' ? (
                /* ======================================================================= */
                /* MODAL DETAIL KHUSUS KLIEN RUTH (5 DATA ESENSIAL & KONFIDENSIAL)        */
                /* ======================================================================= */
                <div className="space-y-4">
                  <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-3.5">
                    <div className="flex items-center space-x-2 text-amber-950 border-b border-amber-200 pb-2">
                      <Heart className="w-4 h-4 text-amber-700" />
                      <h4 className="text-xs font-black uppercase tracking-wider">
                        Data Konfidensial Klien RUTH
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                        <span className="font-semibold text-amber-900 block text-[11px] mb-0.5">1. Nama Lengkap:</span>
                        <span className="font-bold text-gray-900 text-sm">{maskPHI(detailPenjadwalanModal.nama, isMaskedPHI)}</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                        <span className="font-semibold text-amber-900 block text-[11px] mb-0.5">2. Nama Panggilan:</span>
                        <span className="font-bold text-gray-900 text-sm">{maskPHI(detailPenjadwalanModal.nama_panggilan || '-', isMaskedPHI)}</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                        <span className="font-semibold text-amber-900 block text-[11px] mb-0.5">Jenis Kelamin:</span>
                        <span className="font-bold text-[#3E0F8D]">Perempuan (P) [Kerahasiaan Yayasan]</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                        <span className="font-semibold text-amber-900 block text-[11px] mb-0.5">3. Usia:</span>
                        <span className="font-bold text-gray-900">
                          {detailPenjadwalanModal.usia !== undefined && detailPenjadwalanModal.usia !== '' && detailPenjadwalanModal.usia !== null
                            ? `${detailPenjadwalanModal.usia} Tahun`
                            : '-'}
                        </span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                        <span className="font-semibold text-amber-900 block text-[11px] mb-0.5">4. Agama:</span>
                        <span className="font-bold text-gray-900">{detailPenjadwalanModal.agama || '-'}</span>
                      </div>
                      <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-300">
                        <span className="font-semibold text-emerald-900 block text-[11px] mb-0.5">5. Saat Masuk RUTH Mengandung:</span>
                        <span className="font-extrabold text-emerald-900 text-xs">
                          {detailPenjadwalanModal.status_mengandung || '-'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Informasi Sesi & Konselor */}
                  <div className="p-3.5 bg-purple-50/60 rounded-xl border border-purple-200 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="font-medium text-gray-500 block">P.J. Konselor:</span>
                      <span className="font-bold text-[#3E0F8D]">{detailPenjadwalanModal.pj_konselor || 'Belum Ditentukan'}</span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-500 block">Jadwal Sesi:</span>
                      <span className="font-semibold text-gray-900">{formatDate(detailPenjadwalanModal.tanggal_jadwal)} ({detailPenjadwalanModal.jam_sesi || '-'})</span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-500 block">Tempat / Mode:</span>
                      <span className="font-semibold text-gray-900">{detailPenjadwalanModal.online_offline || 'Offline'} {detailPenjadwalanModal.tempat_konseling ? `• ${detailPenjadwalanModal.tempat_konseling}` : ''}</span>
                    </div>
                    <div>
                      <span className="font-medium text-gray-500 block">Status Sesi:</span>
                      <span className="font-bold text-gray-900">{detailPenjadwalanModal.status_sesi || 'Menunggu Sesi'}</span>
                    </div>
                  </div>

                  {detailPenjadwalanModal.riwayat_obat && (
                    <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 text-xs">
                      <span className="font-bold text-amber-900 block mb-0.5">💊 Riwayat Obat / Resep Sebelumnya:</span>
                      <p className="font-semibold text-amber-950 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.riwayat_obat, isMaskedPHI)}</p>
                    </div>
                  )}

                  {detailPenjadwalanModal.catatan_jadwal && (
                    <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                      <span className="font-medium text-gray-500 block mb-0.5">Catatan Sesi / Topik Bahasan:</span>
                      <p className="font-semibold text-gray-800 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.catatan_jadwal, isMaskedPHI)}</p>
                    </div>
                  )}
                </div>
              ) : (
                /* ======================================================================= */
                /* MODAL DETAIL KLIEN EXTERNAL (LENGKAP)                                   */
                /* ======================================================================= */
                <>
                  {/* Identitas Kontak */}
                  <div>
                    <h4 className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                      <User className="w-4 h-4 text-[#3E0F8D]" />
                      <span>Kontak & Registrasi</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-2 bg-purple-50/50 p-3 rounded-xl border border-purple-100">
                      <div>
                        <span className="font-medium text-gray-500">Nama Panggilan:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.nama_panggilan || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Nomor WhatsApp:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.no_wa || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Email:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskEmail(detailPenjadwalanModal.email, isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Tanggal Registrasi:</span>{' '}
                        <span className="font-semibold text-gray-900">{formatDate(detailPenjadwalanModal.tgl_masuk)}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="font-medium text-gray-500">Alamat Tempat Tinggal:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.alamat, isMaskedPHI)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Data Demografi & Etnisitas */}
                  <div>
                    <h4 className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                      <Users className="w-4 h-4 text-[#3E0F8D]" />
                      <span>Data Demografi & Etnisitas (Suku Bangsa, Agama, dll.)</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded-xl border border-gray-200">
                      <div>
                        <span className="font-medium text-gray-500">Suku Bangsa:</span>{' '}
                        <span className="font-bold text-[#3E0F8D]">{detailPenjadwalanModal.suku_bangsa || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Agama:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.agama || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Tempat, Tgl Lahir:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.tempat_tanggal_lahir || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Usia:</span>{' '}
                        <span className="font-semibold text-gray-900">
                          {detailPenjadwalanModal.usia !== undefined && detailPenjadwalanModal.usia !== '' ? `${detailPenjadwalanModal.usia} Tahun` : '-'}
                        </span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Pendidikan Terakhir:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.pendidikan_terakhir || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Pekerjaan:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.pekerjaan || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Instansi / Lembaga:</span>{' '}
                        <span className="font-semibold text-gray-900">{maskPHI(detailPenjadwalanModal.nama_instansi || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Semester / Kelas:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.semester_kelas || '-'}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                      <Info className="w-4 h-4 text-[#3E0F8D]" />
                      <span>Status Sosial & Keluarga</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded-xl border border-gray-200">
                      <div>
                        <span className="font-medium text-gray-500">Status Perkawinan:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.status_perkawinan || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Status Orang Tua:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.status_orang_tua || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Anak Keberapa:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.anak_keberapa || '-'}</span>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500">Tinggal Dengan:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.tinggal_dengan_siapa || '-'}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="font-medium text-gray-500">Permintaan Atas Siapa:</span>{' '}
                        <span className="font-semibold text-gray-900">{detailPenjadwalanModal.permintaan_atas_siapa || '-'}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-[#3E0F8D] uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                      <FileText className="w-4 h-4 text-[#3E0F8D]" />
                      <span>Data Masalah & Riwayat Konseling</span>
                    </h4>
                    <div className="space-y-2 bg-gray-50 p-3 rounded-xl border border-gray-200">
                      <div>
                        <span className="font-medium text-gray-500 block mb-0.5">Keluhan / Masalah Utama:</span>
                        <p className="font-semibold text-gray-900 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.masalah_utama || '-', isMaskedPHI)}</p>
                      </div>
                      <div>
                        <span className="font-medium text-gray-500 block mb-0.5">Tanda / Gejala Masalah:</span>
                        <p className="font-semibold text-gray-900 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.tanda_masalah || '-', isMaskedPHI)}</p>
                      </div>
                      <div className="pt-1 border-t border-gray-200">
                        <div>
                          <span className="font-medium text-gray-500">Terakhir ke Psikolog/Psikiater:</span>{' '}
                          <span className="font-semibold text-gray-900">{detailPenjadwalanModal.terakhir_ke_psikolog_psikiater || '-'}</span>
                        </div>
                      </div>
                      {detailPenjadwalanModal.history_psikolog_psikiater_lama && (
                        <div className="pt-1 border-t border-gray-200">
                          <span className="font-medium text-gray-500 block mb-0.5">Riwayat Penanganan Lama:</span>
                          <p className="font-semibold text-gray-900 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.history_psikolog_psikiater_lama, isMaskedPHI)}</p>
                        </div>
                      )}
                      {detailPenjadwalanModal.riwayat_obat && (
                        <div className="pt-1 border-t border-amber-200 bg-amber-50/70 p-2.5 rounded-lg mt-1">
                          <span className="font-bold text-amber-900 block mb-0.5">💊 Riwayat Obat / Resep Sebelumnya:</span>
                          <p className="font-semibold text-amber-950 whitespace-pre-wrap">{maskPHI(detailPenjadwalanModal.riwayat_obat, isMaskedPHI)}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Riwayat Pembaruan Data */}
              {(detailPenjadwalanModal.edited_by || detailPenjadwalanModal.edited_at) && (
                <div className="bg-purple-50 p-3 rounded-xl border border-purple-200 text-[11px] text-purple-800 flex items-center justify-between">
                  <span>Terakhir diperbarui oleh: {String(detailPenjadwalanModal.edited_by || '-')}</span>
                  <span>Waktu: {detailPenjadwalanModal.edited_at ? formatDate(detailPenjadwalanModal.edited_at) : '-'}</span>
                </div>
              )}
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const item = detailPenjadwalanModal;
                    setDetailPenjadwalanModal(null);
                    openEditModal(item);
                  }}
                  className="px-4 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Data Klien Ini</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailPenjadwalanModal(null)}
                className="ml-auto px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-100 transition-all cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal for Archiving */}
      <ArchiveConfirmModal
        isOpen={!!archiveTarget}
        title="Arsipkan Data Klien"
        itemName={archiveTarget?.nama || ''}
        module="BOAS"
        category="Penjadwalan Klien"
        onClose={() => setArchiveTarget(null)}
        onConfirm={async (reason) => {
          if (archiveTarget) {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }
        }}
      />

      {/* Delete Permanent Confirmation Modal (Admin BOAS Only) */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={true}
          title="Hapus Permanen Penjadwalan Klien"
          itemName={deleteTarget.nama}
          module="BOAS"
          category="Penjadwalan Klien"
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
