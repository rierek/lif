/*
 * Project layer of the web UI wireframes. Composites built only from kit parts and utilities.
 * Define inner composites before outer ones: the page upgrades elements in definition order.
 *
 *   <lf-ex>                          gray pill "exists" (exists today)
 *   <lf-key>                         key of the page head: exists-today pill, note marker
 *   <lf-chip label v on>             facet chip (on = active filter)
 *   <lf-ref id title x>              reference chip to another item (x = removable)
 *   <lf-bar v w label>               progress bar (v = percent, w = width px)
 *   <lf-add label>                   dashed "+ add" chip
 *   <lf-row d c hid id title type p tags blocked sel cur done nobox>   one row of the nested and list modes
 *   <lf-sec name n closed note>      status section of the list; rows are children
 *   <lf-thead sort dir>              header row of the table mode (sort = column name, dir = asc | desc)
 *   <lf-trow id title status type p tags upd blocked sel cur>          one row of the table mode
 *   <lf-dvbar mode sort>             DataView bar: search, mode switch (table | list | nested), sort, new; children = facet chips
 *   <lf-mini cur>                    compact list beside a drawer
 *   <lf-dhead full>                  header row of a drawer: expand or collapse, close
 *   <lf-sheet h full title>          phone bottom sheet over the frame; children = body
 *   <lf-app active integ aw slim theme>  desktop app frame: header, sidebar, main; child slot="aside" is the drawer
 *   <lf-split>                       list beside a drawer without the app frame; children = drawer body
 *   <lf-tabbar active>               phone bottom navigation
 */
const { esc, icon } = wf;

const pill = 'inline-flex items-center rounded-sm border px-1 text-[10px] font-semibold leading-4 whitespace-nowrap';

wf.define('lf-ex', 'inline-flex align-middle', () =>
  `<span class="${pill} border-transparent bg-inset font-normal text-text-muted">exists</span>`);

wf.define('lf-key', 'flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-text-muted', () => `
  <span class="inline-flex items-center gap-1.5"><lf-ex></lf-ex>exists today</span>
  <span class="inline-flex items-center gap-1.5"><span class="inline-flex size-4 items-center justify-center rounded-full bg-mark text-[10px] font-semibold text-mark-text">1</span>note</span>`);

wf.define('lf-chip', (a) =>
  `inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs ${
    a.has('on') ? 'border-brand bg-tile font-medium text-text' : 'border-border-strong bg-canvas text-text-muted'}`,
(a) => `${esc(a('label'))}${a('v') ? `: <b class="font-semibold">${esc(a('v'))}</b>` : ''}${icon(a.has('on') ? 'x' : 'chevron-down', 'size-3')}`);

wf.define('lf-ref', 'inline-flex', (a) =>
  `<span class="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-canvas px-2 py-0.5 text-xs"><span class="font-mono text-[11px] text-text-muted">${esc(a('id'))}</span>${esc(a('title'))}${a.has('x') ? icon('x', 'size-3 text-text-muted') : ''}</span>`);

wf.define('lf-add', 'inline-flex', (a) =>
  `<span class="inline-flex items-center gap-1 rounded-md border border-dashed border-border-strong px-2 py-0.5 text-xs text-text-muted">${icon('plus', 'size-3')}${esc(a('label', 'Add'))}</span>`);

wf.define('lf-bar', 'inline-flex items-center gap-2 text-xs', (a) =>
  `<span class="h-2 shrink-0 overflow-hidden rounded-full bg-inset" style="width:${Number(a('w', 120))}px"><span class="block h-full rounded-full bg-brand" style="width:${Number(a('v', 0))}%"></span></span><span class="whitespace-nowrap text-text-muted">${esc(a('label'))}</span>`);

