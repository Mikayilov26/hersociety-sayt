// HER Society — admin: iştirak müraciətləri (Dəvətlər → görüş → Müraciətlər)
// Statuslar: yeni → tesdiq (ödəniş gözlənilir) → odenildi (kartlar yaranır) / legv. Heç nə silinmir.
// Qonağa bütün mesajlar WhatsApp-da hazır açılır — admin yalnız "Göndər" basır.
(function () {
  var HS = window.HS, db = HS && HS.db, e = HS && HS.esc;
  var el = function (id) { return document.getElementById(id); };
  if (!db || !el('mrPanel')) return;

  var ev = null, list = [], kartlar = {}, filtr = 'hamisi', acik = null, ilk = true;
  var STATUS = { yeni: 'Yeni', tesdiq: 'Ödəniş gözlənilir', odenildi: 'Ödənilib', legv: 'Ləğv edilib' };
  var FILTR = { yeni: 'Yeni', tesdiq: 'Gözləyir', odenildi: 'Ödənilib', legv: 'Ləğv', hamisi: 'Hamısı' };
  var SEBEBLER = [
    ['dolub', 'Yerlər dolub'],
    ['legv', 'Görüş ləğv olundu'],
    ['tarix', 'Görüşün tarixi dəyişdi'],
    ['diger', 'Başqa səbəb']
  ];

  function bildir(m) { var b = el('bildiris'); b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 3500); }
  function xeta(x) { console.error(x); bildir('Xəta baş verdi. İnterneti yoxlayıb yenidən cəhd edin.'); }
  function vaxt(iso) { var t = HS.hisseler(iso); return t.gun + ' ' + t.ay + ', ' + t.saat; }
  function nomreGoster(t) { var m = /^\+994(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(t); return m ? '+994 ' + m[1] + ' ' + m[2] + ' ' + m[3] + ' ' + m[4] : t; }
  function waLink(t, metn) { return 'https://wa.me/' + t.replace(/\D/g, '') + '?text=' + encodeURIComponent(metn); }
  function waAc(t, metn) {
    var u = waLink(t, metn), w = window.open(u, '_blank');
    if (!w) location.href = u;
  }
  function qiymet(m) { var q = m.qiymet != null ? +m.qiymet : (ev.price != null ? +ev.price : null); return q; }
  function cem(m) { var q = qiymet(m); return q == null ? null : Math.round(q * m.adlar.length * 100) / 100; }
  function azn(x) { return (Math.round(x * 100) / 100).toString().replace('.', ',') + ' AZN'; }
  function xanim(m) { return m.adlar[0].split(' ')[0] + ' xanım'; }
  function gorusYazi() {
    var t = HS.hisseler(ev.starts_at);
    return { tarix: t.gun + ' ' + t.ay, tam: t.gun + ' ' + t.ay + ', ' + t.hefte + (ev.time_tbd ? '' : ', saat ' + t.saat), ad: '«' + ev.title + '»' };
  }

  /* ---------- Mesajlar ---------- */
  function odenisMesaji(m, qayda) {
    var g = gorusYazi(), n = m.adlar.length, q = qiymet(m), c = cem(m);
    var s = 'Salam, ' + xanim(m) + '! HER Society-dən yazırıq 🌸\n\n' +
      g.tarix + ' tarixində keçiriləcək ' + g.ad + ' görüşünə müraciətiniz üçün təşəkkür edirik. ' +
      (n > 1 ? n + ' nəfərlik yeriniz' : 'Yeriniz') + ' sizin üçün saxlanılır.\n\n';
    if (q != null) s += 'İştirak haqqı: ' + (n > 1 ? azn(q) + ' × ' + n + ' = ' + azn(c) : azn(q)) + '\n';
    if (qayda) s += qayda.trim() + '\n';
    s += '\nÖdənişdən sonra dəvət kartınızı göndərəcəyik.\n\n' +
      'İştirak şərtləri: hersociety.az/qaydalar\nGeri qaytarma siyasəti: hersociety.az/geri-qaytarma';
    return s;
  }
  function kartMesaji(m) {
    var g = gorusYazi(), b = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; });
    var s = 'Salam, ' + xanim(m) + '! Ödənişiniz üçün təşəkkür edirik 🌸\n\n' +
      g.ad + ' görüşündə sizi gözləyirik: ' + g.tam + (ev.venue ? ', ' + ev.venue : '') + '.\n\n' +
      (b.length > 1 ? 'Dəvət kartlarınız:\n' : 'Dəvət kartınız:\n') +
      b.map(function (k) { return (b.length > 1 ? k.name + ' — ' : '') + HS.devetLink(k.secret); }).join('\n') +
      '\n\nGirişdə kartdakı QR kodu göstərməyiniz kifayətdir.';
    return s;
  }
  function legvMesaji(m, novu, metn) {
    var g = gorusYazi(), odenib = !!m.odenildi_at, s = 'Salam, ' + xanim(m) + '! HER Society-dən yazırıq.\n\n';
    if (novu === 'dolub') s += g.ad + ' görüşünə marağınız üçün çox sağ olun. Təəssüf ki, bu görüş üçün bütün yerlər artıq dolub.' + (odenib ? ' Ödədiyiniz məbləğ tam həcmdə geri qaytarılacaq.' : '') + '\n\nNövbəti görüşlərimizdə sizi aramızda görməyə şad olarıq 🌸';
    else if (novu === 'legv') s += 'Təəssüf ki, ' + g.tarix + ' tarixinə planlaşdırılan ' + g.ad + ' görüşü ləğv olundu.' + (odenib ? ' Ödədiyiniz məbləğ tam həcmdə geri qaytarılacaq.' : '') + ' Narahatlığa görə üzr istəyirik.\n\nNövbəti görüşlərimizdə sizi aramızda görməyə şad olarıq 🌸';
    else if (novu === 'tarix') s += g.ad + ' görüşünün tarixi dəyişdi. Yeni tarix barədə ayrıca məlumat verəcəyik.' + (odenib ? ' İstəsəniz, ödədiyiniz məbləğ tam həcmdə geri qaytarılacaq.' : '') + '\n\nAnlayışınız üçün təşəkkür edirik 🌸';
    else s += g.ad + ' görüşünə müraciətinizlə bağlı: ' + (metn || '').trim() + (odenib ? '\n\nÖdədiyiniz məbləğ geri qaytarma siyasətimizə uyğun olaraq qaytarılacaq.' : '') + '\n\nAnlayışınız üçün təşəkkür edirik 🌸';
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
    ev = g; filtr = 'hamisi'; acik = null; ilk = true; list = [];
    el('mrDolub').checked = !!g.seats_full;
    el('mrSiyahi').innerHTML = ''; el('mrXulase').textContent = 'Yüklənir…';
    yukle();
  };
  function yukle() {
    var id = ev.id;
    return db.from('muracietler').select('*').eq('event_id', id).order('created_at', { ascending: false }).then(function (r) {
      if (r.error) throw r.error;
      if (!ev || ev.id !== id) return;
      list = r.data || [];
      var ids = list.filter(function (m) { return m.odenildi_at; }).map(function (m) { return m.id; });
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
      if (nefer[m.status] != null) nefer[m.status] += m.adlar.length;
      if (m.status === 'odenildi' && cem(m) != null) gelir += cem(m);
    });
    var ayrilan = nefer.tesdiq + nefer.odenildi;
    if (ilk) { ilk = false; filtr = say.yeni ? 'yeni' : 'hamisi'; }
    document.querySelectorAll('#mrFiltr [data-mf]').forEach(function (b) {
      var k = b.getAttribute('data-mf'), n = k === 'hamisi' ? list.length : say[k];
      b.setAttribute('aria-pressed', String(k === filtr));
      b.textContent = FILTR[k] + (n ? ' · ' + n : '');
      b.hidden = k !== 'hamisi' && k !== filtr && !n;
    });
    if (window.dvMrSay) window.dvMrSay(say.yeni);
    el('mrXulase').innerHTML = list.length ?
      'Ödənilib: <b>' + nefer.odenildi + ' nəfər</b>' + (gelir ? ' · ' + azn(gelir) : '') +
      (ev.capacity ? ' · Ayrılan yer: <b>' + ayrilan + '/' + ev.capacity + '</b>' : '') +
      (ev.capacity && ayrilan >= ev.capacity && !ev.seats_full ? '<br><i>Yerlər dolubsa, aşağıdakı qutunu işarələyin.</i>' : '')
      : 'Hələ müraciət yoxdur. Saytda növbəti görüş kartında “İştirak etmək istəyirəm” düyməsi var.';
    el('mrFiltr').hidden = !list.length;
    var g = list.filter(function (m) { return filtr === 'hamisi' || m.status === filtr; });
    el('mrSiyahi').innerHTML = g.map(kartHtml).join('') || (list.length ? '<p class="bos-qeyd">Bu bölmədə müraciət yoxdur.</p>' : '');
    if (window.mrTabSay) window.mrTabSay();
  }

  function kartHtml(m) {
    var c = cem(m), iz = [], n = m.adlar.length, ac = acik === m.id;
    if (m.odenis_mesaj_at) iz.push('Ödəniş mesajı: ' + vaxt(m.odenis_mesaj_at));
    if (m.odenildi_at) iz.push('Ödənilib: ' + vaxt(m.odenildi_at));
    if (m.kart_mesaj_at) iz.push('Kart göndərilib: ' + vaxt(m.kart_mesaj_at));
    if (m.legv_at) iz.push('Ləğv: ' + vaxt(m.legv_at));
    var d = [];
    if (m.status === 'yeni') d.push(['tesdiq', 'Təsdiqlə', 'dolu'], ['odenildi', 'Ödənildi', ''], ['legv', 'Ləğv et', 'tehlike']);
    if (m.status === 'tesdiq') d.push(['odenildi', 'Ödənildi', 'dolu'], ['odenis', 'Ödəniş mesajı', ''], ['legv', 'Ləğv et', 'tehlike']);
    if (m.status === 'odenildi') d.push(['kart', m.kart_mesaj_at ? 'Kartları yenidən göndər' : 'Kartları göndər', m.kart_mesaj_at ? '' : 'dolu'], ['legv', 'Ləğv et', 'tehlike']);
    if (m.status === 'legv') d.push(['legvmesaj', 'Ləğv mesajını aç', ''], ['berpa', 'Bərpa et', '']);
    var kartSay = (kartlar[m.id] || []).length;
    var nisan = STATUS[m.status] + (m.status === 'odenildi' && !m.kart_mesaj_at ? ' · kart göndərilməyib' : '');
    return '<div class="mr-kart mr-' + m.status + (ac ? ' acik' : '') + '">' +
      '<button type="button" class="mr-bas" data-ac="' + m.id + '" aria-expanded="' + ac + '">' +
        '<span class="mr-ad">' + e(m.adlar[0]) + (n > 1 ? ' <small>+' + (n - 1) + '</small>' : '') + '</span>' +
        '<span class="mr-yan">' + (c != null ? azn(c) : n + ' nəfər') + '</span>' +
        '<span class="mr-st"><span class="nisan' + (m.status === 'yeni' ? ' dolu' : m.status === 'odenildi' ? ' yasil' : '') + '">' + nisan + '</span><span class="mr-vaxt">' + vaxt(m.created_at) + '</span></span>' +
        '<svg class="mr-ox" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
      '</button>' +
      (ac ? '<div class="mr-ic">' +
        (n > 1 ? '<div class="mr-adlar">' + m.adlar.map(function (a) { return e(a); }).join('<br>') + '</div>' : '') +
        '<div class="mr-alt"><a href="' + waLink(m.telefon, '') + '" target="_blank" rel="noopener">' + nomreGoster(m.telefon) + '</a> · ' + n + ' nəfər' + (c != null ? ' · ' + azn(c) : '') + (kartSay ? ' · ' + kartSay + ' kart' : '') + '</div>' +
        (m.legv_sebebi ? '<div class="mr-alt">Səbəb: ' + e(m.legv_sebebi) + '</div>' : '') +
        (iz.length ? '<div class="mr-iz">' + iz.join(' · ') + '</div>' : '') +
        '<div class="duymeler">' + d.map(function (x) { return '<button class="duyme kicik ' + x[2] + '" type="button" data-mr="' + x[0] + '" data-id="' + m.id + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '</div>' : '') +
      '</div>';
  }

  el('mrFiltr').addEventListener('click', function (x) {
    var b = x.target.closest('[data-mf]'); if (!b) return;
    filtr = b.getAttribute('data-mf');
    document.querySelectorAll('#mrFiltr [data-mf]').forEach(function (k) { k.setAttribute('aria-pressed', String(k === b)); });
    ciz();
  });

  el('mrDolub').addEventListener('change', function () {
    var v = el('mrDolub').checked;
    db.from('events').update({ seats_full: v }).eq('id', ev.id).then(function (r) {
      if (r.error) { el('mrDolub').checked = !v; return xeta(r.error); }
      ev.seats_full = v;
      bildir(v ? 'Saytda “Yerlər dolub” yazılır, yeni müraciət qəbul olunmur.' : 'Saytda müraciət düyməsi yenidən görünür.');
    });
  });

  /* ---------- Modal ---------- */
  function modal(basliq, ic, duymeler) {
    el('mrmBasliq').textContent = basliq; el('mrmIc').innerHTML = ic;
    el('mrmDuymeler').innerHTML = duymeler.map(function (d, i) { return '<button class="duyme ' + (d[2] || '') + '" type="button" data-i="' + i + '">' + d[0] + '</button>'; }).join('');
    el('mrModal').hidden = false;
    el('mrmDuymeler').onclick = function (x) {
      var b = x.target.closest('[data-i]'); if (!b) return;
      var f = duymeler[+b.getAttribute('data-i')][1];
      if (f() !== false) el('mrModal').hidden = true;
    };
  }
  function qeydEt(m, sahe) {
    var u = {}; u[sahe] = new Date().toISOString();
    return db.from('muracietler').update(u).eq('id', m.id).then(function (r) { if (r.error) console.error(r.error); return yukle(); });
  }
  function onizleSahe(metn) { return '<div class="sahe"><label for="mrMetn">WhatsApp mesajı (dəyişə bilərsiniz)</label><textarea id="mrMetn" rows="10">' + e(metn) + '</textarea></div>'; }

  el('mrSiyahi').addEventListener('click', function (x) {
    var t = x.target.closest('[data-ac]');
    if (t) { var id = t.getAttribute('data-ac'); acik = acik === id ? null : id; ciz(); return; }
    var b = x.target.closest('[data-mr]'); if (!b) return;
    var m = list.filter(function (k) { return k.id === b.getAttribute('data-id'); })[0]; if (!m) return;
    var a = b.getAttribute('data-mr');
    if (a === 'tesdiq' || a === 'odenis') return tesdiqAc(m, a === 'odenis');
    if (a === 'odenildi') return odenildiAc(m);
    if (a === 'kart') return kartAc(m);
    if (a === 'legv') return legvAc(m);
    if (a === 'legvmesaj') return legvMesajAc(m);
    if (a === 'berpa') return berpaAc(m);
  });

  function tesdiqAc(m, yeniden) {
    var qayda = ''; try { qayda = localStorage.getItem('hs-odenis-qayda') || ''; } catch (x) {}
    modal(yeniden ? 'Ödəniş mesajı' : 'Təsdiq və ödəniş mesajı',
      '<p>' + m.adlar.map(e).join(', ') + ' · ' + m.adlar.length + ' nəfər' + (cem(m) != null ? ' · <b>' + azn(cem(m)) + '</b>' : '') + '</p>' +
      (qiymet(m) == null ? '<p class="xeberdarliq">Görüşə qiymət yazılmayıb. Görüşlər → Düzəlt bölməsində qiyməti yazsanız, məbləğ mesaja avtomatik düşəcək.</p>' : '') +
      '<div class="sahe"><label for="mrQayda">Ödəniş qaydası (yadda qalır)</label><textarea id="mrQayda" rows="3" placeholder="məs. Ödəniş linki və ya kart nömrəsi">' + e(qayda) + '</textarea></div>' +
      onizleSahe(odenisMesaji(m, qayda)),
      [[yeniden ? 'WhatsApp-da aç' : 'Təsdiqlə · WhatsApp', function () {
        try { localStorage.setItem('hs-odenis-qayda', el('mrQayda').value); } catch (x) {}
        waAc(m.telefon, el('mrMetn').value);
        var p = yeniden ? Promise.resolve({ data: 'ok' }) : db.rpc('muraciet_tesdiq', { m: m.id });
        p.then(function (r) {
          if (r.error) return xeta(r.error);
          if (!yeniden && r.data !== 'ok') bildir('Status artıq dəyişib. Siyahı yeniləndi.');
          return qeydEt(m, 'odenis_mesaj_at');
        });
      }, 'dolu'], ['Bağla', function () {}]]);
    el('mrQayda').addEventListener('input', function () { el('mrMetn').value = odenisMesaji(m, el('mrQayda').value); });
  }

  function odenildiAc(m) {
    modal('Ödəniş alınıb?',
      '<p>' + m.adlar.map(e).join(', ') + (cem(m) != null ? ' · <b>' + azn(cem(m)) + '</b>' : '') + '</p>' +
      '<p>Hər nəfər üçün QR-lı dəvət kartı yaranacaq və Qonaqlar siyahısına düşəcək. Sonra kartları bir toxunuşla WhatsApp-a göndərə biləcəksiniz.</p>',
      [['Bəli, ödənilib', function () {
        db.rpc('muraciet_odenildi', { m: m.id }).then(function (r) {
          if (r.error) return xeta(r.error);
          if (r.data !== 'ok') { bildir('Status artıq dəyişib. Siyahı yeniləndi.'); return yukle(); }
          bildir(m.adlar.length > 1 ? m.adlar.length + ' dəvət kartı yarandı.' : 'Dəvət kartı yarandı.');
          if (window.dvBiletleriYenile) window.dvBiletleriYenile();
          yukle().then(function () {
            var y = list.filter(function (k) { return k.id === m.id; })[0];
            if (y) kartAc(y);
          });
        });
      }, 'dolu'], ['Xeyr', function () {}]]);
  }

  function kartAc(m) {
    var b = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; });
    if (!b.length) { bildir('Bu müraciətin aktiv kartı yoxdur.'); return; }
    modal('Kartları göndər',
      '<p>Mesajda hər nəfərin şəxsi dəvət linki var. Qonaq linki açanda kartını QR ilə görür.</p>' + onizleSahe(kartMesaji(m)),
      [['WhatsApp-da aç', function () { waAc(m.telefon, el('mrMetn').value); qeydEt(m, 'kart_mesaj_at'); }, 'dolu'], ['Bağla', function () {}]]);
  }

  function legvAc(m) {
    var odenib = m.status === 'odenildi', kartSay = (kartlar[m.id] || []).filter(function (k) { return !k.revoked; }).length;
    modal('Müraciət ləğv edilsin?',
      '<p>' + m.adlar.map(e).join(', ') + '</p>' +
      (odenib ? '<p class="xeberdarliq">Bu müraciət ödənilib. ' + (kartSay ? kartSay + ' dəvət kartı “ləğv olunub” olacaq (silinmir). ' : '') + 'Pulun qaytarılmasını ayrıca edin.</p>' : '') +
      '<fieldset class="mr-sebeb"><legend class="etiket">Səbəb</legend>' +
      SEBEBLER.map(function (s, i) { return '<label class="yoxla"><input type="radio" name="mrSebeb" value="' + s[0] + '"' + (i === 0 ? ' checked' : '') + '> ' + s[1] + '</label>'; }).join('') +
      '<textarea id="mrSebebMetn" rows="2" placeholder="Səbəbi yazın" hidden></textarea></fieldset>' +
      '<label class="yoxla"><input type="checkbox" id="mrMesajGonder" checked> Qonağa WhatsApp mesajı göndər</label>' +
      onizleSahe(legvMesaji(m, 'dolu')),
      [['Ləğv et', function () {
        var novu = (document.querySelector('input[name="mrSebeb"]:checked') || {}).value || 'dolub';
        var metn = el('mrSebebMetn').value;
        if (novu === 'diger' && !metn.trim()) { bildir('Səbəbi yazın.'); return false; }
        if (el('mrMesajGonder').checked) waAc(m.telefon, el('mrMetn').value);
        var mesaj = el('mrMesajGonder').checked;
        db.rpc('muraciet_legv', { m: m.id, sebeb: sebebAdi(novu, metn) }).then(function (r) {
          if (r.error) return xeta(r.error);
          bildir('Müraciət ləğv edildi.');
          if (kartSay && window.dvBiletleriYenile) window.dvBiletleriYenile();
          return mesaj ? qeydEt(m, 'legv_mesaj_at') : yukle();
        });
      }, 'dolu'], ['Xeyr', function () {}]]);
    function yenile() {
      var novu = (document.querySelector('input[name="mrSebeb"]:checked') || {}).value;
      el('mrSebebMetn').hidden = novu !== 'diger';
      el('mrMetn').value = legvMesaji(m, novu, el('mrSebebMetn').value);
    }
    el('mrmIc').addEventListener('change', function (x) { if (x.target.name === 'mrSebeb') yenile(); if (x.target.id === 'mrMesajGonder') el('mrMetn').closest('.sahe').hidden = !x.target.checked; });
    el('mrSebebMetn').addEventListener('input', yenile);
  }

  function legvMesajAc(m) {
    var novu = sebebNovu(m.legv_sebebi || '');
    modal('Ləğv mesajı', onizleSahe(legvMesaji(m, novu, m.legv_sebebi)),
      [['WhatsApp-da aç', function () { waAc(m.telefon, el('mrMetn').value); qeydEt(m, 'legv_mesaj_at'); }, 'dolu'], ['Bağla', function () {}]]);
  }

  function berpaAc(m) {
    modal('Müraciət bərpa edilsin?',
      '<p>' + m.adlar.map(e).join(', ') + ' — müraciət əvvəlki statusuna qayıdacaq' + ((kartlar[m.id] || []).length ? ', dəvət kartları yenidən etibarlı olacaq' : '') + '.</p>',
      [['Bərpa et', function () {
        db.rpc('muraciet_berpa', { m: m.id }).then(function (r) {
          if (r.error) return xeta(r.error);
          if (r.data === 'artiq') return bildir('Bu nömrə ilə bu görüşə başqa aktiv müraciət var.');
          bildir('Müraciət bərpa olundu.');
          if (window.dvBiletleriYenile) window.dvBiletleriYenile();
          yukle();
        });
      }, 'dolu'], ['Xeyr', function () {}]]);
  }

  /* ---------- Dəvətlər tabında yeni müraciət sayı ---------- */
  window.mrTabSay = function () {
    return db.from('muracietler').select('id', { count: 'exact', head: true }).eq('status', 'yeni').then(function (r) {
      var s = el('mrTabSay'); if (!s || r.error) return;
      s.textContent = r.count || ''; s.hidden = !r.count;
    });
  };
  setInterval(function () { if (!document.hidden && !el('app').hidden) window.mrTabSay(); }, 60000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || el('app').hidden) return;
    window.mrTabSay();
    if (ev && !el('dvDetal').hidden) yukle();
  });
})();
