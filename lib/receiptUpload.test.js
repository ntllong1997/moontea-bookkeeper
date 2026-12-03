import test from 'node:test';
import assert from 'node:assert/strict';

import { fitWithin, readJson, uploadReceipt, MAX_UPLOAD_BYTES } from './receiptUpload.js';

test('fitWithin scales the longer side down and keeps the shape', () => {
    assert.deepEqual(fitWithin(3024, 4032, 2400), { width: 1800, height: 2400 });
    assert.deepEqual(fitWithin(4032, 3024, 2400), { width: 2400, height: 1800 });
    assert.deepEqual(fitWithin(1200, 1600, 2400), { width: 1200, height: 1600 }, 'never enlarges');
});

test("Vercel's plain-text 413 page becomes a readable error", async () => {
    const res = new Response('Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE\n', { status: 413 });
    assert.deepEqual(await readJson(res), { error: 'The file is too large to upload (the limit is 4 MB).' });
});

test('other non-JSON replies (e.g. an HTML error page) do not throw', async () => {
    const res = new Response('<html>An error occurred</html>', { status: 504 });
    assert.match((await readJson(res)).error, /unexpected reply \(504\)/);
});

test('JSON replies are returned as is', async () => {
    const res = new Response(JSON.stringify({ receipt_id: 'r1' }), { status: 200 });
    assert.deepEqual(await readJson(res), { receipt_id: 'r1' });
});

const noShrink = async (file) => file;

function withFetch(reply, run) {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        calls.push({ url, form: init.body });
        return reply();
    };
    return run(calls).finally(() => {
        globalThis.fetch = original;
    });
}

test('a file still over the limit is refused before uploading', async () => {
    const pdf = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'invoice.pdf', { type: 'application/pdf' });
    await withFetch(
        () => new Response('{}'),
        async (calls) => {
            await assert.rejects(uploadReceipt(pdf, {}, { shrink: noShrink }), /invoice\.pdf is 4\.0 MB, over the 4 MB upload limit\. Try a smaller PDF/);
            assert.equal(calls.length, 0);
        }
    );
});

test('uploads the (shrunk) file with the filled-in fields only', async () => {
    const photo = new File([new Uint8Array(10)], 'IMG_1.HEIC', { type: 'image/heic' });
    const shrunk = new File([new Uint8Array(5)], 'IMG_1.jpg', { type: 'image/jpeg' });
    await withFetch(
        () => new Response(JSON.stringify({ receipt_id: 'r1', image_url: 'u' })),
        async (calls) => {
            const data = await uploadReceipt(photo, { location: 'HEB', total_amount: '12.50', receipt_datetime: '' }, { shrink: async () => shrunk });
            assert.deepEqual(data, { receipt_id: 'r1', image_url: 'u' });
            const form = calls[0].form;
            assert.equal(calls[0].url, '/api/receipts/upload');
            assert.equal(form.get('file').name, 'IMG_1.jpg');
            assert.equal(form.get('location'), 'HEB');
            assert.equal(form.get('total_amount'), '12.50');
            assert.equal(form.has('receipt_datetime'), false);
        }
    );
});

test('a server error reply becomes the error message', async () => {
    const photo = new File([new Uint8Array(10)], 'a.jpg', { type: 'image/jpeg' });
    await withFetch(
        () => new Response('Request Entity Too Large', { status: 413 }),
        async () => {
            await assert.rejects(uploadReceipt(photo, {}, { shrink: noShrink }), /too large to upload/);
        }
    );
});
