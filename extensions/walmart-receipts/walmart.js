// Reading Walmart's Purchase history (walmart.com/orders). Loaded into the
// page before page.js, and required by walmart.test.js under Node.
//
// What this relies on (walmart.com, December 2026):
// - Each order card has a button labelled like
//   "View details of Store purchase, Nov 29, 2026 purchase" (in store) or
//   "View details of Delivery, Delivered Sat, Jun 6" (online).
// - The order ID isn't in the page's HTML, only in the card's React props.
// - An in-store order opens at /orders/<id>?groupId=0&storePurchase=true
//   (without those, Walmart says the page can't be found).
// - Its receipt is an <img> with a data: URL and alt text starting "eReceipt".

const WalmartReceipts = (() => {
    const MONTHS = {
        Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
        Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
    };
    const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg' };

    // The first "Nov 29, 2026" in text as "2026-11-29"; null if none has a year.
    function findDate(text) {
        const m = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4})\b/);
        return m ? `${m[3]}-${MONTHS[m[1]]}-${m[2].padStart(2, '0')}` : null;
    }

    // An order card's button label → { inStore, date }.
    function parseCardLabel(label) {
        const text = label.replace(/^View details of\s*/, '');
        return { inStore: /^Store\b/.test(text), date: findDate(text) };
    }

    // The first order number (12–24 digits) in a JSON dump of React props.
    function findOrderId(json) {
        const m = json.match(/"(?:orderId|id)":"(\d{12,24})"/);
        return m ? m[1] : null;
    }

    // "Walmart_receipt_2026-11-29_<orderId>.png" for a receipt image's data
    // URL; null if the image isn't a PNG or JPEG.
    function receiptFilename(dataUrl, date, orderId) {
        const ext = EXTENSIONS[(dataUrl.match(/^data:([^;,]+)/) || [])[1]];
        return ext ? `Walmart_receipt_${date || 'unknown-date'}_${orderId}.${ext}` : null;
    }

    const orderPath = (orderId) => `/orders/${orderId}?groupId=0&storePurchase=true`;

    return { findDate, parseCardLabel, findOrderId, receiptFilename, orderPath };
})();

if (typeof module === 'object') module.exports = WalmartReceipts;
