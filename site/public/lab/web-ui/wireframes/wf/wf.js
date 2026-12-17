/*
 * Wireframe kit core: light-DOM custom elements `wf-*`. Classic script, no build, opens from file://.
 * Load it with `defer` (after lucide and Tailwind) so the children of an element exist when it renders.
 * An element renders once: attributes in, Tailwind utilities out, children kept where `data-wf-slot` marks the slot.
 * Projects add their own composites with `wf.define` (see templates/project.js).
 */
(() => {
  // Tailwind v4 browser build compiles this block: token names -> CSS variables of wf.css, grayscale only.
  const theme = document.createElement('style');
  theme.type = 'text/tailwindcss';
  theme.textContent = `
    @theme inline {
      --color-*: initial;
      --color-canvas: var(--canvas);
      --color-shell: var(--shell);
      --color-group: var(--group);
      --color-tile: var(--tile);
      --color-inset: var(--inset);
      --color-text: var(--text);
      --color-text-muted: var(--text-muted);
      --color-border: var(--border);
      --color-border-strong: var(--border-strong);
      --color-brand: var(--brand);
      --color-brand-text: var(--brand-text);
      --color-mark: var(--mark);
      --color-mark-text: var(--mark-text);
      --color-ok: var(--ok);
      --color-change: var(--change);
      --color-review-text: var(--review-text);
      --color-scrim: var(--scrim);
    }
    @layer base { *, ::before, ::after { border-color: var(--border); } }`;
  document.head.append(theme);

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // UI strings of the kit and of review pages: English, or German when <html lang="de...">. Usage: t('Edit texts', 'Texte bearbeiten').
  const t = (en, deText) => (document.documentElement.lang.startsWith('de') ? deText : en);
  const list = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  // "icon:Label" -> {icon, label}; "Label" -> {label}
  const item = (s) => {
    const m = /^([a-z0-9-]+):(.*)$/.exec(s);
    return m ? { icon: m[1], label: m[2].trim() } : { label: s };
  };
  const icon = (name, cls = 'size-4') => `<i data-lucide="${esc(name)}" class="${esc(cls)}"></i>`;

  let iconsQueued = false;
  const refreshIcons = () => {
    if (iconsQueued) return;
    iconsQueued = true;
    queueMicrotask(() => {
      iconsQueued = false;
      window.lucide?.createIcons();
    });
  };

  // Moves the original children into the `data-wf-slot` elements, by their `slot` attribute ('' = default slot).
  // Nested wf-* elements have consumed their own slots by now, so only this element's slots are left.
  function fill(el, kids) {
    const slots = new Map([...el.querySelectorAll('[data-wf-slot]')].map((s) => [s.dataset.wfSlot, s]));
    for (const k of kids) (slots.get(k.getAttribute?.('slot') ?? '') ?? slots.get(''))?.append(k);
    slots.forEach((s) => s.removeAttribute('data-wf-slot'));
  }

  // define(tag, hostClasses | (a, kids) => hostClasses, (a, kids, el) => html | undefined)
  // `a(name, default)` reads an attribute; `a.has(name)` tests a boolean attribute.
  // The host keeps the classes the page gave it. undefined html keeps the children as they are.
  function define(name, host, render) {
    customElements.define(name, class extends HTMLElement {
      connectedCallback() {
        if (this.hasAttribute('data-wf')) return; // render once; moving the node must not render again
        this.setAttribute('data-wf', '');
        const a = (n, d = '') => this.getAttribute(n) ?? d;
        a.has = (n) => this.hasAttribute(n);
        const kids = [...this.childNodes];
        for (const k of kids) k.setAttribute?.('data-wf-k', ''); // the page's own children: comment mode (wf-review.js) tells them from the element's internals
        this.classList.add(...(typeof host === 'function' ? host(a, kids) : host).split(/\s+/).filter(Boolean));
        const html = render(a, kids, this);
        if (html !== undefined) {
          this.innerHTML = html;
          fill(this, kids);
        }
        this.removeAttribute('title'); // read by render; keeps the browser tooltip off the sketch
        refreshIcons();
      }
    });
  }

  const marker = 'inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-mark text-xs font-semibold text-mark-text';
  const bar = (w, h = 'h-2.5') => `<span class="block ${h} rounded-full bg-inset" style="width:${w}%"></span>`;
  // Compact attribute format of wf-list and wf-timeline: rows split by `;`, fields by `|`.
  const rowsOf = (s) => (s ?? '').split(';').map((r) => r.split('|').map((c) => c.trim())).filter((r) => r[0]);
  const mutedLine = (s, cls = 'text-xs') => (s ? `<span class="${cls} text-text-muted">${esc(s)}</span>` : '');

  const navItems = (names, active, cls = '') => names.map(item).map((n) =>
    `<wf-nav-item class="${cls}"${n.icon ? ` icon="${esc(n.icon)}"` : ''}${n.label === active ? ' active' : ''}>${esc(n.label)}</wf-nav-item>`).join('');
  const actions = (names, cls) => names.length
    ? `<div class="flex justify-end gap-2 border-t border-border px-4 py-3 ${cls}">${names.map((n, i) =>
        `<wf-button variant="${i === names.length - 1 ? 'primary' : 'secondary'}">${esc(n)}</wf-button>`).join('')}</div>` : '';
  const panelHead = (title) =>
    `<div class="flex items-center justify-between border-b border-border px-4 py-3"><span class="font-semibold">${esc(title)}</span>${icon('x')}</div>`;

  // ---- Layout ---------------------------------------------------------------------------------------------------

  // App frame. Regions by child: <wf-header>, <wf-sidebar>, [slot=aside]; everything else is the main area.
  define('wf-shell', 'flex h-full flex-col bg-canvas text-sm text-text', (a, kids) => {
    for (const k of kids) {
      if (k.localName === 'wf-header') k.setAttribute('slot', 'header');
      if (k.localName === 'wf-sidebar') k.setAttribute('slot', 'sidebar');
    }
    const has = (n) => kids.some((k) => k.getAttribute?.('slot') === n);
    return `
      ${has('header') ? '<div data-wf-slot="header" class="contents"></div>' : ''}
      <div class="flex min-h-0 flex-1">
        ${has('sidebar') ? '<div data-wf-slot="sidebar" class="contents"></div>' : ''}
        <main data-wf-slot class="min-w-0 flex-1 overflow-hidden p-6"></main>
        ${has('aside') ? '<aside data-wf-slot="aside" class="w-72 shrink-0 border-l border-border bg-shell p-4"></aside>' : ''}
      </div>`;
  });
  // Labelled frame of one screen. Several per page show a flow (wf-flow). Positions modal and drawer (they fill the frame).
  // label, width, height, mobile (boolean), app (line under the frame: what the app does), changed (boolean: pill "new"),
  // k (text-key prefix: <k>.label, <k>.app and, in a wf-flow, <k>.via become data-t slots of the text layer).
  define('wf-screen', 'block w-fit', (a) => {
    const mobile = a.has('mobile');
    const w = Number(a('width', mobile ? 390 : 1200));
    const h = Number(a('height', mobile ? 844 : 760));
    const slot = (part) => (a('k') ? ` data-t="${esc(`${a('k')}.${part}`)}"` : '');
    return `
      <div class="mb-1.5 flex items-center gap-2 text-xs font-medium text-text-muted">
        ${icon(mobile ? 'smartphone' : 'monitor', 'size-3.5')}<span${slot('label')}>${esc(a('label'))}</span><span class="font-normal">${w}×${h}</span>
        ${a.has('changed') ? `<span class="rounded-full bg-mark px-1.5 text-[11px] font-semibold text-mark-text">${esc(t('new', 'neu'))}</span>` : ''}
      </div>
      <div class="relative overflow-hidden rounded-md border border-border-strong bg-canvas text-text shadow-sm" style="width:${w}px;height:${h}px;zoom:var(--wf-zoom,1)">
        <div data-wf-slot class="h-full"></div>
      </div>
      ${a('app') ? `<div${slot('app')} class="mt-1.5 border-t border-border pt-1.5 text-xs text-text-muted" style="width:calc(${w}px * var(--wf-zoom,1))">${esc(a('app'))}</div>` : ''}`;
  });

  // End of a journey: dashed box, no phone frame. Place it in a wf-flow after the last screen.
  // label (default "End"), icon (default flag), via (arrow label, drawn by the wf-flow), k (<k>.via, <k>.toast).
  // Children are an optional toast text.
  define('wf-end', 'block w-44 rounded-lg border-2 border-dashed border-border-strong bg-shell p-4', (a, kids) => `
    <span class="flex items-center gap-2 text-base font-semibold">${icon(a('icon', 'flag'), 'size-5')}${esc(a('label', t('End', 'Ende')))}</span>
    ${kids.some((n) => n.textContent.trim()) ? `<span${a('k') ? ` data-t="${esc(a('k'))}.toast"` : ''} data-wf-slot class="mt-2 block rounded-md bg-brand px-3 py-2 text-sm leading-snug text-brand-text"></span>` : ''}`);

  // Person of a journey: avatar, name, role. who, role.
  define('wf-lane', 'flex items-center gap-3 text-base', (a) =>
    `<wf-avatar name="${esc(a('who'))}"></wf-avatar><span class="font-semibold">${esc(a('who'))}</span><span class="text-text-muted">${esc(a('role'))}</span>`);

  // Key to the journey notation. items: comma list of screen, via, app, mark, changed, end, fork.
  const legend = () => {
    const box = (cls = 'h-10 w-7') => `<div class="${cls} rounded border border-border-strong bg-canvas"></div>`;
    const arrow = (txt = '') => `<div class="flex flex-col items-center text-xs leading-tight text-text-muted">${esc(txt)}${icon('arrow-right', 'size-5 text-border-strong')}</div>`;
    return {
      screen: [`<div class="h-24 w-14 rounded-md border border-border-strong bg-canvas"></div>`, t('Frame = one screen', 'Rahmen = ein Schirm')],
      via: [`<div class="flex h-24 items-center gap-1">${box()}${arrow(t('taps Next', 'tippt „Weiter“'))}${box()}</div>`, t('Arrow text = what the person does', 'Pfeiltext = was die Person tut')],
      app: [`<div class="flex h-24 flex-col items-start justify-center"><div class="h-14 w-14 rounded-md border border-border-strong bg-canvas"></div><div class="mt-1 w-14 border-t border-border pt-1 text-[10px] leading-tight text-text-muted">${esc(t('App does it', 'App tut etwas'))}</div></div>`, t('Grey line = what the app does', 'Graue Zeile = was die App tut')],
      mark: [`<div class="flex h-24 items-center"><wf-mark n="1"></wf-mark></div>`, t('Red number = note with the same number', 'Rote Zahl = Notiz mit derselben Zahl')],
      changed: [`<div class="flex h-24 items-center"><span class="rounded-full bg-mark px-1.5 text-[11px] font-semibold text-mark-text">${esc(t('new', 'neu'))}</span></div>`, t('new = changed since last round', 'neu = seit der letzten Runde geändert')],
      end: [`<div class="flex h-24 items-center"><span class="flex items-center gap-2 rounded-lg border-2 border-dashed border-border-strong bg-shell px-3 py-2 font-semibold">${icon('flag', 'size-5')}${esc(t('End', 'Ende'))}</span></div>`, t('Dashed box = the journey ends here', 'Gestrichelter Kasten = hier endet die Journey')],
      fork: [`<div class="flex h-24 items-center gap-1">${box()}<div class="flex flex-col gap-2">${arrow()}${arrow()}</div><div class="flex flex-col gap-2">${box('h-8 w-7')}${box('h-8 w-7')}</div></div>`, t('Fork = the person picks one path', 'Gabel = die Person wählt einen Weg')],
    };
  };
  define('wf-legend', 'flex flex-wrap items-start gap-8 text-sm', (a) => {
    const parts = legend();
    return list(a('items', 'screen,via,app,mark,changed')).filter((n) => parts[n])
      .map((n) => `<div class="flex w-40 flex-col gap-1.5">${parts[n][0]}<span>${esc(parts[n][1])}</span></div>`).join('');
  });

  // Storyboard of wf-screen and wf-end children with an arrow before each one but the first. The arrow label is the child's
  // `via`; with a `k` it is the text slot <k>.via.
  // direction (row, wraps | column), scale (default 0.5): zoom of the frames; arrows and labels keep their size.
  define('wf-flow', (a) => `flex ${a('direction') === 'column' ? 'flex-col items-start' : 'flex-wrap items-stretch gap-y-8'}`, (a, kids, el) => {
    const column = a('direction') === 'column';
    el.style.setProperty('--wf-zoom', Number(a('scale', 0.5)));
    const steps = kids.filter((k) => k.localName === 'wf-screen' || k.localName === 'wf-end');
    const arrow = (via, k) => {
      const label = via ? `<span${k ? ` data-t="${esc(k)}.via"` : ''} class="max-w-28 text-center text-xs leading-tight text-text-muted">${esc(via)}</span>` : '';
      return column
        ? `<div class="flex items-center gap-2 py-3 pl-4 text-border-strong">${icon('arrow-down', 'size-5')}${label}</div>`
        : `<div class="flex flex-col items-center justify-center gap-1 px-3 text-border-strong">${label}${icon('arrow-right', 'size-5')}</div>`;
    };
    return steps.map((s, i) => {
      s.setAttribute('slot', i);
      return `<div class="flex ${column ? 'flex-col items-start' : 'items-stretch'}">${i ? arrow(s.getAttribute('via'), s.getAttribute('k')) : ''}<div data-wf-slot="${i}"></div></div>`;
    }).join('');
  });

  // ---- Organisms ------------------------------------------------------------------------------------------------

  // title, icon, nav ("icon:Label,Label"), active (label), search (boolean), avatar (name, or empty); children go right.
  define('wf-header', 'flex h-14 shrink-0 items-center gap-6 border-b border-border bg-shell px-4', (a) => {
    const names = list(a('nav'));
    return `
      <span class="flex items-center gap-2 font-semibold">${a('icon') ? icon(a('icon'), 'size-5') : ''}${esc(a('title'))}</span>
      ${names.length ? `<nav class="flex gap-1">${navItems(names, a('active'))}</nav>` : ''}
      <div class="ml-auto flex items-center gap-3">
        ${a.has('search') ? '<wf-search></wf-search>' : ''}
        <span data-wf-slot class="contents"></span>
        ${a.has('avatar') ? `<wf-avatar name="${esc(a('avatar'))}"></wf-avatar>` : ''}
      </div>`;
  });

  // items ("icon:Label,Label"), active (label); children go to the bottom.
  define('wf-sidebar', 'flex w-56 shrink-0 flex-col gap-1 border-r border-border bg-shell p-3', (a) =>
    `${navItems(list(a('items')), a('active'), 'w-full')}<div data-wf-slot class="mt-auto"></div>`);

  // cols (comma list), rows (count): placeholder bars in the cells. data: real cells, rows split by `;`, cells by `|`
  // ("Alpha|[ok]|AL;Beta|[draft]|BK"); a cell in square brackets is a badge. select (checkbox column), actions (row menu
  // icon), toolbar (search, filter, primary button above), pager (pagination below).
  const check = (on) => `<span class="flex size-4 shrink-0 items-center justify-center rounded border ${on ? 'border-brand bg-brand text-brand-text' : 'border-border-strong bg-canvas'}">${on ? icon('check', 'size-3') : ''}</span>`;
  const radio = (on) => `<span class="flex size-4 shrink-0 items-center justify-center rounded-full border border-border-strong bg-canvas">${on ? '<span class="size-2 rounded-full bg-brand"></span>' : ''}</span>`;
  define('wf-table', 'block overflow-hidden rounded-lg border border-border bg-canvas', (a) => {
    const cols = list(a('cols', 'Name,Status,Owner'));
    const data = a('data') ? rowsOf(a('data')) : null;
    const rows = data ? data.length : Number(a('rows', 5));
    const th = 'border-b border-border-strong px-3 py-2 text-left text-xs font-semibold text-text-muted';
    const td = 'border-b border-border px-3 py-3';
    const cell = (r, c) => {
      if (!data) return bar(40 + ((r * 37 + c * 23) % 50));
      const v = data[r][c] ?? '';
      const badge = /^\[(.*)\]$/.exec(v);
      return badge ? `<wf-badge>${esc(badge[1])}</wf-badge>` : esc(v);
    };
    const toolbar = '<div class="flex items-center gap-2 border-b border-border p-3"><wf-search></wf-search><wf-button icon="list-filter">Filter</wf-button><wf-button variant="primary" icon="plus" class="ml-auto">New</wf-button></div>';
    const page = (n, on) => `<span class="inline-flex size-8 items-center justify-center rounded ${on ? 'bg-tile font-medium text-text' : ''}">${n}</span>`;
    const pager = `<div class="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-text-muted"><span>1–${rows} of ${rows * 4}</span>
      <div class="flex items-center gap-1">${icon('chevron-left')}${page(1, true)}${page(2)}${page(3)}${icon('chevron-right')}</div></div>`;
    return `${a.has('toolbar') ? toolbar : ''}<table class="w-full border-collapse text-sm">
      <thead><tr class="bg-shell">${a.has('select') ? `<th class="${th} w-10">${check(false)}</th>` : ''}${cols.map((c) => `<th class="${th}">${esc(c)}</th>`).join('')}${a.has('actions') ? `<th class="${th} w-10"></th>` : ''}</tr></thead>
      <tbody>${Array.from({ length: rows }, (_, r) => `<tr>${a.has('select') ? `<td class="${td}">${check(false)}</td>` : ''}${cols.map((_, c) =>
        `<td class="${td}">${cell(r, c)}</td>`).join('')}${a.has('actions') ? `<td class="${td} text-text-muted">${icon('ellipsis')}</td>` : ''}</tr>`).join('')}</tbody>
    </table>${a.has('pager') ? pager : ''}`;
  });

  // Static dialog over a scrim. Fills the nearest positioned ancestor (a wf-screen).
  // title, actions (comma list, last is primary); children are the body.
  define('wf-modal', 'absolute inset-0 z-10 flex items-center justify-center bg-scrim', (a) => `
    <div class="flex w-[28rem] max-w-full flex-col rounded-lg border border-border-strong bg-canvas shadow-lg">
      ${panelHead(a('title'))}<div data-wf-slot class="p-4 text-sm"></div>${actions(list(a('actions')), '')}
    </div>`);

  // Static side panel over a scrim. side (right | left), title, actions; children are the body.
  define('wf-drawer', (a) => `absolute inset-0 z-10 flex bg-scrim ${a('side') === 'left' ? 'justify-start' : 'justify-end'}`, (a) => `
    <div class="flex h-full w-96 max-w-full flex-col border-x border-border-strong bg-shell shadow-lg">
      ${panelHead(a('title'))}<div data-wf-slot class="flex-1 p-4 text-sm"></div>${actions(list(a('actions')), '')}
    </div>`);

  // ---- Molecules ------------------------------------------------------------------------------------------------

  // icon; children are the label; `active` marks the current item.
  define('wf-nav-item', (a) => `inline-flex items-center gap-2 rounded px-3 py-1.5 text-sm ${
    a.has('active') ? 'bg-tile font-medium text-text' : 'text-text-muted'}`,
  (a) => `${a('icon') ? icon(a('icon')) : ''}<span data-wf-slot></span>`);

  // label, type (input | select | textarea | checkbox | radio), placeholder, value, hint, checked (boolean).
  define('wf-field', 'flex flex-col gap-1.5', (a) => {
    const type = a('type', 'input');
    const hint = a('hint') ? `<span class="text-xs text-text-muted">${esc(a('hint'))}</span>` : '';
    const label = esc(a('label'));
    if (type === 'checkbox' || type === 'radio') {
      const on = a.has('checked');
      return `<div class="flex items-center gap-2">${type === 'radio' ? radio(on) : check(on)}<span class="text-sm">${label}</span></div>${hint}`;
    }
    const shown = a('value') || a('placeholder', type === 'select' ? 'Select' : '');
    const box = `flex ${type === 'textarea' ? 'h-24 items-start py-2' : 'h-9 items-center'} rounded-md border border-border-strong bg-canvas px-3 text-sm ${a('value') ? 'text-text' : 'text-text-muted'}`;
    return `<span class="text-sm font-medium">${label}</span>
      <div class="${box}">${esc(shown)}${type === 'select' ? `<span class="ml-auto">${icon('chevron-down')}</span>` : ''}</div>${hint}`;
  });

  // title, icon, meta (line under the title), media (boolean: image placeholder on top), actions (comma list of buttons
  // in a footer, the last is primary); children are the content.
  define('wf-card', 'block rounded-lg border border-border bg-shell p-4', (a, kids) => {
    const head = a('title') || a('meta');
    const body = kids.some((k) => k.nodeType === 1 || k.textContent.trim());
    return `
      ${a.has('media') ? `<div class="-mx-4 -mt-4 mb-4 flex aspect-video items-center justify-center rounded-t-lg border-b border-border bg-tile text-text-muted">${icon('image', 'size-8')}</div>` : ''}
      ${a('title') ? `<div class="flex items-center gap-2 text-sm font-semibold">${a('icon') ? icon(a('icon')) : ''}${esc(a('title'))}</div>` : ''}
      ${mutedLine(a('meta'), 'mt-0.5 block text-xs')}
      ${body ? `<div data-wf-slot class="${head ? 'mt-3' : ''}"></div>` : ''}
      ${actions(list(a('actions')), '-mx-4 -mb-4 mt-4 rounded-b-lg')}`;
  });

  // items ("icon:Label,Label"), active (label, default the first).
  define('wf-tabs', 'flex gap-1 border-b border-border', (a) => {
    const items = list(a('items')).map(item);
    const active = a('active', items[0]?.label);
    return items.map((n) => `<span class="-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm ${
      n.label === active ? 'border-brand font-medium text-text' : 'border-transparent text-text-muted'}">${n.icon ? icon(n.icon) : ''}${esc(n.label)}</span>`).join('');
  });

  // items (comma list); the last one is the current page.
  define('wf-breadcrumb', 'flex items-center gap-1.5 text-sm text-text-muted', (a) => {
    const items = list(a('items'));
    return items.map((n, i) => i === items.length - 1
      ? `<span class="font-medium text-text">${esc(n)}</span>`
      : `<span>${esc(n)}</span>${icon('chevron-right', 'size-3.5')}`).join('');
  });

  // placeholder (default "Search").
  define('wf-search', 'inline-flex h-9 min-w-48 items-center gap-2 rounded-md border border-border-strong bg-canvas px-3 text-sm text-text-muted',
    (a) => `${icon('search')}${esc(a('placeholder', 'Search'))}`);

  // ---- Atoms ----------------------------------------------------------------------------------------------------

  // variant (primary | secondary | ghost), icon; children are the label. Without label the button is a square.
  const variants = { primary: 'bg-brand text-brand-text', secondary: 'border border-border-strong bg-canvas text-text', ghost: 'text-text-muted' };
  const iconOnly = (a, kids) => a('icon') && kids.every((k) => !k.textContent.trim());
  define('wf-button', (a, kids) => `inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ${
    variants[a('variant', 'secondary')] ?? variants.secondary} ${iconOnly(a, kids) ? 'w-9' : 'px-4'}`,
  (a, kids) => `${a('icon') ? icon(a('icon')) : ''}${iconOnly(a, kids) ? '' : '<span data-wf-slot></span>'}`);

  // name (lucide name), size (Tailwind step, default 4).
  define('wf-icon', 'inline-flex shrink-0', (a) => icon(a('name'), `size-${Number(a('size', 4))}`));

  // variant (solid); children are the text.
  define('wf-badge', (a) => `inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
    a('variant') === 'solid' ? 'border-transparent bg-brand text-brand-text' : 'border-border-strong bg-group text-text-muted'}`, () => undefined);

  // name (initials; empty shows a user icon), size (Tailwind step, default 8).
  define('wf-avatar', (a) => `inline-flex size-${a('size', 8)} shrink-0 items-center justify-center rounded-full bg-tile text-xs font-medium text-text-muted`,
    (a) => {
      const initials = a('name').split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
      return initials ? esc(initials) : icon('user');
    });

  // n (number of bars, default 3). The last bar is short.
  define('wf-lines', 'flex flex-col gap-2', (a) => {
    const n = Number(a('n', 3));
    return Array.from({ length: n }, (_, i) => bar(i === n - 1 && n > 1 ? 60 : [100, 92, 96, 84][i % 4])).join('');
  });

  // ratio (default 16/9), label.
  define('wf-image', (a) => `flex items-center justify-center rounded-md border border-border bg-tile text-text-muted aspect-[${a('ratio', '16/9')}]`,
    (a) => `<span class="flex flex-col items-center gap-1">${icon('image', 'size-8')}${a('label') ? `<span class="text-xs">${esc(a('label'))}</span>` : ''}</span>`);

  // type (bar | line | pie): gray placeholder graphic.
  const charts = {
    bar: () => `<svg class="h-auto w-full" viewBox="0 0 240 140"><path d="M20 10V120H230" fill="none" class="stroke-border-strong" stroke-width="1.5"/>${
      [60, 85, 45, 95, 70, 50, 80].map((v, i) =>
        `<rect x="${30 + i * 28}" y="${120 - v}" width="18" height="${v}" rx="2" class="${v === 95 ? 'fill-border-strong' : 'fill-inset'}"/>`).join('')}</svg>`,
    line: () => `<svg class="h-auto w-full" viewBox="0 0 240 140"><path d="M20 10V120H230" fill="none" class="stroke-border-strong" stroke-width="1.5"/>
      <polyline points="30,90 70,60 110,75 150,35 190,50 225,20" fill="none" class="stroke-brand" stroke-width="2.5" stroke-linejoin="round"/>${
      [[30, 90], [70, 60], [110, 75], [150, 35], [190, 50], [225, 20]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" class="fill-canvas stroke-brand" stroke-width="2"/>`).join('')}</svg>`,
    pie: () => {
      let angle = -Math.PI / 2;
      const fills = ['fill-border-strong', 'fill-inset', 'fill-tile', 'fill-group'];
      const point = (t) => `${70 + 60 * Math.cos(t)} ${70 + 60 * Math.sin(t)}`;
      return `<svg class="h-auto w-full" viewBox="0 0 140 140">${[45, 25, 18, 12].map((v, i) => {
        const next = angle + (v / 100) * 2 * Math.PI;
        const d = `M70 70 L${point(angle)} A60 60 0 ${v > 50 ? 1 : 0} 1 ${point(next)}Z`;
        angle = next;
        return `<path d="${d}" class="${fills[i]} stroke-canvas" stroke-width="2"/>`;
      }).join('')}</svg>`;
    },
  };
  define('wf-chart', (a) => `block ${a('type') === 'pie' ? 'max-w-48' : 'max-w-sm'}`, (a) => (charts[a('type', 'bar')] ?? charts.bar)());

  // ---- Widgets: dashboard parts ---------------------------------------------------------------------------------

  // KPI tile. label, value, delta, trend (up | down | flat, default flat), icon, spark (boolean: sparkline placeholder).
  const trends = { up: 'trending-up', down: 'trending-down', flat: 'minus' };
  const spark = '<svg class="h-6 w-20 shrink-0" viewBox="0 0 80 24"><polyline points="0,18 12,14 24,16 36,8 48,11 60,5 80,9" fill="none" class="stroke-border-strong" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  define('wf-stat', 'flex flex-col gap-1 rounded-lg border border-border bg-shell p-4', (a) => `
    <div class="flex items-center justify-between text-sm text-text-muted"><span>${esc(a('label'))}</span>${a('icon') ? icon(a('icon')) : ''}</div>
    <div class="text-2xl font-semibold">${esc(a('value'))}</div>
    <div class="flex items-center justify-between gap-2">
      ${a('delta') ? `<span class="inline-flex items-center gap-1 text-xs text-text-muted">${icon(trends[a('trend')] ?? trends.flat, 'size-3.5')}${esc(a('delta'))}</span>` : '<span></span>'}
      ${a.has('spark') ? spark : ''}
    </div>`);

  // Launcher or navigation tile. icon, title, meta, badge.
  define('wf-tile', 'flex items-center gap-3 rounded-lg border border-border bg-shell p-4', (a) => `
    ${a('icon') ? `<span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-tile">${icon(a('icon'), 'size-5')}</span>` : ''}
    <span class="flex min-w-0 flex-col"><span class="truncate font-medium">${esc(a('title'))}</span>${mutedLine(a('meta'))}</span>
    ${a('badge') ? `<wf-badge class="ml-auto">${esc(a('badge'))}</wf-badge>` : ''}`);

  // items: rows split by `;`, fields `title|meta|badge`. Title "icon:Title" shows a Lucide icon, "@Name" an avatar.
  define('wf-list', 'block divide-y divide-border overflow-hidden rounded-lg border border-border bg-canvas', (a) =>
    rowsOf(a('items')).map(([title, meta, badge]) => {
      let lead = '';
      if (title.startsWith('@')) {
        title = title.slice(1);
        lead = `<wf-avatar name="${esc(title)}"></wf-avatar>`;
      } else if (item(title).icon) {
        const i = item(title);
        title = i.label;
        lead = `<span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-tile">${icon(i.icon)}</span>`;
      }
      return `<div class="flex items-center gap-3 px-3 py-2.5">${lead}
        <span class="flex min-w-0 flex-col"><span class="truncate text-sm font-medium">${esc(title)}</span>${mutedLine(meta)}</span>
        ${badge ? `<wf-badge class="ml-auto">${esc(badge)}</wf-badge>` : ''}</div>`;
    }).join(''));

  // value (0-100), label.
  define('wf-progress', 'flex flex-col gap-1.5', (a) => {
    const v = Math.min(100, Math.max(0, Number(a('value', 50)) || 0));
    return `<div class="flex items-center justify-between text-sm"><span>${esc(a('label'))}</span><span class="text-text-muted">${v}%</span></div>
      <div class="h-2 overflow-hidden rounded-full bg-inset"><div class="h-full rounded-full bg-brand" style="width:${v}%"></div></div>`;
  });

  // items: rows split by `;`, fields `date|title|text`.
  define('wf-timeline', 'flex flex-col', (a) => rowsOf(a('items')).map(([date, title, text], i, all) => {
    const last = i === all.length - 1;
    return `<div class="flex gap-3">
      <div class="flex flex-col items-center"><span class="mt-1.5 size-2.5 shrink-0 rounded-full bg-border-strong"></span>${last ? '' : '<span class="w-px flex-1 bg-border"></span>'}</div>
      <div class="flex flex-col ${last ? '' : 'pb-5'}">${mutedLine(date)}<span class="text-sm font-medium">${esc(title)}</span>${mutedLine(text, 'text-sm')}</div></div>`;
  }).join(''));

  // Kanban. columns (comma list), cards (comma list of counts per column, default 3,2,1; a short list repeats its last).
  define('wf-board', 'flex items-start gap-4 overflow-hidden', (a) => {
    const counts = list(a('cards', '3,2,1')).map((n) => Math.max(0, Number(n) || 0));
    return list(a('columns', 'To do,Doing,Done')).map((col, i) => {
      const n = counts[i] ?? counts.at(-1) ?? 0;
      const card = `<div class="flex flex-col gap-2 rounded-md border border-border bg-canvas p-3">${bar(80)}${bar(55, 'h-2')}
        <div class="flex items-center justify-between pt-1"><span class="h-2 w-10 rounded-full bg-tile"></span><wf-avatar size="6"></wf-avatar></div></div>`;
      return `<div class="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-group p-3">
        <div class="flex items-center justify-between px-1 text-sm font-semibold"><span>${esc(col)}</span><wf-badge>${n}</wf-badge></div>${card.repeat(n)}</div>`;
    }).join('');
  });

  // Empty state. icon (default inbox), title, text, action (button label).
  define('wf-empty', 'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong p-10 text-center', (a) => `
    <span class="flex size-12 items-center justify-center rounded-full bg-tile text-text-muted">${icon(a('icon', 'inbox'), 'size-6')}</span>
    <span class="font-semibold">${esc(a('title'))}</span>${mutedLine(a('text'), 'max-w-xs text-sm')}
    ${a('action') ? `<wf-button variant="primary" class="mt-2">${esc(a('action'))}</wf-button>` : ''}`);

  // ---- Annotation: the only red -----------------------------------------------------------------------------------

  // n (marker number); children are the text.
  define('wf-note', 'flex items-start gap-2 text-sm text-mark', (a) => `<span class="${marker}">${esc(a('n', '?'))}</span><span data-wf-slot></span>`);

  // n (marker number): put it next to an element, e.g. `class="absolute -right-2 -top-2"` inside a relative parent.
  // A click on it opens the wf-note with the same number in a box next to the mark, so nobody scrolls to the note.
  define('wf-mark', `${marker} cursor-pointer [wf-legend_&]:cursor-default`, (a) => esc(a('n', '?')));
  let pop = null;
  const closePop = () => { pop?.remove(); pop = null; };
  document.addEventListener('click', (e) => {
    const m = e.target.closest?.('wf-mark');
    const again = pop && pop._mark === m;
    closePop();
    if (!m || again || m.closest('wf-legend')) return;
    const n = m.getAttribute('n');
    // Numbers may repeat per section: look in the nearest enclosing section first, then outwards, then in the page.
    let note = null;
    for (let r = m.closest('wf-section'); r && !note; r = r.parentElement?.closest('wf-section')) note = r.querySelector(`wf-note[n="${CSS.escape(n)}"]`);
    note ??= document.querySelector(`wf-note[n="${CSS.escape(n)}"]`);
    if (!note) return;
    const body = document.createElement('div');
    body.textContent = note.lastElementChild.textContent.trim();
    pop = document.createElement('div');
    pop._mark = m;
    pop.setAttribute('role', 'dialog');
    pop.dataset.wfUi = ''; // kit UI: comment mode (wf-review.js) leaves it alone
    pop.className = 'fixed z-30 w-72 max-w-[calc(100vw-1rem)] rounded-lg border border-border-strong bg-shell p-3 text-sm text-mark shadow-lg';
    pop.innerHTML = `<div class="mb-1 flex items-center gap-2 font-semibold"><span class="${marker}">${esc(n)}</span>${esc(t('Note', 'Notiz'))}</div>`;
    pop.append(body);
    document.body.append(pop);
    const r = m.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
    pop.style.top = `${r.bottom + pop.offsetHeight + 12 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - pop.offsetHeight - 6)}px`;
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
  document.addEventListener('wheel', closePop, { passive: true });

  // ---- Diagram ----------------------------------------------------------------------------------------------------

  // Mermaid source as text content. Mermaid loads on first use, themed with the current tokens.
  // ponytail: Mermaid comes from a pinned jsdelivr URL, so a page with a diagram needs internet; upgrade: vendor it like Lucide.
  const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.min.js';
  let mermaidLoad;
  const loadMermaid = () => (mermaidLoad ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = MERMAID;
    s.onload = () => ok(window.mermaid);
    s.onerror = () => { mermaidLoad = undefined; fail(new Error(`${MERMAID} did not load`)); };
    document.head.append(s);
  }));

  const dedent = (s) => {
    const lines = s.replace(/^\s*\n/, '').trimEnd().split('\n');
    const pad = Math.min(...lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length));
    return lines.map((l) => l.slice(pad)).join('\n');
  };

  // Mermaid parses colours itself, so resolve each token (light-dark() included) to rgb() in the context of `el`.
  function themeVariables(el) {
    const probe = el.appendChild(document.createElement('i'));
    const t = (name) => { probe.style.color = `var(--${name})`; return getComputedStyle(probe).color; };
    const v = {
      background: t('canvas'), mainBkg: t('tile'), primaryColor: t('tile'), primaryTextColor: t('text'),
      primaryBorderColor: t('border-strong'), nodeBorder: t('border-strong'), secondaryColor: t('group'),
      tertiaryColor: t('shell'), lineColor: t('border-strong'), textColor: t('text'), titleColor: t('text'),
      clusterBkg: t('shell'), clusterBorder: t('border'), edgeLabelBackground: t('canvas'),
      noteBkgColor: t('group'), noteTextColor: t('text'), noteBorderColor: t('border-strong'),
      actorBkg: t('tile'), actorBorder: t('border-strong'), actorTextColor: t('text'), actorLineColor: t('border-strong'),
      signalColor: t('border-strong'), signalTextColor: t('text'), labelBoxBkgColor: t('group'), labelTextColor: t('text'),
      attributeBackgroundColorOdd: t('canvas'), attributeBackgroundColorEven: t('shell'),
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
    };
    probe.remove();
    return v;
  }

  const diagrams = new Set();
  let drawn = Promise.resolve(); // mermaid renders one diagram at a time
  let counter = 0;
  const draw = (el) => (drawn = drawn.then(async () => {
    const id = `wf-diagram-${++counter}`;
    try {
      const mermaid = await loadMermaid();
      mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: themeVariables(el) });
      el.innerHTML = (await mermaid.render(id, el.wfSource)).svg;
    } catch (e) {
      document.getElementById(`d${id}`)?.remove(); // mermaid leaves its error graphic in <body>
      el.innerHTML = `<pre class="overflow-auto rounded border border-border bg-shell p-3 text-xs text-text-muted">${esc(el.wfSource)}</pre>
        <p class="mt-1 text-xs text-text-muted">Diagram not rendered: ${esc(e.message)}</p>`;
    }
  }));
  const redraw = () => diagrams.forEach(draw);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ['class'] });

  define('wf-diagram', 'block', (a, kids, el) => {
    el.wfSource = dedent(kids.map((k) => k.textContent).join(''));
    diagrams.add(el);
    draw(el);
    return '';
  });

  // Node of a path or step. label, meta, badges (comma list), icon (Lucide name), state (current | selected | dim).
  define('wf-node', (a) => {
    const s = a('state');
    return `block w-60 rounded-lg px-3 py-2 ${
      s === 'current' ? 'border-2 border-brand bg-tile' :
      s === 'selected' ? 'border-2 border-border-strong bg-shell' :
      s === 'dim' ? 'border border-dashed border-border text-text-muted' : 'border border-border-strong bg-shell'}`;
  }, (a) => `
    <div class="flex items-center gap-2 text-sm font-medium">
      ${a('icon') ? icon(a('icon'), 'size-3.5') : ''}<span>${esc(a('label'))}</span>
      ${a('state') === 'selected' ? `<span class="ml-auto">${icon('chevron-right', 'size-4')}</span>` : ''}
    </div>
    ${a('meta') ? `<div class="mt-0.5 text-xs text-text-muted">${esc(a('meta'))}</div>` : ''}
    ${a('badges') ? `<div class="mt-1.5 flex flex-wrap gap-1">${list(a('badges')).map((b) => `<wf-badge>${esc(b)}</wf-badge>`).join(' ')}</div>` : ''}`);

  // Branch: one node (a start circle when `from` is empty) on the left, curved arrows, option nodes on the right.
  // from ("label|meta|badges|icon"), options (rows by ";", fields label|meta|badges|icon|state).
  define('wf-fork', 'flex items-center', (a) => {
    const node = ([l, m, b, i, s]) => `<wf-node label="${esc(l)}" meta="${esc(m)}" badges="${esc(b)}" icon="${esc(i)}" state="${esc(s)}"></wf-node>`;
    const opts = rowsOf(a('options'));
    const row = 92, h = opts.length * row, w = 90, mid = h / 2;
    const lines = opts.map((_, i) => {
      const y = i * row + row / 2;
      return `<path d="M4 ${mid} C ${w / 2} ${mid}, ${w / 2} ${y}, ${w - 8} ${y}" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M${w - 14} ${y - 5} L${w - 6} ${y} L${w - 14} ${y + 5}" fill="none" stroke="currentColor" stroke-width="2"/>`;
    }).join('');
    const [fl, fm, fb, fi] = rowsOf(a('from'))[0] ?? [];
    return `${fl ? node([fl, fm, fb, fi, 'current']) : '<div class="size-5 rounded-full border-2 border-border-strong" title="Start"></div>'}
      <svg class="shrink-0 text-border-strong" width="${w}" height="${h}">${lines}</svg>
      <div>${opts.map((o) => `<div class="flex h-[92px] items-center">${node(o)}</div>`).join('')}</div>`;
  });

  // ---- Canvas parts: wf-canvas (wf-canvas.js) arranges them ---------------------------------------------------------

  // Titled area for any elements. title, text, review-id (key in the review feedback, default: slug of the title; used by
  // wf-review.js). choice="<group>": the PO may mark the section Chosen (one per group, for drafts A/B/C). A width is a class: class="w-[520px]" lets the content wrap.
  define('wf-section', 'block rounded-xl border-2 border-border bg-shell p-6 data-[status=ok]:border-ok data-[status=change]:border-change data-[status=chosen]:border-ok data-[status=chosen]:outline-2 data-[status=chosen]:outline-offset-4 data-[status=chosen]:outline-ok', (a) => `
    ${a('title') ? `<h2 class="text-lg font-semibold">${esc(a('title'))}</h2>` : ''}
    ${a('text') ? `<p class="mt-1 max-w-prose text-text-muted">${esc(a('text'))}</p>` : ''}
    <div data-wf-slot class="mt-4 flex flex-wrap items-start gap-6"></div>`);

  // Dashed frame with a name on its border around several units, e.g. wf-sections that each carry their own review box.
  define('wf-group', 'relative block w-fit rounded-3xl border-2 border-dashed border-border-strong p-6 pt-8', (a) => `
    ${a('title') ? `<span data-wf-group-title class="absolute -top-3.5 left-6 rounded-md border-2 border-dashed border-border-strong bg-canvas px-3 py-0.5 text-sm">${esc(a('title'))}</span>` : ''}
    <div data-wf-slot class="flex flex-wrap items-start gap-6"></div>`);

  // Sticky note in grays. Children are the text.
  define('wf-sticky', 'block w-48 -rotate-1 rounded-sm bg-tile p-3 text-sm text-text shadow-md', () => undefined);

  window.wf = { define, esc, dedent, icon, marker, refreshIcons, t };
})();
