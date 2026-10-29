import React, { useState } from 'react';
import { 
  Baby, 
  Search, 
  Plus, 
  Edit3, 
  Archive, 
  Calendar, 
  Scale, 
  Ruler, 
  CheckCircle2, 
  X, 
  FileHeart,
  Trash2,
  ShieldAlert,
  Lock
} from 'lucide-react';
import { DataBayi } from '../../types';
import { formatDate, maskPHI } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface DataBayiViewProps {
  data: DataBayi[];
  onAdd: (item: Omit<DataBayi, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<DataBayi>) => Promise<void>;
  onDelete: (id: string, reason?: string, withoutTrace?: boolean) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  isAdmin?: boolean;
  canDelete?: boolean;
}

export const DataBayiView: React.FC<DataBayiViewProps> = ({
  data,
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  isMaskedPHI,
  canEdit,
  isAdmin = false,
  canDelete = false,
}) => {
  // Baby client data is strictly restricted to Admin only (can be edited, archived, or deleted without a trace)
  const canAdminManage = isAdmin || canDelete;

  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isPurging, setIsPurging] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('name_asc');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DataBayi | null>(null);
  const [formData, setFormData] = useState({
    nama: '',
    tempat_tanggal_lahir: '',
    tanggal_masuk: new Date().toISOString().split('T')[0],
    tanggal_keluar: '',
    berat_badan_kg: '' as string | number,
    tinggi_badan_cm: '' as string | number,
    status: 'Tinggal Di Yayasan' as DataBayi['status'],
    catatan_medis: '',
  });

  const openAddModal = () => {
    if (!canAdminManage) return;
    setEditingItem(null);
    setFormData({
      nama: '',
      tempat_tanggal_lahir: '',
      tanggal_masuk: new Date().toISOString().split('T')[0],
      tanggal_keluar: '',
      berat_badan_kg: '',
      tinggi_badan_cm: '',
      status: 'Tinggal Di Yayasan',
      catatan_medis: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: DataBayi) => {
    if (!canAdminManage) return;
    setEditingItem(item);
    setFormData({
      nama: item.nama,
      tempat_tanggal_lahir: item.tempat_tanggal_lahir || '',
      tanggal_masuk: item.tanggal_masuk,
      tanggal_keluar: item.tanggal_keluar || '',
      berat_badan_kg: item.berat_badan_kg !== undefined ? item.berat_badan_kg : '',
      tinggi_badan_cm: item.tinggi_badan_cm || item.panjang_badan_cm || '',
      status: (item.status === 'Keluar/Diadopsi' || (item.status as any) === 'Keluar' || (item.status as any) === 'Keluar / Diadopsi') ? 'Keluar/Diadopsi' : 'Tinggal Di Yayasan',
      catatan_medis: item.catatan_medis || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdminManage || !formData.nama.trim()) return;

    const payload = {
      ...formData,
      berat_badan_kg: formData.berat_badan_kg !== '' ? Number(formData.berat_badan_kg) : 0,
      tinggi_badan_cm: formData.tinggi_badan_cm !== '' ? Number(formData.tinggi_badan_cm) : 0,
      panjang_badan_cm: formData.tinggi_badan_cm !== '' ? Number(formData.tinggi_badan_cm) : 0,
      status: formData.status as any,
    };

    if (editingItem) {
      await onEdit(editingItem.id, payload);
    } else {
      await onAdd(payload);
    }
    setIsModalOpen(false);
  };

  const handleConfirmPurgeWithoutTrace = async () => {
    if (!purgeTarget) return;
    try {
      if (onPermanentDelete) {
        await onPermanentDelete(purgeTarget.id, 'Hapus Permanen (Admin RUTH)');
      } else {
        await onDelete(purgeTarget.id, 'Hapus Permanen Tanpa Jejak (Admin Privileged Action)', true);
      }
      setPurgeTarget(null);
    } finally {
      setIsPurging(false);
    }
  };

  const filteredData = React.useMemo(() => {
    return (data || [])
      .filter((b) => {
        if (!b) return false;
        const term = (searchTerm || '').toLowerCase();
        const nama = (b.nama || '').toLowerCase();
        const ttl = (b.tempat_tanggal_lahir || '').toLowerCase();

        const matchesSearch = nama.includes(term) || ttl.includes(term);

        const bStatus = (b.status === 'Keluar/Diadopsi' || (b.status as any) === 'Keluar' || (b.status as any) === 'Keluar / Diadopsi') ? 'Keluar/Diadopsi' : 'Tinggal Di Yayasan';
        const matchesStatus = filterStatus === 'ALL' || bStatus === filterStatus;

        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'name_asc') return a.nama.localeCompare(b.nama);
        if (sortBy === 'name_desc') return b.nama.localeCompare(a.nama);
        if (sortBy === 'latest_in') return new Date(b.tanggal_masuk || 0).getTime() - new Date(a.tanggal_masuk || 0).getTime();
        return 0;
      });
  }, [data, searchTerm, filterStatus, sortBy]);

  const activeFiltersCount = [
    filterStatus !== 'ALL',
    sortBy !== 'name_asc',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterStatus('ALL');
    setSortBy('name_asc');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterStatus !== 'ALL') activeFilterChips.push({ key: 'status', label: `Status: ${filterStatus}`, onRemove: () => setFilterStatus('ALL') });
  if (sortBy !== 'name_asc') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('name_asc') });

  return (
    <div className="space-y-6">
      {/* Top action header */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Data Bayi Tinggal Di Yayasan</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-pink-100 text-pink-700 font-bold border border-pink-200">
                {filteredData.length} Bayi
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Data Bayi Tinggal Di Yayasan RUTH, Pemantauan Status (Tinggal Di Yayasan / Keluar), Tumbuh Kembang & Catatan Perawatan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {canAdminManage ? (
              <button
                id="btn-add-bayi"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#E4DA72]" />
                <span>Masukan Data Bayi</span>
              </button>
            ) : (
              <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-xs font-semibold w-full sm:w-auto justify-center">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>Hanya Admin yang dapat mengedit/menghapus</span>
              </div>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-bayi-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama bayi, tempat tanggal lahir..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Data Bayi"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="STATUS BAYI">
                <FilterSelect
                  id="filter-bayi-status-select"
                  label="Status Keberadaan"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={[
                    { label: 'Semua Status', value: 'ALL' },
                    { label: 'Tinggal Di Yayasan', value: 'Tinggal Di Yayasan' },
                    { label: 'Keluar / Diadopsi', value: 'Keluar/Diadopsi' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Nama Bayi (A - Z)', value: 'name_asc' },
                    { label: 'Nama Bayi (Z - A)', value: 'name_desc' },
                    { label: 'Tanggal Masuk Terbaru', value: 'latest_in' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Grid Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredData.map((b) => {
          const isTinggalDiYayasan = b.status !== 'Keluar/Diadopsi' && (b.status as any) !== 'Keluar' && (b.status as any) !== 'Keluar / Diadopsi';
          return (
            <div
              key={b.id}
              id={`bayi-card-${b.id}`}
              className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 hover:border-slate-300 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-700 font-extrabold flex items-center justify-center text-sm border border-pink-200 shrink-0">
                      <Baby className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-gray-900 text-sm sm:text-base leading-tight truncate">
                        {maskPHI(b.nama, isMaskedPHI)}
                      </h3>
                      <div className="mt-1">
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          isTinggalDiYayasan
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}>
                          Status: {isTinggalDiYayasan ? 'Tinggal Di Yayasan' : 'Keluar / Diadopsi'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {canAdminManage ? (
                    <div className="flex items-center space-x-1 shrink-0 self-end sm:self-start">
                      <button
                        id={`edit-bayi-${b.id}`}
                        onClick={() => openEditModal(b)}
                        title="Edit Data Bayi (Admin Only)"
                        className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        id={`archive-bayi-${b.id}`}
                        onClick={() => setArchiveTarget({ id: b.id, nama: b.nama })}
                        title="Arsipkan Data Bayi (Pindah ke Tab Arsip RUTH)"
                        className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      <button
                        id={`purge-bayi-${b.id}`}
                        onClick={() => setPurgeTarget({ id: b.id, nama: b.nama })}
                        title="Hapus Tanpa Jejak (Admin Only - Hapus Permanen Langsung)"
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-400 flex items-center space-x-1 bg-gray-50 px-2 py-1 rounded-md border border-gray-100">
                      <Lock className="w-3 h-3 text-gray-400" />
                      <span>Hanya-Lihat</span>
                    </div>
                  )}
                </div>

                {/* Data Detail Fields */}
                <div className="mt-4 space-y-2 text-xs text-gray-600 border-t border-gray-100 pt-3">
                  <div className="flex items-center space-x-2">
                    <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="text-gray-500">TTL:</span>
                    <span className="text-gray-900 font-medium">{maskPHI(b.tempat_tanggal_lahir, isMaskedPHI)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center space-x-1">
                      <span className="text-gray-500">Tgl Masuk:</span>
                      <span className="text-gray-900 font-medium">{formatDate(b.tanggal_masuk)}</span>
                    </div>
                    {b.tanggal_keluar && (
                      <div className="flex items-center space-x-1">
                        <span className="text-gray-500">Tgl Keluar:</span>
                        <span className="text-gray-900 font-medium">{formatDate(b.tanggal_keluar)}</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 bg-gray-50 p-2 rounded-xl border border-gray-100">
                    <div className="flex items-center space-x-1.5">
                      <Scale className="w-3.5 h-3.5 text-purple-600" />
                      <span>BB: <strong>{b.berat_badan_kg} kg</strong></span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <Ruler className="w-3.5 h-3.5 text-purple-600" />
                      <span>TB: <strong>{b.tinggi_badan_cm || b.panjang_badan_cm} cm</strong></span>
                    </div>
                  </div>
                  {b.catatan_medis && (
                    <div className="flex items-start space-x-1.5 text-gray-600 pt-1">
                      <FileHeart className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                      <span className="text-[11px] leading-relaxed italic">{maskPHI(b.catatan_medis, isMaskedPHI)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredData.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-gray-200">
            <Baby className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-semibold">Belum ada data bayi</p>
          </div>
        )}
      </div>

      {/* Modal Add / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-purple-100">
            <div className="p-5 bg-gradient-to-r from-[#3E0F8D] to-[#9564DD] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Baby className="w-5 h-5 text-[#E4DA72]" />
                <h3 className="font-bold text-base">
                  {editingItem ? 'Edit Data Bayi' : 'Masukan Data Bayi'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Nama Bayi *</label>
                <input
                  type="text"
                  required
                  value={formData.nama}
                  onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Tempat & Tanggal Lahir *</label>
                <input
                  type="text"
                  required
                  value={formData.tempat_tanggal_lahir}
                  onChange={(e) => setFormData({ ...formData, tempat_tanggal_lahir: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tanggal Masuk *</label>
                  <input
                    type="date"
                    required
                    value={formData.tanggal_masuk}
                    onChange={(e) => setFormData({ ...formData, tanggal_masuk: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Status Bayi *</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as DataBayi['status'] })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Tinggal Di Yayasan">Tinggal Di Yayasan</option>
                    <option value="Keluar/Diadopsi">Keluar / Diadopsi</option>
                  </select>
                </div>
              </div>

              {formData.status === 'Keluar/Diadopsi' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tanggal Keluar</label>
                  <input
                    type="date"
                    value={formData.tanggal_keluar}
                    onChange={(e) => setFormData({ ...formData, tanggal_keluar: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Berat Badan (Kg) *</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={formData.berat_badan_kg}
                    onChange={(e) => setFormData({ ...formData, berat_badan_kg: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tinggi Badan (Cm) *</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={formData.tinggi_badan_cm}
                    onChange={(e) => setFormData({ ...formData, tinggi_badan_cm: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Catatan Medis & Observasi</label>
                <textarea
                  rows={2}
                  value={formData.catatan_medis}
                  onChange={(e) => setFormData({ ...formData, catatan_medis: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Input ke Database RUTH'}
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
          title="Arsipkan Data Bayi"
          itemName={archiveTarget.nama}
          module="RUTH"
          category="Data Bayi"
          onClose={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }}
        />
      )}

      {/* Admin Privileged: Hapus Permanen Tanpa Jejak Modal */}
      {purgeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden">
            <div className="p-4 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ShieldAlert className="w-5 h-5 text-amber-300" />
                <h3 className="font-extrabold text-sm sm:text-base">
                  Hapus Data Bayi Tanpa Jejak (Admin)
                </h3>
              </div>
              <button
                onClick={() => setPurgeTarget(null)}
                disabled={isPurging}
                className="text-red-100 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-gray-700">
              <div className="p-3 bg-red-50 rounded-xl border border-red-200 space-y-1">
                <p className="font-extrabold text-red-900 text-sm">
                  Peringatan Pengecualian Khusus Admin
                </p>
                <p className="text-red-700 text-[11px] leading-relaxed">
                  Tindakan ini akan <strong>menghapus rekam data "{purgeTarget.nama}" secara langsung dan permanen dari sistem tanpa meninggalkan jejak atau salinan di Arsip RUTH</strong>.
                </p>
              </div>

              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-600 space-y-1 text-[11px]">
                <p className="font-semibold text-gray-800">Perbedaan dengan Arsip Biasa:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li><strong>Arsip Biasa:</strong> Data dipindahkan ke tab Arsip RUTH dan dapat dipulihkan sewaktu-waktu.</li>
                  <li><strong>Hapus Tanpa Jejak:</strong> Dihapus total dari server/database tanpa rekaman arsip.</li>
                </ul>
              </div>

              <p className="font-semibold text-gray-800 pt-1">
                Apakah Anda yakin ingin menghapus data bayi <strong>"{purgeTarget.nama}"</strong> tanpa jejak?
              </p>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-end space-x-2.5">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                disabled={isPurging}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-100 transition-colors"
              >
                Batalkan
              </button>
              <button
                type="button"
                onClick={handleConfirmPurgeWithoutTrace}
                disabled={isPurging}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isPurging ? 'Menghapus...' : 'Ya, Hapus Tanpa Jejak'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
