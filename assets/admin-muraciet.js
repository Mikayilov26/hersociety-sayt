// HER Society — admin: iştirak müraciətləri (Dəvətlər → görüş → Müraciətlər)
// Statuslar: yeni → tesdiq (ödəniş gözlənilir) → odenildi (kartlar yaranır) / legv. Heç nə silinmir.
// Qonağa bütün mesajlar WhatsApp-da hazır açılır — admin yalnız "Göndər" basır.
(function () {
  var HS = window.HS, db = HS && HS.db, e = HS && HS.esc;
  var el = function (id) { return document.getElementById(id); };
  if (!db || !el('mrPanel')) return;

  var ev = null, list = [], silinenler = [], kartlar = {}, filtr = 'yeni', acik = null, ilk = true;
  /* Ödəniş rejimi (17 dekabr 2026): ABB ödəniş linki hələ aktiv deyil.
     false — "Təsdiqlə" qonağa "yeriniz rezerv edilib, ödəniş linki hazır olan kimi göndərəcəyik" mesajı göndərir (məbləğ və ödəniş qaydası yoxdur).
     true  — əvvəlki variant: ödəniş qaydası + məbləğ + şərt linkləri (odenisMesaji). Geri qaytarmaq üçün true etmək kifayətdir. */
  var ODENIS_AKTIV = false;
  var BASLIQ = { yeni: 'Yeni müraciətlər', tesdiq: ODENIS_AKTIV ? 'Ödəniş gözləyənlər' : 'Təsdiqlənib · ödəniş gözləyir', odenildi: 'Ödəniş edənlər', legv: 'Ləğv edilənlər', silinib: 'Silinənlər' };
  var BOS = { yeni: 'Yeni müraciət yoxdur.', tesdiq: 'Ödəniş gözləyən yoxdur.', odenildi: 'Hələ ödəniş edən yoxdur.', legv: 'Ləğv edilən yoxdur.', silinib: 'Silinən yoxdur.' };
  var SEBEBLER = [
    ['dolub', 'Yerlər dolub'],
    ['legv', 'Görüş ləğv olundu'],
    ['tarix', 'Görüşün tarixi dəyişdi'],
    ['diger', 'Başqa səbəb']
  ];
  var MOBIL = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function bildir(m) { var b = el('bildiris'); b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 3500); }
  function xeta(x) { console.error(x); bildir('Xəta baş verdi. İnterneti yoxlayıb yenidən cəhd edin.'); }
  function vaxt(iso) { var t = HS.hisseler(iso); return t.gun + ' ' + t.ay + ', ' + t.saat; }
  function nomreGoster(t) { var m = /^\+994(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(t); return m ? '+994 ' + m[1] + ' ' + m[2] + ' ' + m[3] + ' ' + m[4] : t; }
  function waLink(t, metn) { return 'https://wa.me/' + t.replace(/\D/g, '') + (metn ? '?text=' + encodeURIComponent(metn) : ''); }
  // Telefonda WhatsApp tətbiqi birbaşa açılır (arada brauzer pəncərəsi olmur — panelə "X" ilə qayıtmaq lazım deyil)
  function waTetbiq(t, metn) { return 'whatsapp://send?phone=' + t.replace(/\D/g, '') + (metn ? '&text=' + encodeURIComponent(metn) : ''); }
  function waAc(t, metn) {
    if (MOBIL) {
      var getdi = false, f = function () { if (document.hidden) getdi = true; };
      document.addEventListener('visibilitychange', f);
      location.href = waTetbiq(t, metn);
      // WhatsApp quraşdırılmayıbsa (tətbiq açılmadısa) — adi link
      setTimeout(function () {
        document.removeEventListener('visibilitychange', f);
        if (!getdi && !document.hidden) { var w = window.open(waLink(t, metn), '_blank'); if (!w) location.href = waLink(t, metn); }
      }, 2500);
      return;
    }
    var w = window.open(waLink(t, metn), '_blank');
    if (!w) location.href = waLink(t, metn);
  }
  function qiymet(m) { return m.qiymet != null ? +m.qiymet : (ev.price != null ? +ev.price : null); }
  // Yeni müraciətlərdə hər nəfərin qiyməti göndərilən anda saxlanır (endirimlə); köhnələrdə görüşün qiyməti
  function neferler(m) {
    if (m.nefer_qiymetler && m.nefer_qiymetler.length) return m.nefer_qiymetler.map(Number);
    var q = qiymet(m); return q == null ? null : m.adlar.map(function () { return q; });
  }
  function cem(m) {
    if (m.cem != null) return +m.cem;
    var l = neferler(m); return l == null ? null : Math.round(l.reduce(function (a, b) { return a + b; }, 0) * 100) / 100;
  }
  function haqqYazi(m) {
    var l = neferler(m); if (!l) return null;
    if (l.length === 1) return azn(l[0]);
    var eyni = l.every(function (x) { return x === l[0]; });
    return (eyni ? azn(l[0]) + ' × ' + l.length : l.map(function (x) { return (Math.round(x * 100) / 100).toString().replace('.', ','); }).join(' + ')) + ' = ' + azn(cem(m));
  }
  var linkAd = {};
  function menbe(m) { return m.link_id ? (linkAd[m.link_id] || 'Xüsusi link') : (m.nefer_qiymetler ? 'Sayt' : ''); }
  function azn(x) { return (Math.round(x * 100) / 100).toString().replace('.', ',') + ' AZN'; }
  function boyuk(w) { return w ? w.charAt(0).toLocaleUpperCase('az') + w.slice(1) : w; }
  function xanim(m) { return boyuk(m.adlar[0].split(' ')[0]) + ' xanım'; }
  function gorusYazi() {
    var t = HS.hisseler(ev.starts_at);
    return { tarix: t.gun + ' ' + t.ay, tam: t.gun + ' ' + t.ay + ', ' + t.hefte + (ev.time_tbd ? '' : ', saat ' + t.saat), ad: '«' + ev.title + '»' };
  }

  /* ---------- ABB Link üçün təyinat: "Ad Soyad 1 bilet 20.12.2026" ---------- */
  function teyinat(m) {
    var t = HS.hisseler(ev.starts_at), iki = function (x) { return (x < 10 ? '0' : '') + x; };
    var ay = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', month: 'numeric' }).format(new Date(ev.starts_at));
    return m.adlar[0].trim().split(/\s+/).map(boyuk).join(' ') + ' ' + m.adlar.length + ' bilet ' + iki(t.gun) + '.' + iki(ay) + '.' + t.il;
  }
  function kopyala(metn) {
    var ok = function () { bildir('Kopyalandı: ' + metn); };
    var kohne = function () {
      var x = document.createElement('textarea'), oldu = false;
      x.value = metn; x.readOnly = true; x.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(x); x.select(); x.setSelectionRange(0, metn.length);
      try { oldu = document.execCommand('copy'); } catch (y) {}
      x.remove();
      if (oldu) ok(); else bildir('Kopyalamaq alınmadı. Yenidən cəhd edin.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(metn).then(ok, kohne); else kohne();
  }

  /* ---------- Mesajlar ---------- */
  function odenisMesaji(m, qayda) {
    var g = gorusYazi(), n = m.adlar.length, h = haqqYazi(m);
    var s = 'Salam, ' + xanim(m) + '! HER Society-dən yazırıq 🌸\n\n' +
      g.tarix + ' tarixində keçiriləcək ' + g.ad + ' görüşünə müraciətiniz üçün təşəkkür edirik. ' +
      (n > 1 ? n + ' nəfərlik yeriniz' : 'Yeriniz') + ' sizin üçün saxlanılır.\n\n';
    if (h) s += 'İştirak haqqı: ' + h + '\n';
    if (qayda) s += qayda.trim() + '\n';
    s += '\nÖdənişdən sonra dəvət kartınızı göndərəcəyik.\n\n' +
      'İştirak şərtləri: https://hersociety.az/qaydalar\nGeri qaytarma siyasəti: https://hersociety.az/geri-qaytarma';
    return s;
  }
  // Ödəniş linki hələ olmayanda — şəxsi rezerv mesajı (məbləğsiz)
  function rezervMesaji(m) {
    var n = m.adlar.length;
    return 'Salam, ' + xanim(m) + '! 🤍\n\n' +
      'Ödəniş linkinin hazırlanması ilə bağlı kiçik texniki gecikmə yaşanır. Narahat olmayın, ' +
      (n > 1 ? 'sizin və qonaqlarınızın (' + n + ' nəfər) qeydiyyatı uğurla qeydə alınıb və yerləriniz rezerv edilib. ✨'
             : 'qeydiyyatınız uğurla qeydə alınıb və yeriniz rezerv edilib. ✨') + '\n\n' +
      'Ödəniş linki hazır olan kimi sizə göndərəcəyik. Ödəniş tamamlandıqdan sonra ' + (n > 1 ? 'biletləriniz' : 'biletiniz') + ' də təqdim olunacaq.\n\n' +
      'Anlayışınız və səbriniz üçün çox təşəkkür edirik! Sizinlə görüşümüzü səbirsizliklə gözləyirik. 🌸';
  }
  // ABB linki əl ilə yapışdırılıb göndərilir (17 dekabr 2026) — məbləğ yazılmır, linkdə görünür
  function linkMesaji(m, link) {
    var g = gorusYazi(), n = m.adlar.length;
    return 'Salam, ' + xanim(m) + '! 🌸\n\n' +
      'Gözlədiyiniz üçün təşəkkür edirik. ' + g.ad + ' görüşü üçün ödəniş linkiniz hazırdır:\n' + ((link || '').trim() || '[link]') + '\n\n' +
      'Ödəniş tamamlandıqdan sonra ' + (n > 1 ? 'biletlərinizi' : 'biletinizi') + ' sizə göndərəcəyik.\n\n' +
      'İştirak şərtləri: https://hersociety.az/qaydalar\nGeri qaytarma siyasəti: https://hersociety.az/geri-qaytarma\n\n' +
      'Sizinlə görüşümüzü səbirsizliklə gözləyirik. 🤍';
  }
  function kartMesaji(m) {
    var g = gorusYazi(), b = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; });
    return 'Salam, ' + xanim(m) + '! Ödənişiniz üçün təşəkkür edirik 🌸\n\n' +
      g.ad + ' görüşündə sizi gözləyirik: ' + g.tam + (ev.venue ? ', ' + ev.venue : '') + '.\n\n' +
      (b.length > 1 ? 'Dəvət kartlarınız:\n' : 'Dəvət kartınız:\n') +
      b.map(function (k) { return (b.length > 1 ? k.name + ' — ' : '') + HS.devetLink(k.secret) + '&kart=1'; }).join('\n') +
      '\n\nLinki açıb kartı şəkil kimi saxlaya bilərsiniz. Girişdə kartdakı QR kodu göstərməyiniz kifayətdir.';
  }
  function legvMesaji(m, novu, metn) {
    var g = gorusYazi(), odenib = !!m.odenildi_at, s = 'Salam, ' + xanim(m) + '! HER Society-dən yazırıq.\n\n';
    var geri = odenib ? '\n\nÖdədiyiniz məbləğ tam həcmdə geri qaytarılacaq.' : '';
    if (novu === 'dolub') s += g.ad + ' görüşünə marağınız üçün çox sağ olun. Təəssüf ki, bu görüş üçün bütün yerlər artıq dolub və müraciətinizi qəbul edə bilmirik.' + geri + '\n\nNövbəti görüşlərimizdə sizi aramızda görməyə şad olarıq 🌸';
    else if (novu === 'legv') s += 'Təəssüf ki, ' + g.tarix + ' tarixinə planlaşdırılan ' + g.ad + ' görüşü ləğv olundu, ona görə müraciətinizi ləğv etməli olduq.' + geri + ' Narahatlığa görə üzr istəyirik.\n\nNövbəti görüşlərimizdə sizi aramızda görməyə şad olarıq 🌸';
    else if (novu === 'tarix') s += g.ad + ' görüşünün tarixi dəyişdi, ona görə müraciətinizi ləğv etdik. Yeni tarix barədə ayrıca məlumat verəcəyik.' + (odenib ? '\n\nİstəsəniz, ödədiyiniz məbləğ tam həcmdə geri qaytarılacaq.' : '') + '\n\nAnlayışınız üçün təşəkkür edirik 🌸';
    else s += g.ad + ' görüşünə müraciətiniz ləğv edildi. Səbəb: ' + ((metn || '').trim() || '…') + (odenib ? '\n\nÖdədiyiniz məbləğ geri qaytarma siyasətimizə uyğun olaraq qaytarılacaq.' : '') + '\n\nAnlayışınız üçün təşəkkür edirik 🌸';
    return s;
  }
  function sebebAdi(novu, metn) {
    var x = SEBEBLER.filter(function (s) { return s[0] === novu; })[0];
    return novu === 'diger' ? (metn || '').trim() : (x ? x[1] : '');
  }
  function sebebNovu(yazi) {
    var x = SEBEBLER.filter(function (s) { return s[1] === yazi; })[0];
    return x ? x[0] : 'diger';
  }

  /* ---------- Yükləmə ---------- */
  window.mrYukle = function (g) {
    ev = g; filtr = 'yeni'; acik = null; ilk = true; list = [];
    el('mrDolub').checked = !!g.seats_full;
    el('mrSiyahi').innerHTML = ''; el('mrXulase').textContent = 'Yüklənir…'; el('mrBasliq').textContent = '';
    yukle();
  };
  window.mrYenile = function () { if (ev) return yukle(); };
  function yukle() {
    var id = ev.id;
    db.from('xususi_linkler').select('id,ad').eq('event_id', id).then(function (r) {
      if (r.error || !r.data) return;
      r.data.forEach(function (l) { linkAd[l.id] = l.ad; });
      if (ev && ev.id === id && list.length) ciz();
    });
    return db.from('muracietler').select('*').eq('event_id', id).order('created_at', { ascending: false }).then(function (r) {
      if (r.error) throw r.error;
      if (!ev || ev.id !== id) return;
      // Silinən (sınaq/səhv) müraciətlər ayrıca: siyahıya, yer sayına və gəlirə düşmür
      silinenler = (r.data || []).filter(function (m) { return m.silinib_at; });
      list = (r.data || []).filter(function (m) { return !m.silinib_at; });
      var ids = list.concat(silinenler).filter(function (m) { return m.odenildi_at; }).map(function (m) { return m.id; });
      if (!ids.length) { kartlar = {}; return; }
      return db.from('tickets').select('id,name,secret,revoked,muraciet_id,num').in('muraciet_id', ids).order('num').then(function (t) {
        if (t.error) throw t.error;
        kartlar = {};
        (t.data || []).forEach(function (k) { (kartlar[k.muraciet_id] = kartlar[k.muraciet_id] || []).push(k); });
      });
    }).then(ciz).catch(xeta);
  }

  function ciz() {
    var say = { yeni: 0, tesdiq: 0, odenildi: 0, legv: 0 }, nefer = { tesdiq: 0, odenildi: 0 }, gelir = 0;
    list.forEach(function (m) {
      say[m.status]++;
      // Yer: ödəniş gözləyənlər + ödəyənlərin etibarlı kartları (ləğv olunmuş kart yer tutmur)
      if (m.status === 'tesdiq') nefer.tesdiq += m.adlar.length;
      if (m.status === 'odenildi') nefer.odenildi += kartlar[m.id] ? kartlar[m.id].filter(function (k) { return !k.revoked; }).length : m.adlar.length;
      if (m.status === 'odenildi' && cem(m) != null) gelir += cem(m);
    });
    if (ilk) { ilk = false; filtr = say.yeni ? 'yeni' : say.tesdiq ? 'tesdiq' : say.odenildi ? 'odenildi' : 'yeni'; }
    document.querySelectorAll('#mrFiltr [data-mf]').forEach(function (b) {
      var k = b.getAttribute('data-mf');
      b.setAttribute('aria-pressed', String(k === filtr));
      b.querySelector('b').textContent = say[k];
    });
    var ayrilan = nefer.tesdiq + nefer.odenildi;
    el('mrXulase').innerHTML = (ev.capacity ? 'Yer: <b>' + ayrilan + '/' + ev.capacity + '</b>' : 'Ayrılan yer: <b>' + ayrilan + '</b>') +
      (gelir ? ' · ' + azn(gelir) : '');
    el('mrBasliq').textContent = BASLIQ[filtr];
    var g = filtr === 'silinib' ? silinenler : list.filter(function (m) { return m.status === filtr; });
    el('mrSiyahi').innerHTML = g.map(kartHtml).join('') || '<p class="bos-qeyd">' + (list.length ? BOS[filtr] : 'Hələ müraciət yoxdur. Saytda növbəti görüş kartında “İştirak etmək istəyirəm” düyməsi var.') + '</p>';
    var l = el('mrLegvGoster'), sl = el('mrSilGoster');
    if (filtr === 'legv' || filtr === 'silinib') { l.hidden = false; l.textContent = '← Aktiv müraciətlərə qayıt'; if (sl) sl.hidden = true; }
    else {
      l.hidden = !say.legv; l.textContent = 'Ləğv edilənlər (' + say.legv + ')';
      if (sl) { sl.hidden = !silinenler.length; sl.textContent = 'Silinənlər (' + silinenler.length + ')'; }
    }
    if (window.dvMrSay) window.dvMrSay(say.yeni);
    if (window.mrTabSay) window.mrTabSay();
  }

  function esasDuyme(m) {
    if (m.silinib_at) return ['silberpa', 'Bərpa et', ''];
    if (m.status === 'yeni') return ['tesdiq', 'Təsdiqlə', 'dolu'];
    if (m.status === 'tesdiq') return ODENIS_AKTIV || m.odenis_link_at ? ['odenildi', 'Ödənildi', 'dolu'] : ['link', 'Ödəniş', 'dolu'];
    if (m.status === 'odenildi') return m.kart_mesaj_at ? ['kart', 'Kartları yenidən göndər', ''] : ['kart', 'Kartları göndər', 'dolu'];
    return ['berpa', 'Bərpa et', ''];
  }
  function elaveDuymeler(m) {
    var d = [];
    if (m.silinib_at) return d;
    if (m.status === 'yeni') d.push(['odenildi', 'Ödənildi (təsdiqsiz)']);
    if (m.status === 'tesdiq') d.push(['odenis', ODENIS_AKTIV ? 'Ödəniş mesajını yenidən aç' : 'Təsdiq mesajını yenidən aç']);
    if (m.status === 'tesdiq' && !ODENIS_AKTIV && m.odenis_link_at) { d.push(['link', 'Linki yenidən göndər']); d.push(['nagd', 'Nağd ödənildi']); }
    if (m.status === 'legv') d.push(['legvmesaj', 'Ləğv mesajını aç']);
    if (m.status !== 'legv') d.push(['legv', 'Ləğv et', 'tehlike']);
    d.push(['sil', 'Sil (sınaq / səhv müraciət)', 'tehlike']);
    return d;
  }

  function kartHtml(m) {
    var c = cem(m), n = m.adlar.length, ac = acik === m.id, d = esasDuyme(m), iz = [];
    if (m.odenis_mesaj_at) iz.push((ODENIS_AKTIV ? 'Ödəniş' : 'Təsdiq') + ' mesajı göndərilib: ' + vaxt(m.odenis_mesaj_at));
    if (m.odenis_link_at) iz.push('Ödəniş linki göndərilib: ' + vaxt(m.odenis_link_at));
    if (m.odenildi_at) iz.push((m.odenis_usulu === 'nagd' ? 'Nağd ödənilib: ' : 'Ödənilib: ') + vaxt(m.odenildi_at));
    if (m.kart_mesaj_at) iz.push('Kart göndərilib: ' + vaxt(m.kart_mesaj_at));
    if (m.legv_at) iz.push('Ləğv edilib: ' + vaxt(m.legv_at));
    var alt = [n + ' nəfər'];
    if (c != null) alt.push(azn(c));
    alt.push(vaxt(m.created_at));
    var mn = menbe(m);
    var qeyd = m.silinib_at ? 'Silinib: ' + vaxt(m.silinib_at) + (m.silen ? ' · ' + m.silen : '') : m.status === 'tesdiq' && !ODENIS_AKTIV ? (m.odenis_link_at ? 'Link göndərildi · ödəniş gözləyirik' : 'Ödəniş linki gözləyir') : m.status === 'tesdiq' && m.odenis_mesaj_at ? 'Ödəniş mesajı göndərilib' : m.status === 'odenildi' && m.kart_mesaj_at ? 'Kart göndərilib ✓' + (m.odenis_usulu === 'nagd' ? ' · nağd' : '') : m.status === 'odenildi' && m.odenis_usulu === 'nagd' ? 'Nağd ödənilib' : m.status === 'legv' && m.legv_sebebi ? 'Səbəb: ' + m.legv_sebebi : '';
    return '<div class="mr-kart mr-' + m.status + (ac ? ' acik' : '') + '">' +
      '<div class="mr-bas"><div class="mr-ad">' + e(m.adlar[0]) + (n > 1 ? ' <small>+' + (n - 1) + '</small>' : '') + '</div>' +
        '<button type="button" class="mr-kopya" data-kopya="' + m.id + '" aria-label="Ödəniş təyinatını kopyala: ' + e(teyinat(m)) + '">Kopyala</button>' +
        '<button type="button" class="mr-daha" data-daha="' + m.id + '" aria-expanded="' + ac + '" aria-label="Ətraflı">' + (ac ? '×' : '⋯') + '</button></div>' +
      '<div class="mr-alt">' + alt.join(' · ') + '</div>' +
      (mn ? '<div class="mr-menbe">' + e(mn) + '</div>' : '') +
      (qeyd ? '<div class="mr-qeyd">' + e(qeyd) + '</div>' : '') +
      (ac ? '<div class="mr-ic">' +
        (n > 1 ? '<div class="mr-adlar">' + m.adlar.map(function (a, i) { return (i + 1) + '. ' + e(a); }).join('<br>') + '</div>' : '') +
        '<a class="mr-nomre" href="' + (MOBIL ? waTetbiq(m.telefon, '') : waLink(m.telefon, '')) + '">' + nomreGoster(m.telefon) + ' · WhatsApp</a>' +
        (neferler(m) && n > 1 ? '<div class="mr-iz">İştirak haqqı: ' + e(haqqYazi(m)) + '</div>' : '') +
        (iz.length ? '<div class="mr-iz">' + iz.join('<br>') + '</div>' : '') +
        '<div class="mr-elave">' + elaveDuymeler(m).map(function (x) { return '<button class="duyme kicik ' + (x[2] || '') + '" type="button" data-mr="' + x[0] + '" data-id="' + m.id + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '</div>' : '') +
      '<button class="duyme mr-esas ' + d[2] + '" type="button" data-mr="' + d[0] + '" data-id="' + m.id + '">' + d[1] + '</button>' +
      '</div>';
  }

  el('mrFiltr').addEventListener('click', function (x) {
    var b = x.target.closest('[data-mf]'); if (!b) return;
    filtr = b.getAttribute('data-mf'); acik = null; ciz();
  });
  el('mrLegvGoster').addEventListener('click', function () {
    var say = list.filter(function (m) { return m.status === 'yeni'; }).length;
    filtr = (filtr === 'legv' || filtr === 'silinib') ? (say ? 'yeni' : 'tesdiq') : 'legv'; acik = null; ciz();
  });
  if (el('mrSilGoster')) el('mrSilGoster').addEventListener('click', function () { filtr = 'silinib'; acik = null; ciz(); });

  el('mrDolub').addEventListener('change', function () {
    var v = el('mrDolub').checked;
    db.from('events').update({ seats_full: v }).eq('id', ev.id).then(function (r) {
      if (r.error) { el('mrDolub').checked = !v; return xeta(r.error); }
      ev.seats_full = v;
      bildir(v ? 'Saytda “Yerlər dolub” yazılır, yeni müraciət qəbul olunmur.' : 'Saytda müraciət düyməsi yenidən görünür.');
    });
  });

  /* ---------- Pəncərə (telefonda aşağıdan çıxır) ---------- */
  function modal(basliq, ic, duymeler) {
    pencere = null;
    el('mrmBasliq').textContent = basliq; el('mrmIc').innerHTML = ic;
    el('mrmIc').onchange = null; el('mrmIc').oninput = null;   // köhnə pəncərənin dinləyiciləri qalmasın
    el('mrmDuymeler').innerHTML = duymeler.map(function (d, i) { return '<button class="duyme ' + (d[2] || '') + '" type="button" data-i="' + i + '">' + d[0] + '</button>'; }).join('');
    el('mrModal').hidden = false;
    el('mrmDuymeler').onclick = function (x) {
      var b = x.target.closest('[data-i]'); if (!b) return;
      var f = duymeler[+b.getAttribute('data-i')][1];
      if (f() !== false) el('mrModal').hidden = true;
    };
  }
  el('mrModal').addEventListener('click', function (x) { if (x.target === el('mrModal')) el('mrModal').hidden = true; });

  /* ---------- Pəncərə açıq ikən başqa admin eyni müraciətlə işləsə (3 dekabr 2026) ----------
     Pəncərə açılanda və hər canlı siqnalda (admin-canli.js) müraciətin təzə vəziyyəti yoxlanır.
     Status və ya bu pəncərənin mesajı başqası tərəfindən dəyişibsə, düymə bağlanır — qonağa ikinci mesaj getmir. */
  var pencere = null;
  var DEYISIB = {
    tesdiq: 'Bu müraciəti bu arada başqa admin təsdiqləyib.',
    odenildi: 'Bu müraciət bu arada ödənilmiş kimi qeyd olunub.',
    legv: 'Bu müraciət bu arada ləğv edilib.',
    yeni: 'Bu müraciətin statusu bu arada dəyişib.'
  };
  function pencereIzle(m, sahe) {
    pencere = { id: m.id, status: m.status, sahe: sahe || null, deyer: sahe ? (m[sahe] || null) : null, bagli: false };
    window.mrPencereYoxla();
  }
  window.mrPencereYoxla = function () {
    var p = pencere; if (!p || el('mrModal').hidden) return;
    db.from('muracietler').select('id,status,odenis_mesaj_at,odenis_link_at,kart_mesaj_at,legv_mesaj_at').eq('id', p.id).maybeSingle().then(function (r) {
      if (r.error || !r.data || p !== pencere || p.bagli || el('mrModal').hidden) return;
      var d = r.data, sebeb = null;
      if (d.status !== p.status) sebeb = DEYISIB[d.status] || 'Bu müraciətin statusu bu arada dəyişib.';
      else if (p.sahe && (d[p.sahe] || null) !== p.deyer) sebeb = 'Bu mesajı başqa admin indicə göndərib (' + vaxt(d[p.sahe]) + ').';
      if (!sebeb) return;
      p.bagli = true;
      var x = document.createElement('p'); x.className = 'xeberdarliq';
      x.textContent = sebeb + ' Qonağa ikinci mesaj getməsin deyə bu pəncərədən göndərmək bağlandı.';
      el('mrmIc').insertBefore(x, el('mrmIc').firstChild);
      el('mrmDuymeler').innerHTML = '<button class="duyme dolu" type="button">Bağla</button>';
      el('mrmDuymeler').onclick = function () { el('mrModal').hidden = true; pencere = null; };
      el('mrmIc').scrollTop = 0;
      yukle();
    });
  };
  function qeydEt(m, sahe) {
    var u = {}; u[sahe] = new Date().toISOString();
    return db.from('muracietler').update(u).eq('id', m.id).then(function (r) { if (r.error) console.error(r.error); return yukle(); });
  }
  function onizleSahe(metn) { return '<div class="sahe"><label for="mrMetn">WhatsApp mesajı (dəyişə bilərsiniz)</label><textarea id="mrMetn" rows="9">' + e(metn) + '</textarea></div>'; }

  el('mrSiyahi').addEventListener('click', function (x) {
    var t = x.target.closest('[data-daha]');
    if (t) { var id = t.getAttribute('data-daha'); acik = acik === id ? null : id; ciz(); return; }
    var kp = x.target.closest('[data-kopya]');
    if (kp) { var km = list.concat(silinenler).filter(function (k) { return k.id === kp.getAttribute('data-kopya'); })[0]; if (km) kopyala(teyinat(km)); return; }
    var b = x.target.closest('[data-mr]'); if (!b) return;
    var m = list.concat(silinenler).filter(function (k) { return k.id === b.getAttribute('data-id'); })[0]; if (!m) return;
    var a = b.getAttribute('data-mr');
    if (a === 'tesdiq' || a === 'odenis') return tesdiqAc(m, a === 'odenis');
    if (a === 'odenildi') return odenildiAc(m);
    if (a === 'link') return linkAc(m);
    if (a === 'nagd') return nagdAc(m);
    if (a === 'kart') return kartAc(m);
    if (a === 'legv') return legvAc(m);
    if (a === 'legvmesaj') return legvMesajAc(m);
    if (a === 'berpa') return berpaAc(m);
    if (a === 'sil') return silAc(m, true);
    if (a === 'silberpa') return silAc(m, false);
  });

  // Sil: bazadan silinmir — siyahıdan, yer sayından və gəlirdən çıxır, kartları etibarsız olur. "Silinənlər"dən bərpa olunur.
  function silAc(m, sil) {
    var kartSay = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; }).length;
    modal(sil ? 'Müraciət silinsin?' : 'Müraciət bərpa edilsin?',
      insanlar(m) + (sil
        ? '<p>Sınaq və ya səhv müraciət üçündür. Qonağa mesaj getmir.</p><p>Müraciət siyahıdan, yer sayından və gəlirdən çıxacaq' + (kartSay ? ', ' + kartSay + ' dəvət kartı etibarsız olacaq' : '') + '. Qeyd itmir — aşağıdakı “Silinənlər” bölməsindən bərpa edə bilərsiniz.</p>'
        : '<p>Müraciət əvvəlki yerinə qayıdacaq' + (m.status === 'odenildi' ? ', dəvət kartları yenidən etibarlı olacaq' : '') + '.</p>'),
      [[sil ? 'Sil' : 'Bərpa et', function () {
        db.rpc('muraciet_sil', { m: m.id, sil: sil }).then(function (r) {
          if (r.error) return xeta(r.error);
          if (r.data === 'artiq') return bildir('Bu nömrə ilə bu görüşə başqa aktiv müraciət var.');
          bildir(sil ? 'Müraciət silindi.' : 'Müraciət bərpa olundu.');
          if (window.dvBiletleriYenile) window.dvBiletleriYenile();
          if (!sil) filtr = 'yeni';
          ilk = !sil; acik = null; yukle();
        });
      }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m);
  }

  function insanlar(m) { return '<p class="mr-m-ad">' + m.adlar.map(e).join(', ') + '<br><small>' + m.adlar.length + ' nəfər' + (cem(m) != null ? ' · <b>' + azn(cem(m)) + '</b>' : '') + '</small></p>'; }

  function tesdiqAc(m, yeniden) {
    if (!ODENIS_AKTIV) return rezervAc(m, yeniden);
    var qayda = ''; try { qayda = localStorage.getItem('hs-odenis-qayda') || ''; } catch (x) {}
    modal(yeniden ? 'Ödəniş mesajı' : 'Təsdiq və ödəniş mesajı',
      insanlar(m) +
      (neferler(m) == null ? '<p class="xeberdarliq">Görüşə qiymət yazılmayıb. Görüşlər → Düzəlt bölməsində qiyməti yazsanız, məbləğ mesaja avtomatik düşəcək.</p>' : '') +
      '<div class="sahe"><label for="mrQayda">Ödəniş qaydası (yadda qalır)</label><textarea id="mrQayda" rows="3" placeholder="məs. Ödəniş linki və ya kart nömrəsi">' + e(qayda) + '</textarea></div>' +
      onizleSahe(odenisMesaji(m, qayda)),
      [[yeniden ? 'WhatsApp-a göndər' : 'Təsdiqlə və WhatsApp-a göndər', function () {
        try { localStorage.setItem('hs-odenis-qayda', el('mrQayda').value); } catch (x) {}
        var metn = el('mrMetn').value;
        var p = yeniden ? Promise.resolve({ data: 'ok' }) : db.rpc('muraciet_tesdiq', { m: m.id });
        waAc(m.telefon, metn);
        p.then(function (r) {
          if (r.error) return xeta(r.error);
          if (!yeniden && r.data !== 'ok') bildir('Status artıq dəyişib. Siyahı yeniləndi.');
          return qeydEt(m, 'odenis_mesaj_at');
        });
      }, 'dolu'], ['Geri', function () {}]]);
    el('mrQayda').oninput = function () { el('mrMetn').value = odenisMesaji(m, el('mrQayda').value); };
    pencereIzle(m, 'odenis_mesaj_at');
  }

  // Ödəniş linki hələ yoxdur: təsdiq + şəxsi rezerv mesajı. Status "tesdiq" olur (yer tutur), kart yalnız "Ödənildi"dən sonra.
  function rezervAc(m, yeniden) {
    modal('Təsdiq mesajı',
      insanlar(m) +
      '<p style="font-size:15px">Müraciət təsdiqlənəcək, yer rezerv olunacaq. Ödəniş gələndə “Ödənildi” basırsınız, sonra kartlar göndərilir.</p>' +
      onizleSahe(rezervMesaji(m)),
      [[yeniden ? 'WhatsApp-a göndər' : 'Təsdiqlə və WhatsApp-a göndər', function () {
        var metn = el('mrMetn').value;
        var p = yeniden ? Promise.resolve({ data: 'ok' }) : db.rpc('muraciet_tesdiq', { m: m.id });
        waAc(m.telefon, metn);
        p.then(function (r) {
          if (r.error) return xeta(r.error);
          if (!yeniden && r.data !== 'ok') bildir('Status artıq dəyişib. Siyahı yeniləndi.');
          return qeydEt(m, 'odenis_mesaj_at');
        });
      }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m, 'odenis_mesaj_at');
  }

  function odenildiSonra(m, r) {
    if (r.error) return xeta(r.error);
    if (r.data !== 'ok') { bildir('Status artıq dəyişib. Siyahı yeniləndi.'); return yukle(); }
    bildir(m.adlar.length > 1 ? m.adlar.length + ' dəvət kartı yarandı.' : 'Dəvət kartı yarandı.');
    if (window.dvBiletleriYenile) window.dvBiletleriYenile();
    filtr = 'odenildi';
    yukle().then(function () {
      var y = list.filter(function (k) { return k.id === m.id; })[0];
      if (y) kartAc(y);
    });
  }

  // Ödəniş: ABB linkini yapışdır → WhatsApp; və ya nağd ödənildi
  function linkAc(m) {
    var deyisib = false;
    modal(m.odenis_link_at ? 'Linki yenidən göndər' : 'Ödəniş',
      insanlar(m) +
      '<div class="sahe"><label for="mrLink">ABB ödəniş linki</label><input id="mrLink" type="url" inputmode="url" autocomplete="off" placeholder="https://…" value="' + e(m.odenis_link || '') + '"></div>' +
      onizleSahe(linkMesaji(m, m.odenis_link)),
      [['Linki WhatsApp-a göndər', function () {
        var link = el('mrLink').value.trim();
        if (!/^https:\/\/\S+$/.test(link)) { bildir('Linki yapışdırın (https:// ilə başlamalıdır).'); el('mrLink').focus(); return false; }
        var metn = deyisib ? el('mrMetn').value : linkMesaji(m, link);
        if (metn.indexOf(link) < 0) { bildir('Mesajda link yoxdur. Mətni yoxlayın.'); return false; }
        waAc(m.telefon, metn);
        db.rpc('muraciet_link', { m: m.id, link: link }).then(function (r) {
          if (r.error) return xeta(r.error);
          if (r.data !== 'ok') bildir(r.data === 'link' ? 'Link düzgün deyil.' : 'Status artıq dəyişib. Siyahı yeniləndi.');
          else bildir('Link göndərildi · ödəniş gözləyirik.');
          return yukle();
        });
      }, 'dolu'], ['Nağd ödənildi', function () { setTimeout(function () { nagdAc(m); }, 0); }], ['Geri', function () {}]]);
    el('mrmIc').oninput = function (x) {
      if (x.target.id === 'mrMetn') deyisib = true;
      if (x.target.id === 'mrLink' && !deyisib) el('mrMetn').value = linkMesaji(m, el('mrLink').value);
    };
    pencereIzle(m, 'odenis_link_at');
  }

  function nagdAc(m) {
    modal('Nağd ödənilib?',
      insanlar(m) + '<p>Müraciət “Ödənilib” olacaq, ödəniş üsulu “nağd” kimi qeyd olunacaq. Hər nəfər üçün QR-lı dəvət kartı yaranacaq, sonra kartları WhatsApp-a göndərəcəksiniz.</p>',
      [['Bəli, nağd ödənilib', function () {
        db.rpc('muraciet_nagd', { m: m.id }).then(function (r) { odenildiSonra(m, r); });
      }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m);
  }

  function odenildiAc(m) {
    modal('Ödəniş alınıb?',
      insanlar(m) + '<p>Hər nəfər üçün QR-lı dəvət kartı yaranacaq və Qonaqlar siyahısına düşəcək. Sonra kartları bir toxunuşla WhatsApp-a göndərəcəksiniz.</p>',
      [['Bəli, ödənilib', function () {
        db.rpc('muraciet_odenildi', { m: m.id }).then(function (r) { odenildiSonra(m, r); });
      }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m);
  }

  function kartAc(m) {
    var b = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; });
    if (!b.length) { bildir('Bu müraciətin aktiv kartı yoxdur.'); return; }
    modal('Kartları göndər',
      insanlar(m) + '<p style="font-size:16px">Mesajda hər nəfərin şəxsi dəvət linki var. Qonaq linki açanda kartını QR ilə görür, şəkil və ya PDF kimi saxlaya bilir.</p>' + onizleSahe(kartMesaji(m)),
      [['WhatsApp-a göndər', function () { waAc(m.telefon, el('mrMetn').value); qeydEt(m, 'kart_mesaj_at'); }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m, 'kart_mesaj_at');
  }

  function legvAc(m) {
    var odenib = m.status === 'odenildi', kartSay = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; }).length;
    var deyisib = false;  // admin mətni əl ilə dəyişibsə, onun mətni göndərilir
    modal('Müraciəti ləğv etmək',
      insanlar(m) +
      (odenib ? '<p class="xeberdarliq">Bu müraciət ödənilib. ' + (kartSay ? kartSay + ' dəvət kartı “ləğv olunub” olacaq (silinmir). ' : '') + 'Pulun qaytarılmasını ayrıca edin.</p>' : '') +
      '<fieldset class="mr-sebeb"><legend class="etiket">Səbəb</legend>' +
      SEBEBLER.map(function (s, i) { return '<label class="yoxla"><input type="radio" name="mrSebeb" value="' + s[0] + '"' + (i === 0 ? ' checked' : '') + '> ' + s[1] + '</label>'; }).join('') +
      '<textarea id="mrSebebMetn" rows="2" placeholder="Səbəbi yazın" hidden></textarea></fieldset>' +
      '<label class="yoxla"><input type="checkbox" id="mrMesajGonder" checked> Qonağa WhatsApp mesajı göndər</label>' +
      onizleSahe(legvMesaji(m, 'dolub')),
      [['', function () {
        var novu = secilen(), metn = el('mrSebebMetn').value;
        if (novu === 'diger' && !metn.trim()) { bildir('Səbəbi yazın.'); return false; }
        var mesaj = el('mrMesajGonder').checked;
        // Mesaj göndərmə anında seçilmiş səbəbə görə yenidən hazırlanır (admin əl ilə dəyişməyibsə)
        if (mesaj) waAc(m.telefon, deyisib ? el('mrMetn').value : legvMesaji(m, novu, metn));
        db.rpc('muraciet_legv', { m: m.id, sebeb: sebebAdi(novu, metn) }).then(function (r) {
          if (r.error) return xeta(r.error);
          bildir('Müraciət ləğv edildi.');
          if (kartSay && window.dvBiletleriYenile) window.dvBiletleriYenile();
          return mesaj ? qeydEt(m, 'legv_mesaj_at') : yukle();
        });
      }, 'dolu'], ['Geri', function () {}]]);
    function secilen() { return (el('mrmIc').querySelector('input[name="mrSebeb"]:checked') || {}).value || 'dolub'; }
    function yenile() {
      var novu = secilen(), gonder = el('mrMesajGonder').checked;
      el('mrSebebMetn').hidden = novu !== 'diger';
      el('mrMetn').closest('.sahe').hidden = !gonder;
      if (!deyisib) el('mrMetn').value = legvMesaji(m, novu, el('mrSebebMetn').value);
      el('mrmDuymeler').querySelector('[data-i="0"]').textContent = gonder ? 'Ləğvi təsdiqlə və WhatsApp-a göndər' : 'Ləğvi təsdiqlə';
    }
    el('mrmIc').onchange = function (x) { if (x.target.name === 'mrSebeb' || x.target.id === 'mrMesajGonder') yenile(); };
    el('mrmIc').oninput = function (x) { if (x.target.id === 'mrSebebMetn') yenile(); if (x.target.id === 'mrMetn') deyisib = true; };
    yenile();
    pencereIzle(m);
  }

  function legvMesajAc(m) {
    var novu = sebebNovu(m.legv_sebebi || '');
    modal('Ləğv mesajı', insanlar(m) + onizleSahe(legvMesaji(m, novu, m.legv_sebebi)),
      [['WhatsApp-a göndər', function () { waAc(m.telefon, el('mrMetn').value); qeydEt(m, 'legv_mesaj_at'); }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m, 'legv_mesaj_at');
  }

  function berpaAc(m) {
    modal('Müraciət bərpa edilsin?',
      insanlar(m) + '<p>Müraciət əvvəlki statusuna qayıdacaq' + ((kartlar[m.id] || []).length ? ', dəvət kartları yenidən etibarlı olacaq' : '') + '.</p>',
      [['Bərpa et', function () {
        db.rpc('muraciet_berpa', { m: m.id }).then(function (r) {
          if (r.error) return xeta(r.error);
          if (r.data === 'artiq') return bildir('Bu nömrə ilə bu görüşə başqa aktiv müraciət var.');
          bildir('Müraciət bərpa olundu.');
          if (window.dvBiletleriYenile) window.dvBiletleriYenile();
          ilk = true; yukle();
        });
      }, 'dolu'], ['Geri', function () {}]]);
    pencereIzle(m);
  }

  /* ---------- Dəvətlər tabında yeni müraciət sayı ---------- */
  window.mrTabSay = function () {
    return db.from('muracietler').select('id', { count: 'exact', head: true }).eq('status', 'yeni').is('silinib_at', null).then(function (r) {
      var s = el('mrTabSay'); if (!s || r.error) return;
      s.textContent = r.count || ''; s.hidden = !r.count;
    });
  };
  setInterval(function () { if (!document.hidden && !el('app').hidden) window.mrTabSay(); }, 60000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || el('app').hidden) return;
    window.mrTabSay();
    if (ev && !el('dvDetal').hidden && !el('mrPanel').hidden) yukle();
  });
})();