const prio = { critical: 'chevrons-up', high: 'chevron-up', normal: 'minus', low: 'chevron-down' };
const box = (on) => `<span class="flex size-4 shrink-0 items-center justify-center rounded border ${
  on ? 'border-brand bg-brand text-brand-text' : 'border-border-strong bg-canvas'}">${on ? icon('check', 'size-3') : ''}</span>`;
const tagList = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);

wf.define('lf-row', 'relative block', (a) => {
  const c = a('c');
  const tags = tagList(a('tags'));
  const bg = a.has('cur') ? 'bg-tile ring-1 ring-border-strong' : a.has('sel') ? 'bg-group' : '';
  return `
    <div class="flex items-center gap-2 rounded px-2 py-1 text-sm ${bg}" style="margin-left:${Number(a('d', 0)) * 22}px">
      ${a.has('nobox') ? '' : box(a.has('sel'))}
      ${c ? icon(c === 'open' ? 'chevron-down' : 'chevron-right', 'size-4 text-text-muted') : '<span class="size-4 shrink-0"></span>'}
      ${a('hid') ? `<span class="rounded-full bg-inset px-1.5 text-[10px] leading-4 text-text-muted">${esc(a('hid'))}</span>` : ''}
      <span class="w-9 shrink-0 font-mono text-[11px] text-text-muted">${esc(a('id'))}</span>
      <span class="min-w-0 flex-1 truncate ${a.has('done') ? 'text-text-muted line-through' : ''}">${esc(a('title'))}</span>
      ${a('blocked') ? `<span class="inline-flex shrink-0 items-center gap-1 text-xs text-text-muted">${icon('lock', 'size-3.5')}blocked by ${esc(a('blocked'))}</span>` : ''}
      ${tags.map((g) => `<wf-badge>${esc(g)}</wf-badge>`).join('')}
      ${a('type') ? `<wf-badge variant="solid">${esc(a('type'))}</wf-badge>` : ''}
      ${prio[a('p')] ? icon(prio[a('p')], 'size-4 shrink-0 text-text-muted') : '<span class="size-4 shrink-0"></span>'}
      <span data-wf-slot class="contents"></span>
    </div>`;
});

wf.define('lf-sec', 'block', (a) => {
  const closed = a.has('closed');
  return `
    <div class="relative flex items-center gap-2 px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
      ${icon(closed ? 'chevron-right' : 'chevron-down', 'size-4')}<span>${esc(a('name'))}</span><span class="font-normal">${esc(a('n'))}</span>
      ${a('note') ? `<span class="ml-1 font-normal normal-case">${esc(a('note'))}</span>` : ''}
      <span data-wf-slot="head" class="contents"></span>
    </div>
    ${closed ? '' : '<div data-wf-slot class="flex flex-col"></div>'}`;
});

// Table mode: one grid for header and rows so the columns line up.
const cols = 'grid-cols-[20px_44px_minmax(0,1fr)_92px_72px_24px_120px_72px]';
wf.define('lf-thead', `block border-b border-border-strong`, (a) => {
  const head = (name, label) => `<span class="inline-flex items-center gap-1 ${a('sort') === name ? 'text-text' : ''}">${label}${a('sort') === name ? icon(a('dir') === 'asc' ? 'arrow-up' : 'arrow-down', 'size-3') : ''}</span>`;
  return `<div class="grid ${cols} items-center gap-2 px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
    ${box(false)}${head('id', 'ID')}${head('title', 'Title')}${head('status', 'Status')}${head('type', 'Type')}<span></span>${head('tags', 'Tags')}${head('updated', 'Updated')}</div>`;
});

