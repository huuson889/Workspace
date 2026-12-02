// Diagnostic only; execute in the displayed browser page, never shipped in the demo.
// Open feedback via its actual button before measurement. No rendered reporting overlay.
(() => {
  document.querySelector('#startFeedback').click();
  const sc = document.querySelector('#feedbackOverlay .feedback-scroll');
  let data, prev = performance.now(), frames = [], first = 0, last = 0, latency = null, startTop = 0;
  const history = [];
  function reset() {
    if (data && data.events) history.push(result());
    sc.scrollTop = 0; startTop = 0; frames = []; first = 0; last = 0; latency = null;
    data = {run: history.length + 1, events: 0, deltaY: 0, cancelled: 0};
  }
  function result() {
    const a = [...frames].sort((a, b) => a - b);
    const q = f => a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * f))] * 10) / 10 : null;
    return {...data, scrollPx: Math.round(sc.scrollTop - startTop), firstMovementMs: latency === null ? null : Math.round(latency * 10) / 10, rafSamples: a.length, rafMedianMs: q(.5), rafP95Ms: q(.95), rafMaxMs: q(1), rafOver33ms: a.filter(x => x > 33.4).length, scrollMax: sc.scrollHeight - sc.clientHeight};
  }
  window.__quietProbe = {reset, result, history}; reset();
  window.addEventListener('wheel', e => {
    if (!e.composedPath().includes(sc)) return;
    const now = performance.now(); if (!first) {first = now; startTop = sc.scrollTop;}
    last = now; data.events++; data.deltaY += e.deltaY;
    setTimeout(() => {if (e.defaultPrevented) data.cancelled++;}, 0);
  }, {passive: true, capture: true});
  function frame(now) {
    if (first && now <= last + 500) {frames.push(now - prev); if (latency === null && sc.scrollTop !== startTop) latency = now - first;}
    prev = now; requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
