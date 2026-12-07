// receipts.receipt_datetime holds the time printed on the receipt as if it
// were UTC: the upload form sends `${date}T00:00:00.000Z`, and times read by
// the old AI scanner carry no zone. Showing it in UTC reads it back exactly as entered;
// in a US time zone, local display puts date-only receipts on the day before.
export function formatReceiptDate(value, { withTime = false } = {}) {
    if (!value) return null;
    const date = new Date(value);
    return withTime
        ? date.toLocaleString(undefined, { timeZone: 'UTC' })
        : date.toLocaleDateString(undefined, { timeZone: 'UTC' });
}

// Today's date (YYYY-MM-DD) where the user is. toISOString() gives the UTC
// date, which in Texas is already tomorrow from 6–7 pm on.
export function localToday(now = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const RANGE_PRESETS = [
    ['this-month', 'This month'],
    ['last-month', 'Last month'],
    ['this-quarter', 'This quarter'],
    ['last-quarter', 'Last quarter'],
    ['this-year', 'This year'],
    ['last-year', 'Last year'],
];

// Start and end dates (YYYY-MM-DD, local) for a range preset.
// Ranges that include today end today.
export function presetRange(preset, now = new Date()) {
    const year = now.getFullYear();
    const month = now.getMonth();
    const quarter = month - (month % 3); // first month of this quarter
    // Day 0 of a month is the last day of the month before.
    const day = (y, m, d) => localToday(new Date(y, m, d));
    const today = localToday(now);
    switch (preset) {
        case 'this-month': return { start: day(year, month, 1), end: today };
        case 'last-month': return { start: day(year, month - 1, 1), end: day(year, month, 0) };
        case 'this-quarter': return { start: day(year, quarter, 1), end: today };
        case 'last-quarter': return { start: day(year, quarter - 3, 1), end: day(year, quarter, 0) };
        case 'this-year': return { start: day(year, 0, 1), end: today };
        case 'last-year': return { start: day(year - 1, 0, 1), end: day(year - 1, 11, 31) };
        default: throw new Error(`Unknown range: ${preset}`);
    }
}
