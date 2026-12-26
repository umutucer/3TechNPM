# 3TechNginx Customization Guide

Bu repo, [Nginx Proxy Manager v2.17.1](https://github.com/NginxProxyManager/nginx-proxy-manager/releases/tag/v2.17.1) üzerine kurulmuş ve upstream güncellemelerini minimum çakışma (conflict) ile alacak şekilde tasarlanmıştır.

## Mimari & İzolasyon Stratejisi

Tüm özel geliştirmeler aşağıdaki izole dosya ve klasörlerde tutulur:

- `backend/custom/`
  - `proxy-pages.js` — Sayfa CRUD, sıralama, Türkçe uyumlu slug, sayfa bazlı kullanıcı yetkilendirmesi (`allowed_user_ids`) ve silme sonrası otomatik yeniden atama.
  - `proxy-ops.js` — Toplu işlemler (`move_page`, `add_index`, `remove_index`, `enable`, `disable`), host klonlama ve merkezi renkli indeks yönetimi (yeniden adlandırma / renk güncelleme / toplu silme).
  - `healthcheck.js` — Gerçek hedef TCP erişilebilirlik ve gecikme (`ms`) kontrolü (30s önbellekli).
  - `traffic.js` — `/data/logs/proxy-host-<id>_access.log` üzerinden son 24 saatlik `2xx/3xx/4xx/5xx` özeti ve son hata kayıtları.
  - `backup.js` — JSON export/import (`3tech-npm-backup-v1`) ve admin için tam snapshot `.zip` indirme.
  - `docker-discovery.js` — Opsiyonel Docker konteyner hedef otomatik tamamlama (`/var/run/docker.sock` salt-okunur bağlandığında aktif).
  - `alerts.js` — Telegram / Discord / Webhook bildirimleri (SSL bitişi, hedef kesintisi, Nginx hatası, yeni sürüm) ve arka plan kontrol zamanlayıcısı.
  - `updater.js` — Admin için opsiyonel tek tıkla uzaktan güncelleme webhook tetikleyicisi.
  - `routes.js` — Tüm özel `/api/custom/*` rotaları.
- `frontend/src/custom/` — Sayfa sekmeleri, yönetim modalları, toplu işlem çubuğu, klonlama, trafik özeti, Nginx hazır şablonları, zenginleştirilmiş Dashboard kartları, Yedekleme & Bildirim ayar panelleri, TR/EN çeviriler (`i18n.ts`).
- `scripts/sync-upstream.sh` & `scripts/build-and-push.sh` — Upstream güncelleme/merge ve registry build/push scriptleri.
- `Dockerfile.3tech`, `docker-compose.3tech.yml`, `.dockerignore`, `.env.example` — Üretim build, healthcheck ve fallback `/favicon.ico` koruması.

Upstream tarafında yalnızca `[3TECH-CUSTOM]` etiketli minimal kancalar bulunur (`backend/routes/main.js`, `backend/index.js`, `TableWrapper.tsx`, `Table.tsx`, `ProxyHostModal.tsx`, `Dashboard/index.tsx`, `Settings/Layout.tsx`, `SiteFooter.tsx`). `backend/migrations/`, `backend/templates/`, `docker/rootfs/etc/nginx/` ve 26 upstream dil dosyası değiştirilmemiştir.

## Özellikler Özeti

1. **Sayfa Yönetimi & URL Filtreleri**: Tekli sayfa ataması, varsayılan ilk sayfa, `?page=<slug>&q=<arama>&indexes=<a,b>&match=any|all` paylaşılabilir URL'ler, sayfa renkleri, sıralama ve sayfa bazlı kullanıcı yetkilendirmesi.
2. **Renkli String İndeksler**: Hostlara çoklu renkli etiket ekleme, çoklu indeks `VE (AND) / VEYA (OR)` filtreleme ve merkezi yeniden adlandırma/renk değiştirme/toplu silme modalı.
3. **Toplu İşlemler, Klonlama & Host Notları**: Checkbox ile çoklu seçimden sayfaya taşıma, toplu indeks ekleme/kaldırma, toplu aktif/pasif yapma, satır menüsünden tek tıkla sayfaya taşıma veya host klonlama, aranabilir `meta.notes` açıklamaları.
4. **Canlı Sağlık & 24s Trafik Özeti**: Her host için gerçek TCP hedef erişilebilirliği (`Açık Xms` / `Kapalı`) ve son 24 saatlik `2xx/4xx/5xx` özeti + hata log penceresi.
5. **Zengin Dashboard**: Renkli sayfa kısayol kartları, 30 gün içinde bitecek SSL sertifikaları listesi ve düşen / `nginx_online=false` host uyarıları.
6. **Hazır Nginx Şablonları**: Gelişmiş Yapılandırma sekmesinde tek tıkla eklenip çıkarılabilen şablonlar (*100MB Upload*, *Security Headers*, *CORS*, *SSE/Streaming*, *Extended Timeouts*, *Maintenance 503*).
7. **Yedekleme & Dışa/İçe Aktarma**: Ayarlar → *Yedekleme & Dışa Aktarma* altında JSON export/import ve tam snapshot `.zip` indirme.
8. **Bildirimler & Uyarılar**: Ayarlar → *Bildirimler & Uyarılar* altında Telegram, Discord ve genel Webhook yapılandırması, test bildirimi ve manuel kontrol.
9. **Opsiyonel Docker Hedef Seçici**: `docker-compose.3tech.yml` içinde `/var/run/docker.sock:/var/run/docker.sock:ro` satırı açıldığında çalışan konteynerler Proxy Host modalında hızlı seçim olarak görünür.
10. **Sürüm Damgalama & Tek Tıkla Güncelleme**: Build sırasında `.version` değeri `/app/package.json` içine yazılır; Watchtower/webhook tanımlandığında admin footer'ında **Şimdi Güncelle** butonu görünür.

- `docker-compose.3tech.yml` içinde `/var/run/docker.sock:/var/run/docker.sock:ro` salt-okunur bağlandığında çalışan konteynerler Proxy Host ve Stream modallarında hızlı seçim olarak görünür.
- **3TechNPM Marka & Varsayılan Türkçe**: `frontend/index.html` (`<html lang="tr">`, `<title>3TechNPM</title>`) ve `SiteHeader.tsx` güncellendi.
- **Redirection Hosts & Streams**: Sayfa sekmeleri (`?page=`), renkli string indeksler, çoklu `VE/VEYA` filtresi ve notlar **Redirection Hosts** ve **Streams** ekranlarına da genişletildi.

## Upstream Güncelleme & Docker

```bash
# Upstream yeni sürümü güvenle merge edip test et
./scripts/sync-upstream.sh v2.18.0

# Konteyneri başlat (healthcheck dahil)
docker compose -f docker-compose.3tech.yml up -d --build

# Registry'ye build & push
IMAGE_NAME=ghcr.io/umutucer/3technpm:latest ./scripts/build-and-push.sh
```
