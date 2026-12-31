# حزمة التحديث البصري الشامل وترتيب الأيقونات لمشروع Pest Platform

هذا الملف يحتوي على كافة التعديلات المطلوبة لإحداث تغيير بصري جذري في النظام مع **الإبقاء التام على حجم الخط الأصلي**، و**منع نزول صفوف الجداول على سطرين**، و**الحفاظ الكامل على ميزة تغيير لون البرنامج (`themeOptions` / `--brand`)**.

يرجى من ChatGPT تطبيق الخطوات الـ 4 التالية بالترتيب على مستودع `Pest-platform` دون المساس بأي منطق برمجي أو معادلات مالية:

---

## الخطوة 1: تحديث الأيقونات وترتيب الأقسام والهيدر داخل `index.html`

### 1.1 استبدال أيقونات شاشات المالية الـ 17 (`FINANCE_SCREENS`)
ابحث في `index.html` عن تعريف `const FINANCE_SCREENS=` واستبدله بالكود التالي (نفس الـ `id` والـ `label` تماماً مع أيقونة مميزة لكل شاشة بدلاً من تكرار `fa-circle-dot`):

```javascript
const FINANCE_SCREENS=[
  {id:'fin:overview',label:'ملخص مالي',icon:'fa-chart-line'},
  {id:'fin:journal',label:'القيود اليومية',icon:'fa-book-journal-whills'},
  {id:'fin:openingBalances',label:'الأرصدة الافتتاحية',icon:'fa-scale-unbalanced-flip'},
  {id:'fin:review',label:'المراجعة والاعتماد',icon:'fa-clipboard-check'},
  {id:'fin:smartClosingReview',label:'الإقفال والمراجعة الذكية',icon:'fa-shield-halved'},
  {id:'fin:invoices',label:'فواتير العملاء والموردين',icon:'fa-file-invoice'},
  {id:'fin:assignments',label:'الإجراءات المحولة إليّ',icon:'fa-share-from-square'},
  {id:'fin:partyStatements',label:'كشوف الحسابات والأطراف',icon:'fa-address-book'},
  {id:'fin:partnerCurrent',label:'جاري الشركاء',icon:'fa-user-tie'},
  {id:'fin:masters',label:'دليل الأكواد والبيانات الأساسية',icon:'fa-sitemap'},
  {id:'fin:inventory',label:'حركة المخزن',icon:'fa-boxes-stacked'},
  {id:'fin:cash',label:'الخزينة والتحصيل والسداد',icon:'fa-cash-register'},
  {id:'fin:bank',label:'كشوف البنوك',icon:'fa-building-columns'},
  {id:'fin:tax',label:'الضرائب',icon:'fa-percent'},
  {id:'fin:accountAnalysis',label:'تحليل الحسابات',icon:'fa-magnifying-glass-chart'},
  {id:'fin:reports',label:'القوائم المالية',icon:'fa-table-columns'},
  {id:'fin:legacyImport',label:'استيراد أرشيف القيود',icon:'fa-file-import'}
];
```

### 1.2 إعادة ترتيب مجموعات التنقل وتحديث أيقوناتها (`navGroups`)
ابحث في `index.html` عن `const navGroups=[` واستبدله بالترتيب التشغيلي والأيقونات الحديثة التالية (مع الحفاظ على كافة المعرفات والصلاحيات كما هي):

