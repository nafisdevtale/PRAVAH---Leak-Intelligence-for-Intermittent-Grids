/**
 * Centralized Date, Time & Schedule Formatting Utilities for PRAVAH.
 *
 * Design principles:
 *   1. Simulation ISO timestamps (e.g. "2027-01-18T08:20:00") are parsed directly
 *      from their calendar/clock components in UTC so the user's browser timezone
 *      never shifts morning supply cycles or day numbers.
 *   2. All operator-facing clock displays use consistent 12-hour "h:mm AM/PM"
 *      citation with proper AM/PM casing and en-dash ranges ("5:30 AM – 9:30 AM").
 *   3. Live operator console clocks format local wall-clock time cleanly with
 *      seconds, weekday, month, day, year, and short timezone label.
 */

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export interface SimulationDateInfo {
  isoDate: string
  weekdayShort: string
  monthDay: string
  fullDate: string
  compactLabel: string
}

/**
 * Formats 24-hour hour & minute into crisp 12-hour "h:mm AM/PM".
 */
export function formatHourMinute12h(hour24: number, minute: number): string {
  const hNorm = ((Math.floor(hour24) % 24) + 24) % 24
  const mNorm = ((Math.floor(minute) % 60) + 60) % 60
  const period = hNorm >= 12 ? 'PM' : 'AM'
  const h12 = hNorm % 12 === 0 ? 12 : hNorm % 12
  return `${h12}:${String(mNorm).padStart(2, '0')} ${period}`
}

/**
 * Parses either a full ISO timestamp ("2027-01-18T08:20:00") or bare "HH:MM"
 * and returns standardized 12-hour "h:mm AM/PM" (e.g. "8:20 AM").
 */
export function formatClock12h(isoOrTime: string | null | undefined): string {
  if (!isoOrTime) return '—'
  const str = isoOrTime.trim()
  const match = str.match(/(?:T|^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return str
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return str
  return formatHourMinute12h(hour, minute)
}

/**
 * Formats minutes elapsed since midnight (e.g. 330 -> "5:30 AM").
 */
export function formatMinutesClock12h(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes))
  const hour = Math.floor(m / 60) % 24
  const minute = m % 60
  return formatHourMinute12h(hour, minute)
}

/**
 * Formats a scheduled supply window (e.g. "5:30 AM – 9:30 AM").
 */
export function formatSupplyWindow12h(startMin: number, durationMin: number): string {
  return `${formatMinutesClock12h(startMin)} – ${formatMinutesClock12h(startMin + durationMin)}`
}

/**
 * Formats duration in minutes cleanly ("4h 00m" or "45 min").
 */
export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return `${total} min`
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h}h ${String(m).padStart(2, '0')}m`
}

function parseIsoCalendarUtc(iso: string | null | undefined): Date {
  const fallback = new Date(Date.UTC(2027, 0, 1))
  if (!iso) return fallback
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return fallback
  const y = Number(m[1])
  const mo = Number(m[2]) - 1
  const d = Number(m[3])
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return fallback
  return new Date(Date.UTC(y, mo, d))
}

/**
 * Maps a 1-indexed simulation day (e.g. Day 18) cleanly to its exact
 * synthetic calendar date without local browser timezone shift.
 */
export function getSimulationDate(
  dayIndex: number,
  trainStartIso = '2027-01-01T00:00:00'
): SimulationDateInfo {
  const base = parseIsoCalendarUtc(trainStartIso)
  const dt = new Date(base.getTime() + (dayIndex - 1) * 86400 * 1000)
  const y = dt.getUTCFullYear()
  const mo = dt.getUTCMonth()
  const day = dt.getUTCDate()
  const wd = WEEKDAYS_SHORT[dt.getUTCDay()]
  const mon = MONTHS_SHORT[mo]
  const isoDate = `${y}-${String(mo + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const monthDay = `${mon} ${day}`
  return {
    isoDate,
    weekdayShort: wd,
    monthDay,
    fullDate: `${wd}, ${mon} ${day}, ${y}`,
    compactLabel: `Day ${dayIndex} · ${monthDay}`,
  }
}

/**
 * Formats an inclusive day span into a crisp calendar range (e.g. "Jan 17 – Jan 21, 2027").
 */
export function formatSimulationDateRange(
  startDay: number,
  endDay: number,
  trainStartIso = '2027-01-01T00:00:00'
): string {
  const a = parseIsoCalendarUtc(trainStartIso)
  const d1 = new Date(a.getTime() + (startDay - 1) * 86400 * 1000)
  const d2 = new Date(a.getTime() + (endDay - 1) * 86400 * 1000)
  const y1 = d1.getUTCFullYear()
  const y2 = d2.getUTCFullYear()
  const md1 = `${MONTHS_SHORT[d1.getUTCMonth()]} ${d1.getUTCDate()}`
  const md2 = `${MONTHS_SHORT[d2.getUTCMonth()]} ${d2.getUTCDate()}`
  return y1 === y2 ? `${md1} – ${md2}, ${y2}` : `${md1}, ${y1} – ${md2}, ${y2}`
}

/**
 * Formats an ISO timestamp string cleanly as "Mon, Jan 18, 2027 · 8:20 AM".
 */
export function formatIsoDateTime12h(iso: string | null | undefined): string {
  if (!iso) return '—'
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/)
  if (!m) return formatClock12h(iso)
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  const wd = WEEKDAYS_SHORT[dt.getUTCDay()]
  const mon = MONTHS_SHORT[dt.getUTCMonth()]
  const d = dt.getUTCDate()
  const y = dt.getUTCFullYear()
  const timeStr = formatHourMinute12h(Number(m[4]), Number(m[5]))
  return `${wd}, ${mon} ${d}, ${y} · ${timeStr}`
}

/**
 * Formats a UTC metadata timestamp (e.g. `bundle.generated_at_utc`) into clean 12h UTC date & time.
 */
export function formatUtcTimestamp12h(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const mon = MONTHS_SHORT[d.getUTCMonth()]
  const day = d.getUTCDate()
  const year = d.getUTCFullYear()
  const clock = formatHourMinute12h(d.getUTCHours(), d.getUTCMinutes())
  return `${mon} ${day}, ${year} · ${clock} UTC`
}

/**
 * Formats the live operator browser wall-clock time in structured 12-hour AM/PM + calendar date.
 */
export function formatLiveWallClock(now: Date): {
  timeWithSeconds: string
  timeShort: string
  dateShort: string
  tzShort: string
} {
  const h24 = now.getHours()
  const min = now.getMinutes()
  const sec = now.getSeconds()
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  const timeShort = `${h12}:${String(min).padStart(2, '0')} ${period}`
  const timeWithSeconds = `${h12}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')} ${period}`
  const dateShort = `${WEEKDAYS_SHORT[now.getDay()]}, ${MONTHS_SHORT[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`

  let tzShort = 'Local'
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(now)
    tzShort = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'Local'
  } catch {
    // Keep Local fallback
  }
  return { timeWithSeconds, timeShort, dateShort, tzShort }
}
