// Passes page.js's requests to background.js and the answers back. page.js
// runs in the page's world, where extension APIs aren't available; this runs
// in the extension's isolated world on the same page.

window.addEventListener('message', async (event) => {
    if (event.source !== window || event.data?.from !== 'walmart-receipts-page') return;
    const { seq, ...message } = event.data;
    let reply;
    try {
        reply = await chrome.runtime.sendMessage(message);
    } catch (err) {
        reply = { error: `the extension could not be reached (${err.message}); reload the page and try again` };
    }
    window.postMessage({ ...reply, from: 'walmart-receipts-relay', seq }, location.origin);
});
