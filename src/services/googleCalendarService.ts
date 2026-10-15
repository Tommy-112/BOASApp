import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { PenjadwalanKlien, JadwalPengasuh } from '../types';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
// Request Google Calendar events scope
provider.addScope('https://www.googleapis.com/auth/calendar.events');
// Prompt user to select account or consent
provider.setCustomParameters({
  prompt: 'select_account consent',
});

// Flag to indicate if sign-in is in progress
let isSigningIn = false;
// Cache access token in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let currentGoogleUser: User | null = null;

export const initGoogleCalendarAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    currentGoogleUser = user;
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      currentGoogleUser = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const signInWithGoogleCalendar = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal memperoleh token akses Google Calendar.');
    }

    cachedAccessToken = credential.accessToken;
    currentGoogleUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error('Google Calendar sign-in error:', error);
    let friendlyMessage = error.message || 'Gagal menghubungkan Google Calendar.';
    
    if (error.code === 'auth/popup-closed-by-user') {
      friendlyMessage = 'Jendela login Google ditutup sebelum proses otorisasi selesai. Silakan coba kembali dan selesaikan izin di jendela pop-up.';
    } else if (error.code === 'auth/popup-blocked') {
      friendlyMessage = 'Jendela pop-up login Google diblokir oleh browser Anda. Harap izinkan pop-up pada peramban/browser untuk melanjutkan.';
    } else if (error.code === 'auth/unauthorized-domain') {
      friendlyMessage = 'Domain aplikasi belum terdaftar di daftar "Authorized Domains" Firebase Authentication Console.';
    } else if (
      error.code === 'auth/access-denied' ||
      String(error.message).toLowerCase().includes('access_denied') ||
      String(error.message).toLowerCase().includes('403') ||
      String(error.message).toLowerCase().includes('restricted') ||
      String(error.message).toLowerCase().includes('not verified')
    ) {
      friendlyMessage =
        'Akses Ditolak Google (Error 403 / Akun Pribadi): Akun Google pribadi Anda belum terdaftar sebagai "Test User" di Google Cloud Console. Karena aplikasi ini menggunakan izin kalender (Google Calendar API) dalam mode pengujian (Testing), Google mewajibkan email Anda ditambahkan ke daftar "Test Users" pada menu OAuth Consent Screen di Google Cloud Console.';
    }
    
    const enhancedError = new Error(friendlyMessage);
    (enhancedError as any).originalError = error;
    (enhancedError as any).isTestUserIssue = 
      error.code === 'auth/access-denied' ||
      String(error.message).toLowerCase().includes('access_denied') ||
      String(error.message).toLowerCase().includes('403');
    throw enhancedError;
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleCalendarAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const getCurrentGoogleCalendarUser = (): User | null => {
  return currentGoogleUser;
};

export const signOutGoogleCalendar = async (): Promise<void> => {
  await signOut(auth);
  cachedAccessToken = null;
  currentGoogleUser = null;
};

export interface CalendarEventPayload {
  summary: string;
  description: string;
  location?: string;
  start: {
    dateTime: string;
    timeZone: string;
  };
  end: {
    dateTime: string;
    timeZone: string;
  };
  attendees?: { email: string }[];
  reminders?: {
    useDefault: boolean;
    overrides?: { method: 'popup' | 'email'; minutes: number }[];
  };
}

