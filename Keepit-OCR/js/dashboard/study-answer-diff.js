// Gõ đáp án: so từng ký tự giữa câu trả lời và đáp án (không phân biệt hoa/thường, gộp khoảng trắng).
// Câu trả lời: ký tự đúng = xanh, ký tự gõ sai/thừa = đỏ gạch ngang. Đáp án: ký tự còn thiếu = cam.
// Dùng trong STUDY_VIEW.render (study-view.js).
globalThis.STUDY_ANSWER_DIFF = (() => {
  const clean = value => String(value || "").normalize("NFC").trim().replace(/\s+/g, " ");
  const same = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
  function diff(typed, expected) {
    const a = Array.from(clean(typed)), b = Array.from(clean(expected));
    if (a.length * b.length > 40000) return null; // quá dài: chỉ hiện chữ thường
    const dp = Array.from({ length:a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = same(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const user = [], answer = [];
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && same(a[i], b[j])) { user.push([a[i++], "ok"]); answer.push([b[j++], "ok"]); }
      else if (j < b.length && (i >= a.length || dp[i][j + 1] >= dp[i + 1][j])) answer.push([b[j++], "missing"]);
      else user.push([a[i++], "wrong"]);
    }
    return { user, answer, correct: a.length === b.length && user.every(([, kind]) => kind === "ok") };
  }
  function paint(element, parts) {
    element.replaceChildren();
    let run = null;
    for (const [char, kind] of parts) {
      if (!run || run.dataset.kind !== kind) { run = document.createElement("span"); run.className = `study-diff-${kind}`; run.dataset.kind = kind; element.append(run); }
      run.textContent += char;
    }
  }
  function render(userElement, expectedElement, typed, expected) {
    const result = clean(typed) && clean(expected) ? diff(typed, expected) : null;
    if (!result) { userElement.textContent = clean(typed) || "—"; expectedElement.textContent = clean(expected); return clean(typed).toLocaleLowerCase() === clean(expected).toLocaleLowerCase() && !!clean(expected); }
    paint(userElement, result.user);
    paint(expectedElement, result.answer);
    return result.correct;
  }
  return { diff, render };
})();
