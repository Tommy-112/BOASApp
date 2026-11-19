import { JadwalPengasuh, DataPengasuh } from '../types';

/**
 * Parses a time range string like "00:00 - 09:00" or "20:00 - 24:00" into [startMin, endMin] within [0, 1440].
 */
export function parseTimeRangeToMinutes(rangeStr?: string): [number, number] {
  if (!rangeStr || typeof rangeStr !== 'string') {
    return [0, 540]; // Default 00:00 - 09:00
  }

  const match = rangeStr.match(/(\d{1,2})[:.](\d{2})\s*[-–—s/d]+\s*(\d{1,2})[:.](\d{2})/i);
  if (!match) {
    return [0, 540];
  }

  const h1 = Math.min(24, Math.max(0, parseInt(match[1], 10)));
  const m1 = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  const h2 = Math.min(24, Math.max(0, parseInt(match[3], 10)));
  const m2 = Math.min(59, Math.max(0, parseInt(match[4], 10)));

  const startMin = Math.min(1440, h1 * 60 + m1);
  let endMin = Math.min(1440, h2 * 60 + m2);

  // Handle "20:00 - 00:00" as end of day 24:00
  if (endMin === 0 && h2 === 0 && m2 === 0 && startMin > 0) {
    endMin = 1440;
  }

  if (endMin <= startMin) {
    endMin = 1440;
  }

  return [startMin, endMin];
}

/**
 * Formats minutes from midnight (0..1440) into "HH:MM" (with 1440 -> "24:00").
 */
