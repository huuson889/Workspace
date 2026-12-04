/* v3.5.768: mở lại tài liệu nhanh hơn — IndexedDB riêng "keepit-documents-cache", chỉ trên máy này:
   - "parsed": kết quả đã phân tích (PDF: chữ + bố cục từng trang; DOCX: trang đã dàn sẵn) → lần sau bỏ qua bước phân tích;
   - ảnh trang PDF quanh trang đang đọc (±2): mở lại là thấy ngay trang, PDF.js vẽ xong thì thay bằng bản thật.
   Chỉ là bộ nhớ đệm: hỏng/thiếu thì làm lại như cũ. Giới hạn ~200 MB, đầy thì xoá mục lâu chưa dùng (LRU).
   Đổi cách phân tích (KeepitDocumentRenderers.cacheVersion) → khoá khác, mục cũ bị dọn. Tệp đã xoá vĩnh viễn → xoá mục. */
(() => {
  const NAME = 'keepit-documents-cache', CAP = 200 * 1024 * 1024, AROUND = 2;
  let dbPromise = null;
  const done = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const finished = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error); });
  function db() {
    return dbPromise ||= new Promise((resolve, reject) => {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => { const d = request.result; d.createObjectStore('parsed', { keyPath:'key' }); d.createObjectStore('lru', { keyPath:'key' }); };
      request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); dbPromise = null; }; resolve(request.result); }; request.onerror = () => reject(request.error);
    }).catch(error => { dbPromise = null; throw error; });
  }
  async function read(key) {
    try {
      const d = await db(), tx = d.transaction(['parsed', 'lru'], 'readwrite'), row = await done(tx.objectStore('parsed').get(key));
      if (row) tx.objectStore('lru').put({ key, id:row.id, size:row.size, usedAt:Date.now() });
      await finished(tx); return row?.data || null;
    } catch { return null; }
  }
  async function write(key, id, data, size, drop = () => false) {
    try {
      if (!(size > 0) || size > CAP / 4) return;
      const d = await db(); let tx = d.transaction(['parsed', 'lru'], 'readwrite');
      tx.objectStore('parsed').put({ key, id, size, data }); tx.objectStore('lru').put({ key, id, size, usedAt:Date.now() });
      await finished(tx);
      tx = d.transaction(['parsed', 'lru'], 'readwrite');
      const rows = (await done(tx.objectStore('lru').getAll())).sort((a, b) => a.usedAt - b.usedAt);
      let total = rows.reduce((n, row) => n + (row.size || 0), 0);
      const remove = row => { tx.objectStore('parsed').delete(row.key); tx.objectStore('lru').delete(row.key); total -= row.size || 0; };
      for (const row of rows) if (row.key !== key && drop(row.key)) remove(row);
      for (const row of rows) { if (total <= CAP) break; if (row.key !== key && !drop(row.key)) remove(row); }
      await finished(tx);
    } catch { /* bộ nhớ đầy / bị chặn → chỉ không có cache */ }
  }
  // key = "<id>|<kind>|<bytes>|<cacheVersion>"; ảnh trang = key + "#<trang>"
  const get = key => read(key), put = (key, id, data, size) => write(key, id, data, size);
  const getPage = (key, page) => read(`${key}#${page}`);
  // chỉ giữ ảnh các trang quanh trang vừa vẽ (±2) của cùng tệp
  const putPage = (key, id, page, blob) => write(`${key}#${page}`, id, blob, blob?.size, other => other.startsWith(key + '#') && Math.abs(+other.slice(key.length + 1) - page) > AROUND);
  // Giữ lại mục của tài liệu còn trong thư viện hoặc Thùng rác; còn lại (đã xoá vĩnh viễn, bản cũ) thì xoá.
  async function keepOnly(validKeys) {
    try {
      const keep = new Set(validKeys), d = await db(), tx = d.transaction(['parsed', 'lru'], 'readwrite');
      for (const key of await done(tx.objectStore('lru').getAllKeys())) if (!keep.has(String(key).split('#')[0])) { tx.objectStore('parsed').delete(key); tx.objectStore('lru').delete(key); }
      await finished(tx);
    } catch {}
  }
  globalThis.KeepitDocumentsCache = Object.freeze({ get, put, getPage, putPage, keepOnly });
})();
