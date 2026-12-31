/* ==========================================================================
   Pest Platform - Modern SaaS RTL UI Theme Layer
   Safe CSS-Only Upgrade | Preserves Dynamic Theme Color Switcher & DOM Tests
   ========================================================================== */

@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');

:root {
  /* ربط ذكي مع متغيرات تغيير لون البرنامج الحالية دون كسرها */
  --ui-brand: var(--theme-color, var(--primary-color, var(--primary, var(--accent-color, #10b981))));
  --ui-brand-hover: color-mix(in srgb, var(--ui-brand) 86%, #000000);
  --ui-brand-soft: color-mix(in srgb, var(--ui-brand) 12%, transparent);
  --ui-brand-border: color-mix(in srgb, var(--ui-brand) 28%, transparent);
  --ui-brand-ring: color-mix(in srgb, var(--ui-brand) 20%, transparent);

  /* لوحة الألوان المحايدة للخلفيات والأسطح */
  --ui-bg-app: #f8fafc;
  --ui-bg-surface: #ffffff;
  --ui-bg-subtle: #f1f5f9;
  --ui-bg-sidebar: #0f172a;

  /* النصوص والتباين */
  --ui-text-main: #0f172a;
  --ui-text-secondary: #475569;
  --ui-text-muted: #64748b;

  /* الحدود والظلال والانحناءات */
  --ui-border: #e2e8f0;
  --ui-border-strong: #cbd5e1;
  --ui-radius-sm: 8px;
  --ui-radius-md: 12px;
  --ui-radius-lg: 16px;
  --ui-shadow-xs: 0 1px 2px rgba(15, 23, 42, 0.04);
  --ui-shadow-sm: 0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04);
  --ui-shadow-md: 0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -4px rgba(15, 23, 42, 0.04);

  /* الخطوط العربية المحاسبية الواضحة */
  --ui-font-sans: 'IBM Plex Sans Arabic', 'Cairo', system-ui, -apple-system, sans-serif;
  --ui-transition: 160ms cubic-bezier(0.4, 0, 0.2, 1);
}

/* دعم الوضع الداكن تلقائياً في حال وجوده في النظام */
[data-theme="dark"],
body.dark-mode,
body.theme-dark {
  --ui-bg-app: #0b1120;
  --ui-bg-surface: #111827;
  --ui-bg-subtle: #1e293b;
  --ui-text-main: #f8fafc;
  --ui-text-secondary: #cbd5e1;
  --ui-text-muted: #94a3b8;
  --ui-border: #1f2937;
  --ui-border-strong: #334155;
}

/* ==========================================================================
   1. الأساسيات والخطوط (Base & Typography)
   ========================================================================== */
body {
  font-family: var(--ui-font-sans) !important;
  background-color: var(--ui-bg-app);
  color: var(--ui-text-main);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

/* محاذاة الأرقام المالية والمحاسبية تحت بعضها بدقة */
table td,
.amount,
.currency,
.money,
.kpi-value,
.stat-value,
input[type="number"] {
  font-variant-numeric: tabular-nums;
}

/* ==========================================================================
   2. شريط التنقل والقوائم (Top Navigation & Sidebar)
   ========================================================================== */
header,
.top-nav,
.navbar,
.app-header {
  background: var(--ui-bg-surface);
  border-bottom: 1px solid var(--ui-border);
  box-shadow: var(--ui-shadow-xs);
  backdrop-filter: blur(8px);
}

.nav-tab,
.tab-btn,
.nav-item,
[role="tab"] {
  border-radius: var(--ui-radius-sm);
  padding: 0.5rem 0.9rem;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--ui-text-secondary);
  border: 1px solid transparent;
  transition: all var(--ui-transition);
}

.nav-tab:hover,
.tab-btn:hover,
.nav-item:hover,
[role="tab"]:hover {
  background-color: var(--ui-bg-subtle);
  color: var(--ui-text-main);
}

/* العنصر النشط يتلون تلقائياً بلون البرنامج المختار */
.nav-tab.active,
.tab-btn.active,
.nav-item.active,
[role="tab"][aria-selected="true"] {
  background-color: var(--ui-brand-soft) !important;
  color: var(--ui-brand) !important;
  border-color: var(--ui-brand-border) !important;
}

/* ==========================================================================
   3. البطاقات الإحصائية والحاويات (Cards, Panels & Modals)
   ========================================================================== */
.card,
.panel,
.kpi-card,
.stat-card,
.section-box,
.widget {
  background-color: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--ui-shadow-sm);
  padding: 1.15rem 1.25rem;
  transition: box-shadow var(--ui-transition), border-color var(--ui-transition);
}

.kpi-card:hover,
.stat-card:hover {
  border-color: var(--ui-brand-border);
  box-shadow: var(--ui-shadow-md);
}

.modal-content,
.dialog-box,
[role="dialog"] {
  background-color: var(--ui-bg-surface);
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  box-shadow: var(--ui-shadow-md);
}

/* ==========================================================================
   4. الأزرار (Buttons - Linked to Dynamic Brand Color)
   ========================================================================== */
button,
.btn {
  font-family: var(--ui-font-sans);
  font-weight: 600;
  border-radius: var(--ui-radius-sm);
  padding: 0.5rem 1rem;
  transition: all var(--ui-transition);
  cursor: pointer;
}

.btn-primary,
button.primary,
[data-variant="primary"] {
  background-color: var(--ui-brand) !important;
  border: 1px solid var(--ui-brand) !important;
  color: #ffffff !important;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--ui-brand) 35%, transparent);
}

.btn-primary:hover,
button.primary:hover {
  background-color: var(--ui-brand-hover) !important;
  transform: translateY(-1px);
}

.btn-secondary,
.btn-outline,
button.secondary {
  background-color: var(--ui-bg-surface);
  border: 1px solid var(--ui-border-strong);
  color: var(--ui-text-main);
}

.btn-secondary:hover,
.btn-outline:hover {
  background-color: var(--ui-bg-subtle);
  border-color: var(--ui-brand);
  color: var(--ui-brand);
}

/* ==========================================================================
   5. حقول الإدخال والفلاتر (Inputs, Selects & Filters)
   ========================================================================== */
input:not([type="checkbox"]):not([type="radio"]):not([type="color"]),
select,
textarea,
.form-control {
  font-family: var(--ui-font-sans);
  background-color: var(--ui-bg-surface);
  border: 1px solid var(--ui-border-strong);
  border-radius: var(--ui-radius-sm);
  padding: 0.48rem 0.75rem;
  color: var(--ui-text-main);
  font-size: 0.9rem;
  transition: border-color var(--ui-transition), box-shadow var(--ui-transition);
}

input:focus,
select:focus,
textarea:focus,
.form-control:focus {
  outline: none;
  border-color: var(--ui-brand) !important;
  box-shadow: 0 0 0 3px var(--ui-brand-ring) !important;
}

/* الحفاظ على مظهر أداة اختيار لون البرنامج */
input[type="color"] {
  border-radius: var(--ui-radius-sm);
  border: 2px solid var(--ui-border-strong);
  padding: 2px;
  cursor: pointer;
}

/* ==========================================================================
   6. الجداول المالية والشبكات (Data Tables & Spreadsheet Grids)
   ========================================================================== */
.table-container,
.table-responsive {
  background: var(--ui-bg-surface);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--ui-shadow-xs);
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.88rem;
}

table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background-color: var(--ui-bg-subtle);
  color: var(--ui-text-secondary);
  font-weight: 700;
  padding: 0.75rem 0.85rem;
  border-bottom: 1px solid var(--ui-border-strong);
  white-space: nowrap;
}

table tbody td {
  padding: 0.7rem 0.85rem;
  border-bottom: 1px solid var(--ui-border);
  color: var(--ui-text-main);
  vertical-align: middle;
}

table tbody tr:last-child td {
  border-bottom: none;
}

table tbody tr:hover td {
  background-color: color-mix(in srgb, var(--ui-brand) 4%, var(--ui-bg-subtle));
}

/* ==========================================================================
   7. شارات الحالة الناعمة (Status Pills & Badges)
   ========================================================================== */
.badge,
.status-badge,
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.22rem 0.65rem;
  border-radius: 9999px;
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
}

.badge-success,
.status-paid,
.status-completed {
  background-color: #dcfce7;
  color: #15803d;
}

.badge-warning,
.status-pending {
  background-color: #fef3c7;
  color: #b45309;
}

.badge-danger,
.status-overdue,
.status-cancelled {
  background-color: #fee2e2;
  color: #b91c1c;
}

.badge-info,
.status-scheduled {
  background-color: var(--ui-brand-soft);
  color: var(--ui-brand);
}

/* ==========================================================================
   8. تحسين العرض على الموبايل (Capacitor & Small Screens)
   ========================================================================== */
@media (max-width: 768px) {
  .card,
  .panel,
  .kpi-card {
    padding: 0.9rem;
    border-radius: 10px;
  }

  table thead th,
  table tbody td {
    padding: 0.55rem 0.65rem;
    font-size: 0.82rem;
  }
}