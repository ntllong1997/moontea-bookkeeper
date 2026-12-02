import test from 'node:test';
import assert from 'node:assert/strict';

import { safeNextPath } from './safeNextPath.js';

test('pages on this site are allowed', () => {
    for (const path of ['/', '/transactions', '/receipts?mode=all', '/bookkeeper#top']) {
        assert.equal(safeNextPath(path), path);
    }
});

test('other sites and odd values go to the home page', () => {
    for (const next of [
        null,
        '',
        'https://evil.example',
        '//evil.example',
        '/\\evil.example',
        '/\t/evil.example',
        'javascript:alert(1)',
        'transactions',
    ]) {
        assert.equal(safeNextPath(next), '/', JSON.stringify(next));
    }
});

test('the rejected values really do leave the site in a browser', () => {
    // Guards the regex against being loosened: each is another host to the URL parser.
    for (const next of ['//evil.example', '/\\evil.example', '/\t/evil.example']) {
        assert.equal(new URL(next, 'https://books.example').host, 'evil.example', JSON.stringify(next));
    }
});