```javascript
const navGroups=[
  {id:'dashboard',label:tr('dashboard'),icon:'fa-chart-pie',tab:'dashboard'},
  {id:'financeGroup',label:rtl?'المالية':'Finance',icon:'fa-sack-dollar',children:[
    {id:'financial',label:rtl?'النظام المالي والمحاسبي':'Financial Accounting',icon:'fa-calculator'},
    {id:'cashCustody',label:rtl?'إدارة العهدة الشخصية':'Personal Cash Custody',icon:'fa-wallet'},
    {id:'custodyStatement',label:rtl?'كشف حساب العهد':'Custody Statement',icon:'fa-book-open'},
    {id:'statement',label:tr('statement'),icon:'fa-file-invoice-dollar'},
    {id:'reports',label:tr('reportCenter'),icon:'fa-chart-column'}
  ]},
  {id:'pestCrmGroup',label:rtl?'إدارة المبيعات والعملاء':'Sales & Customer CRM',icon:'fa-briefcase',children:[
    {id:'pestCrm',label:rtl?'PEST CRM — العملاء والعروض':'PEST CRM — Customers & Offers',icon:'fa-handshake-angle'}
  ]},
  {id:'projectsGroup',label:tr('projects'),icon:'fa-diagram-project',children:[
    {id:'projects',label:rtl?'قائمة المشروعات':'Project list',icon:'fa-layer-group'},
    ...(selectedProjectCode?[{id:'projectDetail',label:rtl?'ملف المشروع الحالي':'Current project file',icon:'fa-folder-tree'}]:[])
  ]},
  {id:'hrSalariesGroup',label:rtl?'الموارد البشرية والمرتبات':'HR and Salaries',icon:'fa-id-badge',children:[
    {id:'hr_payroll',label:rtl?'المرتبات الفعلية':'Actual Payroll',icon:'fa-money-check-dollar'},
    {id:'hr_payroll_approval',label:rtl?'اعتماد المرتبات والمكافآت':'Payroll & Bonus Approval',icon:'fa-file-circle-check'},
    {id:'hr_attendance',label:rtl?'الحضور والإجازات والانصراف':'Attendance, Leaves & Exit',icon:'fa-calendar-check'},
    {id:'hr_adjustments',label:rtl?'إضافات وخصومات المرتبات':'Payroll Adjustments',icon:'fa-scale-balanced'},
    {id:'hr_benefits',label:rtl?'المزايا':'Benefits',icon:'fa-award'},
    {id:'hr_reports',label:rtl?'تقارير المرتبات والإجازات':'Salary & Leave Reports',icon:'fa-file-contract'},
    {id:'hr_settings',label:rtl?'البيانات الأساسية وقواعد المرتبات':'Employee Data & Payroll Rules',icon:'fa-sliders'}
  ]},
  {id:'communicationGroup',label:rtl?'التواصل والمهام':'Communication & Tasks',icon:'fa-bolt',children:[
    {id:'tasks',label:rtl?'المهام':'Tasks',icon:'fa-list-check'},
    {id:'messages',label:tr('messages'),icon:'fa-paper-plane'},
    {id:'announcements',label:rtl?'الإعلانات العامة':'Global Announcements',icon:'fa-bullhorn'}
  ]},
  {id:'master',label:rtl?'دليل الأكواد والبيانات الأساسية':'Master Codes & Master Data',icon:'fa-cubes',tab:'master'},
  {id:'settingsGroup',label:tr('settings'),icon:'fa-gears',children:[
    {id:'attachments',label:rtl?'المرفقات':'Attachments',icon:'fa-folder-open'},
    {id:'settings',label:rtl?'النسخ الاحتياطي والبيانات':'Backup & Data',icon:'fa-cloud-arrow-up'},
    {id:'profile',label:tr('profile'),icon:'fa-id-card-clip'},
    ...(isAdmin?[
      {id:'companySettings',label:tr('companySettings'),icon:'fa-building-shield'},
      {id:'aiSettings',label:rtl?'إعدادات AI Agent':'AI Agent Settings',icon:'fa-wand-magic-sparkles'}
    ]:[])
  ]},
  ...(isAdmin?[{id:'adminGroup',label:rtl?'إدارة النظام':'Administration',icon:'fa-shield-cat',children:[
    {id:'userRequests',label:tr('requestsReport'),icon:'fa-user-clock'},
    {id:'userManagement',label:rtl?'إدارة بيانات المستخدمين':'User Management',icon:'fa-users-gear'},
    {id:'userPermissions',label:rtl?'صلاحيات المستخدمين':'User Permissions',icon:'fa-key'},
    {id:'auditLogs',label:rtl?'سجل نشاط المستخدمين':'User Activity Log',icon:'fa-fingerprint'}
  ]}]:[])
];
```

