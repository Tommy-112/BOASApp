import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { PenjadwalanKlien, JadwalPengasuh } from '../types';

// Client ID from Google Cloud Console (BOASapp project)
const GOOGLE_CLIENT_ID =
  firebaseConfig.oAuthClientId ||
  '43541590470-sqmcf6jrjp6dlfdqku38igj8031cmjj2.apps.googleusercontent.com';

// Cache access token strictly in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let currentGoogleUser: User | null = null;

type AuthSuccessCallback = (user: User, token: string) => void;
type AuthFailureCallback = () => void;
const listeners = new Set<{ onAuthSuccess?: AuthSuccessCallback; onAuthFailure?: AuthFailureCallback }>();

const notifyAuthListeners = (user: User | null, token: string | null) => {
  listeners.forEach(({ onAuthSuccess, onAuthFailure }) => {
    if (user && token) {
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else {
      if (onAuthFailure) onAuthFailure();
    }
  });
};

// Dynamically load Google Identity Services script
const loadGsiScript = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
      return resolve();
    }
    if (typeof document === 'undefined') return resolve();

    const existing = document.getElementById('google-gsi-client') as HTMLScriptElement | null;
    if (existing) {
      if ((existing as any).dataset?.loaded === 'true') {
        return resolve();
      }
      if ((existing as any).dataset?.failed === 'true') {
        existing.remove();
      } else {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Gagal memuat layanan login Google.')),
          { once: true }
        );
        return;
      }
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => {
      script.dataset.failed = 'true';
      reject(new Error('Gagal memuat Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });
};

export const initGoogleCalendarAuth = (
  onAuthSuccess?: AuthSuccessCallback,
  onAuthFailure?: AuthFailureCallback
) => {
  const listener = { onAuthSuccess, onAuthFailure };
  listeners.add(listener);

  // If already authenticated in memory, notify immediately
  if (currentGoogleUser && cachedAccessToken) {
    if (onAuthSuccess) onAuthSuccess(currentGoogleUser, cachedAccessToken);
  }

  // Pre-load GSI script in background
  loadGsiScript().catch(() => {});

  return () => {
    listeners.delete(listener);
  };
};

export const signInWithGoogleCalendar = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  await loadGsiScript();

  if (typeof window === 'undefined' || !(window as any).google?.accounts?.oauth2) {
    throw new Error('Google Identity Services belum siap. Harap muat ulang halaman.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    try {
      const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/calendar.events email profile openid',
        callback: async (tokenResponse: any) => {
          if (settled) return;
          settled = true;

          if (tokenResponse.error) {
            if (tokenResponse.error === 'popup_closed' || tokenResponse.error === 'user_cancelled') {
              return resolve(null);
            }
            let friendlyMessage = 'Gagal memperoleh izin Google Calendar.';
            if (tokenResponse.error === 'access_denied') {
              friendlyMessage =
                'Akses Ditolak (Error 403): Email akun Google Anda belum terdaftar sebagai "Test User" di Google Cloud Console atau izin dibatalkan.';
            } else if (tokenResponse.error === 'popup_blocked_by_browser') {
              friendlyMessage = 'Jendela pop-up login Google diblokir oleh browser Anda. Harap izinkan pop-up untuk situs ini.';
            }
            const err = new Error(friendlyMessage);
            (err as any).originalError = tokenResponse;
            return reject(err);
          }

          const token = tokenResponse.access_token;
          cachedAccessToken = token;

          // Fetch user profile info
          try {
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${token}` },
            });
            const profile = userRes.ok ? await userRes.json() : {};
            const googleUser: User = {
              email: profile.email || null,
              displayName: profile.name || profile.email || 'Akun Google',
              photoURL: profile.picture || null,
              uid: profile.sub || `g-${Date.now()}`,
            } as unknown as User;

            currentGoogleUser = googleUser;
            notifyAuthListeners(googleUser, token);
            resolve({ user: googleUser, accessToken: token });
          } catch {
            const fallbackUser: User = {
              email: 'Akun Terhubung',
              displayName: 'Google Calendar User',
              photoURL: null,
              uid: `g-${Date.now()}`,
            } as unknown as User;

            currentGoogleUser = fallbackUser;
            notifyAuthListeners(fallbackUser, token);
            resolve({ user: fallbackUser, accessToken: token });
          }
        },
        error_callback: (err: any) => {
          if (settled) return;
          settled = true;

          // User manually closed the popup window — treat as clean cancellation
          if (err?.type === 'popup_closed') {
            return resolve(null);
          }
          if (err?.type === 'popup_failed_to_open') {
            return reject(
              new Error('Jendela pop-up login Google diblokir oleh browser. Harap izinkan pop-up dan coba lagi.')
            );
          }
          reject(new Error(err?.message || 'Gagal membuka jendela otorisasi Google.'));
        },
      });

      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err: any) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
};

export const getGoogleCalendarAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const getCurrentGoogleCalendarUser = (): User | null => {
  return currentGoogleUser;
};

export const signOutGoogleCalendar = async (): Promise<void> => {
  if (cachedAccessToken && typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
    try {
      (window as any).google.accounts.oauth2.revoke(cachedAccessToken, () => {});
    } catch {
      // Ignore revoke errors on expired tokens
    }
  }
  cachedAccessToken = null;
  currentGoogleUser = null;
  notifyAuthListeners(null, null);
};

let cachedFormsAccessToken: string | null = null;
let currentFormsGoogleUser: User | null = null;

export const getGoogleFormsAccessToken = (): string | null => cachedFormsAccessToken;
export const getCurrentGoogleFormsUser = (): User | null => currentFormsGoogleUser;

export const signInWithGoogleFormsAndSheets = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  await loadGsiScript();

  if (typeof window === 'undefined' || !(window as any).google?.accounts?.oauth2) {
    throw new Error('Google Identity Services belum siap. Harap muat ulang halaman.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    try {
      const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope:
          'https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/forms.responses.readonly https://www.googleapis.com/auth/forms.body.readonly email profile openid',
        callback: async (tokenResponse: any) => {
          if (settled) return;
          settled = true;

          if (tokenResponse.error) {
            if (tokenResponse.error === 'popup_closed' || tokenResponse.error === 'user_cancelled') {
              return resolve(null);
            }
            let friendlyMessage = 'Gagal memperoleh izin akses baca Google Forms/Sheets.';
            if (tokenResponse.error === 'access_denied') {
              friendlyMessage =
                'Akses Ditolak (Error 403): Email Google Anda belum diizinkan pada proyek Google Cloud Console atau izin dibatalkan.';
            } else if (tokenResponse.error === 'popup_blocked_by_browser') {
              friendlyMessage = 'Jendela pop-up login Google diblokir browser. Harap izinkan pop-up lalu coba kembali.';
            }
            return reject(new Error(friendlyMessage));
          }

          const token = tokenResponse.access_token;
          cachedFormsAccessToken = token;

          try {
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${token}` },
            });
            const profile = userRes.ok ? await userRes.json() : {};
            const googleUser: User = {
              email: profile.email || null,
              displayName: profile.name || profile.email || 'Akun Google',
              photoURL: profile.picture || null,
              uid: profile.sub || `gf-${Date.now()}`,
            } as unknown as User;
            currentFormsGoogleUser = googleUser;
            resolve({ user: googleUser, accessToken: token });
          } catch {
            const fallbackUser: User = {
              email: 'Akun Google Terhubung',
              displayName: 'Google Forms/Sheets User',
              photoURL: null,
              uid: `gf-${Date.now()}`,
            } as unknown as User;
            currentFormsGoogleUser = fallbackUser;
            resolve({ user: fallbackUser, accessToken: token });
          }
        },
        error_callback: (err: any) => {
          if (settled) return;
          settled = true;
          if (err?.type === 'popup_closed') return resolve(null);
          reject(new Error(err?.message || 'Gagal membuka jendela otorisasi Google.'));
        },
      });

      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err: any) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
};