wf.define('lf-trow', 'relative block border-b border-border', (a) => {
  const bg = a.has('cur') ? 'bg-tile ring-1 ring-border-strong' : a.has('sel') ? 'bg-group' : '';
  return `<div class="grid ${cols} items-center gap-2 px-2 py-1 text-sm ${bg}">
    ${box(a.has('sel'))}
    <span class="font-mono text-[11px] text-text-muted">${esc(a('id'))}</span>
    <span class="flex min-w-0 items-center gap-2"><span class="truncate">${esc(a('title'))}</span>${a('blocked') ? `<span class="inline-flex shrink-0 items-center gap-1 text-xs text-text-muted">${icon('lock', 'size-3.5')}${esc(a('blocked'))}</span>` : ''}</span>
    <span class="text-xs">${esc(a('status'))}</span>
    <span><wf-badge variant="solid">${esc(a('type'))}</wf-badge></span>
    ${prio[a('p')] ? icon(prio[a('p')], 'size-4 text-text-muted') : '<span></span>'}
    <span class="flex gap-1 overflow-hidden">${tagList(a('tags')).map((g) => `<wf-badge>${esc(g)}</wf-badge>`).join('')}</span>
    <span class="text-xs text-text-muted">${esc(a('upd'))}</span>
    <span data-wf-slot class="contents"></span>
  </div>`;
});

// DataView bar: search, mode switch, sort and new on the first line; facet chips (children) on the second.
const seg = (icn, label, on, compact) => `<span title="${label}" class="inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-sm ${on ? 'bg-tile font-medium text-text' : 'text-text-muted'}">${icon(icn, 'size-4')}${compact ? '' : label}</span>`;
// compact = a drawer is open beside the list: the buttons keep their icons only.
wf.define('lf-dvbar', 'relative flex flex-col gap-2', (a) => `
  <div class="flex items-center gap-2">
    <wf-search placeholder="Search title, body, id…" class="min-w-0 flex-1"></wf-search>
    <div class="flex shrink-0 rounded-md border border-border-strong bg-canvas p-0.5">${seg('table', 'Table', a('mode') === 'table', a.has('compact'))}${seg('list', 'List', a('mode') === 'list', a.has('compact'))}${seg('list-tree', 'Nested', a('mode', 'nested') === 'nested', a.has('compact'))}</div>
    ${a.has('compact') ? '<wf-button icon="arrow-up-down"></wf-button><wf-button variant="primary" icon="plus"></wf-button>'
      : `<wf-button icon="arrow-up-down">Sort: ${esc(a('sort', 'Manual'))}</wf-button><wf-button variant="primary" icon="plus">New item</wf-button>`}
  </div>
  <div data-wf-slot class="relative flex flex-wrap items-center gap-2"></div>`);

// Compact list beside a drawer.
const mini = [['a1b2', 'Rate limit for the API', 'high', 'x3k9'], ['t6c3', 'Docs: first steps', 'normal'], ['y5j2', 'Onboarding mail text', 'normal'], ['n0a7', 'Sort order of tags', 'normal'], ['r2d5', 'Fix date parsing in the changelog', 'high'], ['k9v0', 'Settings page', 'normal'], ['q7m2', 'Export and import', 'normal'], ['h4n6', 'Dark theme for the board', 'low']];
wf.define('lf-mini', 'flex flex-col gap-2', (a) => `
  <wf-search placeholder="Search title, body, id…" class="w-full"></wf-search>
  <div class="flex flex-col">${mini.map(([id, t, p, b]) => `<div class="flex items-center gap-2 rounded px-2 py-1 text-sm ${id === a('cur', 'a1b2') ? 'bg-tile ring-1 ring-border-strong' : ''}"><span class="w-9 shrink-0 font-mono text-[11px] text-text-muted">${id}</span><span class="min-w-0 flex-1 truncate">${t}</span>${b ? `<span class="inline-flex shrink-0 items-center gap-0.5 text-xs text-text-muted" title="blocked by ${b}">${icon('lock', 'size-3.5')}${b}</span>` : ''}${icon(prio[p], 'size-4 shrink-0 text-text-muted')}</div>`).join('')}</div>`);