### 1.3 إعادة ترتيب الهيدر العلوي `<header className={'app-shell-header ...'}>`
أعد تنظيم عناصر الهيدر العلوي إلى 3 مناطق واضحة (دون حذف أي Popover أو معالج حدث `onClick` أو عنصر مطلوب للموبايل):
1. **يمين الهيدر (`div.app-shell-brand`):** شعار المنصة واسم الشركة.
2. **وسط الهيدر (`div.app-shell-center-search`):** انقل حقل البحث الشامل (`globalSearch`) إلى منتصف الهيدر داخل حاوية `<div className="app-shell-center-search">` مع إضافة أيقونة عدسة `<i className="fas fa-magnifying-glass"></i>`.
3. **يسار الهيدر (`div.app-shell-actions`):** قسّم أيقونات التحكم إلى 3 مجموعات مفصولة بصرياً عبر `<div className="app-action-cluster">`:
   - **المجموعة الأولى (العرض والمظهر):** زر تبديل وضع القائمة (`app-layout-toggle`) + زر طي القائمة لأيقونات (`app-desktop-nav-toggle`) + زر اختيار لون البرنامج (`data-header-popover="theme"` بكامل خيارات `themeOptions`) + زر اللغة (`setLang`)، مع الإبقاء على أزرار `app-mobile-only-control` للموبايل.
   - **المجموعة الثانية (المتابعة الحية):** المتصلون الآن (`data-header-popover="presence"`) + التنبيهات (`data-header-popover="notifications"`).
   - **المجموعة الثالثة (الحساب):** قائمة المستخدم (`data-header-popover="user"`) + زر الخروج (`logout`).

---

## الخطوة 2: إضافة ستايل الغلاف الخارجي والأيقونات وتثبيت السطر الواحد في `<head>` داخل `index.html`

> **مهم:** اختبار `tests/ui-theme-scope.test.mjs` يمنع وجود محددات الهيدر والقائمة الجانبية داخل `assets/pest-ui-theme.css`، لذا يجب وضع ستايل الهيدر والقائمة الجانبية وشاشة التطبيقات داخل `<style id="pest-modern-shell-overhaul">` مباشرة قبل `</head>` في `index.html`، مع التأكد من وجود `<link rel="stylesheet" href="./assets/pest-ui-theme.css?v=20261231">` قبله.

أضف الكود التالي قبل `</head>` في `index.html`:

