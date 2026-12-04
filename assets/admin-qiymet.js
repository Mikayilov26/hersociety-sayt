// HER Society — admin: qiymət qaydası (endirim faizi) və xüsusi linklər (4 dekabr 2026)
// Qayda: {tek: %, qrup: true|false, q: [1-ci %, … 5-ci %]}. Faiz görüşün standart qiymətindən hesablanır,
// nəticə tam AZN-ə yuvarlaqlaşdırılır (bazadakı qiymet_siyahi funksiyası ilə eyni hesab).
(function () {
  var HS = window.HS, db = HS && HS.db, e = HS && HS.esc;
  var el = function (id) { return document.getElementById(id); };
  var BOS = { tek: 0, qrup: false, q: [0, 0, 0, 0, 0] };

  function tam(x) { return Math.round(x + 1e-9); }
  function qiymet(st, p) { return tam(st * (100 - p) / 100); }
  function siyahi(st, q, n) {
    var r = [];
    for (var i = 0; i < n; i++) r.push(qiymet(st, n === 1 || !q.qrup ? q.tek : q.q[i]));
    return r;
  }
  function normal(q) {
    q = q || {};
    var a = Array.isArray(q.q) ? q.q.slice(0, 5) : [];
    while (a.length < 5) a.push(0);
    return { tek: +q.tek || 0, qrup: !!q.qrup, q: a.map(function (x) { return +x || 0; }) };
  }
  function faizYaz(p) { return (Math.round(p * 100) / 100).toString().replace('.', ','); }
  function reqem(v) { v = String(v || '').replace(',', '.').trim(); return v === '' ? null : parseFloat(v); }

  // Qısa xülasə: "1 nəfər 102 · 2 nəfər 204 …"
  function xulase(st, q) {
    if (st == null) return 'Standart qiymət yazılmayıb';
    q = normal(q);
    var t = siyahi(st, q, 1)[0];
    var s = (q.tek ? '−' + faizYaz(q.tek) + '% → ' : '') + t + ' AZN';
    if (q.qrup) s += ' · birlikdə: ' + siyahi(st, q, 5).join(' / ');
    return s;
  }

  /* ---------- Redaktor ---------- */
  // kap: element, o: {standart: function → rəqəm|null, qayda}
  function redaktor(yer, o) {
    var q = normal(o.qayda);
    // Hər açılışda təzə element (köhnə dinləyicilər qalmasın)
    yer.innerHTML = ''; var kap = document.createElement('div'); yer.appendChild(kap);
    function setir(ad, etiket, p) {
      return '<div class="qy-setir" data-q="' + ad + '"><span class="qy-ad">' + etiket + '</span>' +
        '<label class="qy-xana"><input inputmode="decimal" data-f="faiz" value="' + (p ? faizYaz(p) : '') + '" placeholder="0" aria-label="' + etiket + ' — endirim faizi"><span>%</span></label>' +
        '<span class="qy-ox" aria-hidden="true">→</span>' +
        '<label class="qy-xana"><input inputmode="decimal" data-f="azn" aria-label="' + etiket + ' — son qiymət"><span>AZN</span></label></div>';
    }
    kap.innerHTML = '<div class="qy">' +
      setir('tek', 'Tək müraciət', q.tek) +
      '<label class="yoxla"><input type="checkbox" data-f="qrup"' + (q.qrup ? ' checked' : '') + '> Birlikdə gələnlərə (2–5 nəfər) ayrıca endirim</label>' +
      '<div class="qy-qrup"' + (q.qrup ? '' : ' hidden') + '>' +
        [0, 1, 2, 3, 4].map(function (i) { return setir(i, ['1-ci', '2-ci', '3-cü', '4-cü', '5-ci'][i] + ' nəfər', q.q[i]); }).join('') + '</div>' +
      '<div class="qy-cedvel"></div></div>';

    function st() { var v = o.standart(); return v == null || isNaN(v) ? null : v; }
    function oxu() {
      var r = normal(q);
      r.tek = faizAl(kap.querySelector('[data-q="tek"]'));
      r.qrup = kap.querySelector('[data-f="qrup"]').checked;
      r.q = [0, 1, 2, 3, 4].map(function (i) { return faizAl(kap.querySelector('[data-q="' + i + '"]')); });
      return r;
    }
    function faizAl(s) { var v = reqem(s.querySelector('[data-f="faiz"]').value); return v == null || isNaN(v) ? 0 : Math.min(100, Math.max(0, Math.round(v * 100) / 100)); }
    function yenile(manba) {
      var s = st(), r = oxu();
      kap.querySelectorAll('.qy-setir').forEach(function (x) {
        var a = x.querySelector('[data-f="azn"]');
        a.disabled = s == null;
        if (a !== manba) a.value = s == null ? '' : qiymet(s, faizAl(x));
      });
      kap.querySelector('.qy-qrup').hidden = !r.qrup;
      var c = kap.querySelector('.qy-cedvel');
      if (s == null) { c.innerHTML = '<p class="qy-qeyd">Əvvəlcə standart qiyməti yazın.</p>'; return; }
      c.innerHTML = '<p class="etiket">Qonaq nə ödəyəcək</p>' + [1, 2, 3, 4, 5].map(function (n) {
        var l = siyahi(s, r, n), cem = l.reduce(function (a, b) { return a + b; }, 0);
        return '<div class="qy-c"><span>' + n + ' nəfər</span><span>' + (n > 1 ? l.join(' + ') + ' = ' : '') + '<b>' + cem + ' AZN</b></span></div>';
      }).join('');
    }
    kap.addEventListener('input', function (x) {
      var t = x.target, s = t.closest('.qy-setir');
      if (s && t.getAttribute('data-f') === 'azn') {   // son qiymət yazılıb → faiz hesablanır
        var v = reqem(t.value), b = st();
        if (b && v != null && !isNaN(v)) s.querySelector('[data-f="faiz"]').value = faizYaz(Math.min(100, Math.max(0, (1 - v / b) * 100)));
        yenile(t); return;
      }
      yenile();
    });
    kap.addEventListener('change', function () { yenile(); });
    yenile();
    return { oxu: oxu, yenile: function () { yenile(); } };
  }

  window.HSqiymet = { redaktor: redaktor, siyahi: siyahi, normal: normal, xulase: xulase, BOS: BOS };

  /* ---------- Xüsusi linklər (görüşü aç → "Xüsusi link") ---------- */
  if (!db) return;
  function bildir(m) { var b = el('bildiris'); if (!b) return; b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 3500); }
  function linkUrl(l, g) { return l.kohne ? 'https://hersociety.az/?g=' + g.id : 'https://hersociety.az/?d=' + l.kod; }

  var g = null, linkler = [], red = null;
  function ac(gorus) {
    g = gorus; red = null;
    el('mrmBasliq').textContent = 'Xüsusi linklər';
    el('mrmIc').innerHTML = '<p>Yüklənir…</p>';
    el('mrmDuymeler').innerHTML = ''; el('mrmDuymeler').onclick = null;
    el('mrModal').hidden = false;
    yukle();
  }
  function yukle() {
    return db.from('xususi_linkler').select('*').eq('event_id', g.id).order('created_at').then(function (r) {
      if (r.error) { el('mrmIc').innerHTML = '<p class="xeta">Yüklənmədi. İnterneti yoxlayın.</p>'; console.error(r.error); return; }
      linkler = r.data || []; siyahiCiz();
    });
  }
  function siyahiCiz() {
    red = null;
    var st = g.price != null ? +g.price : null;
    el('mrmBasliq').textContent = 'Xüsusi linklər';
    el('mrmIc').innerHTML =
      '<p style="font-size:16px;font-style:italic">' + (g.published ? 'Görüş saytda hamıya görünür.' : '<b>Görüş gizlidir</b> — yalnız linki açanlar görür.') +
      ' Linki açan yalnız görüş kartını və müraciət formasını görür. Standart qiymət: <b>' + (st == null ? 'yazılmayıb' : st + ' AZN') + '</b></p>' +
      (linkler.length ? linkler.map(function (l) {
        return '<div class="xl-kart' + (l.aktiv ? '' : ' sonuk') + '">' +
          '<div class="xl-bas"><b>' + e(l.ad) + '</b>' + (l.aktiv ? '' : '<span class="nisan">Söndürülüb</span>') + '</div>' +
          '<div class="xl-alt">' + e(xulase(st, l.qayda)) + ' · ' + (l.qiymet_goster ? 'qiymət saytda görünür' : 'qiymət gizli') + '</div>' +
          '<p class="linkqutu">' + linkUrl(l, g) + '</p>' +
          '<div class="duymeler">' +
            (l.aktiv ? '<button class="duyme kicik dolu" type="button" data-xl="paylas" data-id="' + l.id + '">Göndər / kopyala</button>' +
              '<button class="duyme kicik" type="button" data-xl="ac" data-id="' + l.id + '">Aç</button>' : '') +
            '<button class="duyme kicik" type="button" data-xl="duzelt" data-id="' + l.id + '">Düzəlt</button>' +
          '</div></div>';
      }).join('') : '<p class="bos-qeyd">Hələ link yoxdur.</p>');
    el('mrmDuymeler').innerHTML = '<button class="duyme dolu" type="button" data-xl="yeni">+ Yeni link</button><button class="duyme" type="button" data-xl="bagla">Bağla</button>';
  }
  function formCiz(l) {
    red = l || { ad: '', qayda: BOS, qiymet_goster: false, aktiv: true };
    el('mrmBasliq').textContent = l ? 'Linki düzəlt' : 'Yeni xüsusi link';
    el('mrmIc').innerHTML =
      '<div class="sahe"><label for="xlAd">Linkin adı (yalnız siz görürsünüz)</label><input id="xlAd" maxlength="80" placeholder="məs. İcma qrupu" value="' + e(red.ad) + '"></div>' +
      '<p class="etiket">Endirim · standart qiymət ' + (g.price != null ? (+g.price) + ' AZN' : 'yazılmayıb') + '</p>' +
      '<div id="xlQayda"></div>' +
      '<label class="yoxla"><input type="checkbox" id="xlGoster"' + (red.qiymet_goster ? ' checked' : '') + '> Qiyməti linkdə göstər</label>' +
      (l ? '<label class="yoxla"><input type="checkbox" id="xlAktiv"' + (red.aktiv ? ' checked' : '') + '> Link aktivdir (söndürülsə, linki açan “artıq aktiv deyil” görür)</label>' : '') +
      '<p class="xeta" id="xlXeta" hidden></p>' +
      (l ? '<p style="font-size:15px;font-style:italic">Dəyişiklik yalnız bundan sonrakı müraciətlərə aiddir. Göndərilmiş müraciətlərin qiyməti dəyişmir.</p>' : '');
    red.r = redaktor(el('xlQayda'), { standart: function () { return g.price != null ? +g.price : null; }, qayda: red.qayda });
    el('mrmDuymeler').innerHTML = '<button class="duyme dolu" type="button" data-xl="saxla">Saxla</button><button class="duyme" type="button" data-xl="geri">Geri</button>';
    if (!l) el('xlAd').focus();
  }
  function saxla() {
    var ad = el('xlAd').value.trim(), x = el('xlXeta');
    if (!ad) { x.hidden = false; x.textContent = 'Linkə ad verin.'; return; }
    var m = { ad: ad, qayda: red.r.oxu(), qiymet_goster: el('xlGoster').checked };
    if (red.id) m.aktiv = el('xlAktiv').checked;
    var sorgu = red.id ? db.from('xususi_linkler').update(m).eq('id', red.id) : db.from('xususi_linkler').insert(Object.assign({ event_id: g.id }, m));
    sorgu.then(function (r) {
      if (r.error) { x.hidden = false; x.textContent = 'Saxlanmadı. Yenidən cəhd edin.'; console.error(r.error); return; }
      bildir(red.id ? 'Link yeniləndi.' : 'Yeni link yaradıldı.');
      yukle();
    });
  }
  el('mrmDuymeler').addEventListener('click', klik);
  el('mrmIc').addEventListener('click', klik);
  function klik(x) {
    var t = x.target.closest('[data-xl]'); if (!t || !g) return;
    var a = t.getAttribute('data-xl'), l = linkler.filter(function (y) { return y.id === t.getAttribute('data-id'); })[0];
    if (a === 'bagla') { el('mrModal').hidden = true; g = null; }
    if (a === 'yeni') formCiz(null);
    if (a === 'geri') siyahiCiz();
    if (a === 'saxla') saxla();
    if (a === 'duzelt' && l) formCiz(l);
    if (a === 'ac' && l) { var u = linkUrl(l, g), w = window.open(u, '_blank'); if (!w) location.href = u; }
    if (a === 'paylas' && l) {
      var url = linkUrl(l, g);
      if (navigator.share) navigator.share({ title: g.title, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { bildir('Link kopyalandı.'); });
    }
  }
  window.HSxususiLinkler = ac;
})();
