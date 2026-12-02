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