export function formatMinutesToHHMM(mins: number): string {
  if (mins >= 1440) return '24:00';
  if (mins <= 0) return '00:00';
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Checks if two time range strings overlap.
 */
export function doTimeRangesOverlap(rangeA?: string, rangeB?: string): boolean {
  const [s1, e1] = parseTimeRangeToMinutes(rangeA);
  const [s2, e2] = parseTimeRangeToMinutes(rangeB);
  return Math.max(s1, s2) < Math.min(e1, e2);
}

/**
 * Calculates the duration in hours of a shift time string (e.g. "00:00 - 09:00" -> 9, "20:00 - 24:00" -> 4),
 * or returns the manual override hours if explicitly set.
 */
export function calculateShiftDurationHours(rangeStr?: string, manualOverrideHours?: number): number {
  if (
    manualOverrideHours !== undefined &&
    manualOverrideHours !== null &&
    !isNaN(Number(manualOverrideHours)) &&
    Number(manualOverrideHours) > 0
  ) {
    return Number(Number(manualOverrideHours).toFixed(1));
  }
  const [startMin, endMin] = parseTimeRangeToMinutes(rangeStr);
  const hours = Math.max(0, (endMin - startMin) / 60);
  return Number(hours.toFixed(1));
}

export interface PengasuhHoursSummary {
  scheduledHours: number;
  completedHours: number;
  upcomingHours: number;
  manualHours: number;
  totalHours: number;
  shiftsCount: number;
  babiesCared: string[];
}

/**
 * Computes total hours a pengasuh has taken care of babies, combining automatic data fetched
 * from their scheduled shifts (JadwalPengasuh) and any manually inputted hours (jam_manual).
 */
export function computePengasuhHoursSummary(
  pengasuh: Pick<DataPengasuh, 'nama' | 'jam_manual' | 'total_jam_asuh'>,
  allSchedules: JadwalPengasuh[]
): PengasuhHoursSummary {
  const targetName = (pengasuh?.nama || '').trim().toLowerCase();
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const activeShifts = (allSchedules || []).filter((s) => {
    const sName = (s.nama_pengasuh || s.pengasuh || '').trim().toLowerCase();
    if (!targetName || sName !== targetName) return false;
    const st = (s.status || 'Hadir').toLowerCase();
    // Count shifts that are Hadir or Tukar Shift (exclude Izin / Cuti)
    return st !== 'izin' && st !== 'cuti';
  });

  let scheduledHours = 0;
  let completedHours = 0;
  let upcomingHours = 0;
  const babiesSet = new Set<string>();

  for (const s of activeShifts) {
    const rangeStr = s.shift_jam_manual || s.jam_shift || s.shift || '00:00 - 09:00';
    const hrs = calculateShiftDurationHours(rangeStr, s.durasi_jam);
    scheduledHours += hrs;

    if (s.tanggal && s.tanggal <= todayStr) {
      completedHours += hrs;
    } else {
      upcomingHours += hrs;
    }

    if (s.bayi_1?.trim()) babiesSet.add(s.bayi_1.trim());
    if (s.bayi_2?.trim()) babiesSet.add(s.bayi_2.trim());
    if (s.bayi_3?.trim()) babiesSet.add(s.bayi_3.trim());
  }

  scheduledHours = Number(scheduledHours.toFixed(1));
  completedHours = Number(completedHours.toFixed(1));
  upcomingHours = Number(upcomingHours.toFixed(1));

  const manualHours = Number((Number(pengasuh?.jam_manual || 0)).toFixed(1));
  const totalHours = Math.max(0, Number((scheduledHours + manualHours).toFixed(1)));

  return {
    scheduledHours,
    completedHours,
    upcomingHours,
    manualHours,
    totalHours,
    shiftsCount: activeShifts.length,
    babiesCared: Array.from(babiesSet),
  };
}

export interface Baby24HourCoverageResult {
  isFullyCovered24h: boolean;
  uncoveredRanges: string[];
  coveredRanges: string[];
  coveredHours: number;
  uncoveredHours: number;
  hasAnyShift: boolean;
}

/**
 * Evaluates whether a baby is covered for the entire 24 hours (00:00 - 24:00) on a single day,
 * and returns the exact uncovered hour ranges (e.g. ["00:00 - 09:00", "12:00 - 17:00"]).
 */
export function computeBaby24HourCoverage(
  babyName: string,
  dayShifts: JadwalPengasuh[]
): Baby24HourCoverageResult {
  const targetName = (babyName || '').trim().toLowerCase();
  if (!targetName) {
    return {
      isFullyCovered24h: false,
      uncoveredRanges: ['00:00 - 24:00'],
      coveredRanges: [],
      coveredHours: 0,
      uncoveredHours: 24,
      hasAnyShift: false,
    };
  }

  const matchingShifts = (dayShifts || []).filter((s) => {
    const b1 = (s.bayi_1 || '').trim().toLowerCase();
    const b2 = (s.bayi_2 || '').trim().toLowerCase();
    const b3 = (s.bayi_3 || '').trim().toLowerCase();
    return b1 === targetName || b2 === targetName || b3 === targetName;
  });

  if (matchingShifts.length === 0) {
    return {
      isFullyCovered24h: false,
      uncoveredRanges: ['00:00 - 24:00'],
      coveredRanges: [],
      coveredHours: 0,
      uncoveredHours: 24,
      hasAnyShift: false,
    };
  }

  const rawIntervals: [number, number][] = matchingShifts.map((s) =>
    parseTimeRangeToMinutes(s.shift_jam_manual || s.jam_shift || s.shift || '00:00 - 09:00')
  );

  // Sort by start time ascending, then end time ascending
  rawIntervals.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));

  // Merge overlapping or contiguous intervals
  const merged: [number, number][] = [];
  for (const interval of rawIntervals) {
    if (merged.length === 0) {
      merged.push([interval[0], interval[1]]);
    } else {
      const last = merged[merged.length - 1];
      if (interval[0] <= last[1]) {
        last[1] = Math.max(last[1], interval[1]);
      } else {
        merged.push([interval[0], interval[1]]);
      }
    }
  }

  // Find uncovered gaps across [0, 1440]
  const uncoveredIntervals: [number, number][] = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) {
      uncoveredIntervals.push([cursor, s]);
    }
    cursor = Math.max(cursor, e);
  }
  if (cursor < 1440) {
    uncoveredIntervals.push([cursor, 1440]);
  }

  const uncoveredRanges = uncoveredIntervals.map(
    ([s, e]) => `${formatMinutesToHHMM(s)} - ${formatMinutesToHHMM(e)}`
  );
  const coveredRanges = merged.map(
    ([s, e]) => `${formatMinutesToHHMM(s)} - ${formatMinutesToHHMM(e)}`
  );

  const coveredMinutes = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
  const uncoveredMinutes = Math.max(0, 1440 - coveredMinutes);

  return {
    isFullyCovered24h: uncoveredIntervals.length === 0,
    uncoveredRanges,
    coveredRanges,
    coveredHours: Number((coveredMinutes / 60).toFixed(1)),
    uncoveredHours: Number((uncoveredMinutes / 60).toFixed(1)),
    hasAnyShift: true,
  };
}

