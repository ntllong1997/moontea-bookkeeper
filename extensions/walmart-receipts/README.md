# Receipt Saver for Walmart

A Chrome extension that saves the receipt picture of each **in-store** Walmart purchase in your walmart.com Purchase history, ready to drop into Moon Tea Bookkeeper's Receipts page.

Walmart shows these receipts (its "eReceipts") only one at a time and has no download button. This extension goes through your Purchase history for a year and saves every one.

## Install (Chrome or Edge)

1. Open `chrome://extensions` (in Edge, `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder (`extensions/walmart-receipts`).

After you pull changes to these files, click the reload icon on the extension's card and reload any walmart.com tab.

## Use

1. Sign in to walmart.com and open **Purchase history** (walmart.com/orders), on its first page.
2. In the **Walmart receipts** panel at the bottom right, pick the year and click **Save receipts**.
3. Keep the tab open while it works. Each receipt takes about 20 seconds, because the extension opens each purchase in a hidden frame and asks Walmart for its receipt.

Receipts are saved to **Downloads › Walmart receipts**, named `Walmart_receipt_<date>_<order number>.png`, for example `Walmart_receipt_2026-11-29_20001234567890123456.png`. Upload them to the bookkeeper by dragging them onto the Receipts page.

The extension remembers which receipts it has saved. The next time you run it for the same year, it saves only new purchases. To save them all again, tick **Also save receipts saved before**.

What it skips (the panel says so when it finishes):

- **Online orders** (delivery, pickup and shipping) have no receipt picture. Open the order and use **Print invoice → Save as PDF**.
- **Receipts that couldn't be saved** are listed with an **Open order** link, so you can open them yourself. Each one is retried once first.

## If it stops working

The extension reads Walmart's pages, so a change to walmart.com can break it. What it relies on is listed at the top of `walmart.js`. A panel message such as "the order page has no 'View receipt details' button" says which step failed.

## How it works

- `page.js` and `walmart.js` run in walmart.com's own page, which is where the order numbers are. They add the panel, page through Purchase history, and read each receipt picture.
- `relay.js` and `background.js` save the pictures with Chrome's downloads API. This puts them in their own folder and avoids Chrome's "download multiple files" prompt. They also remember which orders are saved, in the extension's own storage.
- Nothing leaves your browser. The extension runs only on www.walmart.com, and its only permissions are **downloads** and **storage**.

`npm test` runs the tests for the label, date and filename parsing in `walmart.js`.