wf.define('lf-dhead', 'flex items-center gap-1 text-text-muted', (a) => `
  <span class="text-[11px] font-semibold uppercase tracking-wide">Item</span>
  <span class="ml-auto inline-flex items-center gap-2" title="${a.has('full') ? 'Back to the side drawer' : 'Expand the drawer'}">${icon(a.has('full') ? 'minimize-2' : 'maximize-2', 'size-4')}${icon('x', 'size-4')}</span>`);

wf.define('lf-sheet', 'absolute inset-0 z-10 flex flex-col justify-end bg-scrim', (a) => `
  <div class="flex flex-col rounded-t-xl border-t border-border-strong bg-shell shadow-lg" style="height:${a.has('full') ? 'calc(100% - 44px)' : `${Number(a('h', 520))}px`}">
    <div class="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong"></div>
    <div class="flex items-center gap-2 px-4 pb-2 pt-1 text-text-muted"><span class="text-[11px] font-semibold uppercase tracking-wide">${esc(a('title', 'Item'))}</span>
      <span class="ml-auto inline-flex items-center gap-3">${icon(a.has('full') ? 'chevrons-down' : 'chevrons-up', 'size-5')}${icon('x', 'size-5')}</span></div>
    <div data-wf-slot class="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-6 text-sm"></div>
  </div>`);

const nav = (icn, label, a, extra = '') => `
  <div class="flex items-center gap-1">
    <wf-nav-item icon="${icn}" ${a('active') === label ? 'active' : ''} class="flex-1">${label}${extra}</wf-nav-item>
  </div>`;
const navSlim = (icn, label, a) => `<div class="flex size-8 items-center justify-center rounded ${a('active') === label ? 'bg-tile text-text' : 'text-text-muted'}" title="${label}">${icon(icn, 'size-4')}</div>`;
const navs = [['list-tree', 'Backlog'], ['kanban', 'Board'], ['milestone', 'Roadmap'], ['circle-play', 'Ready'], ['workflow', 'Waves'], ['archive', 'Archive']];

// Theme control: light, dark, system. One segmented control in the shell.
const themeCtl = (a, slim) => {
  const on = a('theme', 'system');
  const one = ([icn, key, label]) => `<span class="inline-flex h-7 ${slim ? 'w-8' : 'flex-1'} items-center justify-center gap-1 rounded text-xs ${on === key ? 'bg-tile font-medium text-text' : 'text-text-muted'}" title="${label}">${icon(icn, 'size-3.5')}${slim ? '' : label}</span>`;
  const items = [['sun', 'light', 'Light'], ['moon', 'dark', 'Dark'], ['monitor', 'system', 'System']];
  return slim
    ? `<div class="flex flex-col rounded-md border border-border-strong bg-canvas p-0.5">${items.map(one).join('')}</div>`
    : `<div class="flex rounded-md border border-border-strong bg-canvas p-0.5">${items.map(one).join('')}</div>`;
};

// Settings gear at the foot of the shell. `menu` draws its menu open: Theme and Devices ("Devices" = paired devices page).
const gearMenu = (a, slim) => a.has('menu') ? `
  <div class="absolute z-30 flex w-48 flex-col rounded-md border border-border-strong bg-canvas py-1 text-sm shadow-lg bottom-2 left-full ml-1">
    <div class="flex items-center gap-2 px-3 py-1.5 text-text-muted">${icon('sun-moon', 'size-4')}Theme<span class="ml-auto text-xs">${esc(a('theme', 'system'))}</span>${icon('chevron-right', 'size-4')}</div>
    <div class="flex items-center gap-2 bg-tile px-3 py-1.5 font-medium">${icon('smartphone', 'size-4')}Devices</div>
  </div>` : '';
const gearRow = (a, slim) => slim
  ? `<div class="flex size-8 items-center justify-center rounded ${a.has('menu') ? 'bg-tile text-text' : 'text-text-muted'}" title="Settings">${icon('settings', 'size-4')}</div>`
  : `<div class="flex items-center gap-2 rounded px-3 py-1.5 ${a.has('menu') ? 'bg-tile font-medium text-text' : 'text-text-muted'}">${icon('settings', 'size-4')}Settings</div>`;

