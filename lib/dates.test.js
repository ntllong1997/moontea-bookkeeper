import test from 'node:test';
import assert from 'node:assert/strict';

import { formatReceiptDate, localToday, presetRange } from './dates.js';

// The shop's time zone, where the off-by-one-day bugs showed up.
process.env.TZ = 'America/Chicago';

test('a receipt dated Dec 2 shows Dec 2, not Dec 1', () => {
    const shown = formatReceiptDate('2026-12-02T00:00:00+00:00');
    assert.equal(shown, new Date(2026, 11, 2).toLocaleDateString());
});

test('a scanned receipt time shows as printed', () => {
    const shown = formatReceiptDate('2026-05-10T14:30:00+00:00', { withTime: true });
    assert.equal(shown, new Date(2026, 4, 10, 14, 30).toLocaleString());
});

test('no date stays empty', () => {
    assert.equal(formatReceiptDate(null), null);
});

test("an evening entry defaults to today's date, not tomorrow's", () => {
    // 7:30 pm Dec 2 in Texas is already Dec 3 in UTC.
    assert.equal(localToday(new Date('2026-12-03T01:30:00Z')), '2026-12-02');
});

test('export ranges in January reach back into last year', () => {
    // 8 pm Jan 15 in Texas, already Jan 16 in UTC.
    const now = new Date('2026-01-16T02:00:00Z');
    assert.deepEqual(presetRange('this-month', now), { start: '2026-01-01', end: '2026-01-15' });
    assert.deepEqual(presetRange('last-month', now), { start: '2025-12-01', end: '2025-12-31' });
    assert.deepEqual(presetRange('this-quarter', now), { start: '2026-01-01', end: '2026-01-15' });
    assert.deepEqual(presetRange('last-quarter', now), { start: '2025-10-01', end: '2025-12-31' });
    assert.deepEqual(presetRange('this-year', now), { start: '2026-01-01', end: '2026-01-15' });
    assert.deepEqual(presetRange('last-year', now), { start: '2025-01-01', end: '2025-12-31' });
});

test('export ranges end on the last day of short months', () => {
    const now = new Date(2026, 4, 31); // May 31
    assert.deepEqual(presetRange('last-month', now), { start: '2026-04-01', end: '2026-04-30' });
    assert.deepEqual(presetRange('this-quarter', now), { start: '2026-04-01', end: '2026-05-31' });
    assert.deepEqual(presetRange('last-quarter', now), { start: '2026-01-01', end: '2026-03-31' });
    assert.deepEqual(presetRange('last-month', new Date(2028, 2, 10)), { start: '2028-02-01', end: '2028-02-29' });
});
