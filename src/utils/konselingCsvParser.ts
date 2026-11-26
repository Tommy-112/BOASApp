import { FormulirKlien, CalonKonselor } from '../types';

export type GFormFieldKey =
  | 'timestamp'
  | 'informed_consent'
  | 'nama_lengkap'
  | 'nama_panggilan'
  | 'no_wa'
  | 'email'
  | 'kelamin'
  | 'tempat_lahir'
  | 'tanggal_lahir'
  | 'tempat_tgl_lahir'
  | 'usia'
  | 'status_perkawinan'
  | 'status_mengandung'
  | 'alamat'
  | 'anak_keberapa'
  | 'status_orang_tua'
  | 'tinggal_dengan_siapa'
  | 'agama'
  | 'suku_bangsa'
  | 'pendidikan_terakhir'
  | 'pekerjaan'
  | 'nama_instansi'
  | 'semester_kelas'
  | 'permintaan_atas_siapa'
  | 'masalah_pilihan'
  | 'masalah_utama'
  | 'pernah_psikolog'
  | 'kapan_psikolog'
  | 'fokus_proses_lalu'
  | 'riwayat_obat'
  | 'pernah_rawat_inap'
  | 'tgl_rawat_inap'
  | 'ingin_bunuh_diri'
  | 'tanda_masalah'
  | 'posisi'
  | 'pengalaman'
  | 'file_cv_komitmen_bulan';

export interface ParsedGFormRecord {
  id: string;
  timestamp: string;
  informed_consent: boolean;
  nama_lengkap: string;
  nama_panggilan: string;
  no_wa: string;
  email: string;
  kelamin: 'L' | 'P';
  usia: number | null;
  status_perkawinan: string;
  status_mengandung: string;
  alamat: string;
  anak_keberapa: string;
  status_orang_tua: string;
  tinggal_dengan_siapa: string;
  agama: string;
  suku_bangsa: string;
  pendidikan_terakhir: string;
  pekerjaan: string;
  nama_instansi: string;
  semester_kelas: string;
  permintaan_atas_siapa: string;
  masalah_pilihan: string;
  masalah_utama: string;
  terakhir_ke_psikolog_psikiater: string;
  history_psikolog_psikiater_lama: string;
  riwayat_obat: string;
  tanda_masalah: string;
  ingin_bunuh_diri: string;
  tempat_tgl_lahir?: string;
  posisi?: string;
  pengalaman?: string;
  file_cv_komitmen_bulan?: string;
  rawRecord: Record<string, string>;
}

export const EMPTY_COLUMN_MAPPING: Record<GFormFieldKey, number> = {
  timestamp: -1,
  informed_consent: -1,
  nama_lengkap: -1,
  nama_panggilan: -1,
  no_wa: -1,
  email: -1,
  kelamin: -1,
  tempat_lahir: -1,
  tanggal_lahir: -1,
  tempat_tgl_lahir: -1,
  usia: -1,
  status_perkawinan: -1,
  status_mengandung: -1,
  alamat: -1,
  anak_keberapa: -1,
  status_orang_tua: -1,
  tinggal_dengan_siapa: -1,
  agama: -1,
  suku_bangsa: -1,
  pendidikan_terakhir: -1,
  pekerjaan: -1,
  nama_instansi: -1,
  semester_kelas: -1,
  permintaan_atas_siapa: -1,
  masalah_pilihan: -1,
  masalah_utama: -1,
  pernah_psikolog: -1,
  kapan_psikolog: -1,
  fokus_proses_lalu: -1,
  riwayat_obat: -1,
  pernah_rawat_inap: -1,
  tgl_rawat_inap: -1,
  ingin_bunuh_diri: -1,
  tanda_masalah: -1,
  posisi: -1,
  pengalaman: -1,
  file_cv_komitmen_bulan: -1,
};

