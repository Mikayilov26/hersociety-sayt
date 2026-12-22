// HER Society — admin: "Mesajlar" (saytdakı "Bizə yazın" formasından gələnlər). Heç nə silinmir, yalnız "oxundu" işarələnir.
(function () {
  var db = window.HS && HS.db; if (!db) return;
  var el = function (id) { return document.getElementById(id); }, e = HS.esc;
  try {
    if (new URLSearchParams(location.search).get('tab') === 'mesajlar') { sessionStorage.setItem('hs-tab', 'mesajlar'); history.replaceState(null, '', location.pathname); }
  } catch (x) {}
  function say() {
    return db.from('mesajlar').select('id', { count: 'exact', head: true }).is('oxunub_at', null).then(function (r) {
      var s = el('msTabSay'); if (r.error || !s) return;
      s.textContent = r.count || ''; s.hidden = !r.count;
    });
  }
  function kart(m) {
    var t = HS.hisseler(m.created_at), mail = m.elaqe.indexOf('@') > 0, nomre = m.elaqe.replace(/\D/g, '').replace(/^0(\d{9})$/, '994$1');
    var link = mail ? '<a href="mailto:' + e(m.elaqe) + '">' + e(m.elaqe) + '</a>' : '<a href="https://wa.me/' + nomre + '" target="_blank" rel="noopener">' + e(m.elaqe) + '</a>';
    return '<article class="mr-kart' + (m.oxunub_at ? '' : ' mr-yeni') + '"><h3 style="font-family:var(--f-basliq);font-weight:400;font-size:22px">' + e(m.ad) + '</h3>' +
      '<p style="font-size:16px">' + link + ' · ' + t.gun + ' ' + t.ay + ', ' + t.saat + '</p>' +
      '<p style="white-space:pre-wrap;overflow-wrap:anywhere">' + e(m.metn) + '</p>' +
      '<button class="duyme kicik" type="button" style="align-self:flex-start" data-ms="' + m.id + '" data-ox="' + (m.oxunub_at ? '0' : '1') + '">' + (m.oxunub_at ? 'Oxunmamış et' : 'Oxundu') + '</button></article>';
  }
  function yukle() {
    say();
    return db.from('mesajlar').select('id,created_at,ad,elaqe,metn,oxunub_at').order('created_at', { ascending: false }).limit(300).then(function (r) {
      el('msSiyahi').innerHTML = r.error ? '<p class="bos-qeyd">Yüklənmədi. İnterneti yoxlayıb yenidən cəhd edin.</p>'
        : r.data.length ? r.data.map(kart).join('') : '<p class="bos-qeyd">Hələ mesaj yoxdur.</p>';
    });
  }
  el('msSiyahi').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-ms]'); if (!b) return;
    b.disabled = true;
    db.rpc('mesaj_oxundu', { m: b.getAttribute('data-ms'), oxundu: b.getAttribute('data-ox') === '1' }).then(yukle, yukle);
  });
  window.msYukle = yukle; window.msTabSay = say;
  new MutationObserver(function () { if (!el('app').hidden) say(); }).observe(el('app'), { attributes: true, attributeFilter: ['hidden'] });
  if (!el('app').hidden) say();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !el('app').hidden) say(); });
})();