wf.define('lf-app', 'block h-full', (a) => {
  const aw = Number(a('aw', 0));
  const slim = a.has('slim');
  const integ = a('integ', '0');
  return `
    <div class="flex h-full flex-col bg-canvas text-sm text-text">
      <wf-header title="lif" icon="box"></wf-header>
      <div class="flex min-h-0 flex-1">
        ${slim ? `
        <aside class="relative flex w-14 shrink-0 flex-col items-center gap-0.5 border-r border-border bg-shell p-2">
          ${navSlim('command', 'Commands', a)}
          ${navs.map(([i, l]) => navSlim(i, l, a)).join('')}
          <div class="mt-auto flex flex-col items-center gap-1 border-t border-border pt-2">
            ${navSlim('shield-check', 'Integrity', a)}
            ${themeCtl(a, true)}
            ${gearRow(a, true)}
          </div>
          ${gearMenu(a, true)}
          <span data-wf-slot="side" class="contents"></span>
        </aside>` : `
        <aside class="relative flex w-56 shrink-0 flex-col gap-1 border-r border-border bg-shell p-3">
          <div class="mb-1 flex items-center gap-2 rounded-md border border-border-strong bg-canvas px-2 py-1.5 text-xs text-text-muted">${icon('command', 'size-3.5')}Command palette<span class="ml-auto rounded border border-border px-1 font-mono text-[10px]">⌘K</span></div>
          ${navs.map(([i, l]) => nav(i, l, a)).join('')}
          <div class="mt-auto flex flex-col gap-1 border-t border-border pt-2">
            <div class="flex items-center gap-1">
              <wf-nav-item icon="shield-check" ${a('active') === 'Integrity' ? 'active' : ''} class="flex-1">Integrity<wf-badge variant="solid" class="ml-2">${esc(integ)}</wf-badge></wf-nav-item>
            </div>
            <div class="px-1 py-1">${themeCtl(a, false)}</div>
            <div class="flex items-center gap-2 px-3 py-1 text-xs text-text-muted">${icon('folder', 'size-3.5')}<span class="font-mono">.lif</span></div>
            <div class="flex items-center gap-2 px-3 py-1 text-xs text-text-muted">${icon('tag', 'size-3.5')}lif v0.22.0</div>
            ${gearRow(a, false)}
          </div>
          ${gearMenu(a, false)}
          <span data-wf-slot="side" class="contents"></span>
        </aside>`}
        ${a.has('full') ? '' : '<main data-wf-slot class="flex min-w-0 flex-1 flex-col gap-3 p-4"></main>'}
        ${a.has('full') ? '<aside data-wf-slot="aside" class="relative min-w-0 flex-1 overflow-hidden bg-shell"></aside>'
          : aw ? `<aside data-wf-slot="aside" class="relative shrink-0 overflow-hidden border-l border-border bg-shell" style="width:${aw}px"></aside>` : ''}
      </div>
    </div>`;
});

// List beside a drawer, without the app frame (states of the drawer on page 3).
wf.define('lf-split', 'flex h-full bg-canvas text-sm text-text', () => `
  <div class="w-[360px] shrink-0 p-3"><lf-mini></lf-mini></div>
  <div data-wf-slot class="relative flex-1 border-l border-border bg-shell"></div>`);

const tab = (icn, label, on) => `<div class="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${on ? 'font-semibold text-text' : 'text-text-muted'}">${icon(icn, 'size-5')}${label}</div>`;
wf.define('lf-tabbar', 'block shrink-0 border-t border-border bg-shell', (a) =>
  `<div class="flex pb-4">${tab('sun', 'Today', a('active') === 'Today')}${tab('list-tree', 'Backlog', a('active') === 'Backlog')}${tab('search', 'Search', a('active') === 'Search')}${tab('plus', 'New', a('active') === 'New')}</div>`);