export const normalizeHeaderText = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[()[\]{}*?:"'.,/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\d{1,3}(?=\s+[a-z])/, '')
    .trim();

export const findBestHeaderIndex = (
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

export const cleanAnswerValue = (rawVal: string | undefined, headerText?: string): string => {
  const trimmed = String(rawVal || '').trim();
  if (!trimmed) return '';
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

export const computeAgeFromText = (ageText: string, ttlText: string): number | null => {
  const cleanAge = ageText.trim();
  if (cleanAge) {
    const looksLikeDate = /\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(cleanAge);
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

const parseSingleCsvLine = (line: string, delimiter: string): string[] => {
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

const splitLogicalCsvLines = (text: string): string[] => {
  const lines: string[] = [];
  let currentLine = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      insideQuotes = !insideQuotes;
      currentLine += char;
    } else if ((char === '\n' || char === '\r') && !insideQuotes) {
      if (char === '\r' && text[i + 1] === '\n') {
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
  return lines;
};

const countUnescapedQuotes = (s: string): number => {
  let count = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') count++;
  }
  return count;
};

/**
 * Parses CSV/TSV text, including Excel semicolon-wrapped multi-line exports
 * where lines end with `;;`, inner quotes are doubled (`,""`), and multi-line
 * trailing cells spill onto `;;`-prefixed continuation rows.
 */
export const parseRawCsvTable = (
  csvText: string
): { origHeaders: string[]; dataRows: string[][] } => {
  const cleanedText = csvText.replace(/^\uFEFF/, '');
  if (/^\s*<!doctype\s+html/i.test(cleanedText) || /^\s*<html/i.test(cleanedText)) {
    throw new Error(
      'Tautan mengembalikan halaman HTML, bukan file CSV. Pastikan Google Sheets dipublikasikan dengan format CSV (/pub?output=csv).'
    );
  }

  const physicalLines = cleanedText.split(/\r?\n/);
  const nonEmptyPhysical = physicalLines.filter((l) => l.trim().length > 0);
  const hasExcelSemiMarker = nonEmptyPhysical.some((l) => /;;\s*$/.test(l) || /^\s*;;/.test(l));
  const hasDoubledInnerQuote = nonEmptyPhysical.slice(0, 8).some((l) => l.includes(',""'));

  if (hasExcelSemiMarker && hasDoubledInnerQuote) {
    const unwrappedMainLines: string[] = [];
    const continuationAttachments = new Map<number, string[][]>();

    const unwrapLineBody = (raw: string): string => {
      let s = raw.replace(/^\s*;+/, '').replace(/;+\s*$/, '');
      if (s.startsWith('"')) s = s.slice(1);
      if (s.endsWith('"')) s = s.slice(0, -1);
      return s.replace(/""/g, '"');
    };

    for (const rawLine of nonEmptyPhysical) {
      const isCont = /^\s*;+/.test(rawLine);
      if (isCont) {
        let contBody = unwrapLineBody(rawLine).trim();
        if (!contBody) continue;
        if (!contBody.startsWith('"') && /^[^"]*","/.test(contBody)) {
          contBody = '"' + contBody;
        }
        if (countUnescapedQuotes(contBody) % 2 === 1) {
          contBody += '"';
        }
        const contCells = parseSingleCsvLine(contBody, ',');
        const targetMainIdx = Math.max(0, unwrappedMainLines.length - 1);
        const existingConts = continuationAttachments.get(targetMainIdx) || [];
        existingConts.push(contCells);
        continuationAttachments.set(targetMainIdx, existingConts);
      } else {
        unwrappedMainLines.push(unwrapLineBody(rawLine));
      }
    }

    // Recombine multiline quoted logical rows while preserving attachment row indices
    const logicalLines: { text: string; conts: string[][] }[] = [];
    let accText = '';
    let accConts: string[][] = [];
    let quoteParity = 0;

    unwrappedMainLines.forEach((line, idx) => {
      const lineConts = continuationAttachments.get(idx) || [];
      if (accText) {
        accText += '\n' + line;
        accConts = accConts.concat(lineConts);
      } else {
        accText = line;
        accConts = [...lineConts];
      }
      quoteParity = (quoteParity + countUnescapedQuotes(line)) % 2;
      if (quoteParity === 0 && accText.trim()) {
        logicalLines.push({ text: accText, conts: accConts });
        accText = '';
        accConts = [];
      }
    });
    if (accText.trim()) {
      logicalLines.push({ text: accText, conts: accConts });
    }

    if (logicalLines.length < 2) {
      throw new Error('File CSV kosong atau tidak memiliki baris data setelah header.');
    }

    const origHeaders = parseSingleCsvLine(logicalLines[0].text, ',').map((h) =>
      h.replace(/[\r\n\t]+/g, ' ').trim()
    );

    const dataRows: string[][] = [];
    for (let rIdx = 1; rIdx < logicalLines.length; rIdx++) {
      const entry = logicalLines[rIdx];
      const cells = parseSingleCsvLine(entry.text, ',');
      while (cells.length < origHeaders.length) {
        cells.push('');
      }
      // Merge ;; continuation cells aligned from the trailing columns
      for (const contCells of entry.conts) {
        const alignStart = Math.max(0, origHeaders.length - contCells.length);
        contCells.forEach((val, cOffset) => {
          const cleanVal = val.trim();
          if (!cleanVal) return;
          const targetCol = alignStart + cOffset;
          if (targetCol < cells.length) {
            cells[targetCol] = cells[targetCol]
              ? `${cells[targetCol]}, ${cleanVal}`
              : cleanVal;
          } else {
            cells.push(cleanVal);
          }
        });
      }
      if (cells.some((c) => c.trim().length > 0)) {
        dataRows.push(cells);
      }
    }

    return { origHeaders, dataRows };
  }

  // Standard RFC-4180 CSV / TSV parsing
  const lines = splitLogicalCsvLines(cleanedText);
  if (lines.length < 2) {
    throw new Error('File CSV kosong atau tidak memiliki baris data setelah header.');
  }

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

  const origHeaders = parseSingleCsvLine(lines[0], delimiter).map((h) =>
    h.replace(/[\r\n\t]+/g, ' ').trim()
  );
  const dataRows = lines
    .slice(1)
    .map((l) => parseSingleCsvLine(l, delimiter))
    .filter((r) => r.some((c) => c.trim().length > 0));

  return { origHeaders, dataRows };
};

export const detectKonselingColumnMapping = (origHeaders: string[]): Record<GFormFieldKey, number> => {
  const normHeaders = origHeaders.map(normalizeHeaderText);

  const pernahPsikologIdx = findBestHeaderIndex(normHeaders, {
    exact: ['pernah ke psikolog', 'pernah konseling'],
    strong: [
      'pernah mendapatkan konseling',
      'pergi kepada psikolog atau psikiater',
      'psikolog atau psikiater sebelumnya',
      'pernah ke psikolog',
    ],
    weak: ['sebelumnya', 'psikolog atau psikiater'],
  });

  let kapanPsikologIdx = findBestHeaderIndex(normHeaders, {
    exact: ['jika ya kapan', 'kapan terakhir ke psikolog', 'terakhir ke psikolog'],
    strong: ['jika ya kapan', 'kapan terakhir', 'terakhir ke psikolog', 'terakhir ke psikiater'],
    exclude: ['dirawat'],
  });
  if (kapanPsikologIdx === -1 && pernahPsikologIdx >= 0 && pernahPsikologIdx + 1 < normHeaders.length) {
    const nextH = normHeaders[pernahPsikologIdx + 1];
    if (nextH.includes('kapan')) {
      kapanPsikologIdx = pernahPsikologIdx + 1;
    }
  }

  return {
    timestamp: findBestHeaderIndex(normHeaders, {
      exact: ['timestamp', 'cap waktu', 'waktu'],
      strong: ['timestamp', 'cap waktu', 'waktu pengisian', 'tanggal pengisian'],
      exclude: ['lahir', 'sesi', 'jadwal', 'terakhir', 'dirawat'],
    }),
    informed_consent: findBestHeaderIndex(normHeaders, {
      exact: ['informed consent', 'persetujuan'],
      strong: ['informed consent', 'memahami seluruh isi informed consent', 'menyetujui untuk berpartisipasi dalam konseling'],
    }),
    nama_lengkap: findBestHeaderIndex(normHeaders, {
      exact: ['nama lengkap', 'nama klien', 'nama'],
      strong: ['nama lengkap', 'nama klien', 'nama sesuai ktp', 'nama responden', 'tuliskan nama lengkap'],
      weak: ['nama anda', 'siapa nama', 'nama calon', 'nama'],
      exclude: ['panggilan', 'orang tua', 'ayah', 'ibu', 'wali', 'pasangan', 'darurat', 'konselor', 'instansi', 'perusahaan', 'sekolah', 'kampus', 'consent'],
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
    tempat_lahir: findBestHeaderIndex(normHeaders, {
      exact: ['tempat lahir', 'kota lahir'],
      strong: ['tempat lahir', 'kota lahir'],
      exclude: ['tanggal', 'tgl', 'tinggal'],
    }),
    tanggal_lahir: findBestHeaderIndex(normHeaders, {
      exact: ['tanggal lahir', 'tgl lahir'],
      strong: ['tanggal lahir', 'tgl lahir'],
      exclude: ['tempat lahir', 'tempat dan tanggal', 'tempat tanggal', 'tempat tgl', 'dirawat'],
    }),
    tempat_tgl_lahir: findBestHeaderIndex(normHeaders, {
      exact: ['tempat tanggal lahir', 'tempat & tanggal lahir', 'ttl'],
      strong: ['tempat dan tanggal lahir', 'tempat tanggal lahir', 'tempat tgl lahir', 'ttl'],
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
      strong: ['alamat lengkap', 'alamat domisili', 'alamat saat ini', 'domisili saat ini'],
      weak: ['alamat', 'domisili'],
      exclude: ['email', 'surel', 'kantor', 'instansi', 'sekolah', 'kerja', 'tinggal dengan'],
    }),
    anak_keberapa: findBestHeaderIndex(normHeaders, {
      exact: ['anak keberapa', 'anak keberapa dari berapa', 'anak ke'],
      strong: ['anak keberapa', 'anak ke berapa', 'anak ke'],
    }),
    status_orang_tua: findBestHeaderIndex(normHeaders, {
      exact: ['status orang tua', 'orang tua'],
      strong: ['status orang tua', 'kondisi orang tua'],
    }),
    tinggal_dengan_siapa: findBestHeaderIndex(normHeaders, {
      exact: ['tinggal dengan siapa', 'tinggal dengan siapa saat ini'],
      strong: ['tinggal dengan siapa', 'tinggal bersama siapa', 'saat ini tinggal dengan'],
    }),
    agama: findBestHeaderIndex(normHeaders, {
      exact: ['agama', 'keyakinan'],
      strong: ['agama', 'keyakinan', 'kepercayaan'],
    }),
    suku_bangsa: findBestHeaderIndex(normHeaders, {
      exact: ['suku bangsa', 'suku', 'etnis', 'ras', 'suku etnis'],
      strong: ['suku bangsa', 'suku dan bangsa', 'asal suku', 'suku daerah', 'etnis', 'ras suku', 'suku'],
      weak: ['budaya', 'daerah asal', 'ras'],
    }),
    pendidikan_terakhir: findBestHeaderIndex(normHeaders, {
      exact: ['pendidikan terakhir', 'pendidikan'],
      strong: ['pendidikan terakhir', 'jenjang pendidikan'],
    }),
    pekerjaan: findBestHeaderIndex(normHeaders, {
      exact: ['pekerjaan', 'profesi'],
      strong: ['pekerjaan saat ini', 'status pekerjaan', 'pekerjaan'],
      weak: ['profesi', 'kesibukan', 'kegiatan saat ini'],
      exclude: ['instansi', 'alamat'],
    }),
    nama_instansi: findBestHeaderIndex(normHeaders, {
      exact: [
        'nama instansi',
        'instansi',
        'asal instansi',
        'nama sekolah',
        'nama kampus',
        'nama universitas',
        'nama perusahaan',
        'asal sekolah',
        'asal kampus',
        'instansi sekolah kampus perusahaan',
      ],
      strong: [
        'nama instansi',
        'asal instansi',
        'instansi tempat',
        'instansi bekerja',
        'nama sekolah',
        'asal sekolah',
        'nama kampus',
        'asal kampus',
        'nama universitas',
        'asal universitas',
        'nama perusahaan',
        'tempat bekerja',
        'tempat kerja',
        'institusi',
        'lembaga',
        'instansi',
      ],
      weak: ['sekolah', 'universitas', 'kampus', 'perusahaan', 'kantor', 'perguruan tinggi', 'fakultas', 'tempat studi', 'tempat kuliah'],
      exclude: ['email', 'alamat email', 'alamat instansi', 'alamat kantor', 'alamat sekolah'],
    }),
    semester_kelas: findBestHeaderIndex(normHeaders, {
      exact: ['semester', 'kelas', 'semester kelas', 'kelas semester', 'semester atau kelas', 'tingkat semester', 'jenjang kelas'],
      strong: [
        'semester kelas',
        'kelas semester',
        'semester saat ini',
        'kelas saat ini',
        'semester berapa',
        'kelas berapa',
        'tingkat semester',
        'tingkat kelas',
        'semester',
        'kelas',
      ],
      weak: ['tingkat', 'angkatan', 'jenjang', 'prodi', 'jurusan', 'program studi'],
      exclude: ['jadwal', 'ruang kelas', 'kelas konseling', 'wali kelas'],
    }),
    permintaan_atas_siapa: findBestHeaderIndex(normHeaders, {
      exact: ['diperiksa atas permintaan', 'permintaan atas siapa', 'atas permintaan'],
      strong: ['diperiksa atas permintaan', 'atas permintaan siapa', 'permintaan atas siapa', 'rujukan'],
    }),
    masalah_pilihan: findBestHeaderIndex(normHeaders, {
      exact: ['tiga masalah utama', 'pilihan masalah'],
      strong: ['memilih tiga masalah utama', 'tiga masalah utama yang ingin anda bicarakan', 'maksimal 3'],
    }),
    masalah_utama: findBestHeaderIndex(normHeaders, {
      exact: [
        'jelaskan secara singkat masalah saudara',
        'jelaskan secara singkat masalah',
        'masalah',
        'masalah utama',
        'keluhan',
        'keluhan utama',
        'permasalahan',
        'permasalahan utama',
        'topik masalah',
        'topik konseling',
      ],
      strong: [
        'jelaskan secara singkat masalah',
        'masalah utama',
        'keluhan utama',
        'permasalahan utama',
        'ceritakan masalah',
        'ceritakan keluhan',
        'jelaskan masalah',
        'deskripsikan masalah',
        'gambaran masalah',
        'latar belakang masalah',
        'apa masalah',
        'apa keluhan',
        'apa yang ingin anda konselingkan',
        'apa yang ingin dikonsultasikan',
        'hal yang ingin dikonselingkan',
        'hal yang ingin dikonsultasikan',
        'keluhan yang dirasakan',
        'keluhan saat ini',
        'masalah yang dialami',
        'masalah yang dihadapi',
        'masalah saat ini',
        'topik konseling',
        'topik konsultasi',
        'alasan mengikuti konseling',
        'alasan konseling',
        'tujuan konseling',
        'masalah',
        'permasalahan',
        'keluhan',
      ],
      weak: ['kendala', 'kesulitan', 'alasan', 'curhat', 'bantuan', 'konsultasi', 'isu', 'problem', 'keluh kesah'],
      exclude: [
        'memilih tiga masalah',
        'tiga masalah utama',
        'tanda masalah',
        'tanda tanda masalah',
        'beri tanda jika anda pernah mempunyai masalah',
        'mempunyai masalah berikut',
        'gejala masalah',
        'terakhir ke psikolog',
        'kapan terakhir ke psikolog',
        'riwayat psikolog',
        'history psikolog',
        'pernah ke psikolog',
        'pernah mendapatkan konseling',
        'psikolog atau psikiater',
        'riwayat obat',
        'konsumsi obat',
        'dirawat inap',
        'bunuh diri',
        'informed consent',
        'fokus dari proses',
      ],
    }),
    pernah_psikolog: pernahPsikologIdx,
    kapan_psikolog: kapanPsikologIdx,
    fokus_proses_lalu: findBestHeaderIndex(normHeaders, {
      exact: ['fokus dari proses yang lalu', 'history psikolog'],
      strong: ['fokus dari proses', 'proses yang lalu', 'riwayat psikolog'],
    }),
    riwayat_obat: findBestHeaderIndex(normHeaders, {
      exact: ['riwayat obat', 'obat'],
      strong: ['riwayat obat', 'diresepkan oleh psikiater', 'obat yang pernah'],
    }),
    pernah_rawat_inap: findBestHeaderIndex(normHeaders, {
      exact: ['dirawat inap', 'pernah dirawat inap'],
      strong: ['pernah dirawat inap', 'dirawat inap karena masalah psikologis'],
    }),
    tgl_rawat_inap: findBestHeaderIndex(normHeaders, {
      exact: ['tanggal dirawat', 'tgl dirawat'],
      strong: ['tanggal dirawat', 'kapan dirawat'],
    }),
    ingin_bunuh_diri: findBestHeaderIndex(normHeaders, {
      exact: ['ingin bunuh diri', 'bunuh diri'],
      strong: ['serius ingin bunuh diri', 'ingin bunuh diri'],
    }),
    tanda_masalah: findBestHeaderIndex(normHeaders, {
      exact: ['tanda masalah', 'tanda tanda masalah'],
      strong: ['beri tanda jika anda pernah mempunyai masalah', 'mempunyai masalah berikut', 'tanda masalah', 'gejala masalah'],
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
};

export const parseFlexibleTimestampMs = (rawTs?: string): number => {
  const s = String(rawTs || '').trim();
  if (!s) return 0;

  // Handle DD/MM/YYYY [HH:mm[:ss]] (common Indonesian Sheets format)
  const dmyMatch = s.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?/i
  );
  if (dmyMatch) {
    const first = parseInt(dmyMatch[1], 10);
    const second = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (first > 12 || second <= 12) {
      let hr = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0;
      const min = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
      const sec = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
      const ampm = (dmyMatch[7] || '').toUpperCase();
      if (ampm === 'PM' && hr < 12) hr += 12;
      if (ampm === 'AM' && hr === 12) hr = 0;
      const dt = new Date(year, second - 1, first, hr, min, sec);
      if (!Number.isNaN(dt.getTime())) return dt.getTime();
    }
  }

  // Normalize "GMT+7" -> "GMT+0700" for reliable parsing
  const normalizedGmt = s.replace(/GMT([+-])(\d{1,2})(?::?(\d{2}))?\b/i, (_, sign, h, m) => {
    return `GMT${sign}${String(h).padStart(2, '0')}${String(m || '00').padStart(2, '0')}`;
  });
  const parsed = Date.parse(normalizedGmt);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const toSortableTimestampString = (rawTs: string): string => {
  const trimmed = rawTs.trim();
  if (!trimmed) return new Date().toISOString().replace('T', ' ').slice(0, 19);
  if (!Number.isNaN(Date.parse(trimmed))) return trimmed;
  const ms = parseFlexibleTimestampMs(trimmed);
  if (ms > 0) {
    const dt = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
  }
  return trimmed;
};

export const buildRecordsFromMapping = (
  origHeaders: string[],
  rows: string[][],
  mapping: Record<GFormFieldKey, number>,
  isCalonMode = false
): ParsedGFormRecord[] => {
  const readCell = (cells: string[], idx: number): string => {
    if (idx < 0 || idx >= cells.length) return '';
    return cleanAnswerValue(cells[idx], origHeaders[idx]);
  };

  const mappedIndices = new Set(Object.values(mapping).filter((v) => v >= 0));
  const records: ParsedGFormRecord[] = [];

  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i];
    if (!cells || cells.length === 0 || cells.every((c) => !c || !c.trim())) continue;

    const raw: Record<string, string> = {};
    const unlabelledTrailingNotes: string[] = [];

    origHeaders.forEach((h, hIdx) => {
      const cleanHdr = (h || '').trim();
      const val = (cells[hIdx] || '').trim();
      if (!cleanHdr && val && !mappedIndices.has(hIdx)) {
        unlabelledTrailingNotes.push(val);
        raw[`Keterangan Tambahan (Kolom ${hIdx + 1})`] = val;
      } else {
        const key = cleanHdr || `Kolom ${hIdx + 1}`;
        raw[key] = val;
      }
    });

    const rawNama =
      readCell(cells, mapping.nama_lengkap) ||
      (isCalonMode ? 'Calon Tanpa Nama' : '');
    if (!rawNama.trim()) continue;

    const rawKelamin = readCell(cells, mapping.kelamin).toUpperCase();
    const kelamin: 'L' | 'P' =
      rawKelamin.startsWith('L') || rawKelamin.includes('PRIA') || rawKelamin.includes('LAKI') ? 'L' : 'P';

    const tempatLahir = readCell(cells, mapping.tempat_lahir);
    const tanggalLahir = readCell(cells, mapping.tanggal_lahir);
    const combinedTtl = readCell(cells, mapping.tempat_tgl_lahir);
    const ttlVal =
      combinedTtl ||
      (tempatLahir && tanggalLahir
        ? `${tempatLahir}, ${tanggalLahir}`
        : tempatLahir || tanggalLahir);

    const usiaRaw = readCell(cells, mapping.usia);
    const parsedAge = computeAgeFromText(usiaRaw, ttlVal);

    const consentVal = readCell(cells, mapping.informed_consent).toLowerCase();
    const informedConsent =
      !consentVal ||
      consentVal.includes('iya') ||
      consentVal.includes('ya') ||
      consentVal.includes('setuju') ||
      consentVal.includes('true');

    const panggilanVal = readCell(cells, mapping.nama_panggilan);
    const masalahPilihanVal = readCell(cells, mapping.masalah_pilihan);
    const keluhanSingkatVal = readCell(cells, mapping.masalah_utama);
    const extraDetailVal = unlabelledTrailingNotes.join(' ').trim();

    const masalahParts: string[] = [];
    if (masalahPilihanVal && !['other', 'lainnya', 'lain-lain'].includes(masalahPilihanVal.toLowerCase())) {
      masalahParts.push(masalahPilihanVal);
    }
    if (keluhanSingkatVal) {
      masalahParts.push(keluhanSingkatVal);
    }
    if (extraDetailVal && !masalahParts.some((p) => p.includes(extraDetailVal))) {
      masalahParts.push(extraDetailVal);
    }
    if (masalahParts.length === 0 && masalahPilihanVal) {
      masalahParts.push(masalahPilihanVal);
    }
    const masalahUtamaCombined = masalahParts.join(' — ') || 'Pendaftaran melalui Google Form';

    const pernahPsikolog = readCell(cells, mapping.pernah_psikolog);
    const kapanPsikolog = readCell(cells, mapping.kapan_psikolog);
    let terakhirPsikolog = 'Belum Pernah';
    if (pernahPsikolog) {
      const low = pernahPsikolog.toLowerCase();
      if (low === 'tidak' || low.includes('belum')) {
        terakhirPsikolog = 'Belum Pernah';
      } else if (low === 'ya' || low === 'iya' || low.includes('pernah')) {
        terakhirPsikolog = kapanPsikolog ? `Ya (${kapanPsikolog})` : 'Ya';
      } else {
        terakhirPsikolog = kapanPsikolog ? `${pernahPsikolog} (${kapanPsikolog})` : pernahPsikolog;
      }
    } else if (kapanPsikolog) {
      terakhirPsikolog = kapanPsikolog;
    }

    const fokusLalu = readCell(cells, mapping.fokus_proses_lalu);
    const tandaRaw = readCell(cells, mapping.tanda_masalah);
    const bunuhDiriRaw = readCell(cells, mapping.ingin_bunuh_diri);
    const statusNikahVal = readCell(cells, mapping.status_perkawinan);
    const statusHamilVal = readCell(cells, mapping.status_mengandung);
    const tsVal = readCell(cells, mapping.timestamp);

    records.push({
      id: `gform-row-${i + 1}-${Date.now()}`,
      timestamp: toSortableTimestampString(tsVal),
      informed_consent: informedConsent,
      nama_lengkap: rawNama,
      nama_panggilan: panggilanVal || rawNama.split(' ')[0],
      no_wa: readCell(cells, mapping.no_wa),
      email: readCell(cells, mapping.email),
      kelamin,
      usia: parsedAge,
      status_perkawinan: statusNikahVal || 'Belum Menikah',
      status_mengandung: statusHamilVal || 'Tidak',
      alamat: readCell(cells, mapping.alamat),
      anak_keberapa: readCell(cells, mapping.anak_keberapa),
      status_orang_tua: readCell(cells, mapping.status_orang_tua),
      tinggal_dengan_siapa: readCell(cells, mapping.tinggal_dengan_siapa),
      agama: readCell(cells, mapping.agama),
      suku_bangsa: readCell(cells, mapping.suku_bangsa),
      pendidikan_terakhir: readCell(cells, mapping.pendidikan_terakhir),
      pekerjaan: readCell(cells, mapping.pekerjaan),
      nama_instansi: readCell(cells, mapping.nama_instansi),
      semester_kelas: readCell(cells, mapping.semester_kelas),
      permintaan_atas_siapa: readCell(cells, mapping.permintaan_atas_siapa),
      masalah_pilihan: masalahPilihanVal,
      masalah_utama: masalahUtamaCombined,
      terakhir_ke_psikolog_psikiater: terakhirPsikolog,
      history_psikolog_psikiater_lama: fokusLalu,
      riwayat_obat: readCell(cells, mapping.riwayat_obat),
      tanda_masalah: tandaRaw,
      ingin_bunuh_diri: bunuhDiriRaw,
      tempat_tgl_lahir: ttlVal,
      posisi: readCell(cells, mapping.posisi) || 'Konselor',
      pengalaman: readCell(cells, mapping.pengalaman) || '-',
      file_cv_komitmen_bulan: readCell(cells, mapping.file_cv_komitmen_bulan) || 'Terlampir di Google Form',
      rawRecord: raw,
    });
  }

  // Auto-sort imported CSV rows from most recent to least recent
  const withOrder = records.map((rec, idx) => ({
    rec,
    idx,
    ms: parseFlexibleTimestampMs(rec.timestamp),
  }));
  withOrder.sort((a, b) => {
    if (a.ms !== b.ms) return b.ms - a.ms;
    return b.idx - a.idx;
  });
  return withOrder.map((entry) => entry.rec);
};

const normalizeStatusPerkawinan = (v: string): FormulirKlien['status_perkawinan'] => {
  const low = v.trim().toLowerCase();
  if (!low) return 'Belum Menikah';
  if (low.includes('cerai mati')) return 'Cerai Mati';
  if (low.includes('cerai')) return 'Cerai Hidup';
  if (low.includes('belum') || low.includes('pacar')) return 'Belum Menikah';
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

const normalizeStatusOrangTua = (v: string): FormulirKlien['status_orang_tua'] => {
  const low = v.trim().toLowerCase();
  if (!low) return 'Lengkap Bersama';
  if (low.includes('yatim')) return 'Yatim Piatu';
  if (low.includes('cerai') || low.includes('pisah')) return 'Orang Tua Cerai';
  if (low.includes('ayah') && (low.includes('almarhum') || low.includes('meninggal') || low.includes('tiada'))) {
    return 'Ayah Almarhum';
  }
  if (low.includes('ibu') && (low.includes('almarhum') || low.includes('meninggal') || low.includes('tiada'))) {
    return 'Ibu Almarhum';
  }
  return 'Lengkap Bersama';
};

const normalizeTinggalDengan = (v: string): FormulirKlien['tinggal_dengan_siapa'] => {
  const low = v.trim().toLowerCase();
  if (!low) return 'Orang Tua';
  if (low.includes('orang tua') || low.includes('ortu') || low.includes('keluarga inti')) return 'Orang Tua';
  if (low.includes('sendiri') || low.includes('kos') || low.includes('kontrak')) return 'Sendiri';
  if (low.includes('pasangan') || low.includes('suami') || low.includes('istri')) return 'Pasangan';
  if (low.includes('kerabat') || low.includes('wali') || low.includes('saudara')) return 'Kerabat/Wali';
  return 'Orang Tua';
};

const normalizePendidikan = (v: string): FormulirKlien['pendidikan_terakhir'] => {
  const low = v.trim().toLowerCase();
  if (!low) return 'S1';
  if (low === 'sd' || low.includes('sekolah dasar')) return 'SD';
  if (low === 'smp' || low.includes('sltp')) return 'SMP';
  if (low.includes('sma') || low.includes('smk') || low.includes('slta') || low.includes('ma ')) return 'SMA/SMK';
  if (low.includes('diploma') || /\bd[1-4]\b/.test(low)) return 'Diploma';
  if (low.includes('s1') || low.includes('sarjana')) return 'S1';
  if (low.includes('s2') || low.includes('magister')) return 'S2';
  if (low.includes('s3') || low.includes('doktor')) return 'S3';
  return 'Lainnya';
};

const normalizePermintaanAtas = (v: string): FormulirKlien['permintaan_atas_siapa'] => {
  const low = v.trim().toLowerCase();
  if (!low) return 'Sendiri';
  if (low.includes('sendiri') || low.includes('pribadi')) return 'Sendiri';
  if (low.includes('keluarga') || low.includes('orang tua') || low.includes('pasangan')) return 'Keluarga';
  if (low.includes('dokter') || low.includes('rujukan') || low.includes('rs') || low.includes('klinik')) {
    return 'Rujukan Dokter';
  }
  if (low.includes('perusahaan') || low.includes('kantor') || low.includes('kampus') || low.includes('sekolah')) {
    return 'Perusahaan';
  }
  return 'Sendiri';
};

export const mapParsedRecordToFormulirKlien = (
  s: ParsedGFormRecord
): Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'> => {
  const normHamil = normalizeStatusMengandung(s.status_mengandung || '');
  return {
    timestamp: s.timestamp,
    client_category: normHamil !== 'Tidak' ? 'client_ruth' : 'client_external',
    informed_consent: s.informed_consent,
    source: 'GForm_Sync',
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
    suku_bangsa: s.suku_bangsa || '',
    anak_keberapa: s.anak_keberapa || '1',
    status_orang_tua: normalizeStatusOrangTua(s.status_orang_tua || ''),
    tinggal_dengan_siapa: normalizeTinggalDengan(s.tinggal_dengan_siapa || ''),
    pendidikan_terakhir: normalizePendidikan(s.pendidikan_terakhir || ''),
    nama_instansi: s.nama_instansi || '',
    semester_kelas: s.semester_kelas || '',
    permintaan_atas_siapa: normalizePermintaanAtas(s.permintaan_atas_siapa || ''),
    terakhir_ke_psikolog_psikiater: s.terakhir_ke_psikolog_psikiater || 'Belum Pernah',
    history_psikolog_psikiater_lama: s.history_psikolog_psikiater_lama || '',
    riwayat_obat: s.riwayat_obat || '',
    tanda_masalah: s.tanda_masalah || '',
    file_bukti_pembayaran: '',
  };
};

export const mapParsedRecordToCalonKonselor = (
  s: ParsedGFormRecord
): Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'> => ({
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
});
