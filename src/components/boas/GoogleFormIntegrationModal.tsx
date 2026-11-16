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
  UserCheck
} from 'lucide-react';
import { FormulirKlien, CalonKonselor } from '../../types';

interface GoogleFormIntegrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: 'klien' | 'calon_konselor';
  onImportToDatabase?: (records: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[]) => Promise<void>;
  onImportCalonToDatabase?: (records: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[]) => Promise<void>;
  onScheduleClient?: (record: any) => void;
}

interface ParsedGFormRecord {
  id: string;
  timestamp: string;
  nama_lengkap: string;
  nama_panggilan: string;
  no_wa: string;
  email: string;
  kelamin: 'L' | 'P';
  usia: number | null;
  status_perkawinan: string;
  status_mengandung: string;
  alamat: string;
  pekerjaan: string;
  agama: string;
  masalah_utama: string;
  tempat_tgl_lahir?: string;
  posisi?: string;
  pengalaman?: string;
  file_cv_komitmen_bulan?: string;
  rawRecord: Record<string, string>;
}

export const GoogleFormIntegrationModal: React.FC<GoogleFormIntegrationModalProps> = ({
  isOpen,
  onClose,
  mode = 'klien',
  onImportToDatabase,
  onImportCalonToDatabase,
  onScheduleClient,
}) => {
  const isCalonMode = mode === 'calon_konselor';
  const storageUrlKey = isCalonMode ? 'boas_calon_konselor_gform_csv_url' : 'boas_gform_csv_url';
  const [activeTab, setActiveTab] = useState<'upload' | 'settings'>('upload');

  // Modul 1: Settings & Live URL State
  const [liveUrl, setLiveUrl] = useState<string>(() => {
    return localStorage.getItem(storageUrlKey) || '';
  });
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  const [liveUrlError, setLiveUrlError] = useState<string | null>(null);

  // Modul 2: File Upload State
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsedRecords, setParsedRecords] = useState<ParsedGFormRecord[]>([]);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDetailRecord, setSelectedDetailRecord] = useState<ParsedGFormRecord | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Parse CSV text into records with intelligent header matching
  const parseCSV = (csvText: string, sourceName = 'File CSV') => {
    try {
      // Split into lines considering potential CRLF or LF
      const lines: string[] = [];
      let currentLine = '';
      let insideQuotes = false;

      for (let i = 0; i < csvText.length; i++) {
        const char = csvText[i];
        if (char === '"') {
          insideQuotes = !insideQuotes;
          currentLine += char;
        } else if ((char === '\n' || char === '\r') && !insideQuotes) {
          if (char === '\r' && csvText[i + 1] === '\n') {
            i++; // Skip \n in CRLF
          }
          if (currentLine.trim()) {
            lines.push(currentLine);
          }
          currentLine = '';
        } else {
          currentLine += char;
        }
      }
      if (currentLine.trim()) lines.push(currentLine);

      if (lines.length < 2) {
        throw new Error('File CSV kosong atau tidak memiliki baris data setelah header.');
      }

      // Parse a CSV line into cells
      const parseLine = (line: string): string[] => {
        const cells: string[] = [];
        let cur = '';
        let inQ = false;
        for (let j = 0; j < line.length; j++) {
          const c = line[j];
          if (c === '"') {
            if (inQ && line[j + 1] === '"') {
              cur += '"';
              j++;
            } else {
              inQ = !inQ;
            }
          } else if (c === ',' && !inQ) {
            cells.push(cur.trim());
            cur = '';
          } else {
            cur += c;
          }
        }
        cells.push(cur.trim());
        return cells;
      };

      const headers = parseLine(lines[0]).map((h) => h.toLowerCase().replace(/[\r\n\t]/g, ' ').trim());

      // Header index finder helper
      const findHeaderIndex = (...keywords: string[]): number => {
        return headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));
      };

      const idxTimestamp = findHeaderIndex('timestamp', 'waktu', 'tanggal');
      const idxNama = findHeaderIndex('nama lengkap', 'nama klien', 'nama');
      const idxPanggilan = findHeaderIndex('nama panggilan', 'panggilan');
      const idxWa = findHeaderIndex('whatsapp', 'no wa', 'no. wa', 'telepon', 'no hp', 'handphone', 'kontak');
      const idxEmail = findHeaderIndex('email', 'surel');
      const idxKelamin = findHeaderIndex('jenis kelamin', 'gender', 'kelamin');
      const idxUsia = findHeaderIndex('usia', 'umur', 'tanggal lahir');
      const idxPerkawinan = findHeaderIndex('perkawinan', 'pernikahan', 'marital');
      const idxMengandung = findHeaderIndex('mengandung', 'hamil');
      const idxAlamat = findHeaderIndex('alamat', 'domisili', 'tinggal');
      const idxPekerjaan = findHeaderIndex('pekerjaan', 'profesi');
      const idxAgama = findHeaderIndex('agama');
      const idxMasalah = findHeaderIndex('masalah utama', 'keluhan', 'alasan', 'kendala', 'cerita', 'bantuan');
      const idxTtl = findHeaderIndex('tempat & tanggal lahir', 'tempat tanggal lahir', 'ttl', 'tanggal lahir');
      const idxPosisi = findHeaderIndex('posisi', 'spesialisasi', 'keahlian', 'jabatan');
      const idxPengalaman = findHeaderIndex('pengalaman', 'riwayat');
      const idxCv = findHeaderIndex('cv', 'komitmen', 'berkas', 'dokumen', 'portofolio');

      const records: ParsedGFormRecord[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cells = parseLine(lines[i]);
        if (cells.length === 0 || cells.every((c) => !c)) continue;

        const raw: Record<string, string> = {};
        headers.forEach((h, hIdx) => {
          raw[h] = cells[hIdx] || '';
        });

        const rawNama = idxNama !== -1 ? cells[idxNama] : cells[1] || (isCalonMode ? 'Calon Tanpa Nama' : 'Klien Tanpa Nama');
        if (!rawNama.trim()) continue;

        const rawKelamin = idxKelamin !== -1 ? cells[idxKelamin].toUpperCase() : '';
        const kelamin: 'L' | 'P' = rawKelamin.startsWith('L') || rawKelamin.includes('PRIA') || rawKelamin.includes('LAKI') ? 'L' : 'P';

        let parsedAge: number | null = null;
        if (idxUsia !== -1 && cells[idxUsia]) {
          const numMatch = cells[idxUsia].match(/\d+/);
          if (numMatch) parsedAge = parseInt(numMatch[0], 10);
        }

        const rec: ParsedGFormRecord = {
          id: `gform-row-${i}-${Date.now()}`,
          timestamp: idxTimestamp !== -1 && cells[idxTimestamp] ? cells[idxTimestamp] : new Date().toISOString().replace('T', ' ').slice(0, 19),
          nama_lengkap: rawNama,
          nama_panggilan: idxPanggilan !== -1 && cells[idxPanggilan] ? cells[idxPanggilan] : rawNama.split(' ')[0],
          no_wa: idxWa !== -1 ? cells[idxWa] : '',
          email: idxEmail !== -1 ? cells[idxEmail] : '',
          kelamin,
          usia: parsedAge,
          status_perkawinan: idxPerkawinan !== -1 && cells[idxPerkawinan] ? cells[idxPerkawinan] : 'Belum Menikah',
          status_mengandung: idxMengandung !== -1 && cells[idxMengandung] ? cells[idxMengandung] : 'Tidak',
          alamat: idxAlamat !== -1 ? cells[idxAlamat] : '',
          pekerjaan: idxPekerjaan !== -1 ? cells[idxPekerjaan] : '',
          agama: idxAgama !== -1 ? cells[idxAgama] : '',
          masalah_utama: idxMasalah !== -1 && cells[idxMasalah] ? cells[idxMasalah] : 'Pendaftaran melalui Google Form',
          tempat_tgl_lahir: idxTtl !== -1 ? cells[idxTtl] : '',
          posisi: idxPosisi !== -1 && cells[idxPosisi] ? cells[idxPosisi] : 'Konselor',
          pengalaman: idxPengalaman !== -1 && cells[idxPengalaman] ? cells[idxPengalaman] : '-',
          file_cv_komitmen_bulan: idxCv !== -1 && cells[idxCv] ? cells[idxCv] : 'Terlampir di Google Form',
          rawRecord: raw,
        };

        records.push(rec);
      }

      setParsedRecords(records);
      setSelectedRecordIds(new Set(records.map((r) => r.id)));
      setFeedbackMessage({
        type: 'success',
        text: `Berhasil memproses ${records.length} respons pendaftaran dari ${sourceName}! Data tersimpan di memori browser untuk pratinjau lokal.`,
      });
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: `Gagal membaca file CSV: ${err.message || 'Format tidak valid'}`,
      });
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

  // Modul 1: Fetch live from published CSV URL
  const handleFetchLiveUrl = async () => {
    const trimmed = liveUrl.trim();
    if (!trimmed) {
      setLiveUrlError('Harap masukkan URL publikasi CSV Google Sheets.');
      return;
    }
    setLiveUrlError(null);
    setIsFetchingLive(true);
    setFeedbackMessage(null);

    try {
      localStorage.setItem(storageUrlKey, trimmed);
      const res = await fetch(trimmed);
      if (!res.ok) {
        throw new Error(`Server Google merespon dengan status ${res.status}. Pastikan sheet sudah di-'Publish to web' sebagai CSV.`);
      }
      const csvText = await res.text();
      parseCSV(csvText, 'Tautan Live Google Sheets');
      setActiveTab('upload'); // Switch to view parsed table
    } catch (err: any) {
      setLiveUrlError(err.message || 'Gagal mengambil data live. Pastikan URL publikasi CSV valid dan dapat diakses publik.');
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
        const toImport: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = selected.map((s) => ({
          nama: s.nama_lengkap,
          kelamin: s.kelamin,
          tempat_tgl_lahir: s.tempat_tgl_lahir || '-',
          no_wa: s.no_wa || '-',
          email: s.email || '-',
          alamat: s.alamat || '-',
          posisi: s.posisi || 'Konselor',
          pengalaman: s.pengalaman || '-',
          file_cv_komitmen_bulan: s.file_cv_komitmen_bulan || 'Terlampir di Google Form',
          status_seleksi: 'Screening Dokumen',
        }));
        await onImportCalonToDatabase(toImport);
      } else if (onImportToDatabase) {
        const toImport: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = selected.map((s) => ({
          timestamp: s.timestamp,
          client_category: (s.status_mengandung && s.status_mengandung.toLowerCase() !== 'tidak' ? 'client_ruth' : 'client_external'),
          informed_consent: true,
          source: 'GForm_Sync' as const,
          nama_lengkap: s.nama_lengkap,
          nama_panggilan: s.nama_panggilan,
          kelamin: s.kelamin,
          usia: s.usia !== null ? Number(s.usia) : 25,
          no_wa: s.no_wa || '',
          email: s.email || '',
          alamat: s.alamat || '',
          status_perkawinan: 'Belum Menikah',
          status_mengandung: 'Tidak',
          pekerjaan: s.pekerjaan || '',
          agama: s.agama || '',
          masalah_utama: s.masalah_utama,
          tempat_tanggal_lahir: '',
          suku_bangsa: '',
          anak_keberapa: '1',
          status_orang_tua: 'Lengkap Bersama',
          tinggal_dengan_siapa: 'Orang Tua',
          pendidikan_terakhir: 'S1',
          nama_instansi: '',
          semester_kelas: '',
          permintaan_atas_siapa: 'Sendiri',
          terakhir_ke_psikolog_psikiater: 'Belum Pernah',
          history_psikolog_psikiater_lama: '',
          riwayat_obat: '',
          tanda_masalah: '',
          file_bukti_pembayaran: '',
        }));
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
                  ? 'Baca hasil respon pendaftaran calon konselor secara lokal dari file CSV atau via Tautan Live Sheets.'
                  : 'Baca hasil respon pendaftaran Google Form secara lokal dari file CSV atau via Tautan Live Sheets.'}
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
            <span>Modul 1: Pengaturan Link Live Google Sheets</span>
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

          {/* TAB 2: MODUL 1 - SETTINGS & LIVE GOOGLE SHEET CSV LINK */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              {/* 3-Step Guide */}
              <div className="bg-white p-5 rounded-2xl border border-gray-200 space-y-3">
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#3E0F8D]" />
                  <span>Cara Menyiapkan Tautan Publikasi CSV Google Sheets:</span>
                </h4>
                <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm text-gray-700 leading-relaxed">
                  <li>Buka Google Form pendaftaran Anda, lalu klik tab <strong>Responses (Jawaban)</strong>.</li>
                  <li>Klik ikon Google Sheets hijau bertuliskan <strong>"View in Sheets"</strong> (atau "Link to Sheets").</li>
                  <li>Di Google Sheets yang terbuka, buka menu atas: <strong>File → Share (Bagikan) → Publish to web (Publikasikan ke web)</strong>.</li>
                  <li>Ubah pilihan dropdown dari <em>"Web page"</em> menjadi <strong>"Comma-separated values (.csv)"</strong>, lalu klik <strong>Publish</strong>.</li>
                  <li>Salin tautan yang muncul (berakhiran <code>/pub?output=csv</code>) dan tempelkan pada kolom di bawah ini.</li>
                </ol>
              </div>

              {/* Live URL Input Box */}
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-200 space-y-3">
                <label className="block text-sm font-bold text-gray-800">
                  Tautan Publikasi CSV Google Sheets:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={liveUrl}
                    onChange={(e) => setLiveUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?output=csv"
                    className="flex-1 px-4 py-2.5 text-xs sm:text-sm bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#3E0F8D] focus:outline-hidden"
                  />
                  <button
                    onClick={handleFetchLiveUrl}
                    disabled={isFetchingLive}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-[#3E0F8D] hover:bg-[#2A0864] text-white font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
                  >
                    <RefreshCw className={`w-4 h-4 ${isFetchingLive ? 'animate-spin' : ''}`} />
                    <span>{isFetchingLive ? 'Menarik...' : 'Tarik Data Live'}</span>
                  </button>
                </div>
                {liveUrlError && (
                  <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5 mt-1">
                    <AlertCircle className="w-4 h-4" />
                    <span>{liveUrlError}</span>
                  </p>
                )}
                <p className="text-xs text-gray-500">
                  Tautan ini akan tersimpan di peramban Anda sehingga Anda dapat menarik respon terbaru sewaktu-waktu dengan satu klik.
                </p>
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
                  <div className="p-3 bg-gray-50 rounded-xl">
                    <span className="text-gray-500 font-semibold block text-xs">Keluhan / Masalah Utama</span>
                    <p className="text-gray-900 mt-1 leading-relaxed">{selectedDetailRecord.masalah_utama}</p>
                  </div>
                </>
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
