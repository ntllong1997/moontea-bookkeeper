// Uploading a receipt file from the browser to /api/receipts/upload.
//
// Vercel rejects request bodies over 4.5 MB before the app sees them, with a
// plain-text "Request Entity Too Large" page. Phone photos are often bigger,
// and reading that page as JSON is what Safari reports as "The string did not
// match the expected pattern". So photos are shrunk first, anything still too
// big is refused with a clear message, and replies are read defensively.

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB, leaving room for the form
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
const MAX_SIDE = 2400; // px; keeps receipt text sharp

const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1);

// Scales width × height down so the longer side is at most maxSide.
export function fitWithin(width, height, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// The JSON body of a reply, or { error } describing a reply that isn't JSON.
export async function readJson(res) {
    const text = await res.text();
    try {
        return JSON.parse(text);
    } catch {
        if (res.status === 413) {
            return { error: 'The file is too large to upload (the limit is 4 MB).' };
        }
        return { error: `The server sent an unexpected reply (${res.status}). Please try again.` };
    }
}

// A large photo re-encoded as a JPEG of at most MAX_SIDE px; other files, and
// images this browser can't decode (e.g. HEIC outside Safari), unchanged.
export async function shrinkImage(file) {
    if (!file.type.startsWith('image/') || file.size <= SHRINK_ABOVE_BYTES) return file;

    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = url;
        });
        const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, MAX_SIDE);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; // transparent PNG areas would turn black in a JPEG
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
    } catch {
        return file;
    } finally {
        URL.revokeObjectURL(url);
    }
}

// Uploads one receipt file with optional prefilled fields (location,
// total_amount, receipt_datetime). Returns { receipt_id, image_url }.
export async function uploadReceipt(file, fields = {}, { shrink = shrinkImage } = {}) {
    const upload = await shrink(file);
    if (upload.size > MAX_UPLOAD_BYTES) {
        throw new Error(
            `${file.name} is ${mb(upload.size)} MB, over the 4 MB upload limit.` +
                (upload.type === 'application/pdf' ? ' Try a smaller PDF, or a photo of the receipt.' : '')
        );
    }

    const form = new FormData();
    form.append('file', upload);
    for (const [key, value] of Object.entries(fields)) {
        if (value) form.append(key, value);
    }

    const res = await fetch('/api/receipts/upload', { method: 'POST', body: form });
    const data = await readJson(res);
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status}).`);
    return data;
}
