import test from 'node:test';
import assert from 'node:assert/strict';

import { formatReceiptDate, localToday } from './dates.js';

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
