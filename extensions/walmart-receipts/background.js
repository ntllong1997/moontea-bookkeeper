// Saves receipt pictures into Downloads/Walmart receipts, and remembers which
// orders have been saved (chrome.storage.local, keys "saved:<orderId>") so a
// later run can skip them.

const FOLDER = 'Walmart receipts';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handle(message).then(sendResponse, (err) => sendResponse({ error: err.message }));
    return true; // answers asynchronously
});

async function handle(message) {
    if (message.type === 'saved-ids') {
        const stored = await chrome.storage.local.get(null);
        return {
            ids: Object.keys(stored)
                .filter((key) => key.startsWith('saved:'))
                .map((key) => key.slice('saved:'.length)),
        };
    }

    if (message.type === 'download') {
        const { orderId, url, filename } = message;
        if (!/^\d{12,24}$/.test(orderId)) throw new Error('unexpected order number');
        if (!/^data:image\/(png|jpeg);base64,/.test(url)) throw new Error('that is not a receipt picture');
        if (!/^Walmart_receipt_[\w-]+\.(png|jpg)$/.test(filename)) throw new Error('unexpected file name');

        const downloadId = await chrome.downloads.download({
            url,
            filename: `${FOLDER}/${filename}`,
            conflictAction: 'overwrite',
            saveAs: false,
        });
        await finished(downloadId);
        await chrome.storage.local.set({ [`saved:${orderId}`]: filename });
        return { ok: true };
    }

    throw new Error(`unknown request "${message.type}"`);
}

// Resolves once a download is complete; rejects if it's cancelled or fails,
// so the order isn't remembered as saved.
function finished(downloadId) {
    return new Promise((resolve, reject) => {
        function settle(state, error) {
            if (state === 'complete') resolve();
            else if (state === 'interrupted') reject(new Error(`the download failed (${error || 'cancelled'})`));
            else return;
            chrome.downloads.onChanged.removeListener(onChanged);
        }
        function onChanged(delta) {
            if (delta.id === downloadId && delta.state) settle(delta.state.current, delta.error?.current);
        }
        chrome.downloads.onChanged.addListener(onChanged);
        chrome.downloads.search({ id: downloadId }).then(([item]) => item && settle(item.state, item.error));
    });
}
