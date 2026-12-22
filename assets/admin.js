// HER Society — admin panel
(function () {
  var HS = window.HS, db = HS.db, e = HS.esc;
  var el = function (id) { return document.getElementById(id); };
  var ALBOM_LINK = 'https://hersociety.az/albom';
  var ZIP_HISSE = 60;
  var EV_SAHELER = 'id,title,topic,guest_name,guest_title,starts_at,venue,venue_detail,card_note,map_url,album_open,feedback_open,published,door_active,time_tbd,price,capacity,seats_full,sayt_qayda,qiymet_goster,qeydiyyat,updated_at';

  var istifadeci = null, gorusler = [], sekiller = [], url = {}, secilen = new Set(), filtr = 'hamisi', redakte = null;

  /* ---------- Köməkçilər ---------- */
  var bTaymer;
  function bildir(m) {
    var b = el('bildiris'); b.textContent = m; b.hidden = false;
    clearTimeout(bTaymer); bTaymer = setTimeout(function () { b.hidden = true; }, 3500);
  }
  function tesdiq(basliq, metn, beli) {
    return new Promise(function (res) {
      el('tBasliq').textContent = basliq; el('tMetn').textContent = metn;
      el('tBeli').textContent = beli || 'Bəli';
      var m = el('tesdiq'); m.hidden = false;
      function bitir(v) { m.hidden = true; el('tBeli').onclick = el('tXeyr').onclick = null; res(v); }
      el('tBeli').onclick = function () { bitir(true); };
      el('tXeyr').onclick = function () { bitir(false); };
    });
  }
  function gozle(metn, i, n) {
    var m = el('gozle');
    if (metn === false) { m.hidden = true; return; }
    m.hidden = false; el('gzMetn').textContent = metn;
    el('gzBar').style.width = n ? Math.round(i / n * 100) + '%' : '0%';
    el('gzSay').textContent = n ? i + ' / ' + n : '';
  }
  function gorusAdi(g) {
    var t = HS.hisseler(g.starts_at);
    return t.gun + ' ' + t.ay + ' ' + t.il + ' · ' + g.title + (g.guest_name ? ' · ' + g.guest_name : '');
  }
  // Siyahılar üçün qısa ad: 21.11.2026 - Qonaq
  function qisaAd(g) {
    var t = HS.hisseler(g.starts_at), iki = function (n) { return (n < 10 ? '0' : '') + n; };
    var ay = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'].indexOf(t.ay) + 1;
    return iki(t.gun) + '.' + iki(ay) + '.' + t.il + ' - ' + (g.guest_name || g.title);
  }
  function xeta(err) { console.error(err); bildir('Xəta baş verdi. İnterneti yoxlayıb yenidən cəhd edin.'); }

  if (!db) { el('giris').hidden = false; el('gXeta').hidden = false; el('gXeta').textContent = 'Bağlantı qurulmayıb.'; return; }

  /* ---------- Giriş ---------- */
  function girisEkrani() { el('giris').hidden = false; el('girisForm').hidden = false; el('mfaForm').hidden = true; el('app').hidden = true; el('cixis').hidden = true; el('emeliyyat').hidden = true; }
  function yoxla(session) {
    if (!session) return girisEkrani();
    // İki addımlı yoxlama qurulubsa, əvvəlcə kodu soruş
    db.auth.mfa.getAuthenticatorAssuranceLevel().then(function (a) {
      var s = a.data || {};
      if (s.nextLevel === 'aal2' && s.currentLevel !== 'aal2') return mfaSorus();
      adminYoxla(session);
    });
  }
  function mfaSorus() {
    el('giris').hidden = false; el('girisForm').hidden = true; el('mfaForm').hidden = false; el('app').hidden = true;
    el('mfaKod').value = ''; el('mfaXeta').hidden = true; setTimeout(function () { el('mfaKod').focus(); }, 100);
  }
  el('mfaForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var kod = el('mfaKod').value.replace(/\D/g, '');
    if (kod.length !== 6) { el('mfaXeta').hidden = false; el('mfaXeta').textContent = '6 rəqəmli kodu yazın.'; return; }
    db.auth.mfa.listFactors().then(function (r) {
      var f = (r.data && r.data.totp || [])[0];
      if (!f) throw new Error('faktor yoxdur');
      return db.auth.mfa.challengeAndVerify({ factorId: f.id, code: kod });
    }).then(function (r) {
      if (r.error) { el('mfaXeta').hidden = false; el('mfaXeta').textContent = 'Kod düz deyil və ya vaxtı keçib. Tətbiqdəki yeni kodu yazın.'; el('mfaKod').value = ''; return; }
      el('mfaForm').hidden = true; el('girisForm').hidden = false;
      db.auth.getSession().then(function (s) { adminYoxla(s.data.session); });
    }).catch(function () { el('mfaXeta').hidden = false; el('mfaXeta').textContent = 'Xəta baş verdi. Yenidən cəhd edin.'; });
  });
  el('mfaLegv').addEventListener('click', function () { db.auth.signOut().then(function () { location.reload(); }); });

  function adminYoxla(session) {
    db.rpc('is_admin').then(function (r) {
      if (r.data !== true) {
        db.auth.signOut();
        girisEkrani(); el('gXeta').hidden = false; el('gXeta').textContent = 'Bu hesabın admin icazəsi yoxdur.';
        return;
      }
      istifadeci = session.user;
      el('giris').hidden = true; el('app').hidden = false; el('cixis').hidden = false;
      el('hEmail').textContent = istifadeci.email;
      basla();
    });
  }
  db.auth.getSession().then(function (r) { yoxla(r.data.session); });

  el('girisForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    el('gXeta').hidden = true;
    db.auth.signInWithPassword({ email: el('gEmail').value.trim().toLowerCase(), password: el('gSifre').value }).then(function (r) {
      if (r.error) { el('gXeta').hidden = false; el('gXeta').textContent = 'Email və ya şifrə yanlışdır.'; return; }
      yoxla(r.data.session);
    });
  });
  el('cixis').addEventListener('click', function () { db.auth.signOut().then(function () { location.reload(); }); });

  /* ---------- Tablar ---------- */
  function tab(ad) {
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === ad ? 'true' : 'false'); });
    document.querySelectorAll('[data-tabpanel]').forEach(function (p) { p.hidden = p.getAttribute('data-tabpanel') !== ad; });
    if (ad === 'albom') albomYukle(); else { secilen.clear(); emeliyyatPaneli(); }
    if (ad === 'hesab') adminler();
    if (ad === 'devetler') dvSiyahi();
    if (ad === 'statistika' && window.stYukle) window.stYukle();
    if (ad === 'budce' && window.bdYukle) window.bdYukle();
    if (ad === 'sirket' && window.skYukle) window.skYukle();
    if (ad === 'mesajlar' && window.msYukle) window.msYukle();
    if (ad === 'hesab' && window.ehYukle) window.ehYukle();
    try { sessionStorage.setItem('hs-tab', ad); } catch (x) {}
  }
  window.hsTab = tab;
  window.hsAdminler = function () { adminler(); };
  window.albomYenile = function () { albomYukle(); };
  document.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { tab(b.getAttribute('data-tab')); }); });

  function basla() {
    // Görüşlər və hesab məlumatı eyni anda soruşulur (açılış daha tez olsun)
    var hesab = menimHesab();
    gorusleriYukle().then(function () {
      var t = 'gorusler'; try { t = sessionStorage.getItem('hs-tab') || 'gorusler'; } catch (x) {}
      var evP = new URLSearchParams(location.search).get('ev');
      if (evP && /^[0-9a-f-]{36}$/.test(evP)) { t = 'devetler'; window.hsAcilacaqEv = evP; try { history.replaceState(null, '', location.pathname); } catch (x) {} }
      hesab.then(function (m) { tab(m && m.must_change ? 'hesab' : t); });
    });
  }

  /* ---------- Görüşlər ---------- */
  window.gorusleriYenile = function () { return gorusleriYukle(); };
  function gorusleriYukle() {
    return db.from('events').select(EV_SAHELER).is('deleted_at', null).order('starts_at', { ascending: false }).then(function (r) {
      if (r.error) return xeta(r.error);
      gorusler = r.data || [];
      gorusCiz(); gorusSecimi();
    });
  }
  function gorusCiz() {
    var indi = Date.now() - 6 * 3600e3;
    var acig = {};
    document.querySelectorAll('#gorusSiyahi details[open]').forEach(function (d) { acig[d.getAttribute('data-id')] = true; });
    el('gorusSiyahi').innerHTML = gorusler.map(function (g) {
      var t = HS.hisseler(g.starts_at), gelecek = new Date(g.starts_at).getTime() >= indi;
      // Nişanlar adın altında ayrıca sətirdədir; "Yerlər dolub" yalnız keçməmiş görüşdə görünür (qeyd özü dəyişmir)
      var nisan = (g.album_open ? '<span class="nisan yasil">Albom açıq</span>' : '') + (g.feedback_open ? '<span class="nisan yasil">Rəy açıq</span>' : '') +
        (!g.published ? '<span class="nisan">Gizli</span>' : '') + (g.seats_full && gelecek ? '<span class="nisan">Yerlər dolub</span>' : '');
      return '<details class="ev-acilan' + (gelecek ? '' : ' kecmis') + '" data-id="' + g.id + '"' + (acig[g.id] ? ' open' : '') + '>' +
        '<summary><span class="sol"><span class="tarix-et">' + t.gun + ' ' + t.ay + ' ' + t.il + (gelecek ? '' : ' · keçmiş') + '</span>' +
        '<b>' + e(g.guest_name || g.title) + '</b>' + (nisan ? '<span class="nisanlar">' + nisan + '</span>' : '') + '</span>' +
        '</summary><div class="ev-ic">' +
        '<p class="tarix-et">' + t.hefte + ' · ' + (g.time_tbd ? 'saat bəlli deyil' : t.saat) + '</p>' +
        '<h3>' + e(g.title) + (g.topic ? ' — <i>' + e(g.topic) + '</i>' : '') + '</h3>' +
        '<p>' + (g.guest_name ? 'Qonaq: ' + e(g.guest_name) + (g.guest_title ? ', ' + e(g.guest_title) : '') : 'Qonaq yazılmayıb') + '<br>' +
        e([g.venue, g.venue_detail].filter(Boolean).join(', ') || 'Məkan yazılmayıb') +
        (g.price != null || g.capacity != null ? '<br>' + [g.price != null ? 'Standart qiymət: ' + (+g.price) + ' AZN' + (window.HSqiymet && g.sayt_qayda && (g.sayt_qayda.tek || g.sayt_qayda.qrup) ? ' (saytda: ' + window.HSqiymet.xulase(+g.price, g.sayt_qayda) + ')' : '') : '', g.capacity != null ? 'Yer sayı: ' + g.capacity : ''].filter(Boolean).join(' · ') : '') + '</p>' +
        '<div class="duymeler">' +
        '<button class="duyme kicik ' + (g.album_open ? '' : 'dolu') + '" type="button" data-albom="' + g.id + '">' + (g.album_open ? 'Albomu bağla' : 'Albomu aç') + '</button>' +
        '<button class="duyme kicik ' + (g.feedback_open ? '' : 'dolu') + '" type="button" data-rey="' + g.id + '">' + (g.feedback_open ? 'Rəyi bağla' : 'Rəyi aç') + '</button>' +
        '<button class="duyme kicik" type="button" data-redakte="' + g.id + '">Düzəlt</button>' +
        '<button class="duyme kicik" type="button" data-sekiller="' + g.id + '">Şəkillər</button>' +
        '<button class="duyme kicik" type="button" data-video="' + g.id + '">Anons videosu</button>' +
        (gelecek ? '<button class="duyme kicik" type="button" data-xususi="' + g.id + '">Xüsusi link</button>' : '') +
        '<button class="duyme kicik tehlike" type="button" data-sil="' + g.id + '">Sil</button>' +
        '</div></div></details>';
    }).join('') || '<p class="bos-qeyd">Hələ görüş yoxdur.</p>';
  }

  el('gorusSiyahi').addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    var id = b.getAttribute('data-albom') || b.getAttribute('data-rey') || b.getAttribute('data-redakte') || b.getAttribute('data-sekiller') || b.getAttribute('data-video') || b.getAttribute('data-sil') || b.getAttribute('data-xususi');
    var g = gorusler.filter(function (x) { return x.id === id; })[0]; if (!g) return;
    if (b.hasAttribute('data-albom')) albomAcBagla(g);
    if (b.hasAttribute('data-rey')) reyAcBagla(g);
    if (b.hasAttribute('data-redakte')) formAc(g);
    if (b.hasAttribute('data-sekiller')) { el('aGorus').value = g.id; tab('albom'); }
    if (b.hasAttribute('data-video')) videoAc(g);
    if (b.hasAttribute('data-sil')) gorusSil(g);
    if (b.hasAttribute('data-xususi')) { if (window.HSxususiLinkler) window.HSxususiLinkler(g); else xususiLink(g); }
  });

  // Xüsusi link: görüş gizli olsa da, linki açan onu saytda görür və müraciət edə bilər
  function xususiLink(g) {
    var link = 'https://hersociety.az/?g=' + g.id;
    el('mrmBasliq').textContent = 'Xüsusi link';
    el('mrmIc').innerHTML = '<p>' + (g.published ? 'Bu görüş saytda hamıya görünür. Link onu birbaşa açır.' : '<b>Görüş gizlidir.</b> Saytı adi açanlar onu görmür — yalnız bu linki açanlar görür və müraciət edə bilir.') + '</p>' +
      '<p class="linkqutu" style="word-break:break-all">' + link + '</p>' +
      '<p style="font-size:16px;font-style:italic">Əvvəlcədən seçilmiş qrupa göndərmək və ya özünüz sınamaq üçün. Saytda kartın üstündə “Xüsusi dəvət” yazılır.</p>';
    el('mrmDuymeler').innerHTML = '<button class="duyme dolu" type="button" data-x="ac">Linki aç</button><button class="duyme" type="button" data-x="paylas">Göndər / kopyala</button><button class="duyme" type="button" data-x="bagla">Bağla</button>';
    el('mrModal').hidden = false;
    el('mrmDuymeler').onclick = function (x) {
      var t = x.target.closest('[data-x]'); if (!t) return;
      var a = t.getAttribute('data-x');
      if (a === 'ac') { var w = window.open(link, '_blank'); if (!w) location.href = link; }
      if (a === 'paylas') {
        if (navigator.share) navigator.share({ title: g.title, url: link }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { bildir('Link kopyalandı.'); });
        return;
      }
      el('mrModal').hidden = true;
    };
  }

  function albomAcBagla(g) {
    var ac = !g.album_open;
    var mesaj = ac ? 'Qonaqlar hersociety.az/albom linki ilə bu görüşə şəkil yükləyə biləcək. Başqa açıq albom varsa, o bağlanacaq.' : 'Albom bağlananda qonaqlar daha şəkil yükləyə bilməyəcək. Yüklənmiş şəkillər qalır.';
    tesdiq(ac ? 'Albom açılsın?' : 'Albom bağlansın?', mesaj, ac ? 'Albomu aç' : 'Albomu bağla').then(function (ok) {
      if (!ok) return;
      // Bir əməliyyat: bazada köhnə açıq albom bağlanır və bu açılır (eyni anda iki açıq albom ola bilməz)
      db.rpc('albom_ac', { ev: g.id, ac: ac }).then(function (r) {
        if (r.error) throw r.error;
        var m = { acildi: 'Albom açıldı.', baglandi: 'Albom bağlandı.', gizli: 'Gizli görüşün albomu açıla bilməz. Əvvəlcə görüşü saytda göstərin.', silinib: 'Silinmiş görüşün albomu açıla bilməz.', tapilmadi: 'Görüş tapılmadı. Səhifəni yeniləyin.' };
        bildir(m[r.data] || 'Albom yeniləndi.');
        gorusleriYukle();
      }).catch(xeta);
    });
  }

  function reyAcBagla(g) {
    var ac = !g.feedback_open;
    var mesaj = ac ? 'Albom QR-ı ilə gələn qonaqlar albom səhifəsində "Görüş necə keçdi?" sorğusunu görəcək və bu görüşə rəy yaza biləcək. Başqa açıq rəy varsa, o bağlanacaq.' : 'Rəy bağlananda qonaqlar daha rəy yaza bilməyəcək. Yazılmış rəylər qalır.';
    tesdiq(ac ? 'Rəy açılsın?' : 'Rəy bağlansın?', mesaj, ac ? 'Rəyi aç' : 'Rəyi bağla').then(function (ok) {
      if (!ok) return;
      db.rpc('rey_ac', { ev: g.id, ac: ac }).then(function (r) {
        if (r.error) throw r.error;
        var m = { acildi: 'Rəy açıldı.', baglandi: 'Rəy bağlandı.', gizli: 'Gizli görüşə rəy açıla bilməz. Əvvəlcə görüşü saytda göstərin.', silinib: 'Silinmiş görüşə rəy açıla bilməz.', tapilmadi: 'Görüş tapılmadı. Səhifəni yeniləyin.' };
        bildir(m[r.data] || 'Rəy yeniləndi.');
        gorusleriYukle();
      }).catch(xeta);
    });
  }

  function gorusSil(g) {
    db.from('photos').select('id', { count: 'exact', head: true }).eq('event_id', g.id).then(function (r) {
      if (r.count > 0) { bildir('Bu görüşün ' + r.count + ' şəkli var. Əvvəlcə Albom bölməsində şəkilləri silin.'); return; }
      tesdiq('Görüş silinsin?', gorusAdi(g) + ' saytdan və siyahıdan götürüləcək. 30 gün ərzində Hesab → Ehtiyat nüsxələri bölməsindən geri qaytarmaq olar.', 'Sil').then(function (ok) {
        if (!ok) return;
        db.from('events').update({ deleted_at: new Date().toISOString(), album_open: false, feedback_open: false }).eq('id', g.id).then(function (r2) {
          if (r2.error) return xeta(r2.error);
          bildir('Görüş silindi. 30 gün ərzində geri qaytarmaq olar.'); gorusleriYukle();
        });
      });
    });
  }

  function formAc(g) {
    redakte = g || null;
    el('formBasliq').textContent = g ? 'Görüşü düzəlt' : 'Yeni görüş';
    var t = g ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(g.starts_at)) : '';
    el('fTitle').value = g ? g.title : 'Çay Süfrəsi';
    el('fTopic').value = g ? (g.topic || '') : '';
    el('fGuest').value = g ? (g.guest_name || '') : '';
    el('fGuestTitle').value = g ? (g.guest_title || '') : '';
    el('fDate').value = t;
    el('fTime').value = g ? (g.time_tbd ? '' : HS.hisseler(g.starts_at).saat) : '13:00';
    el('fSaatYox').checked = !!(g && g.time_tbd); el('fTime').disabled = el('fSaatYox').checked;
    el('fVenue').value = g ? (g.venue || '') : '';
    el('fVenueDetail').value = g ? (g.venue_detail || '') : '';
    el('fCardNote').value = g ? (g.card_note || '') : '';
    el('fMap').value = g ? (g.map_url || '') : '';
    mapSon = el('fMap').value; el('fMapQeyd').hidden = true;
    el('fPublished').checked = g ? g.published : true;
    el('fPrice').value = g && g.price != null ? +g.price : '';
    el('fCapacity').value = g && g.capacity != null ? g.capacity : '';
    el('fSeatsFull').checked = !!(g && g.seats_full);
    (g && g.qeydiyyat === 'instagram' ? el('fQeydInsta') : el('fQeydForm')).checked = true;
    // Saytda qiymət qaydası (endirim faizi)
    el('fQiymetGoster').checked = !!(g && g.qiymet_goster);
    if (window.HSqiymet) {
      formQayda = window.HSqiymet.redaktor(el('fQayda'), { standart: function () { return reqemAl(el('fPrice').value); }, qayda: g ? g.sayt_qayda : null });
      qaydaXulase();
    }
    el('fXeta').hidden = true;
    el('gorusForm').hidden = false;
    el('gorusForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  var formQayda = null;
  function reqemAl(v) { v = String(v || '').replace(',', '.').trim(); return v === '' ? null : parseFloat(v); }
  function qaydaXulase() {
    if (!formQayda) return;
    el('fQaydaXulase').textContent = '· ' + window.HSqiymet.xulase(reqemAl(el('fPrice').value), formQayda.oxu()) + (el('fQiymetGoster').checked ? ' · saytda görünür' : '');
  }
  el('fPrice').addEventListener('input', function () { if (formQayda) formQayda.yenile(); qaydaXulase(); });
  el('fQayda').addEventListener('input', qaydaXulase);
  el('fQayda').addEventListener('change', qaydaXulase);
  el('fQiymetGoster').addEventListener('change', qaydaXulase);
  // Google Maps linkindən ad və ünvanı doldur
  var mapSon = '';
  function mapOxu() {
    var u = (el('fMap').value.match(/https:\/\/\S+/) || [''])[0];
    var q = el('fMapQeyd');
    if (!u || (u === mapSon && el('fVenueDetail').value.trim())) return;
    mapSon = u; q.hidden = false; q.textContent = 'Ünvan axtarılır…';
    db.functions.invoke('xerite', { body: { url: u } }).then(function (r) {
      var d = r.data || {};
      if (r.error || d.error) { q.textContent = 'Ünvanı avtomatik tapa bilmədik. Link işləyəcək, ünvanı istəsəniz özünüz yazın.'; return; }
      if (d.ad && !el('fVenue').value.trim()) el('fVenue').value = d.ad;
      if (d.unvan) el('fVenueDetail').value = d.unvan;
      q.textContent = d.unvan ? 'Ünvan linkdən götürüldü. Lazım olsa düzəldin.' : 'Link qəbul olundu. Ünvan tapılmadı — istəsəniz özünüz yazın.';
    }).catch(function () { q.textContent = 'Ünvanı avtomatik tapa bilmədik. Link işləyəcək.'; });
  }
  el('fMap').addEventListener('change', mapOxu);
  el('fMap').addEventListener('paste', function () { setTimeout(mapOxu, 50); });
  el('fSaatYox').addEventListener('change', function () { el('fTime').disabled = el('fSaatYox').checked; if (!el('fSaatYox').checked && !el('fTime').value) el('fTime').value = '13:00'; });
  el('yeniGorus').addEventListener('click', function () { formAc(null); });
  el('formLegv').addEventListener('click', function () { el('gorusForm').hidden = true; });
  /* ---------- Görüş önizləməsi (saxlamadan) ---------- */
  function formMelumati() {
    var d = el('fDate').value || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baku' }).format(new Date()), yox = el('fSaatYox').checked || !el('fTime').value, s = yox ? '12:00' : el('fTime').value;
    return {
      time_tbd: yox,
      title: el('fTitle').value.trim() || 'Çay Süfrəsi', topic: el('fTopic').value.trim() || null,
      guest_name: el('fGuest').value.trim() || null, guest_title: el('fGuestTitle').value.trim() || null,
      starts_at: d + 'T' + s + ':00+04:00', venue: el('fVenue').value.trim() || null,
      venue_detail: el('fVenueDetail').value.trim() || null, card_note: el('fCardNote').value.trim() || null
    };
  }
  function goNov(n) {
    document.querySelectorAll('[data-go]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-go') === n ? 'true' : 'false'); });
    el('goKart').hidden = n !== 'kart'; el('goSayt').hidden = n !== 'sayt'; el('goVideo').hidden = n !== 'video';
    if (goDayan) { goDayan(); goDayan = null; }
    if (n === 'video') goDayan = HS.videoOynat(el('goVideoCanvas'), formMelumati());
  }
  var goDayan = null;
  document.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { goNov(b.getAttribute('data-go')); }); });
  el('formOnizle').addEventListener('click', function () {
    var g = formMelumati(), t = HS.hisseler(g.starts_at);
    el('fXeta').hidden = true;
    el('gOnizle').hidden = false; goNov('kart');
    el('goKartSekil').removeAttribute('src'); el('goKartQeyd').textContent = 'Kart hazırlanır…';
    HS.kartCiz(g, { name: 'Aynur xanım', num: 1, code: 'AB12CD', secret: 'onizleme-nümunə-000000000' }, '../').then(function (c) {
      el('goKartSekil').src = c.toDataURL('image/jpeg', 0.85);
      el('goKartQeyd').textContent = 'Nümunə: Aynur xanım, № 01. Kod və QR hər qonaq üçün ayrı olur.';
    }).catch(function (x) { console.error(x); el('goKartQeyd').textContent = 'Kart önizləməsi alınmadı.'; });
    el('goSayt').innerHTML = '<div class="devet"><div class="devet-ic">' +
      '<p class="etiket" lang="en">HER Society presents</p><h3>' + e(g.title) + '</h3>' +
      (g.topic ? '<p class="movzu">' + e(g.topic) + '</p>' : '') +
      (g.guest_name ? '<div class="ayirici" aria-hidden="true"><i></i>✦<i></i></div><p class="etiket">Qonağımız</p><p class="qonaq-ad">' + e(g.guest_name) + '</p>' +
        (g.guest_title ? '<p class="qeyd-italik">' + e(g.guest_title) + '</p>' : '') : '') +
      '<div class="melumat"><div><span class="etiket">Tarix</span><span>' + t.gun + ' ' + t.ay + ', ' + t.hefte + '</span></div>' +
      '<div><span class="etiket">Saat</span><span>' + (g.time_tbd ? HS.SAAT_YOX : t.saat) + '</span></div>' +
      '<div><span class="etiket">Məkan</span><span>' + e([g.venue, g.venue_detail].filter(Boolean).join(', ')) + '</span></div></div>' +
      '<p class="qeyd-italik" style="margin-top:18px"><span class="setir">Yerlər məhduddur.</span><span class="setir">Yerinizi ayırmaq üçün bizə yazın.</span></p>' +
      '<span class="duyme dolu">Bizə yazın</span></div></div>' +
      '<p style="font-size:15px;font-style:italic;text-align:center;padding:10px 8px 4px">Ana səhifədə “Növbəti görüş” belə görünəcək (geri sayım saytda əlavə olunur).</p>';
  });
  el('goBagla').addEventListener('click', function () { el('gOnizle').hidden = true; if (goDayan) { goDayan(); goDayan = null; } });

  /* ---------- Anons videosu ---------- */
  var vGorus = null, vDayan = null, vFayl = null, vUrl = null;
  function videoTemizle() {
    if (vDayan) { vDayan(); vDayan = null; }
    if (vUrl) { URL.revokeObjectURL(vUrl); vUrl = null; }
    el('vVideo').pause(); el('vVideo').removeAttribute('src'); el('vVideo').hidden = true; vFayl = null;
  }
  function videoAc(g) {
    vGorus = g; videoTemizle();
    var t = HS.hisseler(g.starts_at);
    el('vAlt').textContent = t.gun + ' ' + t.ay + ' · ' + (g.guest_name || g.title) + '. Aşağıda canlı önizləmədir. Bəyənsəniz, "Videonu hazırla" basın.';
    el('vCanvas').hidden = false; el('vIrelileme').hidden = true; el('vXeta').hidden = true;
    el('vHazirla').hidden = false; el('vHazirla').disabled = false; el('vPaylas').hidden = true; el('vYukle').hidden = true;
    el('vModal').hidden = false;
    vDayan = HS.videoOynat(el('vCanvas'), Object.assign({}, g));
  }
  el('vHazirla').addEventListener('click', function () {
    if (!vGorus) return;
    if (vDayan) { vDayan(); vDayan = null; }
    el('vHazirla').disabled = true; el('vXeta').hidden = true; el('vIrelileme').hidden = false; el('vBar').style.width = '0%'; el('vFaiz').textContent = 'Hazırlanır… 0%';
    HS.videoYarat(Object.assign({}, vGorus), function (p) { el('vBar').style.width = Math.round(p * 100) + '%'; el('vFaiz').textContent = 'Hazırlanır… ' + Math.round(p * 100) + '%'; })
      .then(function (blob) {
        var t = HS.hisseler(vGorus.starts_at), ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
        var ad = 'HER-Society-anons-' + t.gun + '-' + t.ay + '-' + t.il + '.' + ext;
        vFayl = new File([blob], ad, { type: blob.type });
        vUrl = URL.createObjectURL(blob);
        el('vCanvas').hidden = true; el('vIrelileme').hidden = true; el('vHazirla').hidden = true;
        var v = el('vVideo'); v.src = vUrl; v.hidden = false; v.muted = true; v.play().catch(function () {});
        el('vYukle').href = vUrl; el('vYukle').download = ad; el('vYukle').hidden = false;
        el('vPaylas').hidden = false;
        if (ext !== 'mp4') { el('vXeta').hidden = false; el('vXeta').textContent = 'Bu brauzer MP4 yarada bilmədi. iPhone-da Safari ilə açıb yenidən hazırlayın.'; }
      })
      .catch(function (x) {
        console.error(x); el('vIrelileme').hidden = true; el('vHazirla').disabled = false;
        el('vXeta').hidden = false; el('vXeta').textContent = 'Video hazırlanmadı. Səhifəni yeniləyib yenidən cəhd edin.';
      });
  });
  el('vPaylas').addEventListener('click', function () {
    if (!vFayl) return;
    var d = { files: [vFayl], title: 'HER Society · Anons' };
    if (navigator.canShare && navigator.canShare(d)) navigator.share(d).catch(function () {});
    else el('vYukle').click();
  });
  el('vBagla').addEventListener('click', function () { videoTemizle(); el('vModal').hidden = true; });
  el('gorusForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var d = el('fDate').value, yox = el('fSaatYox').checked || !el('fTime').value, s = yox ? '12:00' : el('fTime').value;
    if (!d) { el('fXeta').hidden = false; el('fXeta').textContent = 'Tarixi seçin.'; return; }
    var melumat = {
      title: el('fTitle').value.trim() || 'Çay Süfrəsi',
      topic: el('fTopic').value.trim() || null,
      guest_name: el('fGuest').value.trim() || null,
      guest_title: el('fGuestTitle').value.trim() || null,
      starts_at: d + 'T' + s + ':00+04:00',
      time_tbd: yox,
      venue: el('fVenue').value.trim() || null,
      venue_detail: el('fVenueDetail').value.trim() || null,
      card_note: el('fCardNote').value.trim() || null,
      map_url: (function (u) { u = u.trim(); var m = u.match(/https:\/\/\S+/); return m ? m[0] : null; })(el('fMap').value),
      published: el('fPublished').checked,
      price: el('fPrice').value === '' ? null : Math.max(0, Math.round(parseFloat(el('fPrice').value.replace(',', '.')) * 100) / 100),
      capacity: el('fCapacity').value === '' ? null : Math.min(1000, Math.max(1, parseInt(el('fCapacity').value, 10))),
      seats_full: el('fSeatsFull').checked,
      qiymet_goster: el('fQiymetGoster').checked,
      qeydiyyat: el('fQeydInsta').checked ? 'instagram' : 'form'
    };
    if (formQayda) melumat.sayt_qayda = formQayda.oxu();
    if (melumat.price !== null && isNaN(melumat.price)) { el('fXeta').hidden = false; el('fXeta').textContent = 'Qiyməti rəqəmlə yazın.'; return; }
    if (melumat.capacity !== null && isNaN(melumat.capacity)) { el('fXeta').hidden = false; el('fXeta').textContent = 'Yer sayını rəqəmlə yazın.'; return; }
    // Yalnız dəyişən sahələr yazılır; başqa admin eyni sahəni dəyişibsə, soruşulur (admin-canli.js)
    var sorgu = !redakte ? db.from('events').insert(melumat) : !window.hsHisseliYaz ? db.from('events').update(melumat).eq('id', redakte.id) : window.hsHisseliYaz({
      cedvel: 'events', id: redakte.id, evvel: redakte, yeni: melumat, ne: 'görüşü', secim: 'id',
      adlar: { title: 'görüşün adı', topic: 'mövzu', guest_name: 'qonaq', guest_title: 'qonağın titulu', starts_at: 'tarix/saat', time_tbd: 'saat bəlli deyil', venue: 'məkan', venue_detail: 'məkanın alt sətri', card_note: 'kartdakı cümlə', map_url: 'xəritə linki', published: 'saytda göstər', price: 'standart qiymət', capacity: 'yer sayı', seats_full: 'yerlər dolub', sayt_qayda: 'saytdakı endirim', qiymet_goster: 'qiyməti saytda göstər', qeydiyyat: 'qeydiyyat üsulu' }
    });
    sorgu.then(function (r) {
      if (r.legv) { el('fXeta').hidden = false; el('fXeta').textContent = 'Saxlanmadı. Formanı bağlayıb yenidən açsanız, digər adminin versiyasını görəcəksiniz.'; return; }
      if (r.error) { el('fXeta').hidden = false; el('fXeta').textContent = 'Saxlanmadı. Yenidən cəhd edin.'; console.error(r.error); return; }
      el('gorusForm').hidden = true;
      bildir(redakte ? 'Dəyişikliklər saxlandı. Saytda artıq görünür.' : 'Yeni görüş əlavə olundu. Saytda artıq görünür.');
      gorusleriYukle();
    });
  });

  /* ---------- Albom ---------- */
  function gorusSecimi() {
    var sec = el('aGorus'), evvel = sec.value;
    sec.innerHTML = gorusler.map(function (g) { return '<option value="' + g.id + '">' + e(qisaAd(g)) + (g.album_open ? ' (açıq)' : '') + '</option>'; }).join('');
    var acik = gorusler.filter(function (g) { return g.album_open; })[0];
    sec.value = evvel && gorusler.some(function (g) { return g.id === evvel; }) ? evvel : (acik ? acik.id : (gorusler[0] ? gorusler[0].id : ''));
  }
  el('aGorus').addEventListener('change', function () { secilen.clear(); albomYukle(); });

  function albomYukle() {
    if (!albomYukle.d) { albomYukle.d = 1; driveYoxla().then(function () { if (sekiller.length) albomCiz(); }); }
    var id = el('aGorus').value; if (!id) { el('aGrid').innerHTML = ''; el('aBos').hidden = false; return; }
    db.from('photos').select('*').eq('event_id', id).order('created_at', { ascending: false }).then(function (r) {
      if (r.error) return xeta(r.error);
      sekiller = r.data || [];
      var yollar = sekiller.map(function (s) { return s.thumb_path; }).filter(function (p) { return p && !url[p]; });
      var p = yollar.length ? db.storage.from('albom').createSignedUrls(yollar, 3600 * 6) : Promise.resolve({ data: [] });
      return p.then(function (r2) {
        (r2.data || []).forEach(function (x) { if (x.signedUrl) url[x.path] = x.signedUrl; });
        albomCiz();
      });
    }).catch(xeta);
    kohneXeberdarliq();
  }

  function kohneXeberdarliq() {
    var hedd = new Date(Date.now() - 30 * 864e5).toISOString();
    db.from('photos').select('id', { count: 'exact', head: true }).is('downloaded_at', null).is('drive_id', null).eq('on_site', false).lt('created_at', hedd).then(function (r) {
      el('aXeberdarliq').innerHTML = r.count > 0 ? '<p class="xeberdarliq">' + r.count + ' şəkil 30 gündən çoxdur ki, endirilməyib. Yer dolmasın deyə onları endirib silin.</p>' : '';
    });
  }

  // Şəklin vəziyyəti — bazadakı public.veziyyet(photos) ilə eyni qayda (supabase/canli/05_veziyyetler.sql)
  // icaze_gozleyir → hazir → drive / endirilib → saytda
  function veziyyet(s) {
    if (!s.consent) return 'icaze_gozleyir';
    if (s.on_site) return 'saytda';
    if (s.drive_id) return 'drive';
    if (s.downloaded_at) return 'endirilib';
    return 'hazir';
  }

  function gorunenler() {
    return sekiller.filter(function (s) {
      if (filtr === 'icazesiz') return veziyyet(s) === 'icaze_gozleyir';
      if (filtr === 'gizli') return !s.on_site;
      if (filtr === 'saytda') return s.on_site;
      if (filtr === 'endirilmeyib') return !s.downloaded_at;
      return true;
    });
  }

  // Şəkil təhlükəsiz saxlanılıbmı (Drive-a köçüb və ya endirilib) və saytda deyil
  function saxlanib(s) { return (s.drive_id || s.downloaded_at) && !s.on_site; }
  var driveQosulub = false;
  function driveYoxla() { return db.rpc('google_veziyyet').then(function (r) { driveQosulub = !!(r.data && r.data.qosulub); }).catch(function () {}); }
  el('driveKocur').addEventListener('click', function () {
    var b = el('driveKocur'); b.disabled = true;
    (function addim() {
      b.textContent = 'Köçürülür…';
      db.functions.invoke('drive', { body: { action: 'sekiller' } }).then(function (r) {
        var d = r.data || {};
        if (d.error || d.xeta) { b.disabled = false; bildir('Bəzi şəkillər köçmədi. Bir az sonra yenidən cəhd edin.'); albomYukle(); return; }
        if (d.qalan > 0 && d.kocdu > 0) { b.textContent = 'Köçürülür… (' + d.qalan + ' qalıb)'; return addim(); }
        b.disabled = false; albomYukle();
        bildir(d.kocdu > 0 || d.qalan === 0 ? 'Şəkillər Google Drive-a köçürüldü.' : 'Şəkillər köçmədi. Bir az sonra yenidən cəhd edin.');
      }).catch(function () { b.disabled = false; bildir('Şəkillər köçmədi. Bir az sonra yenidən cəhd edin.'); albomYukle(); });
    })();
  });

  function albomCiz() {
    var saytda = sekiller.filter(function (s) { return s.on_site; }).length;
    var endirilib = sekiller.filter(function (s) { return s.downloaded_at; }).length;
    var driveda = sekiller.filter(function (s) { return s.drive_id; }).length;
    var gozleyir = sekiller.filter(function (s) { return s.consent && !s.drive_id; }).length;
    var hecm = sekiller.reduce(function (a, s) { return a + (s.size_bytes || 0); }, 0);
    el('aSay').innerHTML = '<span><b>' + sekiller.length + '</b>şəkil</span><span><b>' + saytda + '</b>saytda</span>' + (driveQosulub ? '<span><b>' + driveda + '</b>Drive-da</span>' : '<span><b>' + endirilib + '</b>endirilib</span>') + (hecm ? '<span><b>' + HS.mb(hecm) + '</b>yer</span>' : '');
    el('driveKocur').hidden = !(driveQosulub && gozleyir); el('driveKocur').textContent = 'Drive-a köçür (' + gozleyir + ')';
    var silinecek = sekiller.filter(saxlanib).length;
    el('endirilenleriSil').textContent = (driveQosulub ? 'Drive-dakıları buradan sil' : 'Endirilənləri sil') + (silinecek ? ' (' + silinecek + ')' : '');
    el('endirilenleriSil').disabled = !silinecek;
    var list = gorunenler();
    el('aBos').hidden = list.length > 0;
    el('aBos').textContent = sekiller.length ? 'Bu süzgəcdə şəkil yoxdur.' : 'Bu görüş üçün hələ şəkil yoxdur.';
    el('aGrid').innerHTML = list.map(function (s) {
      var sec = secilen.has(s.id);
      return '<div style="position:relative"><button type="button" class="adm-sekil" data-sec="' + s.id + '" aria-pressed="' + sec + '" aria-label="Şəkil seç">' +
        '<img loading="lazy" src="' + (url[s.thumb_path] || '') + '" alt="">' +
        '<span class="isare" aria-hidden="true">' + (sec ? '✓' : '') + '</span>' +
        '<span class="etiketler">' + (s.on_site ? '<span>Saytda</span>' : '') + (s.drive_id ? '<span>Drive</span>' : s.downloaded_at ? '<span>↓</span>' : '') + (veziyyet(s) === 'icaze_gozleyir' ? '<span>İcazəsiz</span>' : '') + '</span>' +
        (s.uploader ? '<span class="yukleyen">' + e(s.uploader) + '</span>' : '') +
        '</button><button type="button" class="boyut-dg" data-boyut="' + s.id + '" aria-label="Şəkli böyüt">' +
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/></svg></button></div>';
    }).join('');
    emeliyyatPaneli();
  }

  document.querySelectorAll('[data-f]').forEach(function (b) {
    b.addEventListener('click', function () {
      filtr = b.getAttribute('data-f');
      document.querySelectorAll('[data-f]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      albomCiz();
    });
  });

  el('aGrid').addEventListener('click', function (ev) {
    var bo = ev.target.closest('[data-boyut]');
    if (bo) { onizle(bo.getAttribute('data-boyut')); return; }
    var b = ev.target.closest('[data-sec]'); if (!b) return;
    var id = b.getAttribute('data-sec');
    secilen.has(id) ? secilen.delete(id) : secilen.add(id);
    albomCiz();
  });
  el('hamisiniSec').addEventListener('click', function () {
    var list = gorunenler();
    var hamisi = list.every(function (s) { return secilen.has(s.id); });
    list.forEach(function (s) { hamisi ? secilen.delete(s.id) : secilen.add(s.id); });
    albomCiz();
  });
  el('eTemizle').addEventListener('click', function () { secilen.clear(); albomCiz(); });

  function emeliyyatPaneli() {
    var n = secilen.size;
    el('emeliyyat').hidden = n === 0;
    el('secSay').textContent = n + ' seçildi';
    el('hamisiniSec').textContent = (gorunenler().length && gorunenler().every(function (s) { return secilen.has(s.id); })) ? 'Seçimi təmizlə' : 'Hamısını seç';
  }
  function secilenler() { return sekiller.filter(function (s) { return secilen.has(s.id); }); }

  function onizle(id) {
    var s = sekiller.filter(function (x) { return x.id === id; })[0]; if (!s) return;
    el('onizleSekil').src = url[s.thumb_path] || '';
    el('onizleAd').textContent = (s.uploader ? 'Yükləyən: ' + s.uploader : 'Ad yazılmayıb') + ' · ' + HS.hisseler(s.created_at).saat + (s.consent ? ' · paylaşmağa icazə var' : ' · icazə yoxdur');
    el('onizle').hidden = false;
    el('kadrAc').hidden = false; el('kadrAc').dataset.id = s.id;
    db.storage.from('albom').createSignedUrl(s.path, 3600).then(function (r) { if (r.data) el('onizleSekil').src = r.data.signedUrl; });
  }
  el('onizleBagla').addEventListener('click', function () { el('onizle').hidden = true; });
  el('onizle').addEventListener('click', function (ev) { if (ev.target === el('onizle')) el('onizle').hidden = true; });


  /* ---------- Saytdakı kvadrat görünüş (sürüşdürərək) ---------- */
  var kd = { s: null, x: 50, y: 50, ox: 0, oy: 0, bas: null };
  function kadrOlc() {
    var im = el('kadrSekil'), S = el('kadr').clientWidth, w = im.naturalWidth, h = im.naturalHeight;
    if (!w || !h || !S) return;
    var k = S / Math.min(w, h);
    kd.ox = w * k - S; kd.oy = h * k - S;
  }
  function kadrYaz() { el('kadrSekil').style.objectPosition = kd.x.toFixed(1) + '% ' + kd.y.toFixed(1) + '%'; }
  el('kadrAc').addEventListener('click', function () {
    var s = sekiller.filter(function (x) { return x.id === el('kadrAc').dataset.id; })[0]; if (!s) return;
    kd.s = s; kd.x = s.focus_x == null ? 50 : s.focus_x; kd.y = s.focus_y == null ? 50 : s.focus_y;
    el('onizle').hidden = true; el('kadrModal').hidden = false;
    var im = el('kadrSekil'); im.onload = function () { kadrOlc(); kadrYaz(); };
    if (s.on_site && s.site_path) { im.src = HS.saytUrl(s.site_path); }
    else {
      im.src = url[s.thumb_path] || '';
      db.storage.from('albom').createSignedUrl(s.path, 3600).then(function (r) { if (r.data && kd.s === s) im.src = r.data.signedUrl; });
    }
    kadrYaz();
  });
  var kadr = el('kadr');
  kadr.addEventListener('pointerdown', function (ev) {
    ev.preventDefault(); kadrOlc(); kd.bas = { px: ev.clientX, py: ev.clientY, x: kd.x, y: kd.y };
    try { kadr.setPointerCapture(ev.pointerId); } catch (x) {}
    kadr.classList.add('tutulur');
  });
  kadr.addEventListener('pointermove', function (ev) {
    if (!kd.bas) return;
    var dx = ev.clientX - kd.bas.px, dy = ev.clientY - kd.bas.py;
    if (kd.ox > 0) kd.x = Math.max(0, Math.min(100, kd.bas.x - dx / kd.ox * 100));
    if (kd.oy > 0) kd.y = Math.max(0, Math.min(100, kd.bas.y - dy / kd.oy * 100));
    kadrYaz();
  });
  function kadrBurax() { kd.bas = null; kadr.classList.remove('tutulur'); }
  kadr.addEventListener('pointerup', kadrBurax);
  kadr.addEventListener('pointercancel', kadrBurax);
  el('kadrOrta').addEventListener('click', function () { kd.x = 50; kd.y = 50; kadrYaz(); });
  el('kadrLegv').addEventListener('click', function () { el('kadrModal').hidden = true; });
  el('kadrSaxla').addEventListener('click', function () {
    var s = kd.s; if (!s) return;
    var x = Math.round(kd.x * 10) / 10, y = Math.round(kd.y * 10) / 10;
    var orta = Math.abs(x - 50) < 0.5 && Math.abs(y - 50) < 0.5;
    var deyer = orta ? { focus_x: null, focus_y: null } : { focus_x: x, focus_y: y };
    db.from('photos').update(deyer).eq('id', s.id).then(function (r) {
      if (r.error) return xeta(r.error);
      s.focus_x = deyer.focus_x; s.focus_y = deyer.focus_y;
      el('kadrModal').hidden = true; bildir('Saytdakı görünüş yadda saxlandı.');
    });
  });

  function boyukFayl(s) {
    return db.storage.from('albom').download(s.path).then(function (r) { if (r.error) throw r.error; return r.data; });
  }

  // Ardıcıl işlə (telefon yaddaşı üçün)
  function ardicil(list, metn, is) {
    var i = 0, ugursuz = 0;
    gozle(metn, 0, list.length);
    return list.reduce(function (p, s) {
      return p.then(function () { return is(s); }).catch(function (x) { ugursuz++; console.error(x); })
        .then(function () { i++; gozle(metn, i, list.length); });
    }, Promise.resolve()).then(function () { gozle(false); return ugursuz; });
  }

  el('eSayt').addEventListener('click', function () {
    var ev = el('aGorus').value;
    var icazesiz = secilenler().filter(function (s) { return !s.on_site && !s.consent; }).length;
    var list = secilenler().filter(function (s) { return !s.on_site && s.consent; });
    if (!list.length) { bildir(icazesiz ? 'Bu şəkillərin paylaşılmasına icazə verilməyib.' : 'Seçilən şəkillər artıq saytdadır.'); return; }
    ardicil(list, 'Sayta əlavə olunur…', function (s) {
      var yol = ev + '/' + s.id + '.jpg';
      return boyukFayl(s).then(function (blob) { return HS.kicilt(blob, 1600, 0.82); })
        .then(function (kicik) { return db.storage.from('sayt').upload(yol, kicik, { contentType: 'image/jpeg', upsert: true }).then(function (r) { if (r.error) throw r.error; return HS.kicilt(kicik, 800, 0.8); }); })
        .then(function (qal) { return db.storage.from('sayt').upload(HS.kicikYol(yol), qal, { contentType: 'image/jpeg', upsert: true }); })
        .then(function (r) { if (r.error) throw r.error; return db.from('photos').update({ on_site: true, site_path: yol }).eq('id', s.id); })
        .then(function (r) { if (r.error) throw r.error; });
    }).then(function (u) {
      bildir(u ? (list.length - u) + ' şəkil saytda, ' + u + ' alınmadı.' : list.length + ' şəkil artıq saytdadır.');
      secilen.clear(); albomYukle();
    });
  });

  el('eSaytdanCix').addEventListener('click', function () {
    var list = secilenler().filter(function (s) { return s.on_site; });
    if (!list.length) { bildir('Seçilən şəkillər saytda deyil.'); return; }
    var yollar = [];
    list.forEach(function (s) { if (s.site_path) yollar.push(s.site_path, HS.kicikYol(s.site_path)); });
    gozle('Saytdan çıxarılır…');
    db.storage.from('sayt').remove(yollar).then(function () {
      return db.from('photos').update({ on_site: false, site_path: null }).in('id', list.map(function (s) { return s.id; }));
    }).then(function (r) {
      gozle(false);
      if (r.error) return xeta(r.error);
      bildir(list.length + ' şəkil saytdan çıxarıldı.'); secilen.clear(); albomYukle();
    }).catch(function (x) { gozle(false); xeta(x); });
  });

  function sekilleriSil(list) {
    var albomYollar = [], saytYollar = [];
    list.forEach(function (s) { albomYollar.push(s.path); if (s.thumb_path) albomYollar.push(s.thumb_path); if (s.site_path) saytYollar.push(s.site_path, HS.kicikYol(s.site_path)); });
    gozle('Silinir…');
    var parca = [];
    for (var i = 0; i < albomYollar.length; i += 100) parca.push(albomYollar.slice(i, i + 100));
    return parca.reduce(function (p, c) { return p.then(function () { return db.storage.from('albom').remove(c); }); }, Promise.resolve())
      .then(function () { return saytYollar.length ? db.storage.from('sayt').remove(saytYollar) : null; })
      .then(function () { return db.from('photos').delete().in('id', list.map(function (s) { return s.id; })); })
      .then(function (r) { gozle(false); if (r && r.error) throw r.error; })
      .catch(function (x) { gozle(false); throw x; });
  }

  el('eSil').addEventListener('click', function () {
    var list = secilenler();
    var saytda = list.filter(function (s) { return s.on_site; }).length;
    var endirilmeyib = list.filter(function (s) { return !s.downloaded_at && !s.drive_id; }).length;
    var metn = list.length + ' şəkil həmişəlik silinəcək.' + (endirilmeyib ? ' Onlardan ' + endirilmeyib + ' hələ nə endirilib, nə Drive-a köçüb.' : '') + (saytda ? ' ' + saytda + ' şəkil saytdan da çıxacaq.' : '');
    tesdiq('Şəkillər silinsin?', metn, 'Sil').then(function (ok) {
      if (!ok) return;
      sekilleriSil(list).then(function () { bildir(list.length + ' şəkil silindi.'); secilen.clear(); albomYukle(); }).catch(xeta);
    });
  });

  el('endirilenleriSil').addEventListener('click', function () {
    var list = sekiller.filter(saxlanib);
    if (!list.length) return;
    tesdiq(driveQosulub ? 'Drive-dakılar buradan silinsin?' : 'Endirilənlər silinsin?', list.length + ' şəkil buradakı anbardan silinəcək və yer boşalacaq.' + (driveQosulub ? ' Onların orijinalı Google Drive-da qalır.' : '') + ' Saytda göstərilən şəkillər qalır.', 'Sil').then(function (ok) {
      if (!ok) return;
      var drivedakilar = list.filter(function (s) { return s.drive_id; });
      var yoxla = drivedakilar.length
        ? db.functions.invoke('drive', { body: { action: 'tesdiq', ids: drivedakilar.map(function (s) { return s.id; }) } }).then(function (r) {
            var d = r.data || {};
            if (r.error || d.error || !d.var) throw new Error('Drive yoxlanılmadı');
            var tesdiqli = {}; d.var.forEach(function (id) { tesdiqli[id] = 1; });
            return { list: list.filter(function (s) { return !s.drive_id || tesdiqli[s.id]; }), yox: (d.yox || []).length };
          })
        : Promise.resolve({ list: list, yox: 0 });
      yoxla.then(function (n) {
        if (!n.list.length) { bildir('Heç nə silinmədi: şəkillər Drive-da tapılmadı, yenidən köçürüləcək.'); albomYukle(); return; }
        return sekilleriSil(n.list).then(function () {
          bildir(n.list.length + ' şəkil silindi, yer boşaldı.' + (n.yox ? ' ' + n.yox + ' şəkil Drive-da tapılmadı — silinmədi, yenidən köçürüləcək.' : ''));
          secilen.clear(); albomYukle();
        });
      }).catch(function () { bildir('Drive yoxlanıla bilmədi, heç nə silinmədi. Bir az sonra yenidən cəhd edin.'); });
    });
  });

  // ZIP kimi endir (çox şəkil olanda bir neçə hissə)
  el('eEndir').addEventListener('click', function () {
    if (!window.JSZip) { HSalet('zip').then(function () { el('eEndir').click(); }, function () { bildir('Alət yüklənmədi. İnterneti yoxlayıb yenidən basın.'); }); return; }
    var list = secilenler(); if (!list.length) return;
    var g = gorusler.filter(function (x) { return x.id === el('aGorus').value; })[0];
    var t = g ? HS.hisseler(g.starts_at) : null;
    var ad = 'her-society' + (t ? '-' + t.gun + '-' + t.ay + '-' + t.il : '');
    var hisseler = [];
    for (var i = 0; i < list.length; i += ZIP_HISSE) hisseler.push(list.slice(i, i + ZIP_HISSE));
    var endirilen = [], umumi = list.length, bitdi = 0;
    hisseler.reduce(function (p, hisse, hi) {
      return p.then(function () {
        var zip = new JSZip();
        return hisse.reduce(function (p2, s, si) {
          return p2.then(function () {
            gozle('Hazırlanır…' + (hisseler.length > 1 ? ' (hissə ' + (hi + 1) + '/' + hisseler.length + ')' : ''), bitdi, umumi);
            return boyukFayl(s).then(function (blob) {
              var kim = (s.uploader || '').toLowerCase().replace(/[^a-z0-9əğıöşüç]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 30);
              zip.file(ad + '-' + String(hi * ZIP_HISSE + si + 1).padStart(3, '0') + (kim ? '-' + kim : '') + '.jpg', blob);
              endirilen.push(s.id);
            }).catch(function (x) { console.error(x); }).then(function () { bitdi++; });
          });
        }, Promise.resolve()).then(function () {
          gozle('ZIP yaradılır…', bitdi, umumi);
          return zip.generateAsync({ type: 'blob', compression: 'STORE' });
        }).then(function (zblob) {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(zblob);
          a.download = ad + (hisseler.length > 1 ? '-hisse-' + (hi + 1) : '') + '.zip';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
        });
      });
    }, Promise.resolve()).then(function () {
      gozle(false);
      if (!endirilen.length) { bildir('Şəkillər endirilmədi.'); return; }
      return db.from('photos').update({ downloaded_at: new Date().toISOString() }).in('id', endirilen).then(function () {
        bildir(endirilen.length + ' şəkil endirildi. Faylı yadda saxladıqdan sonra "Endirilənləri sil" ilə yer boşalda bilərsiniz.');
        secilen.clear(); albomYukle();
      });
    }).catch(function (x) { gozle(false); xeta(x); });
  });

  // Admin öz şəkillərini yükləyir
  el('adminFayl').addEventListener('change', function (ev) {
    var fayllar = [].slice.call(ev.target.files || []); ev.target.value = '';
    var gid = el('aGorus').value;
    if (!fayllar.length || !gid) return;
    ardicil(fayllar, 'Şəkillər yüklənir…', function (f) {
      var ad = HS.id() + '.jpg';
      return HS.kicilt(f, 480, 0.75).then(function (k) {
        return db.storage.from('albom').upload(gid + '/kicik/' + ad, k, { contentType: 'image/jpeg' });
      }).then(function (r) { if (r.error) throw r.error; return HS.orijinal(f); })
        .then(function (b) { return db.storage.from('albom').upload(gid + '/' + ad, b, { contentType: 'image/jpeg' }); })
        .then(function (r) { if (r.error) throw r.error; return db.from('photos').update({ uploader: 'HER Society', consent: true, consent_at: new Date().toISOString() }).eq('path', gid + '/' + ad); });
    }).then(function (u) {
      bildir(u ? (fayllar.length - u) + ' şəkil yükləndi, ' + u + ' alınmadı.' : fayllar.length + ' şəkil yükləndi.');
      albomYukle();
    });
  });

  /* ---------- Hesab ---------- */
  var menim = { super: false, must_change: false };
  function menimHesab() {
    return db.from('admins').select('email,super,must_change,active').then(function (r) {
      var list = r.data || [], me = (istifadeci && istifadeci.email || '').toLowerCase();
      menim = list.filter(function (a) { return a.email === me; })[0] || menim;
      el('adminPanel').hidden = !menim.super; el('yeniAdminQeyd').hidden = !!menim.super;
      el('mecburiSifre').hidden = !menim.must_change;
      el('adminSiyahi').innerHTML = list.map(function (a) {
        var aktiv = a.active !== false;
        return '<div class="qonaq-setir' + (aktiv ? '' : ' legv') + '"><div><div class="ad">' + e(a.email) + '</div><div class="alt">' + (a.super ? 'baş admin' : aktiv ? 'admin' : 'çıxarılıb') + (aktiv && a.must_change ? ' · müvəqqəti şifrə ilə' : '') + (aktiv ? '<span data-mfa="' + e(a.email) + '"></span>' : '') + '</div></div>' +
          (a.email === me || a.super ? '' : '<div class="duymeler">' + (aktiv
            ? '<button class="duyme kicik" type="button" data-sifirla="' + e(a.email) + '">Yeni şifrə</button><button class="duyme kicik tehlike" type="button" data-cixar="' + e(a.email) + '">Çıxar</button>'
            : '<button class="duyme kicik" type="button" data-berpa="' + e(a.email) + '">Bərpa et</button>') + '</div>') + '</div>';
      }).join('');
      if (menim.super) db.rpc('admin_mfa_veziyyeti').then(function (m) {
        (Array.isArray(m.data) ? m.data : []).forEach(function (x) {
          var s = el('adminSiyahi').querySelector('[data-mfa="' + x.email + '"]');
          if (s) s.textContent = x.mfa ? ' · iki addımlı ✓' : ' · iki addımlı yox';
        });
      });
      return menim;
    });
  }
  function adminler() { menimHesab(); mfaVeziyyeti(); }

  /* ---------- İki addımlı yoxlama (Google Authenticator) ---------- */
  var mfaYeni = null;
  function mfaVeziyyeti() {
    el('mfaQurulus').hidden = true;
    db.auth.mfa.listFactors().then(function (r) {
      var aktiv = (r.data && r.data.totp || []).filter(function (f) { return f.status === 'verified'; })[0];
      el('mfaVeziyyet').innerHTML = aktiv ? '<b>Aktivdir ✓</b> Hər girişdə şifrədən sonra telefonunuzdakı 6 rəqəmli kod soruşulur.'
        : '<b>Aktiv deyil.</b> Yandırsanız, şifrəniz oğurlansa belə telefonunuz olmadan heç kim panelə girə bilməz. Tövsiyə edirik.';
      el('mfaQur').hidden = !!aktiv; el('mfaSondur').hidden = !aktiv;
      el('mfaSondur').dataset.id = aktiv ? aktiv.id : '';
    });
  }
  el('mfaQur').addEventListener('click', function () {
    el('mfaQur').disabled = true;
    db.auth.mfa.listFactors().then(function (r) {
      var kohne = (r.data && r.data.all || []).filter(function (f) { return f.status !== 'verified'; });
      return Promise.all(kohne.map(function (f) { return db.auth.mfa.unenroll({ factorId: f.id }); }));
    }).then(function () {
      return db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'HER Society ' + Date.now(), issuer: 'HER Society' });
    }).then(function (r) {
      el('mfaQur').disabled = false;
      if (r.error) { bildir('Qurmaq alınmadı. Səhifəni yeniləyib yenidən cəhd edin.'); return; }
      mfaYeni = r.data;
      el('mfaLink').href = r.data.totp.uri;
      el('mfaSirr').textContent = r.data.totp.secret.replace(/(.{4})/g, '$1 ').trim();
      el('mfaQr').src = r.data.totp.qr_code;
      el('mfaQurulus').hidden = false; el('mfaQur').hidden = true; el('mfaYeniKod').value = ''; el('mfaQurXeta').hidden = true;
    });
  });
  el('mfaTesdiq').addEventListener('click', function () {
    var kod = el('mfaYeniKod').value.replace(/\D/g, '');
    if (!mfaYeni || kod.length !== 6) { el('mfaQurXeta').hidden = false; el('mfaQurXeta').textContent = 'Tətbiqdəki 6 rəqəmli kodu yazın.'; return; }
    db.auth.mfa.challengeAndVerify({ factorId: mfaYeni.id, code: kod }).then(function (r) {
      if (r.error) { el('mfaQurXeta').hidden = false; el('mfaQurXeta').textContent = 'Kod düz deyil. Tətbiqdəki yeni kodu yazın.'; return; }
      mfaYeni = null; bildir('İki addımlı yoxlama yandırıldı ✓'); mfaVeziyyeti(); menimHesab();
    });
  });
  el('mfaSondur').addEventListener('click', function () {
    tesdiq('İki addımlı yoxlama söndürülsün?', 'Bundan sonra panelə yalnız şifrə ilə girmək olacaq. Bu, hesabı daha az qorunan edir.', 'Söndür').then(function (ok) {
      if (!ok) return;
      db.auth.mfa.unenroll({ factorId: el('mfaSondur').dataset.id }).then(function (r) {
        if (r.error) return bildir('Söndürmək alınmadı.');
        bildir('İki addımlı yoxlama söndürüldü.'); mfaVeziyyeti(); menimHesab();
      });
    });
  });
  function mvqGoster(kim, sifre) { el('smKime').textContent = kim; el('smSifre').textContent = sifre; el('sifreModal').hidden = false; menimHesab(); }
  el('adminElave').addEventListener('click', function () {
    var em = el('yeniAdmin').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(em)) { bildir('Email-i düzgün yazın.'); return; }
    tesdiq('Admin əlavə edilsin?', em + ' admin panelə girə biləcək. Müvəqqəti şifrə yaradılacaq, onu bu adama göndərəcəksiniz.', 'Əlavə et').then(function (ok) {
      if (!ok) return;
      db.rpc('admin_elave_et', { yeni_email: em }).then(function (r) {
        if (r.error || !r.data) return bildir('Əlavə etmək alınmadı. Email-i yoxlayın.');
        el('yeniAdmin').value = ''; mvqGoster(em, r.data);
      });
    });
  });
  el('adminSiyahi').addEventListener('click', function (ev) {
    var c = ev.target.closest('[data-cixar]'), br = ev.target.closest('[data-berpa]');
    if (c) {
      var kimc = c.getAttribute('data-cixar');
      tesdiq('Admin çıxarılsın?', kimc + ' artıq panelə girə bilməyəcək. Açıq olan girişləri də dərhal bağlanacaq. İstəsəniz sonra bərpa edə bilərsiniz.', 'Çıxar').then(function (ok) {
        if (!ok) return;
        db.rpc('admin_cixar', { hedef: kimc }).then(function (r) { if (r.error) return bildir('Alınmadı.'); bildir('Admin çıxarıldı.'); menimHesab(); });
      });
      return;
    }
    if (br) {
      var kimb = br.getAttribute('data-berpa');
      db.rpc('admin_elave_et', { yeni_email: kimb }).then(function (r) { if (r.error || !r.data) return bildir('Alınmadı.'); mvqGoster(kimb, r.data); });
      return;
    }
    var b = ev.target.closest('[data-sifirla]'); if (!b) return;
    var kim = b.getAttribute('data-sifirla');
    tesdiq('Yeni şifrə yaradılsın?', kim + ' üçün müvəqqəti şifrə yaradılacaq. Köhnə şifrəsi dərhal işləməz olacaq.', 'Yarat').then(function (ok) {
      if (!ok) return;
      db.rpc('admin_sifre_sifirla', { hedef: kim }).then(function (r) {
        if (r.error || !r.data) return xeta(r.error);
        el('smKime').textContent = kim; el('smSifre').textContent = r.data; el('sifreModal').hidden = false;
        menimHesab();
      });
    });
  });
  el('smBagla').addEventListener('click', function () { el('sifreModal').hidden = true; el('smSifre').textContent = ''; });
  el('smPaylas').addEventListener('click', function () {
    var metn = 'HER Society admin panel: https://hersociety.az/admin\nEmail: ' + el('smKime').textContent + '\nMüvəqqəti şifrə: ' + el('smSifre').textContent + '\nGirəndən sonra Hesab bölməsində öz şifrənizi qoyun.';
    if (navigator.share) navigator.share({ text: metn }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(metn).then(function () { bildir('Kopyalandı.'); });
  });
  function sifreYoxla(a, b) {
    if (a !== b) return 'Şifrələr eyni deyil.';
    if (a.length < 10) return 'Şifrə ən azı 10 simvol olmalıdır.';
    if (!/[A-Za-zƏəĞğİıÖöŞşÜüÇç]/.test(a) || !/\d/.test(a)) return 'Şifrədə həm hərf, həm rəqəm olmalıdır.';
    return '';
  }
  el('hamisindanCix').addEventListener('click', function () {
    tesdiq('Bütün cihazlardan çıxılsın?', 'Bu hesabla açıq olan bütün telefon və kompüterlərdə panel bağlanacaq. Yenidən daxil olmaq üçün şifrə lazım olacaq.', 'Çıx').then(function (ok) {
      if (!ok) return;
      db.auth.signOut({ scope: 'global' }).then(function () { location.reload(); });
    });
  });
  el('sifreForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var a = el('hSifre').value, b = el('hSifre2').value;
    el('hXeta').hidden = true;
    var sx = sifreYoxla(a, b); if (sx) { el('hXeta').hidden = false; el('hXeta').textContent = sx; return; }
    db.auth.updateUser({ password: a }).then(function (r) {
      if (r.error) { el('hXeta').hidden = false; el('hXeta').textContent = 'Şifrə dəyişmədi. Yenidən cəhd edin.'; return; }
      el('hSifre').value = el('hSifre2').value = '';
      db.rpc('sifre_deyisdi').then(function () { el('mecburiSifre').hidden = true; });
      bildir('Yeni şifrə yadda saxlandı.');
    });
  });
})();
