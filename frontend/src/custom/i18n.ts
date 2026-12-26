import { intl } from "src/locale";

const EN = {
	"pages.manage": "Manage Pages",
	"pages.title": "Proxy Host Pages",
	"pages.default": "Default",
	"pages.urlParam": "URL parameter",
	"pages.empty": "No pages found.",
	"pages.add": "Add Page",
	"pages.edit": "Edit Page",
	"pages.name": "Page Name",
	"pages.namePlaceholder": "e.g. Production, Internal, Staging",
	"pages.slug": "URL Slug",
	"pages.slugPlaceholder": "e.g. production",
	"pages.color": "Page Color",
	"pages.preview": "Tab Preview",
	"pages.save": "Save Page",
	"pages.create": "Create Page",
	"pages.cancel": "Cancel",
	"pages.close": "Close",
	"pages.moveUp": "Move up (earlier / default)",
	"pages.moveDown": "Move down",
	"pages.delete": "Delete Page",
	"pages.deleteLastDisabled": "At least one page must remain.",
	"pages.deleteConfirmTitle": 'Delete page "{name}"?',
	"pages.deleteConfirmBody":
		'Hosts assigned to this page ({count}) will be moved automatically to "{fallback}".',
	"pages.deleteConfirmAction": "Confirm Delete",
	"pages.hostsCount": "{count} hosts",
	"pages.nameRequired": "Page name is required.",
	"pages.column": "Page",
	"pages.selectLabel": "Page",
	"pages.selectHelp": "Controls which tab displays this host by default. Unassigned hosts appear in the first page.",
	"pages.crossPageSearching": "Searching across all pages",
	"pages.crossPageResults": "{count} match(es) found",
	"pages.clearFilter": "Clear",
	"pages.filterByIndex": "Indexes",
	"indexes.column": "Indexes",
	"indexes.label": "Colored String Indexes",
	"indexes.placeholder": "Add index label (e.g. PROD, API, V2) and press Enter",
	"indexes.add": "Add",
	"indexes.suggestions": "Quick add from existing indexes:",
	"indexes.remove": "Remove index {text}",
	"indexes.help": "Optional colored text tags shown in the Proxy Hosts table and included in cross-page search.",
	"indexes.colorPicker": "Pick index color",
} as const;

const TR: Record<keyof typeof EN, string> = {
	"pages.manage": "Sayfaları Yönet",
	"pages.title": "Proxy Host Sayfaları",
	"pages.default": "Varsayılan",
	"pages.urlParam": "URL parametresi",
	"pages.empty": "Henüz sayfa yok.",
	"pages.add": "Sayfa Ekle",
	"pages.edit": "Sayfayı Düzenle",
	"pages.name": "Sayfa Adı",
	"pages.namePlaceholder": "örn. Canlı, İç Ağ, Test",
	"pages.slug": "URL Slug",
	"pages.slugPlaceholder": "örn. canli",
	"pages.color": "Sayfa Rengi",
	"pages.preview": "Sekme Önizleme",
	"pages.save": "Sayfayı Kaydet",
	"pages.create": "Sayfa Oluştur",
	"pages.cancel": "İptal",
	"pages.close": "Kapat",
	"pages.moveUp": "Yukarı taşı (önce / varsayılan)",
	"pages.moveDown": "Aşağı taşı",
	"pages.delete": "Sayfayı Sil",
	"pages.deleteLastDisabled": "En az bir sayfa kalmalıdır.",
	"pages.deleteConfirmTitle": '"{name}" sayfası silinsin mi?',
	"pages.deleteConfirmBody":
		'Bu sayfadaki hostlar ({count}) otomatik olarak "{fallback}" sayfasına taşınacaktır.',
	"pages.deleteConfirmAction": "Silmeyi Onayla",
	"pages.hostsCount": "{count} host",
	"pages.nameRequired": "Sayfa adı zorunludur.",
	"pages.column": "Sayfa",
	"pages.selectLabel": "Sayfa",
	"pages.selectHelp":
		"Bu hostun hangi sekmede görüneceğini belirler. Atanmamış hostlar ilk sayfada görünür.",
	"pages.crossPageSearching": "Tüm sayfalarda aranıyor",
	"pages.crossPageResults": "{count} eşleşme bulundu",
	"pages.clearFilter": "Temizle",
	"pages.filterByIndex": "İndeksler",
	"indexes.column": "İndeksler",
	"indexes.label": "Renkli Metin İndeksleri",
	"indexes.placeholder": "İndeks metni yazın (örn. PROD, API, V2) ve Enter'a basın",
	"indexes.add": "Ekle",
	"indexes.suggestions": "Mevcut indekslerden hızlı ekle:",
	"indexes.remove": "{text} indeksini kaldır",
	"indexes.help": "Proxy Hosts tablosunda gösterilen ve tüm sayfalarda aramaya dahil edilen renkli etiketler.",
	"indexes.colorPicker": "İndeks rengi seç",
};

export type CustomTranslationKey = keyof typeof EN;

export function ct(key: CustomTranslationKey, vars?: Record<string, string | number>): string {
	const isTurkish = (intl?.locale || "").toLowerCase().startsWith("tr");
	const template = isTurkish ? TR[key] : EN[key];
	if (!vars) {
		return template;
	}
	return template.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `{${name}}`));
}
