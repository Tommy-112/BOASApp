import jsPDF from 'jspdf';
import { LaporanSesiKonseling, FolderKlien, PenjadwalanKlien } from '../types';
import { formatDate } from './formatters';

export interface LogbookPdfExportOptions {
  folder: FolderKlien;
  logs: LaporanSesiKonseling[];
  client?: PenjadwalanKlien;
}

async function loadLogoImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

{/* Pembuatan PDF untuk logbook */}
export async function exportLogbookToPdf({
  folder,
  logs,
  client,
}: LogbookPdfExportOptions): Promise<void> {
  const boasImgElement = await loadLogoImage('/assets/boas-logo.jpeg');

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Sort logs by date / sesi_ke ascending
  const sortedLogs = [...logs].sort((a, b) => {
    if (a.sesi_ke && b.sesi_ke) return a.sesi_ke - b.sesi_ke;
    return new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime();
  });

  let currentY = margin;

  const checkPageBreak = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight - margin - 15) {
      doc.addPage();
      currentY = margin;
      drawHeaderSmall();
    }
  };

  const drawHeaderSmall = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(195, 154, 38); // Gold #C39A26
    doc.text('BOAS PEDULI GENERASI • REKAM MEDIS & LOGBOOK KONSELING', margin, currentY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`Folder: ${folder.nama_folder} | Klien: ${folder.nama_klien}`, pageWidth - margin, currentY, { align: 'right' });
    currentY += 4;
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.3);
    doc.line(margin, currentY, pageWidth - margin, currentY);
    currentY += 6;
  };

  // ==========================================
  // KOP SURAT
  // ==========================================
  // Header Background Accent
  doc.setFillColor(62, 15, 141); // #3E0F8D
  doc.rect(margin, currentY, contentWidth, 24, 'F');

  // Emblem box on left
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin + 3, currentY + 3, 18, 18, 2, 2, 'F');
  
  if (boasImgElement) {
    try {
      doc.addImage(boasImgElement, 'JPEG', margin + 3.5, currentY + 3.5, 17, 17);
    } catch {
      doc.setDrawColor(195, 154, 38);
      doc.setLineWidth(0.8);
      doc.circle(margin + 12, currentY + 12, 6);
      doc.line(margin + 12, currentY + 7, margin + 12, currentY + 17);
    }
  } else {
    doc.setDrawColor(195, 154, 38);
    doc.setLineWidth(0.8);
    doc.circle(margin + 12, currentY + 12, 6);
    doc.line(margin + 12, currentY + 7, margin + 12, currentY + 17);
  }

  // Institution title
  doc.setTextColor(228, 218, 114); // #E4DA72
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('YAYASAN BOAS PEDULI GENERASI', margin + 25, currentY + 9);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Konseling BOAS Peduli Generasi', margin + 25, currentY + 14);
  
  currentY += 30;

  // Document Title Banner
  doc.setFillColor(248, 245, 255);
  doc.setDrawColor(149, 100, 221);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, currentY, contentWidth, 14, 2, 2, 'FD');

  doc.setTextColor(62, 15, 141);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Laporan Sesi Konseling', margin + contentWidth / 2, currentY + 6, { align: 'center' });

  currentY += 18;

  // ==========================================
  // CLIENT DOSSIER & SUMMARY BOX (STRUCTURED TABULAR GRID)
  // ==========================================
  const dossierBoxHeight = 32;
  const headerRowHeight = 8;
  const bodyRowHeight = 8;
  const colMidX = margin + contentWidth / 2;

  // Main Card Container with subtle border & background
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(205, 209, 217);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, currentY, contentWidth, dossierBoxHeight, 2, 2, 'FD');

  // Top Header Banner for Folder Name & Document ID
  doc.setFillColor(246, 243, 252);
  doc.roundedRect(margin, currentY, contentWidth, headerRowHeight, 2, 2, 'F');
  doc.rect(margin, currentY + headerRowHeight - 2, contentWidth, 2, 'F');

  // Header bottom border line
  doc.setDrawColor(220, 212, 238);
  doc.setLineWidth(0.3);
  doc.line(margin, currentY + headerRowHeight, margin + contentWidth, currentY + headerRowHeight);

  // Header Left: Nama Berkas Folder
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(62, 15, 141);
  doc.text('NAMA KLIEN:', margin + 4, currentY + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 30, 30);
  const folderText = folder.nama_folder || `${folder.nama_klien}`;
  doc.text(folderText, margin + 42, currentY + 5.2, { maxWidth: contentWidth / 2 + 5 });

  // Header Right: ID Berkas
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text('ID BERKAS:', colMidX + 4, currentY + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(62, 15, 141);
  const berkasId = `BOAS-BK-${folder.id.substring(0, 8).toUpperCase()}`;
  doc.text(berkasId, colMidX + 24, currentY + 5.2);

  // Subtle Vertical Grid Divider between Left and Right columns
  doc.setDrawColor(230, 233, 239);
  doc.setLineWidth(0.3);
  doc.line(colMidX, currentY + headerRowHeight, colMidX, currentY + dossierBoxHeight);

  // Subtle Horizontal Grid Dividers between Body Rows
  doc.line(margin, currentY + headerRowHeight + bodyRowHeight, margin + contentWidth, currentY + headerRowHeight + bodyRowHeight);
  doc.line(margin, currentY + headerRowHeight + bodyRowHeight * 2, margin + contentWidth, currentY + headerRowHeight + bodyRowHeight * 2);

  // Column Alignment Coordinates (Guaranteed strict vertical alignment)
  const leftLabelX = margin + 4;
  const leftColonX = margin + 42;
  const leftValX = margin + 44;

  const rightLabelX = colMidX + 4;
  const rightColonX = colMidX + 37;
  const rightValX = colMidX + 39;

  // ROW 1
  const r1Y = currentY + headerRowHeight + 5.2;

  // R1 - Left: Nama Klien
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(70, 70, 70);
  doc.text('Nama Klien', leftLabelX, r1Y);
  doc.text(':', leftColonX, r1Y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(20, 20, 20);
  doc.text(folder.nama_klien, leftValX, r1Y, { maxWidth: colMidX - leftValX - 2 });

  // R1 - Right: Total Sesi Terlaksana
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(70, 70, 70);
  doc.text('Total Sesi Terlaksana', rightLabelX, r1Y);
  doc.text(':', rightColonX, r1Y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(62, 15, 141);
  doc.text(`${sortedLogs.length} Sesi Terdata`, rightValX, r1Y);

  // ROW 2
  const r2Y = currentY + headerRowHeight + bodyRowHeight + 5.2;

  // R2 - Left: Kategori Klien
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(70, 70, 70);
  doc.text('Kategori Klien', leftLabelX, r2Y);
  doc.text(':', leftColonX, r2Y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  doc.text(client?.tipe_klien || 'Klien External', leftValX, r2Y);

  // R2 - Right: Status Triase
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(70, 70, 70);
  doc.text('Status Triase', rightLabelX, r2Y);
  doc.text(':', rightColonX, r2Y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  doc.text(client?.status_triase || 'Normal', rightValX, r2Y);

  // ROW 3
  const r3Y = currentY + headerRowHeight + bodyRowHeight * 2 + 5.2;

  // R3 - Left: Konselor Penanggung Jawab
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(70, 70, 70);
  doc.text('Konselor P. Jawab', leftLabelX, r3Y);
  doc.text(':', leftColonX, r3Y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  const lastCounselor = sortedLogs.length > 0 ? sortedLogs[sortedLogs.length - 1].nama_konselor : 'Konselor BOAS';
  doc.text(lastCounselor, leftValX, r3Y, { maxWidth: colMidX - leftValX - 2 });

  // R3 - Right: Tanggal Terbit
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(70, 70, 70);
  doc.text('Tanggal Terbit', rightLabelX, r3Y);
  doc.text(':', rightColonX, r3Y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  doc.text(new Date().toLocaleDateString('id-ID', { dateStyle: 'long' }), rightValX, r3Y);

  currentY += dossierBoxHeight + 8;

  // ==========================================
  // SECTION TITLE: DAFTAR SESI KONSELING
  // ==========================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(62, 15, 141);
  doc.text('RINCIAN LOGBOOK SESI KONSELING', margin, currentY);
  currentY += 4;

  doc.setDrawColor(62, 15, 141);
  doc.setLineWidth(0.6);
  doc.line(margin, currentY, pageWidth - margin, currentY);
  currentY += 5;

  // ==========================================
  // ITERATE OVER ALL SESSIONS
  // ==========================================
  sortedLogs.forEach((log, index) => {
    const sessionNum = log.sesi_ke || index + 1;
    const isLast = index === sortedLogs.length - 1;

    // Estimate box height
    const keluhanLines = doc.splitTextToSize(log.keluhan_awal || '-', contentWidth - 36);
    const hasilLines = doc.splitTextToSize(log.hasil_konseling || '-', contentWidth - 36);
    const intervensiLines = log.intervensi ? doc.splitTextToSize(log.intervensi, contentWidth - 36) : [];
    const riwayatObatLines = log.riwayat_obat ? doc.splitTextToSize(log.riwayat_obat, contentWidth - 36) : [];
    const catatanLines = log.catatan ? doc.splitTextToSize(log.catatan, contentWidth - 36) : [];

    const totalLines =
      keluhanLines.length +
      hasilLines.length +
      (intervensiLines.length > 0 ? intervensiLines.length : 0) +
      (riwayatObatLines.length > 0 ? riwayatObatLines.length : 0) +
      (catatanLines.length > 0 ? catatanLines.length : 0);

    const boxHeight = 22 + totalLines * 3.8 + (isLast ? 6 : 0);

    checkPageBreak(boxHeight + 6);

    // Session Card Background
    doc.setFillColor(isLast ? 250 : 255, isLast ? 253 : 255, isLast ? 250 : 255);
    doc.setDrawColor(isLast ? 34 : 200, isLast ? 139 : 200, isLast ? 34 : 200);
    doc.setLineWidth(isLast ? 0.6 : 0.3);
    doc.roundedRect(margin, currentY, contentWidth, boxHeight, 1.5, 1.5, 'FD');

    // Header inside session card
    doc.setFillColor(isLast ? 235 : 243, isLast ? 247 : 240, isLast ? 235 : 255);
    doc.rect(margin, currentY, contentWidth, 7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(isLast ? 34 : 62, isLast ? 139 : 15, isLast ? 34 : 141);
    doc.text(
      `SESI KE-${sessionNum} • ${formatDate(log.tanggal)} (${log.jam_mulai} - ${log.jam_selesai} WIB)`,
      margin + 3,
      currentY + 4.8
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(70, 70, 70);
    doc.text(`Konselor: ${log.nama_konselor}`, pageWidth - margin - 3, currentY + 4.8, { align: 'right' });

    let itemY = currentY + 11;

    // Keluhan Awal
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(60, 60, 60);
    doc.text('Keluhan / Isu:', margin + 3, itemY);
    doc.setFont('helvetica', 'normal');
    doc.text(keluhanLines, margin + 34, itemY);
    itemY += keluhanLines.length * 3.6 + 1.5;

    // Hasil Konseling
    doc.setFont('helvetica', 'bold');
    doc.text('Hasil Konseling:', margin + 3, itemY);
    doc.setFont('helvetica', 'normal');
    doc.text(hasilLines, margin + 34, itemY);
    itemY += hasilLines.length * 3.6 + 1.5;

    // Intervensi (if present)
    if (intervensiLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('Intervensi Klinis:', margin + 3, itemY);
      doc.setFont('helvetica', 'normal');
      doc.text(intervensiLines, margin + 34, itemY);
      itemY += intervensiLines.length * 3.6 + 1.5;
    }

    // Riwayat Obat (if present)
    if (riwayatObatLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('Riwayat Obat:', margin + 3, itemY);
      doc.setFont('helvetica', 'normal');
      doc.text(riwayatObatLines, margin + 34, itemY);
      itemY += riwayatObatLines.length * 3.6 + 1.5;
    }

    // Catatan / Rekomendasi (if present)
    if (catatanLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('Catatan & Rekomendasi:', margin + 3, itemY);
      doc.setFont('helvetica', 'normal');
      doc.text(catatanLines, margin + 34, itemY);
      itemY += catatanLines.length * 3.6 + 1.5;
    }

    // Sesi Lanjutan status badge
    doc.setFont('helvetica', 'bold');
    doc.text('Status Lanjutan:', margin + 3, itemY);
    doc.setFont('helvetica', 'bold');
    if (isLast || log.sesi_lanjutan === 'Tidak') {
      doc.setTextColor(34, 139, 34);
      doc.text('Tidak Perlu Sesi Lanjutan (Sesi Selesai / Terminasi Akhir)', margin + 34, itemY);
    } else {
      doc.setTextColor(195, 120, 20);
      doc.text(`Perlu Sesi Lanjutan (${log.alasan_keterangan || 'Sesi evaluasi bertahap'})`, margin + 34, itemY);
    }

    currentY += boxHeight + 4;
  });

  // ==========================================
  // SIGN-OFF & VERIFICATION BLOCK
  // ==========================================
  checkPageBreak(42);

  currentY += 4;
  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.4);
  doc.line(margin, currentY, pageWidth - margin, currentY);
  currentY += 6;

  // Left sign column: Verification & Security Statement (Only 3 statements, item 4 hash removed)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(62, 15, 141);
  doc.text('Keterangan Keabsahan Dokumen:', margin, currentY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text('1. Dokumen ini adalah rekam resmi konseling Yayasan BOAS Peduli Generasi.', margin, currentY + 5);
  doc.text('2. Kerahasiaan data dilindungi di bawah kode etik psikologi & konseling.', margin, currentY + 9.5);
  doc.text('3. Telah mencapai status terminasi selesai dengan catatan akhir lengkap.', margin, currentY + 14);

  // Right sign column: Counselor Signature & Date (aligned far right for formal document print)
  const signRightX = pageWidth - margin - 58;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  doc.text(`Bandung, ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}`, signRightX, currentY);
  doc.text('Konselor Penanggung Jawab,', signRightX, currentY + 4.5);

  // Blank space provided here for physical wet signature (tanda tangan basah) when printed out

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(20, 20, 20);
  const leadCounselor = sortedLogs.length > 0 ? sortedLogs[sortedLogs.length - 1].nama_konselor : 'Konselor BOAS';
  doc.text(leadCounselor, signRightX, currentY + 25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text('Konselor Yayasan BOAS', signRightX, currentY + 29);

  // Page numbering in footer on all pages
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(150, 150, 150);
    doc.text(
      `Halaman ${i} dari ${pageCount} • Berkas Konseling: ${folder.nama_klien}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  // Trigger download
  const sanitizedClientName = folder.nama_klien.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Catatan_Konseling_${sanitizedClientName}_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
}
