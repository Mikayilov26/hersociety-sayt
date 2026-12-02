// HER Society — admin telefonuna bildiriş (yeni iştirak müraciəti gələndə)
// Hər admin öz telefonunda bir dəfə "Bildirişləri aç" basır. iPhone-da panel ana ekrandan açılmalıdır.
(function () {
  var HS = window.HS, db = HS && HS.db;
  var el = function (id) { return document.getElementById(id); };
  if (!db || !el('bdPushPanel')) return;

  var destek = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var anaEkran = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function bildir(m) { var b = el('bildiris'); b.textContent = m; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, 4000); }
  function b64(s) {
    var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    var a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a;
  }
  function qeydiyyat() { return navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).then(function () { return navigator.serviceWorker.ready; }); }

  function goster(v) {
    var x = el('bpVez'), ac = el('bpAc'), test = el('bpTest'), sondur = el('bpSondur');
    ac.hidden = test.hidden = sondur.hidden = true;
    if (v === 'destek-yox') {
      x.innerHTML = iphone && !anaEkran
        ? 'iPhone-da bildiriş almaq üçün paneli <b>ana ekrandakı ikonla</b> açın. Ana ekranda yoxdursa: Safari-də hersociety.az/admin → Paylaş düyməsi → “Ana ekrana əlavə et”. Sonra ikondan açıb bura qayıdın.'
        : 'Bu brauzer bildirişləri dəstəkləmir. iPhone-da iOS 16.4 və ya daha yeni versiya lazımdır.';
    } else if (v === 'qadagan') {
      x.innerHTML = 'Bildirişlərə icazə verilməyib. iPhone-da: Ayarlar → Bildirişlər → HER Society → “Bildirişlərə icazə ver”. Sonra bu səhifəni yeniləyin.';
    } else if (v === 'acik') {
      x.innerHTML = '<b>Bildirişlər açıqdır ✓</b> Yeni müraciət gələndə bu telefona bildiriş gələcək.';
      test.hidden = sondur.hidden = false;
    } else {
      x.textContent = 'Bu telefonda bildirişlər bağlıdır. Yeni müraciət gələndə xəbər tutmaq üçün açın.';
      ac.hidden = false;
    }
  }

  function yoxla() {
    if (!destek) return goster('destek-yox');
    if (Notification.permission === 'denied') return goster('qadagan');
    qeydiyyat().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) {
      if (!s) return goster('bagli');
      return db.rpc('push_abune_veziyyet', { son: s.endpoint }).then(function (r) { goster(r.data === true ? 'acik' : 'bagli'); });
    }).catch(function () { goster('bagli'); });
  }

  el('bpAc').addEventListener('click', function () {
    var d = el('bpAc'); d.disabled = true;
    Notification.requestPermission().then(function (icaze) {
      if (icaze !== 'granted') { goster(icaze === 'denied' ? 'qadagan' : 'bagli'); throw 'icaze'; }
      return Promise.all([qeydiyyat(), db.functions.invoke('bildiris', { body: { action: 'acar' } })]);
    }).then(function (r) {
      var reg = r[0], acar = r[1].data && r[1].data.public;
      if (!acar) throw new Error('acar');
      return reg.pushManager.getSubscription().then(function (k) { return k || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(acar) }); });
    }).then(function (s) {
      var j = s.toJSON();
      return db.rpc('push_abune_ol', { son: j.endpoint, acar1: j.keys.p256dh, acar2: j.keys.auth });
    }).then(function (r) {
      if (r.error) throw r.error;
      bildir('Bildirişlər açıldı.'); goster('acik');
    }).catch(function (x) { if (x !== 'icaze') { console.error(x); bildir('Bildirişlər açılmadı. Yenidən cəhd edin.'); } })
      .then(function () { d.disabled = false; });
  });

  el('bpTest').addEventListener('click', function () {
    db.functions.invoke('bildiris', { body: { action: 'test' } }).then(function (r) {
      if (r.error || !r.data) return bildir('Göndərilmədi. Yenidən cəhd edin.');
      bildir(r.data.gonderildi ? 'Sınaq bildirişi göndərildi. Bir neçə saniyəyə gəlməlidir.' : 'Bu hesab üçün açıq bildiriş tapılmadı.');
    });
  });

  el('bpSondur').addEventListener('click', function () {
    qeydiyyat().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) {
      if (!s) return;
      return db.rpc('push_abune_sondur', { son: s.endpoint }).then(function () { return s.unsubscribe(); });
    }).then(function () { bildir('Bu telefonda bildirişlər bağlandı.'); goster('bagli'); });
  });

  window.bpYoxla = yoxla;
  document.addEventListener('click', function (x) { var t = x.target.closest('[data-tab="hesab"]'); if (t) setTimeout(yoxla, 50); });
  if (!el('app').hidden) yoxla();
  new MutationObserver(function () { if (!el('app').hidden) yoxla(); }).observe(el('app'), { attributes: true, attributeFilter: ['hidden'] });
})();
