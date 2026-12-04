// Native <select> outside Settings → Keepit list (same look as the Settings lists, light/dark) instead of the OS list.
// One delegated handler for every page select (also ones added later). Settings selects (.kp-select) keep their own list (settings-ui.js).
(() => {
  if (globalThis.LHN_SELECT_LIST) return;
  let cur = null, openedBy = null;   // cur = { select, list, items, hover }
  const usable = el => el instanceof HTMLSelectElement && !el.multiple && !(el.size > 1) && !el.disabled && !el.closest(".kp-select");
  const host = select => select.closest("dialog[open], [popover]") || document.body;
  function close(focus) {
    if (!cur) return;
    const { select, list } = cur; cur = null; list.remove();
    if (focus) select.focus({ preventScroll:true });
  }
  // scroll only the list (scrollIntoView would also scroll the page/sheet behind it, which closes the list)
  function reveal(list, item) { if (!item) return; if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 4; else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4; }
  function mark(at) {
    if (!cur || !cur.items.length) return;
    cur.hover = Math.max(0, Math.min(cur.items.length - 1, at));
    cur.items.forEach((item, index) => item.classList.toggle("is-hover", index === cur.hover));
    reveal(cur.list, cur.items[cur.hover]);
  }
  function choose(index) {
    if (!cur) return;
    const select = cur.select, option = select.options[index];
    if (!option || option.disabled) return;
    const changed = select.selectedIndex !== index;
    close(true);
    if (changed) { select.selectedIndex = index; select.dispatchEvent(new Event("input", { bubbles:true })); select.dispatchEvent(new Event("change", { bubbles:true })); }
  }
  // below the select (above when there is more room there); fixed position, corrected when an ancestor (sheet/dialog transform) moves the containing block
  function place(list, select) {
    const rect = select.getBoundingClientRect(), frame = list.parentElement === document.body ? { top:0, bottom:innerHeight } : list.parentElement.getBoundingClientRect();   // stay inside the dialog/sheet (it clips)
    const below = Math.min(innerHeight, frame.bottom) - rect.bottom - 8, above = rect.top - Math.max(0, frame.top) - 8;
    list.style.minWidth = `${Math.round(rect.width)}px`;
    const up = below < Math.min(list.scrollHeight + 6, 280) && above > below;
    list.style.maxHeight = `${Math.max(120, Math.min(280, (up ? above : below) - 4))}px`;
    const top = up ? rect.top - 4 - list.offsetHeight : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.left, innerWidth - list.offsetWidth - 8));
    list.style.left = `${left}px`; list.style.top = `${top}px`;
    const real = list.getBoundingClientRect();
    if (Math.abs(real.left - left) > .5 || Math.abs(real.top - top) > .5) { list.style.left = `${2 * left - real.left}px`; list.style.top = `${2 * top - real.top}px`; }
  }
  function open(select) {
    if (cur?.select === select) { close(true); return; }
    close();
    const list = document.createElement("div");
    list.className = "kp-pop-list"; list.setAttribute("role", "listbox");
    if (select.getAttribute("aria-label")) list.setAttribute("aria-label", select.getAttribute("aria-label"));
    for (const option of select.options) {
      if (option.hidden) continue;
      const item = document.createElement("div");
      item.className = `kp-pop-opt${option.selected ? " is-on" : ""}${option.disabled ? " is-disabled" : ""}`;
      item.setAttribute("role", "option"); item.setAttribute("aria-selected", String(option.selected));
      if (option.disabled) item.setAttribute("aria-disabled", "true");
      item.dataset.index = String(option.index); item.textContent = option.textContent.trim(); item.title = item.textContent;
      list.append(item);
    }
    list.addEventListener("mousedown", event => event.preventDefault());   // keep the focus on the select
    list.addEventListener("click", event => { const item = event.target.closest(".kp-pop-opt"); if (item) choose(Number(item.dataset.index)); });
    host(select).append(list);
    cur = { select, list, items:[...list.querySelectorAll(".kp-pop-opt:not(.is-disabled)")], hover:-1 };
    place(list, select);
    reveal(list, list.querySelector(".is-on"));
  }
  // mouse: open on press (as the OS list does); touch / label tap: open on click. Both stop the OS list.
  document.addEventListener("mousedown", event => {
    const select = event.target;
    if (usable(select) && event.button === 0) { event.preventDefault(); select.focus({ preventScroll:true }); openedBy = select; open(select); return; }
    if (cur && !cur.list.contains(event.target)) close();
  }, true);
  document.addEventListener("click", event => {
    const select = event.target;
    if (!usable(select)) return;
    event.preventDefault();
    if (openedBy !== select) open(select);
    openedBy = null;
  }, true);
  document.addEventListener("keydown", event => {
    if (cur) {
      const key = event.key;
      if (key === "ArrowDown" || key === "ArrowUp") { event.preventDefault(); const at = cur.hover >= 0 ? cur.hover : cur.items.findIndex(item => item.classList.contains("is-on")); mark(at < 0 ? 0 : at + (key === "ArrowDown" ? 1 : -1)); }
      else if (key === "Home" || key === "End") { event.preventDefault(); mark(key === "Home" ? 0 : cur.items.length - 1); }
      else if (key === "Enter" || key === " ") { event.preventDefault(); const item = cur.items[cur.hover]; if (item) choose(Number(item.dataset.index)); else close(true); }
      else if (key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
      else if (key === "Tab") close();
      return;
    }
    const select = event.target;
    if (!usable(select)) return;
    if (["Enter", " ", "F4", "ArrowDown", "ArrowUp"].includes(event.key) && !event.ctrlKey && !event.metaKey) { event.preventDefault(); open(select); }
  }, true);
  document.addEventListener("cancel", event => { if (cur) { event.preventDefault(); close(true); } }, true);   // Esc closes the list, not the dialog
  document.addEventListener("close", () => close(), true);
  document.addEventListener("scroll", event => { if (cur && !cur.list.contains(event.target)) close(); }, true);
  addEventListener("resize", () => close());
  addEventListener("blur", () => close());
  globalThis.LHN_SELECT_LIST = { close };
})();
