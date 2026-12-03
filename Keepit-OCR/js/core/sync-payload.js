// Portable schema v1. Explicit allowlists only; malformed/oversized inputs stay pending.
(() => {
  'use strict';
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const object = value => { if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) fail('payload-object'); return value; };
  const text = value => { if (typeof value !== 'string' || value.length > 2000000) fail('payload-text'); return value; };
  const number = value => { if (typeof value !== 'number' || !Number.isFinite(value)) fail('payload-number'); return value; };
  const bool = value => { if (typeof value !== 'boolean') fail('payload-boolean'); return value; };
  const list = fn => value => { if (!Array.isArray(value) || value.length > 100000) fail('payload-list'); return value.map(fn); };
  const pick = fields => value => {
    object(value); const out = {};
    for (const [key, fn] of Object.entries(fields)) if (Object.hasOwn(value, key) && value[key] !== undefined) out[key] = fn(value[key]);
    return out;
  };
  const map = (pattern, fn) => value => {
    object(value); const out = Object.create(null), entries = Object.entries(value);
    if (entries.length > 100000) fail('payload-map');
    for (const [key, item] of entries) { if (!pattern.test(key)) fail('payload-map-key'); out[key] = fn(item); }
    return out;
  };
  const nullable = fn => value => value === null ? null : fn(value);
  const url = value => {
    text(value); if (value.length > 8192) fail('payload-url');
    let result; try { result = new URL(value); } catch { fail('payload-url'); }
    if (!['https:', 'http:'].includes(result.protocol) || result.username || result.password ||
        [...result.searchParams.keys()].some(key => /(?:token|secret|password|passwd|authorization|credential|signature|session|api[-_]?key|access[-_]?key|^sig$|^key$|^code$|^auth$|^jwt$)/i.test(key))) fail('payload-private-url');
    result.hash = ''; return result.href;
  };
  const sourceId = value => { if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{6,256}$/.test(value)) fail('payload-source-id'); return value; };
  function studySource(id, value, hint) {
    if (/^web-[0-9a-f]{1,8}$/.test(id)) return { kind:'web', url:url(value?.url || hint?.url || '') };
    return { kind:'youtube', videoId:sourceId(id) };
  }
  const studyIdentity = source => source.kind === 'web' ? 'web:' + source.url : 'youtube:' + source.videoId;
  const segment = pick({ page:number, index:number, paragraphIndex:number, logicalParagraph:bool, start:number, end:number, quote:text });
  const anchor = pick({ documentId:text, page:number, fileLevel:bool, legacyId:text, segments:list(segment) });
  const review = pick({ dueAt:number, intervalDays:number, easeFactor:number, reps:number, lapses:number, reviewedAt:number });
  const noteFields = { quote:text, note:text, contextNote:text, title:text, hostname:text, prefix:text, suffix:text, color:text, tags:list(text), createdAt:number, updatedAt:number, deletedAt:number, pageOrder:number, dictionaryOnly:bool, review };
  const numericMap = map(/^\d+$/, number), progress = pick({ current:number, solved:list(number) });
  const errorType = /^(?:rule|spelling|punctuation|grammar|word_form|word_order|typo|missing|extra|case|accent|other|[A-Za-z_-]{1,48})$/;
  const context = pick({ before:text, typed:text, after:text, expected:text, target:text, lastAt:number });
  const wordStats = pick({ version:number, words:map(/^w:.{1,256}$/u, pick({
    word:text, errors:number, corrections:number, lastErrorType:text, lastResult:text, lastAt:number,
    variants:map(/^v:.{0,256}$/u, pick({ text, count:number, typeCounts:map(errorType,number) })),
    occurrences:map(/^o:\d+:\d+:.{1,256}$/u, pick({ pending:bool, wrongStreak:number, errorType:text })),
    typeCounts:map(errorType,number), typeFixes:map(errorType,number), errorContext:nullable(context), errorExamples:map(errorType,context)
  })) });
  const lesson = pick({ version:number, title:text, titleUpdatedAt:number, current:number, solved:list(number), totalCount:number,
    progressByMode:pick({ typing:progress, speaking:progress }), notes:map(/^\d+$/, pick({ note:text })), lessonNote:text,
    unifiedScores:pick({ typing:numericMap, speaking:numericMap }), wrongWordStats:wordStats, speakingWrongWordStats:wordStats });
  const session = pick({ title:text, currentIndex:number, totalCount:number, solvedCount:number, updatedAt:number, status:text, deletedAt:number });
  const meta = pick({ name:text, title:text, type:text, image:bool, format:text, bytes:number, pages:number, at:number, opened:number, imported:number, width:number, height:number, scan:bool, deletedAt:nullable(number) });
  const ocrResult = pick({ text, edited:bool, mode:text, boxes:list(pick({ text, rect:value => { const a=list(number)(value); if(a.length!==4)fail('payload-rect'); return a; } })) });
  const canonical = value => JSON.stringify(value, function(key, item) {
    if (item && typeof item === 'object' && !Array.isArray(item)) return Object.fromEntries(Object.keys(item).sort().map(k => [k,item[k]]));
    return item;
  });
  const digest = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', value))].map(x => x.toString(16).padStart(2,'0')).join('');
  const hash = value => digest(new TextEncoder().encode(canonical(value)));
  function project(type, id, value, { deleted = false, parentId = null, source = null } = {}) {
    text(id); if (!id) fail('payload-id');
    if (['annotation','document','document-note','ocr','favorite-note'].includes(type) && !/^[A-Za-z0-9_.:-]{1,512}$/.test(id)) fail('payload-id');
    if (parentId !== null && (typeof parentId !== 'string' || !/^[A-Za-z0-9_.:-]{1,512}$/.test(parentId))) fail('payload-parent');
    let entityId = id, data = null, ref = null;
    if (type === 'study-lesson' || type === 'study-session') {
      const split = type === 'study-session' ? /^(web|youtube):(.+)$/.exec(id) : null;
      if (type === 'study-session' && !split) fail('payload-source-id');
      const sid = split ? split[2] : id; ref = studySource(sid, value, source);
      if (split && split[1] !== (ref.kind === 'web' ? 'web' : 'youtube')) fail('payload-source-id');
      entityId = studyIdentity(ref);
    } else if (type === 'favorite-page') entityId = url(id);
    else if (type === 'favorite-media') {
      if (id.startsWith('video:')) entityId = 'video:' + sourceId(id.slice(6));
      else if (id.startsWith('url:')) entityId = 'url:' + url(id.slice(4));
      else fail('payload-source-id');
    } else if (!['annotation','document','document-note','ocr','favorite-note'].includes(type)) fail('payload-type');
    if (!deleted) {
      if (value === undefined || value === null) fail('payload-missing-source');
      if (type === 'annotation') {
        data = pick(noteFields)(value);
        // Only public HTTP(S) thumbnail references travel, never data URLs/cache or credential-bearing URLs.
        if(value.thumbnailUrl){try{data.thumbnailUrl=url(value.thumbnailUrl);}catch{}}
        if (value.documentAnchor) { data.documentAnchor = anchor(value.documentAnchor); if (!data.documentAnchor.documentId || data.documentAnchor.documentId !== parentId) fail('payload-anchor'); data.source = { kind:'document', documentId:data.documentAnchor.documentId }; }
        else data.source = { kind:'web', url:url(value.url) };
        if (value._keepitDocumentTrash) data.parentDeleted = true;
      } else if (type === 'document') data = meta(value);
      else if (type === 'document-note') data = pick({ documentId:text, page:number, kind:text, quote:text, note:text, createdAt:number, updatedAt:number, segments:list(segment) })(value);
      else if (type === 'ocr') { if (value.schema !== undefined && value.schema !== 1) fail('payload-ocr-version'); data = pick({ documentId:text, page:number, schema:number, engine:text, updatedAt:number, result:ocrResult })(value); }
      else if (type === 'study-lesson') {
        if (value.version !== undefined && value.version !== 1) fail('payload-lesson-version');
        for (const stats of [value.wrongWordStats,value.speakingWrongWordStats]) if (stats && stats.version !== 3) fail('payload-stats-version');
        data = { ...lesson(value), source:ref };
      }
      else if (type === 'study-session') { if (value.version !== undefined && value.version !== 1) fail('payload-session-version'); data = { ...session(value), source:ref }; }
      else if (type === 'favorite-media') data = pick({ title:text, channel:text, addedAt:number })(value);
      else data = {};
      if (['document-note','ocr'].includes(type) && (!data.documentId || data.documentId !== parentId)) fail('payload-parent');
    }
    return { schema:1, entityType:type, entityId, parentId:parentId || null, operation:deleted ? 'delete' : 'upsert', data };
  }
  // Incoming records must round-trip EXACTLY through the portable allowlist.
  // Unlike outgoing projection, unknown fields are rejected, never silently applied.
  function validate(record) {
    let nodes = 0;
    function json(value, depth = 0) {
      if (++nodes > 200000 || depth > 32) fail('payload-complexity');
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
      if (typeof value === 'number' && Number.isFinite(value)) return;
      if (Array.isArray(value)) { if (value.length > 100000) fail('payload-list'); for (const item of value) json(item, depth + 1); return; }
      object(value); for (const item of Object.values(value)) json(item, depth + 1);
    }
    json(record); object(record);
    if (!['upsert','delete'].includes(record.operation)) fail('payload-operation');
    const { entityType:type, entityId:id, parentId, data } = record;
    let localId = id, value = data, source = null;
    if (type === 'study-lesson' || type === 'study-session') {
      if (typeof id !== 'string') fail('payload-source-id');
      if (id.startsWith('web:')) { source = { url:id.slice(4) }; localId = type === 'study-session' ? 'web:web-0' : 'web-0'; value = data && { ...data, url:source.url }; }
      else if (id.startsWith('youtube:')) localId = type === 'study-session' ? id : id.slice(8);
      else fail('payload-source-id');
    } else if (type === 'annotation' && data) {
      if (data.source?.kind === 'web') value = { ...data, url:data.source.url };
      else if (data.source?.kind !== 'document') fail('payload-source');
      if (data.parentDeleted) value = { ...value, _keepitDocumentTrash:parentId };
    } else if (['favorite-page','favorite-note'].includes(type)) value = id;
    const expected = project(type, localId, value, { deleted:record.operation === 'delete', parentId, source });
    if (type === 'document' && record.operation === 'upsert') {
      const file = data?.file;
      if (!file || Object.keys(file).sort().join(',') !== 'bytes,mime,sha256' || !/^[a-f0-9]{64}$/.test(file.sha256) ||
          !Number.isSafeInteger(file.bytes) || file.bytes < 0 || file.bytes > 64 * 1024 * 1024 || typeof file.mime !== 'string' || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.mime)) fail('payload-file');
      if (data.bytes !== undefined && data.bytes !== file.bytes) fail('payload-file-size');
      expected.data.file = { ...file };
    }
    if (canonical(record) !== canonical(expected)) fail('payload-nonportable-fields');
    if (new TextEncoder().encode(canonical(record)).byteLength > 8 * 1024 * 1024) fail('payload-size');
    return structuredClone(expected);
  }
  // JS stays the reference; core-engine.js may route each call to keepit-core (WASM).
  const route = globalThis.KeepitCoreEngine?.route || ((_, fn) => fn);
  globalThis.KeepitSyncPayload = Object.freeze({ project:route('payload.project', project), canonical:route('payload.canonical', canonical),
    hash:route('payload.hash', hash), digest:route('payload.digest', digest), validate:route('payload.validate', validate) });
})();