/**
 * Returns the Monday to Sunday week range [mondayStr, sundayStr] and the 7 date strings for a given date.
 */
export function getMondaySundayWeek(dateStr: string): {
  mondayStr: string;
  sundayStr: string;
  weekDates: { dateStr: string; dayName: string }[];
} {
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const safeDateStr = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : new Date().toISOString().split('T')[0];
  const parts = safeDateStr.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const day = d.getDay(); // 0 is Sunday, 1 is Monday...
  const diffToMonday = day === 0 ? -6 : 1 - day;

  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);

  const weekDates: { dateStr: string; dayName: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const dStr = `${y}-${m}-${dd}`;
    weekDates.push({
      dateStr: dStr,
      dayName: dayNames[cur.getDay()],
    });
  }

  return {
    mondayStr: weekDates[0].dateStr,
    sundayStr: weekDates[6].dateStr,
    weekDates,
  };
}

export type CaregiverShiftTrackerLevel = 'green' | 'yellow' | 'red';

export interface CaregiverWeeklyWorkDaysResult {
  caregiverName: string;
  targetDate: string;
  weekStartStr: string;
  weekEndStr: string;
  weekDates: { dateStr: string; dayName: string }[];
  workDates: string[]; // unique date strings in this week where caregiver works
  workDaysCount: number; // distinct working days in the week
  trackerLevel: CaregiverShiftTrackerLevel; // 'green' (<=5 days), 'yellow' (6 days), 'red' (7 days)
  statusLabel: string; // e.g. "Normal (≤ 5 Hari)", "Ekstra (6 Hari)", "Penuh (7 Hari)"
  maxAllowedDays: number; // 7 days in a week
  standardQuotaDays: number; // 5 days standard guidance
  remainingDays: number; // days remaining in the 7-day week
  isMaxDaysReached: boolean; // workDaysCount >= 7 (all 7 days occupied)
  offDates: { dateStr: string; dayName: string }[]; // dates where caregiver does NOT work
  offDaysCount: number;
  canScheduleOnTargetDate: boolean; // Always true: counter instead of limiter so pengasuh can clock in 6 or 7 days
  validationReason?: string;
}

/**
 * Computes work days per week for a caregiver as an active counter / tracker:
 * - Green: <= 5 days
 * - Yellow: 6 days (some pengasuh want to clock in 6 days)
 * - Red: 7 days (all 7 days worked)
 * Non-blocking: does not forbid scheduling.
 */
