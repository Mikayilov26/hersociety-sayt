// Xüsusi link (?g= / ?d=): yalnız görüş kartı göstərilir — səhifə yüklənərkən digər bölmələr görünməsin
if (/[?&](g|d)=/.test(location.search)) document.documentElement.classList.add('yalniz-devet');
