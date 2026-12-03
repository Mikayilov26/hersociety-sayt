// HER Society — admin panelin canlı (sinxron) işləməsi. 3 dekabr 2026
// Başqa admin nəsə dəyişəndə baza "hs-admin" kanalına məlumatsız siqnal göndərir ("filan cədvəl dəyişdi").
// Panel siqnalı alanda açıq bölməni adi yolla yenidən yükləyir. Siz o an nəsə yazırsınızsa (forma/pəncərə açıqdır),
// ekran dəyişmir — aşağıda "Digər admin dəyişiklik etdi · Yenilə" zolağı çıxır.
// Bu fayl heç bir məlumatı yazmır, dəyişmir və silmir.
(function () {
  var db = window.HS && HS.db; if (!db) return;
  var el = function (id) { return document.getElementById(id); };

  // Bu pəncərənin kodu: öz dəyişikliyimiz bizə "başqa admin" kimi qayıtmasın
  var TAB = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  try { db.rest.headers = Object.assign({}, db.rest.headers, { 'x-hs-tab': TAB }); } catch (x) {}

  var HAMISI = ['events', 'tickets', 'photos', 'feedback', 'muracietler', 'budce_mekanlar', 'budce_menyular', 'budce_hesablar', 'sirket_maddeler', 'sirket_qeydler', 'admins'];
  var kanal = null, qosulub = false, basladi = false, gozleyen = {}, basqa = false, taymer = null, gizlenib = 0;

  /* ---------- Zolaq ---------- */
  function zolaq(goster) { var z = el('canliZolaq'); if (z) z.hidden = !goster; }
  el('canliYenile') && el('canliYenile').addEventListener('click', function () { zolaq(false); icraEt(true); });

  /* ---------- Admin hazırda nəsə edirmi? ---------- */
  function mesguldur() {
    if (document.querySelector('.modal:not([hidden])')) return true;           // istənilən pəncərə (forma, təsdiq, gözləmə)
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/axtar/i.test(a.id || '') && a.type !== 'search' && a.type !== 'checkbox' && a.type !== 'radio') return true;
    var f = el('gorusForm'); if (f && !f.hidden) return true;                  // görüş forması açıqdır
    return false;
  }
  function aktivTab() { var b = document.querySelector('[data-tab][aria-selected="true"]'); return b ? b.getAttribute('data-tab') : ''; }
  function var_(c) { for (var i = 1; i < arguments.length; i++) if (c[arguments[i]]) return true; return false; }

  /* ---------- Yeniləmə ---------- */
  function icraEt(mecburi) {
    if (el('app').hidden) return;
    var c = gozleyen; if (!Object.keys(c).length) return;
    if (!mecburi && mesguldur()) { if (basqa) zolaq(true); return; }
    gozleyen = {}; basqa = false; zolaq(false);
    var t = aktivTab();
    try {
      if (c.events && window.gorusleriYenile) window.gorusleriYenile();
      if (c.muracietler && window.mrTabSay) window.mrTabSay();
      if (var_(c, 'sirket_maddeler', 'sirket_qeydler', 'events') && window.skYenile) window.skYenile();   // menyudakı rəqəm də yenilənsin
      if (t === 'devetler') {
        var detal = el('dvDetal') && !el('dvDetal').hidden;
        if (detal) {
          if (var_(c, 'tickets', 'events') && window.dvBiletleriYenile) window.dvBiletleriYenile();
          if (var_(c, 'muracietler', 'tickets') && window.mrYenile) window.mrYenile();
        } else if (var_(c, 'events', 'tickets', 'muracietler') && window.dvSiyahi) window.dvSiyahi();
      }
      if (t === 'albom' && var_(c, 'photos', 'events') && window.albomYenile) window.albomYenile();
      if (t === 'statistika' && var_(c, 'events', 'tickets', 'photos', 'feedback') && window.stYukle) window.stYukle();
      if (t === 'budce' && var_(c, 'budce_mekanlar', 'budce_menyular', 'budce_hesablar', 'events', 'tickets') && window.bdYukle) window.bdYukle(true);
      if (t === 'hesab' && c.admins && window.hsAdminler) window.hsAdminler();
    } catch (x) { console.error(x); }
  }
  function qeydEt(cedveller, ozum) {
    if (!ozum) basqa = true;
    cedveller.forEach(function (c) { gozleyen[c] = true; });
    clearTimeout(taymer); taymer = setTimeout(function () { icraEt(false); }, 700);
  }
  // Zolaq görünürsə və admin işini bitiribsə — özü yenilənsin
  setInterval(function () { if (Object.keys(gozleyen).length && !document.hidden && !mesguldur()) icraEt(false); }, 2500);

  /* ---------- Kanal ---------- */
  function tokenYaz() {
    return db.auth.getSession().then(function (s) {
      var t = s && s.data && s.data.session && s.data.session.access_token;
      if (t && db.realtime && db.realtime.setAuth) db.realtime.setAuth(t);
      return t;
    });
  }
  function qosul() {
    if (kanal) { try { db.removeChannel(kanal); } catch (x) {} kanal = null; }
    qosulub = false;
    tokenYaz().then(function (t) {
      if (!t) return;
      kanal = db.channel('hs-admin', { config: { private: true } });
      kanal.on('broadcast', { event: 'deyisdi' }, function (m) {
        var p = (m && m.payload) || {};
        // Öz dəyişikliyimiz: yalnız görüş və şirkət siyahısının "son dəyişiklik vaxtı" təzələnsin (sonrakı düzəlişdə yalandan "bu arada dəyişib" çıxmasın)
        if (p.t && p.t === TAB) { if (p.c === 'events' || p.c === 'sirket_maddeler') qeydEt([p.c], true); return; }
        if (p.c) qeydEt([p.c]);
      });
      var bu = kanal;
      kanal.subscribe(function (st) {
        if (bu !== kanal) return;
        if (st === 'SUBSCRIBED') {
          var evvel = qosulub; qosulub = true;
          if (!evvel && basladi) qeydEt(HAMISI);  // bağlantı kəsilib qayıtdısa, arada buraxılanları götür
          basladi = true;
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
          qosulub = false;
          clearTimeout(qosul.t); qosul.t = setTimeout(function () { if (bu === kanal) qosul(); }, 15000);
        }
      });
    }).catch(function () { clearTimeout(qosul.t); qosul.t = setTimeout(qosul, 15000); });
  }
  db.auth.onAuthStateChange(function (hadise, s) {
    if (s && s.access_token && db.realtime && db.realtime.setAuth) db.realtime.setAuth(s.access_token);
    if (hadise === 'MFA_CHALLENGE_VERIFIED' && !el('app').hidden) qosul();
  });

  // Panel açılanda (giriş + iki addımlı yoxlamadan sonra) qoşul
  function appYoxla() { if (!el('app').hidden && !kanal) qosul(); }
  new MutationObserver(appYoxla).observe(el('app'), { attributes: true, attributeFilter: ['hidden'] });
  appYoxla();

  // Telefon arxa fondan qayıdanda: arada nə dəyişibsə, götür
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { gizlenib = Date.now(); return; }
    if (el('app').hidden) return;
    if (gizlenib && Date.now() - gizlenib > 15000) qeydEt(HAMISI);
    if (!qosulub) qosul();
  });
  // Ehtiyat: canlı bağlantı yoxdursa, hər 60 saniyədən bir yoxla
  setInterval(function () { if (!qosulub && !document.hidden && !el('app').hidden) qeydEt(HAMISI); }, 60000);

  /* ---------- Üst-üstə yazılmadan qoruma ---------- */
  // Saxlayanda baza "bu arada başqası dəyişib" deyirsə, soruşur. true = mənimkini yenə də saxla.
  window.hsToqqusma = function (ne) {
    return new Promise(function (res) {
      var m = el('tesdiq');
      el('tBasliq').textContent = 'Bu arada dəyişdirilib';
      el('tMetn').textContent = 'Siz düzəldərkən başqa admin bu ' + ne + ' dəyişib. Sizin düzəlişiniz hələ saxlanmayıb. ' +
        '«Mənimkini saxla» bassanız, onun dəyişikliyinin üzərinə sizinki yazılacaq. «Ləğv et» bassanız, yazdıqlarınız ekranda qalır — ' +
        'bağlayıb yenidən açanda onun versiyasını görəcəksiniz.';
      el('tBeli').textContent = 'Mənimkini saxla';
      m.hidden = false;
      function bitir(v) { m.hidden = true; el('tBeli').onclick = el('tXeyr').onclick = null; res(v); }
      el('tBeli').onclick = function () { bitir(true); };
      el('tXeyr').onclick = function () { bitir(false); };
    });
  };
})();
