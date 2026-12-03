const test = require('node:test');
const assert = require('node:assert/strict');
const { findDate, parseCardLabel, findOrderId, receiptFilename, orderPath } = require('./walmart.js');

test('parseCardLabel: in-store purchase', () => {
    assert.deepEqual(parseCardLabel('View details of Store purchase, Nov 29, 2026 purchase'), {
        inStore: true,
        date: '2026-11-29',
    });
    assert.deepEqual(parseCardLabel('View details of Store purchase, Jan 2, 2025 purchase'), {
        inStore: true,
        date: '2025-01-02',
    });
});

test('parseCardLabel: online orders are not in store, and may have no year', () => {
    assert.deepEqual(parseCardLabel('View details of Delivery, Delivered Sat, Jun 6'), {
        inStore: false,
        date: null,
    });
    assert.equal(parseCardLabel('View details of Pickup, Oct 4, 2026 purchase').inStore, false);
});

test('findDate reads the date in receipt alt text', () => {
    assert.equal(
        findDate('eReceipt Nov 29, 2026 purchase Order Number 2000123456789012345 Grand Total $45.67'),
        '2026-11-29'
    );
    assert.equal(findDate('no date here'), null);
});

test('findOrderId: first 12–24 digit orderId or id', () => {
    assert.equal(findOrderId('{"label":"x","orderId":"20001234567890123456"}'), '20001234567890123456');
    assert.equal(findOrderId('{"order":{"id":"200012345678901"}}'), '200012345678901');
    assert.equal(findOrderId('{"id":"12345"}'), null); // too short to be an order
    assert.equal(findOrderId('{"orderId":20001234567890123456}'), null); // numbers aren't IDs
    assert.equal(findOrderId(''), null);
});

test('receiptFilename: dated, by image type', () => {
    assert.equal(
        receiptFilename('data:image/png;base64,iVBOR', '2026-11-29', '2000123'),
        'Walmart_receipt_2026-11-29_2000123.png'
    );
    assert.equal(
        receiptFilename('data:image/jpeg;base64,/9j/', '2026-01-05', '2000123'),
        'Walmart_receipt_2026-01-05_2000123.jpg'
    );
    assert.equal(
        receiptFilename('data:image/png;base64,iVBOR', null, '2000123'),
        'Walmart_receipt_unknown-date_2000123.png'
    );
    assert.equal(receiptFilename('data:image/svg+xml;base64,PHN2', '2026-11-29', '2000123'), null);
});

test('orderPath opens the in-store view', () => {
    assert.equal(orderPath('2000123'), '/orders/2000123?groupId=0&storePurchase=true');
});
