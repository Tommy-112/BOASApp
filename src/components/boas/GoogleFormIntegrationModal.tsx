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

  // Column mapping state for long/custom Google Form questions
  type GFormFieldKey =
    | 'timestamp'
    | 'nama_lengkap'
    | 'nama_panggilan'
    | 'no_wa'
    | 'email'
    | 'kelamin'
    | 'tempat_tgl_lahir'
    | 'usia'
    | 'status_perkawinan'
    | 'status_mengandung'
    | 'alamat'
    | 'pekerjaan'
    | 'agama'
    | 'masalah_utama'
    | 'posisi'
    | 'pengalaman'
    | 'file_cv_komitmen_bulan';

  const [csvOriginalHeaders, setCsvOriginalHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<GFormFieldKey, number>>({
    timestamp: -1,
    nama_lengkap: -1,
    nama_panggilan: -1,
    no_wa: -1,
    email: -1,
    kelamin: -1,
    tempat_tgl_lahir: -1,
    usia: -1,
    status_perkawinan: -1,
    status_mengandung: -1,
    alamat: -1,
    pekerjaan: -1,
    agama: -1,
    masalah_utama: -1,
    posisi: -1,
    pengalaman: -1,
    file_cv_komitmen_bulan: -1,
  });
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const normalizeHeaderText = (raw: string): string =>
    raw
      .toLowerCase()
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[()\[\]{}*?:"'.,/\\_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const findBestHeaderIndex = (
    normalizedHeaders: string[],
    rules: { exact?: string[]; strong: string[]; weak?: string[]; exclude?: string[] }
  ): number => {
    let bestIdx = -1;
    let bestScore = 0;

    normalizedHeaders.forEach((h, idx) => {
      if (!h) return;
      if (rules.exclude?.some((ex) => h.includes(ex))) return;

      let score = 0;
      if (rules.exact?.some((eq) => h === eq)) {
        score += 40;
      }
      for (const kw of rules.strong) {
        if (h.includes(kw)) {
          score += 15;
          if (h.startsWith(kw)) score += 4;
        }
      }
      for (const kw of rules.weak || []) {
        if (h.includes(kw)) {
          score += 5;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });

    return bestScore > 0 ? bestIdx : -1;
  };

  const cleanAnswerValue = (rawVal: string | undefined, headerText?: string): string => {
    const trimmed = String(rawVal || '').trim();
    if (!trimmed) return '';
    // Strip leading repeated question label like "Nama Lengkap: Budi" or "Tuliskan alamat Anda = Jl..."
    // while avoiding URLs (https://) and times (12:30).
    if (!/^https?:\/\//i.test(trimmed)) {
      const sepMatch = trimmed.match(/^([^\n:=]{2,80})\s*(?::|=)\s+(.+)$/s);
      if (sepMatch) {
        const prefixNorm = normalizeHeaderText(sepMatch[1]);
        const headerNorm = normalizeHeaderText(headerText || '');
        if (
          prefixNorm &&
          !/^\d+$/.test(prefixNorm) &&
          headerNorm &&
          (headerNorm.includes(prefixNorm) || prefixNorm.includes(headerNorm.slice(0, 18)))
        ) {
          return sepMatch[2].trim();
        }
      }
    }
    return trimmed;
  };

  const computeAgeFromText = (ageText: string, ttlText: string): number | null => {
    const cleanAge = ageText.trim();
    if (cleanAge) {
      // Only treat as explicit age if it doesn't look like a full date (YYYY or DD/MM/YYYY)
      const looksLikeDate = /\d{4}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(cleanAge);
      if (!looksLikeDate) {
        const m = cleanAge.match(/\b(\d{1,3})\b/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > 0 && n <= 115) return n;
        }
      }
    }
    const birthSource = ttlText || cleanAge;
    if (birthSource) {
      const yearMatch = birthSource.match(/\b(19\d{2}|20[0-2]\d)\b/);
      if (yearMatch) {
        const yr = parseInt(yearMatch[1], 10);
        const calc = new Date().getFullYear() - yr;
        if (calc >= 0 && calc <= 115) return calc;
      }
    }
    return null;
  };

  const buildRecordsFromMapping = (
    origHeaders: string[],
    rows: string[][],
    mapping: Record<GFormFieldKey, number>
  ): ParsedGFormRecord[] => {
    const readCell = (cells: string[], idx: number): string => {
      if (idx < 0 || idx >= cells.length) return '';
      return cleanAnswerValue(cells[idx], origHeaders[idx]);
    };

    const records: ParsedGFormRecord[] = [];
    for (let i = 0; i < rows.length; i++) {
      const cells = rows[i];
      if (!cells || cells.length === 0 || cells.every((c) => !c || !c.trim())) continue;

      const raw: Record<string, string> = {};
      origHeaders.forEach((h, hIdx) => {
        const key = (h || `Kolom ${hIdx + 1}`).trim();
        raw[key] = (cells[hIdx] || '').trim();
      });

      const rawNama =
        readCell(cells, mapping.nama_lengkap) ||
        readCell(cells, 1) ||
        (isCalonMode ? 'Calon Tanpa Nama' : 'Klien Tanpa Nama');
      if (!rawNama.trim()) continue;

      const rawKelamin = readCell(cells, mapping.kelamin).toUpperCase();
      const kelamin: 'L' | 'P' =
        rawKelamin.startsWith('L') || rawKelamin.includes('PRIA') || rawKelamin.includes('LAKI') ? 'L' : 'P';

      const ttlVal = readCell(cells, mapping.tempat_tgl_lahir);
      const usiaRaw = readCell(cells, mapping.usia);
      const parsedAge = computeAgeFromText(usiaRaw, ttlVal);

      const panggilanVal = readCell(cells, mapping.nama_panggilan);
      const problemsVal = readCell(cells, mapping.masalah_utama);
      const statusNikahVal = readCell(cells, mapping.status_perkawinan);
      const statusHamilVal = readCell(cells, mapping.status_mengandung);
      const tsVal = readCell(cells, mapping.timestamp);

      records.push({
        id: `gform-row-${i + 1}-${Date.now()}`,
        timestamp: tsVal || new Date().toISOString().replace('T', ' ').slice(0, 19),
        nama_lengkap: rawNama,
        nama_panggilan: panggilanVal || rawNama.split(' ')[0],
        no_wa: readCell(cells, mapping.no_wa),
        email: readCell(cells, mapping.email),
        kelamin,
        usia: parsedAge,
        status_perkawinan: statusNikahVal || 'Belum Menikah',
        status_mengandung: statusHamilVal || 'Tidak',
        alamat: readCell(cells, mapping.alamat),
        pekerjaan: readCell(cells, mapping.pekerjaan),
        agama: readCell(cells, mapping.agama),
        masalah_utama: problemsVal || 'Pendaftaran melalui Google Form',
        tempat_tgl_lahir: ttlVal,
        posisi: readCell(cells, mapping.posisi) || 'Konselor',
        pengalaman: readCell(cells, mapping.pengalaman) || '-',
        file_cv_komitmen_bulan: readCell(cells, mapping.file_cv_komitmen_bulan) || 'Terlampir di Google Form',
        rawRecord: raw,
      });
    }
    return records;
  };

  // Parse CSV/TSV text into records with intelligent scored header matching
  const parseCSV = (csvText: string, sourceName = 'File CSV') => {
    try {
      const cleanedText = csvText.replace(/^\uFEFF/, '');
      if (/^\s*<!doctype\s+html/i.test(cleanedText) || /^\s*<html/i.test(cleanedText)) {
        throw new Error(
          'Tautan mengembalikan halaman HTML, bukan file CSV. Pastikan Google Sheets dipublikasikan dengan format CSV (/pub?output=csv).'
        );
      }

      // Split into logical CSV lines considering multiline quoted fields (very common in long Google Form answers)
      const lines: string[] = [];
      let currentLine = '';
      let insideQuotes = false;

      for (let i = 0; i < cleanedText.length; i++) {
        const char = cleanedText[i];
        if (char === '"') {
          insideQuotes = !insideQuotes;
          currentLine += char;
        } else if ((char === '\n' || char === '\r') && !insideQuotes) {
          if (char === '\r' && cleanedText[i + 1] === '\n') {
            i++;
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

      // Detect delimiter from header line (, vs ; vs \t) outside quotes
      const headerLine = lines[0];
      const countDelimiterOutsideQuotes = (delim: string) => {
        let count = 0;
        let inQ = false;
        for (let i = 0; i < headerLine.length; i++) {
          const ch = headerLine[i];
          if (ch === '"') inQ = !inQ;
          else if (ch === delim && !inQ) count++;
        }
        return count;
      };
      const commaCount = countDelimiterOutsideQuotes(',');
      const semiCount = countDelimiterOutsideQuotes(';');
      const tabCount = countDelimiterOutsideQuotes('\t');
      const delimiter = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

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
          } else if (c === delimiter && !inQ) {
            cells.push(cur.trim());
            cur = '';
          } else {
            cur += c;
          }
        }
        cells.push(cur.trim());
        return cells;
      };

      const origHeaders = parseLine(lines[0]).map((h) => h.replace(/[\r\n\t]+/g, ' ').trim());
      const normHeaders = origHeaders.map(normalizeHeaderText);
      const dataRows = lines.slice(1).map(parseLine).filter((r) => r.some((c) => c.trim().length > 0));

      const autoMapping: Record<GFormFieldKey, number> = {
        timestamp: findBestHeaderIndex(normHeaders, {
          exact: ['timestamp', 'cap waktu', 'waktu'],
          strong: ['timestamp', 'cap waktu', 'waktu pengisian', 'tanggal pengisian'],
          exclude: ['lahir', 'sesi', 'jadwal', 'terakhir'],
        }),
        nama_lengkap: findBestHeaderIndex(normHeaders, {
          exact: ['nama lengkap', 'nama klien', 'nama'],
          strong: ['nama lengkap', 'nama klien', 'nama sesuai ktp', 'nama responden', 'tuliskan nama lengkap'],
          weak: ['nama anda', 'siapa nama', 'nama calon', 'nama'],
          exclude: ['panggilan', 'orang tua', 'ayah', 'ibu', 'wali', 'pasangan', 'darurat', 'konselor', 'instansi', 'perusahaan', 'sekolah', 'kampus'],
        }),
        nama_panggilan: findBestHeaderIndex(normHeaders, {
          exact: ['nama panggilan', 'panggilan'],
          strong: ['nama panggilan', 'panggilan sehari', 'biasa dipanggil'],
          weak: ['panggilan'],
        }),
        no_wa: findBestHeaderIndex(normHeaders, {
          exact: ['no wa', 'whatsapp', 'no hp', 'nomor whatsapp'],
          strong: ['whatsapp', 'no wa', 'nomor wa', 'nomor hp', 'no hp', 'telepon', 'handphone', 'telp'],
          weak: ['nomor yang dapat dihubungi', 'kontak aktif', 'kontak'],
          exclude: ['darurat', 'orang tua', 'wali', 'keluarga'],
        }),
        email: findBestHeaderIndex(normHeaders, {
          exact: ['email', 'email address', 'alamat email'],
          strong: ['email', 'e mail', 'alamat surel', 'surel'],
        }),
        kelamin: findBestHeaderIndex(normHeaders, {
          exact: ['jenis kelamin', 'kelamin', 'gender'],
          strong: ['jenis kelamin', 'gender'],
          weak: ['kelamin'],
        }),
        tempat_tgl_lahir: findBestHeaderIndex(normHeaders, {
          exact: ['tempat tanggal lahir', 'tempat & tanggal lahir', 'ttl'],
          strong: ['tempat dan tanggal lahir', 'tempat tanggal lahir', 'tempat tgl lahir', 'ttl'],
          weak: ['tanggal lahir', 'tgl lahir'],
        }),
        usia: findBestHeaderIndex(normHeaders, {
          exact: ['usia', 'umur'],
          strong: ['usia saat ini', 'berapa usia', 'usia tahun', 'umur anda', 'usia'],
          weak: ['umur'],
          exclude: ['orang tua', 'ayah', 'ibu', 'anak', 'bayi'],
        }),
        status_perkawinan: findBestHeaderIndex(normHeaders, {
          exact: ['status perkawinan', 'status pernikahan'],
          strong: ['status perkawinan', 'status pernikahan', 'status marital'],
          weak: ['perkawinan', 'pernikahan', 'menikah'],
        }),
        status_mengandung: findBestHeaderIndex(normHeaders, {
          exact: ['status mengandung', 'apakah sedang hamil'],
          strong: ['status mengandung', 'sedang hamil', 'sedang mengandung', 'kehamilan'],
          weak: ['mengandung', 'hamil', 'trimester'],
        }),
        alamat: findBestHeaderIndex(normHeaders, {
          exact: ['alamat', 'alamat lengkap', 'alamat domisili'],
          strong: ['alamat lengkap', 'alamat domisili', 'tempat tinggal saat ini', 'alamat saat ini', 'domisili saat ini'],
          weak: ['alamat', 'domisili', 'tempat tinggal'],
          exclude: ['email', 'surel', 'kantor', 'instansi', 'sekolah', 'kerja'],
        }),
        pekerjaan: findBestHeaderIndex(normHeaders, {
          exact: ['pekerjaan', 'profesi'],
          strong: ['pekerjaan saat ini', 'status pekerjaan', 'pekerjaan'],
          weak: ['profesi', 'kesibukan', 'kegiatan saat ini'],
        }),
        agama: findBestHeaderIndex(normHeaders, {
          exact: ['agama', 'keyakinan'],
          strong: ['agama', 'keyakinan', 'kepercayaan'],
        }),
        masalah_utama: findBestHeaderIndex(normHeaders, {
          exact: ['masalah utama', 'keluhan utama', 'keluhan'],
          strong: ['masalah utama', 'keluhan utama', 'ceritakan masalah', 'apa yang ingin anda konselingkan', 'keluhan yang dirasakan', 'topik konseling'],
          weak: ['keluhan', 'masalah', 'kendala', 'alasan', 'bantuan', 'konseling'],
          exclude: ['tanda masalah', 'psikolog', 'psikiater', 'obat'],
        }),
        posisi: findBestHeaderIndex(normHeaders, {
          exact: ['posisi', 'spesialisasi', 'keahlian'],
          strong: ['posisi yang dilamar', 'bidang keahlian', 'spesialisasi', 'jabatan'],
          weak: ['posisi', 'keahlian'],
        }),
        pengalaman: findBestHeaderIndex(normHeaders, {
          exact: ['pengalaman', 'riwayat pengalaman'],
          strong: ['pengalaman konseling', 'pengalaman kerja', 'riwayat pengalaman'],
          weak: ['pengalaman', 'riwayat'],
          exclude: ['psikolog', 'psikiater', 'obat'],
        }),
        file_cv_komitmen_bulan: findBestHeaderIndex(normHeaders, {
          exact: ['cv', 'komitmen'],
          strong: ['komitmen pelayanan', 'unggahan cv', 'link cv', 'tautan cv', 'lama komitmen'],
          weak: ['cv', 'komitmen', 'berkas', 'dokumen', 'portofolio'],
        }),
      };

      const records = buildRecordsFromMapping(origHeaders, dataRows, autoMapping);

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
      const nextRecords = buildRecordsFromMapping(csvOriginalHeaders, csvRawRows, nextMapping);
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

  // Modul 1: Fetch live from published CSV URL (supports normalizing pubhtml/edit Google Sheets URLs)
  const normalizeGoogleSheetCsvUrl = (rawUrl: string): string => {
    const trimmed = rawUrl.trim();
    if (/docs\.google\.com\/spreadsheets/i.test(trimmed)) {
      if (/\/pubhtml/i.test(trimmed)) {
        return trimmed.replace(/\/pubhtml(\?.*)?$/i, (_, qs) => {
          if (!qs) return '/pub?output=csv';
          return qs.includes('output=') ? `/pub${qs.replace(/output=[^&]+/i, 'output=csv')}` : `/pub${qs}&output=csv`;
        });
      }
      const editMatch = trimmed.match(/^(https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+)\/edit/i);
      if (editMatch) {
        return `${editMatch[1]}/export?format=csv`;
      }
    }
    return trimmed;
  };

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
      const fetchTarget = normalizeGoogleSheetCsvUrl(trimmed);
      localStorage.setItem(storageUrlKey, fetchTarget);
      if (fetchTarget !== trimmed) {
        setLiveUrl(fetchTarget);
      }
      const res = await fetch(fetchTarget);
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
        const normalizeStatusPerkawinan = (v: string): FormulirKlien['status_perkawinan'] => {
          const low = v.toLowerCase();
          if (low.includes('cerai mati')) return 'Cerai Mati';
          if (low.includes('cerai')) return 'Cerai Hidup';
          if (low.includes('belum')) return 'Belum Menikah';
          if (low.includes('menikah') || low.includes('kawin')) return 'Menikah';
          return 'Belum Menikah';
        };
        const normalizeStatusMengandung = (v: string): FormulirKlien['status_mengandung'] => {
          const low = v.toLowerCase();
          if (!low || low === 'tidak' || low.includes('tidak')) return 'Tidak';
          if (low.includes('trimester 1') || low.includes('tm 1')) return 'Trimester 1';
          if (low.includes('trimester 2') || low.includes('tm 2')) return 'Trimester 2';
          if (low.includes('trimester 3') || low.includes('tm 3')) return 'Trimester 3';
          if (low.includes('pasca') || low.includes('melahirkan')) return 'Pasca Melahirkan';
          if (low.includes('ya') || low.includes('hamil')) return 'Trimester 1';
          return 'Tidak';
        };

        const toImport: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = selected.map((s) => {
          const normHamil = normalizeStatusMengandung(s.status_mengandung || '');
          return {
            timestamp: s.timestamp,
            client_category: normHamil !== 'Tidak' ? 'client_ruth' : 'client_external',
            informed_consent: true,
            source: 'GForm_Sync' as const,
            nama_lengkap: s.nama_lengkap,
            nama_panggilan: s.nama_panggilan,
            kelamin: s.kelamin,
            usia: s.usia !== null ? Number(s.usia) : 25,
            no_wa: s.no_wa || '',
            email: s.email || '',
            alamat: s.alamat || '',
            status_perkawinan: normalizeStatusPerkawinan(s.status_perkawinan || ''),
            status_mengandung: normHamil,
            pekerjaan: s.pekerjaan || '',
            agama: s.agama || '',
            masalah_utama: s.masalah_utama,
            tempat_tanggal_lahir: s.tempat_tgl_lahir || '',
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
          };
        });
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
                                  { key: 'tempat_tgl_lahir', label: 'Tempat & Tgl Lahir' },
                                  { key: 'status_perkawinan', label: 'Status Perkawinan' },
                                  { key: 'status_mengandung', label: 'Status Mengandung' },
                                  { key: 'pekerjaan', label: 'Pekerjaan' },
                                  { key: 'agama', label: 'Agama' },
                                  { key: 'alamat', label: 'Alamat Domisili' },
                                  { key: 'masalah_utama', label: 'Keluhan / Masalah Utama' },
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
