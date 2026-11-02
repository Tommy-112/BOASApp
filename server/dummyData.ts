import { 
  PenjadwalanKlien, 
  CalonKonselor, 
  DaftarKonselor,
  FolderKlien,
  LaporanSesiKonseling, 
  FormulirKlien, 
  DataPengasuh, 
  DataBayi, 
  JadwalPengasuh 
} from '../src/types.ts';
import { computeRecordHash } from './crypto.ts';

export function generateInitialDummyData() {
  const now = new Date().toISOString();

  // 1. DATA PENGASUH (RUTH)
  const rawPengasuh: Omit<DataPengasuh, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      nama: 'Siti Rahmawati',
      tipe: 'Tetap',
      status: 'Aktif',
      email: 'siti.rahmawati@ruth.org',
      no_wa: '+6281234567801',
      tempat_tanggal_lahir: 'Bandung, 14 Mei 1995',
      alamat: 'Jl. RUTH Harapan No. 12, Bandung',
    },
    {
      nama: 'Nurul Hidayah',
      tipe: 'Tetap',
      status: 'Aktif',
      email: 'nurul.hidayah@ruth.org',
      no_wa: '+6281234567802',
      tempat_tanggal_lahir: 'Cimahi, 20 Agustus 1996',
      alamat: 'Jl. Melati Kasih No. 5, Cimahi',
    },
    {
      nama: 'Dewi Sartika',
      tipe: 'Tetap',
      status: 'Aktif',
      email: 'dewi.sartika@ruth.org',
      no_wa: '+6281234567803',
      tempat_tanggal_lahir: 'Garut, 11 Januari 1997',
      alamat: 'Jl. Asuhan Bunda No. 8, Bandung',
    },
    {
      nama: 'Tri Utami',
      tipe: 'Shift',
      status: 'Aktif',
      email: 'tri.utami@ruth.org',
      no_wa: '+6281234567804',
      tempat_tanggal_lahir: 'Tasikmalaya, 03 September 1998',
      alamat: 'Jl. Anggrek No. 14, Bandung',
    },
    {
      nama: 'Yuliana Sari',
      tipe: 'Shift',
      status: 'Aktif',
      email: 'yuliana.sari@ruth.org',
      no_wa: '+6281234567805',
      tempat_tanggal_lahir: 'Sumedang, 19 Juli 1999',
      alamat: 'Jl. Sukajadi No. 77, Bandung',
    },
  ];

  const dataPengasuh: DataPengasuh[] = rawPengasuh.map((p, idx) => {
    const id = `pgs-${1000 + idx}`;
    const item = { ...p, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 2. DATA BAYI (RUTH)
  const rawBayi: Omit<DataBayi, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      nama: 'Bayi Arka',
      tempat_tanggal_lahir: 'Bandung, 10 Agustus 2026',
      tanggal_masuk: '2026-08-15',
      berat_badan_kg: 4.2,
      panjang_badan_cm: 52,
      status: 'Tinggal Di Yayasan',
      catatan_medis: 'Kondisi stabil, imunisasi Hepatitis B & Polio 1 lengkap, toleransi susu baik.',
    },
    {
      nama: 'Bayi Bintang',
      tempat_tanggal_lahir: 'Bandung, 25 Juli 2026',
      tanggal_masuk: '2026-08-01',
      berat_badan_kg: 5.1,
      panjang_badan_cm: 55,
      status: 'Tinggal Di Yayasan',
      catatan_medis: 'Pertumbuhan motorik optimal, tidur nyenyak, tidak ada riwayat alergi.',
    },
    {
      nama: 'Bayi Cinta',
      tempat_tanggal_lahir: 'Cimahi, 02 September 2026',
      tanggal_masuk: '2026-09-05',
      berat_badan_kg: 3.8,
      panjang_badan_cm: 50,
      status: 'Tinggal Di Yayasan',
      catatan_medis: 'Perawatan tali pusar tuntas, refleks hisap sangat baik.',
    },
    {
      nama: 'Bayi Danu',
      tempat_tanggal_lahir: 'Bandung, 20 Agustus 2026',
      tanggal_masuk: '2026-08-28',
      berat_badan_kg: 4.5,
      panjang_badan_cm: 53,
      status: 'Tinggal Di Yayasan',
      catatan_medis: 'Pemeriksaan rutin dokter anak normal, kenaikan berat badan terjaga.',
    },
    {
      nama: 'Bayi Elora',
      tempat_tanggal_lahir: 'Sumedang, 15 Juni 2026',
      tanggal_masuk: '2026-06-20',
      berat_badan_kg: 6.0,
      panjang_badan_cm: 58,
      status: 'Tinggal Di Yayasan',
      catatan_medis: 'Tumbuh gigi seri bawah pertama, aktif berceloteh dan responsif.',
    },
  ];

  const dataBayi: DataBayi[] = rawBayi.map((b, idx) => {
    const id = `by-${2000 + idx}`;
    const item = { ...b, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 3. JADWAL PENGASUH (RUTH)
  // Specially configured:
  // - "Siti Rahmawati" HAS EXACTLY 6 DAYS OF SHIFTS this week (Senin s/d Sabtu) -> Yellow Tracker!
  // - "Nurul Hidayah" has 5 days of shifts (Senin s/d Jumat) -> Green Tracker!
  // - "Dewi Sartika" has 4 days of shifts (Senin, Selasa, Kamis, Jumat) -> Green Tracker!
  // - "Tri Utami" has 3 days of shifts (Rabu, Jumat, Sabtu) -> Green Tracker!
  // - "Yuliana Sari" has 0 days of shifts (Tersedia) -> Green Tracker!

  const rawJadwal: Omit<JadwalPengasuh, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    // === WEEK 1: 19 Oktober 2026 s/d 25 Oktober 2026 (Current Week in UTC/WIB) ===
    // Siti Rahmawati: 6 Hari Kerja (Senin, Selasa, Rabu, Kamis, Jumat, Sabtu) -> MINGGU LIBUR (KUNING / 6 HARI)
    {
      tanggal: '2026-10-19',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      bayi_3: 'Bayi Cinta',
      catatan: 'Shift Pagi rutin - Hari ke-1 (Siti Rahmawati)',
    },
    {
      tanggal: '2026-10-20',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Danu',
      bayi_3: 'Bayi Elora',
      catatan: 'Shift Pagi rutin - Hari ke-2 (Siti Rahmawati)',
    },
    {
      tanggal: '2026-10-21',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Cinta',
      bayi_3: 'Bayi Danu',
      catatan: 'Shift Siang rotasi - Hari ke-3 (Siti Rahmawati)',
    },
    {
      tanggal: '2026-10-22',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Cinta',
      bayi_3: 'Bayi Elora',
      catatan: 'Shift Pagi rutin - Hari ke-4 (Siti Rahmawati)',
    },
    {
      tanggal: '2026-10-23',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      bayi_3: 'Bayi Danu',
      catatan: 'Shift Pagi kuota standar terpenuhi - Hari ke-5 (Siti Rahmawati)',
    },
    {
      tanggal: '2026-10-24',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Cinta',
      bayi_2: 'Bayi Danu',
      bayi_3: 'Bayi Elora',
      catatan: 'Shift Tambahan ke-6 atas permintaan mandiri pengasuh (Status: Kuning 6 Hari)',
    },
    // (Minggu 2026-10-25: Libur/OFF untuk Siti Rahmawati)

    // Nurul Hidayah: 5 Hari Kerja (Senin, Selasa, Rabu, Kamis, Jumat) -> HIJAU (5 HARI)
    {
      tanggal: '2026-10-19',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Danu',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Siang dampingi bayi aktif',
    },
    {
      tanggal: '2026-10-20',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Cinta',
      catatan: 'Shift Siang rutin',
    },
    {
      tanggal: '2026-10-21',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Pagi rotasi',
    },
    {
      tanggal: '2026-10-22',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Danu',
      catatan: 'Shift Siang pengawasan malam',
    },
    {
      tanggal: '2026-10-23',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Cinta',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Siang jelang akhir pekan (5 hari aman)',
    },

    // Dewi Sartika: 4 Hari Kerja (Senin, Selasa, Kamis, Jumat) -> HIJAU (4 HARI)
    {
      tanggal: '2026-10-19',
      nama_pengasuh: 'Dewi Sartika',
      pengasuh: 'Dewi Sartika',
      shift: 'Malam (23:00 - 07:00)',
      jam_shift: 'Malam (23:00 - 07:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      catatan: 'Jaga malam asrama bayi',
    },
    {
      tanggal: '2026-10-20',
      nama_pengasuh: 'Dewi Sartika',
      pengasuh: 'Dewi Sartika',
      shift: 'Malam (23:00 - 07:00)',
      jam_shift: 'Malam (23:00 - 07:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Cinta',
      bayi_2: 'Bayi Danu',
      catatan: 'Jaga malam rutin',
    },
    {
      tanggal: '2026-10-22',
      nama_pengasuh: 'Dewi Sartika',
      pengasuh: 'Dewi Sartika',
      shift: 'Malam (23:00 - 07:00)',
      jam_shift: 'Malam (23:00 - 07:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Elora',
      catatan: 'Jaga malam asrama',
    },
    {
      tanggal: '2026-10-23',
      nama_pengasuh: 'Dewi Sartika',
      pengasuh: 'Dewi Sartika',
      shift: 'Malam (23:00 - 07:00)',
      jam_shift: 'Malam (23:00 - 07:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Danu',
      catatan: 'Jaga malam akhir pekan',
    },

    // Tri Utami: 3 Hari Kerja (Rabu, Jumat, Sabtu) -> HIJAU (3 HARI)
    {
      tanggal: '2026-10-21',
      nama_pengasuh: 'Tri Utami',
      pengasuh: 'Tri Utami',
      shift: 'Malam (23:00 - 07:00)',
      jam_shift: 'Malam (23:00 - 07:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Cinta',
      catatan: 'Shift malam bantuan volunteer',
    },
    {
      tanggal: '2026-10-23',
      nama_pengasuh: 'Tri Utami',
      pengasuh: 'Tri Utami',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Danu',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift pagi pendampingan stimulasi',
    },
    {
      tanggal: '2026-10-24',
      nama_pengasuh: 'Tri Utami',
      pengasuh: 'Tri Utami',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      catatan: 'Shift pagi akhir pekan',
    },

    // === WEEK 2: 12 Oktober 2026 s/d 18 Oktober 2026 (Past Week fallback for different timezones) ===
    // Siti Rahmawati: also 6 days in this week so testing is guaranteed regardless of client timezone!
    {
      tanggal: '2026-10-12',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      catatan: 'Shift Pagi rutin',
    },
    {
      tanggal: '2026-10-13',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Cinta',
      bayi_2: 'Bayi Danu',
      catatan: 'Shift Pagi rutin',
    },
    {
      tanggal: '2026-10-14',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Siang rotasi',
    },
    {
      tanggal: '2026-10-15',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Cinta',
      catatan: 'Shift Pagi rutin',
    },
    {
      tanggal: '2026-10-16',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Danu',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Pagi rutin (5 hari kerja)',
    },
    {
      tanggal: '2026-10-17',
      nama_pengasuh: 'Siti Rahmawati',
      pengasuh: 'Siti Rahmawati',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      catatan: 'Shift Tambahan ke-6 Siti Rahmawati (Kuning - 6 Hari)',
    },
    // Nurul Hidayah in Oct 12-18
    {
      tanggal: '2026-10-12',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Danu',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Siang rutin',
    },
    {
      tanggal: '2026-10-13',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Bintang',
      bayi_2: 'Bayi Cinta',
      catatan: 'Shift Siang rutin',
    },
    {
      tanggal: '2026-10-14',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Pagi (07:00 - 15:00)',
      jam_shift: 'Pagi (07:00 - 15:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Danu',
      catatan: 'Shift Pagi rutin',
    },
    {
      tanggal: '2026-10-15',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Cinta',
      bayi_2: 'Bayi Elora',
      catatan: 'Shift Siang rutin',
    },
    {
      tanggal: '2026-10-16',
      nama_pengasuh: 'Nurul Hidayah',
      pengasuh: 'Nurul Hidayah',
      shift: 'Siang (15:00 - 23:00)',
      jam_shift: 'Siang (15:00 - 23:00)',
      durasi_jam: 8,
      status: 'Hadir',
      bayi_1: 'Bayi Arka',
      bayi_2: 'Bayi Bintang',
      catatan: 'Shift Siang akhir pekan',
    },
  ];

  const jadwalPengasuh: JadwalPengasuh[] = rawJadwal.map((j, idx) => {
    const id = `jdw-${3000 + idx}`;
    const item = { ...j, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 4. PENJADWALAN KLIEN (BOAS)
  const rawPenjadwalan: Omit<PenjadwalanKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      nama: 'Anindya Putri',
      tgl_masuk: '2026-10-15',
      alamat: 'Jl. Riau No. 45, Bandung',
      email: 'anindya.putri@gmail.com',
      kelamin: 'P',
      tipe_klien: 'Klien External',
      status_triase: 'Kode Merah',
      status_sesi: 'Menunggu Sesi',
      pj_konselor: 'Kak Grace',
      tanggal_jadwal: '2026-10-20',
      jam_mulai: '09:00',
      jam_selesai: '10:30',
      jam_sesi: '09:00 - 10:30',
      tempat_konseling: 'Ruang Konseling Utama (Lt. 1)',
      online_offline: 'Offline',
      usia: 24,
      no_wa: '+6281298765431',
      masalah_utama: 'Kecemasan akut pasca trauma melahirkan dan depresi situasional berat.',
      catatan_jadwal: 'Klien memerlukan pendampingan suportif intensif dan asesmen skala kecemasan.',
      informed_consent: true,
    },
    {
      nama: 'Budi Santoso',
      tgl_masuk: '2026-10-16',
      alamat: 'Jl. Buah Batu No. 88, Bandung',
      email: 'budi.santoso@yahoo.com',
      kelamin: 'L',
      tipe_klien: 'Klien External',
      status_triase: 'Kode Kuning',
      status_sesi: 'Aktif Konseling',
      pj_konselor: 'Kak Eriska',
      tanggal_jadwal: '2026-10-21',
      jam_mulai: '13:00',
      jam_selesai: '14:30',
      jam_sesi: '13:00 - 14:30',
      tempat_konseling: 'Telekonseling Zoom Terenkripsi',
      online_offline: 'Online',
      usia: 29,
      no_wa: '+6281345678912',
      masalah_utama: 'Konflik emosional keluarga dan stres kerja yang berdampak pada kesehatan fisik.',
      catatan_jadwal: 'Sesi lanjutan kedua untuk evaluasi coping mechanism pekerjaan.',
      informed_consent: true,
    },
    {
      nama: 'Citra Lestari',
      tgl_masuk: '2026-10-10',
      alamat: 'Jl. Dago Asri No. 19, Bandung',
      email: 'citra.lestari@gmail.com',
      kelamin: 'P',
      tipe_klien: 'Klien External',
      status_triase: 'Kode Hijau',
      status_sesi: 'Selesai',
      pj_konselor: 'Kak Grace',
      tanggal_jadwal: '2026-10-16',
      jam_mulai: '10:00',
      jam_selesai: '11:30',
      jam_sesi: '10:00 - 11:30',
      tempat_konseling: 'Ruang Konseling 2',
      online_offline: 'Offline',
      usia: 22,
      no_wa: '+6281234567890',
      masalah_utama: 'Konsultasi adaptasi kehamilan muda dan relasi dengan pasangan.',
      catatan_jadwal: 'Sesi tuntas. Klien merasa jauh lebih siap dan percaya diri.',
      informed_consent: true,
    },
    {
      nama: 'Dimas Arya Pratama',
      tgl_masuk: '2026-10-17',
      alamat: 'Jl. Pasirkaliki No. 102, Bandung',
      email: 'dimas.arya@gmail.com',
      kelamin: 'L',
      tipe_klien: 'Klien External',
      status_triase: 'Kode Kuning',
      status_sesi: 'Menunggu Sesi',
      pj_konselor: 'Kak Eriska',
      tanggal_jadwal: '2026-10-22',
      jam_mulai: '15:00',
      jam_selesai: '16:30',
      jam_sesi: '15:00 - 16:30',
      tempat_konseling: 'Ruang Konseling Utama (Lt. 1)',
      online_offline: 'Offline',
      usia: 31,
      no_wa: '+6281789012345',
      masalah_utama: 'Manajemen stres dan kelelahan mental berkepanjangan.',
      catatan_jadwal: 'Jadwal temu pertama dengan Kak Eriska.',
      informed_consent: true,
    },
  ];

  const penjadwalanKlien: PenjadwalanKlien[] = rawPenjadwalan.map((k, idx) => {
    const id = `kln-${4000 + idx}`;
    const item = { ...k, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 5. FOLDERS KLIEN (BOAS)
  const foldersKlien: FolderKlien[] = penjadwalanKlien.map((k, idx) => ({
    id: `fld-${5000 + idx}`,
    klien_id: k.id,
    nama_klien: k.nama,
    nama_folder: `Berkas Konseling ${k.nama}`,
    status_triase: k.status_triase,
    pj_konselor: k.pj_konselor,
    catatan: `Berkas Penjadwalan Klien - P. Jawab: ${k.pj_konselor || 'Belum Ditentukan'}`,
    created_at: now,
    updated_at: now,
  }));

  // 6. DAFTAR KONSELOR (BOAS)
  const rawKonselor: Omit<DaftarKonselor, 'id' | 'created_at' | 'updated_at'>[] = [
    {
      nama: 'Kak Grace',
      kelamin: 'P',
      posisi: 'Lead Konselor BOAS & Administrator',
      keahlian_spesialisasi: 'Konseling Krisis, Trauma Healing & Kehamilan Rentan',
      status_aktif: 'Aktif',
      no_wa: '+6281200000001',
      email: 'grace@boas.org',
      pengalaman: '7 Tahun di Pelayanan Krisis Kehamilan & Trauma',
    },
    {
      nama: 'Kak Eriska',
      kelamin: 'P',
      posisi: 'Konselor Klinis BOAS',
      keahlian_spesialisasi: 'Psikologi Klinis Dewasa, Stres & Depresi',
      status_aktif: 'Aktif',
      no_wa: '+6281200000002',
      email: 'eriska@boas.org',
      pengalaman: '5 Tahun di Pusat Konseling Komunitas & Remaja',
    },
    {
      nama: 'Reza Pratama, M.Psi.',
      kelamin: 'L',
      posisi: 'Konselor Keluarga & Remaja',
      keahlian_spesialisasi: 'Dinamika Keluarga & Regulasi Emosi Remaja',
      status_aktif: 'Aktif',
      no_wa: '+6281344556677',
      email: 'reza.pratama@gmail.com',
      pengalaman: '3.5 Tahun di Pusat Konseling Remaja',
    },
  ];

  const daftarKonselor: DaftarKonselor[] = rawKonselor.map((k, idx) => {
    const item = {
      ...k,
      id: `dk-${6000 + idx}`,
      created_at: now,
      updated_at: now,
    };
    return {
      ...item,
      data_hash: computeRecordHash(item),
    };
  });

  // 7. CALON KONSELOR (BOAS)
  const rawCalon: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      nama: 'dr. Faisal Ramadhan, Sp.KJ',
      kelamin: 'L',
      tempat_tgl_lahir: 'Yogyakarta, 12 Agustus 1991',
      no_wa: '+6281122334455',
      email: 'faisal.ramadhan@gmail.com',
      alamat: 'Jl. Surya Kencana No. 42, Bandung',
      posisi: 'Psikiater Konsultan Adiksi & Krisis',
      pengalaman: '5 Tahun Penanganan Klinis & Hospital Triage',
      file_cv_komitmen_bulan: 'CV_Faisal_2026.pdf (Komitmen 12 Bulan)',
      status_seleksi: 'Screening Dokumen',
    },
    {
      nama: 'Anindya Saraswati, M.Psi., Psikolog',
      kelamin: 'P',
      tempat_tgl_lahir: 'Surabaya, 28 Oktober 1993',
      no_wa: '+6281233445566',
      email: 'anindya.saraswati@gmail.com',
      alamat: 'Jl. Cemara No. 18, Bandung',
      posisi: 'Psikolog Klinis Dewasa & Trauma Healing',
      pengalaman: '4 Tahun Praktik Konseling Komunitas',
      file_cv_komitmen_bulan: 'CV_Anindya_2026.pdf (Komitmen 12 Bulan)',
      status_seleksi: 'Interview',
    },
    {
      nama: 'Reza Pratama, M.Psi.',
      kelamin: 'L',
      tempat_tgl_lahir: 'Semarang, 05 Maret 1992',
      no_wa: '+6281344556677',
      email: 'reza.pratama@gmail.com',
      alamat: 'Jl. Setiabudi No. 56, Bandung',
      posisi: 'Konselor Keluarga & Remaja',
      pengalaman: '3.5 Tahun di Pusat Konseling Remaja',
      file_cv_komitmen_bulan: 'CV_Reza_2026.pdf (Komitmen 12 Bulan)',
      status_seleksi: 'Lolos Seleksi',
    },
  ];

  const calonKonselor: CalonKonselor[] = rawCalon.map((c, idx) => {
    const id = `ck-${7000 + idx}`;
    const item = { ...c, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 8. LAPORAN SESI KONSELING (BOAS)
  const rawLaporan: Omit<LaporanSesiKonseling, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      jadwal_id: penjadwalanKlien[0]?.id,
      inisial_klien: 'A.P',
      tanggal: '2026-10-14',
      jam_mulai: '09:00',
      jam_selesai: '10:30',
      nama_konselor: 'Kak Grace',
      keluhan_awal: 'Klien mengalami insomnia akut, episode menangis tanpa sebab jelas, dan kecemasan berat pasca melahirkan.',
      hasil_konseling: 'Klien merasa didengarkan tanpa penghakiman. Mampu mengidentifikasi key cognitive distortions. Menguasai latihan pernapasan grounding 4-7-8.',
      intervensi: 'Supportive Psychotherapy, Cognitive Reframing, dan Psychoeducation perihal baby blues & postpartum mood disorders.',
      sesi_lanjutan: 'Ya',
      alasan_keterangan: 'Diperlukan pemantauan berkala untuk stabilitas afek dan bonding dengan bayi.',
      sesi_ke: 1,
    },
    {
      jadwal_id: penjadwalanKlien[2]?.id,
      inisial_klien: 'C.L',
      tanggal: '2026-10-16',
      jam_mulai: '10:00',
      jam_selesai: '11:30',
      nama_konselor: 'Kak Grace',
      keluhan_awal: 'Kekhawatiran menghadapi masa transisi persalinan dan penerimaan keluarga besar.',
      hasil_konseling: 'Klien menunjukkan pemulihan ketenangan emosional yang signifikan. Memiliki rencana aksi dukungan keluarga yang konkret.',
      intervensi: 'Solution-Focused Brief Therapy (SFBT) dan Family Communication Scripting.',
      sesi_lanjutan: 'Tidak',
      alasan_keterangan: 'Klien menyatakan telah siap mandiri dan stabilitas emosional sangat prima.',
      sesi_ke: 2,
    },
  ];

  const laporanSesiKonseling: LaporanSesiKonseling[] = rawLaporan.map((r, idx) => {
    const id = `rwk-${8000 + idx}`;
    const item = { ...r, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  // 9. FORMULIR KLIEN (BOAS)
  const rawFormulir: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [
    {
      timestamp: '2026-10-15T08:30:00.000Z',
      input_timestamp: '2026-10-15T08:30:00.000Z',
      informed_consent: true,
      nama_lengkap: 'Anindya Putri',
      nama_panggilan: 'Anin',
      no_wa: '+6281298765431',
      email: 'anindya.putri@gmail.com',
      kelamin: 'P',
      tempat_tanggal_lahir: 'Bandung, 14 Mei 2002',
      usia: 24,
      status_perkawinan: 'Belum Menikah',
      status_mengandung: 'Pasca Melahirkan',
      alamat: 'Jl. Riau No. 45, Bandung',
      anak_keberapa: '1 dari 2 bersaudara',
      status_orang_tua: 'Lengkap Bersama',
      tinggal_dengan_siapa: 'Sendiri',
      agama: 'Kristen',
      suku_bangsa: 'Sunda',
      pendidikan_terakhir: 'S1',
      pekerjaan: 'Karyawan Swasta',
      nama_instansi: 'PT Media Kreasi',
      semester_kelas: '-',
      permintaan_atas_siapa: 'Sendiri',
      masalah_utama: 'Kecemasan akut pasca melahirkan, kebingungan merawat bayi, dan isolasi sosial.',
      terakhir_ke_psikolog_psikiater: 'Belum Pernah',
      history_psikolog_psikiater_lama: '-',
      tanda_masalah: 'Mudah menangis, detak jantung berdebar kencang, sulit tidur.',
      file_bukti_pembayaran: 'Bukti_Transfer_Anindya.pdf',
      source: 'GForm_Sync',
      client_category: 'client_external',
    },
    {
      timestamp: '2026-10-16T09:15:00.000Z',
      input_timestamp: '2026-10-16T09:15:00.000Z',
      informed_consent: true,
      nama_lengkap: 'Budi Santoso',
      nama_panggilan: 'Budi',
      no_wa: '+6281345678912',
      email: 'budi.santoso@yahoo.com',
      kelamin: 'L',
      tempat_tanggal_lahir: 'Jakarta, 08 Juli 1997',
      usia: 29,
      status_perkawinan: 'Menikah',
      status_mengandung: 'Tidak',
      alamat: 'Jl. Buah Batu No. 88, Bandung',
      anak_keberapa: '2 dari 3 bersaudara',
      status_orang_tua: 'Lengkap Bersama',
      tinggal_dengan_siapa: 'Pasangan',
      agama: 'Islam',
      suku_bangsa: 'Jawa',
      pendidikan_terakhir: 'S1',
      pekerjaan: 'Wiraswasta',
      nama_instansi: 'Santoso Logistik',
      semester_kelas: '-',
      permintaan_atas_siapa: 'Sendiri',
      masalah_utama: 'Tekanan psikologis dalam relasi pernikahan dan tekanan ekonomi.',
      terakhir_ke_psikolog_psikiater: '6 bulan lalu',
      history_psikolog_psikiater_lama: 'Konseling singkat di klinik umum',
      tanda_masalah: 'Mudah terpancing emosi, sering pusing dan tegang.',
      file_bukti_pembayaran: 'Bukti_Transfer_Budi.pdf',
      source: 'Manual_Input',
      client_category: 'client_external',
    },
  ];

  const formulirKlien: FormulirKlien[] = rawFormulir.map((f, idx) => {
    const id = `dft-${9000 + idx}`;
    const item = { ...f, id, created_at: now, updated_at: now };
    return { ...item, data_hash: computeRecordHash(item) };
  });

  return {
    dataPengasuh,
    dataBayi,
    jadwalPengasuh,
    penjadwalanKlien,
    foldersKlien,
    daftarKonselor,
    calonKonselor,
    laporanSesiKonseling,
    formulirKlien,
  };
}