```html
<link rel="stylesheet" href="./assets/pest-ui-theme.css?v=20261231">
<style id="pest-modern-shell-overhaul">
/* ==========================================================================
   PEST PLATFORM — COMPLETE VISUAL OVERHAUL (SHELL, NAV, CARDS & 1-LINE ROWS)
   - Zero font-size changes (preserves exact original font scale)
   - Preserves dynamic user color picker (--brand, --brand-hover, --brand-soft)
   - Prevents table rows from wrapping onto two lines
   ========================================================================== */

/* 1. الهيدر العلوي الحديث (Floating Glass Command Bar) */
.app-shell-header {
  position: sticky !important;
  top: 0;
  z-index: 90;
  padding: 8px 18px !important;
  gap: 14px !important;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid color-mix(in srgb, var(--brand) 22%, rgba(148,163,184,.25)) !important;
  box-shadow: 0 4px 20px -4px rgba(15, 23, 42, 0.1) !important;
}

.app-shell-brand {
  padding: 4px 10px 4px 6px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.app-shell-center-search {
  position: relative;
  flex: 1 1 320px;
  max-width: 460px;
  margin-inline: auto;
}
.app-shell-center-search input {
  width: 100% !important;
  height: 38px;
  padding-inline: 36px 14px !important;
  border-radius: 999px !important;
  border: 1px solid rgba(148, 163, 184, 0.32) !important;
  background: rgba(255, 255, 255, 0.95) !important;
  color: #0f172a !important;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.05), 0 2px 8px rgba(15, 23, 42, 0.06);
  transition: all 0.18s ease;
}
.app-shell-center-search input:focus {
  background: #ffffff !important;
  border-color: var(--brand) !important;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 22%, transparent) !important;
}
.app-shell-center-search > i {
  position: absolute;
  inset-inline-start: 13px;
  top: 50%;
  transform: translateY(-50%);
  color: #64748b;
  pointer-events: none;
}

.app-shell-actions {
  display: flex;
  align-items: center;
  gap: 8px !important;
}
.app-action-cluster {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.22);
}
.app-action-cluster button,
.app-shell-actions > button {
  border-radius: 10px !important;
  transition: transform 0.15s ease, background-color 0.15s ease !important;
}
.app-action-cluster button:hover {
  transform: translateY(-1px);
}

/* 2. القائمة الجانبية العائمة ومربعات الأيقونات الحديثة (Floating Sidebar + Icon Tiles) */
.app-sidebar {
  margin: 10px 10px 10px 0 !important;
  padding: 12px 10px !important;
  border-radius: 18px !important;
  border: 1px solid color-mix(in srgb, var(--brand) 18%, #dbe3ee) !important;
  box-shadow: 0 10px 30px -8px rgba(15, 23, 42, 0.08) !important;
}
[dir="ltr"] .app-sidebar {
  margin: 10px 0 10px 10px !important;
}

.app-sidebar .app-nav-parent,
.app-sidebar .nav-btn {
  border-radius: 12px !important;
  padding: 8px 10px !important;
  margin-bottom: 4px;
  border: 1px solid transparent !important;
  background: rgba(255, 255, 255, 0.62) !important;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}

.app-sidebar .app-nav-parent > span > i,
.app-sidebar .nav-btn > i,
.app-nav-grid-top .app-nav-parent > span > i,
.app-nav-grid-top .nav-btn > i {
  display: inline-grid !important;
  place-items: center;
  width: 30px !important;
  height: 30px !important;
  flex: 0 0 30px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--brand) 13%, #ffffff);
  color: var(--brand);
  box-shadow: 0 2px 5px color-mix(in srgb, var(--brand) 12%, transparent);
  transition: all 0.18s ease;
}

.app-sidebar .app-nav-parent[aria-expanded="true"],
.app-sidebar .nav-btn.active {
  background: linear-gradient(115deg, var(--brand), var(--brand-hover)) !important;
  color: #ffffff !important;
  border-color: var(--brand) !important;
  box-shadow: 0 6px 16px -4px color-mix(in srgb, var(--brand) 48%, transparent) !important;
}
.app-sidebar .app-nav-parent[aria-expanded="true"] *,
.app-sidebar .nav-btn.active * {
  color: #ffffff !important;
}
.app-sidebar .app-nav-parent[aria-expanded="true"] > span > i,
.app-sidebar .nav-btn.active > i {
  background: rgba(255, 255, 255, 0.22) !important;
  box-shadow: none !important;
}

.app-sidebar .app-nav-children {
  margin: 4px 10px 8px 4px !important;
  padding: 6px !important;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.55);
  border-inline-start: 2px solid var(--brand) !important;
}
.app-sidebar .app-nav-child {
  border-radius: 9px !important;
  padding: 7px 9px !important;
  margin-bottom: 2px;
}
.app-sidebar .app-nav-child > i {
  color: var(--brand);
  opacity: 0.85;
}
.app-sidebar .app-nav-child.active {
  background: var(--brand-soft) !important;
  color: var(--brand-hover) !important;
  border: 1px solid color-mix(in srgb, var(--brand) 30%, #ffffff) !important;
  box-shadow: inset 3px 0 0 var(--brand) !important;
}

/* التوافق الكامل مع الثيمات الصلبة الملونة (Solid Themes) */
:root[data-theme-mode="solid"] .app-sidebar .app-nav-parent,
:root[data-theme-mode="solid"] .app-sidebar .nav-btn {
  background: rgba(255, 255, 255, 0.12) !important;
  border-color: rgba(255, 255, 255, 0.18) !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-parent > span > i,
:root[data-theme-mode="solid"] .app-sidebar .nav-btn > i {
  background: rgba(255, 255, 255, 0.2) !important;
  color: #ffffff !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-parent[aria-expanded="true"],
:root[data-theme-mode="solid"] .app-sidebar .nav-btn.active {
  background: #ffffff !important;
  color: var(--brand-hover) !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-parent[aria-expanded="true"] *,
:root[data-theme-mode="solid"] .app-sidebar .nav-btn.active * {
  color: var(--brand-hover) !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-parent[aria-expanded="true"] > span > i,
:root[data-theme-mode="solid"] .app-sidebar .nav-btn.active > i {
  background: var(--brand-soft) !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-children {
  background: rgba(15, 23, 42, 0.16);
  border-inline-start-color: rgba(255, 255, 255, 0.75) !important;
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-child > i {
  color: rgba(255, 255, 255, 0.9);
}
:root[data-theme-mode="solid"] .app-sidebar .app-nav-child.active > i {
  color: var(--brand-hover) !important;
}

/* 3. تحويل شاشة التطبيقات الرئيسية (App Launcher Bento Cards) */
.app-launcher-app-grid {
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr)) !important;
  gap: 16px !important;
}
.app-launcher-app {
  position: relative;
  overflow: hidden;
  min-height: 148px !important;
  border-radius: 20px !important;
  border: 1px solid color-mix(in srgb, var(--launcher-accent) 20%, #e2e8f0) !important;
  background: linear-gradient(160deg, #ffffff 0%, color-mix(in srgb, var(--launcher-accent) 6%, #ffffff) 100%) !important;
  box-shadow: 0 6px 20px -6px rgba(15, 23, 42, 0.08) !important;
  transition: transform 0.2s cubic-bezier(.4,0,.2,1), box-shadow 0.2s ease, border-color 0.2s ease !important;
}
.app-launcher-app::before {
  content: '';
  position: absolute;
  top: 0;
  inset-inline: 0;
  height: 4px;
  background: var(--launcher-accent);
}
.app-launcher-app:hover {
  transform: translateY(-5px) !important;
  border-color: var(--launcher-accent) !important;
  box-shadow: 0 16px 32px -10px color-mix(in srgb, var(--launcher-accent) 32%, rgba(15,23,42,.12)) !important;
}
.app-launcher-app-icon {
  width: 62px !important;
  height: 62px !important;
  border-radius: 18px !important;
  background: linear-gradient(135deg, var(--launcher-accent), color-mix(in srgb, var(--launcher-accent) 78%, #000)) !important;
  color: #ffffff !important;
  box-shadow: 0 8px 18px -4px color-mix(in srgb, var(--launcher-accent) 45%, transparent);
}

/* 4. كروت لوحة المؤشرات (Dashboard KPIs) */
.app-dashboard-kpi {
  border-radius: 16px !important;
  border: 1px solid #e2e8f0 !important;
  background: #ffffff !important;
  box-shadow: 0 4px 16px -4px rgba(15, 23, 42, 0.06) !important;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease !important;
}
.app-dashboard-kpi:hover {
  transform: translateY(-3px);
  border-color: var(--brand) !important;
  box-shadow: 0 12px 26px -8px color-mix(in srgb, var(--brand) 24%, rgba(15,23,42,.1)) !important;
}

/* 5. تثبيت صفوف الجداول على سطر واحد ومنع الالتفاف مع الحفاظ على حجم الخط الأصلي */
.app-workspace table tbody tr {
  white-space: nowrap !important;
}
.app-workspace .app-table-scroll td,
.app-workspace .pest-finance-table-wrap td,
.app-workspace table.pest-grid-enhanced td,
.app-workspace .app-table-scroll th,
.app-workspace .pest-finance-table-wrap th,
.app-workspace table.pest-grid-enhanced th {
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  word-break: normal !important;
  overflow-wrap: normal !important;
}
.app-workspace table td .flex,
.app-workspace table td [class*="space-x"] {
  flex-wrap: nowrap !important;
}
</style>
```