// Convert date string YYYY-MM-DD and time HH:MM to ISO string in Asia/Jakarta (UTC+7)
const formatDateTimeWithZone = (dateStr: string, timeStr: string): string => {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = (timeStr || '09:00').split(':').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  // Format as YYYY-MM-DDTHH:mm:ss+07:00
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour || 0)}:${pad(minute || 0)}:00+07:00`;
};

// Create an event in primary Google Calendar
export const createGoogleCalendarEvent = async (
  eventData: CalendarEventPayload
): Promise<{ success: boolean; eventId?: string; htmlLink?: string; error?: string }> => {
  const token = await getGoogleCalendarAccessToken();
  if (!token) {
    return {
      success: false,
      error: 'Belum terhubung ke Google Calendar. Silakan hubungkan akun Google terlebih dahulu.',
    };
  }

  try {
    const response = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventData),
      }
    );

    if (!response.ok) {
      const errorJson = await response.json().catch(() => ({}));
      throw new Error(
        errorJson.error?.message || `Gagal membuat event (Status: ${response.status})`
      );
    }

    const data = await response.json();
    return {
      success: true,
      eventId: data.id,
      htmlLink: data.htmlLink,
    };
  } catch (error: any) {
    console.error('Error creating Google Calendar event:', error);
    return {
      success: false,
      error: error.message || 'Gagal menyinkronkan event ke Google Calendar.',
    };
  }
};

// Sync BOAS Counseling Session to Google Calendar
export const syncBoasScheduleToGoogle = async (
  schedule: PenjadwalanKlien
): Promise<{ success: boolean; htmlLink?: string; error?: string }> => {
  const dateStr = schedule.tanggal_jadwal || schedule.tgl_masuk;
  if (!dateStr) {
    return { success: false, error: 'Tanggal jadwal tidak valid.' };
  }

  const [startTime, endTime] = (schedule.jam_sesi || '00:00 - 00:00')
    .split('-')
    .map((s) => s.trim());

  const startIso = formatDateTimeWithZone(dateStr, startTime || '00:00');
  const endIso = formatDateTimeWithZone(dateStr, endTime || '00:00');

  const attendees: { email: string }[] = [];
  if (schedule.email && schedule.email.includes('@')) {
    attendees.push({ email: schedule.email.trim() });
  }

  const payload: CalendarEventPayload = {
    summary: `[Konseling BOAS] ${schedule.nama} (${schedule.status_triase || 'Triase'})`,
    description: [
      `Sesi Konseling Yayasan BOAS Peduli Generasi`,
      `👤 Klien: ${schedule.nama}`,
      `🧑‍⚕️ Konselor: ${schedule.pj_konselor || 'Belum Ditentukan'}`,
      `🏷️ Status Triase: ${schedule.status_triase || '-'}`,
      `📍 Metode: ${schedule.online_offline || 'Offline'} (${schedule.tempat_konseling || 'Ruang Konseling BOAS'})`,
      `📋 Status Sesi: ${schedule.status_sesi || 'Menunggu Sesi'}`,
      schedule.catatan_jadwal ? `📝 Catatan: ${schedule.catatan_jadwal}` : '',
      `\nSinkronisasi otomatis dari Aplikasi BOAS & RUTH`,
    ]
      .filter(Boolean)
      .join('\n'),
    location: schedule.tempat_konseling || (schedule.online_offline === 'Online' ? 'Google Meet / Online' : 'Kantor BOAS'),
    start: {
      dateTime: startIso,
      timeZone: 'Asia/Jakarta',
    },
    end: {
      dateTime: endIso,
      timeZone: 'Asia/Jakarta',
    },
    attendees: attendees.length > 0 ? attendees : undefined,
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 30 },
        { method: 'popup', minutes: 120 },
      ],
    },
  };

  return createGoogleCalendarEvent(payload);
};

// Sync RUTH Caregiver Shift to Google Calendar
export const syncRuthShiftToGoogle = async (
  shift: JadwalPengasuh
): Promise<{ success: boolean; htmlLink?: string; error?: string }> => {
  const dateStr = shift.tanggal;
  if (!dateStr) {
    return { success: false, error: 'Tanggal shift tidak valid.' };
  }

  let startTime = '07:00';
  let endTime = '15:00';
  const timeRange = shift.shift_jam_manual || shift.jam_shift || '';
  if (timeRange.includes('-')) {
    const parts = timeRange.split('-').map((s) => s.trim());
    if (parts[0]) startTime = parts[0];
    if (parts[1]) endTime = parts[1];
  }

  const startIso = formatDateTimeWithZone(dateStr, startTime);
  const endIso = formatDateTimeWithZone(dateStr, endTime);

  const caregiverName = shift.nama_pengasuh || shift.pengasuh || 'Pengasuh RUTH';
  const babyList = [shift.bayi_1, shift.bayi_2, shift.bayi_3].filter(Boolean).join(', ') || '-';

  const payload: CalendarEventPayload = {
    summary: `[Shift RUTH] ${caregiverName} - ${shift.shift || 'Shift'} (${startTime} - ${endTime})`,
    description: [
      `🏠 Roster Shift Yayasan Rumah Tumbuh Harapan (RUTH) Bandung`,
      `👩‍🍼 Pengasuh: ${caregiverName}`,
      `⏰ Shift: ${shift.shift || '-'} (${startTime} - ${endTime})`,
      `👶 Bayi Diasuh: ${babyList}`,
      `📌 Status Kehadiran: ${shift.status || 'Hadir'}`,
      shift.catatan ? `📝 Catatan: ${shift.catatan}` : '',
      `\nSinkronisasi otomatis dari Aplikasi BOAS & RUTH (Jadwal Pengasuhan 24 Jam)`,
    ]
      .filter(Boolean)
      .join('\n'),
    location: 'Yayasan RUTH Bandung',
    start: {
      dateTime: startIso,
      timeZone: 'Asia/Jakarta',
    },
    end: {
      dateTime: endIso,
      timeZone: 'Asia/Jakarta',
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 60 },
      ],
    },
  };

  return createGoogleCalendarEvent(payload);
};