export const signOutGoogleFormsAndSheets = async (): Promise<void> => {
  if (cachedFormsAccessToken && typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
    try {
      (window as any).google.accounts.oauth2.revoke(cachedFormsAccessToken, () => {});
    } catch {
      // ignore revoke errors
    }
  }
  cachedFormsAccessToken = null;
  currentFormsGoogleUser = null;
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
      `Klien: ${schedule.nama}`,
      `Konselor: ${schedule.pj_konselor || 'Belum Ditentukan'}`,
      `Status Triase: ${schedule.status_triase || '-'}`,
      `Metode: ${schedule.online_offline || 'Offline'} (${schedule.tempat_konseling || 'Ruang Konseling BOAS'})`,
      `Status Sesi: ${schedule.status_sesi || 'Menunggu Sesi'}`,
      schedule.catatan_jadwal ? `Catatan: ${schedule.catatan_jadwal}` : '',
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
      `Roster Shift Yayasan Rumah Tumbuh Harapan (RUTH) Bandung`,
      `Pengasuh: ${caregiverName}`,
      `Shift: ${shift.shift || '-'} (${startTime} - ${endTime})`,
      `Bayi Diasuh: ${babyList}`,
      `Status Kehadiran: ${shift.status || 'Hadir'}`,
      shift.catatan ? `Catatan: ${shift.catatan}` : '',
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