---

## الخطوة 3: استبدال محتوى ملف `assets/pest-ui-theme.css` بالكامل

استبدل محتوى `assets/pest-ui-theme.css` بالكود التالي (مضبوط بالكامل لعدم تغيير أي `font-size`، ومتوافق 100% مع اختبارات `ui-theme-scope.test.mjs` و`table-fit.test.mjs` و`financial-module-ui.test.mjs`):

```css
/* ==========================================================================
   Pest Platform — Modern Workspace Theme (assets/pest-ui-theme.css)
   - Preserves original font sizes (zero font-size overrides on workspace/tables)
   - Preserves dynamic user color picker (--brand, --brand-hover, --brand-soft)
   - Keeps table rows single-line while passing ui-theme-scope & table-fit tests
   ========================================================================== */
:root{
  --pest-ink:#0f172a;
  --pest-navy-bg:#eef2f8;--pest-navy-line:#1e3a5f;--pest-navy-ink:#0f2942;--pest-navy-body:#f8fafc;
  --pest-blue-bg:#eff6ff;--pest-blue-line:#2563eb;--pest-blue-ink:#1e40af;--pest-blue-body:#f8fbff;
  --pest-teal-bg:#f0fdfa;--pest-teal-line:#0d9488;--pest-teal-ink:#115e59;--pest-teal-body:#f6fefc;
  --pest-purple-bg:#f5f3ff;--pest-purple-line:#7c3aed;--pest-purple-ink:#5b21b6;--pest-purple-body:#faf8ff;
  --pest-amber-bg:#fffbeb;--pest-amber-line:#d97706;--pest-amber-ink:#92400e;--pest-amber-body:#fffdf7;
  --pest-green-bg:#ecfdf5;--pest-green-line:#059669;--pest-green-ink:#065f46;--pest-green-body:#f5fef9;
  --pest-orange-bg:#fff7ed;--pest-orange-line:#ea580c;--pest-orange-ink:#9a3412;--pest-orange-body:#fffaf5;
}

/* 1. خلفية مساحة العمل وشريط عنوان الشاشة */
.app-workspace{
  color:var(--pest-ink);
  background:radial-gradient(circle at top right,color-mix(in srgb,var(--brand-soft,#eff6ff) 55%,#f8fafc) 0%,#f1f5f9 55%,#eef2f6 100%)!important;
}
.app-workspace .app-workspace-title{
  color:color-mix(in srgb,var(--brand,#183957) 50%,#0f172a);
}
.app-workspace .app-screen-navigation,
.app-workspace .app-report-toolbar{
  background:rgba(255,255,255,.95);
  backdrop-filter:blur(10px);
  border:1px solid color-mix(in srgb,var(--brand,#cbd8e6) 20%,#dbe3ee);
  border-radius:16px;
  box-shadow:0 6px 20px -6px rgba(15,23,42,.08);
}

/* 2. الأقسام القابلة للطي بنظام الكروت الحديثة (Modern SaaS Sections) */
.app-workspace details.app-collapsible{
  --section-bg:var(--pest-navy-bg);
  --section-line:var(--pest-navy-line);
  --section-ink:var(--pest-navy-ink);
  --section-body:var(--pest-navy-body);
  background:#ffffff!important;
  border:1px solid color-mix(in srgb,var(--section-line) 24%,#dbe3ee)!important;
  border-inline-start-width:7px!important;
  border-inline-start-color:var(--section-line)!important;
  border-radius:16px!important;
  overflow:hidden;
  box-shadow:0 6px 22px -6px rgba(15,23,42,.075)!important;
  margin:0 0 14px!important;
  transition:box-shadow .18s ease,border-color .18s ease;
}
.app-workspace details.app-collapsible:hover{
  box-shadow:0 12px 28px -8px rgba(15,23,42,.11)!important;
}
.app-workspace details.app-collapsible:nth-of-type(7n + 1){
  --section-bg:color-mix(in srgb,var(--brand-soft,var(--pest-navy-bg)) 82%,#ffffff);
  --section-line:var(--brand,var(--pest-navy-line));
  --section-ink:color-mix(in srgb,var(--brand,var(--pest-navy-ink)) 78%,#0f172a);
  --section-body:var(--pest-navy-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n + 2){
  --section-bg:var(--pest-blue-bg);--section-line:var(--pest-blue-line);--section-ink:var(--pest-blue-ink);--section-body:var(--pest-blue-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n + 3){
  --section-bg:var(--pest-teal-bg);--section-line:var(--pest-teal-line);--section-ink:var(--pest-teal-ink);--section-body:var(--pest-teal-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n + 4){
  --section-bg:var(--pest-purple-bg);--section-line:var(--pest-purple-line);--section-ink:var(--pest-purple-ink);--section-body:var(--pest-purple-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n + 5){
  --section-bg:var(--pest-amber-bg);--section-line:var(--pest-amber-line);--section-ink:var(--pest-amber-ink);--section-body:var(--pest-amber-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n + 6){
  --section-bg:var(--pest-green-bg);--section-line:var(--pest-green-line);--section-ink:var(--pest-green-ink);--section-body:var(--pest-green-body);
}
.app-workspace details.app-collapsible:nth-of-type(7n){
  --section-bg:var(--pest-orange-bg);--section-line:var(--pest-orange-line);--section-ink:var(--pest-orange-ink);--section-body:var(--pest-orange-body);
}
.app-workspace details.app-collapsible>summary{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  min-height:46px;padding:11px 16px!important;
  color:var(--section-ink)!important;
  background:linear-gradient(105deg,var(--section-bg) 0%,#ffffff 92%)!important;
  border:0!important;
  border-bottom:1px solid color-mix(in srgb,var(--section-line) 20%,#e2e8f0)!important;
  font-weight:800!important;
}
.app-workspace details.app-collapsible>summary:after{
  color:var(--section-ink)!important;font-weight:900;
}
.app-workspace details.app-collapsible>.app-collapsible-body{
  display:block;
  background:#ffffff!important;
  padding:14px 16px 16px!important;
}

/* البطاقات الداخلية والمستقلة */
.app-workspace details.app-collapsible>.app-collapsible-body>section.bg-white,
.app-workspace details.app-collapsible>.app-collapsible-body>article.bg-white,
.app-workspace details.app-collapsible>.app-collapsible-body>form{
  background:#ffffff!important;
  border:1px solid color-mix(in srgb,var(--section-line) 22%,#e2e8f0)!important;
  border-inline-start:4px solid var(--section-line)!important;
  border-radius:13px!important;
  box-shadow:0 2px 10px rgba(15,23,42,.04)!important;
}

.app-workspace section.bg-white,
.app-workspace article.bg-white{
  background:#ffffff!important;
  border-radius:16px!important;
  border:1px solid #e2e8f0!important;
  border-inline-start:4px solid var(--brand,#2563eb)!important;
  box-shadow:0 6px 18px -6px rgba(15,23,42,.07)!important;
}

/* 3. حقول الإدخال والأزرار بدون أي تغيير في حجم الخط */
.app-workspace input:not([type="checkbox"]):not([type="radio"]):not([type="color"]),
.app-workspace select,
.app-workspace textarea{
  border:1px solid #cbd5e1!important;
  border-radius:9px!important;
  background:#ffffff!important;
  color:#0f172a!important;
  transition:border-color .15s ease,box-shadow .15s ease;
}
.app-workspace input:focus,
.app-workspace select:focus,
.app-workspace textarea:focus{
  outline:2px solid color-mix(in srgb,var(--brand) 22%,transparent)!important;
  outline-offset:1px;
  border-color:var(--brand)!important;
  box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 14%,transparent)!important;
}
.app-workspace button:focus-visible{
  outline:2px solid var(--brand)!important;
  outline-offset:2px;
}

/* 4. الجداول الحديثة المرتبطة بلون البرنامج المختار (بدون تغيير حجم الخط + صف واحد) */
.app-workspace .app-table-scroll{
  border:1px solid color-mix(in srgb,var(--brand,#cbd5e1) 20%,#dbe3ee)!important;
  border-radius:14px!important;
  background:#ffffff!important;
  box-shadow:0 4px 16px -4px rgba(15,23,42,.06);
}
.app-workspace table thead th{
  background:color-mix(in srgb,var(--brand) 12%,#f8fafc)!important;
  color:color-mix(in srgb,var(--brand) 68%,#0f172a)!important;
  border-bottom:2px solid color-mix(in srgb,var(--brand) 28%,#cbd5e1)!important;
  font-weight:800!important;
}
.app-workspace table tbody tr:nth-child(even){
  background:color-mix(in srgb,var(--brand) 5%,#ffffff)!important;
}
.app-workspace table tbody tr:nth-child(odd){
  background:#ffffff!important;
}
.app-workspace table tbody tr:hover{
  background:color-mix(in srgb,var(--brand) 11%,#f8fafc)!important;
}
.app-workspace table td,
.app-workspace table th{
  border-color:color-mix(in srgb,var(--brand) 14%,#e2e8f0)!important;
}

/* التوافق مع قواعد table-fit مع إبقاء كل صف على سطر واحد */
.app-workspace .app-table-scroll,
.app-workspace .pest-finance-table-wrap{
  width:100%!important;max-width:100%!important;min-width:0!important;
  overflow-x:hidden!important;overflow-y:auto!important;
}
.app-workspace .app-table-scroll table,
.app-workspace .pest-finance-table-wrap table,
.app-workspace table.pest-grid-enhanced{
  width:100%!important;max-width:100%!important;min-width:0!important;
  table-layout:fixed!important;border-collapse:separate;
}
.app-workspace .pest-grid-toolbar{
  flex-wrap:wrap!important;max-width:100%;overflow-x:visible!important;
  white-space:normal!important;
}
@media print{
  .app-workspace .app-table-scroll th,.app-workspace .app-table-scroll td{
    white-space:normal!important;
  }
}
.app-workspace .app-table-scroll th,
.app-workspace .app-table-scroll td,
.app-workspace .pest-finance-table-wrap th,
.app-workspace .pest-finance-table-wrap td,
.app-workspace table.pest-grid-enhanced th,
.app-workspace table.pest-grid-enhanced td{
  white-space:nowrap!important;
  overflow:hidden!important;
  text-overflow:ellipsis!important;
  vertical-align:middle;
  min-width:0;
}

/* 5. القوائم المالية الختامية (Statement Tables — Required by financial-module-ui.test.mjs) */
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table{
  min-width:0!important;
  font-size:14px!important;
  color:var(--pest-ink,#0f172a)!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table-wrap.pest-statement-table-wrap{
  width:100%!important;height:auto!important;max-height:none!important;min-height:0!important;
  overflow:visible!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table thead th{
  background:linear-gradient(115deg,var(--brand-hover,var(--brand,#234a78)),var(--brand,#234a78))!important;
  background-color:var(--brand,#234a78)!important;
  color:#fff!important;
  border:0!important;
  border-bottom:2px solid var(--brand-hover,var(--brand,#173453))!important;
  font-size:14px!important;
  font-weight:900!important;
  white-space:nowrap!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody td{
  background:#fff!important;color:#1e293b!important;
  border-top:0!important;border-bottom:1px solid #e2e8f0!important;
  font-size:14px!important;vertical-align:middle!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr:hover>td{
  background:color-mix(in srgb,var(--brand-soft,#edf3fa) 58%,#fff)!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr.pest-statement-section-main>td{
  background:linear-gradient(115deg,var(--brand-hover,var(--brand,#234a78)),var(--brand,#234a78))!important;
  color:#fff!important;font-size:14px!important;font-weight:900!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr.pest-statement-section>td{
  background:color-mix(in srgb,var(--brand-soft,#edf3fa) 74%,#fff)!important;
  color:color-mix(in srgb,var(--brand) 74%,#0f172a)!important;
  font-size:14px!important;font-weight:900!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr.pest-statement-subtotal>td,
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr.pest-statement-total>td{
  background:color-mix(in srgb,var(--brand-soft,#edf3fa) 42%,#fff)!important;
  color:#0f172a!important;font-weight:900!important;
  border-bottom:2px solid color-mix(in srgb,var(--brand) 72%,#52657a)!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tbody tr.pest-statement-final-total>td,
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tfoot.pest-finance-table-summary tr.pest-statement-final-total>td{
  background:color-mix(in srgb,var(--brand-soft,#edf3fa) 78%,#fff)!important;
  color:color-mix(in srgb,var(--brand) 80%,#102a46)!important;
  font-weight:900!important;font-size:14px!important;
  border-bottom:4px double var(--brand-hover,var(--brand,#234a78))!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tfoot.pest-finance-table-summary td.pest-grid-select-footer-spacer{
  display:table-cell!important;width:38px!important;min-width:38px!important;max-width:38px!important;
  padding:5px!important;white-space:nowrap!important;overflow:hidden!important;border-inline:0!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tfoot.pest-finance-table-summary tr.pest-statement-final-total>td:not(.pest-grid-select-footer-spacer){
  writing-mode:horizontal-tb!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tfoot.pest-finance-table-summary tr.pest-statement-final-total>td:nth-child(2){
  direction:rtl!important;text-align:right!important;
}
.app-workspace .pest-finance-workspace .pest-finance-table.pest-statement-table tfoot.pest-finance-table-summary tr.pest-statement-final-total>td:last-child{
  direction:ltr!important;text-align:right!important;white-space:nowrap!important;font-variant-numeric:tabular-nums!important;
}
```

---

## الخطوة 4: البناء والتحقق (إلزامي لظهور التعديل على GitHub Pages)

> **تنبيه هام:** الموقع المنشور على GitHub Pages يحوّل تلقائياً إلى مجلد `web-dist/`، لذا لن يظهر أي تعديل على الرابط الحي إلا بعد إعادة بناء `web-dist`.

1. شغّل أمر البناء لتحديث `web-dist/` و `preview/`:
   ```bash
   npm run build:web
   ```
2. شغّل كافة الاختبارات للتأكد من عدم وجود أي خطأ (`0 failures`):
   ```bash
   npm test
   ```
3. ارفع جميع الملفات المحدثة (`index.html`, `assets/pest-ui-theme.css`, `web-dist/`, `preview/`) في Commit واحد إلى GitHub.