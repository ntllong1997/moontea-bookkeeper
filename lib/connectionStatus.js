// Plaid checks each bank for new transactions one to four times a day. A bank
// it hasn't reached in this long needs attention, even with no error code:
// that is how the old Bank of America connection silently stopped in July.
export const STALE_AFTER_DAYS = 3;

// The state of one bank connection, from Plaid's /item/get:
//   errorCode            item.error.error_code (or the code /item/get failed with)
//   lastSuccessfulUpdate status.transactions.last_successful_update
// Returns 'login' (needs signing in again), 'error', 'importing' (Plaid hasn't
// finished its first pull from the bank), 'stale' or 'ok'.
export function connectionStatus({ errorCode, lastSuccessfulUpdate }, now = new Date()) {
    if (errorCode === 'ITEM_LOGIN_REQUIRED') return 'login';
    if (errorCode) return 'error';
    if (!lastSuccessfulUpdate) return 'importing';
    const days = (now - new Date(lastSuccessfulUpdate)) / 86400000;
    return days > STALE_AFTER_DAYS ? 'stale' : 'ok';
}
