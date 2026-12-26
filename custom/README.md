# 3TechNginx Customization Guide

Bu repo, [Nginx Proxy Manager v2.17.1](https://github.com/NginxProxyManager/nginx-proxy-manager/releases/tag/v2.17.1) üzerine kurulmuş ve upstream güncellemelerini minimum çakışma (conflict) ile alacak şekilde tasarlanmıştır.

## Mimari & İzolasyon Stratejisi

Özel geliştirmelerin neredeyse tamamı aşağıdaki izole dosya ve klasörlerde tutulur:

- `backend/custom/proxy-pages.js` — Sayfa CRUD, sıralama, Türkçe uyumlu slug ve host yeniden atama servisi. `custom_proxy_pages` tablosunu ilk kullanımda otomatik (`ensureTable()`) oluşturur; `backend/migrations/` dizinine dokunmaz.
- `backend/custom/routes.js` — `/api/custom/proxy-pages` Express rotaları (RBAC: `proxy_hosts:list` / `proxy_hosts:create`).
- `frontend/src/custom/` — Sayfa sekmeleri (`ProxyPageTabs.tsx`), yönetim modalı (`ProxyPagesModal.tsx`), host form alanları (`ProxyHostMetaFields.tsx`), renkli string index rozeti (`ColoredIndexBadge.tsx`), API/hook'lar, TR/EN çeviriler (`i18n.ts`) ve yardımcı tipler (`types.ts`).
- `scripts/sync-upstream.sh` — Güvenli upstream güncelleme/merge + doğrulama scripti.
- `Dockerfile.3tech` ve `docker-compose.3tech.yml` — Üretim build ve çalışma yapılandırması.

Upstream tarafında yalnızca **5 dosya** üzerinde `[3TECH-CUSTOM]` etiketli minimal kancalar (hook) bulunur:

1. `backend/routes/main.js` — `/custom` alt yolunu bağlar.
2. `frontend/src/pages/Nginx/ProxyHosts/TableWrapper.tsx` — Sayfa sekmeleri, `?page=<slug>` URL senkronizasyonu ve tüm sayfalarda çapraz arama.
3. `frontend/src/pages/Nginx/ProxyHosts/Table.tsx` — Renkli string index sütunu ve çapraz aramada sayfa rozeti.
4. `frontend/src/modals/ProxyHostModal.tsx` — Host için sayfa seçimi ve renkli string index düzenleyici (`meta.proxyPageId` / `meta.proxyIndexes`).
5. `frontend/src/components/SiteFooter.tsx` — Güncelleme webhook'u yapılandırılmışsa admin için tek tıkla "Şimdi Güncelle" butonunu gösterir.

> **Neden upstream dosyaları bozulmaz?**
> - `backend/migrations/` ve `setting` tablosuna dokunulmaz.
> - `frontend/src/locale/src/*.json` (26 dil dosyası) değiştirilmez; özel etiketler `frontend/src/custom/i18n.ts` içinde yönetilir.
> - Host başına sayfa ve renkli indeksler NPM'in mevcut `proxy_host.meta` JSON alanında saklanır ve `internalNginx.configure` tarafından korunur.

## Özellikler (Proxy Hosts)

- **Tekli Sayfa Yönetimi**: Her Proxy Host bir sayfaya atanır. Atanmamış veya silinen sayfaya ait hostlar otomatik olarak **ilk (varsayılan)** sayfada görünür.
- **URL Parametresi**: `/nginx/proxy` açıldığında varsayılan ilk sayfa seçilir ve URL `?page=<slug>` ile senkronize edilir. Sekme değiştirildiğinde URL güncellenir; `?page=<slug>` linkleri doğrudan ilgili sayfayı açar.
- **Sayfa Rengi & Sıralama**: Her sayfaya renk, isim ve Türkçe uyumlu slug atanabilir. Sayfa sırası değiştirildiğinde yeni ilk sayfa varsayılan sayfa olur. Son kalan sayfa silinemez; bir sayfa silindiğinde hostlar otomatik olarak yeni ilk sayfaya taşınır.
- **Tüm Sayfalarda Arama**: Arama kutusu boşken yalnızca aktif sayfadaki hostlar listelenir. Arama yapıldığında veya bir renkli indeks rozetine tıklandığında **tüm sayfalarda** domain, forward host, port, renkli indeks metni ve sayfa adına göre arama yapılır ve her sonuçta ait olduğu sayfanın renkli rozeti gösterilir.
- **Renkli String İndeksler**: Hostlara 0..N adet renkli metin etiketi (`PROD`, `API`, `V2` vb.) eklenebilir, hızlı seçim önerilerinden tek tıkla tekrar kullanılabilir ve tabloda tıklanarak filtrelenebilir.

## Upstream Güncelleme (Sync)

Yeni bir Nginx Proxy Manager sürümü çıktığında (ör. `v2.18.0`):

```bash
./scripts/sync-upstream.sh v2.18.0
```

Parametre verilmezse en son upstream tag'i otomatik seçilir. Script:
1. Çalışma dizininin temiz olduğunu doğrular.
2. `upstream` tag ve ref'lerini çeker (`git fetch upstream --tags`).
3. `backup/pre-sync-<zaman>` güvenlik dalı oluşturur.
4. Hedef sürümü `main` dalına merge eder. Çakışma olursa yalnızca `[3TECH-CUSTOM]` işaretli 4 dosyaya bakmanız yeterlidir.
5. Backend ve frontend test, şema doğrulama, locale kontrolü, lint ve build adımlarını çalıştırır.

## Sürüm Damgalama & Tek Tıkla Güncelleme (Watchtower / Webhook)

- `Dockerfile.3tech` build sırasında `.version` (`2.17.1`) değerini `/app/package.json` içine otomatik işler; böylece footer ve `GET /api/version/check` yanlış `v2.0.0 → v2.17.1` uyarısı üretmez.
- Admin kullanıcılar için opsiyonel tek tıkla uzaktan güncelleme desteklenir (`backend/custom/updater.js`):
  - `GET /api/custom/update/status` (`settings:update` izni) → `{ enabled }`
  - `POST /api/custom/update/trigger` (`settings:update` izni) → `UPDATE_WEBHOOK_URL` adresine sunucu tarafından `POST` gönderir (opsiyonel `UPDATE_WEBHOOK_TOKEN` Bearer başlığı tarayıcıya hiç gönderilmez).

### Registry Push & Watchtower Kurulumu

```bash
# 1. Özel imajı build edip registry'ye gönderin
IMAGE_NAME=ghcr.io/orginiz/3tech-nginx-proxy-manager:latest ./scripts/build-and-push.sh

# 2. Sunucuda Watchtower profili ile başlatın (docker-compose.3tech.yml içinde image'ı kendi registry imajınızla eşleyin)
export UPDATE_WEBHOOK_URL=http://watchtower:8080/v1/update
export UPDATE_WEBHOOK_TOKEN=guclu-bir-token
docker compose -f docker-compose.3tech.yml --profile autoupdate up -d
```

Bu kurulumda yeni bir sürüm çıktığında admin arayüzünün alt bilgisindeki **Şimdi Güncelle** butonu Watchtower HTTP API'sini tetikler ve SSH gerekmeden yeni imajı çeker.

## Docker ile Çalıştırma

```bash
docker compose -f docker-compose.3tech.yml up -d --build
```

## Yerel Test ve Doğrulama

```bash
# Backend
cd backend
yarn test && yarn validate-schema && yarn lint

# Frontend
cd frontend
yarn test -- --run && node check-locales.cjs && yarn lint && yarn build
```
