# Nurai Cloudflare pilotu

Yalnızca `fix/nurai-report-reliability` dalını `canary` modunda çalıştırır; canlı mod veya herkese açık HTTP uç noktası yoktur. Boş `PILOT_FIRST_DAY` ile hiçbir tetikleme yapılmaz. Gerçek başlangıç gününden itibaren yedi Türkiye takvim günü 08.00 tetikleme, 10.00 SMTP kabul kontrolü yapılır. Sekizinci gün ve sonrasında API çağrısı olmaz. Tetiklemeyi doğrulamak, e-posta teslimini doğrulamak değildir.

Cloudflare hesabına giriş yaptıktan sonra bu klasörü Worker olarak dağıtın. Sadece bu depoya izinli, kısa ömürlü bir GitHub erişim kimliği kullanın (Actions yazma, Contents okuma). `NURAI_GITHUB_TOKEN` değerini Cloudflare Worker Secret olarak güvenli alana girin. Anahtarı kaynak koduna, sohbete veya loga koymayın. `PILOT_FIRST_DAY` değerini Cloudflare ayarlarında ilk mümkün sabahın ISO tarihine ayarlayın. Cron yayılımı için en az 15 dakika bırakın. Worker günlüklerini ve test gelen kutusunu kontrol edin. Pilot bitince zamanlayıcıyı devre dışı bırakıp deneme anahtarını iptal edin. Üretime geçiş ayrı bir karardır.

Test: `node --test ops/cloudflare/nurai-report-pilot.test.mjs` (ağ ve gerçek SMTP yok).
