import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  Upload, 
  Link as LinkIcon, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Search, 
  Download, 
  RefreshCw, 
  Eye, 
  Database,
  ArrowRight,
  ShieldCheck,
  Calendar,
  UserCheck,
  Sliders,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { FormulirKlien, CalonKonselor } from '../../types';
import { authFetch } from '../../utils/authFetch';
import {
  signInWithGoogleFormsAndSheets,
  getGoogleFormsAccessToken,
  getCurrentGoogleFormsUser,
  signOutGoogleFormsAndSheets,
} from '../../services/googleCalendarService';
import {
  GFormFieldKey,
  ParsedGFormRecord,
  EMPTY_COLUMN_MAPPING,
  parseRawCsvTable,
  detectKonselingColumnMapping,
  buildRecordsFromMapping,
  mapParsedRecordToFormulirKlien,
  mapParsedRecordToCalonKonselor,
} from '../../utils/konselingCsvParser';

interface GoogleFormIntegrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: 'klien' | 'calon_konselor';
  onImportToDatabase?: (records: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[]) => Promise<void>;
  onImportCalonToDatabase?: (records: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[]) => Promise<void>;
  onSyncComplete?: () => Promise<void>;
  onScheduleClient?: (record: any) => void;
}

export const GoogleFormIntegrationModal: React.FC<GoogleFormIntegrationModalProps> = ({
  isOpen,
  onClose,
  mode = 'klien',
  onImportToDatabase,
  onImportCalonToDatabase,
  onSyncComplete,
  onScheduleClient,
}) => {
  const isCalonMode = mode === 'calon_konselor';
  const legacyStorageUrlKey = isCalonMode ? 'boas_calon_konselor_gform_csv_url' : 'boas_gform_csv_url';
  const privateSourceKey = isCalonMode ? 'boas_calon_konselor_private_source' : 'boas_gform_private_source';
  const [activeTab, setActiveTab] = useState<'upload' | 'settings'>('upload');

  // Modul 1: Authenticated Private Google Forms/Sheets Server Sync State
  const [sourceType, setSourceType] = useState<'sheets' | 'forms'>('sheets');
  const [resourceInput, setResourceInput] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(privateSourceKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        return typeof parsed?.resourceIdOrUrl === 'string' ? parsed.resourceIdOrUrl : '';
      }
    } catch {
      // ignore invalid JSON
    }
    return '';
  });
  const [sheetRange, setSheetRange] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(privateSourceKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        return typeof parsed?.sheetRange === 'string' ? parsed.sheetRange : '';
      }
    } catch {
      // ignore invalid JSON
    }
    return '';
  });
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(
    () => getCurrentGoogleFormsUser()?.email || null
  );
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  const [liveUrlError, setLiveUrlError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.removeItem(legacyStorageUrlKey);
  }, [legacyStorageUrlKey]);

  // Modul 2: File Upload State
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsedRecords, setParsedRecords] = useState<ParsedGFormRecord[]>([]);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDetailRecord, setSelectedDetailRecord] = useState<ParsedGFormRecord | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [csvOriginalHeaders, setCsvOriginalHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<GFormFieldKey, number>>(EMPTY_COLUMN_MAPPING);
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  // Parse CSV/TSV text into records with intelligent scored header matching
  const parseCSV = (csvText: string, sourceName = 'File CSV') => {
    try {
      const { origHeaders, dataRows } = parseRawCsvTable(csvText);
      const autoMapping = detectKonselingColumnMapping(origHeaders);
      const records = buildRecordsFromMapping(origHeaders, dataRows, autoMapping, isCalonMode);

      setCsvOriginalHeaders(origHeaders);
      setCsvRawRows(dataRows);
      setColumnMapping(autoMapping);
      setParsedRecords(records);
      setSelectedRecordIds(new Set(records.map((r) => r.id)));
      setFeedbackMessage({
        type: 'success',
        text: `Berhasil memproses ${records.length} respons dari ${sourceName} (${origHeaders.length} kolom pertanyaan terdeteksi). Anda dapat memeriksa atau menyesuaikan pemetaan kolom di bawah.`,
      });
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: `Gagal membaca file CSV: ${err.message || 'Format tidak valid'}`,
      });
    }
  };

  const handleUpdateColumnMapping = (field: GFormFieldKey, colIndex: number) => {
    const nextMapping = { ...columnMapping, [field]: colIndex };
    setColumnMapping(nextMapping);
    if (csvOriginalHeaders.length > 0 && csvRawRows.length > 0) {
      const nextRecords = buildRecordsFromMapping(csvOriginalHeaders, csvRawRows, nextMapping, isCalonMode);
      setParsedRecords(nextRecords);
      setSelectedRecordIds(new Set(nextRecords.map((r) => r.id)));
    }
  };

  // Handle local file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        parseCSV(content, file.name);
      }
    };
    reader.readAsText(file);
  };

  // Handle drag & drop
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        parseCSV(content, file.name);
      }
    };
    reader.readAsText(file);
  };

  // Modul 1: Authenticated Private Server Sync (Google Forms / Sheets API via OAuth)
  const handleConnectGoogleAccount = async () => {
    setIsConnectingGoogle(true);
    setLiveUrlError(null);
    try {
      const result = await signInWithGoogleFormsAndSheets();
      if (result) {
        setGoogleUserEmail(result.user.email || result.user.displayName || 'Akun Google Terhubung');
      }
    } catch (err: any) {
      setLiveUrlError(err?.message || 'Gagal menghubungkan akun Google.');
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogleAccount = async () => {
    await signOutGoogleFormsAndSheets();
    setGoogleUserEmail(null);
  };

  const handleSyncPrivateServer = async () => {
    const trimmed = resourceInput.trim();
    if (!trimmed) {
      setLiveUrlError('Harap masukkan tautan edit privat atau ID Google Sheets / Google Form.');
      return;
    }
    if (trimmed.includes('2PACX-') || /\/pub(\?|html|$)/i.test(trimmed)) {
      setLiveUrlError('Tautan publikasi web (/pub?output=csv) tidak digunakan demi privasi PII klien. Gunakan URL /edit privat atau ID file.');
      return;
    }

    let token = getGoogleFormsAccessToken();
    if (!token) {
      setIsConnectingGoogle(true);
      try {
        const authResult = await signInWithGoogleFormsAndSheets();
        if (!authResult) {
          setIsConnectingGoogle(false);
          return;
        }
        token = authResult.accessToken;
        setGoogleUserEmail(authResult.user.email || authResult.user.displayName || 'Akun Google Terhubung');
      } catch (err: any) {
        setIsConnectingGoogle(false);
        setLiveUrlError(err?.message || 'Otorisasi Google diperlukan untuk membaca data privat.');
        return;
      } finally {
        setIsConnectingGoogle(false);
      }
    }

    setLiveUrlError(null);
    setIsFetchingLive(true);
    setFeedbackMessage(null);

    try {
      localStorage.setItem(
        privateSourceKey,
        JSON.stringify({ sourceType, resourceIdOrUrl: trimmed, sheetRange: sheetRange.trim() })
      );

      const endpoint = isCalonMode
        ? '/api/boas/calon-konselor/sync-gform'
        : '/api/boas/formulir-klien/sync-gform';

      const res = await authFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: token,
          sourceType,
          resourceIdOrUrl: trimmed,
          sheetRange: sheetRange.trim() || undefined,
          targetMode: mode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menarik data dari Google API melalui server.');
      }

      if (onSyncComplete) {
        await onSyncComplete();
      }
      setFeedbackMessage({
        type: 'success',
        text: data.message || `Berhasil menarik ${data.pulledCount || 0} data baru ke database BOAS.`,
      });
    } catch (err: any) {
      setLiveUrlError(err?.message || 'Gagal menyinkronkan data privat.');
    } finally {
      setIsFetchingLive(false);
    }
  };

  // Toggle selection
  const toggleSelectAll = () => {
    if (selectedRecordIds.size === parsedRecords.length) {
      setSelectedRecordIds(new Set());
    } else {
      setSelectedRecordIds(new Set(parsedRecords.map((r) => r.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    const next = new Set(selectedRecordIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedRecordIds(next);
  };

  // Import selected rows into BOAS database
  const handleImportSelected = async () => {
    if (isCalonMode) {
      if (!onImportCalonToDatabase) return;
    } else if (!onImportToDatabase) {
      return;
    }
    const selected = parsedRecords.filter((r) => selectedRecordIds.has(r.id));
    if (selected.length === 0) {
      setFeedbackMessage({ type: 'info', text: 'Pilih minimal satu baris data untuk diimpor ke database.' });
      return;
    }

    setIsImporting(true);
    try {
      if (isCalonMode && onImportCalonToDatabase) {
        const toImport = selected.map(mapParsedRecordToCalonKonselor);
        await onImportCalonToDatabase(toImport);
      } else if (onImportToDatabase) {
        const toImport = selected.map(mapParsedRecordToFormulirKlien);
        await onImportToDatabase(toImport);
      }
      setFeedbackMessage({
        type: 'success',
        text: isCalonMode
          ? `Sukses! ${selected.length} data calon konselor berhasil diimpor ke Database BOAS.`
          : `Sukses! ${selected.length} respons Google Form berhasil diimpor ke Formulir Intake BOAS dengan hashing integritas.`,
      });
      // Clear selected from parsed list
      setParsedRecords((prev) => prev.filter((r) => !selectedRecordIds.has(r.id)));
      setSelectedRecordIds(new Set());
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: `Gagal mengimpor ke database: ${err.message || 'Terjadi kesalahan sistem'}`,
      });
    } finally {
      setIsImporting(false);
    }
  };

  const filteredRecords = parsedRecords.filter((r) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      r.nama_lengkap.toLowerCase().includes(q) ||
      r.no_wa.toLowerCase().includes(q) ||
      r.masalah_utama.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q)
    );
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-[#3E0F8D] to-[#2A0864] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/10 rounded-2xl border border-white/20">
              <FileSpreadsheet className="w-6 h-6 text-[#E4DA72]" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                {isCalonMode ? 'Integrasi & Impor Calon Konselor (Google Form)' : 'Integrasi & Impor Respon Google Form'}
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#E4DA72] text-[#3E0F8D]">
                  Modul 1 & Modul 2
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-purple-200">
                {isCalonMode
                  ? 'Sinkronisasi privat via Google API di server atau unggah file CSV secara lokal dari komputer Anda.'
                  : 'Sinkronisasi privat via Google API di server atau unggah file CSV secara lokal dari komputer Anda.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-gray-200 bg-gray-50/70 px-6 pt-3 shrink-0">
          <button
            onClick={() => setActiveTab('upload')}
            className={`flex items-center gap-2 px-5 py-2.5 text-sm font-bold border-b-2 cursor-pointer transition-all ${
              activeTab === 'upload'
                ? 'border-[#3E0F8D] text-[#3E0F8D] bg-white rounded-t-xl shadow-xs'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Modul 2: Upload CSV dari PC (Lokal & Privat)</span>
            {parsedRecords.length > 0 && (
              <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-[#3E0F8D] text-white">
                {parsedRecords.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-2 px-5 py-2.5 text-sm font-bold border-b-2 cursor-pointer transition-all ${
              activeTab === 'settings'
                ? 'border-[#3E0F8D] text-[#3E0F8D] bg-white rounded-t-xl shadow-xs'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <LinkIcon className="w-4 h-4" />
            <span>Modul 1: Sinkronisasi Privat Google API (Server)</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Feedback banner */}
          {feedbackMessage && (
            <div
              className={`p-4 rounded-2xl flex items-start space-x-3 text-sm ${
                feedbackMessage.type === 'success'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : feedbackMessage.type === 'error'
                  ? 'bg-rose-50 border border-rose-200 text-rose-800'
                  : 'bg-indigo-50 border border-indigo-200 text-indigo-800'
              }`}
            >
              {feedbackMessage.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <p className="font-semibold">{feedbackMessage.text}</p>
              </div>
              <button onClick={() => setFeedbackMessage(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: Modul 2 - LOCAL CSV UPLOAD */}
          {activeTab === 'upload' && (
            <div className="space-y-6">
              {/* Privacy Guarantee Banner */}
              <div className="p-4 bg-purple-50/60 border border-purple-100 rounded-2xl flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#3E0F8D] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-purple-950 leading-relaxed">
                  <strong>Privasi Terjamin:</strong> File CSV yang Anda unggah dibaca <em>100% lokal di dalam browser</em> komputer Anda. File mentah <strong>tidak diunggah ke server database eksternal</strong> kecuali jika Anda secara sengaja mengklik tombol <em>"Impor ke Database"</em> di bawah.
                </div>
              </div>

              {/* Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-3xl p-6 sm:p-8 text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-[#3E0F8D] bg-purple-50/50 scale-[0.99]'
                    : 'border-gray-200 hover:border-[#3E0F8D]/50 bg-gray-50/40'
                }`}
                onClick={() => document.getElementById('gform-csv-file-input')?.click()}
              >
                <input
                  type="file"
                  id="gform-csv-file-input"
                  accept=".csv,.tsv,text/csv"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-100 flex items-center justify-center text-[#3E0F8D] mb-3">
                  <Upload className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-gray-900 mb-1">
                  {fileName ? `File Terpilih: ${fileName}` : 'Klik untuk Unggah atau Tarik File CSV Google Form ke Sini'}
                </h3>
                <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto mb-4">
                  Unduh dari Google Form: Buka Google Form → tab <em>Responses</em> → klik 3 titik (⋮) → pilih <strong>"Download responses (.csv)"</strong>.
                </p>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#3E0F8D] text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-[#2A0864] transition-all cursor-pointer shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  <span>Pilih File CSV dari Komputer</span>
                </button>
              </div>

              {/* Parsed Results Explorer */}
              {parsedRecords.length > 0 && (
                <div className="space-y-4 pt-2">
                  {/* Collapsible Column Mapping Editor */}
                  {csvOriginalHeaders.length > 0 && (
                    <div className="bg-purple-50/50 border border-purple-200 rounded-2xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowColumnMapper(!showColumnMapper)}
                        className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#3E0F8D] hover:bg-purple-100/50 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Sliders className="w-4 h-4" />
                          <span>Sesuaikan Pemetaan Kolom Pertanyaan Google Form ({csvOriginalHeaders.length} Kolom)</span>
                        </span>
                        {showColumnMapper ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      {showColumnMapper && (
                        <div className="p-4 pt-1 border-t border-purple-200/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                          {(
                            (isCalonMode
                              ? [
                                  { key: 'nama_lengkap', label: 'Nama Lengkap' },
                                  { key: 'no_wa', label: 'No. WhatsApp / HP' },
                                  { key: 'email', label: 'Email' },
                                  { key: 'kelamin', label: 'Jenis Kelamin' },
                                  { key: 'tempat_tgl_lahir', label: 'Tempat & Tgl Lahir' },
                                  { key: 'alamat', label: 'Alamat Domisili' },
                                  { key: 'posisi', label: 'Posisi / Spesialisasi' },
                                  { key: 'pengalaman', label: 'Pengalaman' },
                                  { key: 'file_cv_komitmen_bulan', label: 'CV / Komitmen' },
                                ]
                                : [
                                  { key: 'nama_lengkap', label: 'Nama Lengkap' },
                                  { key: 'nama_panggilan', label: 'Nama Panggilan' },
                                  { key: 'no_wa', label: 'No. WhatsApp / HP' },
                                  { key: 'email', label: 'Email' },
                                  { key: 'kelamin', label: 'Jenis Kelamin' },
                                  { key: 'usia', label: 'Usia / Umur' },
                                  { key: 'tempat_lahir', label: 'Tempat Lahir' },
                                  { key: 'tanggal_lahir', label: 'Tanggal Lahir' },
                                  { key: 'tempat_tgl_lahir', label: 'Tempat & Tgl Lahir (Gabung)' },
                                  { key: 'status_perkawinan', label: 'Status Perkawinan' },
                                  { key: 'status_mengandung', label: 'Status Mengandung' },
                                  { key: 'pekerjaan', label: 'Pekerjaan' },
                                  { key: 'nama_instansi', label: 'Nama Instansi / Sekolah / Kampus' },
                                  { key: 'semester_kelas', label: 'Semester / Kelas' },
                                  { key: 'agama', label: 'Agama' },
                                  { key: 'suku_bangsa', label: 'Suku Bangsa' },
                                  { key: 'alamat', label: 'Alamat Domisili' },
                                  { key: 'masalah_utama', label: 'Keluhan / Masalah Utama' },
                                  { key: 'tanda_masalah', label: 'Tanda / Gejala Masalah' },
                                ]) as { key: GFormFieldKey; label: string }[]
                          ).map((item) => (
                            <div key={item.key} className="space-y-1">
                              <label className="font-bold text-gray-700 block text-[11px]">{item.label}</label>
                              <select
                                value={columnMapping[item.key]}
                                onChange={(e) => handleUpdateColumnMapping(item.key, Number(e.target.value))}
                                className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-[11px] focus:ring-2 focus:ring-[#3E0F8D] focus:outline-none"
                              >
                                <option value={-1}>— Tidak Dipetakan —</option>
                                {csvOriginalHeaders.map((hdr, idx) => (
                                  <option key={idx} value={idx}>
                                    #{idx + 1}: {hdr.length > 52 ? hdr.slice(0, 52) + '...' : hdr}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-gray-50 p-4 rounded-2xl border border-gray-200">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selectedRecordIds.size === parsedRecords.length && parsedRecords.length > 0}
                        onChange={toggleSelectAll}
                        id="select-all-gform"
                        className="w-4 h-4 text-[#3E0F8D] rounded cursor-pointer"
                      />
                      <label htmlFor="select-all-gform" className="text-sm font-bold text-gray-800 cursor-pointer">
                        Pilih Semua ({selectedRecordIds.size} / {parsedRecords.length} terpilih)
                      </label>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <div className="relative flex-1 sm:w-64">
                        <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Cari respon..."
                          className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-white border border-gray-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#3E0F8D]"
                        />
                      </div>

                      <button
                        onClick={handleImportSelected}
                        disabled={selectedRecordIds.size === 0 || isImporting}
                        className="flex items-center gap-2 px-4 py-2 bg-[#E4DA72] hover:bg-[#d8ce60] text-[#3E0F8D] text-xs sm:text-sm font-extrabold rounded-xl transition-all cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
                      >
                        <Database className="w-4 h-4" />
                        <span>{isImporting ? 'Mengimpor...' : `Impor ke Database (${selectedRecordIds.size})`}</span>
                      </button>
                    </div>
                  </div>

                  {/* Table of submissions */}
                  <div className="border border-gray-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                    <div className="max-h-80 overflow-y-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-gray-100/80 sticky top-0 text-gray-700 font-bold border-b border-gray-200">
                          <tr>
                            <th className="p-3 w-10 text-center">#</th>
                            <th className="p-3">Waktu / Timestamp</th>
                            <th className="p-3">Nama Lengkap</th>
                            <th className="p-3">Kontak / WhatsApp</th>
                            <th className="p-3">{isCalonMode ? 'Posisi / Pengalaman' : 'Keluhan / Masalah'}</th>
                            <th className="p-3 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredRecords.map((rec) => {
                            const isSelected = selectedRecordIds.has(rec.id);
                            return (
                              <tr key={rec.id} className={`hover:bg-purple-50/40 transition-colors ${isSelected ? 'bg-purple-50/20' : ''}`}>
                                <td className="p-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleSelectOne(rec.id)}
                                    className="w-4 h-4 text-[#3E0F8D] rounded cursor-pointer"
                                  />
                                </td>
                                <td className="p-3 text-gray-500 whitespace-nowrap text-xs">{rec.timestamp}</td>
                                <td className="p-3 font-bold text-gray-900">{rec.nama_lengkap}</td>
                                <td className="p-3 text-gray-700 font-mono text-xs">{rec.no_wa || '-'}</td>
                                <td className="p-3 text-gray-600 max-w-xs truncate">
                                  {isCalonMode ? `${rec.posisi || 'Konselor'} (${rec.pengalaman || '-'})` : rec.masalah_utama}
                                </td>
                                <td className="p-3 text-right whitespace-nowrap">
                                  <button
                                    onClick={() => setSelectedDetailRecord(rec)}
                                    className="p-1.5 text-[#3E0F8D] hover:bg-purple-100 rounded-lg transition-all cursor-pointer mr-1"
                                    title="Lihat Detail Respon Lengkap"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MODUL 1 - AUTHENTICATED PRIVATE GOOGLE API SERVER SYNC */}
          {activeTab === 'settings' && (
            <div className="space-y-5">
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-emerald-950 leading-relaxed">
                  <strong>Keamanan PII Terjaga:</strong> Data Google Form/Sheets tetap bersifat <strong>privat</strong> (tidak perlu &quot;Publish to web&quot;). Server menarik respon langsung menggunakan izin baca OAuth akun Google resmi yayasan.
                </div>
              </div>

              {/* Step 1: Google OAuth Connection */}
              <div className="bg-white p-5 rounded-2xl border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-gray-900">
                    1. Otorisasi Akun Google (Read-Only)
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {googleUserEmail
                      ? `Terhubung sebagai: ${googleUserEmail}`
                      : 'Masuk dengan akun Google yang memiliki akses baca ke Form atau Spreadsheet terkait.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {googleUserEmail ? (
                    <button
                      type="button"
                      onClick={handleDisconnectGoogleAccount}
                      className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                    >
                      Putuskan Akun
                    </button>
                  ) : null}
                  <button
                    id="btn-connect-google-forms"
                    type="button"
                    onClick={handleConnectGoogleAccount}
                    disabled={isConnectingGoogle}
                    className="flex items-center gap-2 px-4 py-2 bg-[#3E0F8D] hover:bg-[#2A0864] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isConnectingGoogle ? 'animate-spin' : ''}`} />
                    <span>{googleUserEmail ? 'Ganti Akun Google' : isConnectingGoogle ? 'Menghubungkan...' : 'Hubungkan Akun Google'}</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Source & Private Resource URL */}
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-200 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1.5">
                    2. Pilih Sumber Data Privat
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSourceType('sheets')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        sourceType === 'sheets'
                          ? 'bg-[#3E0F8D] text-white border-[#3E0F8D]'
                          : 'bg-white text-gray-700 border-gray-300 hover:bg-purple-50'
                      }`}
                    >
                      Google Sheets Privat
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceType('forms')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        sourceType === 'forms'
                          ? 'bg-[#3E0F8D] text-white border-[#3E0F8D]'
                          : 'bg-white text-gray-700 border-gray-300 hover:bg-purple-50'
                      }`}
                    >
                      Google Forms API Langsung
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-800 mb-1">
                      {sourceType === 'sheets'
                        ? 'Tautan Privat atau ID Google Sheets *'
                        : 'Tautan Edit Privat atau ID Google Form *'}
                    </label>
                    <input
                      id="private-google-resource-input"
                      type="text"
                      value={resourceInput}
                      onChange={(e) => setResourceInput(e.target.value)}
                      placeholder={
                        sourceType === 'sheets'
                          ? 'https://docs.google.com/spreadsheets/d/1AbC.../edit atau ID spreadsheet'
                          : 'https://docs.google.com/forms/d/1XyZ.../edit atau ID form'
                      }
                      className="w-full px-4 py-2.5 text-xs sm:text-sm bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#3E0F8D] focus:outline-hidden"
                    />
                  </div>

                  {sourceType === 'sheets' && (
                    <div>
                      <label className="block text-xs font-bold text-gray-800 mb-1">
                        Nama Tab Sheet / Range (Opsional)
                      </label>
                      <input
                        type="text"
                        value={sheetRange}
                        onChange={(e) => setSheetRange(e.target.value)}
                        placeholder="Contoh: Form Responses 1 (kosongkan untuk tab pertama otomatis)"
                        className="w-full px-4 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#3E0F8D] focus:outline-hidden"
                      />
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      id="btn-sync-private-google-server"
                      type="button"
                      onClick={handleSyncPrivateServer}
                      disabled={isFetchingLive || isConnectingGoogle}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 bg-[#3E0F8D] hover:bg-[#2A0864] text-white font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer disabled:opacity-50 shadow-sm"
                    >
                      <RefreshCw className={`w-4 h-4 ${isFetchingLive ? 'animate-spin' : ''}`} />
                      <span>{isFetchingLive ? 'Menyinkronkan di Server...' : 'Sinkronkan ke Server Sekarang'}</span>
                    </button>
                  </div>
                </div>

                {liveUrlError && (
                  <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5 mt-1">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{liveUrlError}</span>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 bg-gray-50 border-t border-gray-200 flex items-center justify-between shrink-0">
          <div className="text-xs text-gray-500">
            {parsedRecords.length > 0
              ? `${parsedRecords.length} data pendaftaran siap diproses`
              : 'Belum ada data pendaftaran yang dimuat'}
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Row Detail Inspection Modal */}
      {selectedDetailRecord && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-200 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Detail Jawaban Responden</h3>
              <button
                onClick={() => setSelectedDetailRecord(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="p-3 bg-purple-50 rounded-xl">
                <span className="text-purple-600 font-bold block text-xs">Nama Lengkap</span>
                <span className="text-gray-900 font-bold text-base">{selectedDetailRecord.nama_lengkap}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-gray-50 rounded-xl">
                  <span className="text-gray-500 font-semibold block text-xs">Kontak / WhatsApp</span>
                  <span className="text-gray-900 font-medium font-mono">{selectedDetailRecord.no_wa || '-'}</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-xl">
                  <span className="text-gray-500 font-semibold block text-xs">Email</span>
                  <span className="text-gray-900 font-medium">{selectedDetailRecord.email || '-'}</span>
                </div>
              </div>
              {isCalonMode ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Posisi / Spesialisasi</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.posisi || '-'}</span>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Tempat & Tgl Lahir</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.tempat_tgl_lahir || '-'}</span>
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-xl">
                    <span className="text-gray-500 font-semibold block text-xs">Pengalaman & CV / Komitmen</span>
                    <p className="text-gray-900 mt-1 leading-relaxed">{selectedDetailRecord.pengalaman || '-'} • {selectedDetailRecord.file_cv_komitmen_bulan || '-'}</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Jenis Kelamin</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.kelamin === 'L' ? 'Laki-Laki' : 'Perempuan'}</span>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Usia</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.usia ? `${selectedDetailRecord.usia} tahun` : '-'}</span>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Status Nikah</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.status_perkawinan || '-'}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Nama Instansi</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.nama_instansi || '-'}</span>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Semester / Kelas</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.semester_kelas || '-'}</span>
                    </div>
                    <div className="p-3 bg-gray-50 rounded-xl">
                      <span className="text-gray-500 font-semibold block text-xs">Suku Bangsa</span>
                      <span className="text-gray-900 font-medium">{selectedDetailRecord.suku_bangsa || '-'}</span>
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-xl">
                    <span className="text-gray-500 font-semibold block text-xs">Keluhan / Masalah Utama</span>
                    <p className="text-gray-900 mt-1 leading-relaxed">{selectedDetailRecord.masalah_utama}</p>
                  </div>
                </>
              )}

              {/* Full Original Questions & Answers from CSV / Google Sheet */}
              {selectedDetailRecord.rawRecord && Object.keys(selectedDetailRecord.rawRecord).length > 0 && (
                <div className="pt-2 border-t border-gray-200 space-y-2">
                  <span className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wider block">
                    Seluruh Pertanyaan &amp; Jawaban Asli Google Form
                  </span>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {Object.entries(selectedDetailRecord.rawRecord).map(([question, answer], idx) => (
                      <div key={idx} className="p-2.5 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                        <span className="font-semibold text-gray-600 block mb-0.5">{question}</span>
                        <span className="text-gray-900 whitespace-pre-wrap">{answer || '-'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedDetailRecord(null)}
                className="px-4 py-2 bg-[#3E0F8D] text-white text-xs font-bold rounded-xl hover:bg-[#2A0864] transition-all cursor-pointer"
              >
                Kembali
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