export function computeCaregiverWeeklyWorkDays(
  caregiverName: string,
  targetDate: string,
  allShifts: JadwalPengasuh[],
  excludeShiftId?: string
): CaregiverWeeklyWorkDaysResult {
  const { mondayStr, sundayStr, weekDates } = getMondaySundayWeek(targetDate);
  const normName = (caregiverName || '').trim().toLowerCase();

  // Find all shifts of this caregiver in the target week
  const weekShifts = (allShifts || []).filter((s) => {
    if (excludeShiftId && s.id === excludeShiftId) return false;
    const sName = (s.nama_pengasuh || s.pengasuh || '').trim().toLowerCase();
    if (sName !== normName) return false;
    if (!s.tanggal || s.tanggal < mondayStr || s.tanggal > sundayStr) return false;
    const st = (s.status || 'Hadir').trim().toLowerCase();
    // Exclude Izin / Cuti as active work days
    return st !== 'cuti' && st !== 'izin';
  });

  const workDatesSet = new Set<string>();
  weekShifts.forEach((s) => {
    if (s.tanggal) workDatesSet.add(s.tanggal);
  });

  const workDates = Array.from(workDatesSet).sort();
  const workDaysCount = workDates.length;
  const standardQuotaDays = 5;
  const maxAllowedDays = 7;
  const remainingDays = Math.max(0, maxAllowedDays - workDaysCount);
  const isMaxDaysReached = workDaysCount >= maxAllowedDays;

  const offDates = weekDates.filter((d) => !workDatesSet.has(d.dateStr));
  const offDaysCount = offDates.length;

  // Counter color logic:
  // Green: <= 5 days
  // Yellow: 6 days
  // Red: 7 days
  let trackerLevel: CaregiverShiftTrackerLevel = 'green';
  let statusLabel = `${workDaysCount} Hari (Hijau - Normal)`;
  let validationReason: string | undefined = undefined;

  if (workDaysCount >= 7) {
    trackerLevel = 'red';
    statusLabel = '7/7 Hari (Merah - Penuh)';
    validationReason = `Pengasuh ${caregiverName} telah bertugas penuh 7 hari minggu ini tanpa hari libur (Status: Merah). Harap perhatikan kesehatan dan pemulihan pengasuh.`;
  } else if (workDaysCount === 6) {
    trackerLevel = 'yellow';
    statusLabel = '6/7 Hari (Kuning - Shift Tambahan)';
    validationReason = `Pengasuh ${caregiverName} telah dijadwalkan 6 hari kerja minggu ini (Status: Kuning). Pengasuh tetap diizinkan bertugas atas persetujuan.`;
  } else {
    trackerLevel = 'green';
    statusLabel = `${workDaysCount} Hari (Hijau - Aman)`;
  }

  // Counter instead of limiter: always allow scheduling
  const canScheduleOnTargetDate = true;

  return {
    caregiverName,
    targetDate,
    weekStartStr: mondayStr,
    weekEndStr: sundayStr,
    weekDates,
    workDates,
    workDaysCount,
    trackerLevel,
    statusLabel,
    maxAllowedDays,
    standardQuotaDays,
    remainingDays,
    isMaxDaysReached,
    offDates,
    offDaysCount,
    canScheduleOnTargetDate,
    validationReason,
  };
}

export const RUTH_SCHEDULE_RETENTION_MONTHS = 1;
export const RUTH_RETENTION_WARNING_DAYS = 7;

function formatLocalDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseISODateLocal(dateStr: string): Date | null {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Adds or subtracts calendar months while clamping end-of-month overflow
 * (e.g. 2026-03-31 minus 1 month -> 2026-02-28).
 */
export function addCalendarMonthsToDateStr(dateStr: string, months: number): string {
  const base = parseISODateLocal(dateStr);
  if (!base) return dateStr;
  const targetDay = base.getDate();
  const targetMonthIndex = base.getMonth() + months;
  const result = new Date(base.getFullYear(), targetMonthIndex, 1);
  const maxDayInTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(targetDay, maxDayInTargetMonth));
  return formatLocalDateISO(result);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const base = parseISODateLocal(dateStr);
  if (!base) return dateStr;
  base.setDate(base.getDate() + days);
  return formatLocalDateISO(base);
}

/**
 * Computes the cutoff YYYY-MM-DD date string for RUTH schedule auto-deletion.
 * Schedules with `tanggal <= cutoffDate` have been outdated for >= 1 month.
 */
export function getOneMonthCutoffDateStr(referenceDate: Date = new Date()): string {
  return addCalendarMonthsToDateStr(formatLocalDateISO(referenceDate), -RUTH_SCHEDULE_RETENTION_MONTHS);
}

/**
 * Returns the date YYYY-MM-DD when a schedule on `scheduleDateStr` becomes 1 month outdated
 * and eligible for automatic database deletion.
 */
