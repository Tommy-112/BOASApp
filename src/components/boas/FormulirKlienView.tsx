import React, { useState } from 'react';
import { 
  ClipboardList, 
  Search, 
  Plus, 
  Edit3, 
  Archive, 
  ShieldCheck, 
  Download, 
  RefreshCw, 
  FileText, 
  Phone, 
  Mail, 
  MapPin, 
  AlertTriangle, 
  CheckCircle2, 
  X, 
  ChevronDown, 
  ChevronUp,
  User,
  Heart,
  Baby,
  Briefcase,
  Calendar,
  Layers,
  Sparkles,
  Trash2
} from 'lucide-react';
import { FormulirKlien } from '../../types';
import { formatDate, maskPHI, maskPhone, maskEmail } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface FormulirKlienViewProps {
  data: FormulirKlien[];
  onAdd: (item: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<FormulirKlien>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  onSyncGForm: () => Promise<{ success: boolean; pulledCount: number }>;
  onScheduleClient?: (klien: FormulirKlien) => void;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
}

export const FormulirKlienView: React.FC<FormulirKlienViewProps> = ({
  data,
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  onSyncGForm,
  onScheduleClient,
  isMaskedPHI,
  canEdit,
  canDelete = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterSource, setFilterSource] = useState<string>('ALL');
  const [filterConsent, setFilterConsent] = useState<string>('ALL');
  const [filterGender, setFilterGender] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('latest');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Modal State
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FormulirKlien | null>(null);
  const [inputMethod, setInputMethod] = useState<'manual' | 'gform'>('manual');
  const [gformFetchStatus, setGformFetchStatus] = useState<string | null>(null);

  /**
   * =============================================================================
   * DEVELOPER GFORM INTEGRATION HOOK
   * =============================================================================
   * Fungsi di bawah ini disediakan kosong (stubbed) untuk diisi langsung oleh Anda
   * saat menghubungkan form intake ini dengan Google Form / Google Sheets API.
   * 
   * Petunjuk Pengisian:
   * 1. Hubungkan endpoint spreadsheet atau webhook Google Forms.
   * 2. Ambil data respons pendaftaran 26 variabel klinis.
   * 3. Petakan ke dalam setFormData({...}) secara otomatis.
   * =============================================================================
   */
  const fetchIntakeFromGoogleForm = async () => {
    // [EMPTY FOR DEVELOPER LIVE INTEGRATION]
    // Nanti kode buat hubungin GForm bakal ada disini
    try {
      setGformFetchStatus('Menghubungkan ke Google Forms API...');
      
      /* BAGIAN KOSONG UNTUK DIISI PENGEMBANG SAAT REVISI */

      setGformFetchStatus('Slot Google Form siap dihubungkan pada fungsi fetchIntakeFromGoogleForm()');
    } catch (error) {
      console.error('GForm error:', error);
      setGformFetchStatus('Gagal menghubungkan ke Google Form');
    }
  };
  
  const [formData, setFormData] = useState({
    timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    client_category: 'client_external' as 'client_external' | 'client_ruth' | string,
    informed_consent: true,
    nama_lengkap: '',
    nama_panggilan: '',
    no_wa: '',
    email: '',
    kelamin: 'P' as 'L' | 'P',
    tempat_tanggal_lahir: '',
    usia: '' as string | number,
    status_perkawinan: 'Belum Menikah' as FormulirKlien['status_perkawinan'],
    status_mengandung: 'Tidak' as FormulirKlien['status_mengandung'],
    alamat: '',
    anak_keberapa: '',
    status_orang_tua: 'Lengkap Bersama' as FormulirKlien['status_orang_tua'],
    tinggal_dengan_siapa: 'Orang Tua' as FormulirKlien['tinggal_dengan_siapa'],
    agama: '',
    suku_bangsa: '',
    pendidikan_terakhir: 'S1' as FormulirKlien['pendidikan_terakhir'],
    pekerjaan: '',
    nama_instansi: '',
    semester_kelas: '',
    permintaan_atas_siapa: 'Sendiri' as FormulirKlien['permintaan_atas_siapa'],
    masalah_utama: '',
    terakhir_ke_psikolog_psikiater: '',
    history_psikolog_psikiater_lama: '',
    riwayat_obat: '',
    tanda_masalah: '',
    file_bukti_pembayaran: '',
    source: 'Manual_Input' as 'GForm_Sync' | 'Manual_Input',
  });

  const handleSyncGForm = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await onSyncGForm();
      setSyncFeedback(`Berhasil menarik ${res.pulledCount} respon otomatis dari Google Form!`);
      setTimeout(() => setSyncFeedback(null), 5000);
    } catch (err: any) {
      setSyncFeedback('Gagal menarik data dari Google Form.');
    } finally {
      setIsSyncing(false);
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setInputMethod('manual');
    setGformFetchStatus(null);
    setFormData({
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      client_category: 'client_external',
      informed_consent: true,
      nama_lengkap: '',
      nama_panggilan: '',
      no_wa: '',
      email: '',
      kelamin: 'P',
      tempat_tanggal_lahir: '',
      usia: '',
      status_perkawinan: 'Belum Menikah',
      status_mengandung: 'Tidak',
      alamat: '',
      anak_keberapa: '',
      status_orang_tua: 'Lengkap Bersama',
      tinggal_dengan_siapa: 'Orang Tua',
      agama: '',
      suku_bangsa: '',
      pendidikan_terakhir: 'S1',
      pekerjaan: '',
      nama_instansi: '',
      semester_kelas: '',
      permintaan_atas_siapa: 'Sendiri',
      masalah_utama: '',
      terakhir_ke_psikolog_psikiater: '',
      history_psikolog_psikiater_lama: '',
      riwayat_obat: '',
      tanda_masalah: '',
      file_bukti_pembayaran: '',
      source: 'Manual_Input',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: FormulirKlien) => {
    setEditingItem(item);
    setInputMethod('manual');
    setGformFetchStatus(null);
    setFormData({
      timestamp: item.timestamp,
      client_category:
        item.client_category ||
        (item.status_mengandung && item.status_mengandung !== 'Tidak' ? 'client_ruth' : 'client_external'),
      informed_consent: item.informed_consent,
      nama_lengkap: item.nama_lengkap,
      nama_panggilan: item.nama_panggilan,
      no_wa: item.no_wa || '',
      email: item.email || '',
      kelamin: item.kelamin || 'P',
      tempat_tanggal_lahir: item.tempat_tanggal_lahir || '',
      usia: item.usia !== undefined ? item.usia : '',
      status_perkawinan: item.status_perkawinan || 'Belum Menikah',
      status_mengandung: item.status_mengandung || 'Tidak',
      alamat: item.alamat || '',
      anak_keberapa: item.anak_keberapa || '',
      status_orang_tua: item.status_orang_tua || 'Lengkap Bersama',
      tinggal_dengan_siapa: item.tinggal_dengan_siapa || 'Sendiri',
      agama: item.agama || '',
      suku_bangsa: item.suku_bangsa || '',
      pendidikan_terakhir: item.pendidikan_terakhir || 'S1',
      pekerjaan: item.pekerjaan || '',
      nama_instansi: item.nama_instansi || '',
      semester_kelas: item.semester_kelas || '',
      permintaan_atas_siapa: item.permintaan_atas_siapa || 'Sendiri',
      masalah_utama: item.masalah_utama || '',
      terakhir_ke_psikolog_psikiater: item.terakhir_ke_psikolog_psikiater || '',
      history_psikolog_psikiater_lama: item.history_psikolog_psikiater_lama || '',
      riwayat_obat: item.riwayat_obat || '',
      tanda_masalah: item.tanda_masalah || '',
      file_bukti_pembayaran: item.file_bukti_pembayaran || '',
      source: item.source || 'Manual_Input',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isRuthClient = formData.client_category === 'client_ruth';
    if (!formData.nama_lengkap.trim()) return;
    if (!isRuthClient && !formData.masalah_utama.trim()) return;

    let payload: any;
    if (isRuthClient) {
      payload = {
        timestamp: editingItem ? formData.timestamp : new Date().toISOString().replace('T', ' ').substring(0, 19),
        client_category: 'client_ruth',
        informed_consent: true,
        source: formData.source || 'Manual_Input',
        nama_lengkap: formData.nama_lengkap.trim(),
        nama_panggilan: formData.nama_panggilan.trim(),
        kelamin: 'P', // Selalu perempuan untuk klien RUTH
        usia: formData.usia !== '' ? Number(formData.usia) : null,
        agama: formData.agama ? formData.agama.trim() : null,
        status_mengandung: formData.status_mengandung ? formData.status_mengandung.trim() : null,
        // Sisanya dikosongkan/null agar arsitektur database tetap sama
        no_wa: null,
        email: null,
        tempat_tanggal_lahir: null,
        alamat: null,
        status_perkawinan: null,
        suku_bangsa: null,
        anak_keberapa: null,
        status_orang_tua: null,
        tinggal_dengan_siapa: null,
        pendidikan_terakhir: null,
        pekerjaan: null,
        nama_instansi: null,
        semester_kelas: null,
        permintaan_atas_siapa: null,
        masalah_utama: 'Klien RUTH',
        terakhir_ke_psikolog_psikiater: null,
        history_psikolog_psikiater_lama: null,
        riwayat_obat: null,
        tanda_masalah: null,
        file_bukti_pembayaran: null,
      };
    } else {
      payload = {
        ...formData,
        timestamp: editingItem ? formData.timestamp : new Date().toISOString().replace('T', ' ').substring(0, 19),
        status_mengandung: 'Tidak',
        usia: formData.usia !== '' ? Number(formData.usia) : 0,
      };
    }

    if (editingItem) {
      await onEdit(editingItem.id, payload as any);
    } else {
      await onAdd(payload as any);
    }
    setIsModalOpen(false);
  };

  const filteredData = React.useMemo(() => {
    return (data || [])
      .filter((d) => {
        if (!d) return false;
        const term = (searchTerm || '').toLowerCase();
        const namaLengkap = (d.nama_lengkap || '').toLowerCase();
        const namaPanggilan = (d.nama_panggilan || '').toLowerCase();
        const masalah = (d.masalah_utama || '').toLowerCase();
        const email = (d.email || '').toLowerCase();
        const noWa = (d.no_wa || '').toLowerCase();

        const matchesSearch =
          namaLengkap.includes(term) ||
          namaPanggilan.includes(term) ||
          masalah.includes(term) ||
          email.includes(term) ||
          noWa.includes(term);

        const matchesCategory =
          filterCategory === 'ALL' ||
          (d.client_category || 'client_external') === filterCategory;

        const matchesSource =
          filterSource === 'ALL' ||
          (d.source || 'Manual_Input') === filterSource;

        const matchesConsent =
          filterConsent === 'ALL' ||
          (filterConsent === 'yes' ? d.informed_consent : !d.informed_consent);

        const matchesGender =
          filterGender === 'ALL' || d.kelamin === filterGender;

        return matchesSearch && matchesCategory && matchesSource && matchesConsent && matchesGender;
      })
      .sort((a, b) => {
        if (sortBy === 'latest') {
          return new Date(b.timestamp || b.created_at || 0).getTime() - new Date(a.timestamp || a.created_at || 0).getTime();
        }
        if (sortBy === 'oldest') {
          return new Date(a.timestamp || a.created_at || 0).getTime() - new Date(b.timestamp || b.created_at || 0).getTime();
        }
        if (sortBy === 'name_asc') {
          return (a.nama_lengkap || '').localeCompare(b.nama_lengkap || '');
        }
        if (sortBy === 'name_desc') {
          return (b.nama_lengkap || '').localeCompare(a.nama_lengkap || '');
        }
        return 0;
      });
  }, [data, searchTerm, filterCategory, filterSource, filterConsent, filterGender, sortBy]);

  const activeFiltersCount = [
    filterCategory !== 'ALL',
    filterSource !== 'ALL',
    filterConsent !== 'ALL',
    filterGender !== 'ALL',
    sortBy !== 'latest',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterCategory('ALL');
    setFilterSource('ALL');
    setFilterConsent('ALL');
    setFilterGender('ALL');
    setSortBy('latest');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterCategory !== 'ALL') activeFilterChips.push({ key: 'cat', label: `Kategori: ${filterCategory === 'client_ruth' ? 'Klien RUTH' : 'Klien External'}`, onRemove: () => setFilterCategory('ALL') });
  if (filterSource !== 'ALL') activeFilterChips.push({ key: 'src', label: `Sumber: ${filterSource === 'GForm_Sync' ? 'Google Form' : 'Input Manual'}`, onRemove: () => setFilterSource('ALL') });
  if (filterConsent !== 'ALL') activeFilterChips.push({ key: 'consent', label: `Consent: ${filterConsent === 'yes' ? 'Disetujui' : 'Belum'}`, onRemove: () => setFilterConsent('ALL') });
  if (filterGender !== 'ALL') activeFilterChips.push({ key: 'gender', label: `Kelamin: ${filterGender === 'P' ? 'Perempuan' : 'Laki-laki'}`, onRemove: () => setFilterGender('ALL') });
  if (sortBy !== 'latest') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('latest') });

  return (
    <div className="space-y-6">
      {/* Schematic Notice Banner */}
      <div className="bg-gradient-to-r from-[#3E0F8D] to-[#9564DD] text-white p-5 rounded-2xl shadow-sm border-2 border-[#E4DA72]/40">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-lg bg-[#E4DA72] text-[#3E0F8D]">
                <ClipboardList className="w-5 h-5" />
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight">
                Formulir Klien (Data dari Google Form)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-purple-100 max-w-2xl leading-relaxed">
              Pusat input dan arsip raw data pendaftaran klien dari Google Form (27 Variabel Lengkap).
              Data dapat diisi manual atau ditarik otomatis dari Google Form, lalu langsung dijadwalkan ke <strong>Penjadwalan Klien</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto shrink-0">
            <button
              id="btn-sync-gform"
              onClick={handleSyncGForm}
              disabled={isSyncing}
              className="flex items-center justify-center space-x-2 bg-[#E4DA72] hover:bg-[#d8ce60] text-[#3E0F8D] font-extrabold px-5 py-2.5 rounded-xl shadow-md transition-all disabled:opacity-50 cursor-pointer w-full sm:w-auto"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menarik Data GForm...' : 'Tarik Data GForm'}</span>
            </button>

            {canEdit && (
              <button
                id="btn-add-daftar-klien"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold px-4 py-2.5 rounded-xl text-sm transition-all cursor-pointer w-full sm:w-auto"
              >
                <Plus className="w-4 h-4" />
                <span>Input Formulir Baru</span>
              </button>
            )}
          </div>
        </div>

        {syncFeedback && (
          <div className="mt-4 p-3 bg-white/20 rounded-xl border border-[#E4DA72] text-xs font-bold text-[#E4DA72] flex items-center space-x-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4" />
            <span>{syncFeedback}</span>
          </div>
        )}
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl shadow-xs border border-gray-200">
        <SearchFilterBar
          searchId="search-daftar-klien-input"
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Cari berdasarkan nama lengkap, panggilan, atau masalah utama pendaftaran..."
          activeFiltersCount={activeFiltersCount}
          onResetFilters={handleResetFilters}
          activeFilterChips={activeFilterChips}
          title="Filter Pencarian Formulir Klien"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
            <FilterColumn title="KATEGORI KLIEN">
              <FilterSelect
                label="Kategori"
                value={filterCategory}
                onChange={setFilterCategory}
                options={[
                  { label: 'Semua Kategori', value: 'ALL' },
                  { label: 'Klien External', value: 'client_external' },
                  { label: 'Klien Ruth', value: 'client_ruth' },
                ]}
              />
            </FilterColumn>

            <FilterColumn title="SUMBER DATA">
              <FilterSelect
                label="Sumber Pendaftaran"
                value={filterSource}
                onChange={setFilterSource}
                options={[
                  { label: 'Semua Sumber', value: 'ALL' },
                  { label: 'Sinkronisasi Google Form', value: 'GForm_Sync' },
                  { label: 'Input Manual', value: 'Manual_Input' },
                ]}
              />
            </FilterColumn>

            <FilterColumn title="INFORMED CONSENT">
              <FilterSelect
                label="Persetujuan Layanan"
                value={filterConsent}
                onChange={setFilterConsent}
                options={[
                  { label: 'Semua Status Consent', value: 'ALL' },
                  { label: 'Disetujui (Informed Consent)', value: 'yes' },
                  { label: 'Belum Disetujui', value: 'no' },
                ]}
              />
            </FilterColumn>

            <FilterColumn title="JENIS KELAMIN">
              <FilterSelect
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

            <FilterColumn title="URUTKAN DATA">
              <FilterSelect
                label="Urutkan Berdasarkan"
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { label: 'Terbaru Ditambahkan', value: 'latest' },
                  { label: 'Terlama Ditambahkan', value: 'oldest' },
                  { label: 'Nama Lengkap (A - Z)', value: 'name_asc' },
                  { label: 'Nama Lengkap (Z - A)', value: 'name_desc' },
                ]}
              />
            </FilterColumn>
          </div>
        </SearchFilterBar>
      </div>

      {/* Intake Records List */}
      <div className="space-y-4">
        {filteredData.map((d) => {
          const isExpanded = expandedId === d.id;
          return (
            <div
              key={d.id}
              id={`daftar-card-${d.id}`}
              className="bg-white rounded-2xl shadow-xs border border-gray-200 hover:border-[#9564DD] transition-all overflow-hidden"
            >
              <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start space-x-3">
                  <div className="w-11 h-11 rounded-xl bg-purple-100 text-[#3E0F8D] font-extrabold flex items-center justify-center text-sm shrink-0 border border-purple-200">
                    {d.kelamin === 'L' ? 'L' : 'P'}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-gray-900 text-base leading-tight">
                        {maskPHI(d.nama_lengkap, isMaskedPHI)}
                      </h3>
                      <span className="text-xs text-gray-500 font-medium">
                        ({maskPHI(d.nama_panggilan, isMaskedPHI)})
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] border border-purple-200">
                        Usia: {d.usia} Thn
                      </span>
                      {d.client_category === 'client_ruth' ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                          Klien RUTH
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-300">
                          Klien External
                        </span>
                      )}
                      {d.source === 'GForm_Sync' ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center space-x-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Sinkron GForm</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 border border-gray-300">
                          Input Manual
                        </span>
                      )}
                      {d.client_category === 'client_ruth' && d.status_mengandung !== 'Tidak' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-pink-100 text-pink-800 border border-pink-300 flex items-center space-x-1">
                          <Baby className="w-3 h-3" />
                          <span>Mengandung: {d.status_mengandung}</span>
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-gray-600 mt-1 line-clamp-1 font-medium">
                      <span className="text-[#3E0F8D] font-bold">Masalah Utama:</span> {maskPHI(d.masalah_utama, isMaskedPHI)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-center mt-2 md:mt-0">
                  {onScheduleClient && (
                    <button
                      id={`btn-jadwalkan-klien-${d.id}`}
                      type="button"
                      onClick={() => onScheduleClient(d)}
                      className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#E4DA72]" />
                      <span>Jadwalkan Klien Ini</span>
                    </button>
                  )}

                  <button
                    id={`toggle-detail-${d.id}`}
                    onClick={() => setExpandedId(isExpanded ? null : d.id)}
                    className="flex items-center space-x-1 text-xs font-semibold text-[#3E0F8D] hover:text-[#9564DD] bg-purple-50 px-3 py-1.5 rounded-lg border border-purple-200 transition-colors cursor-pointer"
                  >
                    <span>{isExpanded ? 'Tutup Detail' : (d.client_category === 'client_ruth' ? 'Detail Klien RUTH' : 'Detail Lengkap (27 Data)')}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {canEdit && (
                    <div className="flex items-center space-x-1">
                      <button
                        id={`edit-daftar-${d.id}`}
                        onClick={() => openEditModal(d)}
                        title="Edit Data Pendaftaran"
                        className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        id={`archive-daftar-${d.id}`}
                        onClick={() => setArchiveTarget({ id: d.id, nama: d.nama_lengkap })}
                        title="Arsipkan Berkas"
                        className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      {canDelete && (
                        <button
                          id={`delete-daftar-${d.id}`}
                          onClick={() => setDeleteTarget({ id: d.id, nama: d.nama_lengkap })}
                          title="Hapus Permanen Berkas Formulir (Admin BOAS Only)"
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Collapsed Brief Bar */}
              <div className="px-5 py-2.5 bg-gray-50/80 border-t border-gray-100 flex flex-wrap items-center justify-between text-xs text-gray-600 gap-2">
                {d.client_category === 'client_ruth' ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="flex items-center space-x-1">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      <span>Masuk: {d.timestamp}</span>
                    </span>
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded-md font-bold text-[11px] border border-amber-200">
                      RUTH • Perempuan (P)
                    </span>
                    <span className="text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded-md text-[11px] border border-emerald-200">
                      Hamil saat masuk: {d.status_mengandung || '-'}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex items-center space-x-1">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      <span>Timestamp: {d.timestamp}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Phone className="w-3.5 h-3.5 text-gray-400" />
                      <span>{maskPhone(d.no_wa, isMaskedPHI)}</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <Mail className="w-3.5 h-3.5 text-gray-400" />
                      <span>{maskEmail(d.email, isMaskedPHI)}</span>
                    </span>
                  </div>
                )}

                <div className="flex items-center space-x-1.5 text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-purple-200">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                  <span>Tersimpan Aman</span>
                </div>
              </div>

              {/* Expanded Schematic Display: Specialized Confidential Ruth vs Full External */}
              {isExpanded && (
                d.client_category === 'client_ruth' ? (
                  <div className="p-5 bg-amber-50/30 border-t border-amber-200 text-xs text-gray-800 animate-in fade-in duration-150">
                    <div className="max-w-2xl bg-white p-5 rounded-2xl border border-amber-200 shadow-xs space-y-4">
                      <div className="flex items-center justify-between border-b border-amber-100 pb-2.5">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold">
                            <Heart className="w-4 h-4 text-amber-700" />
                          </div>
                          <div>
                            <h4 className="font-extrabold text-sm text-amber-950">
                              Data Konfidensial Klien  RUTH
                            </h4>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                          Klien RUTH
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                          <span className="text-[11px] text-gray-500 block mb-0.5 font-medium">Nama Lengkap</span>
                          <span className="font-extrabold text-gray-900 text-sm">{d.nama_lengkap}</span>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                          <span className="text-[11px] text-gray-500 block mb-0.5 font-medium">Nama Panggilan</span>
                          <span className="font-extrabold text-gray-900 text-sm">{d.nama_panggilan || '-'}</span>
                        </div>
                        <div className="p-3 bg-purple-50 rounded-xl border border-purple-100">
                          <span className="text-[11px] text-purple-700 block mb-0.5 font-medium">Jenis Kelamin</span>
                          <span className="font-extrabold text-[#3E0F8D] text-sm">Perempuan (P) [Otomatis]</span>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                          <span className="text-[11px] text-gray-500 block mb-0.5 font-medium">Usia</span>
                          <span className="font-extrabold text-gray-900 text-sm">{d.usia} Tahun</span>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                          <span className="text-[11px] text-gray-500 block mb-0.5 font-medium">Agama</span>
                          <span className="font-extrabold text-gray-900 text-sm">{d.agama || '-'}</span>
                        </div>
                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                          <span className="text-[11px] text-emerald-800 block mb-0.5 font-bold">Saat Masuk RUTH Mengandung</span>
                          <span className="font-extrabold text-emerald-950 text-sm">{d.status_mengandung || '-'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                <div className="p-5 bg-purple-50/20 border-t border-purple-100 text-xs text-gray-800 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Column 1: Biodata & Demografi */}
                    <div className="space-y-2.5 bg-white p-4 rounded-xl border border-gray-200">
                      <h4 className="font-bold text-[#3E0F8D] uppercase tracking-wider text-[11px] pb-1 border-b border-gray-100 flex items-center space-x-1.5">
                        <User className="w-3.5 h-3.5" />
                        <span>1. Data Demografi & Keluarga</span>
                      </h4>
                      <div>
                        <span className="text-gray-500 block">TTL & Usia:</span>
                        <span className="font-semibold">{maskPHI(d.tempat_tanggal_lahir, isMaskedPHI)} ({d.usia} Thn)</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Kategori Klien:</span>
                        <span className="font-semibold">
                          {d.client_category === 'client_ruth' ? 'Klien RUTH' : 'Klien External'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Status Perkawinan:</span>
                        <span className="font-semibold">{d.status_perkawinan}</span>
                      </div>
                      {d.client_category === 'client_ruth' && (
                        <div>
                          <span className="text-gray-500 block">Status Kehamilan:</span>
                          <span className="font-semibold">{d.status_mengandung}</span>
                        </div>
                      )}
                      <div>
                        <span className="text-gray-500 block">Urutan Anak & Orang Tua:</span>
                        <span className="font-semibold">{d.anak_keberapa} • {d.status_orang_tua}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Tinggal Bersama:</span>
                        <span className="font-semibold">{d.tinggal_dengan_siapa}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Agama & Suku Bangsa:</span>
                        <span className="font-semibold">{d.agama} / {d.suku_bangsa}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Alamat Domisili:</span>
                        <span className="font-semibold">{maskPHI(d.alamat, isMaskedPHI)}</span>
                      </div>
                    </div>

                    {/* Column 2: Pendidikan & Pekerjaan */}
                    <div className="space-y-2.5 bg-white p-4 rounded-xl border border-gray-200">
                      <h4 className="font-bold text-[#3E0F8D] uppercase tracking-wider text-[11px] pb-1 border-b border-gray-100 flex items-center space-x-1.5">
                        <Briefcase className="w-3.5 h-3.5" />
                        <span>2. Pendidikan & Latar Belakang</span>
                      </h4>
                      <div>
                        <span className="text-gray-500 block">Pendidikan Terakhir:</span>
                        <span className="font-semibold">{d.pendidikan_terakhir}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Pekerjaan:</span>
                        <span className="font-semibold">{maskPHI(d.pekerjaan || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Nama Instansi / Perusahaan:</span>
                        <span className="font-semibold">{maskPHI(d.nama_instansi || '-', isMaskedPHI)}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Semester / Kelas:</span>
                        <span className="font-semibold">{d.semester_kelas || '-'}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Permintaan Atas Siapa:</span>
                        <span className="font-semibold text-[#3E0F8D] bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                          {d.permintaan_atas_siapa}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Informed Consent:</span>
                        <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center space-x-1 w-fit mt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Telah Disetujui & Bertanggal</span>
                        </span>
                      </div>
                    </div>

                    {/* Column 3: Riwayat Klinis & Tanda Masalah */}
                    <div className="space-y-2.5 bg-white p-4 rounded-xl border border-gray-200">
                      <h4 className="font-bold text-[#3E0F8D] uppercase tracking-wider text-[11px] pb-1 border-b border-gray-100 flex items-center space-x-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        <span>3. Keluhan Klinis & Gejala</span>
                      </h4>
                      <div>
                        <span className="text-gray-500 block">Masalah Utama:</span>
                        <p className="font-semibold bg-gray-50 p-2 rounded-lg border border-gray-200 mt-1 leading-relaxed">
                          {maskPHI(d.masalah_utama, isMaskedPHI)}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Tanda Masalah (Gejala):</span>
                        <p className="font-semibold bg-gray-50 p-2 rounded-lg border border-gray-200 mt-1 leading-relaxed text-amber-900">
                          {maskPHI(d.tanda_masalah || '-', isMaskedPHI)}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Kunjungan Terakhir ke Psikolog/Psikiater:</span>
                        <span className="font-semibold">{d.terakhir_ke_psikolog_psikiater}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">Riwayat Psikolog/Psikiater Lama:</span>
                        <span className="font-semibold">{maskPHI(d.history_psikolog_psikiater_lama || '-', isMaskedPHI)}</span>
                      </div>
                      {d.riwayat_obat && (
                        <div className="pt-2 border-t border-amber-200 bg-amber-50/70 p-2 rounded-lg">
                          <span className="text-amber-900 block font-bold text-[11px]">💊 Riwayat Obat Sebelumnya:</span>
                          <span className="font-semibold text-amber-950">{maskPHI(d.riwayat_obat, isMaskedPHI)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {filteredData.length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
          <ClipboardList className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-bold text-gray-700">Belum ada berkas pendaftaran klien</p>
          <p className="text-xs text-gray-500 mt-1">
            Klik tombol <strong>"Tarik Data GForm"</strong> di atas untuk mengimpor respons formulir secara otomatis.
          </p>
        </div>
      )}

      {/* Modal Input & Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#3E0F8D] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ClipboardList className="w-5 h-5 text-[#E4DA72]" />
                <h3 className="font-bold text-base">
                  {editingItem ? 'Edit Formulir Pendaftaran Klien' : 'Input Manual Pendaftaran Klien'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Dropdown Pilihan Metode Input: Input Manual atau Fetch from GForm */}
              {!editingItem && (
                <div className="p-3.5 bg-purple-50/70 rounded-xl border border-purple-200 space-y-2">
                  <label className="block text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide">
                    Metode Pengisian Data:
                  </label>
                  <select
                    id="input-method-intake-select"
                    value={inputMethod}
                    onChange={(e) => {
                      const method = e.target.value as 'manual' | 'gform';
                      setInputMethod(method);
                      if (method === 'gform') {
                        fetchIntakeFromGoogleForm();
                      }
                    }}
                    className="w-full px-3 py-2 bg-white border border-purple-300 rounded-xl text-xs font-bold text-gray-800 focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="manual">Input Manual</option>
                    <option value="gform">Fetch from GForm (Tarik dari Google Form)</option>
                  </select>

                  {inputMethod === 'gform' && (
                    <div className="mt-2.5 p-3 bg-white rounded-lg border border-purple-200 text-xs text-gray-700 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#3E0F8D]">Integrasi Intake Google Form</span>
                        <button
                          type="button"
                          onClick={fetchIntakeFromGoogleForm}
                          className="px-2.5 py-1 bg-[#3E0F8D] text-white rounded-lg text-[11px] font-semibold hover:bg-[#28095E] transition-colors"
                        >
                          Tarik dari GForm
                        </button>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        Fungsi <code className="text-[#3E0F8D] font-mono font-bold">fetchIntakeFromGoogleForm()</code> telah disiapkan pada kode untuk diisi dengan endpoint formulir pendaftaran Google Form / Apps Script Anda.
                      </p>
                      {gformFetchStatus && (
                        <p className="text-[11px] font-medium text-purple-800 bg-purple-100/60 p-1.5 rounded">
                          {gformFetchStatus}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* CONDITIONAL FORM: KLIEN RUTH (KONFIDENSIAL & ESENSIAL) vs KLIEN EXTERNAL */}
              {formData.client_category === 'client_ruth' ? (
                /* ======================================================================= */
                /* FORMULIR KHUSUS KLIEN RUTH (KONFIDENSIAL - HANYA DATA ESENSIAL)       */
                /* ======================================================================= */
                <div className="bg-amber-50/60 p-4 sm:p-5 rounded-2xl border border-amber-200 space-y-4">
                  <div className="flex items-start space-x-3 pb-3 border-b border-amber-200">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-800">
                      <Heart className="w-5 h-5 text-amber-700" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-amber-950">
                        Formulir Klien RUTH
                      </h4>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Kategori Klien *</label>
                    <select
                      value={formData.client_category}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({
                          ...formData,
                          client_category: val,
                          status_mengandung: val === 'client_ruth' ? (formData.status_mengandung || '3 Bulan') : 'Tidak',
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-bold text-amber-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="client_ruth">Klien Internal (RUTH)</option>
                      <option value="client_external">Klien External (BOAS)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-bold text-gray-800 mb-1">1. Nama Lengkap *</label>
                      <input
                        type="text"
                        required
                        value={formData.nama_lengkap}
                        onChange={(e) => setFormData({ ...formData, nama_lengkap: e.target.value })}
                        placeholder="Nama lengkap klien..."
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-800 mb-1">2. Nama Panggilan *</label>
                      <input
                        type="text"
                        required
                        value={formData.nama_panggilan}
                        onChange={(e) => setFormData({ ...formData, nama_panggilan: e.target.value })}
                        placeholder="Nama panggilan..."
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block font-bold text-gray-800 mb-1">Jenis Kelamin</label>
                      <div className="w-full px-3 py-2 bg-purple-50 border border-purple-200 rounded-xl text-xs font-bold text-[#3E0F8D] flex items-center justify-between">
                        <span>Perempuan (P)</span>
                        <span className="text-[10px] text-purple-700 bg-white px-1.5 py-0.5 rounded border border-purple-200 font-semibold">
                          Otomatis Database
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-800 mb-1">3. Usia (Tahun) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={formData.usia}
                        onChange={(e) => setFormData({ ...formData, usia: e.target.value })}
                        placeholder="Contoh: 19"
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-800 mb-1">4. Agama *</label>
                      <input
                        type="text"
                        required
                        list="ruth-agama-options"
                        value={formData.agama}
                        onChange={(e) => setFormData({ ...formData, agama: e.target.value })}
                        placeholder="Pilih atau ketik agama..."
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                      <datalist id="ruth-agama-options">
                        <option value="Kristen Protestan" />
                        <option value="Katolik" />
                        <option value="Islam" />
                        <option value="Hindu" />
                        <option value="Buddha" />
                        <option value="Konghucu" />
                      </datalist>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-800 mb-1">
                      5. Saat Masuk RUTH Mengandung Berapa Bulan *
                    </label>
                    <input
                      type="text"
                      required
                      list="ruth-kandungan-options"
                      value={formData.status_mengandung}
                      onChange={(e) => setFormData({ ...formData, status_mengandung: e.target.value as any })}
                      placeholder="Contoh: 3 Bulan / 4 Bulan / Trimester 1 / Pasca Melahirkan"
                      className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                    <datalist id="ruth-kandungan-options">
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
                    <p className="text-[10px] text-gray-500 mt-1">
                      Ketik usia kandungan saat masuk (misal: "4 Bulan").
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* BAGIAN 1: IDENTITAS PRIBADI & KONTAK */}
                  <div className="bg-gray-50/70 p-3.5 rounded-xl border border-gray-200 space-y-3">
                    <h4 className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide flex items-center space-x-1.5 border-b border-gray-200 pb-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>1. Kategori Klien, Identitas Pribadi & Kontak</span>
                    </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Kategori Klien *</label>
                    <select
                      value={formData.client_category}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({
                          ...formData,
                          client_category: val,
                          status_mengandung: val === 'client_ruth' ? formData.status_mengandung : 'Tidak',
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-bold text-[#3E0F8D] focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="client_external">Klien External</option>
                      <option value="client_ruth">Klien RUTH</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Nama Lengkap *</label>
                    <input
                      type="text"
                      required
                      value={formData.nama_lengkap}
                      onChange={(e) => setFormData({ ...formData, nama_lengkap: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Nama Panggilan *</label>
                    <input
                      type="text"
                      required
                      value={formData.nama_panggilan}
                      onChange={(e) => setFormData({ ...formData, nama_panggilan: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">No. WhatsApp *</label>
                    <input
                      type="text"
                      required
                      value={formData.no_wa}
                      onChange={(e) => setFormData({ ...formData, no_wa: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Jenis Kelamin *</label>
                    <select
                      value={formData.kelamin}
                      onChange={(e) => setFormData({ ...formData, kelamin: e.target.value as 'L' | 'P' })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="P">Perempuan (P)</option>
                      <option value="L">Laki-laki (L)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Usia *</label>
                    <input
                      type="number"
                      required
                      value={formData.usia}
                      onChange={(e) => setFormData({ ...formData, usia: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tempat & Tanggal Lahir *</label>
                  <input
                    type="text"
                    required
                    value={formData.tempat_tanggal_lahir}
                    onChange={(e) => setFormData({ ...formData, tempat_tanggal_lahir: e.target.value })}
                    placeholder="Contoh: Bandung, 15 Januari 2000"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
              </div>

              {/* BAGIAN 2: STATUS SOSIAL, AGAMA, SUKU & DOMISILI */}
              <div className="bg-gray-50/70 p-3.5 rounded-xl border border-gray-200 space-y-3">
                <h4 className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide flex items-center space-x-1.5 border-b border-gray-200 pb-1.5">
                  <Heart className="w-3.5 h-3.5" />
                  <span>2. Status Sosial, Agama, Suku & Domisili</span>
                </h4>

                <div className={`grid grid-cols-1 ${formData.client_category === 'client_ruth' ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Status Perkawinan *</label>
                    <select
                      value={formData.status_perkawinan}
                      onChange={(e) => setFormData({ ...formData, status_perkawinan: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="Belum Menikah">Belum Menikah</option>
                      <option value="Menikah">Menikah</option>
                      <option value="Cerai Hidup">Cerai Hidup</option>
                      <option value="Cerai Mati">Cerai Mati</option>
                    </select>
                  </div>
                  {formData.client_category === 'client_ruth' && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Status Hamil / Mengandung *</label>
                      <select
                        value={formData.status_mengandung}
                        onChange={(e) => setFormData({ ...formData, status_mengandung: e.target.value as any })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                      >
                        <option value="Tidak">Tidak</option>
                        <option value="Trimester 1">Trimester 1</option>
                        <option value="Trimester 2">Trimester 2</option>
                        <option value="Trimester 3">Trimester 3</option>
                        <option value="Pasca Melahirkan">Pasca Melahirkan</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Agama</label>
                    <select
                      value={formData.agama}
                      onChange={(e) => setFormData({ ...formData, agama: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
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
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Suku Bangsa</label>
                    <input
                      type="text"
                      value={formData.suku_bangsa}
                      onChange={(e) => setFormData({ ...formData, suku_bangsa: e.target.value })}
                      placeholder="Jawa / Sunda / Batak / dll"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Alamat Domisili Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={formData.alamat}
                    onChange={(e) => setFormData({ ...formData, alamat: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Anak Keberapa</label>
                    <input
                      type="text"
                      value={formData.anak_keberapa}
                      onChange={(e) => setFormData({ ...formData, anak_keberapa: e.target.value })}
                      placeholder="Contoh: 1 dari 3 bersaudara"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Status Orang Tua</label>
                    <select
                      value={formData.status_orang_tua}
                      onChange={(e) => setFormData({ ...formData, status_orang_tua: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="Lengkap Bersama">Lengkap Bersama</option>
                      <option value="Orang Tua Cerai">Orang Tua Cerai</option>
                      <option value="Ayah Almarhum">Ayah Almarhum</option>
                      <option value="Ibu Almarhum">Ibu Almarhum</option>
                      <option value="Yatim Piatu">Yatim Piatu</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Tinggal Dengan Siapa</label>
                    <select
                      value={formData.tinggal_dengan_siapa}
                      onChange={(e) => setFormData({ ...formData, tinggal_dengan_siapa: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="Orang Tua">Orang Tua</option>
                      <option value="Sendiri">Sendiri</option>
                      <option value="Pasangan">Pasangan</option>
                      <option value="Kerabat/Wali">Kerabat / Wali</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* BAGIAN 3: PENDIDIKAN & PEKERJAAN */}
              <div className="bg-gray-50/70 p-3.5 rounded-xl border border-gray-200 space-y-3">
                <h4 className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide flex items-center space-x-1.5 border-b border-gray-200 pb-1.5">
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>3. Pendidikan, Pekerjaan & Permintaan Layanan</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Pendidikan Terakhir</label>
                    <select
                      value={formData.pendidikan_terakhir}
                      onChange={(e) => setFormData({ ...formData, pendidikan_terakhir: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="SD">SD</option>
                      <option value="SMP">SMP</option>
                      <option value="SMA/SMK">SMA / SMK</option>
                      <option value="Diploma">Diploma</option>
                      <option value="S1">S1</option>
                      <option value="S2">S2</option>
                      <option value="S3">S3</option>
                      <option value="Lainnya">Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Pekerjaan</label>
                    <input
                      type="text"
                      value={formData.pekerjaan}
                      onChange={(e) => setFormData({ ...formData, pekerjaan: e.target.value })}
                      placeholder="Mahasiswa / Karyawan / dll"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Nama Instansi / Perusahaan</label>
                    <input
                      type="text"
                      value={formData.nama_instansi}
                      onChange={(e) => setFormData({ ...formData, nama_instansi: e.target.value })}
                      placeholder="Nama kampus / kantor"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Semester / Kelas</label>
                    <input
                      type="text"
                      value={formData.semester_kelas}
                      onChange={(e) => setFormData({ ...formData, semester_kelas: e.target.value })}
                      placeholder="Contoh: Semester 6 / Kelas 12"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Permintaan Atas Siapa</label>
                    <select
                      value={formData.permintaan_atas_siapa}
                      onChange={(e) => setFormData({ ...formData, permintaan_atas_siapa: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="Sendiri">Sendiri (Inisiatif Pribadi)</option>
                      <option value="Keluarga">Keluarga</option>
                      <option value="Rujukan Dokter">Rujukan Dokter</option>
                      <option value="Perusahaan">Perusahaan</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* BAGIAN 4: KELUHAN KLINIS & RIWAYAT */}
              <div className="bg-gray-50/70 p-3.5 rounded-xl border border-gray-200 space-y-3">
                <h4 className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide flex items-center space-x-1.5 border-b border-gray-200 pb-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>4. Masalah Utama & Riwayat Klinis</span>
                </h4>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Masalah Utama (Keluhan Konseling) *</label>
                  <textarea
                    required
                    rows={2}
                    value={formData.masalah_utama}
                    onChange={(e) => setFormData({ ...formData, masalah_utama: e.target.value })}
                    placeholder="Deskripsikan masalah utama yang dihadapi klien..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tanda Masalah (Gejala Fisik & Psikologis)</label>
                  <input
                    type="text"
                    value={formData.tanda_masalah}
                    onChange={(e) => setFormData({ ...formData, tanda_masalah: e.target.value })}
                    placeholder="Contoh: Insomnia, kecemasan, palpitasi, menangis tiba-tiba"
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Terakhir ke Psikolog / Psikiater</label>
                    <input
                      type="text"
                      value={formData.terakhir_ke_psikolog_psikiater}
                      onChange={(e) => setFormData({ ...formData, terakhir_ke_psikolog_psikiater: e.target.value })}
                      placeholder="Contoh: Belum pernah / 3 bulan lalu"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">History Psikolog / Psikiater Lama</label>
                    <input
                      type="text"
                      value={formData.history_psikolog_psikiater_lama}
                      onChange={(e) => setFormData({ ...formData, history_psikolog_psikiater_lama: e.target.value })}
                      placeholder="Contoh: Pernah terapi CBT di RS / Obat antidepresan"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                {/* RIWAYAT OBAT / PENGOBATAN SEBELUMNYA */}
                <div>
                  <label className="block font-bold text-amber-900 mb-1 flex items-center space-x-1.5">
                    <span>💊 Riwayat Obat / Resep Sebelumnya</span>
                    <span className="font-normal text-gray-500 text-[11px]">(Diperlukan untuk mengetahui obat yang pernah digunakan dari konselor/psikiater sebelumnya)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={formData.riwayat_obat}
                    onChange={(e) => setFormData({ ...formData, riwayat_obat: e.target.value })}
                    placeholder="Tuliskan nama obat, psikofarmaka, resep antidepresan, atau riwayat obat dari konselor/psikiater sebelumnya..."
                    className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

              {/* INFORMED CONSENT CHECK */}
              <div className="flex items-center space-x-2 p-3 bg-purple-50 rounded-xl border border-purple-200">
                <input
                  type="checkbox"
                  id="informed-consent-check"
                  checked={formData.informed_consent}
                  onChange={(e) => setFormData({ ...formData, informed_consent: e.target.checked })}
                  className="rounded text-[#3E0F8D] focus:ring-[#9564DD] w-4 h-4"
                />
                <label htmlFor="informed-consent-check" className="font-bold text-[#3E0F8D] text-xs cursor-pointer">
                  Informed Consent Disetujui (Klien telah menyetujui persetujuan dan perlindungan kerahasiaan layanan konseling)
                </label>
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
                  className="px-5 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-xs font-semibold shadow-sm transition-all"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Simpan ke Database BOAS'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Warning Box Modal */}
      {archiveTarget && (
        <ArchiveConfirmModal
          isOpen={true}
          title="Arsipkan Formulir Klien"
          itemName={archiveTarget.nama}
          module="BOAS"
          category="Formulir Klien"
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
          title="Hapus Permanen Berkas Formulir"
          itemName={deleteTarget.nama}
          module="BOAS"
          category="Formulir Klien"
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
