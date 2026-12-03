// HER Society — admin: Şirkət idarəsi (3 dekabr 2026)
// HERSOCIETY AZ MMC üçün yoxlama siyahısı. İşarələnən iş "Tamamlananlar"a keçir, işarəni götürəndə geri qayıdır.
// Heç nə silinmir: maddələr arxivə düşür, hər dəyişiklik bazada tarixçəyə yazılır.
// Dövri işlər (ay / rüb / il) hər dövr üçün yenidən açılır; vaxtı çatanda adminlərə bildiriş gedir (server, hər gün 09:00).
(function () {
  var HS = window.HS, db = HS && HS.db, e = HS && HS.esc;
  var el = function (id) { return document.getElementById(id); };
  if (!db || !el('skKok')) return;

  var AYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
  var DOVRI = { ay: 'hər ay', rub: 'hər rüb', il: 'hər il' };
  var maddeler = [], qeydler = {}, gorusler = [], yuklendi = false, yuklenir = null, HAZIR = {};
  // Hazır izahlar (assets/sirket-izah.json, maddənin id-si ilə); adminlərin düzəlişi bazada (izah sütunu) üstün gəlir
  var IZAH_URL = (function () { var s = document.currentScript && document.currentScript.src || ''; var v = (s.match(/[?&]v=(\d+)/) || [])[1]; return '../assets/sirket-izah.json' + (v ? '?v=' + v : ''); })();
  var izahAcik = {};
  var gorunus = 'qurulma', arxivGoster = false, acik = {};
  try { gorunus = sessionStorage.getItem('hs-sk') || 'qurulma'; } catch (x) {}

  // Bildirişdən gələndə (/admin/?tab=sirket, albom, hesab) birbaşa həmin bölmə açılsın
  try {
    var tabP = new URLSearchParams(location.search).get('tab');
    if (['sirket', 'albom', 'hesab'].indexOf(tabP) >= 0) {
      sessionStorage.setItem('hs-tab', tabP);
      history.replaceState(null, '', location.pathname);
    }
  } catch (x) {}

  /* ---------- Köməkçilər ---------- */
  function bildir(m) { var b = el('bildiris'); b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 3500); }
  function xeta(err) { console.error(err); bildir('Xəta baş verdi. İnterneti yoxlayıb yenidən cəhd edin.'); }
  function iki(n) { return (n < 10 ? '0' : '') + n; }
  function str(d) { return d.getUTCFullYear() + '-' + iki(d.getUTCMonth() + 1) + '-' + iki(d.getUTCDate()); }
  function tarix(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function bugun() { return str(new Date(Date.now() + 4 * 3600e3)); }   // Bakı
  function ferq(s) { return Math.round((tarix(s) - tarix(bugun())) / 864e5); }
  function gozel(s, ilsiz) { var d = tarix(s); return d.getUTCDate() + ' ' + AYLAR[d.getUTCMonth()] + (ilsiz ? '' : ' ' + d.getUTCFullYear()); }
  function vaxtYazi(f, s) {
    if (f < 0) return { t: -f + ' gün gecikir', c: 'gec' };
    if (f === 0) return { t: 'bu gün son gündür', c: 'gec' };
    if (f === 1) return { t: 'sabah', c: 'yaxin' };
    if (f <= 7) return { t: f + ' gün qalıb', c: 'yaxin' };
    return { t: gozel(s, ferq(s) < 300), c: '' };
  }
  function isGunu(s, n) {   // n iş günü sonra (şənbə, bazar sayılmır)
    var d = tarix(s), i = 0;
    while (i < n) { d = new Date(d.getTime() + 864e5); var g = d.getUTCDay(); if (g !== 0 && g !== 6) i++; }
    return str(d);
  }
  function kimAdi(k) { return k ? String(k).split('@')[0] : ''; }
  function qeyd(id, dovr) { return qeydler[id + '|' + (dovr || '')]; }
  function tamam(id, dovr) { var q = qeyd(id, dovr); return !!(q && q.tamam); }
  function aktiv(m) { return arxivGoster || !m.arxiv; }

  // Dövri işin son tarixləri: başlanğıcdan "son"a qədər
  function tarixler(m, son) {
    var out = [];
    if (!m.basla || ['ay', 'rub', 'il'].indexOf(m.nov) < 0) return out;
    var ilk = tarix(m.basla), sonD = tarix(son);
    for (var y = ilk.getUTCFullYear(); y <= sonD.getUTCFullYear(); y++) {
      for (var mo = 1; mo <= 12; mo++) {
        if (m.nov === 'rub' && [1, 4, 7, 10].indexOf(mo) < 0) continue;
        if (m.nov === 'il' && mo !== (m.ay || 12)) continue;
        var sonGun = new Date(Date.UTC(y, mo, 0)).getUTCDate();
        var d = new Date(Date.UTC(y, mo - 1, Math.min(m.gun || 1, sonGun)));
        if (d >= ilk && d <= sonD) out.push(str(d));
      }
    }
    return out;
  }
  // Dövri iş üçün açıq dövrlər: gecikənlər varsa yalnız onlar, yoxdursa növbəti dövr
  function aciqDovrler(m) {
    var b = bugun(), son = str(new Date(tarix(b).getTime() + 400 * 864e5));
    var list = tarixler(m, son), out = [];
    for (var i = 0; i < list.length; i++) {
      if (tamam(m.id, list[i])) continue;
      if (list[i] < b) { out.push(list[i]); continue; }
      if (!out.length) out.push(list[i]);
      break;
    }
    return out;
  }
  // Birdəfəlik işin son tarixi (varsa)
  function sonTarix(m) {
    if (m.asili && m.asili.length) {
      var en = null;
      for (var i = 0; i < m.asili.length; i++) {
        var q = qeyd(m.asili[i], '');
        if (!q || !q.tamam) return null;
        var g = str(new Date(new Date(q.vaxt).getTime() + 4 * 3600e3));
        if (!en || g > en) en = g;
      }
      return isGunu(en, m.is_gunu || 5);
    }
    return m.son_tarix || null;
  }
  function asiliYazi(m) {
    if (!m.asili || !m.asili.length || sonTarix(m)) return '';
    return 'kapital ödənişləri işarələnəndən sonra ' + (m.is_gunu || 5) + ' iş günü';
  }

  /* ---------- Yükləmə ---------- */
  function yukle(sakit) {
    if (yuklenir) return yuklenir;
    if (!sakit && !yuklendi) el('skMezmun').innerHTML = '<p class="bos-qeyd">Yüklənir…</p>';
    yuklenir = Promise.all([
      db.from('sirket_maddeler').select('*').order('bolme_sira').order('sira'),
      db.from('sirket_qeydler').select('*'),
      db.from('events').select('id,title,guest_name,starts_at,deleted_at').is('deleted_at', null).order('starts_at', { ascending: false }),
      Object.keys(HAZIR).length ? HAZIR : fetch(IZAH_URL).then(function (x) { return x.ok ? x.json() : {}; }).catch(function () { return {}; })
    ]).then(function (r) {
      HAZIR = r[3] || {};
      yuklenir = null;
      if (r[0].error || r[1].error) throw (r[0].error || r[1].error);
      maddeler = r[0].data || [];
      qeydler = {};
      (r[1].data || []).forEach(function (q) { qeydler[q.madde_id + '|' + q.dovr] = q; });
      gorusler = (r[2] && r[2].data) || [];
      yuklendi = true;
      ciz();
    }).catch(function (x) { yuklenir = null; if (!sakit) xeta(x); });
    return yuklenir;
  }
  window.skYukle = function () { yukle(false); };
  window.skYenile = function () { if (yuklendi) yukle(true); };

  /* ---------- Çəkmə ---------- */
  function vaxtiCatanlar() {
    var out = [];
    maddeler.forEach(function (m) {
      if (m.arxiv) return;
      if (m.nov === 'bir') {
        var s = sonTarix(m);
        if (s && !tamam(m.id, '') && ferq(s) <= 14) out.push({ m: m, dovr: '', son: s });
      } else if (DOVRI[m.nov]) {
        aciqDovrler(m).forEach(function (s) { if (ferq(s) <= 14) out.push({ m: m, dovr: s, son: s }); });
      }
    });
    return out.sort(function (a, b) { return a.son < b.son ? -1 : a.son > b.son ? 1 : a.m.bolme_sira - b.m.bolme_sira || a.m.sira - b.m.sira; });
  }

  var IZAH_SAHE = [['n', 'Nə üçündür'], ['a', 'Addımlar'], ['h', 'Harada'], ['l', 'Lazım olanlar'], ['m', 'Son tarix / diqqət'], ['q', 'DVX-yə sual']];
  function izah(m) {
    var h = HAZIR[m.id] || {}, o = m.izah || {}, r = {};
    ['n', 'a', 'h', 'l', 'm', 'q', 's'].forEach(function (k) { var v = o[k] != null ? o[k] : h[k]; if (v && (!Array.isArray(v) || v.length)) r[k] = v; });
    return r;
  }
  function izahHtml(m) {
    var z = izah(m), h = '';
    if (z.n) h += '<p class="sk-n">' + e(z.n) + '</p>';
    if (z.a) h += '<p class="etiket">Addımlar</p><ol class="sk-addim">' + z.a.map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ol>';
    [['h', 'Harada'], ['l', 'Lazım olanlar'], ['m', 'Son tarix / diqqət']].forEach(function (k) {
      if (z[k[0]]) h += '<p class="sk-sahe"><b>' + k[1] + ':</b> ' + e(z[k[0]]) + '</p>';
    });
    if (z.q) h += '<div class="sk-sual"><p class="etiket">DVX-yə sual</p><p class="sk-sual-izah">Pulsuz 195 xəttinə zəng edin və ya e-taxes kabinetindən elektron müraciət göndərin. Cavabı “Qeyd”ə yazın.</p><p class="sk-sual-metn">' + e(z.q) + '</p>' +
      '<button type="button" class="bd-link" data-sk-kopya="' + e(z.q) + '">Sualı kopyala</button></div>';
    if (z.s) h += '<p class="sk-sahe"><b>Mənbə:</b> ' + z.s.map(function (x) {
      return /^https:\/\//.test(x[1]) ? '<a href="' + e(x[1]) + '" target="_blank" rel="noopener">' + e(x[0]) + '</a>' : e(x[0]);
    }).join(' · ') + '</p>';
    if (!h) h = '<p class="bos-qeyd">Bu maddə üçün hələ izah yoxdur. “Düzəlt” ilə əlavə edə bilərsiniz.</p>';
    return h;
  }
  // Maddənin adı (basanda izah açılır) + izahın özü
  function metnBlok(m, adHtml, alt, acar) {
    var ac = !!izahAcik[acar];
    return '<div class="sk-metn"><button type="button" class="sk-ac" data-sk-izah="' + e(acar) + '" aria-expanded="' + ac + '">' +
      '<span class="sk-ad">' + adHtml + '</span>' + (alt.length ? '<span class="sk-alt">' + alt.join(' · ') + '</span>' : '') + '</button>' +
      '<div class="sk-izah"' + (ac ? '' : ' hidden') + '>' + izahHtml(m) +
      '<button type="button" class="bd-link" data-sk-duz="' + m.id + '">Düzəlt</button></div></div>';
  }

  function setir(m, dovr, son, bitib) {
    var q = qeyd(m.id, dovr), ad = e(m.ad), alt = [];
    if (DOVRI[m.nov] && dovr && bitib) ad += ' <span class="sk-dovr">· ' + e(gozel(dovr)) + '</span>';
    if (bitib) {
      if (q) alt.push('✓ ' + gozel(str(new Date(new Date(q.vaxt).getTime() + 4 * 3600e3))) + (q.kim && q.kim !== 'ilkin siyahı' ? ' · ' + e(kimAdi(q.kim)) : ''));
    } else {
      if (son) {
        var f = ferq(son), v = vaxtYazi(f, son);
        alt.push('<i class="sk-vaxt ' + v.c + '">' + e(v.t) + '</i>' + (v.c ? ' · ' + e(gozel(son, Math.abs(f) < 300)) : ''));
      }
      else if (asiliYazi(m)) alt.push(e(asiliYazi(m)));
    }
    if (q && q.qeyd) alt.push(e(q.qeyd));
    if (m.qeyd) alt.push(e(m.qeyd));
    if (m.arxiv) alt.push('arxivdə');
    return '<div class="sk-madde' + (bitib ? ' bitib' : '') + (m.arxiv ? ' arxiv' : '') + '">' +
      '<label class="sk-qutu"><input type="checkbox" data-sk-isarele="' + m.id + '" data-dovr="' + e(dovr || '') + '"' + (bitib ? ' checked' : '') + (m.arxiv ? ' disabled' : '') + '>' +
      '<span class="gizli-metn">' + (bitib ? 'İşarəni götür: ' : 'Tamamlandı: ') + e(m.ad) + '</span></label>' +
      metnBlok(m, ad, alt, m.id + '|' + (dovr || '')) +
    '</div>';
  }

  function tamamQutu(acar, list) {
    if (!list.length) return '';
    return '<details class="sk-tamam" data-acik="' + e(acar) + '"' + (acik[acar] ? ' open' : '') + '><summary>Tamamlananlar (' + list.length + ')</summary>' +
      '<div class="sk-siyahi">' + list.join('') + '</div></details>';
  }

  function bolmeler(filtr) {
    var q = [], x = {};
    maddeler.forEach(function (m) {
      if (!filtr(m) || !aktiv(m)) return;
      if (!x[m.bolme]) { x[m.bolme] = { ad: m.bolme, sira: m.bolme_sira, nov: m.nov, list: [] }; q.push(x[m.bolme]); }
      x[m.bolme].list.push(m);
    });
    return q.sort(function (a, b) { return a.sira - b.sira; });
  }

  function bolmeHtml(b, ici, say, cem, elave) {
    var acar = 'b:' + b.ad, hazir = cem > 0 && say === cem;
    return '<details class="ev-acilan sk-bolme' + (hazir ? ' kecmis' : '') + '" data-acik="' + e(acar) + '"' + (acik[acar] ? ' open' : '') + '>' +
      '<summary><span class="sol"><b>' + e(b.ad) + '</b><span class="sk-xulase">' + (elave || (say + ' / ' + cem + ' tamamlanıb')) + '</span></span>' +
      (hazir ? '<span class="nisan sk-hazir">✓</span>' : '') + '</summary>' +
      '<div class="ev-ic">' + ici + '</div></details>';
  }

  function qurulmaCiz() {
    var html = '', cemS = 0, cemT = 0;
    bolmeler(function (m) { return m.nov === 'bir'; }).forEach(function (b) {
      var aciq = [], bitmis = [];
      b.list.forEach(function (m) {
        if (tamam(m.id, '')) bitmis.push(setir(m, '', null, true));
        else aciq.push(setir(m, '', sonTarix(m), false));
      });
      b.list.forEach(function (m) { if (!m.arxiv) { cemT++; if (tamam(m.id, '')) cemS++; } });
      var ici = (aciq.length ? '<div class="sk-siyahi">' + aciq.join('') + '</div>' : '<p class="bos-qeyd">Bu bölmədə hər şey tamamlanıb.</p>') +
        tamamQutu('t:' + b.ad, bitmis) +
        '<button type="button" class="bd-link" data-sk-yeni="' + e(b.ad) + '">+ Maddə əlavə et</button>';
      html += bolmeHtml(b, ici, bitmis.length, b.list.length);
    });
    var faiz = cemT ? Math.round(cemS / cemT * 100) : 0;
    return '<div class="sk-ireli"><div class="sk-xett"><span style="width:' + faiz + '%"></span></div>' +
      '<p>Şirkətin qurulması: <b>' + cemS + ' / ' + cemT + '</b> iş tamamlanıb</p></div>' + html;
  }

  function dovriCiz() {
    var html = '<p class="bd-ipucu">Hər dövr üçün iş ayrıca açılır. İşarələnən dövr “Tamamlananlar”a keçir, növbəti dövr vaxtı gələndə özü açılır. Vaxtı çatanda hamıya bildiriş gedir.</p>';
    bolmeler(function (m) { return !!DOVRI[m.nov]; }).forEach(function (b) {
      var basl = b.list.filter(function (m) { return !!m.basla; }), gozl = b.list.filter(function (m) { return !m.basla && !m.arxiv; });
      var aciq = [], bitmis = [];
      basl.forEach(function (m) {
        aciqDovrler(m).forEach(function (s) { aciq.push({ s: s, h: setir(m, s, s, false), m: m }); });
        Object.keys(qeydler).forEach(function (k) {
          var q = qeydler[k];
          if (q.madde_id === m.id && q.tamam && q.dovr) bitmis.push({ s: q.dovr, h: setir(m, q.dovr, null, true) });
        });
      });
      aciq.sort(function (a, c) { return a.s < c.s ? -1 : a.s > c.s ? 1 : a.m.sira - c.m.sira; });
      bitmis.sort(function (a, c) { return a.s < c.s ? 1 : a.s > c.s ? -1 : 0; });
      var ici = '';
      if (basl.length) ici += '<div class="sk-siyahi">' + aciq.map(function (x) { return x.h; }).join('') + '</div>' + tamamQutu('t:' + b.ad, bitmis.map(function (x) { return x.h; }));
      if (gozl.length) {
        ici += (basl.length ? '<p class="etiket" style="margin-top:8px">Hələ başlamayıb</p>' : '') +
          '<p class="bd-ipucu">Bu işlər hələ başlamayıb, ona görə bildiriş də getmir. İşçilər işə başlayanda hansı aydan hesablanacağını seçin.</p>' +
          '<div class="sk-siyahi">' + gozl.map(function (m) {
            return '<div class="sk-madde gozle">' + metnBlok(m, e(m.ad), ['hər ayın ' + (m.gun || 1) + '-i'], m.id + '|') + '</div>';
          }).join('') + '</div>' +
          '<button type="button" class="duyme dolu kicik" data-sk-basla="' + e(b.ad) + '" style="align-self:flex-start">Başlat</button>';
      }
      ici += '<button type="button" class="bd-link" data-sk-yeni="' + e(b.ad) + '">+ Maddə əlavə et</button>';
      var gec = aciq.filter(function (x) { return ferq(x.s) < 0; }).length;
      var novb = aciq.length ? aciq[0].s : null;
      var xul = !basl.length ? 'hələ başlamayıb' : gec ? '<span class="menfi">' + gec + ' iş gecikir</span>' : novb ? 'növbəti: ' + e(gozel(novb, ferq(novb) < 300)) : 'hamısı tamamlanıb';
      if (basl.length && gozl.length) xul += ' · ' + gozl.length + ' iş hələ başlamayıb';
      html += bolmeHtml(b, ici, 0, 0, xul);
    });
    return html;
  }

  function gorusCiz() {
    var sablon = maddeler.filter(function (m) { return m.nov === 'gorus' && aktiv(m); });
    if (!gorusler.length) return '<p class="bos-qeyd">Hələ görüş yoxdur.</p>';
    var html = '<p class="bd-ipucu">Hər görüş üçün eyni siyahı. Yeni görüş yaradılanda bura özü əlavə olunur.</p>';
    gorusler.forEach(function (g) {
      var t = new Date(new Date(g.starts_at).getTime() + 4 * 3600e3), gs = str(t);
      var b = { ad: iki(t.getUTCDate()) + '.' + iki(t.getUTCMonth() + 1) + '.' + t.getUTCFullYear() + ' - ' + (g.guest_name || g.title || 'Görüş') };
      var aciq = [], bitmis = [];
      sablon.forEach(function (m) {
        if (tamam(m.id, g.id)) bitmis.push(setir(m, g.id, null, true));
        else aciq.push(setir(m, g.id, null, false));
      });
      var ici = (aciq.length ? '<div class="sk-siyahi">' + aciq.join('') + '</div>' : '<p class="bos-qeyd">Bu görüş üzrə hər şey tamamlanıb.</p>') +
        tamamQutu('t:g:' + g.id, bitmis);
      html += bolmeHtml(b, ici, bitmis.length, sablon.length, (gs >= bugun() ? 'qarşıdadır · ' : '') + bitmis.length + ' / ' + sablon.length + ' tamamlanıb');
    });
    html += '<button type="button" class="bd-link" data-sk-yeni="Hər görüş üçün">+ Siyahıya maddə əlavə et</button>';
    return html;
  }

  function arayisCiz() {
    var html = '<p class="bd-ipucu">Bunlar dövri iş deyil — şirkətdə dəyişiklik olanda nə etmək lazım olduğunu xatırlatmaq üçündür.</p>';
    bolmeler(function (m) { return m.nov === 'deyisiklik'; }).forEach(function (b) {
      html += '<div class="panel" style="gap:0"><h2 style="font-size:22px;margin-bottom:6px">' + e(b.ad) + '</h2>' +
        b.list.map(function (m) {
          return '<div class="sk-madde gozle' + (m.arxiv ? ' arxiv' : '') + '">' +
            metnBlok(m, e(m.ad), [m.qeyd, m.arxiv ? 'arxivdə' : ''].filter(Boolean).map(e), m.id + '|') + '</div>';
        }).join('') +
        '<button type="button" class="bd-link" data-sk-yeni="' + e(b.ad) + '" style="margin-top:8px">+ Maddə əlavə et</button></div>';
    });
    return html;
  }

  function sayYenile() {
    var n = vaxtiCatanlar().filter(function (x) { return ferq(x.son) <= 0; }).length;
    ['skTabSay', 'skMenyuSay'].forEach(function (id) { var s = el(id); if (s) { s.textContent = n; s.hidden = !n; } });
  }

  function ciz() {
    sayYenile();
    document.querySelectorAll('[data-sk]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-sk') === gorunus ? 'true' : 'false'); });
    var vc = vaxtiCatanlar(), vk = el('skVaxt');
    vk.hidden = !vc.length;
    if (vc.length) {
      vk.innerHTML = '<h2>Vaxtı çatanlar</h2><p class="bd-ipucu" style="margin-top:-6px">Gecikən və 14 gün ərzində son günü olan işlər.</p>' +
        '<div class="sk-siyahi">' + vc.map(function (x) { return setir(x.m, x.dovr, x.son, false); }).join('') + '</div>';
    }
    var an = maddeler.filter(function (m) { return m.arxiv; }).length;
    el('skArxivQutu').hidden = !an; el('skArxivSay').textContent = an; el('skArxiv').checked = arxivGoster;
    el('skMezmun').innerHTML = gorunus === 'dovri' ? dovriCiz() : gorunus === 'gorus' ? gorusCiz() : gorunus === 'arayis' ? arayisCiz() : qurulmaCiz();
  }

  /* ---------- Hadisələr ---------- */
  el('skKok').addEventListener('toggle', function (ev) {
    var d = ev.target; if (d && d.getAttribute && d.getAttribute('data-acik')) acik[d.getAttribute('data-acik')] = d.open;
  }, true);

  el('skKok').addEventListener('change', function (ev) {
    var i = ev.target;
    if (i.id === 'skArxiv') { arxivGoster = i.checked; ciz(); return; }
    if (!i.hasAttribute('data-sk-isarele')) return;
    var id = i.getAttribute('data-sk-isarele'), dovr = i.getAttribute('data-dovr') || '', t = i.checked;
    i.disabled = true;
    db.rpc('sirket_isarele', { m: id, d: dovr, t: t }).then(function (r) {
      if (r.error) { i.checked = !t; i.disabled = false; return xeta(r.error); }
      qeydler[id + '|' + dovr] = r.data;
      var m = maddeler.filter(function (x) { return x.id === id; })[0];
      bildir(t ? 'Tamamlandı ✓' : 'Geri qaytarıldı: ' + (m ? m.ad : ''));
      ciz();
    }, function (x) { i.checked = !t; i.disabled = false; xeta(x); });
  });

  el('skKok').addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-sk')) { gorunus = b.getAttribute('data-sk'); try { sessionStorage.setItem('hs-sk', gorunus); } catch (x) {} ciz(); return; }
    if (b.hasAttribute('data-sk-izah')) {
      var k = b.getAttribute('data-sk-izah'), ac = !izahAcik[k], iz = b.nextElementSibling;
      izahAcik[k] = ac; b.setAttribute('aria-expanded', ac); if (iz) iz.hidden = !ac;
      return;
    }
    if (b.hasAttribute('data-sk-kopya')) {
      var mt = b.getAttribute('data-sk-kopya').replace(/^“|”$/g, '');
      (navigator.clipboard ? navigator.clipboard.writeText(mt) : Promise.reject()).then(function () { bildir('Sual kopyalandı.'); }, function () { bildir('Kopyalamaq alınmadı — mətni basıb saxlayın.'); });
      return;
    }
    if (b.hasAttribute('data-sk-duz')) return form(b.getAttribute('data-sk-duz'));
    if (b.hasAttribute('data-sk-yeni')) return form(null, b.getAttribute('data-sk-yeni'));
    if (b.hasAttribute('data-sk-basla')) return baslat(b.getAttribute('data-sk-basla'));
  });

  /* ---------- Pəncərələr ---------- */
  function modal(basliq, html, duymeler) {
    el('skmBasliq').textContent = basliq; el('skmIc').innerHTML = html;
    var d = el('skmDuymeler'); d.innerHTML = '';
    duymeler.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'duyme' + (x.cls ? ' ' + x.cls : ''); b.textContent = x.ad;
      b.addEventListener('click', x.f); d.appendChild(b);
    });
    el('skModal').hidden = false;
  }
  function bagla() { el('skModal').hidden = true; }

  function baslat(bolme) {
    var b = bugun().slice(0, 7);
    modal('Nə vaxtdan başlasın?',
      '<p style="font-size:17px">“' + e(bolme) + '” işləri seçdiyiniz aydan hesablanacaq və vaxtı çatanda bildiriş gedəcək. Məsələn, işçilər dekabrda işə başlayıbsa, dekabrı seçin — dekabr maaşı yanvarın 5-də xatırladılacaq.</p>' +
      '<div class="sahe"><label for="skAy">Ay</label><input id="skAy" type="month" value="' + b + '"></div>',
      [{ ad: 'Başlat', cls: 'dolu', f: function () {
        var v = el('skAy').value; if (!/^\d{4}-\d{2}$/.test(v)) return bildir('Ayı seçin.');
        // İş görülən ay seçilir; ilk son tarix növbəti ayda olur
        var p = v.split('-'), ilk = str(new Date(Date.UTC(+p[0], +p[1], 1)));
        var ids = maddeler.filter(function (m) { return m.bolme === bolme && DOVRI[m.nov] && !m.basla; }).map(function (m) { return m.id; });
        db.from('sirket_maddeler').update({ basla: ilk }).in('id', ids).select().then(function (r) {
          if (r.error) return xeta(r.error);
          (r.data || []).forEach(function (n) { maddeler = maddeler.map(function (m) { return m.id === n.id ? n : m; }); });
          bagla(); bildir('Başladı ✓'); ciz();
        }, xeta);
      } }, { ad: 'Ləğv et', f: bagla }]);
  }

  function form(id, bolme) {
    var m = id ? maddeler.filter(function (x) { return x.id === id; })[0] : null;
    var numune = m || maddeler.filter(function (x) { return x.bolme === bolme; })[0] || {};
    var nov = numune.nov || 'bir';
    var h = '<div class="sahe"><label for="skAd">Ad</label><input id="skAd" type="text" maxlength="300" value="' + e(m ? m.ad : '') + '"></div>';
    if (nov === 'bir' && !(m && m.asili && m.asili.length))
      h += '<div class="sahe"><label for="skSon">Son tarix (istəyə bağlı)</label><input id="skSon" type="date" value="' + e(m && m.son_tarix || '') + '"></div>';
    if (nov === 'ay' || nov === 'rub')
      h += '<div class="sahe"><label for="skGun">' + (nov === 'ay' ? 'Hər ayın neçəsi' : 'Rübdən sonrakı ayın neçəsi') + '</label><input id="skGun" type="number" inputmode="numeric" min="1" max="31" value="' + e(String(m ? m.gun || '' : numune.gun || '')) + '"></div>';
    if (nov === 'il')
      h += '<div class="sahe-cut"><div class="sahe"><label for="skAyS">Ay</label><select id="skAyS">' + AYLAR.map(function (a, i) {
        return '<option value="' + (i + 1) + '"' + ((m ? m.ay : 12) === i + 1 ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select></div>' +
        '<div class="sahe"><label for="skGun">Gün</label><input id="skGun" type="number" inputmode="numeric" min="1" max="31" value="' + e(String(m ? m.gun || '' : 1)) + '"></div></div>';
    h += '<div class="sahe"><label for="skQeyd">Qeyd (istəyə bağlı)</label><input id="skQeyd" type="text" maxlength="300" value="' + e(m && m.qeyd || '') + '"></div>';
    var z = m ? izah(m) : {};
    h += '<p class="etiket" style="margin-top:6px">İzah</p><p class="bd-ipucu" style="margin-top:-8px">Şifrə və giriş məlumatı yazmayın.</p>';
    IZAH_SAHE.forEach(function (f) {
      var v = f[0] === 'a' ? (z.a || []).join('\n') : (z[f[0]] || '');
      h += '<div class="sahe"><label for="skIz_' + f[0] + '">' + f[1] + (f[0] === 'a' ? ' (hər sətir bir addım)' : '') + '</label>' +
        '<textarea id="skIz_' + f[0] + '" class="sk-tx" rows="' + (f[0] === 'a' ? 6 : 2) + '" maxlength="2000">' + e(v) + '</textarea></div>';
    });
    if (DOVRI[nov] || (nov === 'bir')) h += '<p class="bd-ipucu">Bildiriş son gündən ' + ((m ? m.xatirlat : numune.xatirlat) || []).filter(function (x) { return x > 0; }).join(', ') + ' gün əvvəl və son gün gedir; gecikəndə hər 3 gündən bir təkrarlanır.</p>';
    var d = [{ ad: 'Saxla', cls: 'dolu', f: function () {
      var ad = el('skAd').value.trim(); if (!ad) return bildir('Adı yazın.');
      var r = { ad: ad, qeyd: el('skQeyd').value.trim() || null };
      if (el('skSon')) r.son_tarix = el('skSon').value || null;
      if (el('skGun')) { var g = parseInt(el('skGun').value, 10); if (!(g >= 1 && g <= 31)) return bildir('Günü 1–31 arası yazın.'); r.gun = g; }
      if (el('skAyS')) r.ay = parseInt(el('skAyS').value, 10);
      // İzah: yalnız hazır mətndən fərqlənən sahələr bazaya yazılır
      var hz = m ? (HAZIR[m.id] || {}) : {}, iz = {};
      IZAH_SAHE.forEach(function (f) {
        var v = el('skIz_' + f[0]).value.trim();
        if (f[0] === 'a') {
          var arr = v ? v.split('\n').map(function (s) { return s.trim(); }).filter(Boolean) : [];
          if (JSON.stringify(arr) !== JSON.stringify(hz.a || [])) iz.a = arr;
        } else if (v !== (hz[f[0]] || '')) iz[f[0]] = v;
      });
      r.izah = iz;
      var sorgu;
      if (m) {
        // Yalnız dəyişən sahələr (izahda — hər bölmə ayrıca) yazılır; eyni yeri başqası dəyişibsə, soruşulur (admin-canli.js)
        sorgu = window.hsHisseliYaz({ cedvel: 'sirket_maddeler', id: m.id, evvel: m, yeni: r, ne: 'maddəni', alt: ['izah'],
          altAcar: { izah: IZAH_SAHE.map(function (f) { return f[0]; }) },
          adlar: IZAH_SAHE.reduce(function (o, f) { o['izah.' + f[0]] = 'izah: ' + f[1]; return o; }, { ad: 'ad', qeyd: 'qeyd', son_tarix: 'son tarix', gun: 'gün', ay: 'ay' }) });
      }
      else {
        var son = maddeler.filter(function (x) { return x.bolme === bolme; }).reduce(function (a, x) { return Math.max(a, x.sira); }, 0);
        Object.assign(r, { bolme: bolme, bolme_sira: numune.bolme_sira || 999, sira: son + 10, nov: nov, xatirlat: numune.xatirlat || (nov === 'bir' && r.son_tarix ? [30, 7, 1, 0] : []), basla: numune.basla || null });
        if (nov === 'bir' && r.son_tarix && !r.xatirlat.length) r.xatirlat = [30, 7, 1, 0];
        sorgu = db.from('sirket_maddeler').insert(r).select().single();
      }
      sorgu.then(function (x) {
        if (x.legv) return;
        if (x.error) return xeta(x.error);
        if (m) maddeler = maddeler.map(function (y) { return y.id === m.id ? x.data : y; }); else maddeler.push(x.data);
        bagla(); bildir('Saxlanıldı ✓'); ciz();
      }, xeta);
    } }];
    if (m) d.push({ ad: m.arxiv ? 'Arxivdən çıxar' : 'Arxivə at', f: function () {
      db.from('sirket_maddeler').update({ arxiv: !m.arxiv }).eq('id', m.id).select().single().then(function (x) {
        if (x.error) return xeta(x.error);
        maddeler = maddeler.map(function (y) { return y.id === m.id ? x.data : y; });
        bagla(); bildir(m.arxiv ? 'Arxivdən çıxarıldı.' : 'Arxivə atıldı. Silinmir — “Arxivə atılanları göstər” ilə görünür.'); ciz();
      }, xeta);
    } });
    d.push({ ad: 'Bağla', f: bagla });
    modal(m ? 'Maddəni düzəlt' : 'Yeni maddə · ' + bolme, h, d);
  }

  // Panel açılanda menyudakı rəqəm görünsün (yalnız admin üçün məlumat gəlir)
  db.auth.onAuthStateChange(function (ev, s) {
    if (s && (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') && !yuklendi) setTimeout(function () { yukle(true); }, 1500);
  });
})();
