// HER Society — qonağın şəxsi dəvət səhifəsi (kart QR ilə + şəkil / PDF kimi yükləmək)
(function () {
  var HS = window.HS, el = function (id) { return document.getElementById(id); };
  var k = new URLSearchParams(location.search).get('k') || '';
  function olmadi(m) { el('dSalam').textContent = m; el('dQeyd').innerHTML = '<a href="https://instagram.com/hersociety.az">@hersociety.az</a>'; }
  if (!HS.db || k.length < 20) { olmadi('Dəvət tapılmadı.'); return; }

  // Bir JPEG şəkildən ibarət sadə PDF (əlavə kitabxana lazım deyil)
  function pdfYarat(jpeg, w, h) {
    var pw = 405, ph = Math.round(pw * h / w), enc = new TextEncoder(), hisse = [], uzun = 0, yer = [];
    function yaz(x) { var b = typeof x === 'string' ? enc.encode(x) : x; hisse.push(b); uzun += b.length; }
    function obyekt(n, metn) { yer[n] = uzun; yaz(n + ' 0 obj\n' + metn + '\nendobj\n'); }
    var icerik = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    yaz('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obyekt(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obyekt(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obyekt(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
    yer[4] = uzun;
    yaz('4 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
    yaz(jpeg); yaz('\nendstream\nendobj\n');
    obyekt(5, '<< /Length ' + icerik.length + ' >>\nstream\n' + icerik + '\nendstream');
    var xref = uzun, s = 'xref\n0 6\n0000000000 65535 f \n';
    for (var i = 1; i <= 5; i++) s += String(yer[i]).padStart(10, '0') + ' 00000 n \n';
    yaz(s + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(hisse, { type: 'application/pdf' });
  }
  function endir(blob, ad) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = ad;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  HS.db.rpc('devet_bax', { acar: k }).then(function (r) {
    var d = r.data;
    if (r.error) { olmadi('Bağlantı alınmadı. Bir az sonra yenidən açın.'); return; }
    if (!d) { olmadi('Dəvət tapılmadı.'); return; }
    var ev = d.event, t = HS.hisseler(ev.starts_at);
    document.title = ev.title + ' · Şəxsi dəvət';
    el('dBasliq').textContent = ev.title;
    el('dMovzu').textContent = ev.topic || '';
    if (d.revoked) { el('dSalam').textContent = 'Bu dəvət artıq etibarlı deyil.'; return; }
    el('dSalam').textContent = 'Hörmətli ' + d.name + ', ' + (ev.card_note || 'yeriniz ayrıldı — sizi gözləyirik');
    var s = [['TARİX', t.hefte.charAt(0).toLocaleUpperCase('az') + t.hefte.slice(1) + ', ' + t.gun + ' ' + t.ay + ' ' + t.il, ''], ['SAAT', ev.time_tbd ? HS.SAAT_YOX : t.saat, ''], ['MƏKAN', ev.venue || '', ev.venue_detail || '']];
    if (ev.guest_name) s.push(['QONAQ', ev.guest_name, ev.guest_title || '']);
    el('dSetirler').innerHTML = s.map(function (x) { return '<div><b>' + x[0] + '</b><span>' + HS.esc(x[1]) + (x[2] ? '<small>' + HS.esc(x[2]) + '</small>' : '') + '</span></div>'; }).join('');
    if (ev.map_url || ev.venue) { el('dXerite').href = ev.map_url || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(ev.venue + ' ' + (ev.venue_detail || '') + ' Bakı')); el('dXerite').hidden = false; }
    el('dQeyd').textContent = 'Girişdə dəvət kartınızdakı QR kodu göstərməyiniz kifayətdir.';

    // Dəvət kartı (QR ilə) — admin paneldəki ilə eyni
    if (!HS.kartCiz || !d.code) return;
    var fad = 'HerSociety_Devet_' + d.name.replace(/[^\p{L}\p{N}]+/gu, '_');
    HS.kartCiz(ev, { name: d.name, code: d.code, secret: k, num: d.num }, '../').then(function (c) {
      return new Promise(function (ok) { c.toBlob(function (b) { ok({ blob: b, w: c.width, h: c.height }); }, 'image/jpeg', 0.93); });
    }).then(function (x) {
      el('dKartSekil').src = URL.createObjectURL(x.blob);
      el('dKartBlok').hidden = false;
      var fayl = new File([x.blob], fad + '.jpg', { type: 'image/jpeg' });
      el('dSekilSaxla').onclick = function () {
        var p = { files: [fayl], title: 'HER Society · Dəvət' };
        if (navigator.canShare && navigator.canShare(p)) navigator.share(p).catch(function () {});
        else endir(x.blob, fad + '.jpg');
      };
      el('dPdf').onclick = function () {
        x.blob.arrayBuffer().then(function (ab) { endir(pdfYarat(new Uint8Array(ab), x.w, x.h), fad + '.pdf'); });
      };
    }).catch(function (x) { console.error(x); });
  });
})();