export function getRuthScheduleDeletionDateStr(scheduleDateStr: string): string {
  return addCalendarMonthsToDateStr(scheduleDateStr, RUTH_SCHEDULE_RETENTION_MONTHS);
}

export interface ExpiringRuthWeekSummary {
  weekStartStr: string;
  weekEndStr: string;
  earliestShiftDateStr: string;
  latestShiftDateStr: string;
  firstDeletionDateStr: string;
  lastDeletionDateStr: string;
  daysUntilDeletion: number;
  expiringShiftsCount: number;
  shifts: JadwalPengasuh[];
}

/**
 * Identifies Monday-Sunday schedule weeks that have shifts scheduled for automatic deletion
 * within the next `warningWindowDays` (default 7 days) so admins can download them beforehand.
 */
export function getExpiringRuthScheduleWeeks(
  schedules: JadwalPengasuh[],
  referenceDate: Date = new Date(),
  warningWindowDays: number = RUTH_RETENTION_WARNING_DAYS
): ExpiringRuthWeekSummary[] {
  const todayStr = formatLocalDateISO(referenceDate);
  const cutoffDateStr = getOneMonthCutoffDateStr(referenceDate);
  const warningThresholdDateStr = addDaysToDateStr(cutoffDateStr, warningWindowDays);

  const todayObj = parseISODateLocal(todayStr) || new Date();

  const validSchedules = (schedules || []).filter(
    (s) => Boolean(s?.tanggal) && /^\d{4}-\d{2}-\d{2}/.test(String(s.tanggal))
  );

  // Group all schedules into Monday-Sunday weeks
  const weeksMap = new Map<string, { weekStartStr: string; weekEndStr: string; shifts: JadwalPengasuh[] }>();

  for (const shift of validSchedules) {
    const cleanDate = String(shift.tanggal).slice(0, 10);
    const { mondayStr, sundayStr } = getMondaySundayWeek(cleanDate);
    let bucket = weeksMap.get(mondayStr);
    if (!bucket) {
      bucket = { weekStartStr: mondayStr, weekEndStr: sundayStr, shifts: [] };
      weeksMap.set(mondayStr, bucket);
    }
    bucket.shifts.push({ ...shift, tanggal: cleanDate });
  }

  const expiringWeeks: ExpiringRuthWeekSummary[] = [];

  for (const bucket of weeksMap.values()) {
    const expiringInWeek = bucket.shifts.filter((s) => s.tanggal <= warningThresholdDateStr);
    if (expiringInWeek.length === 0) continue;

    const sortedWeekShifts = [...bucket.shifts].sort((a, b) => {
      const dateCmp = a.tanggal.localeCompare(b.tanggal);
      if (dateCmp !== 0) return dateCmp;
      const tA = a.shift_jam_manual || a.jam_shift || a.shift || '';
      const tB = b.shift_jam_manual || b.jam_shift || b.shift || '';
      return tA.localeCompare(tB);
    });

    const earliestShiftDateStr = sortedWeekShifts[0].tanggal;
    const latestShiftDateStr = sortedWeekShifts[sortedWeekShifts.length - 1].tanggal;
    const firstDeletionDateStr = getRuthScheduleDeletionDateStr(earliestShiftDateStr);
    const lastDeletionDateStr = getRuthScheduleDeletionDateStr(latestShiftDateStr);

    const deletionDateObj = parseISODateLocal(firstDeletionDateStr);
    const diffDays = deletionDateObj
      ? Math.max(0, Math.ceil((deletionDateObj.getTime() - todayObj.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    expiringWeeks.push({
      weekStartStr: bucket.weekStartStr,
      weekEndStr: bucket.weekEndStr,
      earliestShiftDateStr,
      latestShiftDateStr,
      firstDeletionDateStr,
      lastDeletionDateStr,
      daysUntilDeletion: diffDays,
      expiringShiftsCount: expiringInWeek.length,
      shifts: sortedWeekShifts,
    });
  }

  return expiringWeeks.sort((a, b) => a.weekStartStr.localeCompare(b.weekStartStr));
}
