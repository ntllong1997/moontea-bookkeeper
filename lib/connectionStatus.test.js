import test from 'node:test';
import assert from 'node:assert/strict';

import { connectionStatus } from './connectionStatus.js';

const now = new Date('2026-12-03T00:30:00Z');

test('a bank that needs signing in again', () => {
    assert.equal(connectionStatus({ errorCode: 'ITEM_LOGIN_REQUIRED', lastSuccessfulUpdate: '2026-12-02T20:00:00Z' }, now), 'login');
});

test('any other Plaid error', () => {
    assert.equal(connectionStatus({ errorCode: 'INSTITUTION_DOWN', lastSuccessfulUpdate: '2026-12-02T20:00:00Z' }, now), 'error');
    assert.equal(connectionStatus({ errorCode: 'ITEM_NOT_FOUND' }, now), 'error');
});

test('a new connection Plaid has not finished pulling', () => {
    assert.equal(connectionStatus({ errorCode: null, lastSuccessfulUpdate: null }, now), 'importing');
});

test('no successful update for more than three days is stale, even without an error', () => {
    assert.equal(connectionStatus({ lastSuccessfulUpdate: '2026-07-14T08:00:00Z' }, now), 'stale');
    assert.equal(connectionStatus({ lastSuccessfulUpdate: '2026-11-29T00:00:00Z' }, now), 'stale');
});

test('updated within three days is fine', () => {
    assert.equal(connectionStatus({ lastSuccessfulUpdate: '2026-12-02T20:00:00Z' }, now), 'ok');
    assert.equal(connectionStatus({ lastSuccessfulUpdate: '2026-11-30T01:00:00Z' }, now), 'ok');
});
