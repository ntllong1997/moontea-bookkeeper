// The "Walmart receipts" panel on walmart.com/orders, and the work it starts.
//
// Runs in the page's own JavaScript world (manifest "world": "MAIN"): the
// order IDs are only in React's props on the page's elements, which an
// isolated content script can't see. Extension APIs aren't available here, so
// files are saved by background.js, reached through relay.js.

(() => {
    const { findDate, parseCardLabel, findOrderId, receiptFilename, orderPath } = WalmartReceipts;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    const MAX_PAGES = 200; // Purchase history shows 5 orders a page

    let running = false;
    let stopRequested = false;

    // --- Requests to background.js, through relay.js ---

    let lastRequest = 0;
    const replies = new Map();
    window.addEventListener('message', (event) => {
        if (event.source !== window || event.data?.from !== 'walmart-receipts-relay') return;
        replies.get(event.data.seq)?.(event.data);
        replies.delete(event.data.seq);
    });
    function ask(message) {
        return new Promise((resolve) => {
            const seq = ++lastRequest;
            replies.set(seq, resolve);
            window.postMessage({ ...message, from: 'walmart-receipts-page', seq }, location.origin);
        });
    }

    // --- Purchase history ---

    const cardButtons = () => [...document.querySelectorAll('button[aria-label^="View details of"]')];
    const labelOf = (el) => el.getAttribute('aria-label');
    const nextPageButton = () =>
        [...document.querySelectorAll('button, a')].find(
            (el) => (el.getAttribute('aria-label') || el.innerText || '').trim() === 'Next page'
        );

    // The order ID in a card button's React props, or in those of a parent.
    function orderIdOf(button) {
        const key = Object.keys(button).find((k) => k.startsWith('__reactFiber'));
        let fiber = key && button[key];
        for (let depth = 0; depth < 30 && fiber; depth++, fiber = fiber.return) {
            let json = '';
            try {
                json = JSON.stringify(fiber.memoizedProps, (k, v) =>
                    k === 'children' || k.startsWith('_') ? undefined : v
                ) || '';
            } catch {
                // Circular props; try the parent.
            }
            const id = findOrderId(json);
            if (id) return id;
        }
        return null;
    }

    // Pages through Purchase history (newest first) until it reaches orders
    // from before `year`. Returns the year's in-store orders (ID → card
    // date), the labels of its online orders, and the labels of in-store
    // cards whose order ID couldn't be read.
    async function collect(year) {
        const store = new Map();
        const online = new Set();
        const missing = new Set();
        let previousFirst = null;
        // Some labels have no year ("Delivered Sat, Jun 6"); as the list is
        // newest first, such a card is from the same year as the one before.
        let lastYear = new Date().getFullYear();

        for (let page = 0; page < MAX_PAGES && !stopRequested; page++) {
            // Wait for cards, or for the next page's cards to replace these.
            for (let t = 0; t < 20; t++) {
                const cards = cardButtons();
                if (cards.length && labelOf(cards[0]) !== previousFirst) break;
                await sleep(500);
            }
            const cards = cardButtons();
            if (!cards.length) break;
            previousFirst = labelOf(cards[0]);

            for (const card of cards) {
                const label = labelOf(card);
                const { inStore, date } = parseCardLabel(label);
                const cardYear = date ? Number(date.slice(0, 4)) : lastYear;
                lastYear = cardYear;
                if (cardYear < year) return { store, online, missing };
                if (cardYear > year) continue;
                if (!inStore) {
                    online.add(label);
                    continue;
                }
                const id = orderIdOf(card);
                if (id) {
                    store.set(id, date);
                    missing.delete(label); // read before the page finished loading
                } else {
                    missing.add(label);
                }
            }

            const next = nextPageButton();
            if (!next || next.disabled || next.getAttribute('aria-disabled') === 'true') break;
            next.click();
        }
        return { store, online, missing };
    }

    // --- Receipts ---

    const findReceiptButton = (doc) =>
        [...doc.querySelectorAll('button, a')].find((el) => /View receipt details/i.test(el.innerText || ''));
    const findReceiptImage = (doc) =>
        [...doc.querySelectorAll('img')].find((img) => img.src.startsWith('data:image') && /eReceipt/.test(img.alt));

    // Opens an in-store order in a hidden frame, switches it to the receipt
    // view, and returns the receipt <img>'s { dataUrl, alt } or { error }.
    async function readReceipt(orderId) {
        const frame = document.createElement('iframe');
        frame.style.cssText =
            'position:fixed;left:0;top:0;width:1200px;height:900px;opacity:0.01;pointer-events:none;z-index:-1';
        frame.src = orderPath(orderId);
        document.body.appendChild(frame);
        try {
            let button = null;
            for (let t = 0; t < 60 && !button; t++) {
                await sleep(500);
                try {
                    button = findReceiptButton(frame.contentDocument);
                } catch {
                    // Frame still loading.
                }
            }
            if (!button) return { error: 'the order page has no "View receipt details" button' };

            // A plain .click() isn't always picked up, so send the whole
            // press, and try a second time if the receipt doesn't appear.
            const win = frame.contentWindow;
            let img = null;
            for (let attempt = 0; attempt < 2 && !img; attempt++) {
                const target = findReceiptButton(frame.contentDocument);
                for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
                    target?.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, view: win }));
                }
                for (let t = 0; t < 40 && !img; t++) {
                    await sleep(500);
                    img = findReceiptImage(frame.contentDocument);
                }
            }
            if (!img) return { error: 'the receipt picture did not appear' };
            return { dataUrl: img.src, alt: img.alt };
        } finally {
            frame.remove();
        }
    }

    // Saves one in-store order's receipt. Returns { filename } or { error }.
    async function saveReceipt(orderId, cardDate) {
        const receipt = await readReceipt(orderId);
        if (receipt.error) return receipt;
        const filename = receiptFilename(receipt.dataUrl, findDate(receipt.alt) || cardDate, orderId);
        if (!filename) return { error: 'the receipt picture is in an unexpected format' };
        const reply = await ask({ type: 'download', orderId, url: receipt.dataUrl, filename });
        return reply.error ? { error: reply.error } : { filename };
    }

    // --- The panel ---

    function el(tag, props = {}, ...children) {
        const node = Object.assign(document.createElement(tag), props);
        node.append(...children);
        return node;
    }

    const thisYear = new Date().getFullYear();
    const yearSelect = el('select', {},
        ...[0, 1, 2, 3, 4].map((n) => el('option', { value: thisYear - n, textContent: thisYear - n }))
    );
    const includeSaved = el('input', { type: 'checkbox' });
    const startButton = el('button', { type: 'button', className: 'wr-start', textContent: 'Save receipts' });
    const stopButton = el('button', { type: 'button', className: 'wr-stop', textContent: 'Stop', hidden: true });
    const status = el('p', {
        className: 'wr-status',
        textContent:
            'Saves the receipt picture of each in-store purchase to Downloads › Walmart receipts. ' +
            'Start from the first page of Purchase history, and keep this tab open while it works.',
    });
    const log = el('ul', { className: 'wr-log' });
    const body = el('div', { className: 'wr-body' },
        el('label', { className: 'wr-row' }, 'Year ', yearSelect),
        el('label', { className: 'wr-row' }, includeSaved, ' Also save receipts saved before'),
        el('div', { className: 'wr-row' }, startButton, stopButton),
        status,
        log
    );
    const minimize = el('button', { type: 'button', className: 'wr-min', title: 'Minimize', textContent: '–' });
    const panel = el('div', { id: 'wr-panel' },
        el('div', { className: 'wr-head' }, el('strong', {}, 'Walmart receipts'), minimize),
        body
    );

    function logLine(text, orderId) {
        const line = el('li', {}, text);
        if (orderId) {
            line.append(' ', el('a', { href: orderPath(orderId), target: '_blank', textContent: 'Open order' }));
        }
        log.append(line);
        log.scrollTop = log.scrollHeight;
    }

    async function run(year, includeSavedBefore) {
        running = true;
        stopRequested = false;
        startButton.hidden = true;
        stopButton.hidden = false;
        stopButton.disabled = false;
        yearSelect.disabled = includeSaved.disabled = true;
        log.replaceChildren();

        try {
            status.textContent = `Reading your ${year} purchase history…`;
            const { store, online, missing } = await collect(year);
            const savedBefore = includeSavedBefore ? new Set() : new Set((await ask({ type: 'saved-ids' })).ids);
            const todo = [...store].filter(([id]) => !savedBefore.has(id));

            let saved = 0;
            let failed = 0;
            const retry = [];
            async function saveAll(list, verb, onFailure) {
                for (const [i, [id, date]] of list.entries()) {
                    if (stopRequested) return;
                    status.textContent = `${verb} receipt ${i + 1} of ${list.length}…`;
                    const result = await saveReceipt(id, date);
                    if (result.filename) {
                        saved++;
                        logLine(`✓ ${result.filename}`);
                    } else {
                        onFailure(id, date, result.error);
                    }
                    await sleep(800);
                }
            }
            await saveAll(todo, 'Saving', (id, date) => retry.push([id, date]));
            await saveAll(retry, 'Retrying', (id, date, error) => {
                failed++;
                logLine(`✗ ${date || 'Unknown date'}: ${error}.`, id);
            });

            const skipped = store.size - todo.length;
            status.textContent = [
                stopRequested ? 'Stopped.' : 'Done.',
                store.size || missing.size
                    ? `Saved ${plural(saved, 'receipt')} to Downloads › Walmart receipts.`
                    : `No in-store purchases found in ${year}.`,
                skipped && `Skipped ${skipped} saved before.`,
                failed && `${failed} could not be saved; see below.`,
                missing.size &&
                    `Skipped ${plural(missing.size, 'store purchase')} with no order number on the page.`,
                online.size &&
                    `Skipped ${plural(online.size, 'online order')}, which have no receipt picture; ` +
                        'for those, open the order and use Print invoice → Save as PDF.',
            ]
                .filter(Boolean)
                .join(' ');
        } catch (err) {
            status.textContent = `Something went wrong: ${err.message}`;
        } finally {
            running = false;
            startButton.hidden = false;
            stopButton.hidden = true;
            yearSelect.disabled = includeSaved.disabled = false;
        }
    }

    startButton.onclick = () => run(Number(yearSelect.value), includeSaved.checked);
    stopButton.onclick = () => {
        stopRequested = true;
        stopButton.disabled = true;
        status.textContent = 'Stopping after this receipt…';
    };
    minimize.onclick = () => {
        body.hidden = !body.hidden;
        minimize.textContent = body.hidden ? '+' : '–';
        minimize.title = body.hidden ? 'Show' : 'Minimize';
    };

    // Walmart changes pages without reloading, so show the panel only while
    // on the Purchase history list (or while saving).
    const onOrdersList = () => /^\/orders\/?$/.test(location.pathname);
    panel.hidden = !onOrdersList();
    document.body.append(panel);
    setInterval(() => {
        panel.hidden = !(running || onOrdersList());
    }, 1000);
})();
