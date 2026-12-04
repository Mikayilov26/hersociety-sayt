// HER Society — admin: Büdcə (25 noyabr 2026)
// Məkanlar + menyular (bir yerdə, məkanlara görə) və hesablamalar (görüş hələ yoxdursa da).
// Heç nə silinmir: köhnələr arxivə düşür, hesablamanın hər dəyişikliyi bazada tarixçəyə yazılır.
(function () {
  var HS = window.HS, db = HS.db, e = HS.esc;
  var el = function (id) { return document.getElementById(id); };
  if (!db || !el('bdKok')) return;

  var mekanlar = [], menyular = [], hesablar = [], gorusler = [];
  var gorunus = 'hesablar', arxivGoster = false, muqayise = new Set();
  var cari = null, deyisib = false;

  /* ---------- Köməkçilər ---------- */
  function bildir(m) { var b = el('bildiris'); b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 3500); }
  function xeta(err) { console.error(err); bildir('Xəta baş verdi. İnterneti yoxlayıb yenidən cəhd edin.'); }
  function eded(v) { var n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
  function tam(v) { return Math.max(0, Math.round(eded(v))); }
  function yuvarla(n) { return Math.round(n * 100) / 100; }
  function reqem(n) {
    n = yuvarla(n);
    var m = Math.abs(n), s = (m % 1 ? m.toFixed(2) : String(m)).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (n < 0 ? '−' : '') + s.join(',');
  }
  function pul(n) { return reqem(n) + ' AZN'; }
  function giris(v) { return v === 0 || v ? String(v).replace('.', ',') : ''; }
  function tesdiq(basliq, metn, beli) {
    return new Promise(function (res) {
      el('tBasliq').textContent = basliq; el('tMetn').textContent = metn; el('tBeli').textContent = beli || 'Bəli';
      var m = el('tesdiq'); m.hidden = false;
      function bitir(v) { m.hidden = true; el('tBeli').onclick = el('tXeyr').onclick = null; res(v); }
      el('tBeli').onclick = function () { bitir(true); };
      el('tXeyr').onclick = function () { bitir(false); };
    });
  }
  function mekan(id) { return mekanlar.filter(function (m) { return m.id === id; })[0]; }
  function gorus(id) { return gorusler.filter(function (g) { return g.id === id; })[0]; }
  function gorusAdi(g) {
    var t = HS.hisseler(g.starts_at), iki = function (n) { return (n < 10 ? '0' : '') + n; };
    var ay = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'].indexOf(t.ay) + 1;
    return iki(t.gun) + '.' + iki(ay) + '.' + t.il + ' - ' + (g.guest_name || g.title);
  }
  function adSira(a, b) { return String(a.ad).localeCompare(String(b.ad), 'az', { numeric: true }); }
  function mekanMenyulari(id, arxivle) { return menyular.filter(function (m) { return m.mekan_id === id && (arxivle || !m.arxiv); }).sort(adSira); }

  /* ---------- Hesablama ---------- */
  function bosData() {
    return { nov: 'plan', rejim: 'deqiq', haqq: 0, servis_faiz: 0, min_mebleg: 0, menyular: [], qrup: { tam: 0, menyu: 0, menyu_id: '', endirim: 0, endirim_mebleg: 0, endirim_faiz: 0, pulsuz: 0 },
      plan: { menyu_id: '', adam_min: 0, adam_max: 0, men_min: 0, men_max: 0, end_min: 0, end_max: 0, end_mebleg: 0, end_faiz: 0, pulsuz: 0, ehtiyat: 10, haqq_oz: 0 },
      mr: { menyu: 'tek', menyu_id: '', pulsuz: 0, gorunus: 'hamisi' },
      xercler: [], sponsor: 0, qeyd: '' };
  }
  // Köhnə hesablamalarda olmayan sahələri doldurur (heç nəyi silmir)
  function tamamla(d) {
    var b = bosData();
    d = Object.assign(b, d || {});
    var q0 = (d.qrup || {}), p0 = (d.plan || {});
    d.qrup = Object.assign(bosData().qrup, q0);
    d.plan = Object.assign(bosData().plan, p0);
    d.mr = Object.assign(bosData().mr, d.mr || {});
    if (q0.endirim_faiz == null && eded(q0.endirim_mebleg) > 0 && eded(d.haqq) > 0)
      d.qrup.endirim_faiz = Math.max(0, Math.round((1 - eded(q0.endirim_mebleg) / eded(d.haqq)) * 10000) / 100);
    if (d.rejim !== 'plan' && d.rejim !== 'mr') d.rejim = 'deqiq';
    return d;
  }

  // Planlama: aralıqlarla. Ən pis və ən yaxşı halı bütün künc variantlarına baxaraq tapır.
  function planHesabla(d) {
    var p = d.plan, sv = eded(d.servis_faiz) / 100, R = { hazir: false };
    var mq = (d.menyular || []).filter(function (m) { return m.id === p.menyu_id; })[0];
    R.qiy = mq ? eded(mq.qiymet) : 0; R.menyuAd = mq ? mq.ad : '';
    R.menyuOdenis = R.qiy * (1 + sv);
    var ar = function (a, b) { a = tam(a); b = tam(b); return [Math.min(a, b || a), Math.max(a, b || a)]; };
    R.A = ar(p.adam_min, p.adam_max); R.M = ar(p.men_min, p.men_max); R.E = ar(p.end_min, p.end_max); R.P = tam(p.pulsuz);
    R.eht = Math.max(0, eded(p.ehtiyat)) / 100;
    var endF = Math.min(100, Math.max(0, eded(p.end_faiz))) / 100; R.endF = endF;
    if (!mq) { R.sebeb = 'Menyunu seçin.'; return R; }
    if (!R.A[0]) { R.sebeb = 'Gələcək adam sayını yazın (məs. 35 – 45).'; return R; }
    var kunc = [];
    R.A.forEach(function (N) { R.M.forEach(function (M) { R.E.forEach(function (E) { kunc.push({ N: N, M: M, E: E }); }); }); });
    R.tamYox = kunc.some(function (k) { return k.N - k.M - k.E - R.P <= 0; });
    var ssenari = function (k, H) {
      var yem = k.N * R.qiy, s = yem * sv, mf = Math.max(0, eded(d.min_mebleg) - yem - s), dg = 0;
      (d.xercler || []).forEach(function (x) { dg += x.adambasi ? eded(x.mebleg) * k.N : eded(x.mebleg); });
      var xerc = yem + s + mf + dg, tamO = Math.max(0, k.N - k.M - k.E - R.P);
      var gelir = tamO * H + k.M * R.menyuOdenis + k.E * H * (1 - endF) + eded(d.sponsor);
      return { xerc: xerc, gelir: gelir, qalan: gelir - xerc, k: k, yem: yem, servis: s, minFerq: mf, tamO: tamO, H: H };
    };
    R.netice = function (H) {
      var ss = kunc.map(function (k) { return ssenari(k, H); });
      var pis = ss.reduce(function (a, b) { return b.qalan < a.qalan ? b : a; });
      var yax = ss.reduce(function (a, b) { return b.qalan > a.qalan ? b : a; });
      var ok = ss.every(function (s) { return s.qalan >= R.eht * s.xerc - 0.005; });
      return { H: H, pis: pis.qalan, yax: yax.qalan, ok: ok, ehtMebleg: R.eht * pis.xerc, pisS: pis, yaxS: yax };
    };
    var xs = kunc.map(function (k) { return ssenari(k, 0).xerc; });
    R.xercMin = Math.min.apply(null, xs); R.xercMax = Math.max.apply(null, xs);
    R.tovsiye = null;
    for (var H = 5; H <= 20000; H += 5) { if (R.netice(H).ok) { R.tovsiye = H; break; } }
    R.variantlar = R.tovsiye == null ? [] : [R.tovsiye, R.tovsiye + 10, R.tovsiye + 20].map(R.netice);
    R.oz = eded(p.haqq_oz) > 0 ? R.netice(eded(p.haqq_oz)) : null;
    R.hazir = true;
    return R;
  }
  function araliq(a) { return a[0] === a[1] ? String(a[0]) : a[0] + '–' + a[1]; }
  function isareli(n) { return (n >= 0 ? '+' : '') + pul(n); }
  function hesabla(d) {
    var q = d.qrup || {}, r = {};
    r.menyuSay = 0; r.yemek = 0;
    (d.menyular || []).forEach(function (m) { r.menyuSay += tam(m.say); r.yemek += tam(m.say) * eded(m.qiymet); });
    r.servis = r.yemek * eded(d.servis_faiz) / 100;
    r.minFerq = Math.max(0, eded(d.min_mebleg) - (r.yemek + r.servis));
    r.adam = tam(q.tam) + tam(q.menyu) + tam(q.endirim) + tam(q.pulsuz);
    r.diger = 0;
    (d.xercler || []).forEach(function (x) { r.diger += x.adambasi ? eded(x.mebleg) * r.adam : eded(x.mebleg); });
    r.xerc = r.yemek + r.servis + r.minFerq + r.diger;
    var mq = (d.menyular || []).filter(function (m) { return m.id === q.menyu_id; })[0];
    r.menyuQiymeti = mq ? eded(mq.qiymet) * (1 + eded(d.servis_faiz) / 100) : 0;
    r.gelirTam = tam(q.tam) * eded(d.haqq);
    r.gelirMenyu = tam(q.menyu) * r.menyuQiymeti;
    r.endirimli = eded(d.haqq) * (1 - Math.min(100, Math.max(0, eded(q.endirim_faiz))) / 100);
    r.gelirEndirim = tam(q.endirim) * r.endirimli;
    r.sponsor = eded(d.sponsor);
    r.gelir = r.gelirTam + r.gelirMenyu + r.gelirEndirim + r.sponsor;
    r.qalan = r.gelir - r.xerc;
    r.adamBasi = r.adam ? r.xerc / r.adam : 0;
    return r;
  }
  /* ---------- Müraciətlərdən (avtomatik) — 4 dekabr 2026 ----------
     Görüşün müraciətləri bazadan oxunur (yalnız oxunur, heç nə yazılmır). Ləğv və silinmiş müraciətlər hesaba düşmür.
     İki görünüş: "hamisi" — ödəyənlər + ödəniş gözləyənlər + yeni; "odeyen" — yalnız ödəyənlər. */
  var mrKes = {}, mrGedir = {};
  var MR_AD = { odenildi: 'Ödənilib', el: 'Əl ilə kart — ödənişli', tesdiq: 'Ödəniş gözləyir', yeni: 'Yeni — təsdiqlənməyib' };
  function mrYukle(id) {
    if (!id) return Promise.resolve(null);
    if (mrGedir[id]) return mrGedir[id];
    mrGedir[id] = Promise.all([
      db.from('muracietler').select('id,status,adlar,cem,qiymet,nefer_qiymetler,link_id,silinib_at').eq('event_id', id),
      db.from('tickets').select('muraciet_id,revoked,odenis,mebleg,odenis_qeyd').eq('event_id', id),
      db.from('xususi_linkler').select('id,ad').eq('event_id', id)
    ]).then(function (r) {
      delete mrGedir[id];
      for (var i = 0; i < r.length; i++) if (r[i].error) throw r[i].error;
      var kart = {}, link = {}, el_ = { odenisli: [], pulsuz: [], qeydsiz: 0 };
      (r[1].data || []).forEach(function (t) {
        if (t.muraciet_id) { var k = kart[t.muraciet_id] = kart[t.muraciet_id] || { hamisi: 0, aktiv: 0 }; k.hamisi++; if (!t.revoked) k.aktiv++; return; }
        // Dəvətlərdə əl ilə yaradılan kartlar (ləğv olunmuşlar düşmür)
        if (t.revoked) return;
        if (t.odenis === 'odenisli') el_.odenisli.push(eded(t.mebleg));
        else if (t.odenis === 'pulsuz') el_.pulsuz.push(t.odenis_qeyd || '');
        else el_.qeydsiz++;
      });
      (r[2].data || []).forEach(function (l) { link[l.id] = l.ad; });
      mrKes[id] = { list: (r[0].data || []).filter(function (m) { return !m.silinib_at && m.status !== 'legv'; }), kart: kart, link: link, el: el_, vaxt: new Date() };
      return mrKes[id];
    }, function (x) { delete mrGedir[id]; throw x; });
    return mrGedir[id];
  }
  // Müraciətlərin xülasəsi: status üzrə müraciət, nəfər, məbləğ; qiymət və mənbə bölgüsü
  function mrStat(id) {
    var K = mrKes[id]; if (!K) return null;
    var g = gorus(id), st = g && g.price != null ? eded(g.price) : 0;
    var S = { yox: false, gr: {}, qiy: { hamisi: {}, odeyen: {} }, menbe: { hamisi: {}, odeyen: {} } };
    ['odenildi', 'el', 'tesdiq', 'yeni'].forEach(function (k) { S.gr[k] = { m: 0, n: 0, pul: 0 }; });
    // Əl ilə yaradılan kartlar: ödənişlilər hər iki görünüşdə "ödəyib" sayılır, ödənişsizlər xərcə düşür
    S.gr.el.m = S.gr.el.n = K.el.odenisli.length;
    S.gr.el.pul = K.el.odenisli.reduce(function (a, b) { return a + b; }, 0);
    S.pulsuzKart = K.el.pulsuz.length; S.pulsuzQeyd = K.el.pulsuz.filter(Boolean); S.qeydsiz = K.el.qeydsiz;
    K.el.odenisli.forEach(function (q) { ['hamisi', 'odeyen'].forEach(function (v) { S.qiy[v][q] = (S.qiy[v][q] || 0) + 1; S.menbe[v]['Əl ilə kart'] = (S.menbe[v]['Əl ilə kart'] || 0) + 1; }); });
    K.list.forEach(function (m) {
      var n = m.adlar.length;
      var l = m.nefer_qiymetler && m.nefer_qiymetler.length ? m.nefer_qiymetler.map(eded) : m.adlar.map(function () { return m.qiymet != null ? eded(m.qiymet) : st; });
      // Ödəyənlərdə ləğv olunmuş kart yer tutmur və hesaba düşmür
      if (m.status === 'odenildi' && K.kart[m.id]) l = l.slice(0, K.kart[m.id].aktiv);
      var G = S.gr[m.status]; if (!G) return;
      G.m++; G.n += l.length; G.pul += l.reduce(function (a, b) { return a + b; }, 0);
      var mn = m.link_id ? (K.link[m.link_id] || 'Xüsusi link') : 'Sayt';
      ['hamisi', 'odeyen'].forEach(function (v) {
        if (v === 'odeyen' && m.status !== 'odenildi') return;
        l.forEach(function (q) { S.qiy[v][q] = (S.qiy[v][q] || 0) + 1; });
        S.menbe[v][mn] = (S.menbe[v][mn] || 0) + l.length;
      });
    });
    return S;
  }
  function mrHesabla(d, id, v) {
    var S = mrStat(id), r = { yox: !S };
    S = S || { gr: { odenildi: { m: 0, n: 0, pul: 0 }, el: { m: 0, n: 0, pul: 0 }, tesdiq: { m: 0, n: 0, pul: 0 }, yeni: { m: 0, n: 0, pul: 0 } }, pulsuzKart: 0 };
    var gr = (v === 'odeyen' ? ['odenildi', 'el'] : ['odenildi', 'el', 'tesdiq', 'yeni']).filter(function (k) { return k !== 'el' || S.gr.el.n; });
    r.gr = gr.map(function (k) { return { k: k, ad: MR_AD[k], n: S.gr[k].n, m: S.gr[k].m, pul: S.gr[k].pul }; });
    r.odeyen = gr.reduce(function (a, k) { return a + S.gr[k].n; }, 0);
    r.pulsuzKart = S.pulsuzKart || 0; r.pulsuzEl = tam(d.mr.pulsuz);
    r.pulsuz = r.pulsuzKart + r.pulsuzEl;
    r.adam = r.odeyen + r.pulsuz;
    if (d.mr.menyu === 'qarisiq') {
      r.menyuSay = 0; r.yemek = 0;
      (d.menyular || []).forEach(function (m) { r.menyuSay += tam(m.say); r.yemek += tam(m.say) * eded(m.qiymet); });
    } else {
      var mq = (d.menyular || []).filter(function (m) { return m.id === d.mr.menyu_id; })[0];
      r.menyu = mq || null; r.menyuSay = r.adam; r.yemek = mq ? r.adam * eded(mq.qiymet) : 0;
    }
    r.servis = r.yemek * eded(d.servis_faiz) / 100;
    r.minFerq = Math.max(0, eded(d.min_mebleg) - (r.yemek + r.servis));
    r.diger = 0;
    (d.xercler || []).forEach(function (x) { r.diger += x.adambasi ? eded(x.mebleg) * r.adam : eded(x.mebleg); });
    r.xerc = r.yemek + r.servis + r.minFerq + r.diger;
    r.gelirMr = r.gr.reduce(function (a, x) { return a + x.pul; }, 0);
    r.sponsor = eded(d.sponsor);
    r.gelir = r.gelirMr + r.sponsor;
    r.qalan = r.gelir - r.xerc;
    r.S = S;
    return r;
  }

  // Siyahı və müqayisə üçün qısa xülasə (hər iki rejim)
  function xulase(h) {
    var d = tamamla(JSON.parse(JSON.stringify(h.data || {})));
    if (d.rejim === 'plan') {
      var R = planHesabla(d), n = R.hazir ? (R.oz || (R.tovsiye != null ? R.netice(R.tovsiye) : null)) : null;
      return { plan: true, R: R, adam: R.hazir ? araliq(R.A) : '—', haqq: n ? n.H : null, oz: !!R.oz, n: n };
    }
    if (d.rejim === 'mr') {
      var rm = mrHesabla(d, h.event_id, 'hamisi');
      return { plan: false, mr: true, r: rm, d: d, adam: rm.yox ? '…' : rm.adam, haqq: null };
    }
    var r = hesabla(d);
    return { plan: false, r: r, d: d, adam: r.adam, haqq: eded(d.haqq) };
  }

  // Üst-üstə yazılmadan qoruma (admin-canli.js): bu arada başqa admin dəyişibsə, soruşulur
  function qoruyaraq(cedvel, qeyd, k, ne) {
    var yaz = function (mecburi) { var q = db.from(cedvel).update(qeyd).eq('id', k.id); if (!mecburi && k.updated_at) q = q.eq('updated_at', k.updated_at); return q.select().single(); };
    return yaz(false).then(function (r) {
      if (!r.error || r.error.code !== 'PGRST116' || !window.hsToqqusma) return r;
      return window.hsToqqusma(ne).then(function (b) { return b ? yaz(true) : { legv: true }; });
    });
  }

  /* ---------- Yükləmə ---------- */
  window.bdYukle = function (sakit) {
    if (!sakit) el('bdSiyahi').innerHTML = '<p class="bos-qeyd">Yüklənir…</p>';
    return Promise.all([
      db.from('budce_mekanlar').select('*').order('ad'),
      db.from('budce_menyular').select('*').order('ad'),
      db.from('budce_hesablar').select('*').order('updated_at', { ascending: false }),
      db.from('events').select('id,title,guest_name,starts_at,venue,price').is('deleted_at', null).order('starts_at', { ascending: false })
    ]).then(function (r) {
      for (var i = 0; i < r.length; i++) if (r[i].error) throw r[i].error;
      mekanlar = r[0].data || []; menyular = r[1].data || []; hesablar = r[2].data || []; gorusler = r[3].data || [];
      // Müraciətlərdən hesablanan hesablamalar üçün təzə rəqəmlər
      mrKes = {};
      var idler = {};
      hesablar.forEach(function (h) { if (h.data && h.data.rejim === 'mr' && h.event_id) idler[h.event_id] = 1; });
      if (cari && cari.data.rejim === 'mr' && cari.event_id) idler[cari.event_id] = 1;
      Object.keys(idler).forEach(function (id) {
        mrYukle(id).then(function () { if (cari) { if (cari.data.rejim === 'mr' && cari.event_id === id) yenile(); } else if (gorunus === 'hesablar') hesabSiyahi(); }).catch(function () {});
      });
      ciz();
    }).catch(function (x) { el('bdSiyahi').innerHTML = '<p class="bos-qeyd">Yükləmək alınmadı. Səhifəni yeniləyin.</p>'; xeta(x); });
  };

  function ciz() {
    document.querySelectorAll('[data-bd]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-bd') === gorunus ? 'true' : 'false'); });
    el('bdHesabKok').hidden = gorunus !== 'hesablar' || !!cari;
    el('bdRedakte').hidden = !cari;
    el('bdMenyuKok').hidden = gorunus !== 'menyular' || !!cari;
    el('bdFiltr').hidden = !!cari;
    if (cari) return;
    if (gorunus === 'hesablar') hesabSiyahi(); else menyuSiyahi();
  }
  document.querySelectorAll('[data-bd]').forEach(function (b) {
    b.addEventListener('click', function () { gorunus = b.getAttribute('data-bd'); ciz(); });
  });
  el('bdArxiv').addEventListener('change', function () { arxivGoster = this.checked; ciz(); });
  el('bdArxiv2').addEventListener('change', function () { arxivGoster = this.checked; el('bdArxiv').checked = this.checked; ciz(); });

  /* ---------- Hesablamalar siyahısı ---------- */
  function hesabSiyahi() {
    el('bdArxiv').checked = arxivGoster;
    var an = hesablar.filter(function (h) { return h.arxiv; }).length;
    el('bdArxivQutu').hidden = !an; el('bdArxivSay').textContent = an;
    var list = hesablar.filter(function (h) { return arxivGoster || !h.arxiv; });
    var k = el('bdSiyahi');
    if (!list.length) { k.innerHTML = '<p class="bos-qeyd">' + (mekanlar.length ? 'Hələ hesablama yoxdur. “+ Yeni hesablama” basın.' : 'Əvvəlcə “Menyular” bölməsində məkan və onun menyularını əlavə edin, sonra hesablama yaradın.') + '</p>'; muqCiz(); return; }
    k.innerHTML = list.map(function (h) {
      var x = xulase(h), m = mekan(h.mekan_id), g = gorus(h.event_id);
      var alt = [m ? m.ad : 'məkan seçilməyib', g ? gorusAdi(g) : 'görüş hələ yoxdur', x.adam + ' nəfər'].join(' · ');
      var say = x.mr && x.r.yox ? '<span class="say"><small>yüklənir…</small></span>' : x.plan
        ? (x.haqq != null ? '<span class="say">' + reqem(x.haqq) + '<small>' + (x.oz ? 'AZN · seçilən haqq' : 'AZN · tövsiyə') + '</small></span>' : '<span class="say"><small>tamamlanmayıb</small></span>')
        : '<span class="say ' + (x.r.qalan < 0 ? 'menfi' : '') + '">' + (x.r.qalan >= 0 ? '+' : '') + reqem(x.r.qalan) + '<small>AZN qalır</small></span>';
      return '<div class="bd-setir' + (h.arxiv ? ' arxiv' : '') + '">' +
        '<label class="bd-sec" title="Müqayisə üçün seç"><input type="checkbox" data-muq="' + h.id + '"' + (muqayise.has(h.id) ? ' checked' : '') + '><span class="gizli-metn">Müqayisə</span></label>' +
        '<button type="button" class="bd-ac" data-ac="' + h.id + '"><span class="sol"><b>' + e(h.ad) + '</b><span>' + e(alt) + '</span>' +
        '<span class="nisanlar">' + (x.plan ? '<i>Planlama</i>' : x.mr ? '<i>Müraciətlərdən</i>' : '<i>Dəqiq hesab</i>') + (h.arxiv ? '<i>Arxiv</i>' : '') + '</span></span>' +
        say + '</button></div>';
    }).join('');
    k.querySelectorAll('[data-ac]').forEach(function (b) { b.addEventListener('click', function () { ac(b.getAttribute('data-ac')); }); });
    k.querySelectorAll('[data-muq]').forEach(function (c) {
      c.addEventListener('change', function () {
        var id = c.getAttribute('data-muq');
        if (c.checked) { if (muqayise.size >= 3) { c.checked = false; bildir('Ən çox 3 hesablamanı müqayisə etmək olar.'); return; } muqayise.add(id); }
        else muqayise.delete(id);
        muqCiz();
      });
    });
    muqCiz();
  }

  function muqCiz() {
    var k = el('bdMuqayise'), sec = hesablar.filter(function (h) { return muqayise.has(h.id); });
    if (sec.length < 2) { k.hidden = true; el('bdMuqQeyd').hidden = sec.length !== 1; return; }
    el('bdMuqQeyd').hidden = true; k.hidden = false;
    var xx = sec.map(xulase);
    var setir = function (ad, f, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th>' + ad + '</th>' + xx.map(function (x) { return '<td>' + f(x) + '</td>'; }).join('') + '</tr>'; };
    var qalanHtml = function (n) { return '<b class="' + (n < 0 ? 'menfi' : '') + '">' + pul(n) + '</b>'; };
    k.innerHTML = '<h2>Müqayisə</h2><div class="bd-cedvel-qutu"><table class="bd-cedvel"><thead><tr><th></th>' + sec.map(function (h) { return '<th>' + e(h.ad) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      setir('Növ', function (x) { return x.plan ? 'Planlama' : x.mr ? 'Müraciətlərdən' : 'Dəqiq hesab'; }) +
      setir('İştirakçı', function (x) { return x.adam; }) +
      setir('İştirak haqqı', function (x) { return x.mr ? 'müraciətlərə görə' : x.haqq == null ? '—' : pul(x.haqq) + (x.plan ? '<br><small>' + (x.oz ? 'seçilən' : 'tövsiyə') + '</small>' : ''); }) +
      setir('Ümumi xərc', function (x) { return x.plan ? (x.n ? pul(x.n.pisS.xerc) + ' / ' + pul(x.n.yaxS.xerc) : '—') : pul(x.r.xerc); }) +
      setir('Ümumi gəlir', function (x) { return x.plan ? (x.n ? pul(x.n.pisS.gelir) + ' / ' + pul(x.n.yaxS.gelir) : '—') : pul(x.r.gelir); }) +
      setir('Qalan', function (x) { return x.plan ? (x.n ? qalanHtml(x.n.pis) + ' / ' + qalanHtml(x.n.yax) : '—') : qalanHtml(x.r.qalan); }, 'vurgu') +
      '</tbody></table></div>' + (xx.some(function (x) { return x.plan; }) ? '<p class="bd-ipucu">Planlamada iki rəqəm: ən pis hal / ən yaxşı hal.</p>' : '') + '<button class="duyme kicik" type="button" id="bdMuqTemizle" style="align-self:flex-start">Seçimi təmizlə</button>';
    el('bdMuqTemizle').onclick = function () { muqayise.clear(); hesabSiyahi(); };
  }

  el('bdYeni').addEventListener('click', function () {
    if (!mekanlar.filter(function (m) { return !m.arxiv; }).length) { bildir('Əvvəlcə “Menyular” bölməsində məkan əlavə edin.'); gorunus = 'menyular'; ciz(); return; }
    cari = { id: null, ad: '', event_id: null, mekan_id: null, arxiv: false, data: bosData() };
    deyisib = false; redakteCiz(); ciz(); window.scrollTo(0, 0);
  });

  function ac(id) {
    var h = hesablar.filter(function (x) { return x.id === id; })[0]; if (!h) return;
    cari = JSON.parse(JSON.stringify(h));
    cari.data = tamamla(cari.data);
    deyisib = false; redakteCiz(); ciz(); window.scrollTo(0, 0);
  }

  /* ---------- Hesablama redaktoru ---------- */
  function araliqSahe(n, ad, alt) {
    var p = cari.data.plan;
    return '<div class="bd-araliq"><span class="ad">' + ad + (alt ? '<small>' + alt + '</small>' : '') + '</span>' +
      '<input id="bdP_' + n + '_min" inputmode="numeric" value="' + giris(p[n + '_min'] || '') + '" placeholder="ən az" aria-label="' + ad + ' — ən az">' +
      '<span class="tire">–</span>' +
      '<input id="bdP_' + n + '_max" inputmode="numeric" value="' + giris(p[n + '_max'] || '') + '" placeholder="ən çox" aria-label="' + ad + ' — ən çox">' +
      '</div>';
  }
  function planMenyuCiz() {
    var d = cari.data, s = el('bdPMenyu'); if (!s) return;
    if (!d.menyular.length) { s.innerHTML = '<option value="">' + (cari.mekan_id ? 'Bu məkanda menyu yoxdur' : 'Əvvəlcə məkanı seçin') + '</option>'; d.plan.menyu_id = ''; return; }
    if (!d.menyular.some(function (m) { return m.id === d.plan.menyu_id; })) d.plan.menyu_id = '';
    s.innerHTML = '<option value="">— seçin —</option>' + d.menyular.map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === d.plan.menyu_id ? ' selected' : '') + '>' + e(m.ad) + ' — ' + pul(eded(m.qiymet)) + '</option>';
    }).join('');
  }
  function mrMenyuCiz() {
    var d = cari.data, s = el('bdMrMenyu'); if (!s) return;
    if (!d.menyular.length) { s.innerHTML = '<option value="">' + (cari.mekan_id ? 'Bu məkanda menyu yoxdur' : 'Əvvəlcə məkanı seçin') + '</option>'; d.mr.menyu_id = ''; return; }
    if (!d.menyular.some(function (m) { return m.id === d.mr.menyu_id; })) d.mr.menyu_id = '';
    s.innerHTML = '<option value="">— seçin —</option>' + d.menyular.map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === d.mr.menyu_id ? ' selected' : '') + '>' + e(m.ad) + ' — ' + pul(eded(m.qiymet)) + '</option>';
    }).join('');
  }
  function redakteCiz() {
    var d = cari.data, k = el('bdForm');
    var mOps = mekanlar.filter(function (m) { return !m.arxiv || m.id === cari.mekan_id; })
      .map(function (m) { return '<option value="' + m.id + '"' + (m.id === cari.mekan_id ? ' selected' : '') + '>' + e(m.ad) + '</option>'; }).join('');
    var gOps = gorusler.map(function (g) { return '<option value="' + g.id + '"' + (g.id === cari.event_id ? ' selected' : '') + '>' + e(gorusAdi(g)) + '</option>'; }).join('');
    k.innerHTML =
      '<div class="panel">' +
        '<div class="sahe"><label for="bdAd">Hesablamanın adı</label><input id="bdAd" maxlength="120" placeholder="məs. Dekabr görüşü — 35 nəfər" value="' + e(cari.ad) + '"></div>' +
        '<div class="sahe"><label for="bdMekan">Məkan</label><select id="bdMekan"><option value="">— seçin —</option>' + mOps + '</select></div>' +
        '<div class="sahe"><label for="bdGorus">Görüş (istəyə bağlı)</label><select id="bdGorus"><option value="">Görüş hələ təsdiqlənməyib</option>' + gOps + '</select></div>' +
        '<div class="filtrler" role="group" aria-label="Hesablama növü"><button type="button" data-rejim="deqiq" aria-pressed="' + (d.rejim === 'deqiq') + '">Dəqiq hesab</button><button type="button" data-rejim="plan" aria-pressed="' + (d.rejim === 'plan') + '">Planlama</button><button type="button" data-rejim="mr" aria-pressed="' + (d.rejim === 'mr') + '">Müraciətlərdən</button></div>' +
        '<p class="bd-ipucu" id="bdRejimIpucu"></p>' +
        '<p id="bdGelen" class="bd-ipucu" hidden></p>' +
      '</div>' +
      // ---- Planlama ----
      '<div class="panel" id="bdPPlan"><h2>Təxmini rəqəmlər</h2>' +
        '<div class="sahe"><label for="bdPMenyu">Menyu</label><select id="bdPMenyu"></select></div>' +
        '<p class="bd-ipucu">Dəqiq bilmədiyiniz sayları aralıqla yazın: ən az – ən çox. Dəqiq bilirsinizsə, ikisinə eyni rəqəmi yazın.</p>' +
        araliqSahe('adam', 'Gələcək adam sayı', 'hamısı birlikdə') +
        araliqSahe('men', 'Yalnız menyu qiymətini ödəyənlər', '') +
        araliqSahe('end', 'Endirimli', '') +
        '<div class="bd-qrup" id="bdPEndMebQutu"><label for="bdPEndMeb">Endirim <small>(iştirak haqqından neçə faiz az)</small></label><input id="bdPEndMeb" inputmode="decimal" value="' + giris(d.plan.end_faiz || '') + '" placeholder="məs. 50"><span>%</span></div>' +
        '<div class="bd-qrup"><label for="bdPPul">Ödənişsiz <small>(aparıcılar, qonaq, fotoqraf…)</small></label><input id="bdPPul" inputmode="numeric" value="' + giris(d.plan.pulsuz || '') + '" placeholder="0"><span>nəfər</span></div>' +
        '<div class="bd-qrup"><label for="bdPEht">Ehtiyat <small>(gözlənilməz xərclər üçün, xərcin faizi)</small></label><input id="bdPEht" inputmode="decimal" value="' + giris(d.plan.ehtiyat) + '" placeholder="0"><span>%</span></div>' +
      '</div>' +
      // ---- Müraciətlərdən (avtomatik) ----
      '<div class="panel" id="bdPMr"><h2>Müraciətlərdən</h2>' +
        '<div id="bdMrQeyd"></div>' +
        '<div class="filtrler" role="group" aria-label="Kimlər hesaba düşsün"><button type="button" data-mrg="hamisi" aria-pressed="' + (d.mr.gorunus !== 'odeyen') + '">Hamısı (müraciətlərlə)</button><button type="button" data-mrg="odeyen" aria-pressed="' + (d.mr.gorunus === 'odeyen') + '">Yalnız ödəyənlər</button></div>' +
        '<div id="bdMrBolgu"></div>' +
        '<p class="etiket" style="margin-top:6px">Menyu</p>' +
        '<div class="filtrler" role="group" aria-label="Menyu"><button type="button" data-mrm="tek" aria-pressed="' + (d.mr.menyu !== 'qarisiq') + '">Bir menyu — hamıya</button><button type="button" data-mrm="qarisiq" aria-pressed="' + (d.mr.menyu === 'qarisiq') + '">Qarışıq — əl ilə</button></div>' +
        '<div class="sahe" id="bdMrMenyuQutu"><label for="bdMrMenyu">Hamıya düşən menyu</label><select id="bdMrMenyu"></select></div>' +
        '<div class="bd-qrup"><label for="bdMrPul">Əlavə ödənişsiz <small>(kartı olmayanlar: aparıcılar, fotoqraf…; kartla ödənişsizlər özü düşür)</small></label><input id="bdMrPul" inputmode="numeric" value="' + giris(d.mr.pulsuz) + '" placeholder="0"><span>nəfər</span></div>' +
      '</div>' +
      // ---- Dəqiq hesab ----
      '<div class="panel" id="bdPMenyular"><h2>Menyular</h2><p class="bd-ipucu">Hər menyudan neçə nəfər yeyəcək? Lazım olmayanı 0 saxlayın.</p><div id="bdMenyuSay"></div></div>' +
      '<div class="panel" id="bdPKim"><h2>Kim nə ödəyir</h2>' +
        '<div class="sahe"><label for="bdHaqq">İştirak haqqı (AZN, bir nəfər)</label><input id="bdHaqq" inputmode="decimal" value="' + giris(d.haqq) + '" placeholder="0"></div>' +
        '<div class="bd-qrup"><label for="bdQTam">Tam iştirak haqqı ödəyənlər</label><input id="bdQTam" inputmode="numeric" value="' + giris(d.qrup.tam) + '" placeholder="0"><span>nəfər</span></div>' +
        '<div class="bd-qrup"><label for="bdQMenyu">Yalnız menyu qiymətini ödəyənlər</label><input id="bdQMenyu" inputmode="numeric" value="' + giris(d.qrup.menyu) + '" placeholder="0"><span>nəfər</span></div>' +
        '<div class="sahe" id="bdQMenyuSecQutu"><label for="bdQMenyuSec">Onlar hansı menyunun qiymətini ödəyir</label><select id="bdQMenyuSec"></select></div>' +
        '<div class="bd-qrup"><label for="bdQEnd">Endirimli</label><input id="bdQEnd" inputmode="numeric" value="' + giris(d.qrup.endirim) + '" placeholder="0"><span>nəfər</span></div>' +
        '<div class="bd-qrup" id="bdQEndMebQutu"><label for="bdQEndMeb">Endirim <small>(iştirak haqqından neçə faiz az)</small></label><input id="bdQEndMeb" inputmode="decimal" value="' + giris(d.qrup.endirim_faiz || '') + '" placeholder="məs. 50"><span>%</span></div>' +
        '<div class="bd-qrup"><label for="bdQPul">Ödənişsiz <small>(aparıcılar, qonaq, fotoqraf…)</small></label><input id="bdQPul" inputmode="numeric" value="' + giris(d.qrup.pulsuz) + '" placeholder="0"><span>nəfər</span></div>' +
        '<p id="bdUygun" class="xeberdarliq" hidden></p>' +
      '</div>' +
      '<div class="panel"><h2>Digər xərclər</h2><p class="bd-ipucu">Gül, dekor, fotoqraf, qonağa hədiyyə, çap… “Adambaşı” işarələnsə, məbləğ iştirakçı sayına vurulur.</p><div id="bdXercler"></div>' +
        '<button class="duyme kicik" type="button" id="bdXercElave" style="align-self:flex-start">+ Xərc əlavə et</button></div>' +
      '<div class="panel"><h2>Məkanın şərtləri və dəstək</h2>' +
        '<div class="sahe-cut"><div class="sahe"><label for="bdServis">Servis haqqı (%)</label><input id="bdServis" inputmode="decimal" value="' + giris(d.servis_faiz) + '" placeholder="0"></div>' +
        '<div class="sahe"><label for="bdMin">Minimum məbləğ (AZN)</label><input id="bdMin" inputmode="decimal" value="' + giris(d.min_mebleg) + '" placeholder="0"></div></div>' +
        '<p class="bd-ipucu">Məkan seçiləndə bu rəqəmlər məkanın kartından özü gəlir, burada dəyişmək olar. Servis menyu qiymətinə daxildirsə, 0 yazın.</p>' +
        '<div class="sahe"><label for="bdSponsor">Sponsor dəstəyi (AZN)</label><input id="bdSponsor" inputmode="decimal" value="' + giris(d.sponsor) + '" placeholder="0"></div>' +
        '<div class="sahe"><label for="bdQeyd">Qeyd (istəyə bağlı)</label><textarea id="bdQeyd" maxlength="2000">' + e(d.qeyd || '') + '</textarea></div>' +
      '</div>' +
      '<div class="panel"><h2>Nəticə</h2><div id="bdNetice"></div>' +
        '<div id="bdOzQutu" class="bd-oz"><h3>Öz iştirak haqqınızı yoxlayın</h3>' +
          '<div class="bd-qrup"><label for="bdPOz">İştirak haqqı</label><input id="bdPOz" inputmode="decimal" value="' + giris(d.plan.haqq_oz || '') + '" placeholder="məs. 85"><span>AZN</span></div>' +
          '<div id="bdOzNetice"></div></div>' +
        '<div id="bdHallar" class="bd-hallar"></div>' +
      '</div>' +
      '<div class="duymeler" style="justify-content:flex-start">' +
        '<button class="duyme dolu" type="button" id="bdSaxla">Saxla</button>' +
        (cari.id ? '<button class="duyme" type="button" id="bdKopya">Kopyasını yarat</button><button class="duyme" type="button" id="bdExcel">Excel kimi yüklə</button>' +
          '<button class="duyme' + (cari.arxiv ? '' : ' tehlike') + '" type="button" id="bdArxivle">' + (cari.arxiv ? 'Arxivdən qaytar' : 'Arxivə at') + '</button>' : '') +
      '</div>' +
      (cari.id ? '<p class="bd-ipucu">Son dəyişiklik: ' + (function (t) { return t.gun + ' ' + t.ay + ', ' + t.saat; })(HS.hisseler(cari.updated_at)) + (cari.updated_by ? ' · ' + e(cari.updated_by) : '') + '. Hər “Saxla” əvvəlki vəziyyəti tarixçədə saxlayır.</p>' : '');

    menyuSayCiz(); xercCiz(); qMenyuSecCiz(); planMenyuCiz(); mrMenyuCiz(); yenile();

    ['adam', 'men', 'end'].forEach(function (n) {
      ['min', 'max'].forEach(function (s) {
        el('bdP_' + n + '_' + s).addEventListener('input', function () { d.plan[n + '_' + s] = tam(this.value); deyis(); });
      });
    });
    el('bdPEndMeb').addEventListener('input', function () { d.plan.end_faiz = Math.min(100, eded(this.value)); deyis(); });
    el('bdPPul').addEventListener('input', function () { d.plan.pulsuz = tam(this.value); deyis(); });
    el('bdPEht').addEventListener('input', function () { d.plan.ehtiyat = Math.min(100, eded(this.value)); deyis(); });
    el('bdPOz').addEventListener('input', function () { d.plan.haqq_oz = eded(this.value); deyis(); });
    el('bdPMenyu').addEventListener('change', function () { d.plan.menyu_id = this.value; deyis(); });
    el('bdMrMenyu').addEventListener('change', function () { d.mr.menyu_id = this.value; deyis(); });
    el('bdMrPul').addEventListener('input', function () { d.mr.pulsuz = tam(this.value); deyis(); });
    k.querySelectorAll('[data-mrg]').forEach(function (b) {
      b.addEventListener('click', function () {
        d.mr.gorunus = b.getAttribute('data-mrg');
        k.querySelectorAll('[data-mrg]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        deyis();
      });
    });
    k.querySelectorAll('[data-mrm]').forEach(function (b) {
      b.addEventListener('click', function () {
        d.mr.menyu = b.getAttribute('data-mrm');
        k.querySelectorAll('[data-mrm]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        deyis();
      });
    });
    k.querySelectorAll('[data-rejim]').forEach(function (b) {
      b.addEventListener('click', function () {
        d.rejim = b.getAttribute('data-rejim');
        k.querySelectorAll('[data-rejim]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        deyis();
      });
    });

    var bag = function (id, f) { el(id).addEventListener('input', function () { f(this.value); deyis(); }); };
    bag('bdAd', function (v) { cari.ad = v; });
    bag('bdHaqq', function (v) { d.haqq = eded(v); });
    bag('bdQTam', function (v) { d.qrup.tam = tam(v); });
    bag('bdQMenyu', function (v) { d.qrup.menyu = tam(v); });
    bag('bdQEnd', function (v) { d.qrup.endirim = tam(v); });
    bag('bdQEndMeb', function (v) { d.qrup.endirim_faiz = Math.min(100, eded(v)); });
    bag('bdQPul', function (v) { d.qrup.pulsuz = tam(v); });
    bag('bdServis', function (v) { d.servis_faiz = Math.min(100, eded(v)); });
    bag('bdMin', function (v) { d.min_mebleg = eded(v); });
    bag('bdSponsor', function (v) { d.sponsor = eded(v); });
    bag('bdQeyd', function (v) { d.qeyd = v; });
    el('bdQMenyuSec').addEventListener('change', function () { d.qrup.menyu_id = this.value; d.qrup.menyu_el = true; deyis(); });
    el('bdGorus').addEventListener('change', function () { cari.event_id = this.value || null; if (cari.event_id && !mrKes[cari.event_id]) mrYukle(cari.event_id).then(function () { if (cari) yenile(); }).catch(xeta); deyis(); });
    el('bdMekan').addEventListener('change', function () { mekanSec(this.value || null); });
    el('bdXercElave').addEventListener('click', function () { d.xercler.push({ ad: '', mebleg: 0, adambasi: false }); xercCiz(); deyis(); var s = el('bdXercler').querySelectorAll('input[data-x="ad"]'); if (s.length) s[s.length - 1].focus(); });
    el('bdSaxla').addEventListener('click', saxla);
    if (cari.id) {
      el('bdKopya').addEventListener('click', kopya);
      el('bdExcel').addEventListener('click', excel);
      el('bdArxivle').addEventListener('click', arxivle);
    }
  }

  function mekanSec(id) {
    var d = cari.data, evvel = cari.mekan_id;
    var davam = function () {
      cari.mekan_id = id;
      var m = mekan(id);
      d.menyular = mekanMenyulari(id).map(function (x) { return { id: x.id, ad: x.ad, qiymet: eded(x.qiymet), say: 0 }; });
      d.qrup.menyu_id = ''; d.qrup.menyu_el = false;
      if (m) { d.servis_faiz = eded(m.servis_faiz); d.min_mebleg = eded(m.min_mebleg); el('bdServis').value = giris(d.servis_faiz); el('bdMin').value = giris(d.min_mebleg); }
      menyuSayCiz(); qMenyuSecCiz(); planMenyuCiz(); mrMenyuCiz(); deyis();
    };
    var sayVar = d.menyular.some(function (m) { return tam(m.say); });
    if (evvel && sayVar) {
      tesdiq('Məkanı dəyişək?', 'Menyu sayları sıfırlanacaq, çünki yeni məkanın menyuları başqadır.', 'Dəyiş').then(function (b) { if (b) davam(); else el('bdMekan').value = evvel || ''; });
    } else davam();
  }

  // Menyu sayları: hesablamada saxlanan qiymət əsasdır; məkanda qiymət dəyişibsə, xəbər veririk
  function menyuSayCiz() {
    var d = cari.data, k = el('bdMenyuSay');
    if (!cari.mekan_id) { k.innerHTML = '<p class="bos-qeyd">Əvvəlcə məkanı seçin.</p>'; return; }
    // məkana sonradan əlavə olunmuş menyular da görünsün
    mekanMenyulari(cari.mekan_id).forEach(function (x) { if (!d.menyular.some(function (m) { return m.id === x.id; })) d.menyular.push({ id: x.id, ad: x.ad, qiymet: eded(x.qiymet), say: 0 }); });
    if (!d.menyular.length) { k.innerHTML = '<p class="bos-qeyd">Bu məkan üçün menyu yoxdur. “Menyular” bölməsində əlavə edin.</p>'; return; }
    k.innerHTML = d.menyular.map(function (m, i) {
      var kat = menyular.filter(function (x) { return x.id === m.id; })[0];
      var ferq = kat && eded(kat.qiymet) !== eded(m.qiymet);
      return '<div class="bd-menyu">' +
        '<div class="sol"><b>' + e(m.ad) + '</b><span>' + pul(eded(m.qiymet)) + ' · bir nəfər' + (kat && kat.arxiv ? ' · arxivdə' : '') + '</span>' +
        (ferq ? '<button type="button" class="bd-link" data-yeni="' + i + '">Menyuda qiymət dəyişib: ' + pul(eded(kat.qiymet)) + ' — götür</button>' : '') + '</div>' +
        '<div class="bd-say"><button type="button" data-az="' + i + '" aria-label="Azalt">−</button><input inputmode="numeric" data-say="' + i + '" value="' + (tam(m.say) || '') + '" placeholder="0" aria-label="' + e(m.ad) + ' — nəfər"><button type="button" data-cox="' + i + '" aria-label="Artır">+</button></div>' +
        '</div>';
    }).join('') + '<div class="st-setir bd-cem"><span>Cəmi yeyən</span><b id="bdMenyuCem"></b></div>';
    k.querySelectorAll('[data-say]').forEach(function (inp) {
      inp.addEventListener('input', function () { d.menyular[+inp.getAttribute('data-say')].say = tam(inp.value); qMenyuSecCiz(); deyis(); });
    });
    var addim = function (i, n) { var m = d.menyular[i]; m.say = Math.max(0, tam(m.say) + n); k.querySelector('[data-say="' + i + '"]').value = m.say || ''; qMenyuSecCiz(); deyis(); };
    k.querySelectorAll('[data-az]').forEach(function (b) { b.addEventListener('click', function () { addim(+b.getAttribute('data-az'), -1); }); });
    k.querySelectorAll('[data-cox]').forEach(function (b) { b.addEventListener('click', function () { addim(+b.getAttribute('data-cox'), 1); }); });
    k.querySelectorAll('[data-yeni]').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = d.menyular[+b.getAttribute('data-yeni')], kat = menyular.filter(function (x) { return x.id === m.id; })[0];
        if (kat) { m.qiymet = eded(kat.qiymet); m.ad = kat.ad; }
        menyuSayCiz(); qMenyuSecCiz(); planMenyuCiz(); deyis();
      });
    });
  }

  function qMenyuSecCiz() {
    var d = cari.data, s = el('bdQMenyuSec'); if (!s) return;
    var list = d.menyular.filter(function (m) { return tam(m.say) || m.id === d.qrup.menyu_id; });
    if (!list.length) list = d.menyular;
    if (!d.qrup.menyu_el || !d.menyular.some(function (m) { return m.id === d.qrup.menyu_id; })) {
      var en = list.slice().sort(function (a, b) { return tam(b.say) - tam(a.say); })[0];
      d.qrup.menyu_id = en ? en.id : '';
    }
    s.innerHTML = list.map(function (m) {
      var q = eded(m.qiymet) * (1 + eded(d.servis_faiz) / 100);
      return '<option value="' + m.id + '"' + (m.id === d.qrup.menyu_id ? ' selected' : '') + '>' + e(m.ad) + ' — ' + pul(q) + '</option>';
    }).join('') || '<option value="">Menyu yoxdur</option>';
  }

  function xercCiz() {
    var d = cari.data, k = el('bdXercler');
    if (!d.xercler.length) { k.innerHTML = '<p class="bos-qeyd">Hələ xərc yoxdur.</p>'; return; }
    k.innerHTML = d.xercler.map(function (x, i) {
      return '<div class="bd-xerc">' +
        '<input data-x="ad" data-i="' + i + '" maxlength="80" placeholder="məs. Gül və dekor" value="' + e(x.ad) + '" aria-label="Xərcin adı">' +
        '<input data-x="mebleg" data-i="' + i + '" inputmode="decimal" placeholder="0" value="' + giris(x.mebleg) + '" aria-label="Məbləğ, AZN">' +
        '<label class="yoxla"><input type="checkbox" data-x="adambasi" data-i="' + i + '"' + (x.adambasi ? ' checked' : '') + '> adambaşı</label>' +
        '<button type="button" class="bd-cixar" data-cixar="' + i + '" aria-label="Bu sətri çıxar">✕</button>' +
        '</div>';
    }).join('');
    k.querySelectorAll('[data-x]').forEach(function (inp) {
      var ev = inp.type === 'checkbox' ? 'change' : 'input';
      inp.addEventListener(ev, function () {
        var x = d.xercler[+inp.getAttribute('data-i')], n = inp.getAttribute('data-x');
        x[n] = n === 'adambasi' ? inp.checked : n === 'mebleg' ? eded(inp.value) : inp.value;
        deyis();
      });
    });
    k.querySelectorAll('[data-cixar]').forEach(function (b) {
      b.addEventListener('click', function () { d.xercler.splice(+b.getAttribute('data-cixar'), 1); xercCiz(); deyis(); });
    });
  }

  function deyis() { deyisib = true; yenile(); }

  function yenile() {
    var plan = cari.data.rejim === 'plan', mr = cari.data.rejim === 'mr';
    el('bdPPlan').hidden = !plan; el('bdOzQutu').hidden = !plan; el('bdHallar').hidden = !plan;
    el('bdPMr').hidden = !mr;
    el('bdPMenyular').hidden = plan || (mr && cari.data.mr.menyu !== 'qarisiq'); el('bdPKim').hidden = plan || mr;
    el('bdRejimIpucu').textContent = plan
      ? 'Rəqəmlər hələ dəqiq deyil: aralıqla yazın, sistem iştirak haqqını özü təklif edir.'
      : mr ? 'Rəqəmlər görüşün müraciətlərindən özü gəlir: kim neçə nəfərdir, nə qədər ödəyib və ya ödəyəcək.'
      : 'Rəqəmlər bəllidir: kim neçə nəfərdir yazın, nəticədə nə qaldığı çıxır.';
    if (plan) return yenilePlan();
    if (mr) return yenileMr();
    var d = cari.data, r = hesabla(d), q = d.qrup;
    if (el('bdMenyuCem')) el('bdMenyuCem').textContent = r.menyuSay + ' nəfər';
    el('bdQMenyuSecQutu').hidden = !tam(q.menyu);
    el('bdQEndMebQutu').hidden = !tam(q.endirim);
    // Uyğunluq: yeyənlərin sayı = iştirakçıların sayı
    var u = el('bdUygun');
    if (r.menyuSay !== r.adam && (r.menyuSay || r.adam)) {
      u.hidden = false;
      u.innerHTML = 'Menyularda <b>' + r.menyuSay + '</b> nəfər, ödəniş qruplarında <b>' + r.adam + '</b> nəfər var. ' +
        (r.menyuSay > r.adam ? '<button type="button" class="bd-link" id="bdUygunlas">Fərqi (' + (r.menyuSay - r.adam) + ') tam ödəyənlərə əlavə et</button>' : 'Menyu saylarını yoxlayın.');
      var b = el('bdUygunlas');
      if (b) b.onclick = function () { q.tam = tam(q.tam) + (r.menyuSay - r.adam); el('bdQTam').value = q.tam; deyis(); };
    } else u.hidden = true;
    // Görüşə gələnlər (Dəvətlər bölməsindən)
    gelenGoster();

    var h = '';
    var s = function (ad, v, cls) { h += '<div class="bd-n' + (cls ? ' ' + cls : '') + '"><span>' + ad + '</span><b>' + v + '</b></div>'; };
    s('Yemək və içki (' + r.menyuSay + ' nəfər)', pul(r.yemek));
    if (r.servis) s('Servis haqqı (' + reqem(eded(d.servis_faiz)) + '%)', pul(r.servis));
    if (r.minFerq) s('Minimum məbləğə çatdırmaq üçün', pul(r.minFerq), 'xeber');
    if (r.diger) s('Digər xərclər', pul(r.diger));
    s('Ümumi xərc', pul(r.xerc), 'cem');
    if (r.gelirTam) s('Tam iştirak haqqı (' + tam(q.tam) + ' × ' + reqem(eded(d.haqq)) + ')', pul(r.gelirTam));
    if (r.gelirMenyu) s('Menyu qiyməti ödəyənlər (' + tam(q.menyu) + ' × ' + reqem(r.menyuQiymeti) + ')', pul(r.gelirMenyu));
    if (r.gelirEndirim) s('Endirimli, ' + reqem(eded(q.endirim_faiz)) + '% (' + tam(q.endirim) + ' × ' + reqem(r.endirimli) + ')', pul(r.gelirEndirim));
    if (r.sponsor) s('Sponsor dəstəyi', pul(r.sponsor));
    s('Ümumi gəlir', pul(r.gelir), 'cem');
    s(r.qalan >= 0 ? 'Qalan' : 'Çatışmayan', pul(r.qalan), 'esas' + (r.qalan < 0 ? ' menfi' : ''));
    el('bdNetice').innerHTML = h;

    var bos = !r.menyuSay && !r.adam;
    el('bdCubuqQalan').textContent = bos ? 'Menyu saylarını yazın' : (r.qalan >= 0 ? 'Qalan ' : 'Çatışmayan ') + pul(r.qalan);
    el('bdCubuqQalan').className = !bos && r.qalan < 0 ? 'menfi' : '';
    el('bdCubuqAlt').textContent = r.adam + ' nəfər · xərc ' + pul(r.xerc) + ' · gəlir ' + pul(r.gelir);
    vez();
  }
  function yenileMr() {
    var d = cari.data, id = cari.event_id, v = d.mr.gorunus === 'odeyen' ? 'odeyen' : 'hamisi';
    el('bdMrMenyuQutu').hidden = d.mr.menyu === 'qarisiq';
    var q = el('bdMrQeyd'), bol = el('bdMrBolgu'), net = el('bdNetice');
    var cub = function (a, b, menfi) { el('bdCubuqQalan').textContent = a; el('bdCubuqQalan').className = menfi ? 'menfi' : ''; el('bdCubuqAlt').textContent = b; vez(); };
    if (!id) { q.innerHTML = '<p class="xeberdarliq">Yuxarıda görüşü seçin — müraciətlər həmin görüşdən gəlir.</p>'; bol.innerHTML = ''; net.innerHTML = ''; return cub('Görüşü seçin', 'Müraciətlərdən'); }
    if (!mrKes[id]) {
      q.innerHTML = '<p class="bd-ipucu">Müraciətlər yüklənir…</p>'; bol.innerHTML = ''; net.innerHTML = '';
      mrYukle(id).then(function () { if (cari && cari.event_id === id) yenile(); }).catch(function (x) { q.innerHTML = '<p class="xeberdarliq">Müraciətlər yüklənmədi. İnterneti yoxlayın.</p>'; console.error(x); });
      return cub('Yüklənir…', 'Müraciətlərdən');
    }
    var S = mrStat(id), G = S.gr, K = mrKes[id];
    var mSay = G.odenildi.m + G.tesdiq.m + G.yeni.m, nSay = G.odenildi.n + G.tesdiq.n + G.yeni.n;
    q.innerHTML = '<div class="bd-mr-qeyd"><b>' + mSay + ' müraciət · ' + nSay + ' nəfər</b>' +
      '<span>' + G.odenildi.n + ' nəfər ödəyib · ' + G.tesdiq.n + ' nəfər ödəniş gözləyir · ' + G.yeni.n + ' nəfər yeni (təsdiqlənməyib)</span>' +
      (G.el.n || S.pulsuzKart ? '<span>Əl ilə kartlar: ' + G.el.n + ' ödənişli' + (G.el.n ? ' (' + pul(G.el.pul) + ')' : '') + ' · ' + S.pulsuzKart + ' ödənişsiz' + (S.pulsuzQeyd.length ? ' — ' + e(S.pulsuzQeyd.join(', ')) : '') + '</span>' : '') +
      (S.qeydsiz ? '<span class="bd-mr-kohne">Ödənişi qeyd olunmamış ' + S.qeydsiz + ' köhnə kart hesaba düşmür.</span>' : '') +
      '<small>Yenilənib: ' + HS.hisseler(K.vaxt.toISOString()).saat + ' · <button type="button" class="bd-link" id="bdMrYenile">indi yenilə</button></small></div>';
    el('bdMrYenile').onclick = function () { delete mrKes[id]; yenile(); };
    // Bölgü: qiymətə və mənbəyə görə
    var qy = S.qiy[v], mn = S.menbe[v];
    var qKeys = Object.keys(qy).map(Number).sort(function (a, b) { return b - a; });
    bol.innerHTML = qKeys.length
      ? '<div class="bd-mr-bolgu"><span class="etiket">Qiymətə görə</span><span>' + qKeys.map(function (k) { return reqem(k) + ' AZN × ' + qy[k]; }).join(' · ') + '</span>' +
        '<span class="etiket">Haradan</span><span>' + Object.keys(mn).map(function (k) { return e(k) + ' — ' + mn[k]; }).join(' · ') + '</span></div>'
      : '<p class="bd-ipucu">' + (v === 'odeyen' ? 'Hələ ödəyən yoxdur.' : 'Hələ müraciət yoxdur.') + '</p>';

    var r = mrHesabla(d, id, v), h = '';
    var s = function (ad, val, cls) { h += '<div class="bd-n' + (cls ? ' ' + cls : '') + '"><span>' + ad + '</span><b>' + val + '</b></div>'; };
    if (d.mr.menyu === 'qarisiq') s('Yemək və içki (' + r.menyuSay + ' nəfər, əl ilə)', pul(r.yemek));
    else s('Yemək və içki (' + r.adam + ' × ' + (r.menyu ? reqem(eded(r.menyu.qiymet)) : '—') + ')', r.menyu ? pul(r.yemek) : 'menyu seçilməyib');
    if (r.servis) s('Servis haqqı (' + reqem(eded(d.servis_faiz)) + '%)', pul(r.servis));
    if (r.minFerq) s('Minimum məbləğə çatdırmaq üçün', pul(r.minFerq), 'xeber');
    if (r.diger) s('Digər xərclər', pul(r.diger));
    s('Ümumi xərc', pul(r.xerc), 'cem');
    r.gr.forEach(function (x) { s(x.ad + ' (' + x.n + ' nəfər)', pul(x.pul)); });
    if (r.pulsuz) s('Ödənişsiz (' + r.pulsuz + ' nəfər' + (r.pulsuzKart && r.pulsuzEl ? ': ' + r.pulsuzKart + ' kartla + ' + r.pulsuzEl + ' əlavə' : '') + ')', pul(0));
    if (r.sponsor) s('Sponsor dəstəyi', pul(r.sponsor));
    s('Ümumi gəlir', pul(r.gelir), 'cem');
    s(r.qalan >= 0 ? 'Qalan' : 'Çatışmayan', pul(r.qalan), 'esas' + (r.qalan < 0 ? ' menfi' : ''));
    if (d.mr.menyu === 'qarisiq' && r.menyuSay !== r.adam)
      h += '<p class="xeberdarliq">Menyularda ' + r.menyuSay + ' nəfər yazılıb, bu görünüşdə isə ' + r.adam + ' nəfər var (ödənişsizlər daxil). Menyu saylarını yoxlayın.</p>';
    if (v === 'hamisi' && (G.tesdiq.n || G.yeni.n))
      h += '<p class="bd-ipucu">Bu, hamı ödəsə olacaq nəticədir. İndiki vəziyyət üçün “Yalnız ödəyənlər”i seçin.</p>';
    net.innerHTML = h;
    if (el('bdMenyuCem')) el('bdMenyuCem').textContent = r.menyuSay + ' nəfər';
    cub((r.qalan >= 0 ? 'Qalan ' : 'Çatışmayan ') + pul(r.qalan), (v === 'odeyen' ? 'Yalnız ödəyənlər' : 'Hamısı ödəsə') + ' · ' + r.adam + ' nəfər · gəlir ' + pul(r.gelir), r.qalan < 0);
  }
  window.bdMrYenile = function () { mrKes = {}; if (cari && cari.data.rejim === 'mr') yenile(); else if (!cari && gorunus === 'hesablar') window.bdYukle(true); };
  function vez() {
    el('bdCubuqVez').textContent = deyisib ? 'Saxlanmayıb' : (cari.id ? 'Saxlanıb ✓' : '');
    el('bdCubuqVez').className = deyisib ? 'gozleyir' : '';
  }

  // Ən pis / ən yaxşı halın açılışı: kim neçə nəfər, nə qədər ödəyir, xərc nədən ibarətdir
  function hallarHtml(d, R, n) {
    var p = d.plan;
    var blok = function (bas, S) {
      var k = S.k, setir = function (ad, alt, v, cls) {
        return '<div class="bd-hal-s' + (cls ? ' ' + cls : '') + '"><span>' + ad + (alt ? '<small>' + alt + '</small>' : '') + '</span><b>' + v + '</b></div>';
      };
      var h = '<div class="bd-hal"><h4>' + bas + '<span>' + k.N + ' nəfər</span></h4>';
      h += '<p class="bd-hal-alt">Kim nə ödəyir</p>';
      h += setir(S.tamO + ' nəfər — tam haqq', S.tamO + ' × ' + pul(S.H), pul(S.tamO * S.H));
      if (k.M) h += setir(k.M + ' nəfər — yalnız menyu', k.M + ' × ' + pul(R.menyuOdenis), pul(k.M * R.menyuOdenis));
      if (k.E) h += setir(k.E + ' nəfər — endirimli (' + reqem(eded(p.end_faiz)) + '%)', k.E + ' × ' + pul(S.H * (1 - R.endF)), pul(k.E * S.H * (1 - R.endF)));
      if (R.P) h += setir(R.P + ' nəfər — ödənişsiz', '', pul(0));
      if (eded(d.sponsor)) h += setir('Sponsor dəstəyi', '', pul(eded(d.sponsor)));
      h += setir('Cəmi gəlir', k.N + ' nəfər', pul(S.gelir), 'cem');
      h += '<p class="bd-hal-alt">Xərc</p>';
      h += setir('Yemək', k.N + ' × ' + pul(R.qiy), pul(S.yem));
      if (S.servis) h += setir('Servis haqqı (' + reqem(eded(d.servis_faiz)) + '%)', '', pul(S.servis));
      if (S.minFerq) h += setir('Minimum məbləğə çatdırmaq', '', pul(S.minFerq));
      (d.xercler || []).forEach(function (x) {
        if (!eded(x.mebleg)) return;
        h += x.adambasi ? setir(e(x.ad || 'Xərc'), k.N + ' × ' + pul(eded(x.mebleg)), pul(eded(x.mebleg) * k.N)) : setir(e(x.ad || 'Xərc'), '', pul(eded(x.mebleg)));
      });
      h += setir('Cəmi xərc', '', pul(S.xerc), 'cem');
      h += setir(S.qalan >= 0 ? 'Qalan' : 'Çatışmayan', '', pul(S.qalan), 'qalan' + (S.qalan < 0 ? ' menfi' : ''));
      return h + '</div>';
    };
    return '<h3>Hesabın açılışı</h3><p class="bd-ipucu">' + pul(n.H) + ' iştirak haqqı ilə' + (R.oz ? ' (sizin yazdığınız)' : ' (tövsiyə)') + '.</p>' +
      blok('Ən pis hal', n.pisS) + blok('Ən yaxşı hal', n.yaxS);
  }

  function yenilePlan() {
    var d = cari.data, p = d.plan, R = planHesabla(d);
    el('bdPEndMebQutu').hidden = !(tam(p.end_min) || tam(p.end_max));
    gelenGoster();
    var k = el('bdNetice'), oz = el('bdOzNetice');
    if (!R.hazir) {
      k.innerHTML = '<p class="bos-qeyd">' + R.sebeb + '</p>'; oz.innerHTML = ''; el('bdHallar').innerHTML = '';
      el('bdCubuqQalan').textContent = R.sebeb; el('bdCubuqQalan').className = ''; el('bdCubuqAlt').textContent = 'Planlama';
      return vez();
    }
    var h = '';
    var s = function (ad, v, cls) { h += '<div class="bd-n' + (cls ? ' ' + cls : '') + '"><span>' + ad + '</span><b>' + v + '</b></div>'; };
    s('Menyu', e(R.menyuAd) + ' · ' + pul(R.qiy));
    s('Gələnlər', araliq(R.A) + ' nəfər');
    s('Ümumi xərc', R.xercMin === R.xercMax ? pul(R.xercMin) : pul(R.xercMin) + ' – ' + pul(R.xercMax));
    if (R.tamYox) h += '<p class="xeberdarliq">Ən az adam gələndə tam haqq ödəyən qalmır: yalnız menyu ödəyənlər, endirimlilər və ödənişsizlər birlikdə gələnlərdən çox olur. Aralıqları yoxlayın.</p>';
    if (R.tovsiye == null) {
      h += '<p class="xeberdarliq">Bu rəqəmlərlə heç bir iştirak haqqı xərci ödəmir. Adam sayını, endirimliləri və ya xərcləri yoxlayın.</p>';
    } else {
      var v0 = R.variantlar[0];
      h += '<div class="bd-tovsiye"><span>Tövsiyə olunan iştirak haqqı</span><b>' + pul(R.tovsiye) + '</b>' +
        '<p>Bu haqla ən pis halda belə ' + pul(v0.pis) + ' qalır.' + (R.eht ? ' Bu, ' + pul(v0.ehtMebleg) + ' ehtiyatı (xərcin ' + reqem(eded(p.ehtiyat)) + '%-i) qarşılayır.' : '') + '</p></div>';
      h += '<div class="bd-cedvel-qutu"><table class="bd-cedvel bd-variant"><thead><tr><th>İştirak haqqı</th><th>Ən pis halda qalır</th><th>Ən yaxşı halda qalır</th></tr></thead><tbody>' +
        R.variantlar.map(function (v, i) {
          return '<tr' + (i === 0 ? ' class="secili"' : '') + '><th>' + pul(v.H) + (i === 0 ? '<small>ən az təhlükəsiz</small>' : '') + '</th>' +
            '<td class="' + (v.pis < 0 ? 'menfi' : '') + '">' + isareli(v.pis) + '</td><td>' + isareli(v.yax) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    k.innerHTML = h;

    // 4-cü sətir: öz haqqınız
    if (R.oz) {
      var o = R.oz, cumle = o.pis < 0
        ? 'Bu haqla ən pis halda ' + pul(-o.pis) + ' çatışmır.'
        : o.ok ? 'Bu haqla ən pis halda belə ' + pul(o.pis) + ' qalır, ehtiyat da ödənir.'
        : 'Zərər yoxdur, amma ən pis halda ' + pul(o.pis) + ' qalır — ' + reqem(eded(p.ehtiyat)) + '% ehtiyatdan (' + pul(o.ehtMebleg) + ') azdır.';
      oz.innerHTML = '<div class="bd-n"><span>Ən pis halda qalır</span><b class="' + (o.pis < 0 ? 'menfi' : '') + '">' + isareli(o.pis) + '</b></div>' +
        '<div class="bd-n"><span>Ən yaxşı halda qalır</span><b class="' + (o.yax < 0 ? 'menfi' : '') + '">' + isareli(o.yax) + '</b></div>' +
        '<p class="' + (o.pis < 0 ? 'xeberdarliq' : 'bd-ipucu') + '">' + cumle + '</p>';
    } else oz.innerHTML = '<p class="bd-ipucu">Haqqı yazan kimi nəticə burada çıxır.</p>';

    var cub = R.oz || (R.tovsiye != null ? R.variantlar[0] : null);
    el('bdHallar').innerHTML = cub ? hallarHtml(d, R, cub) : '';
    if (cub) {
      el('bdCubuqQalan').textContent = (R.oz ? 'Sizin haqq ' : 'Tövsiyə ') + pul(cub.H);
      el('bdCubuqQalan').className = cub.pis < 0 ? 'menfi' : '';
      el('bdCubuqAlt').textContent = 'Ən pis halda ' + isareli(cub.pis) + ' · ən yaxşı halda ' + isareli(cub.yax);
    } else {
      el('bdCubuqQalan').textContent = 'Rəqəmləri yoxlayın'; el('bdCubuqQalan').className = 'menfi'; el('bdCubuqAlt').textContent = 'Planlama';
    }
    vez();
  }

  var gelenKes = {};
  function gelenGoster() {
    var p = el('bdGelen'), id = cari.event_id;
    if (!id || cari.data.rejim !== 'deqiq') { p.hidden = true; return; }
    var yaz = function (x) { p.hidden = false; p.textContent = 'Dəvətlər bölməsinə görə: ' + x.kart + ' kart, gəlib ' + x.gelen + ' nəfər.'; };
    if (gelenKes[id]) return yaz(gelenKes[id]);
    db.from('tickets').select('revoked,checked_in_at').eq('event_id', id).then(function (r) {
      if (r.error) return;
      var x = { kart: 0, gelen: 0 };
      (r.data || []).forEach(function (t) { if (t.revoked) return; x.kart++; if (t.checked_in_at) x.gelen++; });
      gelenKes[id] = x; if (cari && cari.event_id === id) yaz(x);
    });
  }

  function saxla() {
    var d = cari.data;
    if (!String(cari.ad || '').trim()) { bildir('Hesablamaya ad verin.'); el('bdAd').focus(); return; }
    if (!cari.mekan_id) { bildir('Məkanı seçin.'); el('bdMekan').focus(); return; }
    var qeyd = { ad: cari.ad.trim(), event_id: cari.event_id || null, mekan_id: cari.mekan_id, data: d };
    var b = el('bdSaxla'); b.disabled = true;
    var sorgu = cari.id ? qoruyaraq('budce_hesablar', qeyd, cari, 'hesablamanı') : db.from('budce_hesablar').insert(qeyd).select().single();
    sorgu.then(function (r) {
      b.disabled = false;
      if (r.legv) return;
      if (r.error) return xeta(r.error);
      var yeni = r.data, i = hesablar.findIndex(function (h) { return h.id === yeni.id; });
      if (i >= 0) hesablar[i] = yeni; else hesablar.unshift(yeni);
      var ilk = !cari.id;
      cari = JSON.parse(JSON.stringify(yeni)); cari.data = tamamla(cari.data);
      deyisib = false; bildir('Saxlanıldı.');
      if (ilk) redakteCiz(); else yenile();
    }, function (x) { b.disabled = false; xeta(x); });
  }

  function kopya() {
    var basla = function () {
      var qeyd = { ad: (cari.ad + ' (kopya)').slice(0, 120), event_id: cari.event_id || null, mekan_id: cari.mekan_id, data: cari.data };
      db.from('budce_hesablar').insert(qeyd).select().single().then(function (r) {
        if (r.error) return xeta(r.error);
        hesablar.unshift(r.data); bildir('Kopya yaradıldı. İndi kopyanı düzəldirsiniz.'); ac(r.data.id);
      }, xeta);
    };
    if (deyisib) tesdiq('Saxlanmamış dəyişiklik var', 'Kopya ekrandakı rəqəmlərlə yaradılacaq, bu hesablama isə dəyişməz qalacaq.', 'Kopyala').then(function (b) { if (b) basla(); });
    else basla();
  }

  function arxivle() {
    var yeni = !cari.arxiv;
    var et = function () {
      db.from('budce_hesablar').update({ arxiv: yeni }).eq('id', cari.id).select().single().then(function (r) {
        if (r.error) return xeta(r.error);
        var i = hesablar.findIndex(function (h) { return h.id === r.data.id; }); if (i >= 0) hesablar[i] = r.data;
        bildir(yeni ? 'Arxivə atıldı. “Arxivi göstər” ilə tapmaq olar.' : 'Arxivdən qaytarıldı.');
        cari = null; deyisib = false; ciz();
      }, xeta);
    };
    if (yeni) tesdiq('Arxivə ataq?', 'Hesablama silinmir, sadəcə siyahıdan gizlənir. “Arxivi göstər” ilə istənilən vaxt qaytarmaq olar.', 'Arxivə at').then(function (b) { if (b) et(); });
    else et();
  }

  function excel() {
    if (!window.XLSX) { HSalet('xlsx').then(excel, function () { bildir('Alət yüklənmədi. İnterneti yoxlayıb yenidən basın.'); }); return; }
    var d = cari.data, r = hesabla(d), m = mekan(cari.mekan_id), g = gorus(cari.event_id), q = d.qrup, rows = [];
    var s = function (a, b, c, t) { rows.push([a, b == null ? '' : b, c == null ? '' : c, t == null ? '' : t]); };
    s('Hesablama', cari.ad); s('Növ', d.rejim === 'plan' ? 'Planlama' : d.rejim === 'mr' ? 'Müraciətlərdən' : 'Dəqiq hesab'); s('Məkan', m ? m.ad : ''); s('Görüş', g ? gorusAdi(g) : 'hələ yoxdur'); s('');
    if (d.rejim === 'plan') {
      var R = planHesabla(d), p = d.plan;
      s('TƏXMİNİ RƏQƏMLƏR', 'Ən az', 'Ən çox');
      s('Menyu: ' + (R.menyuAd || '—'), '', '', yuvarla(R.qiy));
      if (R.hazir) {
        s('Gələcək adam sayı', R.A[0], R.A[1]); s('Yalnız menyu qiymətini ödəyənlər', R.M[0], R.M[1]); s('Endirimli', R.E[0], R.E[1]);
        s('Endirim (%)', '', '', eded(p.end_faiz)); s('Ödənişsiz', R.P); s('Ehtiyat (%)', eded(p.ehtiyat)); s('');
      }
      s('DİGƏR XƏRCLƏR', '', 'AZN'); d.xercler.forEach(function (x) { s(x.ad + (x.adambasi ? ' (adambaşı)' : ''), '', yuvarla(eded(x.mebleg))); });
      s('Servis haqqı (%)', '', eded(d.servis_faiz)); s('Minimum məbləğ', '', yuvarla(eded(d.min_mebleg))); s('Sponsor dəstəyi', '', yuvarla(eded(d.sponsor))); s('');
      if (R.hazir && R.tovsiye != null) {
        s('İŞTİRAK HAQQI', 'Ən pis halda qalır', 'Ən yaxşı halda qalır');
        R.variantlar.forEach(function (v, i) { s(reqem(v.H) + ' AZN' + (i === 0 ? ' (tövsiyə)' : ''), yuvarla(v.pis), yuvarla(v.yax)); });
        if (R.oz) s(reqem(R.oz.H) + ' AZN (seçilən)', yuvarla(R.oz.pis), yuvarla(R.oz.yax));
      } else s('Nəticə', R.hazir ? 'bu rəqəmlərlə hesablamaq olmur' : R.sebeb);
      if (d.qeyd) { s(''); s('Qeyd', d.qeyd); }
      var wb1 = XLSX.utils.book_new(), ws1 = XLSX.utils.aoa_to_sheet(rows);
      ws1['!cols'] = [{ wch: 40 }, { wch: 20 }, { wch: 20 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb1, ws1, 'Büdcə');
      XLSX.writeFile(wb1, 'HER-Society-budce-' + cari.ad.replace(/[^\wəöüğıçşƏÖÜĞIÇŞİ\- ]+/g, '').trim().replace(/\s+/g, '-') + '.xlsx');
      return;
    }
    if (d.rejim === 'mr') {
      s('MÜRACİƏTLƏRDƏN', 'Hamısı ödəsə', 'Yalnız ödəyənlər');
      var A = mrHesabla(d, cari.event_id, 'hamisi'), B = mrHesabla(d, cari.event_id, 'odeyen');
      if (A.yox) s('Müraciətlər yüklənməyib — hesablamanı açıb yenidən yükləyin');
      ['odenildi', 'el', 'tesdiq', 'yeni'].forEach(function (k) {
        var a = A.gr.filter(function (x) { return x.k === k; })[0], b = B.gr.filter(function (x) { return x.k === k; })[0];
        s(MR_AD[k] + ' — nəfər', a ? a.n : 0, b ? b.n : 0); s(MR_AD[k] + ' — AZN', yuvarla(a ? a.pul : 0), yuvarla(b ? b.pul : 0));
      });
      s('Ödənişsiz', A.pulsuz, B.pulsuz); s('Cəmi adam', A.adam, B.adam); s('');
      s('Menyu', d.mr.menyu === 'qarisiq' ? 'qarışıq (əl ilə)' : (A.menyu ? A.menyu.ad + ' (' + reqem(eded(A.menyu.qiymet)) + ')' : '—'));
      if (d.mr.menyu === 'qarisiq') d.menyular.forEach(function (x) { if (tam(x.say)) s('  ' + x.ad + ' (' + reqem(eded(x.qiymet)) + ')', tam(x.say)); });
      s('DİGƏR XƏRCLƏR'); d.xercler.forEach(function (x) { s(x.ad + (x.adambasi ? ' (adambaşı ' + reqem(eded(x.mebleg)) + ')' : ''), yuvarla(x.adambasi ? eded(x.mebleg) * A.adam : eded(x.mebleg)), yuvarla(x.adambasi ? eded(x.mebleg) * B.adam : eded(x.mebleg))); }); s('');
      s('NƏTİCƏ', 'Hamısı ödəsə', 'Yalnız ödəyənlər');
      s('Yemək və içki', yuvarla(A.yemek), yuvarla(B.yemek)); s('Servis haqqı', yuvarla(A.servis), yuvarla(B.servis));
      s('Minimum məbləğə çatdırma', yuvarla(A.minFerq), yuvarla(B.minFerq)); s('Digər xərclər', yuvarla(A.diger), yuvarla(B.diger));
      s('Ümumi xərc', yuvarla(A.xerc), yuvarla(B.xerc)); s('Sponsor dəstəyi', yuvarla(A.sponsor), yuvarla(B.sponsor));
      s('Ümumi gəlir', yuvarla(A.gelir), yuvarla(B.gelir)); s('Qalan (mənfi — çatışmayan)', yuvarla(A.qalan), yuvarla(B.qalan));
      if (d.qeyd) { s(''); s('Qeyd', d.qeyd); }
      var wb2 = XLSX.utils.book_new(), ws2 = XLSX.utils.aoa_to_sheet(rows);
      ws2['!cols'] = [{ wch: 40 }, { wch: 18 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb2, ws2, 'Büdcə');
      XLSX.writeFile(wb2, 'HER-Society-budce-' + cari.ad.replace(/[^\wəöüğıçşƏÖÜĞIÇŞİ\- ]+/g, '').trim().replace(/\s+/g, '-') + '.xlsx');
      return;
    }
    s('MENYULAR', 'Nəfər', 'AZN'); d.menyular.forEach(function (x) { if (tam(x.say)) s(x.ad + ' (' + reqem(eded(x.qiymet)) + ')', tam(x.say), yuvarla(tam(x.say) * eded(x.qiymet))); }); s('');
    s('KİM NƏ ÖDƏYİR', 'Nəfər', 'AZN');
    s('Tam iştirak haqqı (' + reqem(eded(d.haqq)) + ')', tam(q.tam), yuvarla(r.gelirTam));
    s('Yalnız menyu qiyməti (' + reqem(r.menyuQiymeti) + ')', tam(q.menyu), yuvarla(r.gelirMenyu));
    s('Endirimli, ' + reqem(eded(q.endirim_faiz)) + '% (' + reqem(r.endirimli) + ')', tam(q.endirim), yuvarla(r.gelirEndirim));
    s('Ödənişsiz', tam(q.pulsuz), 0); s('');
    s('DİGƏR XƏRCLƏR', '', 'AZN'); d.xercler.forEach(function (x) { s(x.ad + (x.adambasi ? ' (adambaşı ' + reqem(eded(x.mebleg)) + ')' : ''), '', yuvarla(x.adambasi ? eded(x.mebleg) * r.adam : eded(x.mebleg))); }); s('');
    s('NƏTİCƏ', '', 'AZN');
    s('Yemək və içki', '', yuvarla(r.yemek)); s('Servis haqqı (' + reqem(eded(d.servis_faiz)) + '%)', '', yuvarla(r.servis));
    s('Minimum məbləğə çatdırma', '', yuvarla(r.minFerq)); s('Digər xərclər', '', yuvarla(r.diger));
    s('Ümumi xərc', '', yuvarla(r.xerc)); s('Sponsor dəstəyi', '', yuvarla(r.sponsor)); s('Ümumi gəlir', '', yuvarla(r.gelir));
    s(r.qalan >= 0 ? 'Qalan' : 'Çatışmayan', '', yuvarla(r.qalan));
    if (d.qeyd) { s(''); s('Qeyd', d.qeyd); }
    var wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 44 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Büdcə');
    XLSX.writeFile(wb, 'HER-Society-budce-' + cari.ad.replace(/[^\wəöüğıçşƏÖÜĞIÇŞİ\- ]+/g, '').trim().replace(/\s+/g, '-') + '.xlsx');
  }

  el('bdGeri').addEventListener('click', function () {
    var get = function () { cari = null; deyisib = false; ciz(); window.scrollTo(0, 0); };
    if (deyisib) tesdiq('Saxlanmamış dəyişiklik var', 'Çıxsanız, son dəyişikliklər itəcək.', 'Saxlamadan çıx').then(function (b) { if (b) get(); });
    else get();
  });
  window.addEventListener('beforeunload', function (ev) { if (cari && deyisib) { ev.preventDefault(); ev.returnValue = ''; } });

  /* ---------- Menyular (məkanlara görə) ---------- */
  var acikMekan = {};
  function menyuSiyahi() {
    el('bdArxiv2').checked = arxivGoster;
    var an = mekanlar.filter(function (m) { return m.arxiv; }).length + menyular.filter(function (m) { return m.arxiv; }).length;
    el('bdArxivQutu2').hidden = !an; el('bdArxivSay2').textContent = an;
    var list = mekanlar.filter(function (m) { return arxivGoster || !m.arxiv; }), k = el('bdMekanlar');
    if (!list.length) { k.innerHTML = '<p class="bos-qeyd">Hələ məkan yoxdur. “+ Yeni məkan” basın, sonra onun menyularını əlavə edin.</p>'; return; }
    k.innerHTML = list.map(function (m) {
      var mm = mekanMenyulari(m.id, arxivGoster);
      var sert = [];
      if (eded(m.servis_faiz)) sert.push('servis ' + reqem(eded(m.servis_faiz)) + '%');
      if (eded(m.min_mebleg)) sert.push('minimum ' + pul(eded(m.min_mebleg)));
      return '<details class="ev-acilan' + (m.arxiv ? ' kecmis' : '') + '" data-mekan="' + m.id + '"' + (acikMekan[m.id] ? ' open' : '') + '>' +
        '<summary><span class="sol"><b>' + e(m.ad) + '</b><span style="font-size:16px;opacity:.85">' + mm.filter(function (x) { return !x.arxiv; }).length + ' menyu' + (sert.length ? ' · ' + e(sert.join(' · ')) : '') + (m.arxiv ? ' · arxivdə' : '') + '</span></span></summary>' +
        '<div class="ev-ic">' +
          (m.qeyd ? '<p class="bd-ipucu">' + e(m.qeyd) + '</p>' : '') +
          (mm.length ? mm.map(function (x) {
            return '<div class="bd-menyu-kat' + (x.arxiv ? ' arxiv' : '') + '"><div class="sol"><b>' + e(x.ad) + '</b>' + (x.terkib ? '<span>' + e(x.terkib) + '</span>' : '') + (x.arxiv ? '<span>arxivdə</span>' : '') + '</div>' +
              '<div class="sag"><b>' + pul(eded(x.qiymet)) + '</b><button type="button" class="bd-link" data-menyu-duz="' + x.id + '">Düzəlt</button></div></div>';
          }).join('') : '<p class="bos-qeyd">Bu məkanda hələ menyu yoxdur.</p>') +
          '<div class="duymeler" style="justify-content:flex-start;margin-top:6px">' +
            (m.arxiv ? '' : '<button class="duyme dolu kicik" type="button" data-menyu-yeni="' + m.id + '">+ Menyu əlavə et</button>') +
            '<button class="duyme kicik" type="button" data-mekan-duz="' + m.id + '">Məkanı düzəlt</button>' +
          '</div>' +
        '</div></details>';
    }).join('');
    k.querySelectorAll('details[data-mekan]').forEach(function (dt) { dt.addEventListener('toggle', function () { acikMekan[dt.getAttribute('data-mekan')] = dt.open; }); });
    k.querySelectorAll('[data-menyu-yeni]').forEach(function (b) { b.addEventListener('click', function () { menyuForm(null, b.getAttribute('data-menyu-yeni')); }); });
    k.querySelectorAll('[data-menyu-duz]').forEach(function (b) { b.addEventListener('click', function () { menyuForm(b.getAttribute('data-menyu-duz')); }); });
    k.querySelectorAll('[data-mekan-duz]').forEach(function (b) { b.addEventListener('click', function () { mekanForm(b.getAttribute('data-mekan-duz')); }); });
  }
  el('bdMekanYeni').addEventListener('click', function () { mekanForm(null); });

  function modal(basliq, html, duymeler) {
    el('bdmBasliq').textContent = basliq; el('bdmIc').innerHTML = html;
    var d = el('bdmDuymeler'); d.innerHTML = '';
    duymeler.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'duyme' + (x.cls ? ' ' + x.cls : ''); b.textContent = x.ad;
      b.addEventListener('click', x.f); d.appendChild(b);
    });
    el('bdModal').hidden = false;
    setTimeout(function () { var i = el('bdmIc').querySelector('input'); if (i && !i.value) i.focus(); }, 80);
  }
  function modalBagla() { el('bdModal').hidden = true; }
  // Silmək: yalnız heç bir hesablamada işlənməyibsə (bazada yoxlanılır)
  function sil(novu, id, ad) {
    var metn = novu === 'mekan'
      ? '“' + ad + '” və onun bütün menyuları birdəfəlik silinəcək. Bu məkan hər hansı hesablamada seçilibsə, silinməyəcək — onda arxivə atın.'
      : '“' + ad + '” birdəfəlik silinəcək. Hər hansı hesablamada bu menyudan yeyən varsa, silinməyəcək — onda arxivə atın.';
    modalBagla();
    tesdiq('Silək?', metn, 'Sil').then(function (b) {
      if (!b) return;
      db.rpc('budce_sil', { novu: novu, hedef: id }).then(function (r) {
        if (r.error) return xeta(r.error);
        if (r.data === 'istifade') { bildir(novu === 'mekan' ? 'Bu məkan hesablamada işlənib, silinmədi. Arxivə ata bilərsiniz.' : 'Bu menyu hesablamada işlənib, silinmədi. Arxivə ata bilərsiniz.'); return; }
        if (novu === 'mekan') { mekanlar = mekanlar.filter(function (x) { return x.id !== id; }); menyular = menyular.filter(function (x) { return x.mekan_id !== id; }); }
        else menyular = menyular.filter(function (x) { return x.id !== id; });
        bildir('Silindi.'); ciz();
      }, xeta);
    });
  }
  function modalXeta(m) { var x = el('bdmXeta'); x.hidden = !m; x.textContent = m || ''; }

  function mekanForm(id) {
    var m = id ? mekan(id) : { ad: '', servis_faiz: 0, min_mebleg: 0, qeyd: '' };
    var dyl = [{ ad: 'Saxla', cls: 'dolu', f: function () {
      var qeyd = { ad: el('bmAd').value.trim(), servis_faiz: Math.min(100, eded(el('bmServis').value)), min_mebleg: eded(el('bmMin').value), qeyd: el('bmQeyd').value.trim() || null };
      if (!qeyd.ad) return modalXeta('Məkanın adını yazın.');
      var s = id ? window.hsHisseliYaz({ cedvel: 'budce_mekanlar', id: id, evvel: m, yeni: qeyd, ne: 'məkanı', adlar: { ad: 'ad', servis_faiz: 'servis haqqı', min_mebleg: 'minimum məbləğ', qeyd: 'qeyd' } }) : db.from('budce_mekanlar').insert(qeyd).select().single();
      s.then(function (r) {
        if (r.legv) return;
        if (r.error) return modalXeta('Saxlamaq alınmadı. Yenidən cəhd edin.');
        var i = mekanlar.findIndex(function (x) { return x.id === r.data.id; }); if (i >= 0) mekanlar[i] = r.data; else mekanlar.push(r.data);
        mekanlar.sort(function (a, b) { return a.ad.localeCompare(b.ad, 'az'); });
        acikMekan[r.data.id] = true; modalBagla(); bildir('Saxlanıldı.'); ciz();
      }, function () { modalXeta('Saxlamaq alınmadı. İnterneti yoxlayın.'); });
    } }];
    if (id) dyl.push({ ad: m.arxiv ? 'Arxivdən qaytar' : 'Arxivə at', f: function () {
      var yeni = !m.arxiv;
      db.from('budce_mekanlar').update({ arxiv: yeni }).eq('id', id).select().single().then(function (r) {
        if (r.error) return modalXeta('Alınmadı. Yenidən cəhd edin.');
        var i = mekanlar.findIndex(function (x) { return x.id === id; }); mekanlar[i] = r.data;
        modalBagla(); bildir(yeni ? 'Məkan arxivə atıldı. Köhnə hesablamalar olduğu kimi qalır.' : 'Məkan qaytarıldı.'); ciz();
      });
    } });
    if (id) dyl.push({ ad: 'Sil', cls: 'tehlike', f: function () { sil('mekan', id, m.ad); } });
    dyl.push({ ad: 'Ləğv et', f: modalBagla });
    modal(id ? 'Məkanı düzəlt' : 'Yeni məkan',
      '<div class="sahe"><label for="bmAd">Məkanın adı</label><input id="bmAd" maxlength="120" placeholder="məs. Lalo Bar Lounge" value="' + e(m.ad) + '"></div>' +
      '<div class="sahe-cut"><div class="sahe"><label for="bmServis">Servis haqqı (%)</label><input id="bmServis" inputmode="decimal" placeholder="0" value="' + giris(eded(m.servis_faiz) || '') + '"></div>' +
      '<div class="sahe"><label for="bmMin">Minimum məbləğ (AZN)</label><input id="bmMin" inputmode="decimal" placeholder="0" value="' + giris(eded(m.min_mebleg) || '') + '"></div></div>' +
      '<p class="bd-ipucu">Servis menyu qiymətinə daxildirsə və ya minimum yoxdursa, boş saxlayın.</p>' +
      '<div class="sahe"><label for="bmQeyd">Qeyd (istəyə bağlı)</label><textarea id="bmQeyd" maxlength="1000" placeholder="məs. əlaqə: menecer Aysel, depozit 2 gün əvvəl">' + e(m.qeyd || '') + '</textarea></div>' +
      '<p class="xeta" id="bdmXeta" hidden></p>', dyl);
  }

  function menyuForm(id, mekanId) {
    var x = id ? menyular.filter(function (y) { return y.id === id; })[0] : { ad: '', qiymet: '', terkib: '', mekan_id: mekanId };
    var m = mekan(x.mekan_id);
    var dyl = [{ ad: 'Saxla', cls: 'dolu', f: function () {
      var qeyd = { ad: el('bnAd').value.trim(), qiymet: eded(el('bnQiymet').value), terkib: el('bnTerkib').value.trim() || null };
      if (!qeyd.ad) return modalXeta('Menyunun adını yazın.');
      if (!(qeyd.qiymet > 0)) return modalXeta('Bir nəfər üçün qiyməti yazın.');
      if (!id) qeyd.mekan_id = x.mekan_id;
      var s = id ? window.hsHisseliYaz({ cedvel: 'budce_menyular', id: id, evvel: x, yeni: qeyd, ne: 'menyunu', adlar: { ad: 'ad', qiymet: 'qiymət', terkib: 'nə daxildir' } }) : db.from('budce_menyular').insert(qeyd).select().single();
      s.then(function (r) {
        if (r.legv) return;
        if (r.error) return modalXeta('Saxlamaq alınmadı. Yenidən cəhd edin.');
        var i = menyular.findIndex(function (y) { return y.id === r.data.id; }); if (i >= 0) menyular[i] = r.data; else menyular.push(r.data);
        menyular.sort(adSira);
        acikMekan[r.data.mekan_id] = true; modalBagla(); bildir(id ? 'Saxlanıldı. Köhnə hesablamalardakı qiymət dəyişmir.' : 'Menyu əlavə olundu.'); ciz();
      }, function () { modalXeta('Saxlamaq alınmadı. İnterneti yoxlayın.'); });
    } }];
    if (id) dyl.push({ ad: x.arxiv ? 'Arxivdən qaytar' : 'Arxivə at', f: function () {
      var yeni = !x.arxiv;
      db.from('budce_menyular').update({ arxiv: yeni }).eq('id', id).select().single().then(function (r) {
        if (r.error) return modalXeta('Alınmadı. Yenidən cəhd edin.');
        var i = menyular.findIndex(function (y) { return y.id === id; }); menyular[i] = r.data;
        modalBagla(); bildir(yeni ? 'Menyu arxivə atıldı.' : 'Menyu qaytarıldı.'); ciz();
      });
    } });
    if (id) dyl.push({ ad: 'Sil', cls: 'tehlike', f: function () { sil('menyu', id, x.ad); } });
    dyl.push({ ad: 'Ləğv et', f: modalBagla });
    modal((id ? 'Menyunu düzəlt' : 'Yeni menyu') + (m ? ' · ' + m.ad : ''),
      '<div class="sahe"><label for="bnAd">Menyunun adı</label><input id="bnAd" maxlength="120" placeholder="məs. Kanape 2 / VIP" value="' + e(x.ad) + '"></div>' +
      '<div class="sahe"><label for="bnQiymet">Qiymət (AZN, bir nəfər)</label><input id="bnQiymet" inputmode="decimal" placeholder="0" value="' + giris(x.qiymet) + '"></div>' +
      '<div class="sahe"><label for="bnTerkib">Nə daxildir (istəyə bağlı)</label><textarea id="bnTerkib" maxlength="1000" placeholder="məs. 6 növ kanape, çay, desert">' + e(x.terkib || '') + '</textarea></div>' +
      (id ? '<p class="bd-ipucu">Qiyməti dəyişsəniz, köhnə hesablamalar öz qiyməti ilə qalır. Hesablamanı açanda yeni qiyməti götürmək təklif olunur.</p>' : '') +
      '<p class="xeta" id="bdmXeta" hidden></p>', dyl);
  }
})();
