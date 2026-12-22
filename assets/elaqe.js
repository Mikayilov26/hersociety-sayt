// HER Society — "Əlaqə" bölməsi: "Bizə yazın" forması → admin panel (Mesajlar)
(function () {
  var HS = window.HS || {}, el = function (id) { return document.getElementById(id); };
  var f = el('elaqeForm'); if (!f) return;
  var captcha = null;
  var MESAJ = {
    ad: 'Adınızı yazın.',
    elaqe: 'Telefon nömrənizi və ya e-poçtunuzu düzgün yazın.',
    metn: 'Mesajınızı yazın.',
    razilik: 'Davam etmək üçün razılıq qutusunu işarələyin.',
    captcha: 'Təhlükəsizlik yoxlaması tamamlanmadı. Yenidən cəhd edin.',
    cox: 'Hazırda mesaj çoxdur. Bir neçə dəqiqə sonra yenidən cəhd edin.'
  };
  // Captcha yalnız bölmə açılanda yüklənir
  function ac() { if (!captcha && location.hash === '#elaqe') captcha = window.HScaptcha(el('elCaptcha'), 'mesaj'); }
  window.addEventListener('hashchange', ac); ac();

  function xeta(m) { var x = el('elXeta'); x.textContent = m; x.hidden = !m; if (m) x.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  el('elCaptcha').addEventListener('captcha-ok', function () { xeta(''); });
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); xeta('');
    var ad = el('elAd').value.trim(), e = el('elElaqe').value.trim(), m = el('elMetn').value.trim(), reqem = e.replace(/\D/g, '').length;
    if (ad.length < 2) return xeta(MESAJ.ad);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !(/^\+?[0-9 ()-]+$/.test(e) && reqem >= 9 && reqem <= 15)) return xeta(MESAJ.elaqe);
    if (m.length < 3) return xeta(MESAJ.metn);
    if (!el('elRazi').checked) return xeta(MESAJ.razilik);
    if (!captcha || !captcha.cavab()) return xeta('Təhlükəsizlik yoxlamasını tamamlayın.');
    if (!HS.db) return xeta('Bağlantı alınmadı. İnterneti yoxlayıb yenidən cəhd edin.');
    var d = el('elGonder'); d.disabled = true; d.textContent = 'Göndərilir…';
    function bitdi() { d.disabled = false; d.textContent = 'Göndər'; captcha.yenile(); }
    window.HSforma({ nov: 'mesaj', captcha: captcha.cavab(), ad: ad, elaqe: e, metn: m, razi: true, tuzaq: el('elSayt').value }).then(function (n) {
      bitdi();
      if (n !== 'ok') return xeta(MESAJ[n] || 'Göndərilmədi. Yenidən cəhd edin.');
      f.reset(); f.hidden = true; el('elSon').hidden = false;
      el('elSon').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, function () { bitdi(); xeta('Göndərilmədi. İnterneti yoxlayıb yenidən cəhd edin.'); });
  });
})();
