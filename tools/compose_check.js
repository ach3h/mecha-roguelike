async () => {
  const A = await import('/src/assets.js'), P = await import('/src/parts.js');
  const ld = (src) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
  const out = {};
  for (const id of ['A', 'B', 'C']) {
    const L = P.defaultLoadout(id), torso = A.partArt(L.torso.id);
    const order = ['backpack', 'torso', 'left_arm', 'right_arm', 'head'];
    const items = order.map((s) => { const st = A.partArt(L[s].id); return { s, st, ...A.partPlacement(s, st, torso) }; });
    const ref = await ld(`/assets/parts/composites/${id}_upper_slices.png`), N = ref.width / 64;
    const rc = document.createElement('canvas'); rc.width = ref.width; rc.height = 64; const rx = rc.getContext('2d'); rx.drawImage(ref, 0, 0);
    const rd = rx.getImageData(0, 0, ref.width, 64).data;
    const cv = document.createElement('canvas'); cv.width = 64 * N; cv.height = 64; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    let maxL = 0; for (const T of items) maxL = Math.max(maxL, T.L0 + T.st.count);
    for (let Lv = 0; Lv < N; Lv++) for (const T of items) {
      const i = Lv - T.L0; if (i < 0 || i >= T.st.count) continue;
      c.save(); c.beginPath(); c.rect(Lv * 64, 0, 64, 64); c.clip();
      if (T.mirror) c.setTransform(1, 0, 0, -1, Lv * 64 + 32, 32); else c.setTransform(1, 0, 0, 1, Lv * 64 + 32, 32);
      c.drawImage(T.st.canvas, i * T.st.w, 0, T.st.w, T.st.h, T.dx, T.dy, T.st.w, T.st.h); c.restore();
    }
    const md = c.getImageData(0, 0, 64 * N, 64).data; let diff = 0, opaque = 0;
    for (let k = 0; k < md.length; k += 4) { const a = md[k + 3] > 0, b = rd[k + 3] > 0; if (a || b) opaque++; if (a !== b || (a && (md[k] !== rd[k] || md[k + 1] !== rd[k + 1] || md[k + 2] !== rd[k + 2]))) diff++; }
    out[id] = { layersRef: N, layersMine: maxL, opaque, diffPixels: diff };
  }
  return out;
}
