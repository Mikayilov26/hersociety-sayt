// HER Society — "İştirak etmək istəyirəm" forması (növbəti görüş kartında)
// Ad, soyad (hər nəfər üçün) + bir WhatsApp nömrəsi → admin panelə müraciət düşür.
(function () {
  var HS = window.HS || {}, el = function (id) { return document.getElementById(id); };
  var OLKELER = [
    ['994', '+994 AZ'], ['90', '+90 TR'], ['7', '+7 RU/KZ'], ['995', '+995 GE'], ['380', '+380 UA'],
    ['971', '+971 BƏƏ'], ['44', '+44 UK'], ['49', '+49 DE'], ['31', '+31 NL'], ['1', '+1 ABŞ'], ['', 'Digər']
  ];
  var AZ_OPERATOR = /^(10|50|51|55|60|70|77|99)\d{7}$/;
  var MESAJ = {
    artiq: 'Bu nömrə ilə bu görüşə artıq müraciət olunub. Sizinlə tezliklə əlaqə saxlayacağıq.',
    dolub: 'Təəssüf ki, bu görüş üçün yerlər artıq dolub.',
    bagli: 'Bu görüşə müraciət artıq qəbul olunmur.',
    nomre: 'WhatsApp nömrəsini yoxlayın.',
    ad: 'Hər iştirakçının adını və soyadını yazın.',
    razilik: 'Davam etmək üçün razılıq qutusunu işarələyin.',
    cox: 'Hazırda müraciət çoxdur. Bir neçə dəqiqə sonra yenidən cəhd edin.',
    link: 'Bu dəvət linki artıq aktiv deyil.',
    captcha: 'Təhlükəsizlik yoxlaması tamamlanmadı. Yenidən cəhd edin.'
  };

  function html() {
    return '<form class="istirak" id="istirakForm" hidden novalidate>' +
      '<p class="zerif-el istirak-basliq">Yerinizi ayıraq</p>' +
      '<div class="sahe"><label for="isNefer">Neçə nəfərsiniz?</label><select id="isNefer">' +
        '<option value="" selected disabled>Seçin</option>' +
        [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '">' + n + ' nəfər</option>'; }).join('') + '</select></div>' +
      '<p class="istirak-cem" id="isCem" hidden></p>' +
      '<div id="isAdlar" class="istirak-adlar"></div>' +
      '<div class="sahe"><label for="isNomre">WhatsApp nömrəsi</label>' +
        '<div class="nomre-sira"><select id="isOlke" aria-label="Ölkə kodu">' +
          OLKELER.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select>' +
          '<input id="isKod" inputmode="numeric" placeholder="+kod" aria-label="Ölkə kodu" hidden maxlength="5">' +
          '<input id="isNomre" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="50 123 45 67"></div>' +
        '<small class="istirak-ipucu">Sizinlə bu nömrə ilə WhatsApp-da əlaqə saxlayacağıq.</small></div>' +
      '<div class="tuzaq" aria-hidden="true"><label>Sayt <input id="isSayt" tabindex="-1" autocomplete="off"></label></div>' +
      '<label class="yoxla razilik"><input type="checkbox" id="isRazi"><span><a href="mexfilik/" target="_blank">Məxfilik siyasəti</a> ilə tanış oldum və məlumatlarımın müraciət üçün istifadəsinə razıyam.</span></label>' +
      '<div><p class="captcha-ad">Təhlükəsizlik yoxlaması</p><div class="captcha" id="isCaptcha"></div></div>' +
      '<p class="xeta" id="isXeta" hidden role="alert"></p>' +
      '<button class="duyme dolu" type="submit" id="isGonder">Göndər</button>' +
      '</form>' +
      '<div class="istirak istirak-son" id="istirakSon" hidden role="status">' +
      '<p class="zerif-el istirak-basliq">Təşəkkür edirik</p>' +
      '<p>Müraciətiniz bizə çatdı. Tezliklə WhatsApp ilə sizinlə əlaqə saxlayacağıq.</p></div>';
  }

  function adSaheleri() {
    var n = +el('isNefer').value, kap = el('isAdlar'), evvel = [].map.call(kap.querySelectorAll('input'), function (i) { return i.value; });
    var s = '';
    for (var i = 0; i < n; i++) {
      var etiket = n === 1 ? 'Ad, soyad' : (i + 1) + '. iştirakçı · ad, soyad';
      s += '<div class="sahe"><label for="isAd' + i + '">' + etiket + '</label><input id="isAd' + i + '" autocomplete="' + (i === 0 ? 'name' : 'off') + '" maxlength="80" value="' + (HS.esc ? HS.esc(evvel[i] || '') : '') + '"></div>';
    }
    kap.innerHTML = s;
    cemGoster();
  }
  // Qiymət saytda göstərilirsə: seçilən nəfər sayına görə cəmi
  var qiymet = null;
  function cemGoster() {
    var c = el('isCem'); if (!c) return;
    // qiymət yalnız nəfər sayı seçiləndən sonra görünür
    if (!qiymet || !qiymet.cedvel || !+el('isNefer').value) { c.hidden = true; return; }
    var s = qiymet.cedvel[+el('isNefer').value - 1], cem = s.reduce(function (a, b) { return a + b; }, 0);
    c.innerHTML = 'İştirak haqqı: ' + (s.length > 1 ? s.join(' + ') + ' = ' : '') + '<b>' + cem + ' AZN</b>';
    c.hidden = false;
  }

  function nomre() {
    var kod = el('isOlke').value || el('isKod').value.replace(/\D/g, '');
    var r = el('isNomre').value.replace(/\D/g, '');
    if (!kod) return null;
    if (kod === '994') {
      r = r.replace(/^994/, '').replace(/^0/, '');
      return AZ_OPERATOR.test(r) ? '+994' + r : null;
    }
    if (r.indexOf(kod) === 0 && r.length - kod.length >= 6) r = r.slice(kod.length);
    r = r.replace(/^0/, '');
    if (r.length < 6 || r.length > 12 || (kod + r).length > 15) return null;
    return '+' + kod + r;
  }

  function xeta(m) { var x = el('isXeta'); x.textContent = m; x.hidden = !m; if (m) x.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

  function bagla(g, link, q) {
    qiymet = q || null;
    var ac = el('istirakAc'); if (!ac) return;
    var captcha = null;
    el('isCaptcha').addEventListener('captcha-ok', function () { xeta(''); });
    ac.addEventListener('click', function () {
      var f = el('istirakForm'), acilsin = f.hidden;
      f.hidden = !acilsin; ac.setAttribute('aria-expanded', String(acilsin));
      ac.hidden = acilsin;
      if (acilsin) { adSaheleri(); if (!captcha) captcha = window.HScaptcha(el('isCaptcha'), 'istirak'); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
    el('isNefer').addEventListener('change', function () { if (el('isXeta').textContent === 'Neçə nəfər olduğunuzu seçin.') xeta(''); adSaheleri(); });
    el('isOlke').addEventListener('change', function () { el('isKod').hidden = el('isOlke').value !== ''; el('isNomre').placeholder = el('isOlke').value === '994' ? '50 123 45 67' : 'nömrə'; });
    el('istirakForm').addEventListener('submit', function (ev) {
      ev.preventDefault(); xeta('');
      if (!+el('isNefer').value) return xeta('Neçə nəfər olduğunuzu seçin.');
      var adlar = [].map.call(el('isAdlar').querySelectorAll('input'), function (i) { return i.value.replace(/\s+/g, ' ').trim().split(' ').map(function (w) { return w.charAt(0).toLocaleUpperCase('az') + w.slice(1); }).join(' '); });
      if (adlar.some(function (a) { return a.length < 3 || a.indexOf(' ') < 0; })) return xeta(MESAJ.ad);
      var t = nomre(); if (!t) return xeta(el('isOlke').value === '994' ? 'Nömrəni düzgün yazın, məsələn: 50 123 45 67.' : MESAJ.nomre);
      if (!el('isRazi').checked) return xeta(MESAJ.razilik);
      if (!captcha || !captcha.cavab()) return xeta('Təhlükəsizlik yoxlamasını tamamlayın.');
      if (!HS.db) return xeta('Bağlantı alınmadı. İnterneti yoxlayıb yenidən cəhd edin.');
      var d = el('isGonder'); d.disabled = true; d.textContent = 'Göndərilir…';
      window.HSforma({ nov: 'istirak', captcha: captcha.cavab(), ev: g.id, adlar: adlar, telefon: t, razi: true, tuzaq: el('isSayt').value, link: link || null }).then(function (n) {
        d.disabled = false; d.textContent = 'Göndər'; captcha.yenile();
        if (n === 'ok') {
          el('istirakForm').hidden = true; el('istirakSon').hidden = false;
          el('istirakSon').scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        xeta(MESAJ[n] || 'Göndərilmədi. Yenidən cəhd edin.');
      }, function () { d.disabled = false; d.textContent = 'Göndər'; captcha.yenile(); xeta('Göndərilmədi. İnterneti yoxlayıb yenidən cəhd edin.'); });
    });
  }

  window.HSistirak = { html: html, bagla: bagla };
})();
