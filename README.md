# FC 27 Pro Club Manager — başlangıç sürümü

Bu proje tarayıcıda çalışan, mobil uyumlu web uygulamasının başlangıç iskeletidir. Android/iPhone'a uygulama kurmak gerekmez.

## 1) Supabase projesi oluştur
1. https://supabase.com adresine girip ücretsiz bir proje oluştur.
2. Project Settings → API bölümünden Project URL ve anon/public key değerlerini kopyala.
3. Supabase → SQL Editor → New query bölümünde `schema.sql` dosyasının tamamını çalıştır.
4. Authentication → Sign In / Providers → Email bölümünde Email sağlayıcısı açık, Confirm email (e-posta doğrulaması) kapalı olsun.

## 2) Bağlantı bilgilerini ekle
`app.js` dosyasının en üstündeki şu iki satırı doldur:
- `SUPABASE_URL = "https://....supabase.co"`
- `SUPABASE_ANON_KEY = "ey..."`

Anon/public key tarayıcıda kullanılmak içindir. `service_role` key'i ASLA buraya koyma.

## Kullanıcı adı sütunu
Oyuncu listesinde kullanıcı adlarını göstermek için `username_migration.sql` dosyasını Supabase SQL Editor'de bir kez çalıştır. Yeni kayıtlar kullanıcı adını otomatik saklar; mevcut `@fc27.invalid` hesapları da migration'ın backfill sorgusuyla doldurulur.

## 3) Hesap ve giriş
Uygulamada e-posta yerine 3–24 karakterli kullanıcı adı ve şifre kullanılır. Supabase Auth bunu arka planda dahili bir e-posta kimliğiyle eşler; gerçek e-posta adresi istenmez. Şifre unutulursa e-posta ile sıfırlama yapılamaz, bu nedenle şifreni güvenli bir yerde sakla.

## 4) İlk kaptanı oluştur
1. Uygulamayı ilk kez açıp bir kullanıcı adı ve şifreyle "Takıma katıl" üzerinden kayıt ol.
2. Supabase → Authentication → Users bölümünde kendi kullanıcı kaydını bul ve UUID değerini kopyala.
3. SQL Editor'de şu sorguyu kendi UUID'n ile çalıştır:
   `update public.profiles set role='captain', status='approved' where id='UUID-BURAYA';`
4. Uygulamaya giriş yap. Artık Üye Onayları ekranı görünür.
5. Yardımcı kaptanı daha sonra profil tablosundan `role='assistant'` yaparak atayabilirsin.

## Maça bağlı kadro, istatistik ve takvim
Bu özellikleri mevcut Supabase projesine eklemek için `username_migration.sql` dosyasının güncel halini Supabase SQL Editor'de çalıştır. Migration, maç türü/formasyon/kadro alanlarını ve oyuncu istatistiklerini ekler. Daha önce aynı migration'ın eski bir sürümünü çalıştırmış olsan da güncel halini yeniden çalıştırabilirsin.

- Formasyonda bir oyuncu seçildiğinde diğer mevki seçimlerinde tekrar seçilemez.
- Kaptan veya yardımcı kaptan lig, turnuva ya da antrenman organizasyonu açar; organizasyonun içine maçlar eklenir ve her maçın ayrı formasyonu/kadrosu olur.
- Kadro oyuncuları kayıtlı mevki tercihlerine göre kaleci, defans, orta saha ve forvet gruplarından seçilir; aynı oyuncu aynı maç kadrosuna iki kez eklenemez.
- Maç listesinde tarih/saat, rakip, yer ve skor tutulur. Maç raporunda kadro görseli indirilebilir/paylaşılabilir; kaptanlar ilk 11 ve yedekler için oynadı bilgisi, gol, asist ve 0–10 rating girer.
- İstatistikler ekranı maç, gol, asist ve rating ortalamasını toplar.
- Takvimde maç saatleri görünür. Kaptanlar ve yardımcı kaptanlar izin, lig, turnuva ve antrenman kaydı ekleyebilir; onaylı oyuncular takvimi görür.
- Hatalı maç veya tüm organizasyon içeriği kaptan tarafından silinebilir. Organizasyon silindiğinde içindeki maç kadroları ve maç istatistikleri de kaldırılır.

Maç raporundaki paylaşım düğmesi desteklenen telefon tarayıcılarında kadro PNG görselini paylaşım menüsüne açar. Diğer tarayıcılarda PNG indirilir ve WhatsApp mesajı açılır; görseli mesaja ekleyebilirsin.

## 5) Bilgisayarda test et
En kolay yöntem VS Code içindeki Live Server eklentisidir. Proje klasöründe `index.html` dosyasını Live Server ile aç.
Alternatif olarak Python kuruluysa proje klasöründe:
`python -m http.server 8000`
Sonra `http://localhost:8000` adresine git.

## 6) İnternette yayınla
Bu statik dosyaları GitHub'a yükleyip Vercel veya Netlify üzerinden yayınlayabilirsin. Yayına aldığında herkese tek bir HTTPS bağlantısı gönderebilirsin. Supabase verileri ortak tutar.

## Şu an çalışan başlangıç özellikleri
- E-posta/şifre ile kayıt ve giriş
- Yeni üyeler için otomatik "pending" onay durumu
- Kaptan/yardımcı kaptan için üye onay ekranı
- Onaylı oyuncu listesi
- Mobil uyumlu panel ve gezinme

## Mevcut özellikler
- Kullanıcı adıyla e-posta gerektirmeden kayıt ve giriş
- Yeni üyeler için kaptan onayı
- Oyuncu listesi, kullanıcı adları ve üç mevki tercihi
- Her maç için ayrı formasyon/kadro, oyuncu performansı ve WhatsApp paylaşım görseli
- Maç saati ve skor kaydı, katılım cevapları
- Maç bazında oynadı bilgisi, gol, asist ve rating girişi; sezon toplamları
- Kaptanların düzenlediği izin takvimi; maç planları lig/turnuva/antrenman türüyle takvimde görünür


## PWA kurulumu (mobil)
`sw.js` dosyası uygulama kabuğunu önbelleğe alır. `index.html` Service Worker kaydını yapar.
Yayınlama HTTPS üzerinden yapılmalıdır. Android'de Chrome menüsünden "Uygulamayı yükle"
veya "Ana ekrana ekle"; iPhone'da Safari paylaş menüsünden "Ana Ekrana Ekle" seçilir.
Çevrimdışı durumda uygulama kabuğu açılabilir; Supabase ile giriş ve veri işlemleri internet ister.

## NEX ve EML puan durumu eşitlemesi

Vercel Cron, `/api/league-sync` uç noktasını her gün Türkiye saatiyle yaklaşık 06:00'da çalıştırır. İlk kullanımda `supabase/migrations/league_standings_cache.sql` dosyasını Supabase SQL Editor'de bir kez çalıştır. Vercel ortam değişkenlerinde `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` ve `CRON_SECRET` tanımlı olmalıdır. Uygulama puan tablolarını yalnızca bu kaynaktan başarıyla alınmış verilerle gösterir; eski veya doğrulanamayan sıralamaları güncelmiş gibi sunmaz.
