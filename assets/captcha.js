// HER Society — captcha (Cloudflare Turnstile). Hər iki formada görünür; cavabı server yoxlayır (`forma` funksiyası).
(function () {
  var ACAR = '0x4AAAAAAG753FLKbw4acdqZ'; // ictimai açar
  var yukle = null;
  function skript() {
    if (window.turnstile) return Promise.resolve();
    if (yukle) return yukle;
    yukle = new Promise(function (ok, yox) {
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
      s.onload = function () { window.turnstile ? ok() : yox(); };
      s.onerror = function () { s.remove(); yukle = null; yox(); };
      document.head.appendChild(s);
    });
    return yukle;
  }
  // kap: qutunun yeri, nov: 'istirak' | 'mesaj'. Qaytarır: { cavab(), yenile() }
  window.HScaptcha = function (kap, nov) {
    var id = null, cavab = '';
    function qur() {
      skript().then(function () {
        if (id !== null || !kap.isConnected) return;
        kap.textContent = '';
        id = window.turnstile.render(kap, {
          sitekey: ACAR, action: nov, theme: 'light', size: 'flexible', language: 'tr', // Cloudflare azərbaycanca dəstəkləmir
          callback: function (t) { cavab = t; kap.dispatchEvent(new CustomEvent('captcha-ok', { bubbles: true })); },
          'expired-callback': function () { cavab = ''; },
          'error-callback': function () { cavab = ''; }
        });
      }, function () { kap.textContent = 'Təhlükəsizlik yoxlaması açılmadı. İnterneti yoxlayıb səhifəni yeniləyin.'; });
    }
    qur();
    return {
      cavab: function () { return cavab; },
      yenile: function () { cavab = ''; if (id !== null) window.turnstile.reset(id); else qur(); }
    };
  };
  // Formanı serverə göndərir → nəticə kodu ('ok', 'captcha', 'cox', …) və ya xəta
  window.HSforma = function (d) {
    return HS.db.functions.invoke('forma', { body: d }).then(function (r) {
      if (r.error || !r.data) throw r.error || new Error('forma');
      return r.data.netice;
    });
  };
})();
