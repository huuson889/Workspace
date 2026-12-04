// Local, read-only document renderers. Untrusted Office HTML/CSS is sanitised before it can reach the UI.
(() => {
  'use strict';
  const base = new URL('../../vendor/', document.currentScript.src), MAX_PAGES = 2000, MAX_EXPANDED = 160 * 1024 * 1024;
  let pdfModule, officeModule;
  const pdfLibrary = () => pdfModule ||= import(new URL('pdfjs/pdf.mjs', base).href).then(pdf => { pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.mjs', base).href; return pdf; });
  const officeLibrary = () => officeModule ||= import(new URL('office/office.mjs', base).href);
  const px = value => { const n=Number(value);if(!Number.isFinite(n)||n<=0||n>4000000)throw new Error('documentsPageLimit');return n; };
  function cleanDeclarations(style) {
    for (const name of [...style]) {
      const value = style.getPropertyValue(name);
      if (/^(behavior|-moz-binding|cursor)$/i.test(name) || /expression\s*\(|@import|javascript:|https?:|\/\//i.test(value) || (/url\s*\(/i.test(value) && !/^\s*url\(["']?(?:data:(?:image|font|application\/(?:font|x-font|vnd\.ms-fontobject))|blob:)/i.test(value))) style.removeProperty(name);
      if (name === 'position' && !['relative', 'absolute', 'static'].includes(value)) style.setProperty(name, 'absolute');
    }
  }
  function safeStyles(text) {
    const sheet = new CSSStyleSheet();
    try { sheet.replaceSync(String(text).replace(/@import[^;]+;/gi, '')); } catch { return ''; }
    const output = [];
    for (const rule of sheet.cssRules) {
      if (rule.type === CSSRule.STYLE_RULE) {
        cleanDeclarations(rule.style);
        const selectors = rule.selectorText.split(',').filter(x => !/:has\(|:host|:root|html|body/i.test(x)).map(x => '.docsSource ' + x.trim());
        if (selectors.length) output.push(`${selectors.join(',')}{${rule.style.cssText}}`);
      } else if (rule.type === CSSRule.FONT_FACE_RULE) { cleanDeclarations(rule.style); if (/data:|blob:/.test(rule.style.getPropertyValue('src'))) output.push(rule.cssText); }
    }
    return output.join('\n');
  }
  function sanitizeOffice(html, purify, docxMarkers = false) {
    const fragment = purify.sanitize(html, { RETURN_DOM_FRAGMENT:true, IN_PLACE:!!html?.nodeType, ALLOW_DATA_ATTR:false, ADD_ATTR:docxMarkers?['data-kp-p','data-kp-draw','data-kp-index','data-kp-columns']:[], USE_PROFILES:{ html:true, svg:true, svgFilters:false }, FORBID_TAGS:['script','iframe','object','embed','link','meta','form','input','button','textarea','select','audio','video','foreignObject','style'], FORBID_ATTR:['srcdoc','action','formaction','autofocus'] });
    for (const el of fragment.querySelectorAll('*')) {
      if (el.hasAttribute('style')) cleanDeclarations(el.style);
      el.removeAttribute('id');
      for (const attr of ['src','href','xlink:href']) {
        const value = el.getAttribute(attr); if (!value) continue;
        if (el.localName === 'a') { el.removeAttribute(attr); continue; }
        if (!/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(value) && !/^blob:/.test(value) && !/^#[\w-]+$/.test(value)) el.removeAttribute(attr);
      }
    }
    return fragment;
  }
  function attachBlocks(root, page, texts, edgePositions=[]) {
    const candidates = [...root.querySelectorAll('p,td,h1,h2,h3,h4,h5,h6,li,[data-kp-textbox] > div > div')].filter(el => !el.querySelector('p,td,li') && el.textContent.trim());
    if (!candidates.length) for (const el of root.querySelectorAll('div')) if (!el.querySelector('div,p,table,svg,img') && el.textContent.trim()) candidates.push(el);
    const bounds=root.getBoundingClientRect(),height=Math.max(1,bounds.height);
    for (const el of candidates) {
      const text = el.textContent.replace(/\s+/g, ' ').trim(); if (!text) continue;
      const index = texts.length, rect=el.getBoundingClientRect(), skip=!!el.closest('header,footer,[class*="header" i],[class*="footer" i]');
      el.classList.add('para'); el.dataset.page = page; el.dataset.i = index; el.dataset.paragraphIndex = index; el.dataset.paragraphStart = 'true';
      if(skip)el.dataset.readerSkip='true';
      if(bounds.height>0){const edgeTop=Math.max(0,Math.min(1,(rect.top-bounds.top)/height)),edgeBottom=Math.max(0,Math.min(1,(rect.bottom-bounds.top)/height));el.dataset.edgeTop=edgeTop;el.dataset.edgeBottom=edgeBottom;edgePositions[index]={edgeTop,edgeBottom,skip};}
      const en = document.createElement('span'); en.className = 'en'; while (el.firstChild) en.append(el.firstChild); el.append(en); texts.push(text);
    }
  }
  const normPdfText = value => String(value || '').replace(/[\u00ad\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  function reconstructPdfParagraphs(items, viewport, pageWidth) {
    const fragments = [];
    for (let index = 0; index < items.length; index++) {
      const item = items[index], rawText = String(item?.str || ''), text = normPdfText(rawText);
      if (!text) continue;
      const transform = item.transform || [1, 0, 0, 1, 0, 0], point = viewport.convertToViewportPoint(transform[4] || 0, transform[5] || 0);
      const fontSize = Math.max(1, Math.hypot(transform[2] || 0, transform[3] || 0) || item.height || 10);
      const width = Math.max(0, Math.abs(Number(item.width) || 0)), rtl = item.dir === 'rtl';
      const left = rtl ? point[0] - width : point[0], right = rtl ? point[0] : point[0] + width;
      fragments.push({ index, text, rawText, x:point[0], y:point[1], left, right, top:point[1] - fontSize, bottom:point[1] + fontSize * .2, fontSize, angle:Math.atan2(transform[1] || 0, transform[0] || 1), rtl });
    }
    if (!fragments.length) return { paragraphs:[], fragmentToParagraph:[] };
    const ordered = fragments.slice().sort((a,b) => a.y-b.y || a.left-b.left || a.index-b.index), lines = [];
    for (const part of ordered) {
      const tolerance = Math.max(2, part.fontSize * .35);
      let line = null, best = Infinity;
      for (const candidate of lines) {
        const delta = Math.abs(candidate.y - part.y), angle = Math.abs(candidate.angle - part.angle);
        const gap = part.left - candidate.right, lineGapLimit = Math.min(Math.max(16, part.fontSize * 2), pageWidth * .08);
        if (delta <= Math.max(tolerance, candidate.fontSize * .35) && angle < .12 && gap <= lineGapLimit && gap >= -Math.max(part.fontSize * 4, 24) && delta < best) { line=candidate;best=delta; }
      }
      if (!line) { line={parts:[],y:part.y,left:part.left,right:part.right,top:part.top,bottom:part.bottom,fontSize:part.fontSize,angle:part.angle,rtl:part.rtl};lines.push(line); }
      line.parts.push(part);line.left=Math.min(line.left,part.left);line.right=Math.max(line.right,part.right);line.top=Math.min(line.top,part.top);line.bottom=Math.max(line.bottom,part.bottom);line.fontSize=Math.max(line.fontSize,part.fontSize);
    }
    const lineText = line => {
      const parts=line.parts.slice().sort((a,b)=>line.rtl?b.left-a.left:a.left-b.left);let out='',previous=null;
      for(const part of parts){let value=part.text;if(previous&&out&&!/\s$/.test(out)&&!/^\s/.test(value)&&part.left-previous.right>Math.max(1.5,part.fontSize*.18))out+=' ';out+=value;previous=part;}
      return normPdfText(out);
    };
    for(const line of lines){line.parts.sort((a,b)=>a.left-b.left);line.text=lineText(line);line.x=line.left;line.top=Math.min(line.top,line.y-line.fontSize);line.bottom=Math.max(line.bottom,line.y+line.fontSize*.2);}
    // Repeated aligned narrow cells identify a table row more reliably than isolated x-gaps.
    const visualRows=[];
    for(const line of lines.slice().sort((a,b)=>a.y-b.y||a.left-b.left)){
      const tolerance=Math.max(3,line.fontSize*.6);let row=visualRows.at(-1);
      if(!row||Math.abs(row.y-line.y)>Math.max(tolerance,row.fontSize*.6)){row={y:line.y,top:line.top,bottom:line.bottom,fontSize:line.fontSize,lines:[]};visualRows.push(row);}
      row.lines.push(line);row.top=Math.min(row.top,line.top);row.bottom=Math.max(row.bottom,line.bottom);row.fontSize=Math.max(row.fontSize,line.fontSize);
    }
    function cellsForRow(row){
      const sourceParts=row.lines.flatMap(line=>line.parts),parts=[];
      for(const part of sourceParts){
        const raw=String(part.rawText||part.text||''),segments=raw.split(/[ \t]{2,}/).map(normPdfText).filter(Boolean),width=Math.max(0,part.right-part.left);
        if(segments.length<2){parts.push(part);continue;}
        let cursor=0;
        for(const text of segments){const start=raw.indexOf(text,cursor);if(start<0){parts.push(part);break;}const end=start+text.length,left=part.left+width*start/Math.max(1,raw.length),right=part.left+width*end/Math.max(1,raw.length);parts.push({...part,text,left,right,cellApprox:true});cursor=end;}
      }
      parts.sort((a,b)=>a.left-b.left);const groups=[];let group=[];
      for(const part of parts){const previous=group.at(-1);if(group.length&&part.left-previous.right>Math.max(24,part.fontSize*2.2)){groups.push(group);group=[];}group.push(part);}
      if(group.length)groups.push(group);
      return groups.map(parts=>({parts,text:lineText({parts,rtl:parts[0]?.rtl}),left:parts[0].left,right:parts.at(-1).right,approximate:parts.some(part=>part.cellApprox)}));
    }
    for(const row of visualRows){row.cells=cellsForRow(row);const first=row.cells[0],second=row.cells[1],secondWidth=second?second.right-second.left:Infinity,firstWidth=first?first.right-first.left:0;
      row.tableCandidate=row.cells.length>=3||(row.cells.length>=2&&secondWidth<=Math.max(pageWidth*.3,row.fontSize*8)&&secondWidth<=firstWidth*.85);
    }
    const tableRuns=[];const usedRows=new Set();
    for(let i=0;i<visualRows.length;i++){
      const first=visualRows[i];if(!first.tableCandidate||usedRows.has(first))continue;
      const run=[first];let last=first,evidence=1,missingCellRows=0;
      for(let j=i+1;j<visualRows.length;j++){
        const next=visualRows[j],gap=next.top-last.bottom,tolerance=Math.max(12,first.fontSize*1.5),cellTolerance=Math.max(18,first.fontSize*2);
        if(gap>Math.max(18,first.fontSize*2.6)||Math.abs(next.cells[0]?.left-first.cells[0].left)>tolerance)break;
        if(next.tableCandidate){
          if(!next.cells[1].approximate&&!first.cells[1].approximate&&Math.abs(next.cells[1].left-first.cells[1].left)>cellTolerance)break;
          run.push(next);last=next;evidence++;missingCellRows=0;
        }else if(next.cells.length===1&&missingCellRows===0){run.push(next);last=next;missingCellRows++;}
        else break;
      }
      if(evidence<2)continue;
      const tolerance=Math.max(12,first.fontSize*1.5),prefix=[];
      for(let j=i-1;j>=0&&prefix.length<2;j--){
        const row=visualRows[j],gap=(prefix[0]||first).top-row.bottom,cell=row.cells[0],text=cell?.text||'';
        const trailingCode=/^(.+?)\s+([A-Z][A-Z0-9-]{0,5}|-)$/u.test(text),aligned=cell&&Math.abs(cell.left-first.cells[0].left)<=tolerance;
        if(row.cells.length!==1||!aligned||!trailingCode||gap>Math.max(18,first.fontSize*2.6))break;
        prefix.unshift(row);
      }
      const complete=[...prefix,...run],tableId=tableRuns.length+1,secondColumnX=first.cells[1].left;
      for(const row of complete){
        if(row.cells.length===1&&prefix.includes(row)){
          const match=row.cells[0].text.match(/^(.+?)\s+([A-Z][A-Z0-9-]{0,5}|-)$/u);
          if(match){const left=row.cells[0],code=match[2];row.cells=[{...left,text:normPdfText(match[1])},{parts:[],text:code,left:secondColumnX,right:secondColumnX+Math.max(row.fontSize,code.length*row.fontSize*.55)}];}
        }
        row.tableId=tableId;row.tableText=row.cells.map(cell=>cell.text).filter(Boolean).join(' | ');usedRows.add(row);
      }
      tableRuns.push(complete);
    }
    const replacedLines=new Map();
    for(const run of tableRuns)for(const row of run){
      const parts=row.lines.flatMap(line=>line.parts),synthetic={parts,text:row.tableText,x:row.cells[0].left,left:row.cells[0].left,right:row.cells.at(-1).right,y:row.y,top:row.top,bottom:row.bottom,fontSize:row.fontSize,angle:row.lines[0]?.angle||0,rtl:false,tableId:row.tableId};
      for(const line of row.lines)replacedLines.set(line,synthetic);
    }
    const workingLines=[],seenTableRows=new Set();
    for(const line of lines){const replacement=replacedLines.get(line);if(!replacement)workingLines.push(line);else if(!seenTableRows.has(replacement)){workingLines.push(replacement);seenTableRows.add(replacement);}}
    // A wide, stable gutter plus vertically overlapping text lines is a stronger two-column signal than x-position alone.
    const starts=workingLines.map(line=>line.left).sort((a,b)=>a-b);let split=null,largest=0;
    for(let i=1;i<=starts.length-2;i++){const gap=starts[i]-starts[i-1];if(gap>largest&&gap>=Math.max(32,pageWidth*.12)){largest=gap;split=(starts[i]+starts[i-1])/2;}}
    let columns=null;
    if(split!=null){const left=workingLines.filter(line=>line.left<split),right=workingLines.filter(line=>line.left>=split);if(left.length>=2&&right.length>=2){const overlap=Math.min(Math.max(...left.map(x=>x.bottom)),Math.max(...right.map(x=>x.bottom)))-Math.max(Math.min(...left.map(x=>x.top)),Math.min(...right.map(x=>x.top)));if(overlap>Math.min(Math.max(...left.map(x=>x.bottom))-Math.min(...left.map(x=>x.top)),Math.max(...right.map(x=>x.bottom))-Math.min(...right.map(x=>x.top)))*.25)columns=[left,right];}}
    const readingLines=columns?columns.flatMap((column,columnIndex)=>column.sort((a,b)=>a.y-b.y||a.left-b.left).map(line=>({...line,columnIndex}))):workingLines.sort((a,b)=>a.y-b.y||a.left-b.left);
    const paragraphs=[];let current=null;
    const bullet=/^(?:[•◦▪‣*-]|\d{1,3}[.)]|\([a-z0-9]+\))\s/i;
    for(const line of readingLines){if(!line.text)continue;const previous=current?.lines.at(-1),gap=previous?line.top-previous.bottom:Infinity;
      const sameTable=Boolean(line.tableId&&current?.tableId===line.tableId),tableBoundary=Boolean(line.tableId)!==Boolean(current?.tableId)||(line.tableId&&current?.tableId&&line.tableId!==current.tableId);
      const fontBreak=previous&&Math.abs(line.fontSize-previous.fontSize)>Math.max(1.5,previous.fontSize*.2);
      const newParagraph=!sameTable&&(tableBoundary||!current||!previous||line.columnIndex!==previous.columnIndex||gap>Math.max(5,line.fontSize*.72)||fontBreak||bullet.test(line.text));
      if(newParagraph){current={text:line.text,lines:[line],items:[],tableId:line.tableId||0,rows:line.tableId?[line.text]:[]};paragraphs.push(current);}else{
        if(sameTable){current.text+='\n'+line.text;current.rows.push(line.text);}
        else{const last=current.text;if(/(?:[A-Za-z]{3,})[-\u2010\u00ad]$/.test(last)&&/^[a-z]/.test(line.text))current.text=last.slice(0,-1)+line.text;else current.text=normPdfText(last+' '+line.text);}
        current.lines.push(line);
      }
      current.items.push(...line.parts.map(part=>part.index));
    }
    const fragmentToParagraph=Array(items.length).fill(-1);
    const clean=paragraphs.map((paragraph,index)=>{for(const fragment of paragraph.items)fragmentToParagraph[fragment]=index;const text=paragraph.tableId?paragraph.rows.map(normPdfText).filter(Boolean).join('\n'):normPdfText(paragraph.text),top=Math.min(...paragraph.lines.map(line=>line.top)),bottom=Math.max(...paragraph.lines.map(line=>line.bottom)),height=Math.max(1,viewport.height);return {text,items:paragraph.items,edgeTop:Math.max(0,Math.min(1,top/height)),edgeBottom:Math.max(0,Math.min(1,bottom/height)),...(paragraph.tableId?{isTable:true,rows:paragraph.rows.map(normPdfText).filter(Boolean)}:{})};}).filter(paragraph=>paragraph.text);
    // Filtering is normally a no-op; rebuild indices defensively if an empty paragraph was discarded.
    if(clean.length!==paragraphs.length){fragmentToParagraph.fill(-1);clean.forEach((p,i)=>p.items.forEach(index=>fragmentToParagraph[index]=i));}
    return {paragraphs:clean,fragmentToParagraph};
  }
  function mapPdfTextDivs(divTexts, itemTexts, fragmentToParagraph, paragraphCount) {
    let itemCursor = 0;
    return divTexts.map((value, currentIndex) => {
      const text = normPdfText(value);
      let itemIndex = currentIndex;
      if (normPdfText(itemTexts[currentIndex]) !== text) {
        for (let candidate = itemCursor; candidate < itemTexts.length; candidate++) {
          if (normPdfText(itemTexts[candidate]) === text) { itemIndex = candidate; break; }
        }
      }
      let paragraphIndex = fragmentToParagraph[itemIndex];
      if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) {
        paragraphIndex = fragmentToParagraph[Math.min(currentIndex, fragmentToParagraph.length - 1)];
      }
      if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) paragraphIndex = Math.max(0, paragraphCount - 1);
      itemCursor = Math.max(itemCursor, itemIndex + 1);
      return { itemIndex, paragraphIndex };
    });
  }
  async function checkedZip(blob, lib, kind) {
    if(!blob.size||blob.size>50*1024*1024)throw new Error('documentsArchiveLimit');
    const zip = await lib.JSZip.loadAsync(await blob.arrayBuffer()); let expanded = 0, count = 0;
    for (const item of Object.values(zip.files)) {
      if (++count > 12000 || (expanded += Number(item._data?.uncompressedSize) || 0) > MAX_EXPANDED || Number(item._data?.uncompressedSize) > 50 * 1024 * 1024) throw new Error('documentsArchiveLimit');
      const name=item.unsafeOriginalName||item.name;
      if(name.startsWith('/')||name.includes('\\')||name.split('/').includes('..'))throw new Error('documentsBadFile');
      if(/\.(xml|rels)$/i.test(name)){
        if(Number(item._data?.uncompressedSize)>8*1024*1024)throw new Error('documentsArchiveLimit');
        const text=await item.async('string');if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('documentsBadFile');
        if(kind==='docx'&&/\.rels$/i.test(name)){
          const doc=new DOMParser().parseFromString(text,'application/xml');
          if(doc.querySelector('parsererror'))throw new Error('documentsBadFile');
          for(const r of doc.documentElement.children)if(r.getAttribute('TargetMode')?.toLowerCase()==='external'&&!r.getAttribute('Type')?.endsWith('/hyperlink'))throw new Error('documentsBadFile');
        }
      }

    }
    return zip;
  }
  async function image(blob) {
    const url = URL.createObjectURL(blob), img = new Image(); img.src = url;
    try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw new Error('documentsBadImage'); }
    const pages = [{ width:px(img.naturalWidth), height:px(img.naturalHeight), texts:[] }];
    return { pages, kind:'image', image:true, sourceImage:img, async ocrCanvas(){const c=window.document.createElement('canvas');const scale=Math.min(1,Math.sqrt(16000000/(img.naturalWidth*img.naturalHeight)));c.width=Math.max(1,Math.floor(img.naturalWidth*scale));c.height=Math.max(1,Math.floor(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;}, async render(target) { const el = img.cloneNode(); el.className = 'actualImage'; el.draggable = false; target.replaceChildren(el); }, async thumbnail() { return drawImageThumb(img); }, dispose() { URL.revokeObjectURL(url); } };
  }
  function drawImageThumb(img) {
    const canvas = document.createElement('canvas'), ratio = Math.min(960 / img.naturalWidth, 1320 / img.naturalHeight, 1);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/png');
  }
  async function pdf(blob, hooks) {
    const lib = await pdfLibrary();
    const task = lib.getDocument({ data:new Uint8Array(await blob.arrayBuffer()), cMapUrl:new URL('pdfjs/cmaps/', base).href, cMapPacked:true, standardFontDataUrl:new URL('pdfjs/standard_fonts/', base).href, wasmUrl:new URL('pdfjs/wasm/', base).href, isEvalSupported:false, enableXfa:false, stopAtErrors:false, useWasm:true });
    let passwordProtected=false;
    task.onPassword = (update, reason) => { passwordProtected=true; Promise.resolve(hooks.password(reason)).then(value => { if (value === null) task.destroy(); else update(value); }).catch(() => task.destroy()); };
    task.onProgress = info => hooks.progress?.(Math.min(.25, info.total ? info.loaded / info.total * .25 : .05));
    let document;
    try { document = await task.promise; } catch (e) { await task.destroy(); throw e; }
    if (document.numPages > MAX_PAGES) { await document.destroy(); throw new Error('documentsPageLimit'); }
    const pages = [];
    // v3.5.768: đã phân tích lần trước (js/dashboard/documents-cache.js) → dùng lại chữ + bố cục, không đọc lại từng trang
    const cachedPages = hooks.cached?.kind === 'pdf' && hooks.cached.pages?.length === document.numPages ? hooks.cached.pages : null;
    if (cachedPages) pages.push(...cachedPages);
    else try {
      for (let index = 1; index <= document.numPages; index++) {
        hooks.check?.(); const page = await document.getPage(index), viewport = page.getViewport({ scale:1 }), content = await page.getTextContent();
        if(viewport.width>40000||viewport.height>40000)throw new Error('documentsPageLimit');
        const pdfItems = content.items.filter(x => typeof x?.str === 'string' && x.str.trim());
        const rebuilt = reconstructPdfParagraphs(pdfItems, viewport, viewport.width);
        pages.push({ width:viewport.width, height:viewport.height, texts:rebuilt.paragraphs.map(x => x.text), paragraphs:rebuilt.paragraphs, fragmentToParagraph:rebuilt.fragmentToParagraph, pdfItemTexts:pdfItems.map(x => x.str), textContent:content });
        hooks.progress?.(.25 + index / document.numPages * .7);
      }
    } catch (e) { await document.destroy(); throw e; }
    const jobs = new Set(), rasterJobs = new WeakMap(), detailJobs = new WeakMap(); let disposed = false;
    function rasterScale(target, spec) {
      const displayWidth = target.getBoundingClientRect().width || spec.width;
      const desired = displayWidth / spec.width * Math.min(2, Math.max(1, devicePixelRatio || 1));
      return Math.min(desired, 8192 / spec.width, 8192 / spec.height, Math.sqrt(3500000 / (spec.width * spec.height)));
    }
    function makeCanvas(spec, scale) {
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(spec.width * scale)); canvas.height = Math.max(1, Math.ceil(spec.height * scale));
      canvas.style.width = spec.width + 'px'; canvas.style.height = spec.height + 'px';
      return canvas;
    }
    return { kind:'pdf', pages, passwordProtected, sourceDocument:document, fromCache:!!cachedPages,
      cacheData() { return disposed || cachedPages ? null : { kind:'pdf', pages }; },
      async ocrCanvas(number, shortSide=1280){
        if(disposed)throw Error('cancelled');const page=await document.getPage(number),base=page.getViewport({scale:1});
        const scale=Math.min(shortSide/Math.min(base.width,base.height),Math.sqrt(16000000/(base.width*base.height))),viewport=page.getViewport({scale});
        const canvas=window.document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        const render=page.render({canvasContext:canvas.getContext('2d'),viewport});jobs.add(render);
        try{await render.promise;if(disposed)throw Error('cancelled');return canvas;}finally{jobs.delete(render);}
      },
      async refreshRaster(target, number) {
        if (disposed || !target.isConnected) return;
        const old = target.querySelector(':scope > canvas:not(.pdfDetail)'), spec = pages[number - 1];
        if (!old || !spec || !old.width) return;
        const scale = rasterScale(target, spec), desired = Math.ceil(spec.width * scale);
        rasterJobs.get(target)?.render?.cancel();
        const request = {}; rasterJobs.set(target, request);
        if (desired <= old.width * 1.15 && desired >= old.width * .65) { rasterJobs.delete(target); return; }
        const page = await document.getPage(number);
        if (disposed || !target.isConnected || rasterJobs.get(target) !== request || target.querySelector(':scope > canvas:not(.pdfDetail)') !== old) return;
        const canvas = makeCanvas(spec, scale), viewport = page.getViewport({ scale:1 });
        const render = page.render({ canvasContext:canvas.getContext('2d'), viewport, transform:[scale,0,0,scale,0,0] });
        request.render = render; jobs.add(render);
        try {
          await render.promise;
          if (!disposed && target.isConnected && rasterJobs.get(target) === request && target.querySelector(':scope > canvas:not(.pdfDetail)') === old) {
            old.replaceWith(canvas); old.width = old.height = 0;
          }
        } catch (error) { if (error?.name !== 'RenderingCancelledException') throw error; }
        finally { jobs.delete(render); if (rasterJobs.get(target) === request) rasterJobs.delete(target); }
      },
      async refreshDetail(target, number, stage) {
        if (disposed || !target.isConnected) return;
        const base = target.querySelector(':scope > canvas:not(.pdfDetail)'), spec = pages[number - 1];
        if (!base || !spec || !base.width) return;
        detailJobs.get(target)?.render?.cancel();
        const request = {}; detailJobs.set(target, request);
        const rect = target.getBoundingClientRect(), view = stage.getBoundingClientRect(), cssScale = rect.width / spec.width;
        const left = Math.max(rect.left, view.left), top = Math.max(rect.top, view.top);
        const right = Math.min(rect.right, view.right), bottom = Math.min(rect.bottom, view.bottom);
        const clear = () => { const old = target.querySelector(':scope > .pdfDetail'); if(old){old.remove();old.width=old.height=0;} };
        if (right <= left || bottom <= top || !cssScale || cssScale * Math.min(2,Math.max(1,devicePixelRatio||1)) <= base.width / spec.width * 1.15) { clear(); return; }
        const x=(left-rect.left)/cssScale, y=(top-rect.top)/cssScale, w=(right-left)/cssScale, h=(bottom-top)/cssScale;
        const scale=Math.min(cssScale*Math.min(2,Math.max(1,devicePixelRatio||1)),4096/w,4096/h,Math.sqrt(3500000/(w*h)));
        const page=await document.getPage(number);
        if(disposed||!target.isConnected||detailJobs.get(target)!==request)return;
        const canvas=window.document.createElement('canvas');canvas.className='pdfDetail';
        canvas.width=Math.max(1,Math.ceil(w*scale));canvas.height=Math.max(1,Math.ceil(h*scale));
        Object.assign(canvas.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',pointerEvents:'none'});
        const render=page.render({canvasContext:canvas.getContext('2d'),viewport:page.getViewport({scale:1}),transform:[scale,0,0,scale,-x*scale,-y*scale]});
        request.render=render;jobs.add(render);
        try {
          await render.promise;
          if(!disposed&&target.isConnected&&detailJobs.get(target)===request){clear();const layer=target.querySelector(':scope > .pdfTextLayer');target.insertBefore(canvas,layer);}
        } catch(error){if(error?.name!=='RenderingCancelledException')throw error;}
        finally{jobs.delete(render);if(detailJobs.get(target)===request)detailJobs.delete(target);}
      },
      async render(target, number) {
        if (disposed) return; const page = await document.getPage(number), spec = pages[number - 1], viewport = page.getViewport({ scale:1 });
        const scale = rasterScale(target, spec), canvas = makeCanvas(spec, scale), layer = window.document.createElement('div'); layer.className = 'textLayer pdfTextLayer';
        layer.style.setProperty('--total-scale-factor', 1); layer.style.setProperty('--scale-factor', 1);
        target.replaceChildren(canvas, layer);
        // v3.5.768: ảnh trang đã lưu lần trước phủ lên trong lúc PDF.js đang vẽ (khỏi thấy trang trắng), vẽ xong thì gỡ
        let rendered = false, preview = null;
        void hooks.pageImage?.get(number).then(blob => {
          if (!blob || rendered || disposed || !target.isConnected) return;
          preview = window.document.createElement('img'); preview.className = 'pdfPreview'; preview.alt = ''; preview.src = URL.createObjectURL(blob);
          Object.assign(preview.style, { position:'absolute', left:'0', top:'0', width:spec.width + 'px', height:spec.height + 'px', pointerEvents:'none' });
          target.insertBefore(preview, layer);
        }).catch(() => {});
        const render = page.render({ canvasContext:canvas.getContext('2d'), viewport, transform:[scale,0,0,scale,0,0] }); jobs.add(render);
        const textLayer = new lib.TextLayer({ textContentSource:spec.textContent, container:layer, viewport }); jobs.add(textLayer);
        void render.promise.then(() => { rendered = true; if (preview) { URL.revokeObjectURL(preview.src); preview.remove(); preview = null; } if (!disposed && canvas.width) hooks.pageImage?.put(number, canvas); }, () => { rendered = true; if (preview) { URL.revokeObjectURL(preview.src); preview.remove(); preview = null; } });
        try {
          await Promise.all([render.promise, textLayer.render()]);
          const textDivs = textLayer.textDivs.filter(el => el.textContent.trim());
          const mapped = mapPdfTextDivs(textDivs.map(el => el.textContent), spec.pdfItemTexts, spec.fragmentToParagraph, spec.texts.length), seenParagraphs = new Set();
          for (let i = 0; i < textDivs.length; i++) {
            const el = textDivs[i], paragraphIndex = mapped[i].paragraphIndex;
            el.classList.add('para'); el.dataset.page = number; el.dataset.i = i; el.dataset.paragraphIndex = paragraphIndex;
            const paragraph=spec.paragraphs[paragraphIndex];if(Number.isFinite(paragraph?.edgeTop))el.dataset.edgeTop=paragraph.edgeTop;if(Number.isFinite(paragraph?.edgeBottom))el.dataset.edgeBottom=paragraph.edgeBottom;
            if (paragraph?.isTable) el.dataset.pdfTable = 'true';
            if (!seenParagraphs.has(paragraphIndex)) { el.dataset.paragraphStart = 'true'; seenParagraphs.add(paragraphIndex); }
            // Keep PDF.js' positioned text span untouched; its child owns marks and selections.
            const en = window.document.createElement('span'); en.className = 'en'; en.textContent = el.textContent; el.replaceChildren(en);
          }
        } finally { jobs.delete(render); jobs.delete(textLayer); }
      },
      async thumbnail(pageNumber = 1, {width=960,height=1320} = {}) { const index=Math.max(1,Math.min(pages.length,Math.round(+pageNumber)||1))-1,page=await document.getPage(index+1),spec=pages[index],vp=page.getViewport({scale:Math.min(width/spec.width,height/spec.height)}),c=window.document.createElement('canvas');c.width=Math.max(1,Math.ceil(vp.width));c.height=Math.max(1,Math.ceil(vp.height));const render=page.render({canvasContext:c.getContext('2d'),viewport:vp});jobs.add(render);try{await render.promise;return c.toDataURL('image/png');}finally{jobs.delete(render);} },
      dispose() { disposed = true; for (const job of jobs) { try { job.cancel(); } catch {} } jobs.clear(); void document.destroy(); }
    };
  }
  // v3.5.768: DOCX đã dàn trang lần trước → dựng lại trang từ HTML đã lưu (đã làm sạch lúc phân tích), bỏ qua giải nén + dàn trang

  /* v3.5.769: ảnh thu nhỏ DOCX / PPTX = chính trang / slide đã dựng (không còn chữ trơn vẽ lên nền trắng).
     Dựng trang vào một .docsSource ngoài màn hình (cùng CSS như trình đọc), chép kiểu đã tính của từng phần tử vào
     thuộc tính style, gói vào SVG <foreignObject> rồi vẽ lên canvas. Ảnh blob: đổi sang data: (ảnh SVG không tải tài nguyên ngoài).
     Lỗi bất kỳ → trả null để dùng ảnh chữ cũ. */
  const THUMB_PROPS = ['display','position','top','right','bottom','left','float','clear','box-sizing','width','height','min-width','min-height','max-width','max-height',
    'margin-top','margin-right','margin-bottom','margin-left','padding-top','padding-right','padding-bottom','padding-left',
    'border-top-width','border-right-width','border-bottom-width','border-left-width','border-top-style','border-right-style','border-bottom-style','border-left-style',
    'border-top-color','border-right-color','border-bottom-color','border-left-color','border-top-left-radius','border-top-right-radius','border-bottom-right-radius','border-bottom-left-radius',
    'border-collapse','border-spacing','table-layout','vertical-align','overflow-x','overflow-y','z-index','opacity','transform','transform-origin',
    'background-color','background-image','background-size','background-position','background-repeat',
    'color','font-family','font-size','font-weight','font-style','font-variant','line-height','letter-spacing','word-spacing','text-align','text-indent','text-transform',
    'text-decoration-line','text-decoration-color','text-decoration-style','white-space','word-break','overflow-wrap','direction','writing-mode','list-style-type','list-style-position',
    'flex-direction','flex-wrap','justify-content','align-items','align-content','align-self','flex-grow','flex-shrink','flex-basis','gap','order',
    'grid-template-columns','grid-template-rows','grid-column','grid-row','column-count','column-gap','object-fit','object-position','clip-path','mix-blend-mode','filter',
    'fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','font-kerning'];
  const THUMB_SKIP = { opacity:'1', transform:'none', filter:'none', 'clip-path':'none', 'mix-blend-mode':'normal', 'z-index':'auto', 'background-image':'none' };
  const blobToData = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
  async function inlineUrl(url) {
    if (!url || /^data:/i.test(url)) return url;
    if (!/^blob:/i.test(url)) return '';
    try { return await blobToData(await (await fetch(url)).blob()); } catch { return ''; }
  }
  async function visualThumbnail(render, spec, width, height) {
    const pw = Math.max(1, +spec?.width || 794), ph = Math.max(1, +spec?.height || 1123);
    const holder = document.createElement('div');
    holder.className = 'docsSource kpThumbSource';
    Object.assign(holder.style, { position:'fixed', left:'-100000px', top:'0', width:pw + 'px', height:ph + 'px', overflow:'hidden', pointerEvents:'none', contain:'strict', background:'#fff' });
    document.body.append(holder);
    try {
      await render(holder);
      await Promise.all([...holder.querySelectorAll('img')].map(img => img.decode?.().catch(() => {})));
      await document.fonts?.ready;
      const live = [holder, ...holder.querySelectorAll('*')], copy = holder.cloneNode(true), copies = [copy, ...copy.querySelectorAll('*')];
      if (copies.length !== live.length || live.length > 20000) return null;
      for (let i = 0; i < live.length; i++) {
        const el = copies[i];
        if (el.namespaceURI === 'http://www.w3.org/2000/svg' && el.localName !== 'svg') { el.removeAttribute('class'); for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name); continue; }   // hình SVG: thuộc tính tự đủ
        const cs = getComputedStyle(live[i]); let css = '';
        for (const prop of THUMB_PROPS) { const v = cs.getPropertyValue(prop); if (!v || THUMB_SKIP[prop] === v) continue; css += `${prop}:${v};`; }
        if (i === 0) css += 'position:relative;left:0;top:0;margin:0;';
        el.removeAttribute('class'); el.removeAttribute('id'); el.setAttribute('style', css);
        for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
        if (/^(script|iframe|object|embed|link|style)$/i.test(el.localName)) el.remove();
      }
      for (const img of copy.querySelectorAll('img')) { const src = await inlineUrl(img.currentSrc || img.getAttribute('src')); if (src) img.setAttribute('src', src); else img.remove(); img.removeAttribute('srcset'); }
      for (const img of copy.querySelectorAll('image')) { const href = img.getAttribute('href') || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href'); const src = await inlineUrl(href); if (src) img.setAttribute('href', src); else img.remove(); }
      for (const el of copy.querySelectorAll('[style*="url("]')) {
        const style = el.getAttribute('style'); let out = style;
        for (const m of style.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) { const data = await inlineUrl(m[1]); out = out.replace(m[0], data ? `url("${data}")` : 'none'); }
        el.setAttribute('style', out);
      }
      const scale = Math.min(width / pw, height / ph, 2), cw = Math.max(1, Math.round(pw * scale)), ch = Math.max(1, Math.round(ph * scale));
      const xhtml = new XMLSerializer().serializeToString(copy);
      const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="0 0 ${pw} ${ph}"><foreignObject x="0" y="0" width="${pw}" height="${ph}">${xhtml}</foreignObject></svg>`;
      const img = new Image(); img.decoding = 'async';
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);   // data: (không phải blob:) — Chrome mới không "nhuộm bẩn" canvas
      await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(img, 0, 0, cw, ch);
      const data = canvas.toDataURL('image/jpeg', .86);
      return data.length > 64 ? data : null;
    } catch { return null; }
    finally { holder.remove(); }
  }
  function withVisualThumbnail(engine) {
    const textThumb = engine.thumbnail.bind(engine);
    engine.thumbnail = async (pageNumber = 1, { width = 960, height = 1320 } = {}) => {
      const n = Math.max(1, Math.min(engine.pages.length, Math.round(+pageNumber) || 1));
      return (await visualThumbnail(target => engine.render(target, n), engine.pages[n - 1], width, height)) || textThumb(n, { width, height });
    };
    return engine;
  }
  function officeEngine(kind, pages, nodes, css, layoutReport, fromCache) {
    let styleNode = null;
    if (css) { styleNode = document.createElement('style'); styleNode.textContent = css; document.head.append(styleNode); }
    return { kind, pages, layoutReport, fromCache,
      async render(target, page) { target.replaceChildren(nodes[page - 1].cloneNode(true)); },
      async thumbnail(pageNumber = 1, {width=960,height=1320} = {}) {
        const spec=pages[Math.max(1,Math.min(pages.length,Math.round(+pageNumber)||1))-1]||pages[0];
        const canvas = document.createElement('canvas'); const scale=Math.min(width/120,height/(kind==='pptx'?68:160));canvas.width=Math.ceil(120*scale);canvas.height=Math.ceil((kind==='pptx'?68:160)*scale);const ctx=canvas.getContext('2d');ctx.scale(scale,scale);const logicalHeight=kind==='pptx'?68:160;
        ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.fillStyle = '#374151'; ctx.font = '6px sans-serif';
        let y = 11; for (const text of spec.texts) { let line = ''; for (const word of text.split(/\s+/)) { if (ctx.measureText(line + ' ' + word).width > 104) { ctx.fillText(line,8,y); y += 8; line = word; } else line += (line ? ' ' : '') + word; if (y > logicalHeight - 10) break; } ctx.fillText(line,8,y); y += 10; if (y > logicalHeight - 10) break; }
        return canvas.toDataURL('image/png');
      },
      // Lưu được khi HTML đọc lại y hệt (trình duyệt không "sửa" lồng thẻ) → mốc tô sáng/đoạn văn không lệch
      cacheData() {
        if (fromCache || kind !== 'docx' || !nodes.length) return null;
        const html = nodes.map(node => node.outerHTML), probe = document.createElement('template');
        for (const text of html) { probe.innerHTML = text; if (probe.content.childNodes.length !== 1 || probe.content.firstElementChild?.outerHTML !== text) return null; }
        return { kind, pages, html, css };
      },
      dispose() { styleNode?.remove(); nodes.length = 0; }
    };
  }
  async function office(blob, kind, hooks) {
    const saved = hooks.cached;
    if (kind === 'docx' && saved?.kind === 'docx' && Array.isArray(saved.html) && saved.html.length && saved.html.length === saved.pages?.length) {
      const probe = document.createElement('template'), nodes = saved.html.map(text => { probe.innerHTML = text; return probe.content.firstElementChild; });
      if (nodes.every(Boolean)) return withVisualThumbnail(officeEngine(kind, saved.pages, nodes, saved.css, undefined, true));
    }
    const lib = await officeLibrary(), zip = await checkedZip(blob, lib, kind); hooks.check?.(); hooks.progress?.(.35);
    if(kind==='pptx'){const {preparePptx}=await import('./documents-pptx.mjs');return withVisualThumbnail(await preparePptx(zip,hooks,attachBlocks));}
    const holder = document.createElement('div'), styles = document.createElement('div'); holder.className = 'officeMeasure docsSource';
    Object.assign(holder.style, { position:'fixed', left:'-100000px', top:'0', visibility:'hidden', zIndex:'-1' }); // DOCX is sanitised while detached, before any document CSS/HTML is mounted.
    const pages = [], nodes = []; let styleNode;
    try {
      if (kind === 'docx') {
        if (!zip.file('word/document.xml')) throw new Error('documentsBadFile');
        const [{createDocxLayout}, docx] = await Promise.all([import('./documents-docx.mjs'),import('../../vendor/office/docx-preview-keepit.mjs')]);
        const layout = createDocxLayout(docx, (root, sheets) => {
          const cleanCss = [...sheets.querySelectorAll('style')].map(el => safeStyles(el.textContent)).join('\n');
          // Preserve library-created paragraph identity/order; serialise/reparse can repair
          // Word's nested inline DOM and break the XML-to-anchor index mapping.
          sanitizeOffice(root, lib.purify, true);
          sheets.replaceChildren(); const sheet = document.createElement('style'); sheet.textContent=cleanCss; sheets.append(sheet);
          document.body.append(root, sheets); hooks.check?.();
        });
        const layoutReport = await layout.render(zip, holder, styles);
        holder._layoutReport=layoutReport;
        for (const section of [...holder.querySelectorAll('section.docx')]) {
          // Library HTML was sanitised before layout. DrawingML nodes are created only by our adapter.
          const page = section;
          await Promise.all([...page.querySelectorAll('img')].map(img=>img.decode?.().catch(()=>{})));
          await document.fonts.ready;hooks.check?.();
          const rect = page.getBoundingClientRect();
          const spec = { width:px(rect.width || 794), height:px(rect.height || page.scrollHeight || 1123), texts:[], edgePositions:[] };
          attachBlocks(page, pages.length + 1, spec.texts, spec.edgePositions); pages.push(spec); nodes.push(page);
        }
      }
      if (!pages.length || pages.length > MAX_PAGES) throw new Error('documentsPageLimit');
      hooks.progress?.(.95);
      const css = styles.textContent; holder.remove(); styles.remove();
      return withVisualThumbnail(officeEngine(kind, pages, nodes, css, holder._layoutReport, false));
    } catch (error) { holder.remove(); styles.remove(); styleNode?.remove(); throw error; }
  }
  async function prepare(blob, kind, hooks = {}) {
    if (kind === 'image') return image(blob);
    if (kind === 'pdf') return pdf(blob, hooks);
    return office(blob, kind, hooks);
  }
  globalThis.KeepitDocumentRenderers = Object.freeze({ prepare, thumbnailVersion:3, cacheVersion:1 });   // cacheVersion: đổi cách phân tích PDF/DOCX thì tăng → bỏ cache cũ
})();
