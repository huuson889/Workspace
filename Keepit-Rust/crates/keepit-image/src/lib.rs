//! Pixel loops of `Keepit-OCR/vendor/ocr/image-preprocess.mjs`, ported 1:1 so the output
//! RGBA bytes are identical to the JS (same f64 arithmetic, same evaluation order, same
//! tie-breaking). Canvas work (drawImage / scaling / blur) stays in JS.
//! `data` is the RGBA buffer of an ImageData; it is modified in place.
use wasm_bindgen::prelude::*;

#[inline]
fn luma(d: &[u8], i: usize) -> f64 {
    // JS: .299*d[i]+.587*d[i+1]+.114*d[i+2]  (left to right)
    0.299 * d[i] as f64 + 0.587 * d[i + 1] as f64 + 0.114 * d[i + 2] as f64
}

/// JS Math.round for values >= 0 (ties toward +inf == ties away from zero here).
#[inline]
fn js_round(x: f64) -> usize { x.round() as usize }

/// `imageVariant(src, 'gray')` after getImageData: Otsu on rounded luma, binarise on the
/// unrounded luma, invert when the image is dark. Returns the threshold.
#[wasm_bindgen(js_name = grayOtsu)]
pub fn gray_otsu(d: &mut [u8]) -> u32 {
    let total = (d.len() / 4) as f64;
    let mut hist = [0u32; 256];
    let mut sum = 0f64;
    for i in (0..d.len()).step_by(4) {
        let v = js_round(luma(d, i));
        hist[v] += 1;
        sum += v as f64;
    }
    let (mut wb, mut sb, mut best, mut thr) = (0f64, 0f64, 0f64, 127u32);
    for n in 0..256usize {
        wb += hist[n] as f64;
        if wb == 0.0 { continue; }
        let wf = total - wb;
        if wf == 0.0 { break; }
        sb += n as f64 * hist[n] as f64;
        let x = sb / wb - (sum - sb) / wf;
        let score = wb * wf * (x * x);
        if score > best { best = score; thr = n as u32; }
    }
    let invert = sum / total < 128.0;
    let t = thr as f64;
    for i in (0..d.len()).step_by(4) {
        let mut b: u8 = if luma(d, i) > t { 255 } else { 0 };
        if invert { b = 255 - b; }
        d[i] = b; d[i + 1] = b; d[i + 2] = b;
    }
    thr
}

/// `otsuThreshold(hist, total)` of preprocessV6 (note its own multiplication order).
fn otsu_v6(hist: &[u32; 256], total: f64) -> u32 {
    let mut sum = 0f64;
    for i in 0..256 { sum += i as f64 * hist[i] as f64; }
    let (mut sum_b, mut w_b, mut best, mut threshold) = (0f64, 0f64, 0f64, 127u32);
    for t in 0..256usize {
        w_b += hist[t] as f64;
        if w_b == 0.0 { continue; }
        let w_f = total - w_b;
        if w_f == 0.0 { break; }
        sum_b += t as f64 * hist[t] as f64;
        let (m_b, m_f) = (sum_b / w_b, (sum - sum_b) / w_f);
        let between = w_b * w_f * (m_b - m_f) * (m_b - m_f);
        if between > best { best = between; threshold = t as u32; }
    }
    threshold
}

/// `preprocessV6` after drawImage/getImageData: luma, 1%–99% contrast stretch, Otsu,
/// invert on dark background, alpha 255. Returns the threshold.
#[wasm_bindgen(js_name = v6Binarize)]
pub fn v6_binarize(d: &mut [u8]) -> u32 {
    let total_px = d.len() / 4;
    let mut gray = vec![0u8; total_px];
    let mut hist = [0u32; 256];
    let mut mean = 0f64;
    for j in 0..total_px {
        let g = js_round(luma(d, j * 4)).min(255) as u8;
        gray[j] = g; hist[g as usize] += 1; mean += g as f64;
    }
    let total = total_px as f64;
    mean /= total;
    let (mut lo, mut hi, mut acc) = (0i32, 255i32, 0f64);
    for i in 0..256usize { acc += hist[i] as f64; if acc > total * 0.01 { lo = i as i32; break; } }
    acc = 0.0;
    for i in (0..256usize).rev() { acc += hist[i] as f64; if acc > total * 0.01 { hi = i as i32; break; } }
    let range = (hi - lo).max(1) as f64;
    let thr = otsu_v6(&hist, total);
    let t = thr as f64;
    let invert = mean < 128.0;
    for j in 0..total_px {
        let v = (((gray[j] as i32 - lo) as f64 * 255.0) / range).max(0.0).min(255.0);
        let mut bin: u8 = if v > t { 255 } else { 0 };
        if invert { bin = 255 - bin; }
        let k = j * 4;
        d[k] = bin; d[k + 1] = bin; d[k + 2] = bin; d[k + 3] = 255;
    }
    thr
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dark_background_is_inverted_and_alpha_set() {
        // 4 px: three dark, one bright → mean < 128 → text (bright) becomes black.
        let mut d = vec![10, 10, 10, 0, 12, 12, 12, 0, 11, 11, 11, 0, 240, 240, 240, 0];
        v6_binarize(&mut d);
        assert_eq!(d[12], 0);
        assert_eq!(d[0], 255);
        assert!(d.chunks(4).all(|p| p[3] == 255));
        let mut g = vec![10, 10, 10, 9, 240, 240, 240, 9];
        gray_otsu(&mut g);
        assert_eq!((g[0], g[4], g[3]), (255, 0, 9));
    }
}
