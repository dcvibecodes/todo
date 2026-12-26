'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

let pdfJsPromise = null;
function ensurePdfJs() {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
    return Promise.resolve(window.pdfjsLib);
  }
  if (!pdfJsPromise) {
    pdfJsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/pdfjs/pdf.min.js';
      script.async = true;
      script.onload = () => {
        if (window.pdfjsLib) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('PDF preview is unavailable'));
        }
      };
      script.onerror = () => {
        pdfJsPromise = null;
        reject(new Error('PDF preview is unavailable'));
      };
      document.head.appendChild(script);
    });
  }
  return pdfJsPromise;
}
const ICON = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
const viewState = window.TodoViewState;


const COLORS = ['red', 'rose', 'orange', 'yellow', 'lime', 'green', 'teal', 'cyan', 'blue', 'indigo', 'purple', 'pink', 'brown', 'slate', 'gray'];
const colorVar = (color) => `var(--list-${COLORS.includes(color) ? color : 'blue'})`;

const state = {
  authenticated: false,
  needsSetup: false,
  username: null,
  needsUsername: false,
  usernameRequired: false,
  vapidPublicKey: null,
  lists: [],
  reminders: [],
  notes: [],
  docs: [],
  docFormats: [],
  attachments: [],
  storage: null,
  tenant: ['reminders', 'notes', 'docs'].includes(localStorage.getItem('todo.tenant'))
    ? localStorage.getItem('todo.tenant') : 'reminders',
  settings: {},
  storeEpoch: null,
  view: 'today',
  search: '',
  searchOpen: [],
  searchCompleted: [],
  searchNotes: [],
  searchDocs: [],
  searchTotals: { open: 0, completed: 0, notes: 0, docs: 0 },
  searchBest: { open: 0, completed: 0, notes: 0, docs: 0 },
  searchFilter: 'all',
  searchCompletedOpen: false,
  searchTruncated: false,
  searchLoading: false,
  searchOffline: false,
  searchSeq: 0,
  searchQuery: '',
  searchKeepNavigation: false,
  selection: { active: false, type: null, ids: new Set() },
  showCompleted: false,
  editingId: null,
  editingListId: null,
  listTenant: 'reminders',
  noteEditingId: null,
  noteSnapshot: null,
  docEditingId: null,
  docSnapshot: null,
  notePendingFiles: [],
  noteRemovedFiles: [],
  editorPendingFiles: [],
  editorRemovedFiles: [],
  docsUploadFolder: null,
  justAddedId: null,
  selectedColor: 'blue',
  csrfToken: null,
  subscription: null,
  editScope: 'series',
  sortDefault: {
    field: localStorage.getItem('todo.sortField') || 'created',
    dir: localStorage.getItem('todo.sortDir') || 'desc',
  },
  sortOverrides: readSortOverrides(),
  lastListId: Number(localStorage.getItem('todo.lastList')) || null,
};

const ZONES = ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow', 'Africa/Cairo', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Ho_Chi_Minh', 'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Pacific/Auckland'];

// Browsers disagree about which spelling of an IANA zone to report
// (Asia/Calcutta vs Asia/Kolkata, for example). Both are the same zone, so
// collapse aliases before building any picker or syncing a device zone.
const ZONE_ALIASES = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
};

function canonicalZone(zone) {
  return ZONE_ALIASES[zone] || zone;
}

function deviceZone() {
  try {
    return canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
  } catch {
    return '';
  }
}

function availableZones() {
  const zones = new Set();
  for (const zone of [deviceZone(), ...ZONES]) {
    if (zone) zones.add(canonicalZone(zone));
  }
  return [...zones];
}

// Client mirror of the server's rule labels (server/recurrence.js stays canonical).
function parseRuleClient(value) {
  if (!value || value === 'none') return { type: 'none' };
  try {
    const rule = JSON.parse(value);
    return rule && rule.type ? rule : { type: 'none' };
  } catch {
    return { type: 'none' };
  }
}

function repeatLabel(rule) {
  if (!rule || rule.type === 'none') return 'Never';
  const n = rule.interval || 1;
  if (rule.type === 'daily') return n === 1 ? 'Daily' : `Every ${n} days`;
  if (rule.type === 'weekly') return n === 1 ? 'Weekly' : `Every ${n} weeks`;
  if (rule.type === 'monthly') return n === 1 ? 'Monthly' : `Every ${n} months`;
  if (rule.type === 'yearly') return n === 1 ? 'Yearly' : `Every ${n} years`;
  if (rule.type === 'custom') {
    const unit = rule.unit === 'weeks' ? 'week' : rule.unit === 'months' ? 'month' : 'day';
    return `Every ${n} ${unit}${n === 1 ? '' : 's'}`;
  }
  return 'Repeats';
}


const DENSITY_KEY = 'todo-density';
const DENSITY_MODES = ['comfortable', 'compact', 'title-only'];
const DENSITY_LABELS = { comfortable: 'Comfortable', compact: 'Compact', 'title-only': 'Title Only' };
const LIST_PROGRESS_KEY = 'todo.listProgress';
const LIST_PROGRESS_RANGE_KEY = 'todo.listProgressRange';
const LIST_PROGRESS_SYNCED_KEY = 'todo.listProgressSynced';
const LIST_PROGRESS_MODES = ['bar', 'ring', 'off'];
const LIST_PROGRESS_RANGES = ['all', '30d'];
const SETTINGS_PROGRESS_KEYS = ['list_progress', 'list_progress_range'];
const SETTINGS_BODY_KEYS = ['card_body_size'];
const CARD_BODY_SIZE_KEY = 'todo.cardBodySize';
const CARD_BODY_SIZE_DEFAULT = 11.575;
const CARD_BODY_SIZE_MIN = 10.25;
const CARD_BODY_SIZE_MAX = 14.4;
const RETENTION_ORDER = { '1m': 1, '3m': 3, '6m': 6, '12m': 12, forever: Infinity };
const RETENTION_DAYS = { '1m': 30, '3m': 90, '6m': 180, '12m': 365 };
const RETENTION_LABELS = { '1m': '1 month', '3m': '3 months', '6m': '6 months', '12m': '1 year', forever: 'indefinitely' };

function normalizedCardBodySize(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return CARD_BODY_SIZE_DEFAULT;
  return Math.min(CARD_BODY_SIZE_MAX, Math.max(CARD_BODY_SIZE_MIN, n));
}

function storedCardBodySize() {
  const raw = localStorage.getItem(CARD_BODY_SIZE_KEY);
  return raw == null || raw === '' ? null : normalizedCardBodySize(raw);
}

function applyCardBodySize(value) {
  const size = normalizedCardBodySize(value);
  document.documentElement.style.setProperty('--card-body-size', `${size}pt`);
  const label = $('#set-card-body-size-value');
  if (label) label.textContent = `${size.toFixed(2).replace(/\.?0+$/, '')} pt`;
  return size;
}

function listRetention(list) {
  const value = list && list.completed_retention;
  return value in RETENTION_ORDER ? value : 'forever';
}

function retentionLabel(value = 'forever') {
  return RETENTION_LABELS[value] || RETENTION_LABELS.forever;
}

// Sidebar list progress display: 'bar' (bar with counts), 'ring' (ring on
// the dot) or 'off'. Synced through settings; localStorage is only an
// offline/last-known cache so a server value always wins.
function getListProgress() {
  const value = state.settings.list_progress;
  if (LIST_PROGRESS_MODES.includes(value)) return value;
  const cached = localStorage.getItem(LIST_PROGRESS_KEY);
  return LIST_PROGRESS_MODES.includes(cached) ? cached : 'bar';
}

// Which completions the bar/ring counts: 'all' (every completed item kept in
// the list) or '30d' (completed in the last 30 days). Synced too.
function getListProgressRange() {
  const value = state.settings.list_progress_range;
  if (LIST_PROGRESS_RANGES.includes(value)) return value;
  return localStorage.getItem(LIST_PROGRESS_RANGE_KEY) === '30d' ? '30d' : 'all';
}

// Settings-sheet preview: mutate the in-memory value and re-render; Save
// commits it to the server, Cancel restores the snapshot.
function previewListProgress(value) {
  state.settings.list_progress = LIST_PROGRESS_MODES.includes(value) ? value : 'bar';
  renderSidebar();
}

function previewListProgressRange(value) {
  state.settings.list_progress_range = LIST_PROGRESS_RANGES.includes(value) ? value : 'all';
  renderSidebar();
}

function cacheListProgress() {
  if (LIST_PROGRESS_MODES.includes(state.settings.list_progress)) {
    localStorage.setItem(LIST_PROGRESS_KEY, state.settings.list_progress);
  }
  if (LIST_PROGRESS_RANGES.includes(state.settings.list_progress_range)) {
    localStorage.setItem(LIST_PROGRESS_RANGE_KEY, state.settings.list_progress_range);
  }
}

// One-time bridge from the device-local v2.7.0 preference: if this browser
// still has a choice that differs from the server default, seed it on the
// server so an upgrade does not silently reset the display. Skipped when the
// server already holds a v2.7.1 choice (a different device won that race).
async function syncListProgressWithServer() {
  const localProgress = localStorage.getItem(LIST_PROGRESS_KEY);
  const localRange = localStorage.getItem(LIST_PROGRESS_RANGE_KEY);
  const seed = {};
  if (LIST_PROGRESS_MODES.includes(localProgress) && localProgress !== state.settings.list_progress) {
    seed.list_progress = localProgress;
  }
  if (LIST_PROGRESS_RANGES.includes(localRange) && localRange !== state.settings.list_progress_range) {
    seed.list_progress_range = localRange;
  }
  const finish = () => {
    cacheListProgress();
    localStorage.setItem(LIST_PROGRESS_SYNCED_KEY, '1');
  };
  if (localStorage.getItem(LIST_PROGRESS_SYNCED_KEY)) {
    cacheListProgress();
    return;
  }
  const serverAtDefaults = state.settings.list_progress === 'bar'
    && state.settings.list_progress_range === 'all';
  if (!serverAtDefaults) {
    finish();
    return;
  }
  if (!Object.keys(seed).length) {
    finish();
    return;
  }
  try {
    const result = await api('/api/settings', { method: 'POST', body: { settings: seed } });
    state.settings = result.settings || state.settings;
    finish();
  } catch {
    // Offline or a rejected value: keep this device's cached choice and
    // migrate on a later load.
  }
}

let activeViewTransition = null;

function runViewTransition(update) {
  if (MOTION_REDUCED.matches || typeof document.startViewTransition !== 'function' || activeViewTransition) {
    update();
    return;
  }
  try {
    const transition = document.startViewTransition(update);
    activeViewTransition = transition;
    transition.ready.catch(() => {});
    transition.finished.catch(() => {}).finally(() => {
      if (activeViewTransition === transition) activeViewTransition = null;
    });
  } catch {
    update();
  }
}

// Stored density, normalised: anything unrecognised reads as Comfortable.
function densityMode() {
  const stored = localStorage.getItem(DENSITY_KEY);
  return DENSITY_MODES.includes(stored) ? stored : 'comfortable';
}

function syncDensityUI(density = densityMode()) {
  const content = $('#content');
  // Density applies to every card view in the main pane (folder cards, smart
  // views, and the Notes/Docs All views). Search results stay Comfortable
  // because the density control is hidden while searching. The sidebar's
  // folder navigation and Day Peek preview are outside #content and stay
  // Comfortable.
  const activeDensity = state.view !== 'home' && !state.search ? density : 'comfortable';
  if (content) {
    content.dataset.density = activeDensity === 'comfortable' ? 'comfortable' : 'compact';
    content.dataset.cardLayout = activeDensity === 'title-only' ? 'title-only' : '';
  }
  const button = $('#density-toggle');
  if (button) {
    const label = `Density: ${DENSITY_LABELS[density]}. Tap to change.`;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.dataset.density = density;
    const icon = $('#density-toggle-icon');
    if (icon) icon.setAttribute('href', `#i-density-${density}`);
  }
}

function applyDensity(animate = false) {
  const update = () => {
    syncDensityUI();
    if (document.readyState !== 'loading') syncNoteExpanders();
  };
  if (animate) runViewTransition(update);
  else update();
  return densityMode();
}

function toggleDensity() {
  const next = DENSITY_MODES[(DENSITY_MODES.indexOf(densityMode()) + 1) % DENSITY_MODES.length];
  localStorage.setItem(DENSITY_KEY, next);
  applyDensity(true);
  const select = $('#set-density');
  if (select) select.value = next;
  if (settingsSnapshot) updateSettingsDirty();
  toast(`${DENSITY_LABELS[next]} density`);
}

function updateBadge() {
  try {
    const limit = endOfToday();
    const count = incompleteReminders()
      .filter((reminder) => reminder.due_at && new Date(reminder.due_at) <= limit && !isSnoozed(reminder)).length;
    if ('setAppBadge' in navigator && navigator.setAppBadge) {
      if (count > 0) navigator.setAppBadge(count);
      else if ('clearAppBadge' in navigator) navigator.clearAppBadge();
    }
  } catch {
    // Badging is best-effort: skip silently where unsupported.
  }
}

// The device zone is reported to the server on open/resume so floating
// reminders ("6pm wherever I am") fire in the last confirmed zone. Because a
// second device in another zone would otherwise silently move everything, a
// change that would move items asks first and offers Undo.
const ZONE_PROMPT_KEY = 'todo.zone-prompt-dismissed';
let pendingZone = null;

async function syncDeviceZone() {
  if (!state.authenticated) return;
  const zone = deviceZone();
  const stored = canonicalZone(state.settings.device_zone || '');
  if (!zone || zone === stored) return;
  if (localStorage.getItem(ZONE_PROMPT_KEY) === zone) return;
  try {
    await requestDeviceZone(zone);
  } catch {
    // Offline or failed: the old zone stands until the next open.
  }
}

async function requestDeviceZone(zone, options = {}) {
  const preview = await api('/api/settings/zone-preview', {
    method: 'POST',
    body: { zone },
  });
  if (!preview.from || !preview.count) {
    const result = await applyDeviceZone(zone, preview.from);
    if (options.notify && !result?.floatingMoved) toast(`Time zone is now ${zone}`);
    return;
  }
  openZonePrompt(preview);
}

async function applyDeviceZone(zone, fromZone) {
  const result = await api('/api/settings', {
    method: 'POST',
    body: { settings: { device_zone: zone } },
  });
  state.settings = result.settings || state.settings;
  render();
  renderDeviceZoneRow();
  if (result.floatingMoved) {
    const count = result.floatingMoved;
    toast(
      `Time zone is now ${zone}; moved ${count} floating item${count === 1 ? '' : 's'}`,
      'Undo',
      () => undoDeviceZone(fromZone, result.moved || [])
    );
  }
  return result;
}

async function undoDeviceZone(fromZone, moved) {
  try {
    const result = await api('/api/settings/zone-undo', {
      method: 'POST',
      body: { device_zone: fromZone, restore: moved },
    });
    state.settings = result.settings || state.settings;
    await loadState();
    render();
    renderDeviceZoneRow();
    // The user just chose the old zone; don't ask again until the device
    // actually moves to a different zone.
    const zone = deviceZone();
    if (zone) localStorage.setItem(ZONE_PROMPT_KEY, zone);
    toast('Time zone change undone');
  } catch (err) {
    toast(err.message);
  }
}

function openZonePrompt(preview) {
  pendingZone = preview;
  const count = preview.count;
  $('#zone-prompt-text').textContent =
    `This device is now in ${preview.to}. Move ${count} floating item${count === 1 ? '' : 's'} from ${preview.from} so they keep the same clock time?`;
  $('#zone-move').textContent = `Move ${count} item${count === 1 ? '' : 's'}`;
  openSheet('#zone-sheet');
}

function keepDeviceZone() {
  if (pendingZone) localStorage.setItem(ZONE_PROMPT_KEY, pendingZone.to);
  pendingZone = null;
}

async function moveDeviceZone() {
  const preview = pendingZone;
  pendingZone = null;
  closeSheet('#zone-sheet');
  if (!preview) return;
  try {
    await applyDeviceZone(preview.to, preview.from);
  } catch (err) {
    toast(err.message);
  }
}

async function useThisDeviceZone() {
  const zone = deviceZone();
  if (!zone || zone === canonicalZone(state.settings.device_zone || '')) return;
  try {
    await requestDeviceZone(zone, { notify: true });
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- Utilities ---------------- */

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'style') {
      for (const [prop, val] of Object.entries(value)) {
        if (prop.startsWith('--')) node.style.setProperty(prop, val);
        else node.style[prop] = val;
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, value);
    }
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

async function requestJson(res) {
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON proxy/error page */ }
  if (!res.ok) {
    if (res.status === 401 && state.authenticated) {
      state.authenticated = false;
      showAuth();
    }
    const requestId = (data && data.request_id) || res.headers.get('x-request-id');
    let message = data && data.error;
    if (!message) {
      if (res.status === 413) message = 'Upload is too large for the server or proxy limit';
      else if (res.status === 502 || res.status === 504) message = 'The server did not respond in time';
      else message = `Request failed (HTTP ${res.status})`;
    }
    if (requestId && (!data || !data.error || res.status >= 500)) message += ` (request ${requestId})`;
    throw new Error(message);
  }
  return data;
}

async function api(path, options = {}) {
  const init = {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers: {},
  };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  if (state.csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(init.method.toUpperCase())) {
    init.headers['X-CSRF-Token'] = state.csrfToken;
  }
  return requestJson(await fetch(path, init));
}

let toastTimer = null;

function hideToast(instant = false) {
  const node = $('#toast');
  if (!node || node.hidden) return;
  clearTimeout(toastTimer);
  node.getAnimations().forEach((animation) => animation.cancel());
  if (instant || MOTION_REDUCED.matches) {
    node.hidden = true;
    return;
  }
  const anim = node.animate(
    [{ opacity: 1, transform: 'translate(-50%, 0)' }, { opacity: 0, transform: 'translate(-50%, 6px)' }],
    { duration: 150, easing: 'ease-out' },
  );
  anim.onfinish = () => { node.hidden = true; };
}

function toast(message, actionLabel, action) {
  const node = $('#toast');
  clearTimeout(toastTimer);
  node.getAnimations().forEach((animation) => animation.cancel());
  node.replaceChildren(el('span', { text: message }));
  if (actionLabel && action) {
    const button = el('button', { type: 'button', class: 'toast-action', text: actionLabel });
    button.addEventListener('click', () => {
      hideToast(true);
      action();
    });
    node.append(button);
  }
  node.hidden = false;
  toastTimer = setTimeout(() => hideToast(), action ? 10000 : 3200);
}

/* ---------------- Scratch pad ---------------- */

const SCRATCHPAD_MAX = 200000;
const SCRATCHPAD_POS_KEY = 'todo.scratchpadPos';
const SCRATCHPAD_MARGIN = 8;

function readScratchpadPosition() {
  try {
    const saved = JSON.parse(localStorage.getItem(SCRATCHPAD_POS_KEY) || 'null');
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
      return { left: saved.left, top: saved.top };
    }
  } catch { /* ignore a bad stored position */ }
  return null;
}

const scratchpadState = {
  open: false,
  loaded: false,
  text: '',
  savedText: '',
  saving: false,
  saveAgain: false,
  savePromise: null,
  interval: null,
  statusTimer: null,
  fetchSeq: 0,
  epoch: 0,
  position: readScratchpadPosition(),
  current: null,
  drag: null,
  resize: null,
  scrollLock: null,
  layoutFrame: 0,
  layoutPreserveBottom: false,
  growFrame: 0,
};

function scratchpadElements() {
  return {
    button: $('#scratchpad-btn'),
    pop: $('#scratchpad-pop'),
    head: $('#scratchpad-head'),
    field: $('#scratchpad-text'),
    status: $('#scratchpad-status'),
    close: $('#scratchpad-close'),
    grip: $('#scratchpad-resize'),
  };
}

function setScratchpadStatus(message, kind = '') {
  const { status } = scratchpadElements();
  if (!status) return;
  clearTimeout(scratchpadState.statusTimer);
  status.textContent = message;
  status.classList.toggle('is-saved', kind === 'saved');
  status.classList.toggle('is-error', kind === 'error');
  if (kind === 'saved') {
    scratchpadState.statusTimer = setTimeout(() => {
      if (status.textContent === 'Saved') status.textContent = '';
    }, 1800);
  }
}

function scratchpadHasChanges() {
  return scratchpadState.text !== scratchpadState.savedText;
}

function scratchpadViewport() {
  const viewport = window.visualViewport;
  if (!viewport) {
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }
  return {
    left: viewport.offsetLeft,
    top: viewport.offsetTop,
    width: viewport.width,
    height: viewport.height,
  };
}

function clampScratchpadPos(left, top, width, height) {
  const viewport = scratchpadViewport();
  const minLeft = viewport.left + SCRATCHPAD_MARGIN;
  const minTop = viewport.top + SCRATCHPAD_MARGIN;
  const maxLeft = Math.max(minLeft, viewport.left + viewport.width - width - SCRATCHPAD_MARGIN);
  const maxTop = Math.max(minTop, viewport.top + viewport.height - height - SCRATCHPAD_MARGIN);
  return {
    left: Math.min(Math.max(left, minLeft), maxLeft),
    top: Math.min(Math.max(top, minTop), maxTop),
  };
}

function layoutScratchpad({ initial = false, preserveBottom = false } = {}) {
  const { pop, button } = scratchpadElements();
  if (!pop || !scratchpadState.open) return;
  const viewport = scratchpadViewport();
  pop.style.maxHeight = `${Math.max(200, Math.round(viewport.height - SCRATCHPAD_MARGIN * 2))}px`;
  const rect = pop.getBoundingClientRect();
  const previous = scratchpadState.current;
  let left;
  let top;

  if (initial || !previous) {
    const saved = scratchpadState.position;
    if (saved) {
      left = saved.left;
      top = saved.top;
    } else {
      const buttonRect = button ? button.getBoundingClientRect() : null;
      const anchorRight = buttonRect ? buttonRect.right : viewport.left + viewport.width - 12;
      left = anchorRight - rect.width;
      top = (buttonRect ? buttonRect.top : viewport.top + viewport.height - 140) - 12 - rect.height;
    }
  } else {
    left = previous.left;
    top = preserveBottom ? previous.top + previous.height - rect.height : previous.top;
  }

  const pos = clampScratchpadPos(left, top, rect.width, rect.height);
  pop.style.left = `${Math.round(pos.left)}px`;
  pop.style.top = `${Math.round(pos.top)}px`;
  scratchpadState.current = {
    left: pos.left,
    top: pos.top,
    width: rect.width,
    height: rect.height,
  };
}

function scheduleScratchpadLayout({ preserveBottom = false } = {}) {
  if (!scratchpadState.open) return;
  scratchpadState.layoutPreserveBottom = scratchpadState.layoutPreserveBottom || preserveBottom;
  if (scratchpadState.layoutFrame) return;
  scratchpadState.layoutFrame = requestAnimationFrame(() => {
    scratchpadState.layoutFrame = 0;
    const preserve = scratchpadState.layoutPreserveBottom;
    scratchpadState.layoutPreserveBottom = false;
    layoutScratchpad({ preserveBottom: preserve });
  });
}

function persistScratchpadPosition() {
  const current = scratchpadState.current;
  if (!current) return;
  scratchpadState.position = { left: current.left, top: current.top };
  try {
    localStorage.setItem(SCRATCHPAD_POS_KEY, JSON.stringify(scratchpadState.position));
  } catch { /* storage can be unavailable */ }
}

function autoGrowScratchpadField() {
  if (!scratchpadState.open) return;
  const { field } = scratchpadElements();
  const wrap = field ? field.closest('.scratch-field-wrap') : null;
  if (!field || !wrap) return;
  const viewport = scratchpadViewport();
  const max = Math.max(120, Math.round(viewport.height - 140));
  const current = field.clientHeight;
  if (field.scrollHeight <= current + 2) return;
  const next = Math.min(field.scrollHeight + 2, max);
  if (next <= current + 2) return;
  wrap.style.height = `${next}px`;
  scheduleScratchpadLayout({ preserveBottom: true });
}

function scheduleScratchpadAutoGrow() {
  if (scratchpadState.growFrame) return;
  scratchpadState.growFrame = requestAnimationFrame(() => {
    scratchpadState.growFrame = 0;
    autoGrowScratchpadField();
  });
}

function lockScratchpadScroll() {
  if (scratchpadState.scrollLock) return;
  const pageTop = window.scrollY || pageScroller().scrollTop || 0;
  scratchpadState.scrollLock = {
    pageTop,
    bodyTop: document.body.style.top,
  };
  document.body.classList.add('scratchpad-lock');
  if (PAGE_SCROLL_MEDIA.matches) document.body.style.top = `-${pageTop}px`;
}

function unlockScratchpadScroll() {
  const lock = scratchpadState.scrollLock;
  if (!lock) return;
  scratchpadState.scrollLock = null;
  document.body.classList.remove('scratchpad-lock');
  document.body.style.top = lock.bodyTop || '';
  if (PAGE_SCROLL_MEDIA.matches) pageScroller().scrollTop = lock.pageTop;
}

function readScratchpadField() {
  const { field } = scratchpadElements();
  if (field && !field.disabled) scratchpadState.text = field.value;
  return field;
}

async function loadScratchpad({ initial = false } = {}) {
  const seq = ++scratchpadState.fetchSeq;
  const epoch = scratchpadState.epoch;
  const localText = scratchpadState.text;
  const localSaved = scratchpadState.savedText;
  const wasClean = localText === localSaved;
  try {
    const data = await api('/api/scratchpad');
    if (seq !== scratchpadState.fetchSeq || epoch !== scratchpadState.epoch) return false;
    const text = typeof data.text === 'string' ? data.text : '';
    const { field } = scratchpadElements();
    if (field && Number.isFinite(data.max_length)) field.maxLength = data.max_length;
    scratchpadState.loaded = true;
    if (initial || (wasClean && scratchpadState.text === localText && scratchpadState.savedText === localSaved)) {
      scratchpadState.text = text;
      scratchpadState.savedText = text;
      if (field) { field.value = text; field.disabled = false; }
      if (scratchpadState.open) {
        setScratchpadStatus('', '');
        autoGrowScratchpadField();
      }
    }
    return true;
  } catch {
    if (seq !== scratchpadState.fetchSeq || epoch !== scratchpadState.epoch) return false;
    if (initial) {
      const { field } = scratchpadElements();
      if (field) field.disabled = false;
      if (scratchpadState.open) setScratchpadStatus('Could not load', 'error');
    } else if (scratchpadState.open) {
      setScratchpadStatus('Could not refresh', 'error');
    }
    return false;
  }
}

function saveScratchpad({ keepalive = false, retryIfBusy = false } = {}) {
  if (!state.authenticated) return Promise.resolve(false);
  readScratchpadField();
  if (!scratchpadHasChanges()) return Promise.resolve(true);
  if (scratchpadState.saving) {
    if (retryIfBusy) scratchpadState.saveAgain = true;
    return scratchpadState.savePromise || Promise.resolve(false);
  }

  const epoch = scratchpadState.epoch;
  const text = scratchpadState.text;
  scratchpadState.saving = true;
  scratchpadState.saveAgain = false;
  if (scratchpadState.open) setScratchpadStatus('Saving…');

  const headers = { 'Content-Type': 'application/json' };
  if (state.csrfToken) headers['X-CSRF-Token'] = state.csrfToken;
  const init = {
    method: 'PATCH',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({ text }),
  };
  if (keepalive && text.length < 60000) init.keepalive = true;

  const promise = (async () => {
    try {
      const response = await fetch('/api/scratchpad', init);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not save scratch pad');
      if (epoch !== scratchpadState.epoch) return false;
      scratchpadState.loaded = true;
      scratchpadState.savedText = text;
      if (scratchpadState.open) {
        if (scratchpadState.text === text) setScratchpadStatus('Saved', 'saved');
        else setScratchpadStatus('');
      }
      return true;
    } catch {
      if (epoch !== scratchpadState.epoch) return false;
      if (scratchpadState.open) setScratchpadStatus('Could not save', 'error');
      else toast('Scratch pad could not be saved');
      return false;
    } finally {
      if (epoch === scratchpadState.epoch) {
        scratchpadState.saving = false;
        scratchpadState.savePromise = null;
        if (scratchpadState.saveAgain) {
          scratchpadState.saveAgain = false;
          if (scratchpadHasChanges()) saveScratchpad();
        }
      }
    }
  })();
  scratchpadState.savePromise = promise;
  return promise;
}

function flushScratchpad({ keepalive = false } = {}) {
  readScratchpadField();
  return saveScratchpad({ keepalive, retryIfBusy: true });
}

async function flushScratchpadAndWait() {
  await flushScratchpad();
  if (scratchpadHasChanges()) await flushScratchpad();
}

function startScratchpadDrag(event) {
  if (!scratchpadState.open || (event.button !== undefined && event.button > 0)) return;
  if (event.target instanceof Element && event.target.closest('button, textarea, .scratch-resize')) return;
  const { head } = scratchpadElements();
  const current = scratchpadState.current;
  if (!head || !current) return;
  event.preventDefault();
  scratchpadState.drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    left: current.left,
    top: current.top,
    width: current.width,
    height: current.height,
  };
  try { head.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  document.body.classList.add('scratchpad-dragging');
}

function moveScratchpadDrag(event) {
  const drag = scratchpadState.drag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  event.preventDefault();
  const pos = clampScratchpadPos(
    drag.left + event.clientX - drag.startX,
    drag.top + event.clientY - drag.startY,
    drag.width,
    drag.height,
  );
  const { pop } = scratchpadElements();
  if (!pop) return;
  pop.style.left = `${Math.round(pos.left)}px`;
  pop.style.top = `${Math.round(pos.top)}px`;
  scratchpadState.current = { ...pos, width: drag.width, height: drag.height };
}

function endScratchpadDrag(event) {
  const drag = scratchpadState.drag;
  if (!drag || (event && event.pointerId !== drag.pointerId)) return;
  scratchpadState.drag = null;
  document.body.classList.remove('scratchpad-dragging');
  const { head } = scratchpadElements();
  if (head) {
    try { head.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
  }
  persistScratchpadPosition();
}

function startScratchpadResize(event) {
  if (!scratchpadState.open || (event.button !== undefined && event.button > 0)) return;
  const { pop, grip } = scratchpadElements();
  const wrap = pop ? pop.querySelector('.scratch-field-wrap') : null;
  if (!pop || !grip || !wrap) return;
  event.preventDefault();
  event.stopPropagation();
  scratchpadState.resize = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    width: pop.offsetWidth,
    height: wrap.offsetHeight,
  };
  try { grip.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  document.body.classList.add('scratchpad-resizing');
}

function moveScratchpadResize(event) {
  const resize = scratchpadState.resize;
  if (!resize || event.pointerId !== resize.pointerId) return;
  event.preventDefault();
  const { pop } = scratchpadElements();
  const wrap = pop ? pop.querySelector('.scratch-field-wrap') : null;
  if (!pop || !wrap) return;
  const viewport = scratchpadViewport();
  const maxWidth = Math.max(280, Math.min(720, Math.round(viewport.width - 16)));
  const maxHeight = Math.max(120, Math.round(viewport.height - 140));
  const width = Math.max(280, Math.min(maxWidth, resize.width + event.clientX - resize.startX));
  const height = Math.max(120, Math.min(maxHeight, resize.height + event.clientY - resize.startY));
  pop.style.width = `${Math.round(width)}px`;
  wrap.style.height = `${Math.round(height)}px`;
  layoutScratchpad();
}

function endScratchpadResize(event) {
  const resize = scratchpadState.resize;
  if (!resize || (event && event.pointerId !== resize.pointerId)) return;
  scratchpadState.resize = null;
  document.body.classList.remove('scratchpad-resizing');
  const { grip } = scratchpadElements();
  if (grip) {
    try { grip.releasePointerCapture(resize.pointerId); } catch { /* already released */ }
  }
  persistScratchpadPosition();
}

async function openScratchpad() {
  if (!state.authenticated) return;
  const { button, pop, field } = scratchpadElements();
  if (!pop || !field) return;
  if (scratchpadState.open) {
    field.focus();
    return;
  }

  scratchpadState.open = true;
  scratchpadState.current = null;
  pop.hidden = false;
  pop.style.visibility = 'hidden';
  if (button) button.setAttribute('aria-expanded', 'true');
  document.body.classList.add('scratchpad-open');
  lockScratchpadScroll();
  layoutScratchpad({ initial: true });
  pop.style.visibility = '';
  scheduleScratchpadLayout();

  clearInterval(scratchpadState.interval);
  scratchpadState.interval = setInterval(() => {
    if (scratchpadState.open && scratchpadHasChanges()) saveScratchpad();
  }, 5000);

  const initial = !scratchpadState.loaded;
  field.value = scratchpadState.text;
  field.disabled = initial;
  setScratchpadStatus(initial ? 'Loading…' : '');
  await loadScratchpad({ initial });
  if (!scratchpadState.open) return;
  field.disabled = false;
  field.focus();
  autoGrowScratchpadField();
}

function closeScratchpad({ save = true } = {}) {
  if (!scratchpadState.open) return;
  readScratchpadField();
  scratchpadState.open = false;
  endScratchpadDrag();
  endScratchpadResize();
  clearInterval(scratchpadState.interval);
  scratchpadState.interval = null;
  const { button, pop } = scratchpadElements();
  if (pop) {
    pop.hidden = true;
    pop.style.visibility = '';
  }
  if (button) button.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('scratchpad-open');
  unlockScratchpadScroll();
  setScratchpadStatus('');
  if (save) flushScratchpad();
}

function resetScratchpadState() {
  scratchpadState.epoch += 1;
  scratchpadState.fetchSeq += 1;
  scratchpadState.open = false;
  scratchpadState.loaded = false;
  scratchpadState.text = '';
  scratchpadState.savedText = '';
  scratchpadState.saving = false;
  scratchpadState.saveAgain = false;
  scratchpadState.savePromise = null;
  scratchpadState.current = null;
  scratchpadState.drag = null;
  scratchpadState.resize = null;
  clearInterval(scratchpadState.interval);
  scratchpadState.interval = null;
  clearTimeout(scratchpadState.statusTimer);
  if (scratchpadState.layoutFrame) cancelAnimationFrame(scratchpadState.layoutFrame);
  scratchpadState.layoutFrame = 0;
  if (scratchpadState.growFrame) cancelAnimationFrame(scratchpadState.growFrame);
  scratchpadState.growFrame = 0;
  const { button, pop, field, status } = scratchpadElements();
  const wrap = pop ? pop.querySelector('.scratch-field-wrap') : null;
  if (pop) {
    pop.hidden = true;
    pop.style.visibility = '';
    pop.style.left = '';
    pop.style.top = '';
    pop.style.width = '';
    pop.style.maxHeight = '';
  }
  if (wrap) wrap.style.height = '';
  if (button) button.setAttribute('aria-expanded', 'false');
  if (field) { field.value = ''; field.disabled = false; }
  if (status) { status.textContent = ''; status.classList.remove('is-saved', 'is-error'); }
  document.body.classList.remove('scratchpad-open', 'scratchpad-dragging', 'scratchpad-resizing');
  unlockScratchpadScroll();
}

function initScratchpad() {
  const { button, pop, head, field, close, grip } = scratchpadElements();
  if (!button || !pop || !field) return;
  field.maxLength = SCRATCHPAD_MAX;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    openScratchpad();
  });
  if (close) {
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      closeScratchpad();
    });
  }
  field.addEventListener('input', () => {
    scratchpadState.text = field.value;
    setScratchpadStatus('');
    scheduleScratchpadAutoGrow();
  });
  if (head) {
    head.addEventListener('pointerdown', startScratchpadDrag);
    head.addEventListener('pointermove', moveScratchpadDrag);
    head.addEventListener('pointerup', endScratchpadDrag);
    head.addEventListener('pointercancel', endScratchpadDrag);
  }
  if (grip) {
    grip.addEventListener('pointerdown', startScratchpadResize);
    grip.addEventListener('pointermove', moveScratchpadResize);
    grip.addEventListener('pointerup', endScratchpadResize);
    grip.addEventListener('pointercancel', endScratchpadResize);
  }
  document.addEventListener('pointerdown', (event) => {
    if (!scratchpadState.open) return;
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('#scratchpad-pop, #scratchpad-btn')) return;
    closeScratchpad();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !scratchpadState.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeScratchpad();
  }, true);
  document.addEventListener('wheel', (event) => {
    if (!scratchpadState.open) return;
    if (event.target instanceof Element && event.target.closest('#scratchpad-pop')) return;
    event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener('touchmove', (event) => {
    if (!scratchpadState.open) return;
    if (event.target instanceof Element && event.target.closest('#scratchpad-pop')) return;
    event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushScratchpad({ keepalive: true });
  });
  window.addEventListener('pagehide', () => flushScratchpad({ keepalive: true }));
  window.addEventListener('blur', () => flushScratchpad());
  window.addEventListener('resize', () => scheduleScratchpadLayout());
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => scheduleScratchpadLayout());
    window.visualViewport.addEventListener('scroll', () => scheduleScratchpadLayout());
  }
}

/* ---------------- Resizable desktop folders pane ---------------- */

const SIDEBAR_MIN_WIDTH = 256;
const SIDEBAR_MAX_WIDTH = 416;
const SIDEBAR_DEFAULT_WIDTH = 320;
const SIDEBAR_WIDTH_KEY = 'todo.sidebarWidth';

function clampSidebarWidth(width) {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(width)));
}

function applySidebarWidth(width, { persist = false } = {}) {
  const next = clampSidebarWidth(width);
  document.documentElement.style.setProperty('--sidebar-width', `${next}px`);
  document.body.classList.toggle('sidebar-narrow', next < 300);
  scheduleDayStripLabelSync();
  const handle = $('#sidebar-resizer');
  if (handle) handle.setAttribute('aria-valuenow', String(next));
  if (persist) {
    try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(next)); } catch { /* storage can be unavailable */ }
  }
  return next;
}

function storedSidebarWidth() {
  const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
  return Number.isFinite(value) ? clampSidebarWidth(value) : SIDEBAR_DEFAULT_WIDTH;
}

function initSidebarResizer() {
  applySidebarWidth(storedSidebarWidth());
  const handle = $('#sidebar-resizer');
  if (!handle) return;
  let drag = null;

  const finish = (event) => {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    const sidebar = $('.sidebar');
    if (sidebar) applySidebarWidth(sidebar.getBoundingClientRect().width, { persist: true });
    document.body.classList.remove('sidebar-resizing');
    try { handle.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
    drag = null;
  };

  handle.addEventListener('pointerdown', (event) => {
    if (!isSplitLayout() || (event.button !== undefined && event.button > 0)) return;
    const sidebar = $('.sidebar');
    if (!sidebar) return;
    event.preventDefault();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: sidebar.getBoundingClientRect().width,
    };
    try { handle.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    document.body.classList.add('sidebar-resizing');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    applySidebarWidth(drag.startWidth + event.clientX - drag.startX);
  });
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  handle.addEventListener('keydown', (event) => {
    if (!isSplitLayout()) return;
    const sidebar = $('.sidebar');
    if (!sidebar) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 8;
    applySidebarWidth(sidebar.getBoundingClientRect().width + (event.key === 'ArrowRight' ? step : -step), { persist: true });
  });
}

function showFieldError(input, messageNode, message) {
  messageNode.textContent = message;
  messageNode.hidden = false;
  if (!MOTION_REDUCED.matches) {
    messageNode.getAnimations().forEach((animation) => animation.cancel());
    messageNode.animate(
      [{ opacity: 0, transform: 'translateY(-2px)' }, { opacity: 1, transform: 'none' }],
      { duration: 160, easing: 'ease-out' },
    );
  }
  input.setAttribute('aria-invalid', 'true');
  input.focus();
}

function clearFieldError(input, messageNode) {
  messageNode.hidden = true;
  messageNode.textContent = '';
  input.removeAttribute('aria-invalid');
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function localDateValue(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTimeValue(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function endOfToday() {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function dueValue(reminder) {
  return reminder.due_at ? new Date(reminder.due_at).getTime() : Number.MAX_SAFE_INTEGER;
}

function formatDue(reminder) {
  if (!reminder.due_at) return null;
  const date = new Date(reminder.due_at);
  const today = startOfToday();
  const dueDay = new Date(date);
  dueDay.setHours(0, 0, 0, 0);
  const dayDiff = Math.round((dueDay - today) / 86400000);
  let day;
  if (dayDiff === 0) day = 'Today';
  else if (dayDiff === 1) day = 'Tomorrow';
  else if (dayDiff === -1) day = 'Yesterday';
  else if (date.getFullYear() === today.getFullYear()) {
    day = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  } else {
    day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const time = reminder.has_time
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : '';
  const overdue = !reminder.completed && (
    reminder.has_time ? date.getTime() < Date.now() : dueDay.getTime() < today.getTime()
  );
  return { day, time, text: time ? day + ' ' + time : day, overdue, dayDiff };
}

// Relative wording for the due line: "in 5 days" or "3 days overdue".
// Today and tomorrow are skipped: formatDue already renders those as the words
// "Today" / "Tomorrow", so a countdown there would just repeat the date.
// Completed items never say overdue — a finished item is not late.
function dueCountdown(due, completed) {
  if (!due || typeof due.dayDiff !== 'number') return '';
  const diff = due.dayDiff;
  if (diff >= 2) return `in ${diff} days`;
  if (diff >= 0) return '';
  if (completed) return '';
  const late = Math.abs(diff);
  return late === 1 ? '1 day overdue' : `${late} days overdue`;
}

function formatAddedDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatRecordDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function listById(id) {
  return state.lists.find((list) => list.id === id) || null;
}

function tenantOf(list) {
  return list && (list.tenant === 'notes' || list.tenant === 'docs') ? list.tenant : 'reminders';
}

function foldersFor(tenant) {
  return state.lists.filter((list) => tenantOf(list) === tenant);
}

function systemFolder(tenant) {
  return foldersFor(tenant).find((list) => list.is_system) || null;
}

function noteById(id) {
  return state.notes.find((note) => note.id === id) || null;
}

function docById(id) {
  return state.docs.find((doc) => doc.id === id) || null;
}

function attachmentsFor(ownerType, ownerId) {
  return state.attachments.filter((file) => file.owner_type === ownerType && file.owner_id === ownerId);
}

function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function defaultListId() {
  if (state.view !== 'home' && typeof state.view === 'number' && listById(state.view)
    && tenantOf(listById(state.view)) === 'reminders') {
    return state.view;
  }
  const unlisted = foldersFor('reminders').find((list) => list.is_system);
  if (unlisted) return unlisted.id;
  if (state.lastListId && listById(state.lastListId)
    && tenantOf(listById(state.lastListId)) === 'reminders') return state.lastListId;
  const first = foldersFor('reminders')[0];
  return first ? first.id : null;
}

function setLastList(id) {
  state.lastListId = id;
  localStorage.setItem('todo.lastList', String(id));
}

/* ---------------- Auth ---------------- */

async function boot() {
  registerServiceWorker();
  // A refresh closes every sheet but its history marker can survive the
  // reload; drop it so Back navigates instead of closing nothing.
  if (history.state && history.state.todoSheet) {
    try { history.replaceState(null, ''); } catch { /* ignore */ }
  }
  try {
    const session = await api('/api/session');
    state.needsSetup = session.needsSetup;
    state.usernameRequired = Boolean(session.usernameRequired);
    if (!session.authenticated) return showAuth();
    await enterAuthenticatedApp(session);
  } catch (err) {
    // Never paint the empty "A fresh start" state on a failed first load —
    // that made a slow/aborted /api/state response look like lost data.
    if (state.authenticated) showLoadError(err);
    else toast(err.message);
  }
}

function showLoadError(err) {
  state.authenticated = true;
  document.body.classList.remove('app-loading');
  $('#auth').hidden = true;
  $('#shell').hidden = false;
  document.body.dataset.screen = 'detail';
  const content = $('#content');
  if (!content) return;
  const message = err && err.message ? err.message : 'The connection timed out or dropped.';
  const retry = el('button', {
    type: 'button',
    class: 'primary-btn',
    text: 'Try again',
    onclick: async () => {
      showAppLoading();
      try {
        await loadState();
        lastResumeRefreshAt = Date.now();
        showApp();
        syncPushState();
        if (!state.needsUsername) syncDeviceZone();
        updateUsernameGate();
      } catch (nextErr) {
        showLoadError(nextErr);
      }
    },
  });
  content.replaceChildren(el('div', { class: 'empty load-error' }, [
    el('h3', { class: 'empty-heading', text: 'Could not load Workspace' }),
    el('p', { text: 'Your items are safe. The connection to the server timed out or dropped.' }),
    el('p', { class: 'notify-hint', text: message }),
    retry,
  ]));
  toast('Could not load Workspace — try again');
}

function hideUsernameGate() {
  const gate = $('#username-gate');
  if (gate) gate.hidden = true;
  document.body.classList.remove('gate-open');
  if ($('#shell')) $('#shell').inert = false;
}

function showAuth() {
  closeMovePicker();
  closeHighlightPicker();
  resetScratchpadState();
  document.body.classList.remove('app-loading');
  state.authenticated = false;
  state.needsUsername = false;
  hideUsernameGate();
  $$('.sheet').forEach((sheet) => { sheet.hidden = true; });
  syncSheetState();
  $('#auth').hidden = false;
  $('#shell').hidden = true;
  const askUsername = state.needsSetup || state.usernameRequired;
  $('#auth-username').hidden = !askUsername;
  $('#auth-confirm').hidden = !state.needsSetup;
  $('#auth-sub').textContent = state.needsSetup
    ? 'Choose a username and password to protect your items'
    : state.usernameRequired
      ? 'Enter your username and password to continue'
      : 'Enter your password to continue';
  $('#auth-submit').textContent = state.needsSetup ? 'Create Account' : 'Unlock';
  $('#auth-password').setAttribute('autocomplete', state.needsSetup ? 'new-password' : 'current-password');
  $('#auth-username').value = '';
  $('#auth-password').value = '';
  $('#auth-confirm').value = '';
  $('#auth-error').hidden = true;
  setTimeout(() => (askUsername ? $('#auth-username') : $('#auth-password')).focus(), 50);
}

function authError(message) {
  const node = $('#auth-error');
  node.textContent = message;
  node.hidden = false;
}

async function enterAuthenticatedApp(session) {
  state.needsSetup = false;
  state.authenticated = true;
  state.usernameRequired = Boolean(session.usernameRequired);
  state.username = session.username || null;
  state.needsUsername = Boolean(session.needsUsername);
  state.csrfToken = session.csrfToken;
  state.vapidPublicKey = session.vapidPublicKey;
  showAppLoading();
  await loadState();
  lastResumeRefreshAt = Date.now();
  showApp();
  syncPushState();
  if (!state.needsUsername) syncDeviceZone();
  updateUsernameGate();
}

async function submitAuth(event) {
  event.preventDefault();
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value;
  const confirm = $('#auth-confirm').value;
  if (state.needsSetup) {
    if (!username) return authError('Choose a username');
    if (username.length > 50) return authError('Username must be 50 characters or fewer');
    if (password.length < 8) return authError('Use at least 8 characters');
    if (password !== confirm) return authError('Passwords do not match');
  } else if (state.usernameRequired && !username) {
    return authError('Enter your username and password');
  }
  try {
    await api(state.needsSetup ? '/api/setup' : '/api/login', {
      method: 'POST',
      body: state.needsSetup
        ? { username, password, confirm }
        : state.usernameRequired ? { username, password } : { password },
    });
    await enterAuthenticatedApp(await api('/api/session'));
  } catch (err) {
    authError(err.message);
  }
}

function updateUsernameGate() {
  const show = state.authenticated && state.needsUsername;
  const gate = $('#username-gate');
  if (!gate) return;
  gate.hidden = !show;
  document.body.classList.toggle('gate-open', show);
  if ($('#shell')) $('#shell').inert = show;
  if (show) {
    $('#gate-error').hidden = true;
    $('#gate-form').reset();
    setTimeout(() => $('#gate-username').focus(), 60);
  }
}

function usernameGateError(message) {
  const node = $('#gate-error');
  node.textContent = message;
  node.hidden = false;
}

async function submitUsernameGate(event) {
  event.preventDefault();
  const username = $('#gate-username').value.trim();
  const password = $('#gate-password').value;
  if (!username) return usernameGateError('Choose a username');
  if (username.length > 50) return usernameGateError('Username must be 50 characters or fewer');
  if (!password) return usernameGateError('Enter your current password');
  try {
    const result = await api('/api/account/username', {
      method: 'POST',
      body: { username, currentPassword: password },
    });
    state.username = result.username;
    state.needsUsername = false;
    state.usernameRequired = true;
    updateUsernameGate();
    updateUsernameDisplay();
    syncDeviceZone();
    toast('Username saved');
  } catch (err) {
    usernameGateError(err.message);
  }
}

function showApp() {
  state.authenticated = true;
  $('#auth').hidden = true;
  $('#shell').hidden = false;
  route();
  if (!MOTION_REDUCED.matches) {
    [$('#content'), $('#lists')].forEach((node) => {
      if (!node) return;
      node.animate(
        [{ opacity: 0.35 }, { opacity: 1 }],
        { duration: 200, easing: 'ease-out' },
      );
    });
  }
}

/* Skeletons: placeholder rows shaped like the real list, shown only while
   the first state load is in flight. They are replaced the moment data
   arrives - there is no artificial delay, and later reloads keep the real
   rows on screen. */
function showAppLoading() {
  state.authenticated = true;
  document.body.classList.add('app-loading');
  $('#auth').hidden = true;
  renderSkeletons();
  $('#shell').hidden = false;
}

function renderSkeletons() {
  let view = parseRoute();
  if (isSplitLayout() && view === 'home') {
    view = viewKeyForPath(lastPathForTenant(state.tenant));
  }
  const home = view === 'home';
  const tenant = view === 'notes' || String(view).startsWith('notes-folder-')
    ? 'notes'
    : view === 'docs' || String(view).startsWith('docs-folder-') ? 'docs' : 'reminders';
  document.body.dataset.screen = home ? 'home' : 'detail';

  const dayPeek = $('#day-peek');
  const dayStrip = $('#day-strip');
  if (dayPeek) dayPeek.hidden = tenant !== 'reminders';
  if (dayStrip) {
    dayStrip.dataset.days = '';
    dayStrip.replaceChildren();
    if (tenant === 'reminders') {
      for (let i = 0; i < 7; i++) {
        dayStrip.append(el('div', { class: 'skel-day-cell', 'aria-hidden': 'true' }, [
          el('span', { class: 'skel skel-day-weekday' }),
          el('span', { class: 'skel skel-day-date' }),
        ]));
      }
    }
  }

  const wrap = $('#lists');
  wrap.replaceChildren();
  for (let i = 0; i < 4; i++) {
    wrap.append(el('div', { class: 'skel-list-row', 'aria-hidden': 'true' }, [
      el('span', { class: 'skel skel-dot' }),
      el('span', { class: 'skel skel-bar', style: { width: `${92 - i * 14}px` } }),
    ]));
  }

  const content = $('#content');
  content.replaceChildren();
  const group = el('div', { class: 'skel-group', 'aria-hidden': 'true' });

  if (home) {
    for (let i = 0; i < 4; i++) {
      group.append(el('div', { class: 'skel-row' }, [
        el('span', { class: 'skel skel-home-dot' }),
        el('div', { class: 'skel-lines' }, [
          el('span', { class: 'skel skel-bar skel-bar-title', style: { width: `${50 + (i % 3) * 12}%` } }),
          el('span', { class: 'skel skel-bar skel-bar-meta', style: { width: `${24 + (i % 2) * 8}%` } }),
        ]),
      ]));
    }
    content.append(group);
    return;
  }

  if (tenant === 'notes') {
    for (let i = 0; i < 4; i++) {
      group.append(el('div', { class: 'skel-card' }, [
        el('div', { class: 'skel-lines' }, [
          el('span', { class: 'skel skel-bar skel-bar-title', style: { width: `${56 + (i % 3) * 10}%` } }),
          el('span', { class: 'skel skel-bar skel-bar-meta', style: { width: `${22 + (i % 2) * 8}%` } }),
          el('span', { class: 'skel skel-bar', style: { width: `${90 - (i % 3) * 9}%` } }),
          el('span', { class: 'skel skel-bar', style: { width: `${64 + (i % 2) * 10}%` } }),
        ]),
      ]));
    }
    content.append(group);
    return;
  }

  if (tenant === 'docs') {
    for (let i = 0; i < 4; i++) {
      group.append(el('div', { class: 'skel-doc-row' }, [
        el('span', { class: 'skel skel-doc-icon' }),
        el('div', { class: 'skel-lines' }, [
          el('span', { class: 'skel skel-bar skel-bar-title', style: { width: `${48 + (i % 3) * 11}%` } }),
          el('span', { class: 'skel skel-bar skel-bar-meta', style: { width: `${30 + (i % 2) * 8}%` } }),
        ]),
        el('span', { class: 'skel skel-doc-side' }),
      ]));
    }
    content.append(group);
    return;
  }

  for (let i = 0; i < 4; i++) {
    group.append(el('div', { class: 'skel-row' }, [
      el('span', { class: 'skel skel-check' }),
      el('div', { class: 'skel-lines' }, [
        el('span', { class: 'skel skel-bar skel-bar-title', style: { width: `${54 + (i % 3) * 12}%` } }),
        el('span', { class: 'skel skel-bar skel-bar-meta', style: { width: `${30 + (i % 2) * 8}%` } }),
      ]),
    ]));
  }
  content.append(group);
}

async function logout() {
  await flushScratchpadAndWait();
  try {
    await api('/api/logout', { method: 'POST' });
  } catch { /* ignore */ }
  state.authenticated = false;
  state.csrfToken = null;
  state.username = null;
  state.needsUsername = false;
  state.lists = [];
  state.reminders = [];
  state.notes = [];
  state.docs = [];
  state.attachments = [];
  state.storage = null;
  state.subscription = null;
  showAuth();
}

/* ---------------- Data ---------------- */

// /api/state replaces the whole list, so two overlapping GETs can land out of
// order and paint older data over a fresh completion. Every call takes a
// sequence number and the response is dropped if a newer load started, or if
// a local (optimistic) edit landed while this request was in flight.
let stateLoadSeq = 0;
let stateLocalVersion = 0;

async function loadState() {
  const seq = ++stateLoadSeq;
  const localVersion = stateLocalVersion;
  const data = await api('/api/state');
  if (seq !== stateLoadSeq || localVersion !== stateLocalVersion) return false;
  state.lists = data.lists || [];
  state.reminders = data.reminders || [];
  state.notes = data.notes || [];
  state.docs = data.docs || [];
  state.docFormats = data.docs_formats || [];
  state.attachments = data.attachments || [];
  applyDocsFormatUI();
  state.settings = data.settings || {};
  state.storeEpoch = data.store_epoch || null;
  applyCardBodySize(storedCardBodySize() ?? state.settings.card_body_size);
  await syncListProgressWithServer();
  await syncSortWithServer();
  if (state.lastListId && !listById(state.lastListId)) {
    state.lastListId = state.lists[0] ? state.lists[0].id : null;
  }
  if (seq !== stateLoadSeq || localVersion !== stateLocalVersion) return false;
  // Mutations reload state; keep an active search in sync with them.
  if (state.search) await runSearch(state.search);
  return true;
}

let refreshing = false;

async function refreshState() {
  if (refreshing) return false;
  refreshing = true;
  const buttons = $$('.refresh-btn');
  buttons.forEach((btn) => {
    btn.disabled = true;
    btn.classList.add('loading');
  });
  try {
    await loadState();
    render();
    toast('Refreshed');
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  } finally {
    refreshing = false;
    buttons.forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove('loading');
    });
  }
}

/* ---------------- Pull to refresh (touch phones) ----------------
   Desktop/web keeps the refresh icon. On touch devices in the mobile layout,
   pulling down at the top of either scroller (Home's .sidebar or a view's
   #content) drives the same refreshState(). The pill is fixed; the content
   itself is never transformed, so sticky headers and scrolling stay intact. */

const PULL_MEDIA = window.matchMedia('(max-width: 899px) and (pointer: coarse)');
const MOTION_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
// On touch phones the document itself is the scroller (so iOS status-bar
// tap-to-top works); desktop and narrow desktop windows keep the nested
// .content / .sidebar scrollers.
const PAGE_SCROLL_MEDIA = window.matchMedia('(max-width: 899px) and (pointer: coarse)');

function pageScroller() {
  return document.scrollingElement || document.documentElement;
}

function screenScroller() {
  return PAGE_SCROLL_MEDIA.matches ? pageScroller() : $('#content');
}
const PULL_THRESHOLD = 168;
const PULL_MAX = 270;
const PULL_RESISTANCE = 0.7;
const PULL_MIN_SPIN = 500;
const PULL_START_OFFSET = -36;

let pullGesture = null;
let pullBusy = false;

function pullElements() {
  return { pill: $('#pull-refresh'), label: $('#pull-refresh-label') };
}

function hidePullIndicator() {
  const { pill, label } = pullElements();
  if (!pill) return;
  pill.classList.remove('pulling', 'armed', 'refreshing');
  pill.style.opacity = '0';
  pill.style.transform = `translate(-50%, ${PULL_START_OFFSET}px)`;
  if (label) label.textContent = 'Pull to refresh';
}

function paintPullIndicator(distance, gesture) {
  const { pill, label } = pullElements();
  if (!pill) return;
  const armed = distance >= PULL_THRESHOLD;
  pill.classList.add('pulling');
  pill.classList.remove('refreshing');
  pill.classList.toggle('armed', armed);
  pill.style.opacity = String(Math.min(1, distance / 48));
  pill.style.transform = `translate(-50%, ${PULL_START_OFFSET + distance}px)`;
  if (label && label.textContent !== (armed ? 'Release to refresh' : 'Pull to refresh')) {
    label.textContent = armed ? 'Release to refresh' : 'Pull to refresh';
  }
  if (gesture) gesture.armed = armed;
}

// Walk from the touch target up to the page scroller and remember every
// vertical scroller in the chain. Refresh only arms when the whole chain is at
// its top; otherwise the gesture belongs to scrolling.
function pullScrollChain(target, root) {
  const chain = [];
  let node = target instanceof Element ? target : null;
  while (node && node !== root) {
    if (node instanceof HTMLElement) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
        chain.push(node);
      }
    }
    node = node.parentElement;
  }
  // On phones the root is not a scroller — the document is — so guard on the
  // document position instead of the element's always-zero scrollTop.
  chain.push(PAGE_SCROLL_MEDIA.matches ? pageScroller() : root);
  return chain;
}

function pullChainAtTop(chain) {
  return chain.every((node) => node.scrollTop <= 0);
}

function pullAllowed() {
  if (!PULL_MEDIA.matches) return false;
  if (!state.authenticated || refreshing || pullBusy) return false;
  if (document.body.classList.contains('sheet-open')) return false;
  if (listDrag || manualItemDrag) return false;
  return true;
}

function onPullStart(event) {
  if (event.touches.length !== 1) return;
  if (event.target.closest && event.target.closest('.manual-order-grip')) return;
  const scroller = event.currentTarget;
  if (!pullAllowed()) return;
  const chain = pullScrollChain(event.target, scroller);
  // Only arm refresh when the gesture starts with the chain at the top. A drag
  // that starts while Home is scrolled belongs to scrolling, never a
  // mid-gesture refresh takeover.
  if (!pullChainAtTop(chain)) return;
  const touch = event.touches[0];
  pullGesture = {
    scroller,
    chain,
    id: touch.identifier,
    startX: touch.clientX,
    startY: touch.clientY,
    distance: 0,
    armed: false,
    mode: null,
  };
}

function onPullMove(event) {
  const gesture = pullGesture;
  if (!gesture || event.currentTarget !== gesture.scroller) return;
  if (listDrag || event.touches.length > 1) {
    pullGesture = null;
    hidePullIndicator();
    return;
  }
  const touch = Array.from(event.touches).find((item) => item.identifier === gesture.id);
  if (!touch) return;

  const dx = touch.clientX - gesture.startX;
  const dy = touch.clientY - gesture.startY;

  if (!gesture.mode) {
    // Let horizontal swipes and upward scrolls behave normally.
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
      pullGesture = null;
      return;
    }
    if (dy < -6) {
      pullGesture = null;
      return;
    }
    if (dy <= 6) return;
    if (!pullChainAtTop(gesture.chain)) {
      pullGesture = null;
      return;
    }
    gesture.mode = 'pull';
  }

  if (!pullChainAtTop(gesture.chain)) {
    pullGesture = null;
    hidePullIndicator();
    return;
  }

  if (event.cancelable) event.preventDefault();
  gesture.distance = Math.max(0, Math.min(PULL_MAX, dy * PULL_RESISTANCE));
  paintPullIndicator(gesture.distance, gesture);
}

function onPullEnd(event) {
  const gesture = pullGesture;
  if (!gesture || event.currentTarget !== gesture.scroller) return;
  pullGesture = null;
  if (gesture.mode !== 'pull') return;
  if (gesture.distance >= PULL_THRESHOLD) {
    runPullRefresh();
  } else {
    hidePullIndicator();
  }
}

function onPullCancel(event) {
  if (!pullGesture || event.currentTarget !== pullGesture.scroller) return;
  pullGesture = null;
  hidePullIndicator();
}

async function runPullRefresh() {
  const { pill, label } = pullElements();
  if (!pill) return;
  pullBusy = true;
  pill.classList.remove('pulling');
  pill.classList.add('armed', 'refreshing');
  pill.style.opacity = '1';
  pill.style.transform = 'translate(-50%, 0)';
  if (label) label.textContent = 'Refreshing…';

  const startedAt = Date.now();
  await refreshState();
  const remaining = PULL_MIN_SPIN - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));

  hidePullIndicator();
  pullBusy = false;
}

function initPullToRefresh() {
  [$('.sidebar'), $('#content')].filter(Boolean).forEach((scroller) => {
    scroller.addEventListener('touchstart', onPullStart, { passive: true });
    scroller.addEventListener('touchmove', onPullMove, { passive: false });
    scroller.addEventListener('touchend', onPullEnd, { passive: true });
    scroller.addEventListener('touchcancel', onPullCancel, { passive: true });
  });
  PULL_MEDIA.addEventListener('change', () => {
    if (PULL_MEDIA.matches) return;
    pullGesture = null;
    hidePullIndicator();
  });
}

/* ---------------- Routing ---------------- */

function go(view) {
  const target = viewKeyForPath(view);
  if (state.selection.active && target !== state.view) exitSelection();
  const hash = '#/' + view;
  programmaticHash = hash;
  programmaticUntil = performance.now() + 500;
  location.hash = hash;
}

function viewKeyForPath(path) {
  return viewState.viewKeyForPath(path);
}

function viewPathFor(view) {
  return viewState.viewPathFor(view);
}

function lastPathForTenant(tenant) {
  return viewState.lastPathForTenant(localStorage, tenant, state.tenant);
}

function storedPathForTenant(tenant) {
  return viewState.storedPathForTenant(localStorage, tenant, state.tenant);
}

function rememberView(view) {
  return viewState.rememberView(localStorage, view, state.tenant);
}

function goOrRender(view) {
  const target = viewKeyForPath(view);
  const sameView = state.view === target;
  go(view);
  if (sameView) render();
}

function clearSearch() {
  if (!state.search) return;
  state.search = '';
  $('#search').value = '';
  $('#main-search').value = '';
  clearSearchResults();
  setSearchOverlay(false);
  render();
}

function parseRoute() {
  let raw = location.hash.replace(/^#\/?/, '');
  if (!raw) {
    // A reload without a hash returns to the last screen for this tenant,
    // including the mobile folder list. Desktop has no full-screen Home, so
    // route() maps a stored home to that tenant's default view.
    const stored = storedPathForTenant(state.tenant);
    if (stored) raw = stored;
    else if (isSplitLayout()) raw = lastPathForTenant(state.tenant);
    else return 'home';
  }
  if (raw === 'home') return 'home';
  if (raw.startsWith('list/')) {
    const id = Number(raw.slice(5));
    const folder = listById(id);
    return folder && tenantOf(folder) === 'reminders' ? id : 'all';
  }
  if (raw === 'notes') return 'notes';
  if (raw === 'docs') return 'docs';
  if (raw.startsWith('notes/folder/')) {
    const id = Number(raw.slice(13));
    const folder = listById(id);
    return folder && tenantOf(folder) === 'notes' ? 'notes-folder-' + id : 'notes';
  }
  if (raw.startsWith('docs/folder/')) {
    const id = Number(raw.slice(12));
    const folder = listById(id);
    return folder && tenantOf(folder) === 'docs' ? 'docs-folder-' + id : 'docs';
  }
  if (raw === 'today' || raw === 'scheduled' || raw === 'all' || raw === 'flagged' || raw === 'inprogress' || raw === 'completed') return raw;
  return 'today';
}

function routeTenant(view) {
  return viewState.routeTenant(view, state.tenant);
}

function viewFolderId(view) {
  const match = String(view).match(/^(?:notes|docs)-folder-(\d+)$/);
  return match ? Number(match[1]) : null;
}

function listViewActive(list) {
  if (!list) return false;
  if (typeof state.view === 'number') return state.view === list.id;
  return viewFolderId(state.view) === list.id;
}


const TENANTS = ['reminders', 'notes', 'docs'];

function animateTenantContent(direction) {
  if (!direction || MOTION_REDUCED.matches) return;
  const content = $('#tenant-content');
  if (!content) return;
  content.classList.remove('tenant-swipe-left', 'tenant-swipe-right');
  void content.offsetWidth;
  content.classList.add(direction > 0 ? 'tenant-swipe-left' : 'tenant-swipe-right');
}

function setTenant(tenant, direction = 0) {
  exitSelection();
  resetListToolbarAutoHide();
  const next = TENANTS.includes(tenant) ? tenant : 'reminders';
  if (next !== state.tenant) collapseDayPeek();
  state.tenant = next;
  localStorage.setItem('todo.tenant', next);
  state.search = '';
  $('#search').value = '';
  $('#main-search').value = '';
  clearSearchResults();
  setSearchOverlay(false);
  if (isSplitLayout()) {
    // Keep both panes visible: switch the left pane and open that tenant's
    // All view instead of an arbitrary last folder.
    goOrRender(viewState.defaultPathForTenant(next));
    animateTenantContent(direction);
    return;
  }
  if (state.view !== 'home') {
    go('home');
    return;
  }
  rememberView('home');
  render();
  animateTenantContent(direction);
}


const NAV_MOBILE = window.matchMedia('(max-width: 899px)');
const NAV_DESKTOP = window.matchMedia('(min-width: 900px)');

function isSplitLayout() {
  return NAV_DESKTOP.matches;
}

// On phones both screens share the document scroller, so keep one position
// per screen (the old nested scrollers each remembered their own).
const screenScroll = { home: 0, detail: 0 };

function recordScreenScroll() {
  const screen = document.body.dataset.screen;
  if (!screen) return;
  const scroller = PAGE_SCROLL_MEDIA.matches
    ? pageScroller()
    : (screen === 'home' ? $('.sidebar') : $('#content'));
  if (scroller) screenScroll[screen] = scroller.scrollTop;
}
let activeNavSnapshot = null;
let historyBackHash = null;
let lastRenderedHash = location.hash;
let programmaticHash = null;
let programmaticUntil = 0;

function finishNavAnimation() {
  if (!activeNavSnapshot) return;
  activeNavSnapshot.getAnimations().forEach((animation) => animation.cancel());
  activeNavSnapshot.remove();
  activeNavSnapshot = null;
  document.body.classList.remove('nav-animating');
  const main = $('.main');
  if (main) {
    main.getAnimations().forEach((animation) => animation.cancel());
    main.classList.remove('nav-incoming');
    main.style.transform = '';
  }
}

function screenSnapshot(selector, zIndex) {
  const source = $(selector);
  if (!source) return null;
  const clone = source.cloneNode(true);
  clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  clone.classList.add('nav-snapshot');
  clone.removeAttribute('hidden');
  clone.inert = true;
  clone.setAttribute('aria-hidden', 'true');
  clone.style.display = 'flex';
  clone.style.zIndex = String(zIndex);
  document.body.append(clone);
  if (PAGE_SCROLL_MEDIA.matches) {
    // The phone layout scrolls the document, so the clone is its own page
    // scroller pinned to the same position as the real screen.
    clone.classList.add('nav-snapshot-page');
    clone.scrollTop = pageScroller().scrollTop;
  } else if (selector === '.sidebar') {
    clone.scrollTop = source.scrollTop;
  } else {
    const from = source.querySelector('.content');
    const to = clone.querySelector('.content');
    if (from && to) to.scrollTop = from.scrollTop;
  }
  return clone;
}

function animateScreenTransition(push, snapshot) {
  const duration = 260;
  // A fast-start ease-out reads as a smooth push into a new screen, but makes
  // the same duration feel like a snap when leaving. Use a gentler ease-in-out
  // for the pop so Back matches the entry's sense of motion.
  const easing = push
    ? 'cubic-bezier(0.22, 1, 0.36, 1)'
    : 'cubic-bezier(0.4, 0, 0.2, 1)';
  document.body.classList.add('nav-animating');
  activeNavSnapshot = snapshot;
  let animation;
  if (push) {
    const main = $('.main');
    if (!main) { finishNavAnimation(); return; }
    main.classList.add('nav-incoming');
    animation = main.animate(
      [{ transform: 'translateX(100%)' }, { transform: 'none' }],
      { duration, easing },
    );
  } else {
    animation = snapshot.animate(
      [{ transform: 'none' }, { transform: 'translateX(100%)' }],
      { duration, easing },
    );
  }
  const finish = () => finishNavAnimation();
  animation.onfinish = finish;
  animation.oncancel = finish;
}

function finishClosingSheetsForRoute() {
  // A mobile sheet stays visible for its 280ms exit animation. If the user
  // navigates during that window, treat it as already closed so the screen
  // transition is not downgraded to the fallback animation.
  for (const sheet of $$('.sheet')) {
    if (closingSheets.has(sheet)) finishSheetClose(sheet);
  }
}

function route() {
  finishNavAnimation();
  finishClosingSheetsForRoute();
  const fromHistoryBack = historyBackHash !== null && historyBackHash === location.hash;
  historyBackHash = null;
  let view = parseRoute();
  if (isSplitLayout() && view === 'home') {
    // The split layout always has a right pane; #/home only means "last
    // view" on desktop, never the mobile folder-list screen.
    view = viewKeyForPath(lastPathForTenant(state.tenant));
  }
  if (state.selection.active && view !== state.view) exitSelection();
  // Clear search before deciding whether this navigation can slide. Previously
  // the search was cleared after canSlide was computed, so leaving search
  // results always took the fallback animation.
  if (state.search && view !== state.view) {
    if (state.searchKeepNavigation) state.searchKeepNavigation = false;
    else {
      state.search = '';
      $('#search').value = '';
      $('#main-search').value = '';
      clearSearchResults();
      setSearchOverlay(false);
    }
  }
  if (view !== 'home' && !state.search) setSearchOverlay(false);
  const previousView = state.view;
  if (view !== previousView) collapseDayPeek();
  const previousScreen = document.body.dataset.screen;
  if (PAGE_SCROLL_MEDIA.matches && previousScreen) {
    screenScroll[previousScreen] = pageScroller().scrollTop;
  }
  const slidePush = previousView === 'home' && previousScreen === 'home'
    && view !== 'home' && !state.search;
  const slidePop = previousView !== 'home' && previousScreen === 'detail'
    && view === 'home' && !state.search && !fromHistoryBack;
  const canSlide = (slidePush || slidePop) && NAV_MOBILE.matches
    && !MOTION_REDUCED.matches;
  const snapshot = canSlide
    ? screenSnapshot(slidePush ? '.sidebar' : '.main', slidePush ? 20 : 35)
    : null;
  if (view !== state.view) {
    expandedNoteId = null;
  }
  if (view !== state.view) {
    const pendingReminder = pendingInlineFocus && pendingInlineFocus.type === 'reminder'
      ? wsLinkTarget('reminder', pendingInlineFocus.id) : null;
    state.showCompleted = Boolean(pendingReminder && pendingReminder.completed && pendingReminder.list_id === view);
  }
  const active = document.activeElement;
  // Don't steal the keyboard when the user is mid-search: the results view
  // takes over and focus is handed to its own search box below.
  const searching = active && (active === $('#search') || active === $('#main-search')) && state.search;
  if (!searching && active && active.matches('input, textarea, select')) active.blur();
  state.view = view;
  if (view !== 'home') {
    const tenant = routeTenant(view);
    if (tenant !== state.tenant) {
      state.tenant = tenant;
      localStorage.setItem('todo.tenant', tenant);
    }
  }
  rememberView(view);
  document.body.dataset.screen = view === 'home' ? 'home' : 'detail';
  render();
  resetListToolbarAutoHide();
  if (PAGE_SCROLL_MEDIA.matches) {
    pageScroller().scrollTop = screenScroll[document.body.dataset.screen] || 0;
  }
  if (snapshot) {
    animateScreenTransition(slidePush, snapshot);
  } else if (previousView !== view && view !== 'home' && !state.search && !MOTION_REDUCED.matches) {
    const content = $('#content');
    if (content) {
      content.animate(
        [{ opacity: 0.55, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
        { duration: 180, easing: 'ease-out' },
      );
    }
  }
  if (state.search && view !== 'home') {
    // The Home -> search-results transition must keep the destination search
    // box open and focused, otherwise the first typed character closes the
    // keyboard and the user cannot finish the query.
    setSearchOverlay(true);
    const input = $('#main-search');
    if (input) {
      if (!input.value) input.value = state.search;
      try { input.focus({ preventScroll: true }); } catch { input.focus(); }
      try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* ignore */ }
    }
  } else if (searching) {
    // Keep focus on a visible search box when the active one is hidden.
    let target = document.activeElement;
    if (!target || target.offsetParent === null) {
      target = $('#main-search').offsetParent ? $('#main-search') : $('#search');
    }
    if (target && target.offsetParent !== null) {
      try { target.focus({ preventScroll: true }); } catch { target.focus(); }
      const value = target.value;
      target.value = '';
      target.value = value;
    }
  }
  lastRenderedHash = location.hash;
}

/* ---------------- Render ---------------- */

function incompleteReminders() {
  return state.reminders.filter((reminder) => !reminder.completed);
}

function matchesSearch(reminder) {
  if (!state.search) return true;
  if (window.TodoFuzzy) return window.TodoFuzzy.matchOne(reminder, state.search) != null;
  // Fallback for a stale cached app.js whose fuzzy-search.js has not arrived.
  const needle = state.search.toLowerCase();
  return reminder.title.toLowerCase().includes(needle)
    || (reminder.notes || '').toLowerCase().includes(needle);
}

function readSortOverrides() {
  try {
    const raw = JSON.parse(localStorage.getItem('todo.sort.v2') || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function saveSortOverrides() {
  localStorage.setItem('todo.sort.v2', JSON.stringify(state.sortOverrides));
}

/* ---------------- Sorting sync ---------------- */

// Sorting lives on the server (settings.sort) so it follows the user across
// devices; localStorage stays as the instant-paint cache and offline copy.
// Writes are single intents merged server-side, so this tab never sends the
// whole map and can never wipe choices made on another device.
const SORT_PENDING_KEY = 'todo.sort.pending';

function readSortPending() {
  try {
    const raw = JSON.parse(localStorage.getItem(SORT_PENDING_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function saveSortPending(pending) {
  if (pending && (pending.applyAll || (pending.views && Object.keys(pending.views).length))) {
    localStorage.setItem(SORT_PENDING_KEY, JSON.stringify(pending));
  } else {
    localStorage.removeItem(SORT_PENDING_KEY);
  }
}

function serverSort() {
  try {
    const raw = state.settings && state.settings.sort;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return {
      default: parsed.default && parsed.default.field ? parsed.default : null,
      overrides: parsed.overrides && typeof parsed.overrides === 'object' && !Array.isArray(parsed.overrides)
        ? parsed.overrides : {},
    };
  } catch {
    return null;
  }
}

function applyServerSort(sort) {
  if (sort.default) state.sortDefault = { field: sort.default.field, dir: sort.default.dir };
  state.sortOverrides = sort.overrides;
  localStorage.setItem('todo.sortField', state.sortDefault.field);
  localStorage.setItem('todo.sortDir', state.sortDefault.dir);
  saveSortOverrides();
}

async function pushSortWrite(body, pendingEntry) {
  try {
    const result = await api('/api/settings/sort', { method: 'POST', body });
    if (result && result.sort) state.settings.sort = JSON.stringify(result.sort);
  } catch {
    // Offline (or signed out): keep the change locally and queue it; the
    // next successful state load pushes it before adopting the server copy.
    const pending = readSortPending();
    if (pendingEntry.applyAll) {
      pending.applyAll = pendingEntry.applyAll;
      pending.views = {};
    } else {
      pending.views = pending.views || {};
      for (const [view, dims] of Object.entries(pendingEntry.views || {})) {
        pending.views[view] = Object.assign(pending.views[view] || {}, dims);
      }
    }
    saveSortPending(pending);
  }
}

let sortSyncing = false;

async function syncSortWithServer() {
  if (sortSyncing) return;
  sortSyncing = true;
  try {
    // 1. Queued offline changes are the user's latest explicit choices:
    //    push them before adopting anything from the server.
    const pending = readSortPending();
    const pendingViews = Object.entries(pending.views || {});
    if (pending.applyAll || pendingViews.length) {
      if (pending.applyAll) {
        await api('/api/settings/sort', {
          method: 'POST',
          body: { apply_all: true, field: pending.applyAll.field, dir: pending.applyAll.dir },
        });
      }
      for (const [view, dims] of pendingViews) {
        await api('/api/settings/sort', {
          method: 'POST',
          body: { view, ...dims },
        });
      }
      saveSortPending({});
      state.settings = await api('/api/settings');
    }
    // 2. Adopt the server's sorting; on first run after the upgrade, offer
    //    this device's local choices as the seed (only an empty server value
    //    takes it, so the first device wins and nothing jumps).
    const server = serverSort();
    if (server) {
      applyServerSort(server);
      return;
    }
    const overrides = readSortOverrides();
    const legacyField = localStorage.getItem('todo.sortField');
    const legacyDir = localStorage.getItem('todo.sortDir');
    const hasLocalChoices = Object.keys(overrides).length > 0
      || (legacyField && legacyField !== 'due') || (legacyDir && legacyDir !== 'asc');
    if (hasLocalChoices) {
      const result = await api('/api/settings/sort', {
        method: 'POST',
        body: {
          seed: {
            default: { field: legacyField || 'due', dir: legacyDir || 'asc' },
            overrides,
          },
        },
      });
      if (result && result.sort) {
        state.settings.sort = JSON.stringify(result.sort);
        applyServerSort(result.sort);
      }
    }
  } catch {
    // Offline or server error: the local copy stays in effect and the next
    // state load retries.
  } finally {
    sortSyncing = false;
  }
}

const SORT_DIR_LABELS = {
  due: { asc: 'Soonest on top', desc: 'Latest on top' },
  created: { asc: 'Oldest on top', desc: 'Newest on top' },
  completed: { asc: 'Oldest on top', desc: 'Newest on top' },
  name: { asc: 'A–Z', desc: 'Z–A' },
};

// "Date completed" is only meaningful in the Completed view, so the option is
// inserted there and removed everywhere else instead of haunting open lists.
function syncSortFieldOptions(view) {
  const select = $('#sort-field');
  if (!select) return;
  const tenant = tenantForView(view);
  let due = select.querySelector('option[value="due"]');
  if (tenant === 'reminders') {
    if (!due) {
      due = document.createElement('option');
      due.value = 'due';
      due.textContent = 'Due date';
      select.prepend(due);
    }
  } else if (due) {
    due.remove();
  }
  let option = select.querySelector('option[value="completed"]');
  if (view === 'completed') {
    if (!option) {
      option = document.createElement('option');
      option.value = 'completed';
      option.textContent = 'Date completed';
      const created = select.querySelector('option[value="created"]');
      if (created) created.after(option);
      else select.append(option);
    }
  } else if (option) {
    option.remove();
  }
}

function syncSortDirLabels(fieldSelect, dirSelect) {
  const labels = SORT_DIR_LABELS[fieldSelect.value] || SORT_DIR_LABELS.due;
  for (const option of dirSelect.options) {
    if (labels[option.value]) option.textContent = labels[option.value];
  }
}

// Sorting is remembered per view: each list (and each smart view, including
// Scheduled) keeps its own field + direction. Views without their own choice
// fall back to the app default, which starts from the pre-2.5.0 global
// setting so nothing jumps.
function viewSortKey(view) {
  if (typeof view === 'number') return `list:${view}`;
  const raw = String(view);
  const folder = raw.match(/^(notes|docs)-folder-(\d+)$/);
  if (folder) return `${folder[1]}:${folder[2]}`;
  return raw;
}

const DATED_VIEW_SORT = { field: 'due', dir: 'asc' };
const COMPLETED_VIEW_SORT = { field: 'completed', dir: 'desc' };

function defaultSortFor(view) {
  if (view === 'completed') return COMPLETED_VIEW_SORT;
  return view === 'today' || view === 'scheduled' ? DATED_VIEW_SORT : state.sortDefault;
}

function tenantForView(view) {
  if (view === 'notes' || String(view).startsWith('notes-folder-')) return 'notes';
  if (view === 'docs' || String(view).startsWith('docs-folder-')) return 'docs';
  return 'reminders';
}

function manualListForView(view) {
  if (state.search) return null;
  if (typeof view === 'number') return state.showCompleted ? null : listById(view);
  const folderId = viewFolderId(view);
  if (!folderId) return null;
  const list = listById(folderId);
  if (!list) return null;
  return tenantOf(list) === 'notes' || tenantOf(list) === 'docs' ? list : null;
}

function manualModeForView(view) {
  const list = manualListForView(view);
  return Boolean(list && list.manual_order);
}

function manualTenantForView(view) {
  if (typeof view === 'number') return 'reminders';
  return tenantForView(view);
}

function sortManual(items) {
  return [...items].sort((a, b) => {
    const av = a.manual_position === null || a.manual_position === undefined ? -Infinity : a.manual_position;
    const bv = b.manual_position === null || b.manual_position === undefined ? -Infinity : b.manual_position;
    return av === bv ? (a.id - b.id) : (av - bv);
  });
}

function effectiveSort(view) {
  const key = viewSortKey(view);
  const override = key ? state.sortOverrides[key] : null;
  const fallback = defaultSortFor(view);
  const tenant = tenantForView(view);
  let field = override && override.field ? override.field : fallback.field;
  if (tenant !== 'reminders' && field !== 'name' && field !== 'created') field = 'created';
  return {
    field,
    dir: override && override.dir ? override.dir : fallback.dir,
  };
}

function setViewSort(view, patch) {
  const key = viewSortKey(view);
  if (!key) return;
  const current = effectiveSort(view);
  const choice = {
    field: patch.field || current.field,
    dir: patch.dir || current.dir,
  };
  state.sortOverrides[key] = choice;
  saveSortOverrides();
  // Send only the dimension(s) that actually changed; the server merges
  // them, so this tab cannot reset a newer choice made on another device.
  const body = { view: key };
  const dims = {};
  if (patch.field) { body.field = choice.field; dims.field = choice.field; }
  if (patch.dir) { body.dir = choice.dir; dims.dir = choice.dir; }
  pushSortWrite(body, { views: { [key]: dims } });
}

function compareReminders(a, b, sort) {
  const direction = sort.dir === 'desc' ? -1 : 1;
  const fallback = (a.sort_order - b.sort_order) || (a.id - b.id);
  if (sort.field === 'name') {
    const cmp = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
    return cmp ? direction * cmp : fallback;
  }
  if (sort.field === 'completed') {
    const av = a.completed_at ? new Date(a.completed_at).getTime() : null;
    const bv = b.completed_at ? new Date(b.completed_at).getTime() : null;
    // Legacy completed rows without a stamp stay last in either direction.
    if (av === null && bv === null) return fallback;
    if (av === null) return 1;
    if (bv === null) return -1;
    return av === bv ? fallback : direction * (av - bv);
  }
  if (sort.field === 'created') {
    const av = new Date(a.created_at || 0).getTime();
    const bv = new Date(b.created_at || 0).getTime();
    return av === bv ? fallback : direction * (av - bv);
  }
  // Due date: undated reminders stay last in both directions, so they never
  // disappear into the middle of a date-sorted view.
  const av = a.due_at ? new Date(a.due_at).getTime() : null;
  const bv = b.due_at ? new Date(b.due_at).getTime() : null;
  if (av === null && bv === null) return fallback;
  if (av === null) return 1;
  if (bv === null) return -1;
  return av === bv ? fallback : direction * (av - bv);
}

function sortItems(items, sort) {
  return [...items].sort((a, b) => compareReminders(a, b, sort));
}

function sortByNameOrCreated(items, sort, nameOf) {
  const direction = sort.dir === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    const fallback = (a.id || 0) - (b.id || 0);
    if (sort.field === 'name') {
      const cmp = String(nameOf(a) || '').localeCompare(String(nameOf(b) || ''), undefined, {
        sensitivity: 'base', numeric: true,
      });
      return cmp ? direction * cmp : fallback;
    }
    const av = new Date(a.created_at || 0).getTime();
    const bv = new Date(b.created_at || 0).getTime();
    return av === bv ? fallback : direction * (av - bv);
  });
}

function sortNotes(items, sort) {
  return sortByNameOrCreated(items, sort, (note) => note.title);
}

function sortDocs(items, sort) {
  return sortByNameOrCreated(items, sort, (doc) => doc.name);
}

function viewItems() {
  const view = state.view;
  let items;

  if (view === 'today') {
    const limit = endOfToday();
    items = incompleteReminders()
      .filter((reminder) => reminder.due_at && new Date(reminder.due_at) <= limit);
  } else if (view === 'scheduled') {
    // Buckets are assigned chronologically below; this sort only orders rows
    // within each bucket (and the pinned Overdue section).
    return sortItems(
      incompleteReminders().filter((reminder) => reminder.due_at),
      effectiveSort('scheduled'),
    );
  } else if (view === 'flagged') {
    items = incompleteReminders()
      .filter((reminder) => reminder.urgent);
  } else if (view === 'inprogress') {
    items = incompleteReminders()
      .filter((reminder) => reminder.in_progress_at);
  } else if (view === 'all') {
    items = incompleteReminders();
  } else if (view === 'completed') {
    items = state.reminders
      .filter((reminder) => reminder.completed);
  } else if (typeof view === 'number') {
    items = state.reminders
      .filter((reminder) => reminder.list_id === view && !reminder.completed);
    if (manualModeForView(view)) return sortManual(items);
  } else {
    items = [];
  }

  return sortItems(items, effectiveSort(view));
}

function sortCompleted(items) {
  return sortItems(items, { field: 'completed', dir: 'desc' });
}

function completedInList(listId, sort = null) {
  const items = state.reminders
    .filter((reminder) => reminder.list_id === listId && reminder.completed);
  return sort ? sortItems(items, sort) : sortCompleted(items);
}

// A search result can be older than the 30-day completed window that
// /api/state loads, so editor lookups must also check the search groups.
function findReminder(id) {
  return state.reminders.find((reminder) => reminder.id === id)
    || state.searchOpen.find((reminder) => reminder.id === id)
    || state.searchCompleted.find((reminder) => reminder.id === id)
    || null;
}

function pulseValue(node) {
  if (!node || MOTION_REDUCED.matches) return;
  node.classList.remove('value-pop');
  void node.offsetWidth;
  node.classList.add('value-pop');
}

function setPulseText(node, text) {
  if (!node) return;
  const value = String(text == null ? '' : text);
  if (node.textContent === value) return;
  node.textContent = value;
  pulseValue(node);
}

let animateNextRender = false;
let animateNextRowScale = 1;
let animateNextSidebar = false;
let flipWindowTimer = null;

function requestRowAnimation(durationScale = 1) {
  animateNextRender = true;
  animateNextRowScale = durationScale;
}
function requestListAnimation() { animateNextSidebar = true; }

function beginFlipWindow() {
  if (MOTION_REDUCED.matches) return;
  document.body.classList.add('flipping');
  clearTimeout(flipWindowTimer);
  flipWindowTimer = setTimeout(() => document.body.classList.remove('flipping'), 340);
}

function captureRects(selector, key) {
  const map = new Map();
  for (const node of $$(selector)) {
    if (!node.offsetParent) continue;
    const id = key(node);
    if (!id) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (rect.bottom < -240 || rect.top > window.innerHeight + 240) continue;
    map.set(id, rect);
  }
  return map;
}

function animateRowRects(before, durationScale = 1) {
  if (!before || !before.size || MOTION_REDUCED.matches) return;
  let animated = false;
  for (const node of $$('#content .reminder[data-reminder-id]')) {
    if (!node.offsetParent) continue;
    const id = node.dataset.reminderId;
    const prev = before.get(id);
    if (!prev) {
      if (node.classList.contains('entering')) continue;
      const rect = node.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      node.animate(
        [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 180 * durationScale, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      animated = true;
      continue;
    }
    const rect = node.getBoundingClientRect();
    const dx = prev.left - rect.left;
    const dy = prev.top - rect.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    if (Math.abs(dy) > window.innerHeight * 1.25 || Math.abs(dx) > window.innerWidth) continue;
    node.classList.add('flip-moving');
    const anim = node.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      { duration: 220 * durationScale, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    const cleanup = () => node.classList.remove('flip-moving');
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
    animated = true;
  }
  if (animated) beginFlipWindow();
}

function animateListRects(before) {
  if (!before || !before.size || MOTION_REDUCED.matches) return;
  let animated = false;
  for (const node of $$('#lists .list-row[data-list-id]')) {
    const id = node.dataset.listId;
    if (!id) continue;
    const prev = before.get(id);
    if (!prev) {
      node.animate(
        [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      animated = true;
      continue;
    }
    const rect = node.getBoundingClientRect();
    const dx = prev.left - rect.left;
    const dy = prev.top - rect.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    node.classList.add('flip-moving');
    const anim = node.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    const cleanup = () => node.classList.remove('flip-moving');
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
    animated = true;
  }
  if (animated) beginFlipWindow();
}

function render() {
  closeStatusMenu();
  closeMovePicker();
  closeHighlightPicker();
  syncDensityUI();
  const flip = animateNextRender
    ? captureRects('#content .reminder[data-reminder-id]', (node) => node.dataset.reminderId)
    : null;
  const flipScale = animateNextRowScale;
  animateNextRender = false;
  animateNextRowScale = 1;
  renderSidebar();
  renderMain();
  updateBadge();
  if (flip) animateRowRects(flip, flipScale);
  if (state.selection.active) applySelectionClasses();
  syncSelectionUI();
  state.justAddedId = null;
  applyPendingInlineFocus();
  scheduleLinkChipOverflowSync();
  document.body.classList.remove('app-loading');
}

let selectionDeleteArmed = false;
let selectionDeleteTimer = null;
let pendingBulkCompletion = null;

function selectionTypeForView(view = state.view) {
  if (view === 'notes' || String(view).startsWith('notes-folder-')) return 'notes';
  if (view === 'docs' || String(view).startsWith('docs-folder-')) return 'docs';
  if (typeof view === 'number' || ['today', 'scheduled', 'all', 'flagged', 'inprogress', 'completed'].includes(view)) {
    return 'reminders';
  }
  return null;
}

function selectionAvailable() {
  return !state.search && Boolean(selectionTypeForView());
}

function selectionIdForRow(row, type) {
  if (!row) return null;
  if (type === 'notes') return row.dataset.noteId ? String(row.dataset.noteId) : null;
  if (type === 'docs') return row.dataset.docId ? String(row.dataset.docId) : null;
  if (type === 'reminders') return row.dataset.reminderId ? String(row.dataset.reminderId) : null;
  return null;
}

function applySelectionClasses() {
  if (!state.selection.active) return;
  const type = state.selection.type;
  for (const row of $$('#content .reminder')) {
    const id = selectionIdForRow(row, type);
    if (!id) continue;
    const selected = state.selection.ids.has(id);
    row.classList.toggle('is-selected', selected);
    row.setAttribute('aria-selected', selected ? 'true' : 'false');
  }
}

function resetSelectionDelete() {
  selectionDeleteArmed = false;
  clearTimeout(selectionDeleteTimer);
  const button = $('#selection-delete');
  if (button) button.textContent = 'Delete';
}

function syncSelectionUI() {
  const active = state.selection.active;
  const available = selectionAvailable();
  const sortBar = $('#sort-bar');
  const select = $('#select-toggle');
  const bar = $('#selection-bar');
  const actions = $('#selection-actions');
  if (sortBar) sortBar.hidden = state.view === 'home' || Boolean(state.search) || active;
  if (active || !sortBar || sortBar.hidden) closeSortPopover();
  if (select) select.hidden = !available || active;
  if (bar) bar.hidden = !active;
  if (actions) actions.hidden = !active;
  if (!active) {
    document.body.classList.remove('selection-mode');
    const countNode = $('#selection-count');
    if (countNode) countNode.textContent = '0 selected';
    resetSelectionDelete();
    return;
  }
  document.body.classList.add('selection-mode');
  showListToolbar();
  const count = state.selection.ids.size;
  const countNode = $('#selection-count');
  if (countNode) countNode.textContent = `${count} selected`;
  const deleteButton = $('#selection-delete');
  if (deleteButton) deleteButton.disabled = !count;
  const completeButton = $('#selection-complete');
  const uncompleteButton = $('#selection-uncomplete');
  if (completeButton && uncompleteButton) {
    const reminderItems = state.selection.type === 'reminders'
      ? Array.from(state.selection.ids).map((id) => findReminder(Number(id))).filter(Boolean)
      : [];
    const openCount = reminderItems.filter((item) => !item.completed).length;
    const doneCount = reminderItems.filter((item) => item.completed).length;
    const completedMode = state.selection.type === 'reminders'
      && (state.showCompleted || state.view === 'completed');
    completeButton.hidden = state.selection.type !== 'reminders' || completedMode;
    uncompleteButton.hidden = state.selection.type !== 'reminders' || !completedMode;
    completeButton.disabled = completedMode || !openCount;
    uncompleteButton.disabled = !completedMode || !doneCount;
    completeButton.textContent = 'Complete';
    uncompleteButton.textContent = 'Uncomplete';
    const showStatus = state.selection.type === 'reminders' && !completedMode;
    for (const [button, label] of [
      [$('#selection-inprogress'), 'Mark selected items in progress'],
      [$('#selection-notstarted'), 'Mark selected items not started'],
    ]) {
      if (!button) continue;
      button.hidden = !showStatus;
      button.disabled = !showStatus || !openCount;
      button.setAttribute('aria-label', label);
    }
  }
  const all = $$('#content .reminder').map((row) => selectionIdForRow(row, state.selection.type)).filter(Boolean);
  const allSelected = all.length > 0 && all.every((id) => state.selection.ids.has(id));
  const allButton = $('#selection-all');
  if (allButton) allButton.textContent = allSelected ? 'Clear all' : 'Select all';
  applySelectionClasses();
}

let toolbarAutoHidden = false;
let toolbarLastScrollTop = null;
let toolbarScrollFrame = 0;
let toolbarOffset = 0;
let toolbarHeight = 0;
let toolbarReducedAccum = 0;
let toolbarDom = null;
const TOOLBAR_HIDE_AFTER = 24;

function toolbarElements() {
  if (toolbarDom && toolbarDom.top.isConnected && toolbarDom.content.isConnected) return toolbarDom;
  const top = $('.main-top');
  const content = $('#content');
  toolbarDom = top && content ? { top, content } : null;
  return toolbarDom;
}

function toolbarAutoHideEligible() {
  return document.body.dataset.screen === 'detail'
    && state.view !== 'home'
    && !state.search
    && !state.selection.active;
}

function activeToolbar() {
  for (const id of ['#sort-bar', '#selection-bar']) {
    const bar = $(id);
    if (bar && !bar.hidden) return bar;
  }
  return null;
}

// Only reads layout when the toolbar's visibility or size actually changes.
// The scroll path below stays read-free so it never forces a reflow per frame.
function measureToolbarHeight() {
  const bar = activeToolbar();
  const height = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
  if (height === toolbarHeight) return height;
  toolbarHeight = height;
  const els = toolbarElements();
  if (els) els.content.style.setProperty('--toolbar-height', height + 'px');
  return height;
}

function toolbarVisibleHeight() {
  if (document.body.dataset.screen !== 'detail') return 0;
  return Math.max(0, toolbarHeight - toolbarOffset);
}

function applyToolbarOffset(value) {
  const els = toolbarElements();
  if (!els) return;
  const next = Math.max(0, Math.min(toolbarHeight, value));
  if (Math.abs(next - toolbarOffset) < 0.01) return;
  toolbarOffset = next;
  els.top.style.setProperty('--toolbar-offset', next.toFixed(2) + 'px');
  const hidden = toolbarHeight > 0 && next >= toolbarHeight - 0.01;
  if (hidden === toolbarAutoHidden) return;
  toolbarAutoHidden = hidden;
  els.top.classList.toggle('toolbar-auto-hidden', hidden);
}

function syncToolbarLayout() {
  measureToolbarHeight();
  applyToolbarOffset(Math.min(toolbarOffset, toolbarHeight));
}

function showListToolbar() {
  toolbarReducedAccum = 0;
  measureToolbarHeight();
  applyToolbarOffset(0);
}

function hideListToolbar() {
  if (!toolbarAutoHideEligible()) return;
  toolbarReducedAccum = 0;
  measureToolbarHeight();
  applyToolbarOffset(toolbarHeight);
}

function resetListToolbarAutoHide() {
  toolbarReducedAccum = 0;
  showListToolbar();
  toolbarLastScrollTop = null;
  requestAnimationFrame(() => {
    if (toolbarLastScrollTop !== null) return;
    const scroller = screenScroller();
    if (scroller) toolbarLastScrollTop = Math.max(0, scroller.scrollTop);
  });
}

function updateListToolbarAutoHide() {
  if (toolbarScrollFrame) return;
  toolbarScrollFrame = requestAnimationFrame(() => {
    toolbarScrollFrame = 0;
    const scroller = screenScroller();
    if (!scroller) return;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const top = Math.min(max, Math.max(0, scroller.scrollTop));
    if (toolbarLastScrollTop == null) {
      toolbarLastScrollTop = top;
      return;
    }
    const delta = top - toolbarLastScrollTop;
    toolbarLastScrollTop = top;
    if (!toolbarAutoHideEligible() || top <= 0) {
      if (toolbarOffset !== 0 || toolbarAutoHidden || toolbarReducedAccum !== 0) showListToolbar();
      return;
    }
    if (delta === 0) return;
    if (toolbarHeight === 0) measureToolbarHeight();
    if (MOTION_REDUCED.matches) {
      if (delta > 0) {
        toolbarReducedAccum = Math.max(0, toolbarReducedAccum) + delta;
        if (!toolbarAutoHidden && toolbarReducedAccum >= TOOLBAR_HIDE_AFTER) hideListToolbar();
      } else {
        toolbarReducedAccum = Math.min(0, toolbarReducedAccum) + delta;
        if (toolbarAutoHidden && -toolbarReducedAccum >= TOOLBAR_HIDE_AFTER) showListToolbar();
      }
      return;
    }
    applyToolbarOffset(toolbarOffset + delta);
  });
}

function enterSelection(type, id = null) {
  state.selection.active = true;
  state.selection.type = type;
  if (id) state.selection.ids.add(String(id));
  syncSelectionUI();
}

function exitSelection() {
  if (!state.selection.active) return;
  state.selection.active = false;
  state.selection.type = null;
  state.selection.ids.clear();
  document.body.classList.remove('selection-mode');
  for (const row of $$('#content .reminder')) {
    row.classList.remove('is-selected');
    row.removeAttribute('aria-selected');
  }
  resetSelectionDelete();
  showListToolbar();
  syncSelectionUI();
}

function toggleSelection(type, id) {
  if (!state.selection.active || state.selection.type !== type) {
    state.selection.active = true;
    state.selection.type = type;
    state.selection.ids.clear();
  }
  const key = String(id);
  if (state.selection.ids.has(key)) state.selection.ids.delete(key);
  else state.selection.ids.add(key);
  resetSelectionDelete();
  syncSelectionUI();
}

function selectAllVisible() {
  if (!state.selection.active) return;
  const ids = $$('#content .reminder')
    .map((row) => selectionIdForRow(row, state.selection.type))
    .filter(Boolean);
  const allSelected = ids.length && ids.every((id) => state.selection.ids.has(id));
  state.selection.ids = new Set(allSelected ? [] : ids);
  resetSelectionDelete();
  syncSelectionUI();
}

async function undoTrashMany(type, ids) {
  try {
    for (const id of ids) {
      await api(`/api/trash/${type}/${id}/restore`, { method: 'POST' });
    }
    state.storage = null;
    await loadState();
    render();
    toast('Restored');
  } catch (err) {
    toast(err.message);
  }
}

async function deleteSelection() {
  if (!state.selection.active) return;
  const type = state.selection.type;
  const ids = Array.from(state.selection.ids);
  if (!ids.length) return;
  const button = $('#selection-delete');
  if (!selectionDeleteArmed) {
    selectionDeleteArmed = true;
    button.textContent = 'Confirm';
    clearTimeout(selectionDeleteTimer);
    selectionDeleteTimer = setTimeout(resetSelectionDelete, INLINE_CONFIRM_MS);
    return;
  }
  resetSelectionDelete();
  button.disabled = true;
  const rows = $$('#content .reminder.is-selected');
  const groups = new Set(rows.map((row) => row.closest('.reminder-group')).filter(Boolean));
  const collapses = rows.map((row) => collapseRowOut(row));
  Promise.all(collapses.map((collapse) => collapse.done)).then(() => {
    groups.forEach((group) => {
      if (!group.querySelector('.reminder')) group.remove();
    });
  });
  exitSelection();
  try {
    const result = await api('/api/bulk/delete', { method: 'POST', body: { type, ids: ids.map(Number) } });
    state.storage = null;
    await loadState();
    render();
    const noun = type === 'notes' ? 'Note' : type === 'docs' ? 'File' : 'Item';
    const count = result.deleted || ids.length;
    toast(`${count} ${noun}${count === 1 ? '' : 's'} moved to Trash`, 'Undo', () => undoTrashMany(type, ids));
  } catch (err) {
    await loadState();
    render();
    toast(err.message);
  }
}

function selectedReminderItems(completed = null) {
  return Array.from(state.selection.ids)
    .map((id) => findReminder(Number(id)))
    .filter((item) => item && (completed === null || Boolean(item.completed) === completed));
}

async function runBulkCompletion(ids, completed) {
  if (!ids.length) return;
  try {
    const result = await api('/api/bulk/reminders/complete', {
      method: 'POST',
      body: { ids, completed },
    });
    exitSelection();
    state.storage = null;
    await loadState();
    requestRowAnimation(0.72);
    render();
    const parts = [];
    if (result.completed) parts.push(`${result.completed} ${completed ? 'completed' : 'uncompleted'}`);
    if (result.advanced) parts.push(`${result.advanced} advanced`);
    if (result.skipped) parts.push(`${result.skipped} skipped`);
    if (result.failed && result.failed.length) parts.push(`${result.failed.length} failed`);
    toast(parts.length ? parts.join(' · ') : 'Nothing changed');
  } catch (err) {
    toast(err.message);
  }
}

function selectionComplete() {
  const items = selectedReminderItems(false);
  if (!items.length) return;
  const ids = items.map((item) => item.id);
  if (items.some((item) => isRecurringReminder(item))) {
    pendingBulkCompletion = { ids, completed: true };
    $('#bulk-complete-text').textContent = `${items.filter((item) => isRecurringReminder(item)).length} selected recurring item${items.filter((item) => isRecurringReminder(item)).length === 1 ? '' : 's'} will advance to the next occurrence. Continue?`;
    openSheet('#bulk-complete-sheet');
    return;
  }
  runBulkCompletion(ids, true);
}

function selectionUncomplete() {
  const items = selectedReminderItems(true);
  if (!items.length) return;
  runBulkCompletion(items.map((item) => item.id), false);
}

async function runBulkStatus(ids, inProgress) {
  if (!ids.length) return;
  try {
    const result = await api('/api/bulk/reminders/in-progress', {
      method: 'POST',
      body: { ids, in_progress: inProgress },
    });
    exitSelection();
    state.storage = null;
    await loadState();
    requestRowAnimation();
    render();
    const count = result.updated || 0;
    toast(count
      ? `${count} ${count === 1 ? 'item' : 'items'} marked ${inProgress ? 'in progress' : 'not started'}`
      : 'Nothing changed');
  } catch (err) {
    toast(err.message);
  }
}

function selectionInProgress(value) {
  const items = selectedReminderItems(false);
  if (!items.length) return;
  runBulkStatus(items.map((item) => item.id), value);
}

function getAccountMenu() {
  return $('#account-menu');
}

function syncMenuButtons() {
  const menu = getAccountMenu();
  if (!menu) return;
  const open = !menu.hidden;
  $$('#menu-btn, #sidebar-menu-btn').forEach((btn) => {
    btn.setAttribute('aria-expanded', String(open));
    btn.title = open ? 'Close menu' : 'Menu';
    btn.setAttribute('aria-label', btn.title);
  });
}

async function refreshAccountStorage() {
  const node = $('#account-storage-total');
  if (!node) return;
  if (state.storage) node.textContent = formatBytes(state.storage.total);
  try {
    state.storage = await api('/api/storage');
    node.textContent = formatBytes(state.storage.total);
  } catch { /* keep the cached total */ }
}

async function refreshTrashCount() {
  const node = $('#account-trash-count');
  if (!node) return;
  try {
    const data = await api('/api/trash/count');
    node.textContent = String(data.count || 0);
  } catch { /* keep the last known count */ }
}

let trashEmptyArmed = false;
let trashEmptyTimer = null;

function resetTrashEmpty() {
  trashEmptyArmed = false;
  clearTimeout(trashEmptyTimer);
  const button = $('#trash-empty');
  if (button) button.textContent = 'Empty';
}

async function loadTrash() {
  const list = $('#trash-list');
  const hint = $('#trash-hint');
  const emptyButton = $('#trash-empty');
  if (!list || !hint) return;
  try {
    const data = await api('/api/trash');
    const count = (data.items || []).length;
    const countNode = $('#account-trash-count');
    if (countNode) countNode.textContent = String(count);
    if (emptyButton) emptyButton.disabled = !count;
    hint.textContent = count
      ? `Deleted items stay here for ${data.retention_days || 30} days. Restore them or delete them permanently.`
      : 'Trash is empty. Deleted items stay here for 30 days.';
    list.replaceChildren();
    if (!count) return;
    const groups = [
      ['reminders', 'Reminders'],
      ['notes', 'Notes'],
      ['docs', 'Docs'],
    ];
    for (const [type, label] of groups) {
      const items = data.items.filter((item) => item.type === type);
      if (!items.length) continue;
      const section = el('section', { class: 'trash-section' }, [
        el('h3', { class: 'trash-section-title', text: label }),
      ]);
      for (const item of items) section.append(trashRow(item));
      list.append(section);
    }
  } catch (err) {
    hint.textContent = err.message;
    list.replaceChildren();
  }
}

async function undoTrash(type, id) {
  try {
    await api(`/api/trash/${type}/${id}/restore`, { method: 'POST' });
    state.storage = null;
    await loadState();
    render();
    toast('Restored');
  } catch (err) {
    toast(err.message);
  }
}

function trashRow(item) {
  const icon = item.type === 'docs'
    ? docIconForName(item.title)
    : item.type === 'notes' ? 'note' : 'all';
  const size = item.size ? ` · ${formatBytes(item.size)}` : '';
  const attachments = item.attachment_count
    ? ` · ${item.attachment_count} file${item.attachment_count === 1 ? '' : 's'}`
    : '';
  const meta = `${item.folder_name} · Deleted ${formatRecordDate(item.deleted_at)} · ${item.days_left} day${item.days_left === 1 ? '' : 's'} left${size}${attachments}`;
  const restore = el('button', {
    type: 'button',
    class: 'trash-action',
    text: 'Restore',
    onclick: async () => {
      restore.disabled = true;
      try {
        await api(`/api/trash/${item.type}/${item.id}/restore`, { method: 'POST' });
        state.storage = null;
        await loadState();
        render();
        await loadTrash();
        toast('Restored');
      } catch (err) {
        restore.disabled = false;
        toast(err.message);
      }
    },
  });
  const remove = el('button', {
    type: 'button',
    class: 'trash-action danger',
    text: 'Delete',
    onclick: async () => {
      if (remove.dataset.confirm !== '1') {
        remove.dataset.confirm = '1';
        remove.textContent = 'Delete permanently';
        clearTimeout(remove._confirmTimer);
        remove._confirmTimer = setTimeout(() => {
          remove.dataset.confirm = '';
          remove.textContent = 'Delete';
        }, INLINE_CONFIRM_MS);
        return;
      }
      clearTimeout(remove._confirmTimer);
      remove.disabled = true;
      const row = remove.closest('.trash-item');
      const collapse = collapseRowOut(row);
      try {
        await api(`/api/trash/${item.type}/${item.id}`, { method: 'DELETE' });
        await collapse.done;
        state.storage = null;
        await loadState();
        render();
        await loadTrash();
        toast('Deleted permanently');
      } catch (err) {
        collapse.cancel();
        await loadTrash();
        toast(err.message);
      }
    },
  });
  return el('div', { class: 'trash-item' }, [
    el('span', { class: 'trash-icon', html: ICON(icon, 'ic') }),
    el('div', { class: 'trash-main' }, [
      el('div', { class: 'trash-title', text: item.title }),
      el('div', { class: 'trash-meta', text: meta, title: meta }),
    ]),
    el('div', { class: 'trash-actions' }, [restore, remove]),
  ]);
}

async function openTrashSheet() {
  closeAccountMenu();
  resetTrashEmpty();
  openSheet('#trash-sheet');
  await loadTrash();
}

function toggleAccountMenu() {
  const menu = getAccountMenu();
  if (!menu) return;
  if (menu.hidden) {
    menu.getAnimations().forEach((animation) => animation.cancel());
    menu.hidden = false;
    refreshAccountStorage();
    refreshTrashCount();
    if (!MOTION_REDUCED.matches) {
      menu.animate(
        [{ opacity: 0, transform: 'translateY(-4px) scale(0.98)' }, { opacity: 1, transform: 'none' }],
        { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  } else {
    closeAccountMenu();
    return;
  }
  syncMenuButtons();
}

function closeAccountMenu() {
  const menu = getAccountMenu();
  if (!menu || menu.hidden) return;
  menu.getAnimations().forEach((animation) => animation.cancel());
  syncMenuButtons();
  if (MOTION_REDUCED.matches) {
    menu.hidden = true;
    return;
  }
  const anim = menu.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(0.98)' }],
    { duration: 130, easing: 'ease-out' },
  );
  anim.onfinish = () => {
    menu.hidden = true;
    menu.style.transform = '';
    menu.style.opacity = '';
    syncMenuButtons();
  };
}

function handleMenuButton() {
  toggleAccountMenu();
}

let listDrag = null;
let dragTouchGuard = false;

function cleanupListDrag() {
  if (!listDrag) return;
  const drag = listDrag;
  listDrag = null;
  window.removeEventListener('pointermove', drag.onMove);
  window.removeEventListener('pointerup', drag.onUp);
  window.removeEventListener('pointercancel', drag.onCancel);
  window.removeEventListener('touchmove', drag.onTouchMove);
  window.removeEventListener('touchend', drag.onTouchEnd);
  window.removeEventListener('touchcancel', drag.onTouchCancel);
  try { drag.grip.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
  drag.ghost.remove();
  drag.row.classList.remove('dragging');
  $$('#lists .list-row').forEach((node) => node.classList.remove('drop-before', 'drop-after'));
  document.body.classList.remove('list-dragging');
  dragTouchGuard = false;
}

function startListDrag(event, list, row, grip) {
  const siblings = foldersFor(state.tenant);
  if (event.button !== undefined && event.button !== 0) return;
  if (list.is_system || siblings.length < 2 || listDrag) return;
  event.preventDefault();

  const rect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.classList.add('list-drag-ghost');
  ghost.classList.remove('active');
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.append(ghost);

  row.classList.add('dragging');
  document.body.classList.add('list-dragging');

  const drag = {
    list,
    row,
    grip,
    ghost,
    pointerId: event.pointerId,
    startY: event.clientY,
    startTop: rect.top,
    height: rect.height,
    targetIndex: siblings.findIndex((item) => item.id === list.id),
    minIndex: siblings[0] && siblings[0].is_system ? 1 : 0,
    onMove: null,
    onUp: null,
    onCancel: null,
    onTouchMove: null,
    onTouchEnd: null,
    onTouchCancel: null,
  };
  listDrag = drag;
  dragTouchGuard = true;

  drag.onMove = (moveEvent) => {
    if (!listDrag || moveEvent.pointerId !== drag.pointerId) return;
    const dy = moveEvent.clientY - drag.startY;
    drag.ghost.style.top = `${drag.startTop + dy}px`;
    const center = drag.startTop + drag.height / 2 + dy;
    const rows = $$('#lists .list-row').filter((node) => node !== row);
    let index = rows.length;
    for (let i = 0; i < rows.length; i += 1) {
      const box = rows[i].getBoundingClientRect();
      if (center < box.top + box.height / 2) {
        index = i;
        break;
      }
    }
    drag.targetIndex = Math.max(drag.minIndex, index);
    $$('#lists .list-row').forEach((node) => node.classList.remove('drop-before', 'drop-after'));
    if (drag.targetIndex < rows.length) rows[drag.targetIndex].classList.add('drop-before');
    else if (rows.length) rows[rows.length - 1].classList.add('drop-after');
  };

  drag.onUp = (upEvent) => {
    if (!listDrag || upEvent.pointerId !== drag.pointerId) return;
    const current = foldersFor(state.tenant);
    const index = drag.targetIndex;
    const ids = current.map((item) => item.id).filter((id) => id !== list.id);
    ids.splice(Math.max(drag.minIndex, Math.min(index, ids.length)), 0, list.id);
    const changed = ids.some((id, i) => id !== current[i].id);
    cleanupListDrag();
    if (!changed) return;

    const reordered = ids.map((id) => listById(id));
    state.lists = [...state.lists.filter((item) => tenantOf(item) !== state.tenant), ...reordered];
    requestListAnimation();
    renderSidebar();
    persistListOrder(ids, state.tenant);
  };

  drag.onCancel = () => cleanupListDrag();

  try { grip.setPointerCapture(event.pointerId); } catch { /* best effort */ }
  // Listen on window so the drag keeps tracking if the pointer leaves the grip.
  window.addEventListener('pointermove', drag.onMove);
  window.addEventListener('pointerup', drag.onUp);
  window.addEventListener('pointercancel', drag.onCancel);
}

// While a grip drag is active, stop the browser from turning the vertical
// movement into page scroll.
$('#lists').addEventListener('touchmove', (event) => {
  if (dragTouchGuard) event.preventDefault();
}, { passive: false });

function persistListOrder(ids, tenant = state.tenant) {
  api('/api/lists/order', { method: 'PUT', body: { ids, tenant } }).catch(async (err) => {
    toast(err.message);
    await loadState();
    render();
  });
}

function isOverdue(reminder) {
  if (!reminder.due_at || reminder.completed) return false;
  const due = formatDue(reminder);
  return Boolean(due && due.overdue);
}

function isSnoozed(reminder) {
  return Boolean(reminder.snoozed_until && new Date(reminder.snoozed_until).getTime() > Date.now());
}

function snoozeLabel(untilISO) {
  const date = new Date(untilISO);
  const today = startOfToday();
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const sameDay = day.getTime() === today.getTime();
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Snoozed until ${time}` : `Snoozed until ${day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

/* ---------------- Day Peek ---------------- */

const DAY_MS = 86400000;
const DAY_PEEK_EXPAND_MS = 220;
const DAY_PEEK_COLLAPSE_MS = 210;
const DAY_PEEK_FADE_MS = 150;
const DAY_PEEK_EASE = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
const DAY_PEEK_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

let dayPeekSelected = null;
let dayPeekOpen = false;
let dayPeekSignature = '';
let dayPeekCardAnimating = false;
let dayPeekTodayKey = localDateValue(new Date());
let dayRolloverTimer = null;

function dayPeekReduced() {
  return DAY_PEEK_REDUCED.matches;
}

function dayKeyIndex(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

function dayKeyDiff(key) {
  return dayKeyIndex(key) - dayKeyIndex(localDateValue(new Date()));
}

function parseDayKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function dayPeekDates() {
  const now = new Date();
  const dates = [];
  for (let offset = 0; offset < 7; offset += 1) {
    dates.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  }
  return dates;
}

function dayPeekCounts() {
  const counts = new Map();
  for (const reminder of incompleteReminders()) {
    if (!reminder.due_at || isOverdue(reminder)) continue;
    const key = localDateValue(new Date(reminder.due_at));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function dayPeekItems(key) {
  return sortItems(
    incompleteReminders().filter((reminder) => reminder.due_at
      && !isOverdue(reminder)
      && localDateValue(new Date(reminder.due_at)) === key),
    effectiveSort('scheduled'),
  );
}

function dayPeekRelativeLabel(key) {
  const diff = dayKeyDiff(key);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `In ${diff} days`;
}

function dayPeekDateLabel(date) {
  const options = { weekday: 'long', month: 'short', day: 'numeric' };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString(undefined, options);
}

function dayPeekItemWord(count) {
  return `${count} item${count === 1 ? '' : 's'}`;
}

function fillDayIndicator(node, count) {
  node.replaceChildren();
  node.classList.toggle('is-count', count > 4);
  if (count <= 4) {
    for (let index = 0; index < count; index += 1) node.append(el('span', { class: 'day-dot' }));
    return;
  }
  node.textContent = String(count);
}

function dayPeekCellLabel(date, key, count) {
  const today = dayKeyDiff(key) === 0;
  const year = date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined;
  const dateText = date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year,
  });
  const countText = count === 0 ? 'no items' : dayPeekItemWord(count);
  return `${today ? 'Today, ' : ''}${dateText} — ${countText}`;
}

function resetDayPeek() {
  dayPeekOpen = false;
  dayPeekSelected = null;
  dayPeekSignature = '';
  dayPeekCardAnimating = false;
  const card = $('#day-card');
  if (!card) return;
  card.getAnimations().forEach((animation) => animation.cancel());
  const scroll = $('#day-card-scroll');
  if (scroll) scroll.getAnimations().forEach((animation) => animation.cancel());
  card.hidden = true;
  card.inert = true;
  card.setAttribute('aria-hidden', 'true');
  card.style.transition = 'none';
  card.style.height = '';
}

function updateDayStrip() {
  const strip = $('#day-strip');
  if (!strip) return;
  const today = localDateValue(new Date());
  if (today !== dayPeekTodayKey) {
    dayPeekTodayKey = today;
    if (dayPeekSelected && dayKeyDiff(dayPeekSelected) < 0) resetDayPeek();
  }
  const dates = dayPeekDates();
  const signature = dates.map((date) => localDateValue(date)).join('|');
  const previousDays = strip.dataset.days;
  if (previousDays !== signature) {
    strip.dataset.days = signature;
    strip.replaceChildren();
    for (const date of dates) {
      const key = localDateValue(date);
      const shortWeekday = date.toLocaleDateString(undefined, { weekday: 'short' });
      const cell = el('button', {
        type: 'button',
        class: 'day-cell',
        'data-day': key,
        'aria-expanded': 'false',
        'aria-controls': 'day-card',
      }, [
        el('span', {
          class: 'day-weekday',
          text: shortWeekday,
          'data-full': shortWeekday,
          'data-initial': shortWeekday.charAt(0),
        }),
        el('span', { class: 'day-date', text: String(date.getDate()) }),
        el('span', { class: 'day-indicator' }),
      ]);
      cell.addEventListener('click', () => toggleDayPeek(key));
      strip.append(cell);
    }
    if (previousDays && !MOTION_REDUCED.matches) {
      strip.classList.add('rolling');
      setTimeout(() => strip.classList.remove('rolling'), 300);
    }
  }
  const counts = dayPeekCounts();
  for (const cell of $$('#day-strip .day-cell')) {
    const key = cell.dataset.day;
    const count = counts.get(key) || 0;
    const countText = String(count);
    if (cell.dataset.count !== countText) {
      const hadCount = cell.dataset.count !== undefined;
      cell.dataset.count = countText;
      const indicator = cell.querySelector('.day-indicator');
      if (indicator) {
        fillDayIndicator(indicator, count);
        if (hadCount) pulseValue(indicator);
      }
    }
    const isToday = dayKeyDiff(key) === 0;
    const isSelected = dayPeekOpen && key === dayPeekSelected;
    cell.classList.toggle('is-today', isToday);
    cell.classList.toggle('is-selected', isSelected);
    cell.setAttribute('aria-expanded', isSelected ? 'true' : 'false');
    const label = dayPeekCellLabel(parseDayKey(key), key, count);
    cell.setAttribute('aria-label', isSelected ? `${label}, expanded` : label);
  }
  scheduleDayStripLabelSync();
}

let dayStripLabelFrame = 0;

function syncDayStripLabels() {
  const labels = $$('#day-strip .day-weekday');
  let compact = false;
  for (const label of labels) {
    label.textContent = label.dataset.full || label.textContent || '';
    if (label.clientWidth > 0 && label.scrollWidth > label.clientWidth + 1) compact = true;
  }
  if (!compact) return;
  for (const label of labels) {
    const full = label.dataset.full || label.textContent || '';
    label.textContent = label.dataset.initial || full.charAt(0);
  }
}

function scheduleDayStripLabelSync() {
  if (dayStripLabelFrame) return;
  dayStripLabelFrame = requestAnimationFrame(() => {
    dayStripLabelFrame = 0;
    syncDayStripLabels();
  });
}

function homeScreenVisible() {
  const sidebar = $('.sidebar');
  return Boolean(sidebar && sidebar.getClientRects().length);
}

function dayCardTargetHeight(card) {
  const height = card.style.height;
  const transition = card.style.transition;
  card.style.transition = 'none';
  card.style.height = 'auto';
  const target = card.getBoundingClientRect().height;
  card.style.height = height;
  card.style.transition = transition;
  return target;
}

function syncDayCardHeight(card, animate) {
  if (!card || card.hidden || !homeScreenVisible()) return;
  const current = card.getBoundingClientRect().height;
  const target = dayCardTargetHeight(card);
  if (!animate || dayPeekReduced() || Math.abs(target - current) < 0.5) {
    dayPeekCardAnimating = false;
    card.style.transition = 'none';
    card.style.height = 'auto';
    return;
  }
  dayPeekCardAnimating = true;
  card.style.transition = 'none';
  card.style.height = current + 'px';
  void card.offsetHeight;
  card.style.transition = `height ${DAY_PEEK_EXPAND_MS}ms ${DAY_PEEK_EASE}`;
  card.style.height = target + 'px';
}

function fadeDayPeekContent(inbound) {
  const scroll = $('#day-card-scroll');
  if (!scroll) return;
  scroll.getAnimations().forEach((animation) => animation.cancel());
  if (dayPeekReduced()) return;
  const frames = inbound ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }];
  scroll.animate(frames, {
    duration: DAY_PEEK_FADE_MS,
    easing: 'ease-out',
    fill: inbound ? 'none' : 'forwards',
  });
}

function reminderSignature(reminder) {
  return [
    reminder.id,
    reminder.title,
    reminder.notes || '',
    reminder.due_at || '',
    reminder.has_time ? 1 : 0,
    reminder.completed ? 1 : 0,
    reminder.urgent ? 1 : 0,
    reminder.list_id,
    reminder.sort_order,
    reminder.repeat_rule || '',
    reminder.snoozed_until || '',
    reminder.time_model || '',
    reminder.occurrence_edited ? 1 : 0,
  ].join(':');
}

function renderDayPeek(options = {}) {
  if (!dayPeekOpen || !dayPeekSelected) return;
  const card = $('#day-card');
  const scroll = $('#day-card-scroll');
  if (!card || !scroll) return;
  const key = dayPeekSelected;
  const items = dayPeekItems(key);
  const lists = state.lists.map((list) => `${list.id}:${list.name}:${list.color}`).join(',');
  const signature = [key, String(dayKeyDiff(key)), lists, items.map(reminderSignature).join('~')].join('|');
  const changed = signature !== dayPeekSignature;
  if (!changed) {
    if (!dayPeekCardAnimating) syncDayCardHeight(card, false);
    return;
  }
  dayPeekSignature = signature;
  const date = parseDayKey(key);
  $('#day-card-title').textContent = dayPeekDateLabel(date);
  $('#day-card-meta').textContent = `${dayPeekRelativeLabel(key)} · ${dayPeekItemWord(items.length)}`;
  const list = el('div', { class: 'day-card-list' });
  if (items.length) {
    for (const reminder of items) {
      list.append(reminderRow(reminder, { showList: true, dayPeek: true }));
    }
  } else {
    list.append(el('p', { class: 'day-peek-empty', text: 'Nothing due' }));
  }
  scroll.replaceChildren(list);
  syncNoteExpanders();
  if (options.crossfade) fadeDayPeekContent(true);
  syncDayCardHeight(card, true);
}

function openDayPeek(key) {
  const card = $('#day-card');
  updateDayStrip();
  const wasOpen = dayPeekOpen;
  dayPeekSelected = key;
  dayPeekOpen = true;
  if (card) {
    card.hidden = false;
    card.inert = false;
    card.setAttribute('aria-hidden', 'false');
    if (!wasOpen) {
      card.style.transition = 'none';
      card.style.height = '0px';
    }
  }
  updateDayStrip();
  renderDayPeek({ crossfade: true });
}

function collapseDayPeek() {
  if (!dayPeekOpen && !dayPeekSelected) return;
  closeDayPeek(true);
}

function closeDayPeek(instant = false) {
  const card = $('#day-card');
  const shouldAnimate = !instant && !dayPeekReduced() && homeScreenVisible();
  dayPeekOpen = false;
  dayPeekSelected = null;
  dayPeekSignature = '';
  updateDayStrip();
  if (!card) return;
  if (!shouldAnimate) {
    resetDayPeek();
    return;
  }
  card.inert = true;
  fadeDayPeekContent(false);
  dayPeekCardAnimating = true;
  const current = card.getBoundingClientRect().height;
  card.getAnimations().forEach((animation) => animation.cancel());
  card.style.transition = 'none';
  card.style.height = current + 'px';
  void card.offsetHeight;
  card.style.transition = `height ${DAY_PEEK_COLLAPSE_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`;
  card.style.height = '0px';
}

function toggleDayPeek(key) {
  if (dayPeekOpen && dayPeekSelected === key) {
    closeDayPeek();
    return;
  }
  openDayPeek(key);
}

function scheduleDayRollover() {
  clearTimeout(dayRolloverTimer);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  dayRolloverTimer = setTimeout(() => {
    checkDayRollover();
    scheduleDayRollover();
  }, Math.max(1000, next.getTime() - now.getTime()));
}

function checkDayRollover() {
  if (localDateValue(new Date()) === dayPeekTodayKey) return;
  if (!state.authenticated) {
    dayPeekTodayKey = localDateValue(new Date());
    return;
  }
  render();
}

function initDayPeek() {
  window.addEventListener('resize', scheduleDayStripLabelSync);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleDayStripLabelSync).catch(() => {});
  }
  const card = $('#day-card');
  if (card) {
    card.addEventListener('transitionend', (event) => {
      if (event.target !== card || event.propertyName !== 'height') return;
      dayPeekCardAnimating = false;
      if (dayPeekOpen) {
        card.style.height = 'auto';
      } else {
        resetDayPeek();
      }
    });
  }
  scheduleDayRollover();
}

function renderSidebar() {
  const tenant = state.tenant;
  const folders = foldersFor(tenant);
  $$('#tenant-switch .tenant-btn').forEach((btn) => {
    const active = btn.dataset.tenant === tenant;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $$('#smart-nav .nav-row').forEach((row) => {
    const view = row.dataset.view;
    const reminderView = ['today', 'scheduled', 'all', 'flagged', 'inprogress', 'completed'].includes(view);
    row.hidden = reminderView ? tenant !== 'reminders'
      : view === 'notes' ? tenant !== 'notes'
        : view === 'docs' ? tenant !== 'docs' : false;
  });
  $('#day-peek').hidden = tenant !== 'reminders';
  $('#folders-label').textContent = 'Folders';
  const newFolder = $('#new-list-2');
  newFolder.title = 'New Folder';
  newFolder.setAttribute('aria-label', 'New Folder');
  updateDayStrip();
  const listFlip = animateNextSidebar
    ? captureRects('#lists .list-row[data-list-id]', (node) => node.dataset.listId)
    : null;
  animateNextSidebar = false;
  const todayLimit = endOfToday();
  const incomplete = incompleteReminders();
  const todayCount = incomplete
    .filter((reminder) => reminder.due_at && new Date(reminder.due_at) <= todayLimit).length;
  const overdueCount = incomplete.filter(isOverdue).length;
  const allCount = incomplete.length;
  const scheduledCount = incomplete.filter((reminder) => reminder.due_at).length;
  const flaggedCount = incomplete.filter((reminder) => reminder.urgent).length;
  const inProgressCount = incomplete.filter((reminder) => reminder.in_progress_at).length;

  const todayBadge = $('#count-today');
  todayBadge.replaceChildren();
  if (!todayCount) {
    todayBadge.textContent = 'Nothing due';
  } else if (!overdueCount) {
    todayBadge.textContent = String(todayCount);
  } else if (overdueCount >= todayCount) {
    todayBadge.append(el('span', { class: 'badge-overdue', text: `${overdueCount} overdue` }));
  } else {
    todayBadge.append(
      el('span', { text: String(todayCount) }),
      el('span', { class: 'badge-sep', text: ' \u00b7 ' }),
      el('span', { class: 'badge-overdue', text: `${overdueCount} overdue` }),
    );
  }
  const todaySignature = todayBadge.textContent;
  if (todayBadge.dataset.signature !== undefined && todayBadge.dataset.signature !== todaySignature) {
    pulseValue(todayBadge);
  }
  todayBadge.dataset.signature = todaySignature;
  const todayRow = $('#smart-nav .nav-row[data-view="today"]');
  if (todayRow) {
    const itemWord = todayCount === 1 ? 'item' : 'items';
    todayRow.setAttribute('aria-label', todayCount
      ? `Today, ${todayCount} ${itemWord}${overdueCount ? `, ${overdueCount} overdue` : ''}`
      : 'Today, nothing due');
  }
  setPulseText($('#count-scheduled'), scheduledCount ? String(scheduledCount) : '');
  setPulseText($('#count-all'), allCount ? String(allCount) : '');
  setPulseText($('#count-flagged'), flaggedCount ? String(flaggedCount) : '');
  setPulseText($('#count-inprogress'), inProgressCount ? String(inProgressCount) : '');
  setPulseText($('#count-notes'), state.notes.length ? String(state.notes.length) : '');
  setPulseText($('#count-docs'), state.docs.length ? String(state.docs.length) : '');

  $$('#smart-nav .nav-row').forEach((row) => {
    row.classList.toggle('active', row.dataset.view === state.view);
  });

  const wrap = $('#lists');
  wrap.replaceChildren();
  if (!folders.length) {
    wrap.append(el('p', { class: 'section-empty', text: 'No folders yet' }));
    renderDayPeek();
    return;
  }

  const progressMode = getListProgress();
  const progressRange = getListProgressRange();

  for (const list of folders) {
    const open = list.count || 0;
    const done = (progressRange === '30d' ? list.done_count_30d : list.done_count) || 0;
    const total = open + done;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const doneTitle = `${open} open \u00b7 ${done} done${progressRange === '30d' ? ' in the last 30 days' : ''}`;
    let dot = el('span', { class: 'list-dot' });
    if (progressMode === 'ring') {
      // Keep the 22px ring slot even for an empty folder so its dot shares the
      // same centre axis as every other row; only the ring chrome is hidden.
      dot = el('span', {
        class: 'list-ring' + (total ? '' : ' is-empty'),
        style: { '--p': String(pct) },
        title: total ? doneTitle : null,
      }, [dot]);
    }
    const row = el('button', {
      class: 'list-row' + (listViewActive(list) ? ' active' : ''),
      style: { '--c': colorVar(list.color) },
      'data-list-id': list.id,
      onclick: () => {
        clearSearch();
        go(list.tenant === 'notes' ? 'notes/folder/' + list.id
          : list.tenant === 'docs' ? 'docs/folder/' + list.id : 'list/' + list.id);
      },
    }, [
      dot,
      el('span', { class: 'list-name', text: list.name }),
      el('span', { class: 'badge', text: list.count ? String(list.count) : '' }),
    ]);
    if (list.is_system) {
      row.append(el('span', {
        class: 'list-lock',
        title: 'Unfiled is always first',
        'aria-hidden': 'true',
        html: ICON('lock', 'ic'),
      }));
    } else {
      const grip = el('span', {
        class: 'list-grip',
        title: 'Drag to reorder',
        tabindex: '0',
        role: 'button',
        'data-list-id': list.id,
        'aria-label': `Reorder ${list.name}: drag, or press up and down arrows to move`,
        html: ICON('grip', 'ic'),
      });
      grip.addEventListener('pointerdown', (event) => startListDrag(event, list, row, grip));
      grip.addEventListener('click', (event) => event.stopPropagation());
      row.append(grip);
    }
    if (progressMode === 'bar' && total > 0 && tenant === 'reminders') {
      row.append(
        el('span', { class: 'list-progress', title: doneTitle, 'aria-hidden': 'true' }, [
          el('span', { class: 'list-progress-fill', style: { width: pct + '%' } }),
        ]),
        el('span', { class: 'list-progress-counts', text: `${open} open \u00b7 ${done} done` })
      );
    }
    wrap.append(row);
  }

  $('#notifications-label').textContent = state.subscription ? 'Notifications On' : 'Notifications';
  if (listFlip) animateListRects(listFlip);
  renderDayPeek();
}

function renderSearchResults(content) {
  resetCardBatch();
  document.title = 'Workspace — Search';
  $('#view-title').textContent = 'Search';
  $('#view-menu').hidden = true;
  const totals = state.searchTotals || { open: 0, completed: 0, notes: 0, docs: 0 };
  const open = state.searchOpen || [];
  const completed = state.searchCompleted || [];
  const notes = state.searchNotes || [];
  const docs = state.searchDocs || [];
  const total = (totals.open || 0) + (totals.completed || 0)
    + (totals.notes || 0) + (totals.docs || 0);
  setPulseText($('#view-count'), total ? String(total) : '');

  if (state.searchLoading && state.searchQuery !== state.search) {
    content.append(el('p', { class: 'search-status', text: 'Searching…' }));
    return;
  }
  if (!open.length && !completed.length && !notes.length && !docs.length) {
    content.append(emptySearchState());
    return;
  }
  if (state.searchOffline) {
    content.append(el('p', { class: 'search-status', text: 'Offline — showing recent items only.' }));
  }
  if (state.searchTruncated) {
    content.append(el('p', { class: 'search-status', text: 'Showing the first results — refine the search to see the rest.' }));
  }
  const filter = ['all', 'reminders', 'notes', 'docs'].includes(state.searchFilter) ? state.searchFilter : 'all';
  const chips = [
    ['all', 'All', total],
    ['reminders', 'Reminders', (totals.open || 0) + (totals.completed || 0)],
    ['notes', 'Notes', totals.notes || 0],
    ['docs', 'Docs', totals.docs || 0],
  ];
  content.append(el('div', { class: 'segmented search-filters', role: 'group', 'aria-label': 'Filter search results' },
    chips.map(([key, label, count]) => el('button', {
      type: 'button',
      class: 'segmented-btn' + (filter === key ? ' active' : ''),
      'aria-pressed': filter === key ? 'true' : 'false',
      text: `${label} ${count}`,
      onclick: () => {
        state.searchFilter = key;
        render();
      },
    }))));

  const show = (kind) => filter === 'all' || filter === kind;
  const best = state.searchBest || {};
  // Groups with the strongest match first; equal scores keep the usual order.
  const groups = [
    {
      key: 'open',
      kind: 'reminders',
      rows: open,
      build: () => {
        const nodes = [el('h3', { class: 'group-title', text: `Open reminders (${totals.open})` })];
        const group = el('div', { class: 'reminder-group' });
        for (const reminder of open) group.append(reminderRow(reminder, { showList: true }));
        nodes.push(group);
        return nodes;
      },
    },
    {
      key: 'notes',
      kind: 'notes',
      rows: notes,
      build: () => {
        const nodes = [el('h3', { class: 'group-title', text: `Notes (${totals.notes})` })];
        const group = el('div', { class: 'reminder-group' });
        for (const note of notes) group.append(noteRow(note, { showFolder: true }));
        nodes.push(group);
        return nodes;
      },
    },
    {
      key: 'docs',
      kind: 'docs',
      rows: docs,
      build: () => {
        const nodes = [el('h3', { class: 'group-title', text: `Docs (${totals.docs})` })];
        const group = el('div', { class: 'reminder-group' });
        for (const doc of docs) group.append(docRow(doc, { showFolder: true }));
        nodes.push(group);
        return nodes;
      },
    },
  ]
    .map((group, index) => ({ ...group, index, score: Number(best[group.key]) || 0 }))
    .filter((group) => group.rows.length && show(group.kind))
    .sort((a, b) => (b.score - a.score) || (a.index - b.index));
  for (const group of groups) {
    for (const node of group.build()) content.append(node);
  }

  // Completed reminders are history, so they stay collapsed unless nothing
  // else matched or the owner opens them.
  if (completed.length && show('reminders')) {
    const expanded = state.searchCompletedOpen || !open.length;
    if (open.length) {
      content.append(el('button', {
        type: 'button',
        class: 'toggle-completed',
        'aria-expanded': expanded ? 'true' : 'false',
        text: `${expanded ? 'Hide' : 'Show'} completed reminders (${totals.completed})`,
        onclick: () => {
          state.searchCompletedOpen = !state.searchCompletedOpen;
          render();
        },
      }));
    }
    if (expanded) {
      content.append(el('h3', { class: 'group-title', text: `Completed reminders (${totals.completed})` }));
      const group = el('div', { class: 'reminder-group' });
      for (const reminder of completed) group.append(reminderRow(reminder, { showList: true }));
      content.append(group);
    }
  }
  if (!groups.length && !(completed.length && show('reminders'))) {
    content.append(el('p', { class: 'search-status', text: 'No matches in this filter.' }));
  }
}

function emptySearchState() {
  return el('div', { class: 'empty' }, [
    el('span', { html: ICON('search') }),
    el('h3', { class: 'empty-heading', text: 'No matches' }),
    el('p', { text: `Nothing matches “${state.search}” here.` }),
    el('button', {
      type: 'button',
      class: 'primary-btn',
      text: 'Clear search',
      onclick: () => setSearch('', 'both'),
    }),
  ]);
}

function sortFieldLabel(field) {
  const option = $('#sort-field') && $('#sort-field').querySelector(`option[value="${field}"]`);
  return option ? option.textContent : field;
}

function sortDirLabel(field, dir) {
  const labels = SORT_DIR_LABELS[field] || SORT_DIR_LABELS.due;
  return labels[dir] || dir;
}

function syncSortToolbar(view = state.view) {
  const toggle = $('#sort-toggle');
  const sortBar = $('#sort-bar');
  if (!toggle) return;
  const list = manualListForView(view);
  const manual = Boolean(list && list.manual_order);
  const show = view !== 'home' && !state.search
    && !(typeof view === 'number' && state.showCompleted)
    && !(sortBar && sortBar.hidden);
  toggle.hidden = !show;
  if (!show) {
    closeSortPopover();
    return;
  }
  const icon = $('#sort-toggle-icon');
  if (icon) icon.setAttribute('href', manual ? '#i-grip-dots' : '#i-sort');
  const sort = effectiveSort(view);
  const label = manual
    ? 'Sorted manually. Tap to change sorting.'
    : `Sorted automatically by ${sortFieldLabel(sort.field)}, ${sortDirLabel(sort.field, sort.dir)}. Tap to change sorting.`;
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
  toggle.setAttribute('aria-expanded', sortPopoverEl && sortPopoverEl.anchor === toggle ? 'true' : 'false');
}

function manualItemsForView(view) {
  if (typeof view === 'number') {
    return state.reminders.filter((item) => item.list_id === view && !item.completed);
  }
  return view.startsWith('notes')
    ? state.notes.filter((item) => item.folder_id === viewFolderId(view))
    : state.docs.filter((item) => item.folder_id === viewFolderId(view));
}

function manualIdsForView(view) {
  const list = manualListForView(view);
  if (!list) return [];
  const items = manualItemsForView(view);
  let ordered;
  if (list.manual_order_revision > 0) {
    ordered = sortManual(items);
  } else if (typeof view === 'number') {
    ordered = sortItems(items, effectiveSort(view));
  } else if (view.startsWith('notes')) {
    ordered = sortNotes(items, effectiveSort(view));
  } else {
    ordered = sortDocs(items, effectiveSort(view));
  }
  return ordered.map((item) => item.id);
}

async function setManualOrder(enabled) {
  const view = state.view;
  const list = manualListForView(view);
  const button = $('#sort-toggle');
  if (!list || !state.storeEpoch || !button) return false;
  const body = {
    enabled,
    base_revision: Number(list.manual_order_revision) || 0,
    base_epoch: state.storeEpoch,
  };
  if (enabled) body.ids = manualIdsForView(view);
  button.disabled = true;
  try {
    await api(`/api/lists/${list.id}/manual-order`, { method: 'PUT', body });
    await loadState();
    requestRowAnimation();
    render();
    return true;
  } catch (err) {
    toast(err.message || 'Could not save manual order');
    return false;
  } finally {
    button.disabled = false;
  }
}

let sortPopoverEl = null;
let sortPopoverClose = null;

function closeSortPopover(restoreFocus = false) {
  if (!sortPopoverEl) return;
  const { anchor } = sortPopoverEl;
  sortPopoverEl.remove();
  sortPopoverEl = null;
  if (sortPopoverClose) sortPopoverClose();
  sortPopoverClose = null;
  if (anchor) {
    anchor.setAttribute('aria-expanded', 'false');
    if (restoreFocus && document.contains(anchor)) anchor.focus();
  }
}

async function chooseSort(field, dir) {
  const wasManual = manualModeForView(state.view);
  closeSortPopover(true);
  if (wasManual) {
    const switched = await setManualOrder(false);
    if (!switched) return;
  }
  const patch = field ? { field } : { dir };
  if (field === 'due') patch.dir = 'asc';
  else if (field === 'completed') patch.dir = 'desc';
  setViewSort(state.view, patch);
  requestRowAnimation();
  render();
}

function sortPopoverRow({ label, icon, role = 'menuitem', checked = false, trailing = null, className = '', onclick }) {
  const leading = el('span', { class: 'sort-menu-leading' }, icon ? [el('span', { html: ICON(icon, 'ic') })] : []);
  const tail = el('span', { class: 'sort-menu-tail' });
  if (checked) tail.append(el('span', { class: 'sort-menu-tick', html: ICON('check', 'ic') }));
  if (trailing) tail.append(el('span', { class: 'sort-menu-chevron', html: ICON(trailing, 'ic') }));
  const attrs = {
    type: 'button',
    class: 'status-menu-item sort-menu-item' + (className ? ` ${className}` : ''),
    role,
    onclick,
  };
  if (role === 'menuitemradio') attrs['aria-checked'] = checked ? 'true' : 'false';
  return el('button', attrs, [
    leading,
    el('span', { class: 'sort-menu-label', text: label }),
    tail,
  ]);
}

function openSortPopover(anchor) {
  if (sortPopoverEl && sortPopoverEl.anchor === anchor) {
    closeSortPopover(true);
    return;
  }
  closeSortPopover();
  const view = state.view;
  const list = manualListForView(view);
  const manual = Boolean(list && list.manual_order);
  const sort = effectiveSort(view);
  let autoOpen = !manual;
  const menu = el('div', {
    class: 'status-menu sort-menu',
    role: 'menu',
    'aria-label': 'Sorting',
  });

  const focusFirst = () => {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    const first = menu.querySelector('button');
    if (first) first.focus();
  };

  const build = () => {
    menu.replaceChildren();
    if (list) {
      menu.append(sortPopoverRow({
        label: 'Manual',
        icon: 'grip-dots',
        checked: manual,
        onclick: () => {
          closeSortPopover(true);
          setManualOrder(true);
        },
      }));
      menu.append(sortPopoverRow({
        label: 'Automatic',
        icon: 'sort',
        checked: !manual,
        trailing: 'chevron',
        onclick: () => {
          autoOpen = !autoOpen;
          build();
          focusFirst();
        },
      }));
    }
    if (!autoOpen) return;
    menu.append(el('div', { class: 'sort-menu-section', text: 'Sort by' }));
    const options = $$('#sort-field option');
    for (const option of options) {
      const field = option.value;
      menu.append(sortPopoverRow({
        label: option.textContent,
        role: 'menuitemradio',
        checked: sort.field === field,
        className: 'sort-subitem',
        onclick: () => chooseSort(field, null),
      }));
    }
    menu.append(el('div', { class: 'sort-menu-section', text: 'Order' }));
    const labels = SORT_DIR_LABELS[sort.field] || SORT_DIR_LABELS.due;
    for (const dir of ['asc', 'desc']) {
      menu.append(sortPopoverRow({
        label: labels[dir],
        role: 'menuitemradio',
        checked: sort.dir === dir,
        className: 'sort-subitem',
        onclick: () => chooseSort(null, dir),
      }));
    }
  };

  build();
  document.body.append(menu);
  menu.anchor = anchor;
  sortPopoverEl = menu;
  anchor.setAttribute('aria-expanded', 'true');

  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  let left = Math.min(rect.right - width, window.innerWidth - width - 8);
  left = Math.max(8, left);
  let top = rect.bottom + 8;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  const onPointerDown = (event) => {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) closeSortPopover();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeSortPopover(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...menu.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
    items[(next + items.length) % items.length].focus();
  };
  const onClose = () => closeSortPopover();
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onClose, true);
  window.addEventListener('resize', onClose);
  sortPopoverClose = () => {
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onClose, true);
    window.removeEventListener('resize', onClose);
  };
  focusFirst();
}

function syncCompletedFilter() {
  const view = state.view;
  const show = typeof view === 'number' && !state.search;
  const filter = $('#sort-completed');
  const sortBar = $('#sort-bar');
  if (!filter) return;
  filter.hidden = !show;
  const actions = filter.closest('.sort-actions');
  if (actions) actions.classList.toggle('no-completed', !show);
  const inline = $('#completed-retention-inline');
  if (!show) {
    if (sortBar) sortBar.classList.remove('showing-completed');
    if (inline) inline.hidden = true;
    return;
  }
  const listItems = state.reminders.filter((reminder) => reminder.list_id === view);
  const openCount = listItems.filter((reminder) => !reminder.completed).length;
  const completedCount = listItems.filter((reminder) => reminder.completed).length;
  if (state.showCompleted && completedCount === 0) {
    state.showCompleted = false;
  }
  const alternateCount = state.showCompleted ? openCount : completedCount;
  const noun = alternateCount === 1 ? 'item' : 'items';
  filter.disabled = !state.showCompleted && completedCount === 0;
  filter.setAttribute('aria-pressed', state.showCompleted ? 'true' : 'false');
  if (state.showCompleted) {
    filter.setAttribute('aria-label', `Show ${openCount} open ${noun}`);
    filter.title = `Show ${openCount} open ${noun}`;
  } else if (completedCount) {
    filter.setAttribute('aria-label', `Show ${completedCount} completed ${noun}`);
    filter.title = `Show ${completedCount} completed ${noun}`;
  } else {
    filter.setAttribute('aria-label', 'No completed items');
    filter.title = 'No completed items';
  }
  const icon = $('#sort-completed-icon');
  if (icon) icon.setAttribute('href', state.showCompleted ? '#i-list' : '#i-check');
  if (sortBar) sortBar.classList.toggle('showing-completed', state.showCompleted);
  if (inline && !state.showCompleted) inline.hidden = true;
  $('#sort-completed-count').textContent = alternateCount > 99 ? '99+' : String(alternateCount);
}

function renderMain() {
  closeSortPopover();
  resetCardBatch();
  const view = state.view;
  const content = $('#content');
  content.replaceChildren();
  $('#view-menu').hidden = true;
  const sortBar = $('#sort-bar');
  // Relevance-ranked search owns the order, so the Sort/Order bar steps aside.
  sortBar.hidden = view === 'home' || Boolean(state.search);
  syncToolbarLayout();
  syncSortFieldOptions(view);
  if (!sortBar.hidden) {
    const sort = effectiveSort(view);
    $('#sort-field').value = sort.field;
    $('#sort-dir').value = sort.dir;
    syncSortDirLabels($('#sort-field'), $('#sort-dir'));
  }

  // "Show completed" lives in the sort bar for individual lists (the only
  // views that have completed items to reveal). It stays visible on every
  // list page so the bar keeps its shape, and is disabled — not hidden — when
  // the list has nothing completed. Hidden during search and on Home.
  const isList = typeof view === 'number';
  syncCompletedFilter();
  syncSortToolbar(view);

  if (state.search) {
    renderSearchResults(content);
    syncNoteExpanders();
    return;
  }

  if (view === 'home') {
    document.title = 'Workspace';
    syncNoteExpanders();
    return;
  }

  if (view === 'notes' || String(view).startsWith('notes-folder-')) {
    renderNotesView(content, view);
    syncNoteExpanders();
    return;
  }
  if (view === 'docs' || String(view).startsWith('docs-folder-')) {
    renderDocsView(content, view);
    return;
  }

  let title = 'Today';
  let list = null;
  if (view === 'all') title = 'All';
  else if (view === 'scheduled') title = 'Scheduled';
  else if (view === 'flagged') title = 'Flagged';
  else if (view === 'inprogress') title = 'In progress';
  else if (view === 'completed') title = 'Completed';
  else if (typeof view === 'number') {
    list = listById(view);
    title = list ? list.name : 'All';
  }

  const items = viewItems();
  const showingCompleted = isList && state.showCompleted;
  const completed = showingCompleted ? completedInList(view) : [];
  const visibleItems = showingCompleted ? completed : items;

  $('#view-title').textContent = title;
  setPulseText($('#view-count'), visibleItems.length ? String(visibleItems.length) : '');
  if (typeof view === 'number') {
    $('#view-menu').hidden = false;
    $('#view-menu').onclick = () => openListSheet(list);
  }
  document.title = `Workspace — ${title}`;

  if (showingCompleted) {
    const retention = listRetention(list);
    const label = retentionLabel(retention);
    const inline = $('#completed-retention-inline');
    const inlineText = $('#completed-retention-inline-text');
    const change = $('#completed-retention-change');
    if (inline) {
      inline.hidden = false;
      inline.title = retention === 'forever'
        ? 'Completed items are kept indefinitely'
        : `Completed items are kept for ${label}`;
    }
    if (inlineText) inlineText.textContent = `Kept ${label}`;
    if (change) {
      change.setAttribute('aria-label', `Change completed retention for ${list ? list.name : 'this folder'}`);
      change.onclick = () => openListSheet(list);
    }
    const group = el('div', { class: 'reminder-group' });
    for (const reminder of completed) group.append(reminderRow(reminder));
    content.append(el('div', { class: 'completed-section' }, [group]));
  } else if (!items.length) {
    content.append(emptyState(view));
    if (state.search) return;
  } else if (view === 'scheduled') {
    renderScheduled(content, items);
  } else if (view === 'today') {
    renderToday(content, items);
  } else {
    if (view === 'completed') {
      content.append(el('p', {
        class: 'completed-retention generic',
        text: 'Completed retention is set per folder. Open a folder to change it.',
      }));
    }
    const group = el('div', { class: 'reminder-group' });
    for (const reminder of items) {
      group.append(reminderRow(reminder, { reschedule: view === 'flagged' && isOverdue(reminder) }));
    }
    content.append(group);
  }

  syncNoteExpanders();
}

function notesForView(view) {
  const folderId = viewFolderId(view);
  return folderId ? state.notes.filter((note) => note.folder_id === folderId) : state.notes;
}

function docsForView(view) {
  const folderId = viewFolderId(view);
  return folderId ? state.docs.filter((doc) => doc.folder_id === folderId) : state.docs;
}

const CARD_BATCH_SIZE = 50;
let cardBatch = null;
let cardBatchObserver = null;

function resetCardBatch() {
  if (cardBatchObserver) cardBatchObserver.disconnect();
  cardBatchObserver = null;
  cardBatch = null;
}

function setCardBatchStatus(batch, state) {
  batch.status.replaceChildren();
  if (state === 'loading') {
    batch.status.append(
      el('span', { class: 'card-batch-spinner', 'aria-hidden': 'true' }),
      el('span', { text: 'Loading more items…' }),
    );
    return;
  }
  if (state === 'error') {
    batch.status.append(
      el('span', { text: 'Could not load more items.' }),
      el('button', {
        type: 'button',
        class: 'text-btn strong',
        text: 'Retry',
        onclick: () => { if (cardBatch) cardBatch.error = false; loadCardBatch(); },
      }),
    );
    return;
  }
  if (state === 'end' && batch.items.length > CARD_BATCH_SIZE) {
    batch.status.append(el('span', { text: `All ${batch.items.length} items shown` }));
  }
}

function loadCardBatch() {
  const batch = cardBatch;
  if (!batch || batch.loading || batch.error || batch.shown >= batch.items.length) return;
  batch.loading = true;
  setCardBatchStatus(batch, 'loading');
  requestAnimationFrame(() => {
    if (cardBatch !== batch) return;
    try {
      const end = Math.min(batch.shown + CARD_BATCH_SIZE, batch.items.length);
      const fragment = document.createDocumentFragment();
      for (let index = batch.shown; index < end; index += 1) {
        fragment.append(batch.renderRow(batch.items[index]));
      }
      batch.group.append(fragment);
      if (batch.kind === 'notes') syncNoteExpanders();
      batch.shown = end;
      batch.loading = false;
      if (batch.shown >= batch.items.length) {
        batch.ended = true;
        setCardBatchStatus(batch, 'end');
        if (cardBatchObserver) cardBatchObserver.disconnect();
        return;
      }
      setCardBatchStatus(batch, 'ready');
      const top = batch.status.getBoundingClientRect().top;
      if (top <= window.innerHeight + 240) loadCardBatch();
    } catch (err) {
      batch.loading = false;
      batch.error = true;
      setCardBatchStatus(batch, 'error');
    }
  });
}

function startCardBatch({ kind, key, items, content, renderRow }) {
  resetCardBatch();
  const group = el('div', { class: 'reminder-group' });
  const status = el('div', {
    class: 'card-batch-status',
    role: 'status',
    'aria-live': 'polite',
  });
  content.append(group, status);
  cardBatch = {
    kind,
    key,
    items,
    group,
    status,
    renderRow,
    shown: 0,
    loading: false,
    error: false,
    ended: false,
  };
  cardBatchObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) loadCardBatch();
  }, { rootMargin: '240px 0px' });
  cardBatchObserver.observe(status);
  loadCardBatch();
}

function renderNotesView(content, view) {
  const folderId = viewFolderId(view);
  const folder = folderId ? listById(folderId) : null;
  const title = folder ? folder.name : 'All';
  $('#view-title').textContent = title;
  document.title = `Workspace — ${title}`;
  const manual = Boolean(folder && folder.manual_order);
  const notes = manual
    ? sortManual(notesForView(view))
    : sortNotes(notesForView(view), effectiveSort(view));
  setPulseText($('#view-count'), notes.length ? String(notes.length) : '');
  if (folder) {
    $('#view-menu').hidden = false;
    $('#view-menu').onclick = () => openListSheet(folder);
  }
  if (!notes.length) {
    content.append(el('div', { class: 'empty' }, [
      el('span', { html: ICON('note') }),
      el('h3', { class: 'empty-heading', text: 'No notes yet' }),
      el('p', { text: 'Notes live in folders and can carry file attachments.' }),
    ]));
    return;
  }
  if (manual) {
    const group = el('div', { class: 'reminder-group' });
    for (const note of notes) group.append(noteRow(note, { showFolder: !folder }));
    content.append(group);
    return;
  }
  startCardBatch({
    kind: 'notes',
    key: `${view}|${effectiveSort(view).field}|${effectiveSort(view).dir}`,
    items: notes,
    content,
    renderRow: (note) => noteRow(note, { showFolder: !folder }),
  });
}

function renderDocsView(content, view) {
  const folderId = viewFolderId(view);
  const folder = folderId ? listById(folderId) : null;
  const title = folder ? folder.name : 'All';
  $('#view-title').textContent = title;
  document.title = `Workspace — ${title}`;
  const manual = Boolean(folder && folder.manual_order);
  const docs = manual
    ? sortManual(docsForView(view))
    : sortDocs(docsForView(view), effectiveSort(view));
  setPulseText($('#view-count'), docs.length ? String(docs.length) : '');
  if (folder) {
    $('#view-menu').hidden = false;
    $('#view-menu').onclick = () => openListSheet(folder);
  }
  if (!docs.length) {
    content.append(el('div', { class: 'empty' }, [
      el('span', { html: ICON('file') }),
      el('h3', { class: 'empty-heading', text: 'No files yet' }),
      el('p', { class: 'docs-format-list', text: docsFormatMessage() }),
      el('p', { class: 'notify-hint', text: 'New images and PDFs may be stored as smaller optimized copies; downloads return the optimized bytes. Text files are compressed losslessly. HEIC/HEIF photos are converted to JPG. Change this in Settings → Uploads.' }),
    ]));
    return;
  }
  if (manual) {
    const group = el('div', { class: 'reminder-group' });
    for (const doc of docs) group.append(docRow(doc, { showFolder: !folder }));
    content.append(group);
    return;
  }
  startCardBatch({
    kind: 'docs',
    key: `${view}|${effectiveSort(view).field}|${effectiveSort(view).dir}`,
    items: docs,
    content,
    renderRow: (doc) => docRow(doc, { showFolder: !folder }),
  });
}


function htmlToPlainText(html) {
  const doc = new DOMParser().parseFromString(`<div>${String(html || '')}</div>`, 'text/html');
  doc.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
  doc.querySelectorAll('table').forEach((table) => {
    const rows = [];
    for (const row of Array.from(table.rows)) {
      rows.push(Array.from(row.cells).map((cell) => (
        (cell.textContent || '').replace(/\s+/g, ' ').trim()
      )).join('\t'));
    }
    table.replaceWith(doc.createTextNode('\n' + rows.join('\n') + '\n'));
  });
  doc.querySelectorAll('div,p,h1,h2,h3,li,blockquote').forEach((node) => node.append('\n'));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

async function copyPlainText(value) {
  const text = String(value == null ? '' : value);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function copyRichItem(title, plainBody, htmlBody) {
  const plain = [title, String(plainBody || '').trim()].filter(Boolean).join('\n\n');
  const html = `<h1>${escapeHtml(title)}</h1>`
    + (htmlBody ? `<p><br></p>${htmlBody}` : '');
  try {
    if (htmlBody && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([plain], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
    } else {
      await navigator.clipboard.writeText(plain);
    }
    toast('Copied');
  } catch {
    try {
      await navigator.clipboard.writeText(plain);
      toast('Copied');
    } catch {
      toast('Copy failed');
    }
  }
}

const WS_LINK_TOKEN = /\[\[ws:(reminder|note|doc):(\d+)\]\]/g;
const WS_LINK_TYPES = { reminder: 'Reminder', note: 'Note', doc: 'File' };

function wsLinkTarget(type, id) {
  const numeric = Number(id);
  if (!numeric) return null;
  if (type === 'reminder') return state.reminders.find((item) => item.id === numeric) || null;
  if (type === 'note') return noteById(numeric);
  if (type === 'doc') return docById(numeric);
  return null;
}

function wsLinkTitle(type, id) {
  const target = wsLinkTarget(type, id);
  if (target) return type === 'doc' ? target.name : target.title;
  return `Unavailable ${(WS_LINK_TYPES[type] || 'item').toLowerCase()}`;
}

function wsLinkToken(type, id) {
  return `[[ws:${type}:${Number(id)}]]`;
}

function inlinePlainText(value) {
  return String(value || '').replace(WS_LINK_TOKEN, (match, type, id) => wsLinkTitle(type, id));
}

function wsLinkAnchor(type, id) {
  const valid = /^(reminder|note|doc)$/.test(type) && Number(id) > 0;
  const available = Boolean(wsLinkTarget(type, id));
  return el('a', {
    class: 'ws-inline-link',
    href: '#',
    contenteditable: 'false',
    'data-ws-link': `${type}:${id}`,
    'aria-disabled': available ? null : 'true',
    title: available ? (type === 'doc' ? 'Open file folder' : 'Open folder') : 'This linked item is unavailable',
  }, wsLinkTitle(type, id));
}

function inlineTokensHtml(value) {
  const text = String(value || '');
  let html = '';
  let last = 0;
  for (const match of text.matchAll(WS_LINK_TOKEN)) {
    html += escapeHtml(text.slice(last, match.index));
    const anchor = wsLinkAnchor(match[1], match[2]).outerHTML;
    html += anchor;
    last = match.index + match[0].length;
  }
  html += escapeHtml(text.slice(last));
  return html.replace(/\n/g, '<br>');
}

function markInlineTokens(text) {
  const source = String(text || '');
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const match of source.matchAll(WS_LINK_TOKEN)) {
    if (match.index > last) frag.append(document.createTextNode(source.slice(last, match.index)));
    frag.append(wsLinkAnchor(match[1], match[2]));
    last = match.index + match[0].length;
  }
  if (last < source.length) frag.append(document.createTextNode(source.slice(last)));
  return frag;
}

function setInlineField(node, value) {
  if (!node) return;
  node.replaceChildren(markInlineTokens(value));
  const last = node.lastElementChild || node.lastChild;
  if (last && last.nodeType === Node.ELEMENT_NODE && last.matches('a.ws-inline-link')) {
    node.append(document.createTextNode('\u00A0\u200B'));
  }
}

function inlineFieldValue(node) {
  if (!node) return '';
  const BLOCK = /^(P|DIV|H[1-6]|BLOCKQUOTE|LI|FIGCAPTION|PRE)$/;
  const isBlock = (current) => current && current.nodeType === Node.ELEMENT_NODE
    && BLOCK.test(current.tagName);
  let out = '';
  const ensureBreak = () => {
    if (out && !out.endsWith('\n')) out += '\n';
  };
  const walk = (current) => {
    if (current.nodeType === Node.TEXT_NODE) {
      out += current.nodeValue || '';
      return;
    }
    if (current.nodeType !== Node.ELEMENT_NODE) return;
    if (current.tagName === 'BR') { out += '\n'; return; }
    const link = current.getAttribute && current.getAttribute('data-ws-link');
    if (current.tagName === 'A' && /^(reminder|note|doc):\d+$/.test(link || '')) {
      out += wsLinkToken(link.split(':')[0], link.split(':')[1]);
      return;
    }
    if (current.tagName === 'TABLE') {
      ensureBreak();
      for (const row of Array.from(current.rows || [])) {
        Array.from(row.cells || []).forEach((cell, index) => {
          if (index) out += '\t';
          for (const child of Array.from(cell.childNodes)) walk(child);
        });
        out += '\n';
      }
      return;
    }
    let sawBlock = false;
    for (const child of Array.from(current.childNodes)) {
      const block = isBlock(child);
      if (block || sawBlock) ensureBreak();
      walk(child);
      if (block) sawBlock = true;
    }
  };
  walk(node);
  return out.replace(/\u200B/g, '').replace(/\n$/, '');
}

function noteMarkdownHtml(value) {
  if (window.WorkspaceRichText) return window.WorkspaceRichText.renderMarkdown(value);
  let html = escapeHtml(String(value || ''));
  html = html.replace(/^(#{1,3})[ \t]+(.+)$/gm, (match, hashes, text) => (
    `<span class="note-md-heading note-md-h${hashes.length}">${text}</span>`
  ));
  html = html.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
    (match, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  return html.replace(/\n/g, '<br>');
}

function noteMarkdownEditorHtml(value) {
  const doc = new DOMParser().parseFromString(`<div>${noteMarkdownHtml(value)}</div>`, 'text/html');
  for (const wrap of Array.from(doc.querySelectorAll('.note-table-scroll'))) {
    const table = wrap.querySelector('table');
    if (table) wrap.replaceWith(table);
    else wrap.remove();
  }
  return doc.body.firstElementChild ? doc.body.firstElementChild.innerHTML : '';
}

function notePreText(node) {
  const clone = node.cloneNode(true);
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return clone.textContent || '';
}

// A body written as HTML carries newlines between its block tags. Those are
// formatting, not line breaks: turning each one into <br> put a blank line
// between every list item and above every heading. Only a newline inside a
// text node with real content is a soft break; whitespace between inline
// content stays a single space.
const NOTE_BLOCK_ELEMENTS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI',
  'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH',
]);

function noteElementIsBlock(tag) {
  return NOTE_BLOCK_ELEMENTS.has(tag);
}

function noteSibling(node, direction) {
  let sibling = direction < 0 ? node.previousSibling : node.nextSibling;
  while (sibling && sibling.nodeType === Node.COMMENT_NODE) {
    sibling = direction < 0 ? sibling.previousSibling : sibling.nextSibling;
  }
  return sibling;
}

function noteInlineParent(node) {
  const parent = node.parentNode;
  return Boolean(parent && parent.nodeType === Node.ELEMENT_NODE
    && parent.tagName !== 'BR' && !noteElementIsBlock(parent.tagName));
}

function noteInlineNeighbour(sibling) {
  if (!sibling) return false;
  if (sibling.nodeType === Node.TEXT_NODE) return Boolean((sibling.nodeValue || '').trim());
  if (sibling.nodeType === Node.ELEMENT_NODE) {
    return sibling.tagName !== 'BR' && !noteElementIsBlock(sibling.tagName);
  }
  return false;
}

function noteLineBoundary(sibling) {
  if (!sibling || sibling.nodeType !== Node.ELEMENT_NODE) return false;
  return sibling.tagName === 'BR' || noteElementIsBlock(sibling.tagName);
}

function noteTextNodeHtml(node) {
  const raw = node.nodeValue || '';
  if (!raw) return '';
  const prev = noteSibling(node, -1);
  const next = noteSibling(node, 1);
  if (!raw.trim()) {
    if (noteLineBoundary(prev) || noteLineBoundary(next)) return '';
    if (!prev && !next) return noteInlineParent(node) ? ' ' : '';
    return ' ';
  }
  let text = raw;
  const leading = text.match(/^\s*/)[0];
  if (leading.includes('\n')) {
    text = text.slice(leading.length);
    if (noteInlineNeighbour(prev) || (!prev && noteInlineParent(node))) text = ' ' + text;
  }
  const trailing = text.match(/\s*$/)[0];
  if (trailing.includes('\n')) {
    text = text.slice(0, text.length - trailing.length);
    if (noteInlineNeighbour(next) || (!next && noteInlineParent(node))) text += ' ';
  }
  return escapeHtml(text).replace(/\n/g, '<br>');
}

function noteTableAlignment(node) {
  const candidate = String(
    node.getAttribute('data-align') || node.getAttribute('align') || ''
  ).toLowerCase();
  if (candidate === 'left' || candidate === 'center' || candidate === 'right') return candidate;
  const cls = node.getAttribute('class') || '';
  const match = /(?:^|\s)note-table-align-(left|center|right)(?:\s|$)/.exec(cls);
  return match ? match[1] : '';
}

function noteTableCellSpan(node, name) {
  const raw = Number(node.getAttribute(name));
  return Number.isInteger(raw) && raw > 1 && raw <= 1000 ? raw : 0;
}

function noteTableMarkup(table, walk, wrap = true) {
  const rowsHtml = [];
  const renderRow = (tr) => {
    const cells = [];
    for (const cell of Array.from(tr.children)) {
      const tag = cell.tagName;
      if (tag !== 'TD' && tag !== 'TH') continue;
      const align = noteTableAlignment(cell);
      const attrs = [];
      if (tag === 'TH') attrs.push(' scope="col"');
      if (align) attrs.push(` class="note-table-align-${align}"`);
      const colspan = noteTableCellSpan(cell, 'colspan');
      const rowspan = noteTableCellSpan(cell, 'rowspan');
      if (colspan) attrs.push(` colspan="${colspan}"`);
      if (rowspan) attrs.push(` rowspan="${rowspan}"`);
      let content = Array.from(cell.childNodes).map((child) => walk(child, true)).join('');
      content = content.replace(/(?:<br>\s*)+$/, '');
      cells.push(`<${tag.toLowerCase()}${attrs.join('')}>${content || '<br>'}</${tag.toLowerCase()}>`);
    }
    if (cells.length) rowsHtml.push(`<tr>${cells.join('')}</tr>`);
  };
  for (const child of Array.from(table.children)) {
    if (child.tagName === 'TR') {
      renderRow(child);
    } else if (child.tagName === 'THEAD' || child.tagName === 'TBODY' || child.tagName === 'TFOOT') {
      const before = rowsHtml.length;
      const sectionRows = [];
      for (const tr of Array.from(child.children)) {
        if (tr.tagName !== 'TR') continue;
        const marker = rowsHtml.length;
        renderRow(tr);
        if (rowsHtml.length > marker) sectionRows.push(rowsHtml.pop());
      }
      if (sectionRows.length) {
        rowsHtml.splice(before, 0, `<${child.tagName.toLowerCase()}>${sectionRows.join('')}</${child.tagName.toLowerCase()}>`);
      }
    }
  }
  if (!rowsHtml.length) return '';
  const widths = tableStoredWidths(table);
  const fixed = widths.length > 0;
  const colgroup = fixed
    ? `<colgroup>${widths.map((width) => `<col style="width: ${width}px">`).join('')}</colgroup>`
    : '';
  const html = `<table class="note-table${fixed ? ' note-table-fixed' : ''}">${colgroup}${rowsHtml.join('')}</table>`;
  return wrap
    ? `<div class="note-table-scroll${fixed ? ' note-table-scroll-fixed' : ''}" role="region" aria-label="Table" tabindex="0">${html}</div>`
    : html;
}

function safeNoteHtml(value, preview = false) {
  const doc = new DOMParser().parseFromString(`<div>${String(value || '')}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const walk = (node, inCell = false) => {
    if (node.nodeType === Node.TEXT_NODE) return noteTextNodeHtml(node);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName;
    if (node.classList.contains('col-resize-handle')) return '';
    if (tag === 'TABLE') {
      return inCell ? '' : noteTableMarkup(node, walk, true);
    }
    if (tag === 'DIV' && !inCell && node.classList.contains('note-table-scroll')) {
      const nested = node.querySelector(':scope > table');
      return nested ? noteTableMarkup(nested, walk, true) : '';
    }
    if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT' || tag === 'TR' || tag === 'TD' || tag === 'TH') {
      return '';
    }
    if (tag === 'PRE') {
      const plain = escapeHtml(notePreText(node)).replace(/\n/g, '<br>');
      return preview ? plain : `<pre>${plain}</pre>`;
    }
    const inner = Array.from(node.childNodes).map((child) => walk(child, inCell)).join('');
    if (tag === 'BR') return '<br>';
    if (tag === 'B' || tag === 'STRONG') return `<strong>${inner}</strong>`;
    if (tag === 'I' || tag === 'EM') return `<em>${inner}</em>`;
    if (tag === 'U') return `<u>${inner}</u>`;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') return `<s>${inner}</s>`;
    if (tag === 'HR') return inCell ? '' : (preview ? '<br>' : '<hr>');
    if (tag === 'A') {
      const link = node.getAttribute('data-ws-link') || '';
      if (/^(reminder|note|doc):\d+$/.test(link)) {
        return `<a href="#" class="ws-inline-link" data-ws-link="${link}" contenteditable="false">${inner}</a>`;
      }
      const href = node.getAttribute('href') || '';
      if (!/^(https?:\/\/|mailto:)/i.test(href)) return inner;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    }
    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      if (inCell) return `<strong>${inner}</strong>`;
      return preview
        ? `<span class="note-md-heading note-md-h${tag[1]}">${inner}</span>`
        : `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
    }
    if (tag === 'CODE') return `<code>${inner}</code>`;
    if (tag === 'BLOCKQUOTE') return inCell ? inner : `<blockquote>${inner}</blockquote>`;
    if (tag === 'P' || tag === 'DIV') {
      if (inCell) return inner ? `${inner}<br>` : '';
      if (!preview) return `<p>${inner}</p>`;
      const block = inner.replace(/(?:<br>\s*)+$/, '');
      return block ? `${block}<br>` : '<br>';
    }
    if (tag === 'UL' || tag === 'OL') {
      return inCell ? inner : `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
    }
    if (tag === 'LI') return inCell ? `${inner}<br>` : `<li>${inner}</li>`;
    if (tag === 'SPAN') return `<span>${inner}</span>`;
    return inner;
  };
  return Array.from(root.childNodes).map((node) => walk(node, false)).join('')
    .replace(/(?:\s*<br>){3,}/g, '<br><br>')
    .replace(/^(?:\s*<br>)+/, '')
    .replace(/(?:\s*<br>)+$/, '');
}

function normalizeNoteHtml(value) {
  const doc = new DOMParser().parseFromString(`<div>${String(value || '')}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const walk = (node, inCell = false) => {
    if (node.nodeType === Node.TEXT_NODE) return noteTextNodeHtml(node);
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName;
    if (node.classList.contains('col-resize-handle')) return '';
    if (tag === 'TABLE') {
      return inCell ? '' : noteTableMarkup(node, walk, false);
    }
    if (tag === 'DIV' && !inCell && node.classList.contains('note-table-scroll')) {
      const nested = node.querySelector(':scope > table');
      return nested ? noteTableMarkup(nested, walk, false) : '';
    }
    if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT' || tag === 'TR' || tag === 'TD' || tag === 'TH') {
      return '';
    }
    if (tag === 'PRE') return `<pre>${escapeHtml(notePreText(node))}</pre>`;
    const inner = Array.from(node.childNodes).map((child) => walk(child, inCell)).join('');
    if (tag === 'BR') return '<br>';
    if (tag === 'B' || tag === 'STRONG') return `<strong>${inner}</strong>`;
    if (tag === 'I' || tag === 'EM') return `<em>${inner}</em>`;
    if (tag === 'U') return `<u>${inner}</u>`;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') return `<s>${inner}</s>`;
    if (tag === 'A') {
      const link = node.getAttribute('data-ws-link') || '';
      if (/^(reminder|note|doc):\d+$/.test(link)) {
        return `<a href="#" class="ws-inline-link" data-ws-link="${link}" contenteditable="false">${inner}</a>`;
      }
      const href = node.getAttribute('href') || '';
      if (!/^(https?:\/\/|mailto:)/i.test(href)) return inner;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    }
    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      if (inCell) return `<strong>${inner}</strong>`;
      return `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
    }
    if (tag === 'CODE') return `<code>${inner}</code>`;
    if (tag === 'BLOCKQUOTE') return inCell ? inner : `<blockquote>${inner}</blockquote>`;
    if (tag === 'P' || tag === 'DIV') {
      if (inCell) return inner ? `${inner}<br>` : '';
      return `<p>${inner}</p>`;
    }
    if (tag === 'UL' || tag === 'OL') {
      return inCell ? inner : `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
    }
    if (tag === 'LI') return inCell ? `${inner}<br>` : `<li>${inner}</li>`;
    if (tag === 'SPAN') return `<span>${inner}</span>`;
    return inner;
  };
  return Array.from(root.childNodes).map((node) => walk(node, false)).join('')
    .replace(/\u200B/g, '')
    .replace(/(?:\s*<br>){3,}/g, '<br><br>')
    .replace(/^(?:\s*<br>)+/, '')
    .replace(/(?:\s*<br>)+$/, '');
}

function itemNumberNode(itemNumber) {
  const number = Number(itemNumber);
  return el('span', {
    class: 'meta-id',
    text: `#${number}`,
    'aria-label': `Item number ${number}`,
  });
}

function decorateCodeBlocks(root) {
  for (const pre of Array.from(root.querySelectorAll('pre'))) {
    const wrap = el('div', { class: 'code-block' });
    pre.replaceWith(wrap);
    wrap.append(pre);
    const raw = notePreText(pre);
    const button = el('button', {
      type: 'button',
      class: 'code-copy',
      title: 'Copy code',
      'aria-label': 'Copy code block',
      html: ICON('copy', 'ic'),
    });
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      if (!(await copyPlainText(raw))) {
        toast('Copy failed');
        return;
      }
      button.innerHTML = ICON('check', 'ic');
      button.classList.add('copied');
      clearTimeout(button._copyReset);
      button._copyReset = setTimeout(() => {
        button.innerHTML = ICON('copy', 'ic');
        button.classList.remove('copied');
      }, 2000);
    });
    wrap.append(button);
  }
}

function noteRow(note, options = {}) {
  const folder = listById(note.folder_id);
  const attachments = attachmentsFor('note', note.id);
  const noteNumber = note.item_number != null ? note.item_number : note.id;
  const body = el('div', { class: 'reminder-body' }, [
    el('div', { class: 'reminder-title', text: note.title }),
    el('div', { class: 'reminder-meta' }, [
      options.showFolder && folder
        ? el('span', { class: 'meta-list', style: { '--c': colorVar(folder.color) } }, [
          el('span', { class: 'meta-dot' }),
          el('span', { text: folder.name }),
        ])
        : null,
      attachments.length
        ? el('span', { class: 'meta-files', text: `${attachments.length} file${attachments.length === 1 ? '' : 's'}` })
        : null,
      formatAddedDate(note.created_at)
        ? el('span', { class: 'meta-tail' }, [
          el('span', {
            class: 'meta-added',
            text: `Added ${formatAddedDate(note.created_at)}`,
            title: formatRecordDate(note.created_at),
          }),
          itemNumberNode(noteNumber),
        ])
        : itemNumberNode(noteNumber),
    ]),
    note.body ? (() => {
      const full = el('div', {
        class: 'reminder-note-full',
        html: note.body_format === 'html' ? safeNoteHtml(note.body, false) : noteMarkdownHtml(note.body),
      });
      linkifyElement(full);
      if (note.body_format === 'html') decorateCodeBlocks(full);
      const preview = el('div', {
        class: 'reminder-note-preview',
        html: note.body_format === 'html' ? safeNoteHtml(note.body, true) : noteMarkdownHtml(note.body),
      });
      stripLinks(preview);
      return el('div', { class: 'reminder-notes' }, [preview, full]);
    })() : null,
  ]);
  const extras = attachmentExtras(attachments);
  if (extras) body.append(extras);
  const copy = el('button', {
    type: 'button',
    class: 'row-copy',
    title: 'Copy note',
    'aria-label': `Copy ${note.title}`,
    html: ICON('copy', 'ic'),
    onclick: async (event) => {
      event.stopPropagation();
      const htmlBody = note.body_format === 'html'
        ? safeNoteHtml(note.body, false)
        : noteMarkdownHtml(note.body);
      await copyRichItem(note.title, htmlToPlainText(htmlBody), htmlBody);
    },
  });
  const edit = el('button', {
    type: 'button',
    class: 'row-edit',
    title: 'Edit note',
    'aria-label': `Edit ${note.title}`,
    html: ICON('pencil', 'ic'),
    onclick: (event) => { event.stopPropagation(); openNoteEditor(note.id); },
  });
  const remove = el('button', {
    type: 'button',
    class: 'row-delete',
    'aria-label': `Delete ${note.title}`,
    html: ICON('x', 'ic'),
    onclick: (event) => { event.stopPropagation(); handleNoteDelete(note, event.currentTarget); },
  });
  const move = itemMoveControl({
    type: 'note', id: note.id, folderId: note.folder_id, tenant: 'notes', label: note.title,
  });
  const highlight = highlightButton('note', note, note.title);
  const row = swipeRow({
    class: 'note-row' + highlightRowClass(note),
    color: folder ? colorVar(folder.color) : colorVar('gray'),
    data: { 'data-note-id': note.id, 'data-reminder-id': 'note-' + note.id },
    label: note.title,
    actions: cardActionBar([copy, edit, move, highlight, remove]),
    onDelete: (button) => handleNoteDelete(note, button),
    onClick: (event) => {
      const row = event.currentTarget;
      if (event.target.closest('a, button, input, textarea, select')) return;
      if (state.selection.active) {
        toggleSelection('notes', note.id);
        return;
      }
      if (Date.now() - lastSwipeEnd < 400) return;
      if (row.classList.contains('swipe-open')) {
        resetSwipe(row);
        return;
      }
      // Outside Title Only, only the header (title/meta) toggles the note;
      // body clicks are for reading and selecting text. A closed Title Only
      // card has no body to protect, so a clean tap anywhere on the card
      // expands it. Buttons, links and form controls are handled above.
      if (!cardTapTogglesNote(event, row)) return;
      if (!headerTapAllowed(event, row)) return;
      toggleNoteForRow(row);
    },
    content: [body],
  });
  row.append(el('span', { class: 'selection-check', 'aria-hidden': 'true', html: ICON('check', 'ic') }));
  attachManualOrderControls(row, 'note', note.id, note.title);
  return row;
}

function docRow(doc, options = {}) {
  const folder = listById(doc.folder_id);
  const body = el('div', { class: 'doc-body' }, [
    el('div', { class: 'doc-main' }, [
      el('div', { class: 'reminder-title', text: doc.name }),
      options.showFolder && folder ? el('div', { class: 'doc-folder meta-list', style: { '--c': colorVar(folder.color) } }, [
        el('span', { class: 'meta-dot' }),
        el('span', { text: folder.name }),
      ]) : null,
      doc.description
        ? (() => {
          const description = el('div', {
            class: 'doc-description',
            html: inlineTokensHtml(doc.description),
            title: doc.description,
          });
          linkifyElement(description);
          return description;
        })()
        : null,
      formatAddedDate(doc.created_at)
        ? el('div', { class: 'doc-added meta-tail' }, [
          el('span', {
            text: `Added ${formatAddedDate(doc.created_at)}`,
            title: formatRecordDate(doc.created_at),
          }),
          itemNumberNode(doc.item_number != null ? doc.item_number : doc.id),
        ])
        : itemNumberNode(doc.item_number != null ? doc.item_number : doc.id),
    ]),
  ]);
  const storedSize = Number(doc.stored_size || doc.size || 0);
  const uploadSize = Number(doc.original_size || doc.size || 0);
  const side = el('div', { class: 'doc-side' }, [
    el('span', {
      class: 'doc-size',
      text: formatBytes(storedSize),
      title: storedSize !== uploadSize ? `Stored size · upload size ${formatBytes(uploadSize)}` : '',
    }),
    el('a', {
      class: 'doc-download',
      href: '/api/files/' + doc.id,
      download: doc.name,
      title: 'Download',
      'aria-label': `Download ${doc.name}`,
      html: ICON('download', 'ic'),
    }),
  ]);
  const edit = el('button', {
    type: 'button',
    class: 'row-edit',
    title: 'Edit file',
    'aria-label': `Edit ${doc.name}`,
    html: ICON('pencil', 'ic'),
    onclick: (event) => { event.stopPropagation(); openDocSheet(doc); },
  });
  const move = itemMoveControl({
    type: 'doc', id: doc.id, folderId: doc.folder_id, tenant: 'docs', label: doc.name,
  });
  const highlight = highlightButton('doc', doc, doc.name);
  const remove = el('button', {
    type: 'button',
    class: 'row-delete',
    'aria-label': `Delete ${doc.name}`,
    html: ICON('x', 'ic'),
    onclick: (event) => { event.stopPropagation(); handleDocDelete(doc, event.currentTarget); },
  });
  const row = swipeRow({
    class: 'doc-row' + highlightRowClass(doc),
    color: folder ? colorVar(folder.color) : colorVar('gray'),
    data: { 'data-doc-id': doc.id },
    label: doc.name,
    icon: docIconForName(doc.name),
    actions: cardActionBar([edit, move, highlight, remove]),
    onDelete: (button) => handleDocDelete(doc, button),
    onClick: (event) => {
      if (event.target.closest('a, button, input, textarea, select')) return;
      const row = event.currentTarget;
      if (state.selection.active) {
        toggleSelection('docs', doc.id);
        return;
      }
      if (Date.now() - lastSwipeEnd < 400 || Date.now() - lastDocDragEnd < 400) return;
      if (row.classList.contains('swipe-open')) {
        resetSwipe(row);
        return;
      }
      openDocSheet(doc);
    },
    content: [body, side],
  });
  row.append(el('span', { class: 'selection-check', 'aria-hidden': 'true', html: ICON('check', 'ic') }));
  const docDragEnd = () => { lastDocDragEnd = Date.now(); };
  const docIcon = row.querySelector('.doc-icon');
  if (docIcon) docIcon.title = 'Drag out to copy file';
  const docDownload = row.querySelector('.doc-download');
  if (docDownload) docDownload.title = 'Download · drag out to copy';
  makeFileDraggable(docIcon, doc, { onDragEnd: docDragEnd });
  makeFileDraggable(docDownload, doc, { onDragEnd: docDragEnd });
  attachManualOrderControls(row, 'doc', doc.id, doc.name);
  return row;
}

let fileDragSuppressClickUntil = 0;
let movePicker = null;

function initFileDragSuppression() {
  document.addEventListener('click', (event) => {
    if (performance.now() >= fileDragSuppressClickUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

function setFileDragData(event, file, element) {
  if (!event.dataTransfer || !file || !file.id) return;
  try {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(
      'DownloadURL',
      `${file.mime || 'application/octet-stream'}:${file.name || 'file'}:${location.origin}/api/files/${file.id}`,
    );
    event.dataTransfer.setData('text/plain', file.name || 'file');
    const rect = element.getBoundingClientRect();
    event.dataTransfer.setDragImage(
      element,
      Math.max(0, event.clientX - rect.left),
      Math.max(0, event.clientY - rect.top),
    );
  } catch { /* DownloadURL is a Chromium extension; click/download remain */ }
}

function makeFileDraggable(element, file, options = {}) {
  if (!element || !file || !file.id) return element;
  element._dragFile = file;
  if (options.onDragEnd) element._fileDragEnd = options.onDragEnd;
  if (element._fileDragBound) return element;
  if (!window.matchMedia('(pointer: fine)').matches) return element;
  element._fileDragBound = true;
  element.draggable = true;
  element.addEventListener('dragstart', (event) => {
    const current = element._dragFile;
    if (!current || !current.id) {
      event.preventDefault();
      return;
    }
    event.stopPropagation();
    setFileDragData(event, current, element);
  });
  element.addEventListener('dragend', () => {
    fileDragSuppressClickUntil = performance.now() + 400;
    if (element._fileDragEnd) element._fileDragEnd(element._dragFile);
  });
  return element;
}

function closeMovePicker({ focus = false } = {}) {
  if (!movePicker) return;
  const current = movePicker;
  movePicker = null;
  current.element.remove();
  current.anchor.setAttribute('aria-expanded', 'false');
  if (focus && current.anchor.isConnected) {
    try { current.anchor.focus({ preventScroll: true }); } catch { current.anchor.focus(); }
  }
}

function openMovePicker(anchor, item) {
  if (movePicker && movePicker.anchor === anchor) {
    closeMovePicker({ focus: true });
    return;
  }
  closeMovePicker();
  const folders = foldersFor(item.tenant);
  const pop = el('div', {
    id: 'move-picker',
    class: 'move-picker',
    role: 'dialog',
    'aria-label': 'Move to folder',
  });
  pop.append(el('div', { class: 'move-picker-title', text: 'Move to folder' }));
  let hasOther = false;
  for (const folder of folders) {
    const current = folder.id === item.folderId;
    if (!current) hasOther = true;
    const button = el('button', {
      type: 'button',
      class: 'move-picker-item',
      disabled: current,
      'aria-current': current ? 'true' : null,
    }, [
      el('span', { class: 'move-picker-dot', style: { '--c': colorVar(folder.color) } }),
      el('span', { class: 'move-picker-name', text: folder.name }),
      current ? el('span', { class: 'move-picker-check', html: ICON('check', 'ic') }) : null,
    ]);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      closeMovePicker();
      moveItemToFolder(item, folder);
    });
    pop.append(button);
  }
  if (!hasOther) pop.append(el('p', { class: 'move-picker-empty', text: 'No other folders' }));
  document.body.append(pop);
  anchor.setAttribute('aria-expanded', 'true');
  movePicker = { element: pop, anchor };
  const rect = anchor.getBoundingClientRect();
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const margin = 8;
  const left = Math.min(
    Math.max(margin, rect.right - width),
    window.innerWidth - width - margin,
  );
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 6);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  const first = pop.querySelector('.move-picker-item:not([disabled])');
  if (first) first.focus({ preventScroll: true });
}

function initMovePicker() {
  document.addEventListener('pointerdown', (event) => {
    if (!movePicker) return;
    if (movePicker.element.contains(event.target) || movePicker.anchor.contains(event.target)) return;
    closeMovePicker();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!movePicker || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeMovePicker({ focus: true });
  }, true);
  window.addEventListener('resize', () => closeMovePicker());
  window.addEventListener('scroll', (event) => {
    if (!movePicker) return;
    if (event.target instanceof Node && movePicker.element.contains(event.target)) return;
    closeMovePicker();
  }, true);
}

function itemMoveControl(item) {
  const control = el('span', {
    class: 'item-move-control',
    role: 'button',
    tabindex: '0',
    title: 'Move to folder',
    'aria-label': `Move ${item.label || 'item'} to another folder`,
    'aria-haspopup': 'dialog',
    'aria-expanded': 'false',
    html: ICON('move-folder', 'ic'),
  });
  control.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openMovePicker(control, item);
  });
  control.addEventListener('pointerdown', (event) => event.stopPropagation());
  control.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    openMovePicker(control, item);
  });
  return control;
}

const HIGHLIGHT_COLORS = ['red', 'orange', 'green', 'yellow', 'blue', 'purple'];
const HIGHLIGHT_LABELS = {
  red: 'Red', orange: 'Orange', green: 'Green', yellow: 'Yellow', blue: 'Blue', purple: 'Purple',
};

let highlightPicker = null;

function closeHighlightPicker({ focus = false } = {}) {
  if (!highlightPicker) return;
  const current = highlightPicker;
  highlightPicker = null;
  current.element.remove();
  current.anchor.setAttribute('aria-expanded', 'false');
  if (focus && current.anchor.isConnected) {
    try { current.anchor.focus({ preventScroll: true }); } catch { current.anchor.focus(); }
  }
}

function openHighlightPicker(anchor, { type, item, label }) {
  if (highlightPicker && highlightPicker.anchor === anchor) {
    closeHighlightPicker({ focus: true });
    return;
  }
  closeHighlightPicker();
  closeMovePicker();
  closeSortPopover();
  const pop = el('div', {
    id: 'highlight-picker',
    class: 'highlight-picker',
    role: 'dialog',
    'aria-label': 'Highlight color',
  });
  pop.append(el('div', { class: 'highlight-picker-title', text: 'Highlight' }));
  const swatches = el('div', { class: 'highlight-swatches' });
  for (const color of HIGHLIGHT_COLORS) {
    const selected = item.highlight === color;
    const button = el('button', {
      type: 'button',
      class: `highlight-swatch hl-${color}` + (selected ? ' selected' : ''),
      title: HIGHLIGHT_LABELS[color],
      'aria-label': `${HIGHLIGHT_LABELS[color]}${selected ? ' (selected)' : ''}`,
      'aria-pressed': selected ? 'true' : 'false',
    });
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      closeHighlightPicker();
      await setItemHighlight(type, item, color);
    });
    swatches.append(button);
  }
  const noneSelected = !item.highlight;
  const none = el('button', {
    type: 'button',
    class: 'highlight-swatch highlight-none' + (noneSelected ? ' selected' : ''),
    title: 'None',
    'aria-label': `No highlight${noneSelected ? ' (selected)' : ''}`,
    'aria-pressed': noneSelected ? 'true' : 'false',
  });
  none.addEventListener('click', async (event) => {
    event.stopPropagation();
    closeHighlightPicker();
    await setItemHighlight(type, item, null);
  });
  swatches.append(none);
  pop.append(swatches);
  document.body.append(pop);
  highlightPicker = { element: pop, anchor };
  anchor.setAttribute('aria-expanded', 'true');
  const rect = anchor.getBoundingClientRect();
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const margin = 8;
  const left = Math.min(
    Math.max(margin, rect.right - width),
    window.innerWidth - width - margin,
  );
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 6);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  const first = pop.querySelector('.highlight-swatch.selected') || pop.querySelector('.highlight-swatch');
  if (first) first.focus({ preventScroll: true });
}

function initHighlightPicker() {
  document.addEventListener('pointerdown', (event) => {
    if (!highlightPicker) return;
    if (highlightPicker.element.contains(event.target) || highlightPicker.anchor.contains(event.target)) return;
    closeHighlightPicker();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!highlightPicker || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeHighlightPicker({ focus: true });
  }, true);
  window.addEventListener('resize', () => closeHighlightPicker());
  window.addEventListener('scroll', (event) => {
    if (!highlightPicker) return;
    if (event.target instanceof Node && highlightPicker.element.contains(event.target)) return;
    closeHighlightPicker();
  }, true);
}

function applyItemHighlight(type, id, color) {
  const collections = type === 'reminder'
    ? [state.reminders, state.searchOpen, state.searchCompleted]
    : type === 'note' ? [state.notes, state.searchNotes] : [state.docs, state.searchDocs];
  for (const collection of collections) {
    const item = collection && collection.find((entry) => entry.id === id);
    if (item) item.highlight = color;
  }
  const selector = type === 'reminder'
    ? `[data-reminder-id="${id}"]`
    : type === 'note' ? `[data-note-id="${id}"]` : `[data-doc-id="${id}"]`;
  for (const row of $$(selector)) {
    for (const name of HIGHLIGHT_COLORS) row.classList.toggle(`highlight-${name}`, name === color);
    const button = row.querySelector('.row-highlight');
    if (button) {
      button.classList.toggle('has-highlight', Boolean(color));
      button.title = color ? `Highlight: ${HIGHLIGHT_LABELS[color]}` : 'Highlight';
    }
  }
}

async function setItemHighlight(type, item, color) {
  const pathname = type === 'reminder' ? '/api/reminders/' + item.id
    : type === 'note' ? '/api/notes/' + item.id : '/api/docs/' + item.id;
  const previous = item.highlight == null ? null : item.highlight;
  // Paint immediately; the PATCH confirms in the background and only reverts
  // if the server rejects the change.
  applyItemHighlight(type, item.id, color);
  try {
    await api(pathname, { method: 'PATCH', body: { highlight: color } });
  } catch (err) {
    applyItemHighlight(type, item.id, previous);
    toast(err.message || 'Could not update highlight');
  }
}

function highlightButton(type, item, label) {
  const has = Boolean(item.highlight);
  const button = el('button', {
    type: 'button',
    class: 'row-highlight' + (has ? ' has-highlight' : ''),
    title: has ? `Highlight: ${HIGHLIGHT_LABELS[item.highlight] || item.highlight}` : 'Highlight',
    'aria-label': `Highlight ${label}`,
    'aria-haspopup': 'dialog',
    'aria-expanded': 'false',
    html: ICON('paint-bucket', 'ic'),
  });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    openHighlightPicker(button, { type, item, label });
  });
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  return button;
}

function cardActionBar(actions) {
  return el('div', { class: 'card-actions', role: 'group', 'aria-label': 'Item actions' }, actions);
}

function highlightRowClass(item) {
  return item && item.highlight ? ` highlight-${item.highlight}` : '';
}

async function moveItemToFolder(item, folder) {
  const pathname = item.type === 'reminder' ? '/api/reminders/' + item.id
    : item.type === 'note' ? '/api/notes/' + item.id : '/api/docs/' + item.id;
  const body = item.type === 'reminder' ? { list_id: folder.id } : { folder_id: folder.id };
  const noun = item.type === 'reminder' ? 'Reminder' : item.type === 'note' ? 'Note' : 'Document';
  try {
    await api(pathname, { method: 'PATCH', body });
    await loadState();
    render();
    toast(`${noun} moved to ${folder.name}`);
  } catch (err) {
    toast(err.message);
  }
}

function syncDocFolderVisual() {
  const folder = listById(Number($('#doc-folder').value));
  $('#doc-folder-value').textContent = folder ? folder.name : '';
  $('#doc-folder-icon').style.setProperty('--c', colorVar(folder ? folder.color : 'gray'));
}

function syncDocSave() {
  const doc = state.docEditingId ? docById(state.docEditingId) : null;
  const button = $('#doc-save');
  if (!doc || !button) return;
  const name = $('#doc-name').value.trim();
  const description = inlineFieldValue($('#doc-description')).trim();
  button.disabled = !name || (Number($('#doc-folder').value) === doc.folder_id
    && name === doc.name
    && description === (state.docSnapshot ? state.docSnapshot.description : (doc.description || '')));
}

function docIsDirty() {
  const doc = state.docEditingId ? docById(state.docEditingId) : null;
  if (!doc) return false;
  const name = $('#doc-name').value.trim();
  const description = inlineFieldValue($('#doc-description')).trim();
  const folderId = Number($('#doc-folder').value);
  const snapshot = state.docSnapshot || { name: doc.name, folder_id: doc.folder_id, description: doc.description || '' };
  return name !== snapshot.name || folderId !== snapshot.folder_id || description !== snapshot.description;
}

function autoGrowDocName() {
  const name = $('#doc-name');
  if (!name) return;
  name.style.height = 'auto';
  name.style.height = `${name.scrollHeight}px`;
}

function syncDocSheetInfo() {
  const doc = state.docEditingId ? docById(state.docEditingId) : null;
  if (!doc) return;
  const name = $('#doc-name').value.trim() || doc.name;
  const storedSize = Number(doc.stored_size || doc.size || 0);
  const uploadSize = Number(doc.original_size || doc.size || 0);
  $('#doc-meta').textContent = `${fileTypeLabel(name)} · ${formatBytes(storedSize)}${storedSize !== uploadSize ? ' stored' : ''}`;
  const storage = $('#doc-storage');
  if (storage) {
    storage.textContent = docStorageSummary(doc);
    storage.hidden = !storage.textContent;
  }
  const docIcon = $('#doc-sheet-icon-use');
  if (docIcon) docIcon.setAttribute('href', '#i-' + docIconForName(name));
  autoGrowDocName();
  syncDocSave();
}

let docShareCache = null;

function docStorageSummary(doc) {
  const original = Number(doc.original_size || doc.size || 0);
  const stored = Number(doc.stored_size || doc.size || 0);
  const optimization = String(doc.optimization || '');
  if (optimization.startsWith('heic:')) {
    return `Converted from HEIC/HEIF: ${formatBytes(original)} → ${formatBytes(stored)}. Download returns the converted JPG.`;
  }
  if (doc.compression === 'gzip') {
    return stored && original && stored < original
      ? `Stored compressed at ${formatBytes(stored)}. Download returns the original ${formatBytes(original)} file.`
      : 'Download returns the original file.';
  }
  if (stored && original && stored < original * 0.99) {
    return `Stored at ${formatBytes(stored)} from the uploaded ${formatBytes(original)} file. Download returns the stored optimized copy.`;
  }
  if (/:skipped-(?:encrypted|signed|protected)$/.test(optimization)) return 'Stored as original — signed and password-protected PDFs are never optimized. Download returns the original.';
  if (optimization.endsWith(':disabled')) return 'Download returns the original file — optimization is off.';
  if (optimization.endsWith(':skipped-small')) return 'Original kept — the file was below the optimization threshold. Download returns the original.';
  if (optimization.endsWith(':kept')) return 'Original kept — no smaller copy was produced. Download returns the original.';
  if (optimization.endsWith(':unavailable')) return 'Original kept — the optimizer tool is unavailable. Download returns the original.';
  if (optimization.endsWith(':error') || optimization.endsWith(':skipped-invalid')) return 'Original kept — optimization could not process it. Download returns the original.';
  return '';
}

async function prepareDocShareFile(doc) {
  if (docShareCache && docShareCache.docId === doc.id && docShareCache.name === doc.name) {
    return docShareCache.file;
  }
  const res = await fetch('/api/files/' + doc.id, { credentials: 'same-origin' });
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON proxy error */ }
    throw new Error(data.error || `Could not prepare this file (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const file = new File([blob], doc.name, { type: doc.mime || blob.type || 'application/octet-stream' });
  docShareCache = { docId: doc.id, name: doc.name, file };
  return file;
}

async function shareDoc(button) {
  const doc = state.docEditingId ? docById(state.docEditingId) : null;
  if (!doc) return;
  if (typeof navigator.share !== 'function') {
    toast('Sharing is not available here. Use Download instead.');
    return;
  }
  const label = button.querySelector('span');
  const namedDoc = { ...doc, name: $('#doc-name').value.trim() || doc.name };
  const cached = docShareCache && docShareCache.docId === doc.id && docShareCache.name === namedDoc.name;
  if (!cached) {
    button.disabled = true;
    if (label) label.textContent = 'Preparing…';
  }
  try {
    const file = await prepareDocShareFile(namedDoc);
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      toast('This file cannot be shared here. Use Download instead.');
      return;
    }
    await navigator.share({ files: [file], title: namedDoc.name });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (err && err.name === 'NotAllowedError' && docShareCache && docShareCache.docId === doc.id) {
      toast('Tap Share file again to open the share sheet');
      return;
    }
    toast(err.message || 'Sharing failed. Use Download instead.');
  } finally {
    button.disabled = false;
    if (label) label.textContent = 'Share file';
  }
}

function syncDocDescriptionCount() {
  const field = $('#doc-description');
  const count = $('#doc-description-count');
  if (!field || !count) return;
  count.textContent = `${inlineFieldValue(field).length} / 1000`;
}

function openDocSheet(doc) {
  state.docEditingId = doc.id;
  state.docSnapshot = { name: doc.name, folder_id: doc.folder_id, description: doc.description || '' };
  if (!docShareCache || docShareCache.docId !== doc.id) docShareCache = null;
  $('#doc-name').value = doc.name;
  setInlineField($('#doc-description'), doc.description || '');
  syncDocDescriptionCount();
  autoGrowDocName();
  const preview = $('#doc-image-preview');
  const previewImg = $('#doc-image-preview-img');
  const previewable = isPreviewableImage(doc.name);
  preview.hidden = !previewable;
  if (previewable) {
    previewImg.src = '/api/files/' + doc.id + '/preview';
    previewImg.alt = doc.name;
    preview.onclick = () => openImagePreview({
      id: doc.id,
      name: $('#doc-name').value.trim() || doc.name,
    });
  } else {
    previewImg.removeAttribute('src');
    preview.onclick = null;
  }
  const pdfButton = $('#doc-sheet-preview');
  const pdfPreviewable = isPreviewablePdf(doc.name);
  pdfButton.hidden = !pdfPreviewable;
  pdfButton.onclick = pdfPreviewable
    ? () => openPdfPreview({ id: doc.id, name: $('#doc-name').value.trim() || doc.name })
    : null;
  const select = $('#doc-folder');
  select.replaceChildren();
  for (const folder of foldersFor('docs')) {
    select.append(el('option', { value: String(folder.id), text: folder.name }));
  }
  select.value = String(doc.folder_id);
  syncDocFolderVisual();
  syncDocSheetInfo();
  const download = $('#doc-sheet-download');
  download.href = '/api/files/' + doc.id;
  download.setAttribute('download', doc.name);
  download.title = 'Download · drag out to copy';
  makeFileDraggable(download, doc);
  const share = $('#doc-sheet-share');
  share.hidden = typeof navigator.share !== 'function';
  share.onclick = () => shareDoc(share);
  const added = $('#doc-added');
  added.textContent = doc.created_at ? `Added ${formatRecordDate(doc.created_at)}` : '';
  added.title = doc.created_at ? formatRecordDate(doc.created_at) : '';
  const storage = $('#doc-storage');
  storage.textContent = docStorageSummary(doc);
  storage.hidden = !storage.textContent;
  syncDocSave();
  openSheet('#doc-sheet');
  requestAnimationFrame(autoGrowDocName);
}

async function saveDoc(event) {
  event.preventDefault();
  const doc = state.docEditingId ? docById(state.docEditingId) : null;
  if (!doc) return;
  const folderId = Number($('#doc-folder').value);
  const name = $('#doc-name').value.trim();
  if (!folderId) return toast('Choose a Docs folder');
  if (!name) return toast('File name is required');
  const description = inlineFieldValue($('#doc-description')).trim();
  const renamed = name !== doc.name;
  const moved = folderId !== doc.folder_id;
  const described = description !== (doc.description || '');
  if (!renamed && !moved && !described) {
    closeSheet('#doc-sheet');
    return;
  }
  const button = $('#doc-save');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    await api('/api/docs/' + doc.id, { method: 'PATCH', body: { folder_id: folderId, name, description } });
    docShareCache = null;
    state.storage = null;
    closeSheet('#doc-sheet');
    await loadState();
    render();
    toast(renamed ? 'File renamed' : moved ? 'File moved' : 'Description saved');
  } catch (err) {
    toast(err.message);
  } finally {
    button.textContent = 'Save';
    syncDocSave();
  }
}

function manualRowsFor(row) {
  if (!row || !row.parentElement) return [];
  return Array.from(row.parentElement.children).filter((node) => node.classList && node.classList.contains('reminder'));
}

function manualRowIds(row, kind) {
  const key = kind === 'reminder' ? 'reminderId' : kind === 'note' ? 'noteId' : 'docId';
  return manualRowsFor(row).map((node) => Number(node.dataset[key])).filter(Boolean);
}

function updateManualMoveButtons(row) {
  const rows = manualRowsFor(row);
  const index = rows.indexOf(row);
  const top = row.querySelector('.manual-order-move[data-dir="top"]');
  const bottom = row.querySelector('.manual-order-move[data-dir="bottom"]');
  if (top) top.disabled = index <= 0;
  if (bottom) bottom.disabled = index < 0 || index >= rows.length - 1;
}

let manualOrderSaving = false;
let manualItemDrag = null;

function cleanupManualItemDrag() {
  if (!manualItemDrag) return;
  const drag = manualItemDrag;
  manualItemDrag = null;
  window.removeEventListener('pointermove', drag.onMove);
  window.removeEventListener('pointerup', drag.onUp);
  window.removeEventListener('pointercancel', drag.onCancel);
  try { drag.grip.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
  drag.ghost.remove();
  drag.row.classList.remove('item-dragging');
  manualRowsFor(drag.row).forEach((node) => node.classList.remove('drop-before', 'drop-after'));
  document.body.classList.remove('item-drag-active');
}

function startManualItemDrag(event, row, kind, grip) {
  if (manualOrderSaving || manualItemDrag) return;
  if (event.button !== undefined && event.button > 0) return;
  const rows = manualRowsFor(row);
  if (rows.length < 2) return;
  event.preventDefault();
  event.stopPropagation();
  const rect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.classList.add('item-drag-ghost');
  ghost.classList.remove('entering', 'done');
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.append(ghost);
  row.classList.add('item-dragging');
  document.body.classList.add('item-drag-active');
  const drag = {
    row,
    kind,
    grip,
    ghost,
    pointerId: event.pointerId,
    startY: event.clientY,
    startTop: rect.top,
    height: rect.height,
    targetIndex: rows.indexOf(row),
    onMove: null,
    onUp: null,
    onCancel: null,
  };
  manualItemDrag = drag;
  try { grip.setPointerCapture(event.pointerId); } catch { /* ignore */ }

  const updateDrag = (clientY) => {
    if (!manualItemDrag) return;
    const dy = clientY - drag.startY;
    drag.ghost.style.top = `${drag.startTop + dy}px`;
    const center = drag.startTop + drag.height / 2 + dy;
    const siblings = manualRowsFor(row).filter((node) => node !== row);
    let index = siblings.length;
    for (let i = 0; i < siblings.length; i += 1) {
      const box = siblings[i].getBoundingClientRect();
      if (center < box.top + box.height / 2) { index = i; break; }
    }
    drag.targetIndex = index;
    manualRowsFor(row).forEach((node) => node.classList.remove('drop-before', 'drop-after'));
    if (index < siblings.length) siblings[index].classList.add('drop-before');
    else if (siblings.length) siblings[siblings.length - 1].classList.add('drop-after');
  };

  drag.onMove = (moveEvent) => {
    if (!manualItemDrag || moveEvent.pointerId !== drag.pointerId) return;
    moveEvent.preventDefault();
    updateDrag(moveEvent.clientY);
  };

  const finishDrag = (endEvent) => {
    if (!manualItemDrag) return;
    if (endEvent && endEvent.type.startsWith('pointer') && endEvent.pointerId !== drag.pointerId) return;
    const siblings = manualRowsFor(row).filter((node) => node !== row);
    const index = Math.max(0, Math.min(drag.targetIndex, siblings.length));
    const originalIndex = manualRowsFor(row).indexOf(row);
    cleanupManualItemDrag();
    if (index === originalIndex) return;
    animateManualRows(row, () => {
      if (index >= siblings.length) row.parentElement.append(row);
      else siblings[index].before(row);
    });
    persistManualRowOrder(kind, row);
  };

  drag.onUp = finishDrag;
  drag.onCancel = finishDrag;
  drag.onTouchMove = (touchEvent) => {
    if (!manualItemDrag) return;
    touchEvent.preventDefault();
    const touch = touchEvent.touches[0];
    if (touch) updateDrag(touch.clientY);
  };
  drag.onTouchEnd = () => finishDrag();
  drag.onTouchCancel = () => finishDrag();
  window.addEventListener('pointermove', drag.onMove, { passive: false });
  window.addEventListener('pointerup', drag.onUp);
  window.addEventListener('pointercancel', drag.onCancel);
  window.addEventListener('touchmove', drag.onTouchMove, { passive: false });
  window.addEventListener('touchend', drag.onTouchEnd);
  window.addEventListener('touchcancel', drag.onTouchCancel);
}

async function persistManualRowOrder(kind, row) {
  if (manualOrderSaving) return;
  const list = manualListForView(state.view);
  if (!list || !state.storeEpoch) return;
  const ids = manualRowIds(row, kind);
  if (!ids.length) return;
  manualOrderSaving = true;
  try {
    await api(`/api/lists/${list.id}/manual-order`, {
      method: 'PUT',
      body: {
        enabled: true,
        ids,
        base_revision: Number(list.manual_order_revision) || 0,
        base_epoch: state.storeEpoch,
      },
    });
    await loadState();
    requestRowAnimation();
    render();
  } catch (err) {
    toast(err.message || 'Could not save item order');
    await loadState();
    render();
  } finally {
    manualOrderSaving = false;
  }
}


function animateManualRows(row, mutate) {
  if (!row || !row.parentElement) return;
  const rows = manualRowsFor(row);
  const before = new Map(rows.map((node) => [node, node.getBoundingClientRect()]));
  mutate();
  if (MOTION_REDUCED.matches) return;
  for (const [node, from] of before) {
    const to = node.getBoundingClientRect();
    const dy = from.top - to.top;
    if (Math.abs(dy) < 1) continue;
    node.animate(
      [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }
}

function moveManualRowToEdge(row, kind, edge) {
  if (manualOrderSaving) return;
  const rows = manualRowsFor(row);
  if (rows.length < 2) return;
  let changed = false;
  animateManualRows(row, () => {
    if (edge === 'top' && rows[0] !== row) {
      row.parentElement.insertBefore(row, rows[0]);
      changed = true;
    } else if (edge === 'bottom' && rows[rows.length - 1] !== row) {
      row.parentElement.append(row);
      changed = true;
    }
  });
  if (changed) persistManualRowOrder(kind, row);
}

function attachManualOrderControls(row, kind, id, label) {
  if (!manualModeForView(state.view)) return;
  const content = row.querySelector('.row-main') || row.querySelector('.swipe-content');
  if (!content) return;
  const grip = el('button', {
    type: 'button',
    class: 'manual-order-grip',
    title: 'Drag to reorder',
    'aria-label': `Reorder ${label}: drag to move`,
    html: ICON('grip', 'ic'),
  });
  const top = el('button', {
    type: 'button',
    class: 'manual-order-move',
    'data-dir': 'top',
    'aria-label': `Move ${label} to the top`,
    html: ICON('chevrons', 'ic'),
  });
  const bottom = el('button', {
    type: 'button',
    class: 'manual-order-move',
    'data-dir': 'bottom',
    'aria-label': `Move ${label} to the bottom`,
    html: ICON('chevrons', 'ic'),
  });
  const controls = el('div', { class: 'manual-order-controls' }, [grip, top, bottom]);
  content.prepend(controls);
  grip.addEventListener('pointerdown', (event) => startManualItemDrag(event, row, kind, grip));
  grip.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); });
  top.addEventListener('click', (event) => { event.stopPropagation(); moveManualRowToEdge(row, kind, 'top'); });
  bottom.addEventListener('click', (event) => { event.stopPropagation(); moveManualRowToEdge(row, kind, 'bottom'); });
  requestAnimationFrame(() => updateManualMoveButtons(row));
}

function swipeRow({ class: extraClass, color, data, content, icon, actions, onClick }) {
  const leading = icon ? [el('span', { class: 'doc-icon', html: ICON(icon, 'ic') })] : [];
  const rowMain = el('div', { class: 'row-main' }, [...leading, ...content]);
  const inside = [rowMain];
  if (actions) inside.push(actions);
  return el('div', {
    class: 'reminder ' + extraClass,
    style: { '--c': color },
    ...data,
    onclick: onClick,
  }, [el('div', { class: 'swipe-content' + (actions ? ' card-with-actions' : '') }, inside)]);
}

function docFormatInfo(name) {
  const ext = '.' + String(name || '').split('.').pop().toLowerCase();
  return (state.docFormats || []).find((format) => format.ext === ext) || null;
}

function applyDocsFormatUI() {
  const input = $('#docs-file-input');
  if (!input) return;
  const extensions = (state.docFormats || []).map((format) => format.ext);
  if (extensions.length) input.setAttribute('accept', extensions.join(','));
}

function docsFormatMessage() {
  const extensions = (state.docFormats || []).map((format) => format.ext).join(', ');
  const categories = [...new Set((state.docFormats || []).map((format) => format.category))];
  return `Supports ${categories.join(', ')} files (${extensions}).`;
}

function fileTypeLabel(name) {
  const format = docFormatInfo(name);
  if (format) return format.label;
  const ext = String(name || '').split('.').pop().toUpperCase();
  return ext || 'File';
}

function docIconForName(name) {
  const format = docFormatInfo(name);
  return format && format.icon ? format.icon : 'file';
}

// iOS Photos commonly returns .jpeg; Docs accepts it as an alias of .jpg.
// HEIC/HEIF are converted to JPG before storage and therefore preview as JPG.
const PREVIEW_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);

function isPreviewableImage(name) {
  const ext = '.' + String(name || '').split('.').pop().toLowerCase();
  return PREVIEW_IMAGE_EXTENSIONS.has(ext);
}

function isPreviewablePdf(name) {
  return '.' + String(name || '').split('.').pop().toLowerCase() === '.pdf';
}

const IMAGE_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const IMAGE_CACHE_MAX_ITEMS = 12;
const imageFullCache = new Map();
const imageFetchControllers = new Map();
let imageCacheBytes = 0;
let imageGallery = [];
let imageIndex = 0;
let imageSwipeStart = null;
let pdfViewer = null;

function imageCacheKey(file) {
  return `${file.id}:${file.revision || 0}:${file.stored_size || file.size || 0}`;
}

function clearImageCache() {
  for (const entry of imageFetchControllers.values()) entry.controller.abort();
  imageFetchControllers.clear();
  for (const entry of imageFullCache.values()) {
    if (entry.url) URL.revokeObjectURL(entry.url);
  }
  imageFullCache.clear();
  imageCacheBytes = 0;
  imageGallery = [];
  imageIndex = 0;
}

function storeCachedImage(key, blob) {
  const url = URL.createObjectURL(blob);
  const entry = { url, bytes: blob.size };
  imageFullCache.set(key, entry);
  imageCacheBytes += blob.size;
  while (imageFullCache.size > IMAGE_CACHE_MAX_ITEMS || imageCacheBytes > IMAGE_CACHE_MAX_BYTES) {
    const oldestKey = imageFullCache.keys().next().value;
    if (!oldestKey || oldestKey === key) break;
    const oldest = imageFullCache.get(oldestKey);
    if (oldest && oldest.url) URL.revokeObjectURL(oldest.url);
    imageFullCache.delete(oldestKey);
    imageCacheBytes -= oldest ? oldest.bytes : 0;
  }
  return entry;
}

function loadFullImage(file) {
  const key = imageCacheKey(file);
  const cached = imageFullCache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = imageFetchControllers.get(key);
  if (existing) return existing.promise;
  const controller = new AbortController();
  const promise = fetch('/api/files/' + file.id + '/preview', {
    credentials: 'same-origin',
    signal: controller.signal,
  }).then(async (res) => {
    if (!res.ok) throw new Error(`Preview failed (HTTP ${res.status})`);
    const blob = await res.blob();
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return storeCachedImage(key, blob);
  }).finally(() => {
    imageFetchControllers.delete(key);
  });
  imageFetchControllers.set(key, { controller, promise });
  return promise;
}

function prefetchGallery() {
  if (imageGallery.length < 2) return;
  const order = [];
  for (let offset = 1; offset < imageGallery.length; offset += 1) {
    order.push(imageGallery[(imageIndex + offset) % imageGallery.length]);
    order.push(imageGallery[(imageIndex - offset + imageGallery.length) % imageGallery.length]);
  }
  let active = 0;
  let cursor = 0;
  const pump = () => {
    while (active < 2 && cursor < order.length) {
      if (imageCacheBytes >= IMAGE_CACHE_MAX_BYTES || imageFullCache.size >= IMAGE_CACHE_MAX_ITEMS) return;
      const file = order[cursor++];
      const key = imageCacheKey(file);
      if (imageFullCache.has(key) || imageFetchControllers.has(key)) continue;
      active += 1;
      loadFullImage(file).catch(() => {}).finally(() => {
        active -= 1;
        pump();
      });
    }
  };
  pump();
}

function renderImageViewer(direction = 0) {
  const image = $('#image-viewer-img');
  const status = $('#image-viewer-status');
  const title = $('#image-viewer-title');
  const count = $('#image-viewer-count');
  const prev = $('#image-prev');
  const next = $('#image-next');
  const file = imageGallery[imageIndex];
  if (!image || !status || !title || !count || !prev || !next || !file) return;
  makeFileDraggable(image, file);
  image.title = `Drag out to copy ${file.name}`;
  title.textContent = file.name;
  const multiple = imageGallery.length > 1;
  count.hidden = !multiple;
  prev.hidden = !multiple;
  next.hidden = !multiple;
  if (multiple) {
    count.textContent = `${imageIndex + 1} / ${imageGallery.length}`;
    count.setAttribute('aria-label', `Image ${imageIndex + 1} of ${imageGallery.length}`);
    const previous = imageGallery[(imageIndex - 1 + imageGallery.length) % imageGallery.length];
    const following = imageGallery[(imageIndex + 1) % imageGallery.length];
    prev.setAttribute('aria-label', `Previous image: ${previous.name}`);
    next.setAttribute('aria-label', `Next image: ${following.name}`);
  }
  const cached = imageFullCache.get(imageCacheKey(file));
  image.alt = file.name;
  image.onerror = () => {
    if (image.src.startsWith('blob:')) {
      status.textContent = 'Full image unavailable';
      status.hidden = false;
    } else {
      image.hidden = true;
      status.textContent = 'Preview unavailable';
      status.hidden = false;
    }
  };
  if (cached) {
    image.hidden = false;
    image.src = cached.url;
    status.hidden = true;
  } else {
    image.hidden = false;
    image.src = '/api/files/' + file.id + '/thumb?w=320';
    status.hidden = true;
    loadFullImage(file).then((entry) => {
      if (imageGallery[imageIndex] !== file) return;
      image.src = entry.url;
      image.hidden = false;
      status.hidden = true;
    }).catch((err) => {
      if (err && err.name === 'AbortError') return;
      if (imageGallery[imageIndex] === file) {
        status.textContent = 'Full image unavailable';
        status.hidden = false;
      }
    });
  }
  if (direction) {
    const body = $('.image-viewer-body');
    if (body) {
      body.classList.remove('swipe-left', 'swipe-right');
      void body.offsetWidth;
      body.classList.add(direction > 0 ? 'swipe-left' : 'swipe-right');
    }
  }
}

function openImagePreview(file, gallery = null) {
  const viewer = $('#image-sheet');
  if (!viewer || !file) return;
  clearImageCache();
  const files = (Array.isArray(gallery) ? gallery : [file])
    .filter((item) => item && item.id && isPreviewableImage(item.name));
  imageGallery = files.length ? files : [file];
  const found = imageGallery.findIndex((item) => String(item.id) === String(file.id));
  imageIndex = found >= 0 ? found : 0;
  renderImageViewer();
  prefetchGallery();
  openSheet('#image-sheet');
}

function blobToPng(blob) {
  if (blob.type === 'image/png') return Promise.resolve(blob);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const context = canvas.getContext('2d');
        if (!context || !canvas.width || !canvas.height) throw new Error('Could not read image');
        context.drawImage(image, 0, 0);
        canvas.toBlob((png) => {
          URL.revokeObjectURL(url);
          if (png) resolve(png);
          else reject(new Error('Could not prepare image'));
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read image'));
    };
    image.src = url;
  });
}

async function copyCurrentImage() {
  const file = imageGallery[imageIndex];
  const button = $('#image-copy');
  if (!file || !button) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Copying…';
  try {
    if (!navigator.clipboard || !window.ClipboardItem) {
      throw new Error('Copying images is not supported in this browser');
    }
    let blob;
    const cached = imageFullCache.get(imageCacheKey(file));
    if (cached) {
      blob = await (await fetch(cached.url)).blob();
    } else {
      const response = await fetch('/api/files/' + file.id + '/preview', { credentials: 'same-origin' });
      if (!response.ok) throw new Error('Could not load image');
      blob = await response.blob();
    }
    const png = await blobToPng(blob);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast('Image copied');
  } catch (err) {
    toast(err.message || 'Copy failed');
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function stepImage(delta) {
  if (imageGallery.length < 2) return;
  imageIndex = (imageIndex + delta + imageGallery.length) % imageGallery.length;
  renderImageViewer(delta);
}

function pdfViewerElements() {
  return {
    title: $('#pdf-viewer-title'),
    count: $('#pdf-viewer-count'),
    status: $('#pdf-viewer-status'),
    canvas: $('#pdf-viewer-canvas'),
    body: $('#pdf-viewer-body'),
    prev: $('#pdf-prev'),
    next: $('#pdf-next'),
    zoomOut: $('#pdf-zoom-out'),
    zoomIn: $('#pdf-zoom-in'),
    zoomLabel: $('#pdf-zoom-label'),
    download: $('#pdf-download'),
  };
}

function closePdfViewer() {
  const viewer = pdfViewer;
  pdfViewer = null;
  if (!viewer) return;
  if (viewer.renderTask) {
    try { viewer.renderTask.cancel(); } catch { /* ignore */ }
  }
  if (viewer.pdf) {
    try { viewer.pdf.destroy(); } catch { /* ignore */ }
  }
}

function syncPdfToolbar() {
  const { count, prev, next, zoomLabel, zoomOut, zoomIn } = pdfViewerElements();
  if (!pdfViewer) return;
  const pages = pdfViewer.pdf ? pdfViewer.pdf.numPages : 0;
  if (count) count.textContent = pages ? `${pdfViewer.page} / ${pages}` : '— / —';
  if (prev) prev.disabled = !pdfViewer.pdf || pdfViewer.page <= 1;
  if (next) next.disabled = !pdfViewer.pdf || pdfViewer.page >= pages;
  if (zoomLabel) zoomLabel.textContent = `${Math.round(pdfViewer.zoom * 100)}%`;
  if (zoomOut) zoomOut.disabled = pdfViewer.zoom <= 0.5;
  if (zoomIn) zoomIn.disabled = pdfViewer.zoom >= 4;
}

async function renderPdfPage() {
  const viewer = pdfViewer;
  if (!viewer || !viewer.pdf) return;
  const { canvas, body, status } = pdfViewerElements();
  if (!canvas || !body || !status) return;
  if (viewer.renderTask) {
    try { viewer.renderTask.cancel(); } catch { /* ignore */ }
    viewer.renderTask = null;
  }
  try {
    const page = await viewer.pdf.getPage(viewer.page);
    if (pdfViewer !== viewer) return;
    const base = page.getViewport({ scale: 1 });
    const available = Math.max(240, body.clientWidth - 32);
    const scale = (available / base.width) * viewer.zoom;
    const viewport = page.getViewport({ scale });
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
    canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    const ctx = canvas.getContext('2d', { alpha: false });
    const task = page.render({
      canvasContext: ctx,
      viewport,
      transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null,
    });
    viewer.renderTask = task;
    await task.promise;
    if (pdfViewer !== viewer) return;
    viewer.renderTask = null;
    canvas.hidden = false;
    status.hidden = true;
    syncPdfToolbar();
  } catch (err) {
    if (pdfViewer !== viewer) return;
    if (err && err.name === 'RenderingCancelledException') return;
    if (status) {
      status.textContent = 'Preview unavailable';
      status.hidden = false;
    }
    if (canvas) canvas.hidden = true;
  }
}

async function openPdfPreview(file) {
  if (!file || !file.id) return;
  const { title, count, status, canvas, download, body } = pdfViewerElements();
  closePdfViewer();
  const viewer = {
    file,
    pdf: null,
    page: 1,
    zoom: 1,
    renderTask: null,
  };
  pdfViewer = viewer;
  if (title) title.textContent = file.name || 'PDF';
  if (count) count.textContent = '— / —';
  if (status) { status.textContent = 'Loading…'; status.hidden = false; }
  if (canvas) canvas.hidden = true;
  if (download) {
    download.href = '/api/files/' + file.id;
    download.setAttribute('download', file.name || 'document.pdf');
    download.setAttribute('aria-label', `Download ${file.name || 'PDF'}`);
    download.title = 'Download · drag out to copy';
    makeFileDraggable(download, file);
  }
  syncPdfToolbar();
  openSheet('#pdf-sheet');
  try {
    await ensurePdfJs();
    const res = await fetch('/api/files/' + file.id + '/preview', { credentials: 'same-origin' });
    if (!res.ok) {
      let data = {};
      try { data = await res.json(); } catch { /* ignore */ }
      throw new Error(data.error || `Could not load PDF (HTTP ${res.status})`);
    }
    const data = await res.arrayBuffer();
    if (pdfViewer !== viewer) return;
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(data) }).promise;
    if (pdfViewer !== viewer) {
      try { pdf.destroy(); } catch { /* ignore */ }
      return;
    }
    viewer.pdf = pdf;
    viewer.page = 1;
    syncPdfToolbar();
    await renderPdfPage();
    if (body) body.scrollTop = 0;
  } catch (err) {
    if (pdfViewer !== viewer) return;
    if (status) {
      status.textContent = err.message || 'Preview unavailable';
      status.hidden = false;
    }
    if (canvas) canvas.hidden = true;
  }
}

function stepPdfPage(delta) {
  if (!pdfViewer || !pdfViewer.pdf) return;
  const next = pdfViewer.page + delta;
  if (next < 1 || next > pdfViewer.pdf.numPages) return;
  pdfViewer.page = next;
  syncPdfToolbar();
  renderPdfPage();
}

function zoomPdf(delta) {
  if (!pdfViewer) return;
  const next = Math.min(4, Math.max(0.5, Math.round((pdfViewer.zoom + delta) * 100) / 100));
  if (next === pdfViewer.zoom) return;
  pdfViewer.zoom = next;
  syncPdfToolbar();
  renderPdfPage();
}

function fileChip(file) {
  let chip;
  if (isPreviewablePdf(file.name)) {
    chip = el('button', {
      type: 'button',
      class: 'link-chip',
      title: `Preview ${file.name} · drag out to copy`,
      'aria-label': `Preview ${file.name}`,
      onclick: (event) => {
        event.stopPropagation();
        openPdfPreview(file);
      },
      html: `${ICON('eye', 'ic')}<span class="link-domain">${escapeHtml(file.name)}</span>`,
    });
  } else {
    chip = el('a', {
      class: 'link-chip',
      href: '/api/files/' + file.id,
      download: file.name,
      title: `Download ${file.name} · drag out to copy`,
      'aria-label': `Download ${file.name}`,
      html: `${ICON(docIconForName(file.name), 'ic')}<span class="link-domain">${escapeHtml(file.name)}</span>`,
    });
  }
  return makeFileDraggable(chip, file);
}

function imageThumb(file, gallery) {
  const button = el('button', {
    type: 'button',
    class: 'attachment-thumb',
    title: `Preview ${file.name} · drag out to copy`,
    'aria-label': `Preview ${file.name}`,
    onclick: (event) => {
      event.stopPropagation();
      openImagePreview(file, gallery);
    },
  });
  const thumb = '/api/files/' + file.id + '/thumb';
  const image = el('img', {
    src: thumb + '?w=160',
    srcset: `${thumb}?w=160 160w, ${thumb}?w=320 320w`,
    sizes: '58px',
    width: '58',
    height: '58',
    alt: '',
    loading: 'lazy',
    decoding: 'async',
  });
  image.addEventListener('error', () => button.classList.add('is-error'));
  button.append(image, el('span', { class: 'thumb-fallback', html: ICON('image', 'ic') }));
  return makeFileDraggable(button, file);
}

function attachmentExtras(files) {
  if (!files.length) return null;
  const box = el('div', { class: 'attachment-extras' });
  const images = files.filter((file) => isPreviewableImage(file.name));
  const others = files.filter((file) => !isPreviewableImage(file.name));
  if (images.length) {
    const strip = el('div', { class: 'attachment-thumbs', 'aria-label': 'Image attachments' });
    const layout = () => {
      const width = strip.clientWidth;
      if (!width) return;
      let capacity = Math.floor((width + 7) / 65);
      if (capacity < 1) return;
      const overflow = images.length > capacity;
      const visible = Math.max(0, Math.min(images.length, capacity - (overflow ? 1 : 0)));
      const signature = `${visible}:${overflow}`;
      if (strip.dataset.layout === signature) return;
      strip.dataset.layout = signature;
      strip.replaceChildren();
      for (let index = 0; index < visible; index += 1) {
        strip.append(imageThumb(images[index], images));
      }
      if (overflow) {
        const hidden = images.length - visible;
        const more = el('button', {
          type: 'button',
          class: 'attachment-thumb attachment-more',
          'aria-label': `Show ${hidden} more image${hidden === 1 ? '' : 's'}`,
          title: `Show ${hidden} more image${hidden === 1 ? '' : 's'}`,
          onclick: (event) => {
            event.stopPropagation();
            openImagePreview(images[visible], images);
          },
        }, [
          el('span', { class: 'attachment-more-count', text: String(hidden) }),
          el('span', { class: 'attachment-more-label', text: 'more' }),
        ]);
        strip.append(more);
      }
    };
    requestAnimationFrame(layout);
    if ('ResizeObserver' in window) {
      strip._resizeObserver = new ResizeObserver(layout);
      strip._resizeObserver.observe(strip);
    }
    box.append(strip);
  }
  if (others.length) {
    const links = el('div', { class: 'reminder-links' });
    for (const file of others) links.append(fileChip(file));
    box.append(links);
  }
  return box;
}


function isSwipeDeleteButton(button) {
  return Boolean(button && button.classList.contains('swipe-act'));
}

function armInlineDelete(button, row, label) {
  if (!button) return;
  clearTimeout(button._confirmTimer);
  if (isSwipeDeleteButton(button)) {
    button.dataset.confirm = '1';
    const text = button.querySelector('.del-label');
    if (text) text.textContent = 'Confirm';
    button.setAttribute('aria-label', `Confirm delete ${label}`);
    return;
  }
  if (!button.dataset.origLabel) {
    button.dataset.origLabel = button.getAttribute('aria-label') || `Delete ${label}`;
  }
  button.dataset.confirm = '1';
  button.classList.add('confirming');
  button.closest('.card-actions')?.classList.add('delete-confirming');
  button.textContent = 'Confirm';
  button.setAttribute('aria-label', `Confirm delete ${label}`);
  button._confirmTimer = setTimeout(() => resetRowDelete(button), INLINE_CONFIRM_MS);
}

function resetInlineDelete(button, row) {
  if (isSwipeDeleteButton(button)) resetSwipe(row);
  else resetRowDelete(button);
}

function focusAfterRowRemoval(row) {
  const sibling = row.nextElementSibling || row.previousElementSibling;
  const target = sibling && sibling.querySelector('.row-edit, .doc-download, .row-delete');
  if (target) target.focus({ preventScroll: true });
}

function removeNoteLocally(note, row) {
  const index = state.notes.findIndex((item) => item.id === note.id);
  if (index !== -1) state.notes.splice(index, 1);
  state.attachments = state.attachments.filter((file) => !(file.owner_type === 'note' && file.owner_id === note.id));
  const list = state.lists.find((item) => item.id === note.folder_id);
  if (list) list.count = Math.max(0, (list.count || 0) - 1);
  if (cardBatch && cardBatch.kind === 'notes') {
    const batchIndex = cardBatch.items.findIndex((item) => item.id === note.id);
    if (batchIndex !== -1) {
      cardBatch.items.splice(batchIndex, 1);
      if (cardBatch.shown > batchIndex) cardBatch.shown -= 1;
    }
    if (cardBatch.ended) setCardBatchStatus(cardBatch, 'end');
  }
  const group = row.closest('.reminder-group');
  focusAfterRowRemoval(row);
  row.remove();
  if (group && !group.querySelector('.reminder')) group.remove();
  renderSidebar();
  if (!document.querySelector('#content .reminder')) {
    resetCardBatch();
    renderMain();
  } else {
    updateTenantViewCount('notes');
  }
}

function removeDocLocally(doc, row) {
  const index = state.docs.findIndex((item) => item.id === doc.id);
  if (index !== -1) state.docs.splice(index, 1);
  const list = state.lists.find((item) => item.id === doc.folder_id);
  if (list) list.count = Math.max(0, (list.count || 0) - 1);
  if (cardBatch && cardBatch.kind === 'docs') {
    const batchIndex = cardBatch.items.findIndex((item) => item.id === doc.id);
    if (batchIndex !== -1) {
      cardBatch.items.splice(batchIndex, 1);
      if (cardBatch.shown > batchIndex) cardBatch.shown -= 1;
    }
    if (cardBatch.ended) setCardBatchStatus(cardBatch, 'end');
  }
  const group = row.closest('.reminder-group');
  focusAfterRowRemoval(row);
  row.remove();
  if (group && !group.querySelector('.reminder')) group.remove();
  renderSidebar();
  if (!document.querySelector('#content .reminder')) {
    resetCardBatch();
    renderMain();
  } else {
    updateTenantViewCount('docs');
  }
}

function updateTenantViewCount(kind) {
  if (state.search) return;
  const items = kind === 'notes' ? notesForView(state.view) : docsForView(state.view);
  setPulseText($('#view-count'), items.length ? String(items.length) : '');
}

function deleteTenantRowInline({ row, button, request, removeLocal, noun, undo }) {
  if (!row || row.dataset.deleting) return;
  row.dataset.deleting = '1';
  const scroller = screenScroller();
  const startTop = scroller ? scroller.scrollTop : 0;
  const viewAtStart = state.view;
  const searchAtStart = Boolean(state.search);
  const content = swipeContentOf(row);
  const height = row.offsetHeight;
  const restoreScroll = () => {
    if (!scroller) return;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(startTop, max);
  };
  document.documentElement.classList.add('deleting-row');
  row.style.height = `${height}px`;
  row.classList.add('removing');
  if (content) content.style.transform = 'translateX(-100%)';
  requestAnimationFrame(() => {
    row.style.height = '0px';
    row.style.opacity = '0';
  });
  setTimeout(async () => {
    try {
      await request();
      state.storage = null;
      if (!searchAtStart && !state.search && state.view === viewAtStart && row.isConnected) {
        removeLocal();
        toast(`${noun} moved to Trash`, undo ? 'Undo' : null, undo);
      } else {
        await loadState();
        render();
        restoreScroll();
        toast(`${noun} moved to Trash`, undo ? 'Undo' : null, undo);
      }
    } catch (err) {
      if (row.isConnected) {
        row.classList.remove('removing');
        row.style.height = '';
        row.style.opacity = '';
        if (content) content.style.transform = '';
        row.dataset.deleting = '';
        resetInlineDelete(button, row);
        restoreScroll();
      } else {
        await loadState();
        render();
        restoreScroll();
      }
      toast(err.message);
    } finally {
      document.documentElement.classList.remove('deleting-row');
    }
  }, MOTION_REDUCED.matches ? 0 : 230);
}

async function handleNoteDelete(note, button) {
  const row = button.closest('.reminder');
  if (!row || row.dataset.deleting) return;
  if (button.dataset.confirm !== '1') {
    armInlineDelete(button, row, 'note');
    return;
  }
  clearTimeout(button._confirmTimer);
  deleteTenantRowInline({
    row,
    button,
    noun: 'Note',
    request: () => api('/api/notes/' + note.id, { method: 'DELETE' }),
    removeLocal: () => removeNoteLocally(note, row),
    undo: () => undoTrash('notes', note.id),
  });
}

async function handleDocDelete(doc, button) {
  const row = button.closest('.reminder');
  if (!row || row.dataset.deleting) return;
  if (button.dataset.confirm !== '1') {
    armInlineDelete(button, row, 'file');
    return;
  }
  clearTimeout(button._confirmTimer);
  deleteTenantRowInline({
    row,
    button,
    noun: 'File',
    request: () => api('/api/docs/' + doc.id, { method: 'DELETE' }),
    removeLocal: () => removeDocLocally(doc, row),
    undo: () => undoTrash('docs', doc.id),
  });
}

function renderStorageSettings() {
  const summary = $('#storage-summary');
  const breakdown = $('#storage-breakdown');
  const largest = $('#storage-largest');
  if (!summary || !breakdown || !largest) return;
  const storage = state.storage;
  if (!storage) {
    summary.textContent = storageLoadError
      ? `Could not load storage — ${storageLoadError}`
      : 'Loading storage…';
    breakdown.replaceChildren();
    largest.replaceChildren();
    return;
  }
  summary.textContent = `${formatBytes(storage.total)} used in total — ${formatBytes(storage.files)} in files and ${formatBytes(storage.database)} in the app database.`;
  breakdown.replaceChildren();
  const rows = [
    ['Reminders', storage.tenants.reminders],
    ['Notes', storage.tenants.notes],
    ['Docs', storage.tenants.docs],
    ['Other app data', { total: storage.other }],
  ];
  for (const [label, value] of rows) {
    const detail = value.files === undefined
      ? formatBytes(value.total)
      : `${formatBytes(value.total)} (${formatBytes(value.files)} files + ${formatBytes(value.text)} text)`;
    breakdown.append(el('div', { class: 'storage-row' }, [
      el('strong', { text: label }),
      el('span', { text: detail }),
    ]));
  }
  largest.replaceChildren();
  if (!storage.largest.length) {
    largest.append(el('p', { class: 'notify-hint', text: 'No uploaded files yet.' }));
  }
  for (const file of storage.largest) {
    largest.append(el('div', { class: 'storage-file' }, [
      el('span', { class: 'storage-file-name', text: file.name }),
      el('span', {
        class: 'storage-file-meta',
        text: `${({ reminders: 'Reminders', notes: 'Notes', docs: 'Docs' })[file.tenant] || file.tenant} · ${file.folder_name || 'Unfiled'} · ${formatBytes(file.size)}`,
      }),
      el('button', {
        type: 'button',
        class: 'attach-remove',
        'aria-label': `Delete ${file.name}`,
        html: ICON('x', 'ic'),
        onclick: (event) => deleteStorageFile(file, event.currentTarget),
      }),
    ]));
  }
}

async function deleteStorageFile(file, button) {
  if (button.dataset.confirm !== '1') {
    button.dataset.confirm = '1';
    button.classList.add('confirming');
    button.textContent = 'Confirm';
    clearTimeout(button._confirmTimer);
    button._confirmTimer = setTimeout(() => {
      button.dataset.confirm = '';
      button.classList.remove('confirming');
      button.innerHTML = ICON('x', 'ic');
    }, INLINE_CONFIRM_MS);
    return;
  }
  button.disabled = true;
  const row = button.closest('.storage-file');
  const collapse = collapseRowOut(row);
  try {
    await api('/api/attachments/' + file.id, { method: 'DELETE' });
    await collapse.done;
    state.storage = null;
    await loadState();
    render();
    await new Promise((resolve) => {
      api('/api/storage').then((data) => {
        state.storage = data;
        renderStorageSettings();
      }).finally(resolve);
    });
    toast('File deleted');
  } catch (err) {
    collapse.cancel();
    button.disabled = false;
    renderStorageSettings();
    toast(err.message);
  }
}

function fileExtensionOf(name) {
  const parts = String(name || '').split('.');
  return parts.length > 1 ? '.' + parts.pop().toLowerCase() : '';
}

function validateDocsFiles(files) {
  const allowed = new Set((state.docFormats || []).map((format) => format.ext));
  if (allowed.size) {
    const unsupported = files.find((file) => !allowed.has(fileExtensionOf(file.name)));
    if (unsupported) return `Unsupported file: ${unsupported.name}`;
  }
  if (files.length > 10) return 'Up to 10 files per upload';
  const oversized = files.find((file) => file.size > 25 * 1024 * 1024);
  if (oversized) return `${oversized.name} is larger than 25 MB`;
  return '';
}

function chooseDocsFiles() {
  const input = $('#docs-file-input');
  state.docsUploadFolder = viewFolderId(state.view)
    || (systemFolder('docs') ? systemFolder('docs').id : null);
  input.value = '';
  input.click();
}

async function uploadDocsFiles(files, folderId) {
  if (!files.length) return false;
  const invalid = validateDocsFiles(files);
  if (invalid) {
    toast(invalid);
    return false;
  }
  if (!folderId) {
    toast('Create a Docs folder first');
    return false;
  }
  try {
    const result = await uploadFiles('/api/docs', files, { folder_id: folderId });
    state.storage = null;
    await loadState();
    goOrRender('docs/folder/' + folderId);
    const converted = (result.docs || []).filter((doc) => String(doc.optimization || '').startsWith('heic:')).length;
    toast(`${files.length} file${files.length === 1 ? '' : 's'} added${converted ? ` · ${converted} HEIC converted to JPG` : ''}`);
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}

function docsFileDropEligible() {
  return state.authenticated
    && state.tenant === 'docs'
    && isSplitLayout()
    && !$$('.sheet').some((sheet) => !sheet.hidden);
}

function docsDropHasFiles(event) {
  return Boolean(event.dataTransfer
    && Array.from(event.dataTransfer.types || []).includes('Files'));
}

function docsDropFolderFor(event) {
  const row = event.target instanceof Element
    ? event.target.closest('#lists .list-row[data-list-id]')
    : null;
  if (row) {
    const list = listById(Number(row.dataset.listId));
    if (list && tenantOf(list) === 'docs') return { folder: list, row };
  }
  const currentId = viewFolderId(state.view);
  const current = currentId ? listById(currentId) : null;
  if (current && tenantOf(current) === 'docs') return { folder: current, row: null };
  return { folder: systemFolder('docs'), row: null };
}

let docsDropRow = null;
let docsDropDepth = 0;

function hideDocsDrop() {
  docsDropDepth = 0;
  if (docsDropRow) docsDropRow.classList.remove('file-drop-target');
  docsDropRow = null;
  const overlay = $('#docs-drop');
  if (overlay) overlay.hidden = true;
}

function showDocsDrop(event) {
  const { folder, row } = docsDropFolderFor(event);
  if (docsDropRow && docsDropRow !== row) docsDropRow.classList.remove('file-drop-target');
  if (row) row.classList.add('file-drop-target');
  docsDropRow = row;
  const overlay = $('#docs-drop');
  const name = $('#docs-drop-folder');
  if (name) name.textContent = folder ? folder.name : 'Docs';
  if (overlay) overlay.hidden = false;
  return folder;
}

function attachFileDropZone(zone, onFiles) {
  if (!zone) return;
  zone.addEventListener('dragover', (event) => {
    if (!docsDropHasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    zone.classList.add('attach-drop-target');
  });
  zone.addEventListener('dragleave', (event) => {
    if (event.relatedTarget instanceof Node && zone.contains(event.relatedTarget)) return;
    zone.classList.remove('attach-drop-target');
  });
  zone.addEventListener('drop', (event) => {
    if (!docsDropHasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    zone.classList.remove('attach-drop-target');
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length) onFiles(files);
  });
  window.addEventListener('blur', () => zone.classList.remove('attach-drop-target'));
}

function initAttachmentDropZones() {
  attachFileDropZone($('#e-attachments')?.closest('.ed-section'), (files) => {
    state.editorPendingFiles.push(...files);
    renderEditorAttachments();
  });
  attachFileDropZone($('#n-attachments')?.closest('.ed-section'), (files) => {
    state.notePendingFiles.push(...files);
    renderNoteAttachments();
  });
}

function initDocsFileDrop() {
  document.addEventListener('dragenter', (event) => {
    if (!docsFileDropEligible() || !docsDropHasFiles(event)) return;
    event.preventDefault();
    docsDropDepth += 1;
    showDocsDrop(event);
  });
  document.addEventListener('dragover', (event) => {
    if (!docsFileDropEligible() || !docsDropHasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    showDocsDrop(event);
  });
  document.addEventListener('dragleave', (event) => {
    if (!docsFileDropEligible() || !docsDropHasFiles(event)) return;
    docsDropDepth = Math.max(0, docsDropDepth - 1);
    if (!docsDropDepth) hideDocsDrop();
  });
  document.addEventListener('drop', (event) => {
    if (!docsFileDropEligible() || !docsDropHasFiles(event)) return;
    event.preventDefault();
    const { folder } = docsDropFolderFor(event);
    const files = Array.from(event.dataTransfer.files || []);
    hideDocsDrop();
    if (!folder) return toast('Create a Docs folder first');
    uploadDocsFiles(files, folder.id);
  });
  window.addEventListener('dragend', hideDocsDrop);
  window.addEventListener('blur', hideDocsDrop);
}

function emptyState(view) {
  // Warmer empty states with a primary action where one makes sense.
  let copy = {
    today: { icon: 'calendar', heading: 'All clear', message: 'Nothing is due today. Enjoy the quiet — or get ahead.' },
    scheduled: { icon: 'clock', heading: 'Nothing scheduled', message: 'Give an item a date and it will show up here, grouped by when it is due.' },
    all: { icon: 'all', heading: 'A fresh start', message: 'No items yet. Capture the first thing on your mind.' },
    flagged: { icon: 'flag', heading: 'Nothing flagged', message: 'Mark an item urgent and it will wait for you here.' },
    inprogress: { icon: 'progress', heading: 'Nothing in progress', message: 'Tap an item\'s circle and choose Mark in progress to keep it here.' },
    completed: {
      icon: 'done',
      heading: 'No history yet',
      message: 'Finished items follow each folder’s completed retention.',
    },
  }[view] || { icon: 'all', heading: 'Nothing here', message: 'No items in this folder yet.' };
  if (!state.search && typeof view === 'number') {
    copy = completedInList(view).length
      ? { icon: 'done', heading: 'All caught up', message: 'Everything in this folder is done' }
      : { icon: 'folder-open', heading: 'Nothing here yet', message: 'Add your first item to this folder.' };
  }
  const children = [
    el('span', { html: ICON(copy.icon) }),
    el('h3', { class: 'empty-heading', text: copy.heading }),
    el('p', { text: state.search ? 'No matching items' : copy.message }),
  ];
  if (state.search) {
    children.push(el('button', {
      type: 'button',
      class: 'primary-btn',
      text: 'Clear search',
      onclick: () => setSearch('', 'both'),
    }));
  }
  return el('div', { class: 'empty' }, children);
}

// Scheduled groups upcoming items into time buckets instead of one heading
// per date: each item lands in the first bucket it fits, and its row still
// shows the exact due date. Weeks run Monday to Sunday.
const SCHEDULED_BUCKETS = ['Today', 'Tomorrow', 'This Week', 'Next Week', 'Later This Month', 'Later'];

function scheduledBucket(dueAt) {
  const today = startOfToday();
  const dueDay = new Date(dueAt);
  dueDay.setHours(0, 0, 0, 0);
  const diff = Math.round((dueDay - today) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const daysToSunday = 6 - ((today.getDay() + 6) % 7);
  if (diff <= daysToSunday) return 'This Week';
  if (diff <= daysToSunday + 7) return 'Next Week';
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const monthEndDiff = Math.round((monthEnd - today) / 86400000);
  if (diff <= monthEndDiff) return 'Later This Month';
  return 'Later';
}

// Overdue items stay pinned at the top until completed or rescheduled,
// with one-tap Today/Tomorrow buttons on each row.
function renderOverdueSection(content, items) {
  const overdue = items.filter(isOverdue);
  if (!overdue.length) return [];
  content.append(el('h3', { class: 'group-title overdue-title', text: `Overdue · ${overdue.length}` }));
  const group = el('div', { class: 'reminder-group' });
  for (const reminder of overdue) group.append(reminderRow(reminder, { reschedule: true }));
  content.append(group);
  return overdue.map((reminder) => reminder.id);
}

function renderToday(content, items) {
  const seen = new Set(renderOverdueSection(content, items));
  const rest = items.filter((reminder) => !seen.has(reminder.id));
  if (!rest.length) return;
  const group = el('div', { class: 'reminder-group' });
  for (const reminder of rest) group.append(reminderRow(reminder));
  content.append(group);
}

function renderScheduled(content, items) {
  const seen = new Set(renderOverdueSection(content, items));
  const upcoming = items.filter((reminder) => !seen.has(reminder.id));
  const groups = new Map();
  for (const reminder of upcoming) {
    const bucket = scheduledBucket(reminder.due_at);
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(reminder);
  }
  for (const bucket of SCHEDULED_BUCKETS) {
    const group = groups.get(bucket);
    if (!group) continue;
    content.append(el('h3', { class: 'group-title', text: bucket }));
    const wrap = el('div', { class: 'reminder-group' });
    for (const reminder of group) wrap.append(reminderRow(reminder));
    content.append(wrap);
  }
}

// Full URLs plus bare domains ("example.com", "www.example.com/path") so
// notes don't require a scheme to become chips. Bare domains only match a
// known top-level domain, so code and file names such as `app.js`,
// `err.message` or `state.search` never turn into dead links.
const LINK_TLDS = [
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'info', 'biz', 'name',
  'pro', 'mobi', 'asia', 'xyz', 'site', 'online', 'store', 'tech', 'cloud',
  'page', 'blog', 'design', 'art', 'news', 'live', 'life', 'world', 'today',
  'email', 'link', 'web', 'shop', 'club', 'space', 'fun', 'icu', 'top',
  'dev', 'app', 'io', 'co', 'ai', 'me', 'tv', 'cc',
  'uk', 'us', 'ca', 'au', 'nz', 'za', 'ae', 'sg', 'hk', 'jp', 'cn', 'kr',
  'in', 'pk', 'bd', 'lk', 'np', 'ru', 'br', 'mx', 'ar', 'cl', 'id', 'my',
  'th', 'vn', 'ph', 'tr', 'il', 'sa', 'qa', 'kw', 'om', 'bh', 'eg',
  'de', 'fr', 'es', 'it', 'nl', 'be', 'ch', 'at', 'se', 'no', 'dk', 'fi',
  'pl', 'pt', 'ie',
].sort((a, b) => b.length - a.length).join('|');

const URL_PATTERN = new RegExp(
  `(?:https?:\\/\\/|www\\.)[^\\s<>"']+|\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${LINK_TLDS})\\b(?:\\/[^\\s<>"']*)?`,
  'gi',
);

function cleanUrl(value) {
  return String(value).replace(/^[\s(<\[]+|[),.;!?:\]>]+$/g, '');
}

// Anything wrapped in backticks is code, never a link.
function codeRanges(text) {
  const ranges = [];
  for (const match of text.matchAll(/(`+)[\s\S]*?\1/g)) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

function rangeContainsCode(start, end, ranges) {
  return ranges.some(([from, to]) => start < to && end > from);
}

function findTextLinks(text) {
  const links = [];
  const code = codeRanges(text);
  URL_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const url = cleanUrl(raw);
    const offset = raw.indexOf(url);
    if (!url || offset < 0) continue;
    const start = match.index + offset;
    const end = start + url.length;
    if (rangeContainsCode(start, end, code)) continue;
    links.push({ start, end, url });
  }
  return links;
}

function toHref(value) {
  const url = cleanUrl(value);
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/\//.test(url)) return 'https:' + url;
  return 'https://' + url.replace(/^www\./i, 'www.');
}

function domainOf(url) {
  try {
    return new URL(toHref(url)).hostname.replace(/^www\./, '');
  } catch {
    return cleanUrl(url).replace(/^https?:\/\//i, '').split('/')[0];
  }
}

function linkifyElement(root) {
  if (!root) return root;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (parent && parent.closest('a, pre, code')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue || '';
    const matches = findTextLinks(text);
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of matches) {
      if (match.start > last) fragment.append(document.createTextNode(text.slice(last, match.start)));
      fragment.append(el('a', {
        href: toHref(match.url),
        target: '_blank',
        rel: 'noopener noreferrer',
        text: match.url,
        onclick: (event) => event.stopPropagation(),
      }));
      last = match.end;
    }
    if (last < text.length) fragment.append(document.createTextNode(text.slice(last)));
    node.replaceWith(fragment);
  }
  return root;
}

function stripLinks(root) {
  if (!root) return root;
  for (const link of Array.from(root.querySelectorAll('a'))) {
    link.replaceWith(document.createTextNode(link.textContent || ''));
  }
  return root;
}

const linkTitleCache = new Map();
const linkTitlePending = new Map();

function loadLinkTitle(url) {
  if (linkTitleCache.has(url)) return Promise.resolve(linkTitleCache.get(url));
  if (linkTitlePending.has(url)) return linkTitlePending.get(url);
  const pending = api(`/api/link-title?url=${encodeURIComponent(url)}`)
    .then((data) => {
      const title = typeof data.title === 'string' ? data.title.trim() : '';
      linkTitleCache.set(url, title);
      return title;
    })
    .catch(() => {
      linkTitleCache.set(url, '');
      return '';
    })
    .finally(() => linkTitlePending.delete(url));
  linkTitlePending.set(url, pending);
  return pending;
}

function applyLinkTitle(anchor, label, url) {
  loadLinkTitle(url).then((title) => {
    if (!title) return;
    label.textContent = title;
    anchor.title = `${title}\n${url}`;
    anchor.setAttribute('aria-label', `Open ${title}`);
    anchor.classList.add('has-title');
    scheduleLinkChipOverflowSync();
  });
}

function linkChip(url) {
  // Compact chip (icon + title, falling back to the domain) instead of a full
  // magenta URL. No third-party favicon service — the link glyph is inline SVG.
  const href = toHref(url);
  const domain = domainOf(href);
  const label = el('span', { class: 'link-domain', text: domain });
  const anchor = el('a', {
    class: 'link-chip',
    href,
    target: '_blank',
    rel: 'noopener noreferrer',
    title: href,
    'aria-label': `Open link: ${domain}`,
    onclick: (event) => event.stopPropagation(),
  }, [
    el('span', { html: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a5 5 0 007.07 0l3.54-3.54a5 5 0 00-7.07-7.07L12 5M14 10a5 5 0 00-7.07 0L3.39 13.54a5 5 0 007.07 7.07L12 19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>' }),
    label,
  ]);
  applyLinkTitle(anchor, label, href);
  return anchor;
}

let linkChipSyncFrame = 0;

function scheduleLinkChipOverflowSync() {
  if (linkChipSyncFrame) return;
  linkChipSyncFrame = requestAnimationFrame(() => {
    linkChipSyncFrame = 0;
    for (const row of $$('.reminder')) syncLinkChipOverflow(row);
  });
}

function syncLinkChipOverflow(row) {
  const wrap = row.querySelector('.reminder-links');
  if (!wrap || !row.isConnected || row.offsetParent === null) return;
  const chips = Array.from(wrap.querySelectorAll('.link-chip:not(.link-chip-more)'));
  let more = wrap.querySelector('.link-chip-more');
  if (!chips.length) {
    if (more) more.remove();
    return;
  }
  chips.forEach((chip) => { chip.hidden = false; });
  if (row.classList.contains('is-note-expanded')) {
    if (more) more.hidden = true;
    return;
  }
  const tops = [...new Set(chips.map((chip) => chip.offsetTop))];
  if (tops.length <= 2) {
    if (more) more.hidden = true;
    return;
  }
  if (!more) {
    more = el('button', {
      type: 'button',
      class: 'link-chip link-chip-more',
      title: 'Show all links',
      'aria-label': 'Show all links',
    });
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      const note = row.querySelector('.reminder-notes');
      if (note) toggleNoteForRow(row, note);
    });
    wrap.append(more);
  } else {
    wrap.append(more);
  }
  more.hidden = false;
  const secondRowTop = tops[1];
  let visible = chips.filter((chip) => chip.offsetTop <= secondRowTop).length;
  for (let keep = visible; keep >= 0; keep -= 1) {
    chips.forEach((chip, index) => { chip.hidden = index >= keep; });
    const hidden = chips.length - keep;
    more.textContent = `+${hidden} more`;
    more.title = `${hidden} more link${hidden === 1 ? '' : 's'}`;
    more.setAttribute('aria-label', `Show ${hidden} more link${hidden === 1 ? '' : 's'}`);
    const rows = new Set(chips.slice(0, keep).concat(more).map((node) => node.offsetTop)).size;
    if (rows <= 2) break;
  }
}

// Collect links for supplementary chips without removing their visible text
// from the prose. The body stays exactly as written, so sentence meaning,
// spacing, punctuation and line breaks survive in collapsed and expanded rows.
function noteParts(value) {
  const text = String(value || '');
  const links = [];
  for (const match of findTextLinks(text)) {
    const href = toHref(match.url);
    if (!links.includes(href)) links.push(href);
  }
  return { text: text.trim(), links };
}
function renderEditorLinks() {
  const wrap = $('#e-notes-links');
  if (!wrap) return;
  const { links } = noteParts(inlineFieldValue($('#e-notes')));
  wrap.replaceChildren();
  if (!links.length) {
    wrap.hidden = true;
    return;
  }
  for (const url of links) wrap.append(linkChip(url));
  wrap.hidden = false;
}

function autoGrowTitle() {
  const title = $('#e-title');
  title.style.height = 'auto';
  title.style.height = `${title.scrollHeight}px`;
}

function autoGrowNoteTitle() {
  const title = $('#n-title');
  if (!title) return;
  title.style.height = 'auto';
  title.style.height = `${title.scrollHeight + 2}px`;
}

function autoGrowNotes() {
  const notes = $('#e-notes');
  notes.style.height = 'auto';
  notes.style.height = `${notes.scrollHeight}px`;
}

function timeModelLabel(reminder) {
  // The model only changes behavior once a date exists; on an undated item
  // the label is noise.
  if (!reminder.due_at) return null;
  // Floating already means "this device's time"; showing a specific zone
  // there is noise (the editor discloses the last synced zone). Anchored is
  // different: its zone IS the rule, so keep it on the card.
  if (reminder.time_model === 'floating') return 'Floating';
  if (reminder.time_model === 'anchored') {
    return reminder.time_zone ? `Anchored · ${reminder.time_zone}` : 'Anchored';
  }
  return null;
}

async function snoozeRow(reminder, hours = 1) {
  try {
    const result = await api('/api/reminders/' + reminder.id + '/snooze', {
      method: 'POST',
      body: { hours },
    });
    await loadState();
    requestRowAnimation();
    render();
    toast(`Snoozed until ${new Date(result.snoozedUntil).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`);
  } catch (err) {
    toast(err.message);
  }
}

async function skipToNext(reminder) {
  try {
    const result = await api('/api/reminders/' + reminder.id + '/skip', { method: 'POST' });
    await loadState();
    requestRowAnimation();
    render();
    const next = new Date(result.nextDue);
    toast(`Snoozed until next occurrence: ${next.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`);
  } catch (err) {
    toast(err.message);
  }
}

async function rescheduleRow(reminder, date) {
  try {
    await api('/api/reminders/' + reminder.id + '/reschedule', {
      method: 'POST',
      body: { date },
    });
    await loadState();
    requestRowAnimation();
    render();
    const messages = {
      today: 'Due today',
      tomorrow: 'Due tomorrow',
      in_2_days: 'Due in 2 days',
      in_a_week: 'Due in a week',
    };
    toast(messages[date] || 'Rescheduled');
  } catch (err) {
    toast(err.message);
  }
}

let expandedNoteId = null;
let lastNoteScrollAt = 0;

// A card header only toggles on a clean single tap. Selecting text is a
// multi-click or a drag, and copying from an open card must never close it:
// the extra clicks of a double/triple-click (select a word, select a line), the
// click that ends a selection drag, and a tap that lands while text in the card
// is still selected all arrive here as ordinary clicks.
let cardTapStart = null;

function selectionInside(element) {
  if (!element) return false;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  return element.contains(range.startContainer) || element.contains(range.endContainer);
}

document.addEventListener('pointerdown', (event) => {
  const row = event.target && event.target.closest ? event.target.closest('.reminder') : null;
  cardTapStart = {
    x: event.clientX,
    y: event.clientY,
    selecting: selectionInside(row),
  };
}, true);

// True only for a clean tap on a header: not a multi-click, not the end of a
// drag, and not a tap that started with text selected inside the card.
function headerTapAllowed(event, row) {
  if (event.detail > 1) return false;
  if (cardTapStart) {
    if (cardTapStart.selecting) return false;
    const moved = Math.abs(event.clientX - cardTapStart.x) > 8
      || Math.abs(event.clientY - cardTapStart.y) > 8;
    if (moved) return false;
  }
  return !selectionInside(row);
}

function cardTapTogglesNote(event, row) {
  if (event.target.closest('.reminder-title, .reminder-meta')) return true;
  const content = row.closest('#content');
  return Boolean(content && content.dataset.cardLayout === 'title-only'
    && !row.classList.contains('is-note-expanded'));
}

function cardForId(id) {
  let fallback = null;
  for (const row of $$(`.reminder[data-reminder-id="${id}"]`)) {
    if (row.getClientRects().length) return row;
    fallback = fallback || row;
  }
  return fallback;
}

function ensureNoteRowVisible(row) {
  if (!row) return;
  const pageScroll = PAGE_SCROLL_MEDIA.matches;
  const scroller = pageScroll
    ? pageScroller()
    : (row.closest('#content') || row.closest('.sidebar'));
  if (!scroller) return;
  const scrollerRect = scroller.getBoundingClientRect();
  const sticky = pageScroll
    ? (document.body.dataset.screen === 'home' ? $('.sidebar-top') : $('.main-top'))
    : (scroller.classList.contains('sidebar') ? scroller.querySelector('.sidebar-top') : null);
  const toolbarSpace = (pageScroll || scroller.id === 'content') ? toolbarVisibleHeight() : 0;
  let top = (pageScroll ? 0 : scrollerRect.top) + toolbarSpace + 8;
  if (sticky && sticky.getBoundingClientRect().bottom > (pageScroll ? 0 : scrollerRect.top)) {
    top = sticky.getBoundingClientRect().bottom + toolbarSpace + 8;
  }
  const bottom = pageScroll ? document.documentElement.clientHeight - 8 : scrollerRect.bottom - 8;
  const rect = row.getBoundingClientRect();
  if (rect.top >= top && rect.bottom <= bottom) return;
  // A tall expanded note should keep its top visible rather than scrolling
  // past it trying to fit the entire card in the viewport.
  const delta = rect.height > bottom - top || rect.top < top
    ? rect.top - top
    : rect.bottom - bottom;
  scroller.scrollTo({
    top: Math.max(0, scroller.scrollTop + delta),
    behavior: MOTION_REDUCED.matches ? 'auto' : 'smooth',
  });
}

function animateNote(note, expand, onDone) {
  const row = note.closest('.reminder');
  const title = row ? row.querySelector('.reminder-title') : null;
  note.getAnimations().forEach((animation) => animation.cancel());
  if (title) title.getAnimations().forEach((animation) => animation.cancel());
  note.style.height = '';
  note.style.overflow = '';
  const from = note.getBoundingClientRect().height;
  const fromFont = getComputedStyle(note).fontSize;
  const fromTitleFont = title ? getComputedStyle(title).fontSize : null;
  note.classList.toggle('is-expanded', expand);
  row?.classList.toggle('is-note-expanded', expand);
  if (row) syncLinkChipOverflow(row);
  const to = note.getBoundingClientRect().height;
  const toFont = getComputedStyle(note).fontSize;
  const toTitleFont = title ? getComputedStyle(title).fontSize : null;
  if (MOTION_REDUCED.matches || Math.abs(to - from) < 1) {
    if (onDone) onDone();
    return;
  }
  note.style.overflow = 'hidden';
  note.style.height = `${from}px`;
  const duration = 200;
  const easing = 'ease-out';
  const anim = note.animate(
    [{ height: `${from}px` }, { height: `${to}px` }],
    { duration, easing },
  );
  note.animate(
    [{ fontSize: fromFont }, { fontSize: toFont }],
    { duration, easing },
  );
  if (title && fromTitleFont && toTitleFont && fromTitleFont !== toTitleFont) {
    title.animate(
      [{ fontSize: fromTitleFont }, { fontSize: toTitleFont }],
      { duration, easing },
    );
  }
  const cleanup = () => {
    note.style.height = '';
    note.style.overflow = '';
    if (row) syncLinkChipOverflow(row);
  };
  anim.onfinish = () => { cleanup(); if (onDone) onDone(); };
  anim.oncancel = cleanup;
}

// Grows a card that has no readable note body: only the title changes size,
// matching the title growth of an expanding note card.
function animateTitleOnly(row, expand, onDone) {
  const title = row ? row.querySelector('.reminder-title') : null;
  if (!title) { if (onDone) onDone(); return; }
  title.getAnimations().forEach((animation) => animation.cancel());
  const from = getComputedStyle(title).fontSize;
  row.classList.toggle('is-note-expanded', expand);
  const to = getComputedStyle(title).fontSize;
  if (MOTION_REDUCED.matches || from === to) {
    if (onDone) onDone();
    return;
  }
  const animate = title.animate(
    [{ fontSize: from }, { fontSize: to }],
    { duration: 200, easing: 'ease-out' },
  );
  animate.onfinish = () => { if (onDone) onDone(); };
}

function collapseExpandedNote() {
  if (!expandedNoteId) return;
  const row = cardForId(expandedNoteId);
  expandedNoteId = null;
  if (!row) return;
  const note = row.querySelector('.reminder-notes');
  if (note && note.textContent.trim()) animateNote(note, false);
  else animateTitleOnly(row, false);
}

// One toggle for every card. A readable note expands and grows; a card with no
// note body (title-only, empty, or links only) just grows its title, so the
// reader-size half still works when there is nothing to reveal.
function toggleNoteForRow(row) {
  if (!row) return;
  const id = row.dataset.reminderId;
  const note = row.querySelector('.reminder-notes');
  const hasNoteText = Boolean(note && note.textContent.trim());
  const collapse = () => {
    if (hasNoteText) animateNote(note, false, () => ensureNoteRowVisible(row));
    else animateTitleOnly(row, false, () => ensureNoteRowVisible(row));
  };
  if (expandedNoteId === id) {
    expandedNoteId = null;
    collapse();
  } else {
    if (expandedNoteId) collapseExpandedNote();
    expandedNoteId = id;
    if (hasNoteText) animateNote(note, true, () => ensureNoteRowVisible(row));
    else animateTitleOnly(row, true, () => ensureNoteRowVisible(row));
  }
}

function syncNoteExpanders() {
  for (const note of $$('.reminder-notes')) {
    const row = note.closest('.reminder');
    if (!row) continue;
    const id = row.dataset.reminderId;
    const expanded = expandedNoteId === id;
    note.classList.toggle('is-expanded', expanded);
    row.classList.toggle('is-note-expanded', expanded);
    if (!expanded) {
      note.style.height = '';
      note.style.overflow = '';
    }
    syncLinkChipOverflow(row);
  }
  // Rows with no note element (title-only, empty, links-only) keep the grown
  // title across re-renders too.
  for (const row of $$('.reminder')) {
    if (!row.dataset.reminderId || row.querySelector('.reminder-notes')) continue;
    const expanded = expandedNoteId === row.dataset.reminderId;
    row.classList.toggle('is-note-expanded', expanded);
  }
  // Notes render in batches, so the expanded note may not be mounted yet right
  // after a render. Keep expandedNoteId until the batch that contains it loads;
  // loadCardBatch() calls this again and expands the row when appended.
}

function reminderRow(reminder, options = {}) {
  const dayPreview = Boolean(options.dayPeek);
  const list = listById(reminder.list_id);
  const color = colorVar(list ? list.color : 'blue');
  const due = formatDue(reminder);
  const viewIsList = typeof state.view === 'number';

  const meta = el('div', { class: 'reminder-meta' });
  if ((options.showList || !viewIsList) && list) {
    meta.append(el('span', { class: 'meta-list', style: { '--c': color } }, [
      el('span', { class: 'meta-dot' }),
      el('span', { text: list.name }),
    ]));
  }
  if (reminder.completed && reminder.completed_at) {
    const completedText = formatRecordDate(reminder.completed_at);
    if (completedText) {
      meta.append(el('span', {
        class: 'meta-completed',
        html: ICON('done', 'ic') + `<span>Completed ${escapeHtml(completedText)}</span>`,
      }));
    }
  }
  const rule = parseRuleClient(reminder.repeat_rule);
  if (rule.type !== 'none') {
    meta.append(el('span', {
      class: 'meta-repeat',
      title: repeatLabel(rule),
      html: ICON('repeat', 'ic') + `<span>${escapeHtml(repeatLabel(rule))}</span>`,
    }));
  }
  if (reminder.urgent) {
    meta.append(el('span', {
      class: 'meta-urgent',
      html: ICON('bell', 'ic') + '<span>Urgent</span>',
    }));
  }
  const model = timeModelLabel(reminder);
  if (model) {
    meta.append(el('span', { class: 'meta-model', text: model }));
  }
  if (reminder.occurrence_edited) {
    meta.append(el('span', { class: 'meta-edited', text: 'This occurrence' }));
  }
  if (isSnoozed(reminder)) {
    meta.append(el('span', {
      class: 'meta-snoozed',
      html: ICON('clock', 'ic') + `<span>${escapeHtml(snoozeLabel(reminder.snoozed_until))}</span>`,
    }));
  }
  if (formatAddedDate(reminder.created_at)) {
    meta.append(el('span', {
      class: 'meta-added',
      text: `Added ${formatAddedDate(reminder.created_at)}`,
      title: formatRecordDate(reminder.created_at),
    }));
  }

  // The due date leads the card on its own line above the title so a scan
  // down the list reads dates first; the clock time stays quieter beside it.
  const body = el('div', { class: 'reminder-body' });
  if (due) {
    if (options.dayPeek) {
      if (due.time) {
        body.append(el('div', {
          class: 'reminder-due',
          html: ICON('clock', 'ic') + `<span>${escapeHtml(due.time)}</span>`,
        }));
      }
    } else {
      const countdown = dueCountdown(due, reminder.completed);
      body.append(el('div', {
        class: 'reminder-due' + (due.overdue ? ' overdue' : ''),
        html: ICON('calendar', 'ic') + `<span>${escapeHtml(due.day)}</span>`
          + (due.time ? `<span class="due-time">${escapeHtml(due.time)}</span>` : '')
          + (countdown ? `<span class="due-in">${escapeHtml(countdown)}</span>` : ''),
      }));
    }
  }
  const reminderTitle = el('div', { class: 'reminder-title', text: reminder.title });
  body.append(reminderTitle, meta);
  if (reminder.notes || reminder.notes_html) {
    const parts = noteParts(reminder.notes || '');
    const richBody = reminder.notes_html ? String(reminder.notes_html) : '';
    if (parts.text || richBody) {
      const expanded = expandedNoteId === String(reminder.id);
      const preview = el('div', {
        class: 'reminder-note-preview',
        html: richBody ? safeNoteHtml(richBody, true) : inlineTokensHtml(parts.text),
      });
      stripLinks(preview);
      const full = el('div', {
        class: 'reminder-note-full',
        html: richBody ? safeNoteHtml(richBody, false) : inlineTokensHtml(parts.text),
      });
      linkifyElement(full);
      if (richBody) decorateCodeBlocks(full);
      const note = el('div', {
        class: 'reminder-notes' + (expanded ? ' is-expanded' : ''),
      }, [preview, full]);
      body.append(el('div', { class: 'note-wrap' }, [note]));
    }
    if (parts.links.length) {
      const links = el('div', { class: 'reminder-links' });
      for (const url of parts.links) links.append(linkChip(url));
      body.append(links);
    }
  }
  const files = attachmentsFor('reminder', reminder.id);
  const extras = attachmentExtras(files);
  if (extras) body.append(extras);

  if (!options.dayPeek) {
    // Contextual actions live on the row so due items never require opening
    // the editor. Snoozing only silences the alert; rescheduling moves the due
    // date. They are separate groups so the labels say which is which.
    const snoozeActions = [];
    const rescheduleActions = [];
    const recurring = rule.type !== 'none';
    const overdue = isOverdue(reminder);
    const dueToday = Boolean(due) && new Date(reminder.due_at) <= endOfToday();
    const dueOnToday = Boolean(reminder.due_at)
      && localDateValue(new Date(reminder.due_at)) === localDateValue(new Date());
    if (!reminder.completed && reminder.due_at && !isSnoozed(reminder) && dueToday) {
      const hourChips = [];
      for (const hours of [1, 3, 6]) {
        hourChips.push(el('button', {
          type: 'button',
          class: 'mini-btn',
          text: `${hours} hour${hours === 1 ? '' : 's'}`,
          'aria-label': `Snooze ${reminder.title} until ${hours} hour${hours === 1 ? '' : 's'} from now`,
          onclick: (event) => { event.stopPropagation(); snoozeRow(reminder, hours); },
        }));
      }
      snoozeActions.push(el('span', { class: 'snooze-hours' }, hourChips));
      if (recurring) {
        snoozeActions.push(el('button', {
          type: 'button',
          class: 'mini-btn',
          text: 'Next occurrence',
          title: 'Snooze until the next scheduled occurrence',
          'aria-label': `Snooze ${reminder.title} until the next occurrence`,
          onclick: (event) => { event.stopPropagation(); skipToNext(reminder); },
        }));
      }
    }
    // "Today" would be a no-op on an item already due today (overdue only by
    // time), so only offer it when the calendar date is actually earlier.
    if (!reminder.completed && options.reschedule && overdue && !dueOnToday) {
      rescheduleActions.push(el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Today',
        'aria-label': `Reschedule ${reminder.title} to today`,
        onclick: (event) => { event.stopPropagation(); rescheduleRow(reminder, 'today'); },
      }));
    }
    if (!reminder.completed && reminder.due_at && dueToday && !dueOnToday
      && (!recurring || (options.reschedule && overdue))) {
      rescheduleActions.push(el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Tomorrow',
        'aria-label': `Reschedule ${reminder.title} to tomorrow`,
        onclick: (event) => { event.stopPropagation(); rescheduleRow(reminder, 'tomorrow'); },
      }));
    }
    if (!reminder.completed && reminder.due_at && dueOnToday) {
      const choices = [
        ['Tomorrow', 'tomorrow', 'tomorrow'],
        ['In 2 days', 'in_2_days', 'in 2 days'],
        ['In a week', 'in_a_week', 'in a week'],
      ];
      for (const [label, target, spoken] of choices) {
        rescheduleActions.push(el('button', {
          type: 'button',
          class: 'mini-btn',
          text: label,
          'aria-label': `Reschedule ${reminder.title} to ${spoken}`,
          onclick: (event) => { event.stopPropagation(); rescheduleRow(reminder, target); },
        }));
      }
    }
    const actionGroups = [];
    for (const [label, actions] of [['Snooze', snoozeActions], ['Reschedule', rescheduleActions]]) {
      if (!actions.length) continue;
      actionGroups.push(el('div', { class: 'row-actions', 'aria-label': label }, [
        el('span', { class: 'row-actions-label', text: label }),
        ...actions,
      ]));
    }
    if (actionGroups.length) body.append(el('div', { class: 'row-action-stack' }, actionGroups));
  }

  const pendingProgress = progressInFlight.get(reminder.id);
  const inProgress = pendingProgress && !pendingProgress.settled
    ? Boolean(pendingProgress.value) && !reminder.completed
    : Boolean(reminder.in_progress_at) && !reminder.completed;
  const check = el('button', {
    type: 'button',
    class: 'check',
    'aria-label': reminder.completed
      ? 'Mark incomplete'
      : statusCheckLabel(inProgress),
    html: ICON('check'),
  });
  if (!reminder.completed) {
    check.setAttribute('aria-haspopup', 'menu');
    check.setAttribute('aria-expanded', 'false');
  }
  check.addEventListener('click', (event) => {
    event.stopPropagation();
    // Completed items keep the direct tap-to-undo; the menu is for open items.
    if (reminder.completed) {
      toggleCompleted(reminder, event.currentTarget.closest('.reminder'));
      return;
    }
    // A mouse click while the hover pill is already showing keeps the pill;
    // keyboard (detail 0) and touch open the list.
    if (event.detail > 0 && event.pointerType !== 'touch' && statusMenuEl
      && statusMenuEl.anchor && statusMenuEl.anchor.closest('.reminder') === event.currentTarget.closest('.reminder')
      && statusMenuEl.mode === 'hover') return;
    openStatusMenu(reminder, event.currentTarget, 'menu');
  });
  check.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse' || reminder.completed || state.selection.active) return;
    openStatusMenu(reminder, event.currentTarget, 'hover');
  });

  // Copy puts the title on the clipboard, followed by the note on a new line
  // when one exists. It sits beside the pencil so both row controls are equal.
  const copy = el('button', {
    type: 'button',
    class: 'row-copy',
    title: 'Copy item',
    'aria-label': `Copy ${reminder.title}`,
    html: ICON('copy', 'ic'),
    onclick: async (event) => {
      event.stopPropagation();
      const note = inlinePlainText(reminder.notes || '').trim();
      const richBody = reminder.notes_html ? safeNoteHtml(reminder.notes_html, false) : '';
      const htmlBody = richBody || (note
        ? `<div>${escapeHtml(note).replace(/\n/g, '<br>')}</div>`
        : '');
      await copyRichItem(reminder.title, note, htmlBody);
    },
  });

  // Editing is explicit: the pencil is the only row control that opens the
  // editor. A tap anywhere else on the row is inert (or closes a parked swipe).
  const edit = el('button', {
    type: 'button',
    class: 'row-edit',
    title: 'Edit item',
    'aria-label': `Edit ${reminder.title}`,
    html: ICON('pencil', 'ic'),
    onclick: (event) => {
      event.stopPropagation();
      const row = event.currentTarget.closest('.reminder');
      if (row && row.classList.contains('swipe-open')) resetSwipe(row);
      openEditor(reminder.id);
    },
  });

  // Web delete affordance: the × appears on hover (mouse only); first click
  // turns it into an inline Confirm, second click deletes. No browser popup.
  const remove = el('button', {
    type: 'button',
    class: 'row-delete',
    'aria-label': `Delete ${reminder.title}`,
    html: ICON('x', 'ic'),
    onclick: (event) => {
      event.stopPropagation();
      handleRowDelete(reminder, event.currentTarget);
    },
  });

  const move = itemMoveControl({
    type: 'reminder', id: reminder.id, folderId: reminder.list_id, tenant: 'reminders', label: reminder.title,
  });
  const highlight = highlightButton('reminder', reminder, reminder.title);
  const actionRow = cardActionBar([copy, edit, move, highlight, remove]);

  const rowMain = el('div', { class: 'row-main' }, [check, body]);
  const content = el('div', { class: 'swipe-content' + (dayPreview ? '' : ' card-with-actions') }, dayPreview ? [rowMain] : [rowMain, actionRow]);

  // A title-only row (no meta, notes, or links) has a body shorter than the
  // row's min-height, so top-aligning the check would float it above centre.
  // Flag it so the check can centre; any extra line keeps the check on the title.
  const titleOnly = meta.childElementCount === 0 && !reminder.notes;
  // Item number: plain reference text at the end of the meta row. It is not a
  // control and does nothing when pressed.
  // Added date and number wrap as one unit, so the number never drops to a line of its own.
  const idEl = itemNumberNode(reminder.item_number != null ? reminder.item_number : reminder.id);
  const addedEl = meta.querySelector(':scope > .meta-added');
  if (addedEl) {
    const tail = el('span', { class: 'meta-tail' });
    meta.replaceChild(tail, addedEl);
    tail.append(addedEl, idEl);
  } else {
    meta.append(idEl);
  }
  const completion = completingInFlight.get(reminder.id);
  const completionClass = completion && !completion.settled ? completion.mode : null;

  const row = el('div', {
    class: 'reminder' + (reminder.completed ? ' done' : '')
      + (inProgress ? ' in-progress' : '')
      + (completionClass ? ` ${completionClass}` : '')
      + (titleOnly ? ' reminder--single' : '')
      + highlightRowClass(reminder)
      + (state.justAddedId === reminder.id ? ' entering' : ''),
    style: { '--c': color },
    'data-reminder-id': reminder.id,
    'data-day-preview': dayPreview ? 'true' : null,
    onclick: (event) => {
      // A swipe or scroll that just ended must not select/expand a note.
      if (event.target.closest('a, button, input, textarea, select')) return;
      const row = event.currentTarget;
      if (state.selection.active) {
        toggleSelection('reminders', reminder.id);
        return;
      }
      if (Date.now() - lastSwipeEnd < 400) return;
      if (Date.now() - lastNoteScrollAt < 250) return;
      // Tapping a parked row closes the reveal; it never opens the editor.
      if (row.classList.contains('swipe-open')) {
        resetSwipe(row);
        return;
      }
      // Outside Title Only, only the header (title/meta) toggles the note;
      // body clicks are for reading and selecting text. A closed Title Only
      // card has no body to protect, so a clean tap anywhere on the card
      // expands it. Buttons, links and form controls are handled above.
      if (!cardTapTogglesNote(event, row)) return;
      if (!headerTapAllowed(event, row)) return;
      toggleNoteForRow(row);
    },
  }, [content]);
  if (!dayPreview) {
    row.append(el('span', { class: 'selection-check', 'aria-hidden': 'true', html: ICON('check', 'ic') }));
    attachManualOrderControls(row, 'reminder', reminder.id, reminder.title);
  }
  return row;
}

function resetRowDelete(button) {
  if (!button) return;
  clearTimeout(button._confirmTimer);
  button.dataset.confirm = '';
  button.classList.remove('confirming');
  button.closest('.card-actions')?.classList.remove('delete-confirming');
  button.innerHTML = ICON('x', 'ic');
  button.setAttribute('aria-label', button.dataset.origLabel || 'Delete item');
}

function handleRowDelete(reminder, button) {
  // Recurring series: an inline, acknowledged warning instead of the two-step
  // Confirm. Deleting wipes the series and its whole history, so the message
  // must stay until the user chooses (never an auto-dismissing toast).
  if (isRecurringReminder(reminder)) {
    showRowSeriesWarning(reminder, button.closest('.reminder'), button);
    return;
  }
  if (button.dataset.confirm !== '1') {
    if (!button.dataset.origLabel) button.dataset.origLabel = button.getAttribute('aria-label') || 'Delete item';
    button.dataset.confirm = '1';
    button.classList.add('confirming');
    button.closest('.card-actions')?.classList.add('delete-confirming');
    button.textContent = 'Confirm';
    button.setAttribute('aria-label', 'Confirm delete');
    clearTimeout(button._confirmTimer);
    button._confirmTimer = setTimeout(() => resetRowDelete(button), 4000);
    return;
  }
  clearTimeout(button._confirmTimer);
  deleteReminderInline(reminder, button.closest('.reminder'));
}

function handleSwipeDelete(reminder, button) {
  if (isRecurringReminder(reminder)) {
    // Close the swipe first: the warning is full-width inside the row, so the
    // content must be back in its resting position before it is shown.
    const row = button.closest('.reminder');
    resetSwipe(row);
    showRowSeriesWarning(reminder, row, null);
    return;
  }
  if (button.dataset.confirm !== '1') {
    button.dataset.confirm = '1';
    const label = button.querySelector('.del-label');
    if (label) label.textContent = 'Confirm';
    button.setAttribute('aria-label', 'Confirm delete');
    return;
  }
  deleteReminderInline(reminder, button.closest('.reminder'));
}

function isRecurringReminder(reminder) {
  const rule = reminder ? parseRuleClient(reminder.repeat_rule) : null;
  return Boolean(rule && rule.type !== 'none');
}

// Inline series-delete warning inside the row. Stays put until the user picks
// Delete everything or Cancel; nothing auto-dismisses and the row never moves
// out from under the finger.
function showRowSeriesWarning(reminder, row, button) {
  if (!row) return;
  const existing = row.querySelector('.row-series-warn');
  if (existing) { existing.querySelector('button').focus(); return; }
  const body = row.querySelector('.reminder-body');
  if (!body) return;
  const rule = parseRuleClient(reminder.repeat_rule);
  const panel = el('div', { class: 'row-series-warn', role: 'alert' }, [
    el('p', {
      class: 'row-series-warn-text',
      text: `This repeats (${repeatLabel(rule)}). Deleting removes the whole series and its history. To remove just this occurrence, use Skip.`,
    }),
    el('div', { class: 'row-series-warn-actions' }, [
      el('button', {
        type: 'button',
        class: 'mini-btn danger-mini',
        text: 'Delete everything',
        onclick: (event) => {
          event.stopPropagation();
          deleteReminderInline(reminder, row);
        },
      }),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Cancel',
        onclick: (event) => {
          event.stopPropagation();
          panel.remove();
          resetRowDelete(button);
          resetSwipe(row);
        },
      }),
    ]),
  ]);
  // Clicks inside the warning must never open the editor or re-close the swipe.
  panel.addEventListener('click', (event) => event.stopPropagation());
  body.append(panel);
}

function updateViewCount() {
  if (state.search) return;
  const count = $$('#content .reminder').length;
  setPulseText($('#view-count'), count ? String(count) : '');
}

function cleanupRemovedRow(row) {
  const view = state.view;
  const content = $('#content');
  const section = row.closest('.completed-section');
  const group = row.closest('.reminder-group');
  row.remove();
  if (group && !group.querySelector('.reminder')) {
    const title = group.previousElementSibling;
    if (title && title.classList.contains('group-title')) title.remove();
    group.remove();
  }
  if (section && !section.querySelector('.reminder')) section.remove();

  // A folder's completed view is not an empty open folder. Never derive its
  // copy from the open items, and return to the open view automatically when
  // the last completed row is removed.
  if (state.showCompleted && typeof view === 'number') {
    if (!completedInList(view).length) {
      state.showCompleted = false;
      renderMain();
      return;
    }
    updateViewCount();
    syncCompletedFilter();
    return;
  }

  const rowCount = content.querySelectorAll('.reminder').length;
  if (typeof view === 'number') {
    const activeGroup = Array.from(content.children)
      .find((node) => node.classList.contains('reminder-group'));
    const hasActive = Boolean(activeGroup && activeGroup.querySelector('.reminder'));
    if (!hasActive && !content.querySelector('.empty')) {
      const empty = emptyState(view);
      const completed = content.querySelector('.completed-section');
      if (completed) content.insertBefore(empty, completed);
      else content.append(empty);
    }
  } else if (view === 'completed' && !rowCount) {
    const note = content.querySelector('.completed-retention.generic');
    if (note) note.remove();
    if (!content.querySelector('.empty')) content.append(emptyState('completed'));
  } else if (!rowCount && !content.querySelector('.empty')) {
    content.append(emptyState(view));
  }
  updateViewCount();
  syncCompletedFilter();
}

function removeReminderLocally(reminder, row) {
  const index = state.reminders.findIndex((item) => item.id === reminder.id);
  if (index !== -1) state.reminders.splice(index, 1);
  const list = state.lists.find((item) => item.id === reminder.list_id);
  if (list) {
    if (reminder.completed) {
      list.done_count = Math.max(0, (list.done_count || 0) - 1);
      const completed = reminder.completed_at ? new Date(reminder.completed_at).getTime() : NaN;
      if (Number.isFinite(completed) && completed >= Date.now() - 30 * 24 * 60 * 60 * 1000) {
        list.done_count_30d = Math.max(0, (list.done_count_30d || 0) - 1);
      }
    } else {
      list.count = Math.max(0, (list.count || 0) - 1);
    }
  }
  cleanupRemovedRow(row);
  renderSidebar();
  updateBadge();
}

function restoreDeletingRow(row) {
  if (!row) return;
  row.classList.remove('removing');
  row.style.height = '';
  row.style.opacity = '';
  const content = swipeContentOf(row);
  if (content) content.style.transform = '';
  delete row.dataset.deleting;
  resetSwipe(row);
  const deleteButton = row.querySelector('.row-delete');
  if (deleteButton) resetRowDelete(deleteButton);
}

function deleteReminderInline(reminder, row) {
  if (!row || row.dataset.deleting) return;
  row.dataset.deleting = '1';
  const scroller = screenScroller();
  const startTop = scroller ? scroller.scrollTop : 0;
  const viewAtStart = state.view;
  const searchAtStart = Boolean(state.search);
  // Stop the browser from compensating for the collapsing row's height; that
  // is what nudged the row above by a pixel before it settled.
  document.documentElement.classList.add('deleting-row');
  const restoreScroll = () => {
    if (!scroller) return;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(startTop, max);
  };
  const canUpdateLocally = () => !searchAtStart && !state.search
    && state.view === viewAtStart && row.isConnected;
  const content = swipeContentOf(row);
  const height = row.offsetHeight;
  row.style.height = `${height}px`;
  row.classList.add('removing');
  if (content) content.style.transform = 'translateX(-100%)';
  requestAnimationFrame(() => {
    row.style.height = '0px';
    row.style.opacity = '0';
  });
  setTimeout(async () => {
    try {
      await api('/api/reminders/' + reminder.id, { method: 'DELETE' });
      state.storage = null;
      if (canUpdateLocally()) {
        removeReminderLocally(reminder, row);
        toast('Item moved to Trash', 'Undo', () => undoTrash('reminders', reminder.id));
      } else {
        await loadState();
        requestRowAnimation();
        render();
        restoreScroll();
        toast('Item moved to Trash', 'Undo', () => undoTrash('reminders', reminder.id));
      }
    } catch (err) {
      if (canUpdateLocally()) {
        restoreDeletingRow(row);
      } else {
        await loadState();
        render();
        restoreScroll();
      }
      toast(err.message);
    } finally {
      document.documentElement.classList.remove('deleting-row');
    }
  }, 230);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/* ---------------- Reminder actions ---------------- */

// One in-flight completion per item: a rapid double-tap must not send two
// PATCHes (for recurring series the second tap used to advance the series
// twice, silently skipping an occurrence).
const completingInFlight = new Map();
const progressInFlight = new Map();
const progressStatusSync = window.WorkspaceStatusSync.createStatusSync();

/* ---------------- Item status menu ---------------- */

let statusMenuEl = null;
let statusMenuClose = null;

function closeStatusMenu(restoreFocus = false) {
  if (!statusMenuEl) return;
  const { anchor } = statusMenuEl;
  statusMenuEl.remove();
  statusMenuEl = null;
  if (statusMenuClose) statusMenuClose();
  statusMenuClose = null;
  if (anchor) {
    anchor.setAttribute('aria-expanded', 'false');
    if (restoreFocus && document.contains(anchor)) anchor.focus();
  }
}

function statusCheckLabel(inProgress) {
  return inProgress ? 'In progress. Change status' : 'Not started. Change status';
}

function applyStatusRowState(row, inProgress) {
  if (!row) return;
  row.classList.toggle('in-progress', Boolean(inProgress));
  const check = row.querySelector('.check');
  if (check) check.setAttribute('aria-label', statusCheckLabel(inProgress));
}

function applyStatusRows(id, inProgress) {
  $$(`.reminder[data-reminder-id="${id}"]`).forEach((row) => applyStatusRowState(row, inProgress));
}

function setLocalInProgress(id, value) {
  const found = findReminder(id);
  const stamp = value ? (found && found.in_progress_at) || new Date().toISOString() : null;
  const apply = (item) => {
    if (item && item.id === id) item.in_progress_at = stamp;
  };
  state.reminders.forEach(apply);
  (state.searchOpen || []).forEach(apply);
  (state.searchCompleted || []).forEach(apply);
}

async function setReminderInProgress(reminder, value) {
  closeStatusMenu();
  const id = reminder.id;
  const wanted = Boolean(value) && !reminder.completed;
  const real = Boolean(reminder.in_progress_at) && !reminder.completed;
  const outcome = await progressStatusSync.run(id, {
    optimistic() {
      progressInFlight.set(id, { value: wanted, settled: false });
      applyStatusRows(id, wanted);
    },
    request: () => api('/api/reminders/' + id, {
      method: 'PATCH',
      body: { in_progress: wanted },
    }),
    commit() {
      setLocalInProgress(id, wanted);
      const entry = progressInFlight.get(id);
      if (entry) entry.settled = true;
      requestRowAnimation();
      render();
    },
    rollback(err) {
      progressInFlight.delete(id);
      applyStatusRows(id, real);
      toast(err.message);
    },
  });
  if (!outcome.skipped) progressInFlight.delete(id);
}

// mode 'hover' is the desktop pill beside the circle; 'menu' is the small
// list under it (tap, click or keyboard). Hover is never the only way in.
function openStatusMenu(reminder, anchor, mode) {
  if (statusMenuEl && statusMenuEl.anchor === anchor && statusMenuEl.mode === mode && mode === 'hover') return;
  const reopen = statusMenuEl && statusMenuEl.anchor === anchor && statusMenuEl.mode === 'menu';
  closeStatusMenu();
  if (reopen) return;
  const inProgress = Boolean(reminder.in_progress_at);
  const menu = el('div', {
    class: 'status-menu' + (mode === 'hover' ? ' inline' : ''),
    role: 'menu',
    'aria-label': 'Item status',
  });
  const add = (label, icon, action) => {
    menu.append(el('button', {
      type: 'button',
      class: 'status-menu-item',
      role: 'menuitem',
      html: ICON(icon, 'ic') + `<span>${escapeHtml(label)}</span>`,
      onclick: (event) => {
        event.stopPropagation();
        closeStatusMenu();
        action();
      },
    }));
  };
  add('Complete', 'done', () => toggleCompleted(reminder, anchor.closest('.reminder')));
  if (inProgress) add('Mark not started', 'notstarted', () => setReminderInProgress(reminder, false));
  else add('Mark in progress', 'progress', () => setReminderInProgress(reminder, true));
  document.body.append(menu);
  menu.anchor = anchor;
  menu.mode = mode;
  statusMenuEl = menu;
  anchor.setAttribute('aria-expanded', 'true');

  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  let left;
  let top;
  if (mode === 'hover') {
    left = rect.right + 4;
    top = rect.top + rect.height / 2 - height / 2;
  } else {
    left = rect.left - 4;
    top = rect.bottom + 8;
  }
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  const onPointerDown = (event) => {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) closeStatusMenu();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeStatusMenu(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...menu.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
    items[(next + items.length) % items.length].focus();
  };
  const onClose = () => closeStatusMenu();
  let hoverCloseTimer = null;
  const cancelHoverClose = () => {
    if (!hoverCloseTimer) return;
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = null;
  };
  const scheduleHoverClose = () => {
    cancelHoverClose();
    hoverCloseTimer = setTimeout(() => {
      hoverCloseTimer = null;
      if (statusMenuEl === menu) closeStatusMenu();
    }, 200);
  };
  const keepHoverOpen = () => cancelHoverClose();
  // The list re-renders while it is open, so the anchor can be replaced under
  // the pointer; watch the pointer instead of relying on mouseleave.
  const onMove = (event) => {
    if (mode !== 'hover') return;
    if (menu.contains(event.target) || anchor.contains(event.target)) {
      keepHoverOpen();
      return;
    }
    const live = document.querySelector(`.reminder[data-reminder-id="${reminder.id}"] .check`);
    if (live && live.contains(event.target)) {
      keepHoverOpen();
      return;
    }
    scheduleHoverClose();
  };
  menu.addEventListener('pointerenter', keepHoverOpen);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointermove', onMove);
  window.addEventListener('scroll', onClose, true);
  window.addEventListener('resize', onClose);
  statusMenuClose = () => {
    cancelHoverClose();
    menu.removeEventListener('pointerenter', keepHoverOpen);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointermove', onMove);
    window.removeEventListener('scroll', onClose, true);
    window.removeEventListener('resize', onClose);
  };
  if (mode === 'menu' && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
    const first = menu.querySelector('button');
    if (first) first.focus();
  }
}

// Keep every local copy of a reminder in step: the main list, both search
// groups, and the per-list counters the sidebar/progress ring read from.
function moveSearchReminder(item, completed, completedAt) {
  if (!state.search || !item) return;
  if (!state.searchTotals) {
    state.searchTotals = {
      open: (state.searchOpen || []).length,
      completed: (state.searchCompleted || []).length,
      notes: (state.searchNotes || []).length,
      docs: (state.searchDocs || []).length,
    };
  }
  const totals = state.searchTotals;
  if (completed) {
    const index = state.searchOpen.findIndex((entry) => entry.id === item.id);
    if (index === -1) return;
    const [entry] = state.searchOpen.splice(index, 1);
    entry.completed = true;
    entry.completed_at = completedAt;
    if (!state.searchCompleted.some((row) => row.id === item.id)) state.searchCompleted.unshift(entry);
    totals.open = Math.max(0, (totals.open || 0) - 1);
    totals.completed = (totals.completed || 0) + 1;
    return;
  }
  const index = state.searchCompleted.findIndex((entry) => entry.id === item.id);
  if (index === -1) return;
  const [entry] = state.searchCompleted.splice(index, 1);
  entry.completed = false;
  entry.completed_at = null;
  if (!state.searchOpen.some((row) => row.id === item.id)) state.searchOpen.unshift(entry);
  totals.completed = Math.max(0, (totals.completed || 0) - 1);
  totals.open = (totals.open || 0) + 1;
}

function updateLocalCompletion(id, completed, completedAt, inProgressAt = null) {
  const current = findReminder(id);
  if (!current) return false;
  const wasCompleted = Boolean(current.completed);
  const previousCompletedAt = current.completed_at || null;
  const list = state.lists.find((item) => item.id === current.list_id);
  const apply = (item) => {
    if (!item || item.id !== id) return;
    item.completed = Boolean(completed);
    item.completed_at = completed ? completedAt : null;
    if (completed) item.in_progress_at = null;
    else item.in_progress_at = inProgressAt;
  };
  state.reminders.forEach(apply);
  (state.searchOpen || []).forEach(apply);
  (state.searchCompleted || []).forEach(apply);

  // Un-completing a search-only history row turns it back into a live item.
  if (!completed && !state.reminders.some((item) => item.id === id)) {
    state.reminders.push({
      ...current,
      completed: false,
      completed_at: null,
      in_progress_at: inProgressAt,
    });
  }

  if (wasCompleted !== Boolean(completed) && list) {
    if (completed) {
      list.count = Math.max(0, (list.count || 0) - 1);
      list.done_count = (list.done_count || 0) + 1;
      list.done_count_30d = (list.done_count_30d || 0) + 1;
    } else {
      list.count = (list.count || 0) + 1;
      list.done_count = Math.max(0, (list.done_count || 0) - 1);
      const finished = previousCompletedAt ? new Date(previousCompletedAt).getTime() : NaN;
      if (Number.isFinite(finished) && finished >= Date.now() - 30 * 24 * 60 * 60 * 1000) {
        list.done_count_30d = Math.max(0, (list.done_count_30d || 0) - 1);
      }
    }
    moveSearchReminder(current, Boolean(completed), completedAt);
  }
  // Invalidate any /api/state request that started before this local edit.
  stateLocalVersion += 1;
  return true;
}

function ensureLocalCompleted(id, completed, completedAt) {
  const item = findReminder(id);
  if (!item || Boolean(item.completed) === Boolean(completed)) return false;
  return updateLocalCompletion(id, completed, completedAt);
}

function mergeCompletionResult(id, result) {
  if (!result) return false;
  // Any /api/state GET that started before this confirmation may predate the
  // PATCH, so make loadState discard it.
  stateLocalVersion += 1;
  const patch = {};
  if (result.reminder && result.reminder.id === id) Object.assign(patch, result.reminder);
  if (Number.isFinite(result.revision)) patch.revision = result.revision;
  // A recurring series stays open and moves to the date the server picked.
  if (result.advanced && result.nextDue) {
    Object.assign(patch, {
      due_at: result.nextDue,
      completed: false,
      completed_at: null,
      in_progress_at: null,
      notified_at: null,
      last_push_at: null,
      push_count: 0,
      snoozed_until: null,
    });
  }
  if (!Object.keys(patch).length) return false;
  const apply = (item) => {
    if (item && item.id === id) Object.assign(item, patch);
  };
  state.reminders.forEach(apply);
  (state.searchOpen || []).forEach(apply);
  (state.searchCompleted || []).forEach(apply);
  return true;
}

function completionToast(result) {
  if (result && result.advanced && result.nextDue) {
    const next = new Date(result.nextDue);
    toast(`Done — next: ${next.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`);
  } else if (result && result.alreadyDone) {
    toast('Already recorded for this date — move the date to a new day to advance');
  }
}

async function toggleCompleted(reminder, row) {
  if (completingInFlight.has(reminder.id)) return;
  const id = reminder.id;
  const current = findReminder(id) || reminder;
  const wasCompleted = Boolean(current.completed);
  const previousCompletedAt = current.completed_at || null;
  const previousInProgressAt = current.in_progress_at || null;
  const next = !wasCompleted;
  const inFlight = {
    mode: wasCompleted ? 'uncompleting' : 'completing',
    settled: false,
  };
  completingInFlight.set(id, inFlight);

  // Recurring series are advanced by the server, so they keep the circle fill
  // while the PATCH runs, then repaint with the next date and reconcile.
  if (isRecurringReminder(current)) {
    if (row) row.classList.add(inFlight.mode);
    try {
      const result = await api('/api/reminders/' + id, {
        method: 'PATCH',
        body: { completed: next },
      });
      mergeCompletionResult(id, result);
      inFlight.settled = true;
      requestRowAnimation(0.72);
      render();
      await loadState();
      render();
      completionToast(result);
    } catch (err) {
      completingInFlight.delete(id);
      $$(`.reminder[data-reminder-id="${id}"]`).forEach((node) => {
        node.classList.remove('completing', 'uncompleting');
      });
      toast(err.message);
    } finally {
      completingInFlight.delete(id);
    }
    return;
  }

  // One-off items move immediately; the network confirms in the background.
  const localCompletedAt = next ? new Date().toISOString() : null;
  updateLocalCompletion(id, next, localCompletedAt);
  requestRowAnimation(0.72);
  render();
  try {
    const result = await api('/api/reminders/' + id, {
      method: 'PATCH',
      body: { completed: next },
    });
    inFlight.settled = true;
    const merged = mergeCompletionResult(id, result);
    // A state reload that started between the tap and this response could
    // still hold the pre-PATCH row; put the confirmed state back if so.
    const corrected = ensureLocalCompleted(id, next, localCompletedAt);
    if (merged || corrected) render();
  } catch (err) {
    // Drop the in-flight marker before repainting, or the row would rebuild
    // with the old "completing" preview class on top of its restored state.
    completingInFlight.delete(id);
    updateLocalCompletion(id, wasCompleted, previousCompletedAt, previousInProgressAt);
    requestRowAnimation(0.72);
    render();
    toast(err.message);
  } finally {
    completingInFlight.delete(id);
  }
}

/* ---------------- Editor ---------------- */

function revealRow(node, visible) {
  if (!node) return;
  node.getAnimations().forEach((animation) => animation.cancel());
  node.style.overflow = '';
  node.style.height = '';
  const currentlyVisible = !node.hidden;
  if (currentlyVisible === visible) {
    node.hidden = !visible;
    return;
  }
  if (visible) {
    node.hidden = false;
    if (MOTION_REDUCED.matches || !node.offsetParent) return;
    const height = node.offsetHeight;
    node.style.overflow = 'hidden';
    const anim = node.animate(
      [{ height: '0px', opacity: 0 }, { height: `${height}px`, opacity: 1 }],
      { duration: 180, easing: 'ease-out' },
    );
    anim.onfinish = () => {
      node.style.overflow = '';
      node.style.height = '';
    };
    return;
  }
  if (MOTION_REDUCED.matches || !node.offsetParent) {
    node.hidden = true;
    return;
  }
  const height = node.offsetHeight;
  node.style.overflow = 'hidden';
  const anim = node.animate(
    [{ height: `${height}px`, opacity: 1 }, { height: '0px', opacity: 0 }],
    { duration: 150, easing: 'ease-out' },
  );
  anim.onfinish = () => {
    node.hidden = true;
    node.style.overflow = '';
    node.style.height = '';
  };
}

function syncDateTimeRows() {
  if ($('#e-time-on').checked) $('#e-date-on').checked = true;
  if (!$('#e-date-on').checked) $('#e-time-on').checked = false;
  if ($('#e-date-on').checked && !$('#e-date').value) $('#e-date').value = localDateValue(new Date());
  if ($('#e-time-on').checked && !$('#e-time').value) {
    $('#e-time').value = (state.settings && state.settings.default_time) || '09:00';
  }
  revealRow($('#e-date-row'), $('#e-date-on').checked);
  revealRow($('#e-time-row'), $('#e-time-on').checked);
  syncModelRows();
}

function updateEditorListVisual() {
  const list = listById(Number($('#e-list').value));
  $('#e-list-icon').style.setProperty('--c', colorVar(list ? list.color : 'blue'));
  $('#e-list-value').textContent = list ? list.name : '';
}

function setScope(scope) {
  state.editScope = scope === 'occurrence' ? 'occurrence' : 'series';
  $('#scope-occurrence').classList.toggle('active', state.editScope === 'occurrence');
  $('#scope-series').classList.toggle('active', state.editScope === 'series');
  $('#scope-occurrence').setAttribute('aria-pressed', state.editScope === 'occurrence' ? 'true' : 'false');
  $('#scope-series').setAttribute('aria-pressed', state.editScope === 'series' ? 'true' : 'false');
  syncEditorSubmit();
}

function syncRepeatRows() {
  const value = $('#e-repeat').value;
  revealRow($('#e-repeat-custom'), value === 'custom');
  $('#e-repeat-value').textContent = value === 'custom'
    ? `Every ${Math.max(1, Number($('#e-repeat-interval').value) || 1)} ${$('#e-repeat-unit').value}`
    : repeatLabel({ type: value, interval: 1 });
  const editing = Boolean(state.editingId);
  const recurring = value !== 'none';
  revealRow($('#completed-row'), editing && !recurring);
  revealRow($('#series-section'), editing && recurring);
}

function syncRecordRows() {
  const reminder = state.editingId
    ? findReminder(state.editingId)
    : null;
  const added = reminder ? formatRecordDate(reminder.created_at) : '';
  revealRow($('#e-added-row'), Boolean(added));
  $('#e-added-value').textContent = added;
  const completed = reminder && reminder.completed && $('#e-completed').checked
    ? formatRecordDate(reminder.completed_at)
    : '';
  revealRow($('#e-completed-date-row'), Boolean(completed));
  $('#e-completed-value').textContent = completed;
}

function renderSettingsZones(selected) {
  const select = $('#set-default-zone');
  if (!select) return;
  select.replaceChildren();
  select.append(el('option', { value: '', text: 'Device time zone' }));
  const zones = availableZones();
  for (const zone of zones) select.append(el('option', { value: zone, text: zone.replace(/_/g, ' ') }));
  const current = selected ? canonicalZone(selected) : '';
  if (current && !zones.includes(current)) {
    select.append(el('option', { value: current, text: current.replace(/_/g, ' ') }));
  }
  select.value = current;
}

function buildZoneOptions(selected) {
  const select = $('#e-zone');
  select.replaceChildren();
  const zones = availableZones();
  for (const zone of zones) {
    select.append(el('option', { value: zone, text: zone.replace(/_/g, ' ') }));
  }
  const current = selected ? canonicalZone(selected) : '';
  if (current && !zones.includes(current)) {
    select.append(el('option', { value: current, text: current.replace(/_/g, ' ') }));
  }
  select.value = current || zones[0] || 'UTC';
  updateZoneVisual();
}

function updateZoneVisual() {
  const value = $('#e-zone').value || '';
  $('#e-zone-value').textContent = value ? value.replace(/_/g, ' ') : 'Choose a time zone';
}

function syncModelRows() {
  const model = $('#e-model').value;
  $('#e-model-value').textContent = model === 'floating'
    ? 'My local time (Floating)' : 'Specific timezone';
  updateZoneVisual();
  // The time model only matters once a clock time exists; a date-only item
  // just asks for a date, so the choice stays out of the way.
  const timeOn = $('#e-time-on').checked;
  revealRow($('#e-model-row'), timeOn);
  revealRow($('#e-zone-row'), timeOn && model === 'anchored');
  const hint = $('#e-model-hint');
  if (!timeOn) {
    hint.hidden = true;
    return;
  }
  if (model === 'floating') {
    const synced = (state.settings && state.settings.device_zone) || '';
    hint.hidden = false;
    hint.textContent = synced
      ? `Follows the last confirmed device zone (${synced}). Travel without opening the app cannot move it.`
      : 'Follows the last confirmed device zone once a device reports it.';
  } else if (model === 'anchored') {
    hint.hidden = false;
    hint.textContent = `Always fires at that clock time in ${$('#e-zone').value || 'the chosen zone'}.`;
  } else {
    hint.hidden = true;
  }
}

// Any manual touch of the Date/Time/Repeat controls wins over the
// natural-language autofill: your edits are never overwritten.
function markScheduleManual() {
  scheduleLocked = true;
  parseSuggestion = null;
  parseAppliedSnapshot = null;
  hideParseChip();
}

function onRepeatChange(manual = true) {
  syncRepeatRows();
  if (manual) markScheduleManual();
  if ($('#e-repeat').value !== 'none' && !$('#e-date-on').checked) {
    $('#e-date-on').checked = true;
    syncDateTimeRows();
  }
}

function syncSnoozeRow() {
  const reminder = state.editingId
    ? findReminder(state.editingId)
    : null;
  const row = $('#snooze-row');
  if (!reminder || !reminder.due_at) {
    row.hidden = true;
    return;
  }
  row.hidden = false;
  if (pendingSnooze === 'unsnooze') {
    $('#e-snooze-label').textContent = 'Snooze off (staged)';
    $('#e-snooze-btn').textContent = 'Unstage';
  } else if (pendingSnooze === 'snooze') {
    $('#e-snooze-label').textContent = 'Snooze 1h (staged)';
    $('#e-snooze-btn').textContent = 'Unstage';
  } else if (isSnoozed(reminder)) {
    $('#e-snooze-label').textContent = snoozeLabel(reminder.snoozed_until);
    $('#e-snooze-btn').textContent = 'Cancel';
  } else {
    $('#e-snooze-label').textContent = 'Snooze';
    $('#e-snooze-btn').textContent = 'Snooze 1h';
  }
}

async function toggleEditorSnooze() {
  const reminder = findReminder(state.editingId);
  if (!reminder) return;
  // Staged like history undos: tapping records intent, Save applies it.
  const want = isSnoozed(reminder) ? 'unsnooze' : 'snooze';
  pendingSnooze = (pendingSnooze === want) ? null : want;
  syncSnoozeRow();
  syncEditorSubmit();
}

async function skipCurrentOccurrence() {
  if (!state.editingId) return;
  try {
    const result = await api('/api/reminders/' + state.editingId + '/skip', { method: 'POST' });
    closeSheet('#editor');
    await loadState();
    render();
    const next = new Date(result.nextDue);
    toast(`Skipped — next: ${next.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`);
  } catch (err) {
    toast(err.message);
  }
}

function formatOccurrenceDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

async function loadHistory(id) {
  const wrap = $('#e-history');
  wrap.replaceChildren();
  state.editingOccurrences = [];
  try {
    const data = await api('/api/reminders/' + id + '/occurrences');
    const rows = data.occurrences || [];
    state.editingOccurrences = rows;
    if (!rows.length) {
      wrap.append(el('p', { class: 'history-empty', text: 'No completions or skips yet.' }));
    } else {
      wrap.append(el('p', { class: 'history-title', text: 'History' }));
    }
    for (const occurrence of rows) {
      const label = occurrence.status === 'completed' ? 'Done'
        : occurrence.status === 'skipped' ? 'Skipped' : 'Edited';
      const row = el('div', { class: 'history-row' }, [
        el('span', { class: 'history-status', text: label }),
        el('span', { class: 'history-date', text: formatOccurrenceDate(occurrence.occurrence_at) }),
      ]);
      if (occurrence.status === 'skipped') {
        if (isOpStaged('unskip', occurrence.occurrence_at)) row.classList.add('history-staged');
        row.append(historyUndoButton(id, 'unskip', occurrence.occurrence_at, 'Undo skip', row));
      }
      if (occurrence.status === 'completed') {
        if (isOpStaged('uncomplete', occurrence.occurrence_at)) row.classList.add('history-staged');
        row.append(historyUndoButton(id, 'uncomplete', occurrence.occurrence_at, 'Undo', row));
      }
      wrap.append(row);
    }
    wrap.hidden = false;
    syncDateHistoryHint();
  } catch {
    wrap.hidden = true;
  }
}

// Warn when the editor's picked date lands on an already-completed
// occurrence: completing will re-record it and move the series forward (the
// old "nothing happens" dead end is gone server-side, but the date may not
// be what the user expects). The candidate instant mirrors saveEditor's
// construction exactly (default time, preserved date-only instant).
function editorPickedDueISO() {
  if (!$('#e-date-on').checked || !$('#e-date').value) return null;
  const [year, month, day] = $('#e-date').value.split('-').map(Number);
  if ($('#e-time-on').checked && $('#e-time').value) {
    const [hours, minutes] = $('#e-time').value.split(':').map(Number);
    return new Date(year, month - 1, day, hours, minutes).toISOString();
  }
  const [defHours, defMinutes] = String((state.settings && state.settings.default_time) || '09:00').split(':').map(Number);
  let dueAt = new Date(year, month - 1, day, defHours, defMinutes).toISOString();
  const current = state.editingId ? findReminder(state.editingId) : null;
  if (current && current.due_at && !current.has_time
    && $('#e-date').value === localDateValue(new Date(current.due_at))) {
    dueAt = current.due_at;
  }
  return dueAt;
}

function syncDateHistoryHint() {
  const hint = $('#e-date-history-hint');
  if (!hint) return;
  // Zero-shift rule: when the series section is open, the line always keeps
  // its space (visibility, not display) so showing/hiding the warning never
  // moves the rows below. Otherwise the element stays out of layout entirely.
  if (!state.editingId || $('#series-section').hidden) {
    hint.style.display = 'none';
    return;
  }
  hint.style.display = '';
  hint.style.visibility = 'hidden';
  const candidate = editorPickedDueISO();
  if (!candidate) return;
  const match = (state.editingOccurrences || []).some((o) => o.status === 'completed' && o.occurrence_at === candidate);
  if (match) {
    hint.textContent = 'Already completed — completing again moves to the next date.';
    hint.style.visibility = 'visible';
  }
}

// Pending occurrence ops: history undos (and the editor snooze toggle) are
// STAGED, not applied. Tapping one only records intent ({kind,
// occurrence_at}); Save applies them first (newest first, so the server's
// most-recent-first rule is satisfied), then the field PATCH. Cancel or
// closing the sheet drops the list — nothing was ever sent. The list is tiny
// (history is capped at 25 rows), so staging any number of undos is trivial.
let pendingOccurrenceOps = [];
let pendingSnooze = null; // null | 'snooze' | 'unsnooze'

function isOpStaged(kind, occurrenceAt) {
  return pendingOccurrenceOps.some((o) => o.kind === kind
    && (o.occurrence_at || null) === (occurrenceAt || null));
}

function historyUndoButton(id, kind, occurrenceAt, label, row) {
  const staged = isOpStaged(kind, occurrenceAt);
  const btn = el('button', {
    class: 'history-undo' + (staged ? ' staged' : ''),
    type: 'button',
    text: staged ? 'Staged ✓' : label,
  });
  btn.title = staged ? 'Staged — tap to unstage, Save to apply' : 'Stage this undo — applies when you Save';
  btn.addEventListener('click', (e) => toggleStagedOp(kind, id, occurrenceAt, e.currentTarget, row));
  return btn;
}

function toggleStagedOp(kind, id, occurrenceAt, btn, row) {
  // Sequence is enforced HERE, at tap time — never silently staged for a
  // surprise at Save. A completion can only stage when every newer completed
  // occurrence is already staged (those undo first at Save, so the server's
  // most-recent-first rule is satisfied). Skips have no order rule.
  if (kind === 'uncomplete') {
    const blocked = (state.editingOccurrences || []).some((o) =>
      o.status === 'completed' && o.occurrence_at > occurrenceAt
      && !isOpStaged('uncomplete', o.occurrence_at));
    if (blocked) {
      toast('Undo the most recent completion first');
      return;
    }
  }
  const i = pendingOccurrenceOps.findIndex((o) => o.kind === kind
    && (o.occurrence_at || null) === (occurrenceAt || null));
  if (i >= 0) {
    pendingOccurrenceOps.splice(i, 1);
  } else {
    if (state.editScope === 'occurrence') {
      setScope('series');
      toast('Switched to Whole series — staged undos apply to the series');
    }
    pendingOccurrenceOps.push({ kind, occurrence_at: occurrenceAt });
  }
  // Paint this row in place: no list re-fetch, no rebuild, no scroll jump.
  const staged = isOpStaged(kind, occurrenceAt);
  if (row) row.classList.toggle('history-staged', staged);
  if (btn) {
    btn.classList.toggle('staged', staged);
    btn.textContent = staged ? 'Staged ✓' : (kind === 'unskip' ? 'Undo skip' : 'Undo');
    btn.title = staged ? 'Staged — tap to unstage, Save to apply' : 'Stage this undo — applies when you Save';
  }
  syncStagedDate(id);
  syncDateHistoryHint();
  syncEditorSubmit();
}

// The date field previews the outcome: the earliest staged date wins (each
// undo moves the series back only when earlier), so the field shows the
// minimum of the server date and the staged dates.
function syncStagedDate(id) {
  const reminder = findReminder(id);
  if (!reminder || !reminder.due_at) return;
  let iso = reminder.due_at;
  for (const o of pendingOccurrenceOps) {
    if (o.occurrence_at && o.occurrence_at < iso) iso = o.occurrence_at;
  }
  const d = new Date(iso);
  $('#e-date-on').checked = true;
  $('#e-date').value = localDateValue(d);
  if (reminder.has_time) {
    $('#e-time-on').checked = true;
    $('#e-time').value = localTimeValue(d);
  }
  syncDateTimeRows();
}

// Apply staged ops newest-first (LIFO — the server refuses anything else),
// then the staged snooze toggle. Applied ops leave the list as they land;
// on the first failure the rest stay staged and the error propagates.
async function applyPendingOps(id) {
  const ops = [...pendingOccurrenceOps]
    .sort((a, b) => ((a.occurrence_at || '') < (b.occurrence_at || '') ? 1 : -1));
  for (const op of ops) {
    const route = op.kind === 'unskip' ? 'unskip' : 'uncomplete';
    await api('/api/reminders/' + id + '/' + route, {
      method: 'POST',
      body: { occurrence_at: op.occurrence_at },
    });
    pendingOccurrenceOps.splice(pendingOccurrenceOps.indexOf(op), 1);
  }
  if (pendingSnooze) {
    const want = pendingSnooze;
    await api('/api/reminders/' + id + '/snooze', {
      method: 'POST',
      body: want === 'snooze' ? { hours: 1 } : { clear: true },
    });
    pendingSnooze = null;
  }
}

// A new item asks for a name and nothing else: notes, date, time, repeat
// and list options stay behind More options until asked for. Editing an
// existing item always shows everything.
let editorSnapshot = null;

// Only compare values that the save actually sends: inactive date/time, the
// custom-repeat inputs when repeat is off, and the zone when the model is not
// anchored should not make the form look dirty.
function editorValues() {
  const dateOn = $('#e-date-on').checked;
  const timeOn = $('#e-time-on').checked;
  const repeat = $('#e-repeat').value;
  const model = $('#e-model').value;
  return {
    title: $('#e-title').value.trim(),
    notes: inlineFieldValue($('#e-notes')).trim(),
    notesHtml: richReminderHtml($('#e-notes')),
    list: $('#e-list').value,
    dateOn,
    date: dateOn ? $('#e-date').value : '',
    timeOn,
    time: dateOn && timeOn ? $('#e-time').value : '',
    urgent: $('#e-urgent').checked,
    repeat,
    repeatInterval: repeat === 'custom' ? $('#e-repeat-interval').value : '',
    repeatUnit: repeat === 'custom' ? $('#e-repeat-unit').value : '',
    model,
    zone: model === 'anchored' ? $('#e-zone').value : '',
    completed: $('#e-completed').checked,
    scope: $('#series-section').hidden ? '' : state.editScope,
  };
}

function editorIsDirty() {
  if (pendingOccurrenceOps.length || pendingSnooze) return true;
  if (state.editorPendingFiles.length || state.editorRemovedFiles.length) return true;
  if (!editorSnapshot) return false;
  const current = editorValues();
  return Object.keys(current).some((key) => current[key] !== editorSnapshot[key]);
}

function editorCanSubmit() {
  if (state.editorSaving) return false;
  if (!$('#e-title').value.trim()) return false;
  return state.editingId ? editorIsDirty() : true;
}

function syncEditorSubmit() {
  const submit = $('#editor-submit');
  if (submit) submit.disabled = !editorCanSubmit();
}

const MIN_SUBMIT_FEEDBACK_MS = 700;

async function settleSubmit(startedAt) {
  const remaining = MIN_SUBMIT_FEEDBACK_MS - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

function setEditorSubmitting(active) {
  state.editorSaving = active;
  const submit = $('#editor-submit');
  const form = $('#editor-form');
  submit.textContent = active
    ? (state.editingId ? 'Saving...' : 'Adding...')
    : (state.editingId ? 'Save' : 'Add');
  if (active) {
    form.setAttribute('aria-busy', 'true');
    submit.disabled = true;
  } else {
    form.removeAttribute('aria-busy');
    syncEditorSubmit();
  }
}

function setEditorMode(editing) {
  $('#editor').classList.toggle('is-new', !editing);
  const quick = $('#e-quick-actions');
  const more = $('#e-more');
  const toggle = $('#e-more-toggle');
  clearTimeout(more._hideTimer);
  const submit = $('#editor-submit');
  submit.textContent = editing ? 'Save' : 'Add';
  submit.setAttribute('aria-label', editing ? 'Save item' : 'Add item');
  if (editing) {
    quick.hidden = true;
    more.hidden = false;
    more.classList.add('expanded');
    $('#e-title').setAttribute('enterkeyhint', 'enter');
  } else {
    quick.hidden = false;
    more.hidden = true;
    more.classList.remove('expanded');
    toggle.setAttribute('aria-expanded', 'false');
    $('#e-more-label').textContent = 'More options';
    $('#e-title').setAttribute('enterkeyhint', 'done');
  }
}

function toggleEditorMore() {
  const more = $('#e-more');
  const toggle = $('#e-more-toggle');
  const expanded = toggle.getAttribute('aria-expanded') === 'true';
  clearTimeout(more._hideTimer);
  if (expanded) {
    toggle.setAttribute('aria-expanded', 'false');
    $('#e-more-label').textContent = 'More options';
    more.classList.remove('expanded');
    // Hide for keyboard/screen-reader users once the collapse has played.
    more._hideTimer = setTimeout(() => {
      if (toggle.getAttribute('aria-expanded') === 'false') more.hidden = true;
    }, 260);
  } else {
    toggle.setAttribute('aria-expanded', 'true');
    $('#e-more-label').textContent = 'Fewer options';
    more.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => more.classList.add('expanded')));
    setTimeout(() => autoGrowNotes(), 260);
  }
}

function attachmentRow(file, onRemove, gallery = null) {
  const row = el('div', { class: 'attach-item' });
  const previewImage = Boolean(file.id) && isPreviewableImage(file.name);
  const previewPdf = Boolean(file.id) && isPreviewablePdf(file.name);
  const previewable = previewImage || previewPdf;
  const icon = previewImage || previewPdf ? docIconForName(file.name) : 'files';
  if (previewable) {
    row.append(makeFileDraggable(el('button', {
      type: 'button',
      class: 'attach-preview',
      title: `Preview ${file.name} · drag out to copy`,
      'aria-label': `Preview ${file.name}`,
      onclick: (event) => {
        event.stopPropagation();
        if (previewPdf) openPdfPreview(file);
        else openImagePreview(file, gallery);
      },
    }, [
      el('span', { html: ICON(icon, 'ic') }),
      el('span', { class: 'attach-name', text: file.name }),
    ]), file));
  } else {
    const fileIcon = el('span', { html: ICON(icon, 'ic'), title: 'Drag out to copy file' });
    const fileName = el('span', { class: 'attach-name', text: file.name, title: 'Drag out to copy file' });
    makeFileDraggable(fileIcon, file);
    makeFileDraggable(fileName, file);
    row.append(fileIcon, fileName);
  }
  row.append(el('span', { class: 'attach-size', text: formatBytes(file.size) }));
  if (file.id) {
    row.append(makeFileDraggable(el('a', {
      class: 'attach-download',
      href: '/api/files/' + file.id,
      download: file.name,
      title: `Download ${file.name} · drag out to copy`,
      'aria-label': `Download ${file.name}`,
      html: ICON('download', 'ic'),
    }), file));
  }
  row.append(el('button', {
    type: 'button',
    class: 'attach-remove',
    'aria-label': `Remove ${file.name}`,
    html: ICON('x', 'ic'),
    onclick: onRemove,
  }));
  return row;
}

function renderEditorAttachments() {
  const wrap = $('#e-attachments');
  wrap.replaceChildren();
  const existing = state.editingId
    ? attachmentsFor('reminder', state.editingId).filter((file) => !state.editorRemovedFiles.includes(file.id))
    : [];
  const imageGallery = existing.filter((file) => isPreviewableImage(file.name));
  for (const file of existing) {
    wrap.append(attachmentRow(file, () => {
      state.editorRemovedFiles.push(file.id);
      renderEditorAttachments();
    }, imageGallery));
  }
  for (const file of state.editorPendingFiles) {
    wrap.append(attachmentRow(file, () => {
      state.editorPendingFiles = state.editorPendingFiles.filter((item) => item !== file);
      renderEditorAttachments();
    }));
  }
  if (!wrap.childElementCount) wrap.append(el('p', { class: 'notify-hint', text: 'No attachments.' }));
  syncEditorSubmit();
}

function openEditor(id) {
  const reminder = id ? findReminder(id) : null;
  if (!foldersFor('reminders').length) {
    toast('Create a folder first');
    openListSheet(null);
    return;
  }

  clearTimeout(parseTimer);
  scheduleLocked = false;
  parseSuggestion = null;
  parseAppliedSnapshot = null;
  hideParseChip();

  state.editingId = reminder ? reminder.id : null;
  state.editorPendingFiles = [];
  state.editorRemovedFiles = [];
  pendingOccurrenceOps = [];
  pendingSnooze = null;
  resetEditorDelete();
  $('#editor-heading').textContent = reminder ? 'Edit Item' : 'New Item';
  $('#e-title').value = reminder ? reminder.title : '';
  clearFieldError($('#e-title'), $('#e-title-error'));
  const reminderNoteEditor = richEditorFor($('#e-notes'));
  resetRichEditor(reminderNoteEditor);
  if (reminder && reminder.notes_html) $('#e-notes').innerHTML = normalizeNoteHtml(reminder.notes_html);
  else setRichPlainText($('#e-notes'), reminder ? reminder.notes : '');
  syncTableResizeHandles(reminderNoteEditor);

  const select = $('#e-list');
  select.replaceChildren();
  for (const list of foldersFor('reminders')) {
    select.append(el('option', { value: String(list.id), text: list.name }));
  }
  select.value = String(reminder ? reminder.list_id : defaultListId());
  updateEditorListVisual();
  renderEditorAttachments();

  const due = reminder && reminder.due_at ? new Date(reminder.due_at) : null;
  $('#e-date-on').checked = Boolean(due);
  $('#e-time-on').checked = Boolean(due && reminder.has_time);
  $('#e-date').value = due ? localDateValue(due) : '';
  $('#e-time').value = due && reminder.has_time ? localTimeValue(due) : '';
  $('#e-urgent').checked = Boolean(reminder && reminder.urgent);
  syncDateTimeRows();

  const rule = parseRuleClient(reminder ? reminder.repeat_rule : 'none');
  if (rule.type === 'custom') {
    $('#e-repeat').value = 'custom';
    $('#e-repeat-interval').value = rule.interval || 2;
    $('#e-repeat-unit').value = rule.unit || 'days';
  } else {
    $('#e-repeat').value = rule.type;
  }
  // The editor offers Floating and Anchored only; anything older (a Fixed
  // item from an old backup) opens as Floating.
  $('#e-model').value = reminder && reminder.time_model === 'anchored'
    ? 'anchored'
    : (!reminder && state.settings && state.settings.default_time_model === 'anchored')
      ? 'anchored'
      : 'floating';
  buildZoneOptions(reminder
    ? reminder.time_zone
    : ((state.settings && state.settings.default_time_zone) || deviceZone()));
  setScope('series');
  syncRepeatRows();
  syncModelRows();

  const editing = Boolean(reminder);
  $('#editor').classList.toggle('is-editing', editing);
  setEditorMode(editing);
  $('#e-completed').checked = editing && reminder.completed;
  syncRecordRows();
  $('#e-delete').hidden = !editing;
  renderEditorLinks();
  syncSnoozeRow();
  $('#e-history').hidden = true;
  if (editing && rule.type !== 'none') loadHistory(reminder.id);
  editorSnapshot = editorValues();
  syncEditorSubmit();

  openSheet('#editor');
  setTimeout(() => {
    autoGrowTitle();
    autoGrowNotes();
    $('#e-title').focus();
  }, 80);
}

async function saveEditor(event) {
  event.preventDefault();
  if (state.editorSaving) return; // already saving - ignore double Enter/Add
  const titleInput = $('#e-title');
  const title = titleInput.value.trim();
  if (!title) {
    showFieldError(titleInput, $('#e-title-error'), 'Title is required');
    return;
  }
  clearFieldError(titleInput, $('#e-title-error'));

  const listId = Number($('#e-list').value);
  const dateOn = $('#e-date-on').checked;
  const timeOn = $('#e-time-on').checked;
  const dateValue = dateOn ? $('#e-date').value : '';
  const timeValue = timeOn ? $('#e-time').value : '';
  if (dateOn && !dateValue) return toast('Choose a date');
  if (timeOn && !dateValue) return toast('Choose a date for the time');

  let dueAt = null;
  let hasTime = 0;
  const current = state.editingId
    ? findReminder(state.editingId)
    : null;
  if (dateValue) {
    const [year, month, day] = dateValue.split('-').map(Number);
    if (timeOn && timeValue) {
      const [hours, minutes] = timeValue.split(':').map(Number);
      dueAt = new Date(year, month - 1, day, hours, minutes).toISOString();
      hasTime = 1;
    } else {
      const [defHours, defMinutes] = String((state.settings && state.settings.default_time) || '09:00').split(':').map(Number);
      dueAt = new Date(year, month - 1, day, defHours, defMinutes).toISOString();
      // Date-only items hide their stored timestamp (09:00 of the saved
      // day). Editing the title must not silently rewrite it to the
      // current default: keep the stored instant unless the user changed
      // the date the editor is showing.
      if (current && current.due_at && !current.has_time
        && dateValue === localDateValue(new Date(current.due_at))) {
        dueAt = current.due_at;
      }
    }
  }

  const repeatValue = $('#e-repeat').value;
  let repeatRule = 'none';
  if (repeatValue !== 'none') {
    if (!dateOn) return toast('Repeating items need a date');
    if (repeatValue === 'custom') {
      const interval = Math.max(1, Math.min(366, Number($('#e-repeat-interval').value) || 1));
      repeatRule = { type: 'custom', interval, unit: $('#e-repeat-unit').value };
    } else {
      repeatRule = { type: repeatValue, interval: 1 };
    }
  }

  const model = $('#e-model').value;
  const editingSeries = current && parseRuleClient(current.repeat_rule).type !== 'none';
  // Staged undos are series-level by definition; scope toggles can't split them.
  const scope = (editingSeries && !pendingOccurrenceOps.length && !pendingSnooze) ? state.editScope : 'series';
  const body = {
    title,
    notes: inlineFieldValue($('#e-notes')),
    notes_html: richReminderHtml($('#e-notes')),
    list_id: listId,
    urgent: $('#e-urgent').checked,
    device_zone: deviceZone(),
  };
  if (scope === 'occurrence') {
    // Occurrence-only edits carry just the overridden fields; date changes
    // always go through the series path (the server enforces this too).
    // device_zone is a series-mode settings echo — occurrence scope rejects it.
    delete body.device_zone;
    body.scope = 'occurrence';
  } else {
    body.due_at = dueAt;
    body.has_time = hasTime;
    body.repeat_rule = repeatRule;
    body.time_model = model;
    body.time_zone = model === 'anchored' ? $('#e-zone').value : (model === 'floating' ? deviceZone() || null : null);
    // Recurring series are never marked completed — completing advances them.
    if (!editingSeries) body.completed = $('#e-completed').checked;
  }

  const startedAt = Date.now();
  setEditorSubmitting(true);
  let savedId = state.editingId;
  try {
    if (state.editingId) {
      // Staged occurrence undos (and the snooze toggle) apply first, newest
      // first; then the field PATCH lands on top. A mid-way failure keeps
      // the sheet open with the remaining ops still staged.
      const stagedCount = pendingOccurrenceOps.length + (pendingSnooze ? 1 : 0);
      if (stagedCount) await applyPendingOps(state.editingId);
      await api('/api/reminders/' + state.editingId, { method: 'PATCH', body });
      if (stagedCount) {
        toast(`Saved — ${stagedCount} staged change${stagedCount === 1 ? '' : 's'} applied`);
      }
    } else {
      const created = await api('/api/reminders', { method: 'POST', body });
      savedId = created && created.id ? created.id : null;
      state.justAddedId = savedId;
    }
    if (savedId) {
      for (const fileId of state.editorRemovedFiles) {
        await api('/api/attachments/' + fileId, { method: 'DELETE' });
      }
      if (state.editorPendingFiles.length) {
        await uploadFiles('/api/reminders/' + savedId + '/attachments', state.editorPendingFiles);
      }
    }
    state.editorPendingFiles = [];
    state.editorRemovedFiles = [];
    state.storage = null;
    setLastList(listId);
    await settleSubmit(startedAt);
    closeSheet('#editor');
    await loadState();
    requestRowAnimation();
    render();
  } catch (err) {
    // Sheet stays open with the fields intact, so nothing typed is lost.
    toast(err.message);
  } finally {
    setEditorSubmitting(false);
  }
}

/* ---------------- Natural-language quick add ---------------- */

let parseTimer = null;
let parseSeq = 0;
let parseSuggestion = null;
let parseAppliedSnapshot = null;
let scheduleLocked = false;

function hideParseChip() {
  $('#e-parse-chip').hidden = true;
}

function scheduleParse() {
  clearTimeout(parseTimer);
  parseTimer = setTimeout(runParse, 450);
}

async function runParse() {
  const text = $('#e-title').value;
  if ($('#editor').hidden || scheduleLocked) return;
  if (text.trim().length < 3) {
    parseSuggestion = null;
    parseAppliedSnapshot = null;
    hideParseChip();
    return;
  }
  const seq = ++parseSeq;
  let result;
  try {
    result = await api('/api/parse', { method: 'POST', body: { text, timeZone: deviceZone() } });
  } catch {
    // Offline: clear a stale suggestion rather than showing one for old text.
    parseSuggestion = null;
    parseAppliedSnapshot = null;
    hideParseChip();
    return;
  }
  if (seq !== parseSeq || $('#editor').hidden || scheduleLocked) return;
  showParseSuggestion(result);
}

function chipDateLabel(dateStr, timeStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  const label = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  if (!timeStr) return label;
  const [h, mi] = timeStr.split(':').map(Number);
  const time = new Date(y, mo - 1, d, h, mi)
    .toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${label} · ${time}`;
}

function parseLabel(result) {
  const parts = [];
  if (result.date) parts.push(chipDateLabel(result.date, result.time));
  if (result.repeat && result.repeat !== 'none') parts.push(repeatLabel(result.repeat));
  return parts.join(' · ');
}

function scheduleSnapshot() {
  return {
    dateOn: $('#e-date-on').checked,
    timeOn: $('#e-time-on').checked,
    date: $('#e-date').value,
    time: $('#e-time').value,
    repeat: $('#e-repeat').value,
    interval: $('#e-repeat-interval').value,
    unit: $('#e-repeat-unit').value,
  };
}

function restoreSchedule(snapshot) {
  if (!snapshot) return;
  $('#e-date-on').checked = snapshot.dateOn;
  $('#e-time-on').checked = snapshot.timeOn;
  $('#e-date').value = snapshot.date;
  $('#e-time').value = snapshot.time;
  $('#e-repeat').value = snapshot.repeat;
  $('#e-repeat-interval').value = snapshot.interval;
  $('#e-repeat-unit').value = snapshot.unit;
  syncDateTimeRows();
  syncRepeatRows();
  syncEditorSubmit();
}

// Natural language never writes the form by itself: it offers a chip ("Use
// Tomorrow · 9:00 AM") and only the user's tap applies it. This keeps a
// quick-add from silently becoming dated.
function showParseSuggestion(result) {
  const label = parseLabel(result);
  parseSuggestion = label ? result : null;
  parseAppliedSnapshot = null;
  if (!label) {
    hideParseChip();
    return;
  }
  $('#e-parse-text').textContent = `Use ${label}`;
  $('#e-parse-icon').setAttribute('href', '#i-plus');
  $('#e-parse-chip').setAttribute('aria-label', `Use suggested schedule: ${label}`);
  $('#e-parse-chip').hidden = false;
}

function applyParseToForm(result) {
  if (result.date) {
    $('#e-date-on').checked = true;
    $('#e-date').value = result.date;
    if (result.hasTime && result.time) {
      $('#e-time-on').checked = true;
      $('#e-time').value = result.time;
    } else {
      $('#e-time-on').checked = false;
    }
    syncDateTimeRows();
  }
  if (result.repeat && result.repeat !== 'none') {
    if (result.repeat.type === 'custom') {
      $('#e-repeat').value = 'custom';
      $('#e-repeat-interval').value = result.repeat.interval;
      $('#e-repeat-unit').value = result.repeat.unit;
    } else {
      $('#e-repeat').value = result.repeat.type;
    }
    onRepeatChange(false);
  }
  syncEditorSubmit();
}

function toggleParseSuggestion() {
  const result = parseSuggestion;
  if (!result) return;
  const label = parseLabel(result);
  if (parseAppliedSnapshot) {
    restoreSchedule(parseAppliedSnapshot);
    parseAppliedSnapshot = null;
    scheduleLocked = false;
    $('#e-parse-text').textContent = `Use ${label}`;
    $('#e-parse-icon').setAttribute('href', '#i-plus');
    $('#e-parse-chip').setAttribute('aria-label', `Use suggested schedule: ${label}`);
    return;
  }
  parseAppliedSnapshot = scheduleSnapshot();
  applyParseToForm(result);
  // Freeze further parsing while the applied values are in place; editing the
  // title again must not silently replace what the user just accepted.
  scheduleLocked = true;
  $('#e-parse-text').textContent = label;
  $('#e-parse-icon').setAttribute('href', '#i-x');
  $('#e-parse-chip').setAttribute('aria-label', `Remove suggested schedule: ${label}`);
}

const INLINE_CONFIRM_MS = 4000;
const ROW_COLLAPSE_MS = 220;

// Collapse a list row out of the layout before removing it. Mirrors the card
// delete collapse (measured height + opacity) and can be cancelled so a failed
// request restores the row in place.
function collapseRowOut(row, onFinished) {
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  let settled = false;
  let timer = null;
  const finish = () => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    timer = null;
    if (row && row.isConnected) row.remove();
    if (onFinished) onFinished();
    resolveDone(true);
  };
  const cancel = () => {
    if (settled) return false;
    settled = true;
    if (timer) clearTimeout(timer);
    timer = null;
    if (row) {
      row.classList.remove('removing');
      row.style.height = '';
      row.style.opacity = '';
      row.style.borderBottomWidth = '';
    }
    resolveDone(false);
    return true;
  };
  if (!row || !row.isConnected) {
    finish();
    return { done, cancel: () => false };
  }
  const height = row.offsetHeight;
  row.style.height = `${height}px`;
  row.classList.add('removing');
  if (MOTION_REDUCED.matches) {
    finish();
    return { done, cancel };
  }
  requestAnimationFrame(() => {
    if (settled) return;
    row.style.height = '0px';
    row.style.opacity = '0';
    row.style.borderBottomWidth = '0px';
  });
  timer = setTimeout(finish, ROW_COLLAPSE_MS);
  return { done, cancel };
}
let deleteArmed = false; // second tap confirms the item delete
let deleteResetTimer = null;

function resetEditorDelete() {
  deleteArmed = false;
  clearTimeout(deleteResetTimer);
  deleteResetTimer = null;
  if ($('#e-delete')) {
    $('#e-delete').textContent = 'Delete Item';
    $('#e-delete').setAttribute('aria-label', 'Delete item');
  }
  if ($('#e-delete-warn')) $('#e-delete-warn').hidden = true;
}

async function deleteReminder() {
  if (!state.editingId) return;
  // Deleting a series wipes it and its whole history (ON DELETE CASCADE),
  // so a recurring item needs an acknowledged warning — not a toast, not a
  // native confirm. A one-off item uses the same inline Delete → Confirm
  // pattern as the list rows.
  const reminder = findReminder(state.editingId);
  const rule = reminder ? parseRuleClient(reminder.repeat_rule) : { type: 'none' };
  if (!rule || rule.type === 'none') {
    if (!deleteArmed) {
      deleteArmed = true;
      $('#e-delete').textContent = 'Confirm';
      $('#e-delete').setAttribute('aria-label', 'Confirm delete item');
      clearTimeout(deleteResetTimer);
      deleteResetTimer = setTimeout(resetEditorDelete, INLINE_CONFIRM_MS);
      return;
    }
  } else if (!deleteArmed) {
    deleteArmed = true;
    const warn = $('#e-delete-warn');
    warn.textContent = `This repeats (${repeatLabel(rule)}). Deleting removes the whole series and its history. To remove just this occurrence, use Skip instead.`;
    warn.hidden = false;
    $('#e-delete').textContent = 'Delete everything';
    $('#e-delete').setAttribute('aria-label', 'Delete the repeating series');
    return;
  }
  const id = state.editingId;
  resetEditorDelete();
  try {
    await api('/api/reminders/' + id, { method: 'DELETE' });
    state.storage = null;
    closeSheet('#editor');
    await loadState();
    requestRowAnimation();
    render();
    toast('Item moved to Trash', 'Undo', () => undoTrash('reminders', id));
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- Lists ---------------- */

function nextListColor() {
  // Pre-select the first palette color no list uses yet, so every list
  // starts distinct. When all 15 are taken, rotate through the palette.
  const used = new Set(state.lists.map((list) => list.color));
  const free = COLORS.find((color) => !used.has(color));
  if (free) return free;
  return COLORS[state.lists.length % COLORS.length];
}

let listSnapshot = null;
let listSaving = false;
let listRetentionWarningOpen = false;

function listCanSubmit() {
  if (listSaving || listRetentionWarningOpen) return false;
  const name = $('#l-name').value.trim();
  if (!name) return false;
  if (!listSnapshot) return true;
  return name !== listSnapshot.name
    || state.selectedColor !== listSnapshot.color
    || (state.listTenant === 'reminders'
      && ($('#l-retention').value || 'forever') !== listSnapshot.completed_retention);
}

function syncListSubmit() {
  const submit = $('#list-save');
  if (submit) submit.disabled = !listCanSubmit();
}

function completedOlderThan(list, retention) {
  const days = RETENTION_DAYS[retention];
  if (!days) return 0;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return state.reminders.filter((reminder) => (
    reminder.list_id === list.id
    && reminder.completed
    && reminder.completed_at
    && new Date(reminder.completed_at).getTime() < cutoff
  )).length;
}

function hideListRetentionWarning({ focus = false } = {}) {
  const warn = $('#l-retention-warn');
  if (!warn) return;
  if (warn.hidden) {
    listRetentionWarningOpen = false;
    return;
  }
  warn.hidden = true;
  warn.querySelector('.list-retention-warn-text').textContent = '';
  listRetentionWarningOpen = false;
  syncListSubmit();
  if (focus) $('#l-retention').focus();
}

function showListRetentionWarning(retention, count) {
  const warn = $('#l-retention-warn');
  const noun = count === 1 ? 'item' : 'items';
  listRetentionWarningOpen = true;
  warn.querySelector('.list-retention-warn-text').textContent =
    `Changing completed retention to ${retentionLabel(retention)} will permanently delete ${count} completed ${noun} older than ${retentionLabel(retention)} in this folder. This cannot be undone.`;
  warn.hidden = false;
  syncListSubmit();
  warn.scrollIntoView({
    block: 'nearest',
    behavior: MOTION_REDUCED.matches ? 'auto' : 'smooth',
  });
  $('#l-retention-cancel').focus({ preventScroll: true });
}

let uploadProgressSeq = 0;

function beginUploadProgress(files) {
  const panel = $('#upload-progress');
  const label = $('#upload-progress-label');
  const pct = $('#upload-progress-pct');
  const track = $('#upload-progress-track');
  const bar = $('#upload-progress-bar');
  const seq = ++uploadProgressSeq;
  if (!panel || !label || !pct || !track || !bar) return { set() {}, processing() {}, end() {} };
  const name = files.length === 1 ? files[0].name : `${files.length} files`;
  label.textContent = `Uploading ${name}…`;
  pct.textContent = '0%';
  track.setAttribute('aria-valuenow', '0');
  bar.style.transform = 'scaleX(0)';
  panel.hidden = false;
  return {
    set(value) {
      if (seq !== uploadProgressSeq) return;
      const percent = Math.max(0, Math.min(100, Math.round(value)));
      pct.textContent = `${percent}%`;
      track.setAttribute('aria-valuenow', String(percent));
      bar.style.transform = `scaleX(${percent / 100})`;
    },
    processing() {
      if (seq !== uploadProgressSeq) return;
      label.textContent = `Processing ${name}…`;
      pct.textContent = '100%';
      track.setAttribute('aria-valuenow', '100');
      bar.style.transform = 'scaleX(1)';
    },
    end() {
      if (seq !== uploadProgressSeq) return;
      panel.hidden = true;
    },
  };
}

function uploadFiles(path, files, fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  for (const file of files) form.append('files', file);
  const progress = beginUploadProgress(files);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    if (state.csrfToken) xhr.setRequestHeader('X-CSRF-Token', state.csrfToken);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total) progress.set((event.loaded / event.total) * 100);
    };
    xhr.upload.onload = () => progress.processing();
    xhr.onload = async () => {
      try {
        const headers = new Headers();
        const requestId = xhr.getResponseHeader('X-Request-Id');
        if (requestId) headers.set('X-Request-Id', requestId);
        const res = new Response(xhr.responseText, {
          status: xhr.status,
          statusText: xhr.statusText,
          headers,
        });
        resolve(await requestJson(res));
      } catch (err) {
        reject(err);
      } finally {
        progress.end();
      }
    };
    xhr.onerror = () => {
      progress.end();
      reject(new Error('Upload failed — check your connection'));
    };
    xhr.onabort = () => {
      progress.end();
      reject(new Error('Upload cancelled'));
    };
    try {
      xhr.send(form);
    } catch (err) {
      progress.end();
      reject(err);
    }
  });
}

function noteEditorFolderId() {
  return Number($('#n-folder').value) || (systemFolder('notes') ? systemFolder('notes').id : null);
}

const RICH_EDITORS = new Map();
const NOTE_BLOCK_TAGS = /^(P|H[1-6]|DIV|BLOCKQUOTE|LI|FIGCAPTION)$/;

try {
  document.execCommand('defaultParagraphSeparator', false, 'p');
} catch { /* Safari can reject this command; the key handler still inserts paragraphs */ }

function richEditorFor(body) {
  if (!body) return null;
  if (!RICH_EDITORS.has(body)) {
    RICH_EDITORS.set(body, {
      body,
      toolbar: null,
      linkRow: null,
      linkUrl: null,
      savedRange: null,
      linkRange: null,
    });
  }
  return RICH_EDITORS.get(body);
}

function richSelectedRange(editor) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!editor.body.contains(range.commonAncestorContainer)) return null;
  return range.cloneRange();
}

function restoreRichRange(range) {
  if (!range) return;
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

const NOTE_FORMAT_COMMANDS = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  strike: 'strikeThrough',
  ul: 'insertUnorderedList',
  ol: 'insertOrderedList',
};

function updateRichFormatState(editor) {
  if (!editor || !editor.body || !editor.toolbar) return;
  const body = editor.body;
  const selection = window.getSelection();
  const inBody = Boolean(selection && selection.rangeCount && body.contains(selection.anchorNode));
  const active = {};
  if (inBody) {
    for (const [kind, command] of Object.entries(NOTE_FORMAT_COMMANDS)) {
      try {
        active[kind] = document.queryCommandState(command);
      } catch {
        active[kind] = false;
      }
    }
    try {
      const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      active.h1 = block === 'h1';
      active.h2 = block === 'h2';
      active.h3 = block === 'h3';
    } catch {
      active.h1 = false;
      active.h2 = false;
      active.h3 = false;
    }
    const anchor = selection.anchorNode;
    const element = anchor && anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
    active.link = Boolean(element?.closest('a'));
    active.inlinecode = Boolean(element?.closest('code')) && !element?.closest('pre');
    active.code = Boolean(element?.closest('pre'));
    active.quote = Boolean(element?.closest('blockquote'));
    active.table = Boolean(element?.closest('table'));
    if (active.link) active.underline = Boolean(element?.closest('u'));
  }
  for (const button of Array.from(editor.toolbar.querySelectorAll('.note-format-btn'))) {
    if (button.dataset.noteFormat === 'linebreak') continue;
    const isActive = Boolean(active[button.dataset.noteFormat]);
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
}

function toggleRichBlock(editor, tag) {
  const body = editor.body;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  const anchor = range.commonAncestorContainer;
  const element = anchor && anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
  const existing = element?.closest(tag);
  if (existing && body.contains(existing)) {
    const replacement = document.createDocumentFragment();
    const hasBlocks = Array.from(existing.children).some((child) => (
      /^(P|DIV|H[1-6]|UL|OL|PRE|BLOCKQUOTE)$/.test(child.tagName)
    ));
    let caretNode;
    if (hasBlocks) {
      replacement.append(...existing.childNodes);
      caretNode = replacement.lastChild;
    } else {
      const paragraph = document.createElement('p');
      const appendLineAware = (target, nodes) => {
        for (const child of nodes) {
          if (child.nodeType !== Node.TEXT_NODE) {
            target.append(child);
            continue;
          }
          const parts = child.nodeValue.split('\n');
          parts.forEach((part, index) => {
            if (index) target.append(document.createElement('br'));
            if (part) target.append(document.createTextNode(part));
          });
        }
      };
      appendLineAware(paragraph, existing.childNodes);
      replacement.append(paragraph);
      caretNode = paragraph;
    }
    existing.replaceWith(replacement);
    body.focus();
    const next = document.createRange();
    if (caretNode && caretNode.isConnected) {
      next.selectNodeContents(caretNode);
      next.collapse(false);
    } else {
      next.selectNodeContents(body);
      next.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(next);
    return;
  }
  document.execCommand('formatBlock', false, `<${tag}>`);
}

function toggleRichInlineCode(editor) {
  const body = editor.body;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;
  let node = selection.anchorNode;
  while (node && node !== body) {
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'CODE' && !node.closest('pre')) {
      const text = document.createTextNode(node.textContent || '');
      node.replaceWith(text);
      const range = document.createRange();
      range.selectNodeContents(text);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    node = node.parentNode;
  }
  const range = selection.getRangeAt(0);
  if (range.collapsed) return;
  try {
    const code = document.createElement('code');
    range.surroundContents(code);
    const next = document.createRange();
    next.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(next);
  } catch { /* selection crosses blocks */ }
}

function richTableCell(node, body) {
  const element = node && node.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const cell = element?.closest('td, th');
  return cell && body.contains(cell) ? cell : null;
}

function placeCaretInCell(cell) {
  if (!cell) return;
  const range = document.createRange();
  range.selectNodeContents(cell);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

let tableMenuOpen = null;
let tableSelection = null;
let tableMenuConfirm = null;

function tableHeaderRow(table) {
  return table.tHead && table.tHead.rows.length ? table.tHead.rows[0] : null;
}

function tableHasMergedCells(table) {
  return Array.from(table.querySelectorAll('th, td')).some((cell) => (
    (Number(cell.getAttribute('colspan')) || 1) > 1
    || (Number(cell.getAttribute('rowspan')) || 1) > 1
  ));
}

function tableStoredWidths(table) {
  const colgroup = Array.from(table.children).find((child) => child.tagName === 'COLGROUP');
  if (!colgroup) return [];
  const cols = Array.from(colgroup.children).filter((child) => child.tagName === 'COL');
  if (!cols.length) return [];
  const widths = cols.map((col) => {
    const style = col.getAttribute('style') || '';
    const match = /(?:^|;)\s*width\s*:\s*(\d+(?:\.\d+)?)px\b/i.exec(style);
    const raw = Number(match ? match[1] : col.getAttribute('data-width'));
    return Number.isFinite(raw) && raw >= 48 && raw <= 1600 ? Math.round(raw) : null;
  });
  return widths.every((width) => width != null) ? widths : [];
}

function tableHasFixedWidths(table) {
  return tableStoredWidths(table).length > 0;
}

function tableColumnCount(table) {
  const header = tableHeaderRow(table);
  if (header) return header.cells.length;
  return Math.max(0, ...Array.from(table.rows).map((row) => row.cells.length));
}

function tableColgroup(table) {
  return Array.from(table.children).find((child) => child.tagName === 'COLGROUP') || null;
}

function ensureTableFixedWidths(table) {
  const header = tableHeaderRow(table);
  if (!header) return [];
  const count = header.cells.length;
  let colgroup = tableColgroup(table);
  if (!colgroup || colgroup.children.length !== count) {
    if (colgroup) colgroup.remove();
    colgroup = document.createElement('colgroup');
    for (const cell of Array.from(header.cells)) {
      const col = document.createElement('col');
      col.style.width = `${Math.max(48, Math.round(cell.getBoundingClientRect().width))}px`;
      colgroup.append(col);
    }
    table.insertBefore(colgroup, table.firstChild);
  }
  table.classList.add('note-table-fixed');
  return Array.from(colgroup.children);
}

function autoFitTable(table) {
  for (const group of Array.from(table.children).filter((child) => child.tagName === 'COLGROUP')) {
    group.remove();
  }
  table.classList.remove('note-table-fixed');
}

function removeTableResizeHandles(table) {
  for (const handle of Array.from(table.querySelectorAll('.col-resize-handle'))) handle.remove();
}

function syncTableResizeHandles(editor) {
  if (!editor || !editor.body) return;
  for (const table of Array.from(editor.body.querySelectorAll('table'))) {
    if (!editor.body.contains(table)) continue;
    if (tableHasMergedCells(table)) {
      removeTableResizeHandles(table);
      continue;
    }
    const header = tableHeaderRow(table);
    if (!header) {
      removeTableResizeHandles(table);
      continue;
    }
    const headerCells = Array.from(header.cells);
    for (const handle of Array.from(table.querySelectorAll('.col-resize-handle'))) {
      if (!handle.parentElement || !headerCells.includes(handle.parentElement)) handle.remove();
    }
    headerCells.forEach((cell, index) => {
      let handle = Array.from(cell.children).find((child) => child.classList.contains('col-resize-handle'));
      if (!handle) {
        handle = document.createElement('span');
        handle.className = 'col-resize-handle';
        handle.contentEditable = 'false';
        handle.tabIndex = 0;
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('title', 'Drag to resize column');
        cell.append(handle);
      }
      handle.setAttribute('aria-label', `Resize column ${index + 1}`);
      handle.dataset.colIndex = String(index);
    });
  }
}

function resizeTableColumnBy(editor, handle, delta) {
  const cell = handle.closest('th');
  const table = handle.closest('table');
  if (!cell || !table || tableHasMergedCells(table)) return;
  const colIndex = Array.from(cell.parentElement.cells).indexOf(cell);
  const cols = ensureTableFixedWidths(table);
  const col = cols[colIndex];
  if (!col) return;
  const current = parseFloat(col.style.width) || cell.getBoundingClientRect().width;
  const next = Math.max(64, Math.min(1200, Math.round(current + delta)));
  if (next === Math.round(current)) return;
  col.style.width = `${next}px`;
  editor.body.dispatchEvent(new Event('input', { bubbles: true }));
}

function startTableColumnResize(editor, handle, event) {
  if (event.button !== undefined && event.button !== 0) return;
  const cell = handle.closest('th');
  const table = handle.closest('table');
  if (!cell || !table || tableHasMergedCells(table)) return;
  event.preventDefault();
  event.stopPropagation();
  const colIndex = Array.from(cell.parentElement.cells).indexOf(cell);
  const startWidth = cell.getBoundingClientRect().width;
  const cols = ensureTableFixedWidths(table);
  const col = cols[colIndex];
  if (!col) return;
  const startX = event.clientX;
  const start = parseFloat(col.style.width) || startWidth;
  const pointerId = event.pointerId;
  let moved = false;
  handle.classList.add('is-dragging');
  document.body.classList.add('table-resizing');
  try { handle.setPointerCapture(pointerId); } catch { /* older browsers */ }
  const move = (moveEvent) => {
    if (moveEvent.pointerId !== pointerId) return;
    moveEvent.preventDefault();
    const next = Math.max(64, Math.min(1200, Math.round(start + moveEvent.clientX - startX)));
    if (next !== Math.round(parseFloat(col.style.width) || start)) moved = true;
    col.style.width = `${next}px`;
  };
  const finish = (upEvent) => {
    if (upEvent && upEvent.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    handle.classList.remove('is-dragging');
    document.body.classList.remove('table-resizing');
    try { handle.releasePointerCapture(pointerId); } catch { /* ignore */ }
    if (moved) {
      editor.body.dispatchEvent(new Event('input', { bubbles: true }));
      updateRichFormatState(editor);
    }
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}

function richTableContext(editor) {
  const candidates = [];
  const selection = window.getSelection();
  if (selection && selection.rangeCount && editor.body.contains(selection.anchorNode)) {
    candidates.push(selection.anchorNode);
  }
  if (editor.savedRange && editor.body.contains(editor.savedRange.startContainer)) {
    candidates.push(editor.savedRange.startContainer);
  }
  for (const node of candidates) {
    const cell = richTableCell(node, editor.body);
    const table = cell ? cell.closest('table') : null;
    if (cell && table && editor.body.contains(table)) return { cell, table };
  }
  return null;
}

function clearTableSelection() {
  if (!tableSelection) return;
  for (const cell of tableSelection.cells) cell.classList.remove('table-selected-cell');
  tableSelection = null;
}

function tableSelectionPayload(selection) {
  if (!selection) return { html: '', plain: '' };
  const groups = selection.kind === 'row'
    ? [selection.cells]
    : selection.cells.map((cell) => [cell]);
  const rowsHtml = groups.map((cells) => `<tr>${cells.map((cell) => (
    `<td>${cell.innerHTML}</td>`
  )).join('')}</tr>`).join('');
  const plain = groups.map((cells) => cells.map((cell) => (
    (cell.textContent || '').replace(/\s+/g, ' ').trim()
  )).join('\t')).join('\n');
  return {
    html: `<table class="note-table"><tbody>${rowsHtml}</tbody></table>`,
    plain,
  };
}

async function copySelectedTableRegion(selection) {
  const { html, plain } = tableSelectionPayload(selection);
  if (!plain && !html) return;
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([plain], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
    } else {
      await navigator.clipboard.writeText(plain);
    }
    toast('Copied');
  } catch {
    if (await copyPlainText(plain)) toast('Copied');
    else toast('Copy failed');
  }
}

function selectTableRegion(editor, table, cell, kind) {
  clearTableSelection();
  const row = cell.parentElement;
  const rowIndex = Array.from(table.rows).indexOf(row);
  const cellIndex = Array.from(row.cells).indexOf(cell);
  let cells;
  if (kind === 'row') {
    cells = Array.from(row.cells);
  } else {
    cells = Array.from(table.rows)
      .map((tableRow) => tableRow.cells[cellIndex])
      .filter(Boolean);
  }
  if (!cells.length) return;
  for (const item of cells) item.classList.add('table-selected-cell');
  tableSelection = { editor, table, kind, cells, rowIndex, cellIndex };
}

function removeTableAndFocus(table) {
  const host = table.parentNode;
  const next = table.nextSibling;
  table.remove();
  let target = next;
  while (target && target.nodeType === Node.TEXT_NODE && !(target.nodeValue || '').trim()) {
    target = target.nextSibling;
  }
  if (!target || target.nodeType !== Node.ELEMENT_NODE || !/^(P|DIV)$/.test(target.tagName)) {
    const paragraph = document.createElement('p');
    paragraph.innerHTML = '<br>';
    host.insertBefore(paragraph, next || null);
    target = paragraph;
  }
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(true);
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

function insertTableRow(table, cell, position) {
  const row = cell.parentElement;
  const header = tableHeaderRow(table);
  const columns = Math.max(1, ...Array.from(table.rows).map((item) => item.cells.length));
  const nextRow = document.createElement('tr');
  for (let index = 0; index < columns; index += 1) {
    const nextCell = document.createElement('td');
    nextCell.innerHTML = '<br>';
    nextRow.append(nextCell);
  }
  let tbody = table.tBodies[0];
  if (!tbody) {
    tbody = document.createElement('tbody');
    table.append(tbody);
  }
  if (row === header || row.parentElement.tagName === 'THEAD') {
    const firstBodyRow = tbody.rows[0];
    if (firstBodyRow) tbody.insertBefore(nextRow, firstBodyRow);
    else tbody.append(nextRow);
  } else if (position === 'above') {
    row.parentElement.insertBefore(nextRow, row);
  } else {
    row.parentElement.insertBefore(nextRow, row.nextSibling);
  }
  return nextRow.cells[0];
}

function insertTableColumn(table, cell, position) {
  const row = cell.parentElement;
  const cellIndex = Array.from(row.cells).indexOf(cell);
  const insertAt = position === 'left' ? cellIndex : cellIndex + 1;
  if (tableHasFixedWidths(table)) {
    const group = tableColgroup(table);
    if (group) {
      const nextCol = document.createElement('col');
      nextCol.style.width = '110px';
      group.insertBefore(nextCol, group.children[insertAt] || null);
    }
  }
  let focusCell = null;
  for (const tableRow of Array.from(table.rows)) {
    const headerCell = tableRow === tableHeaderRow(table) || tableRow.cells[0]?.tagName === 'TH';
    const nextCell = document.createElement(headerCell ? 'th' : 'td');
    if (headerCell) nextCell.setAttribute('scope', 'col');
    nextCell.innerHTML = '<br>';
    const reference = tableRow.cells[insertAt] || null;
    tableRow.insertBefore(nextCell, reference);
    if (tableRow === row) focusCell = nextCell;
  }
  return focusCell;
}

function deleteTableRow(table, cell) {
  const row = cell.parentElement;
  const header = tableHeaderRow(table);
  if (row === header) {
    toast('Use Delete table to remove the header row');
    return { focus: cell, changed: false };
  }
  const rows = Array.from(table.rows);
  const rowIndex = rows.indexOf(row);
  const cellIndex = Array.from(row.cells).indexOf(cell);
  row.remove();
  if (!table.rows.length) {
    removeTableAndFocus(table);
    return { focus: null, changed: true, removed: true };
  }
  const after = Array.from(table.rows);
  const targetRow = after[Math.min(rowIndex, after.length - 1)];
  const targetCell = targetRow.cells[Math.min(cellIndex, targetRow.cells.length - 1)] || targetRow.cells[0];
  return { focus: targetCell, changed: true };
}

function deleteTableColumn(table, cell) {
  const row = cell.parentElement;
  const cellIndex = Array.from(row.cells).indexOf(cell);
  const rows = Array.from(table.rows);
  const columns = Math.max(1, ...rows.map((item) => item.cells.length));
  if (columns <= 1) {
    removeTableAndFocus(table);
    return { focus: null, changed: true, removed: true };
  }
  if (tableHasFixedWidths(table)) {
    const group = tableColgroup(table);
    if (group && group.children[cellIndex]) group.children[cellIndex].remove();
  }
  for (const tableRow of rows) {
    if (tableRow.cells[cellIndex]) tableRow.cells[cellIndex].remove();
  }
  const targetRow = row.isConnected ? row : rows[0];
  const targetCell = targetRow.cells[Math.min(cellIndex, targetRow.cells.length - 1)] || targetRow.cells[0];
  return { focus: targetCell, changed: true };
}

function runTableMenuAction(editor, cell, action) {
  if (action === 'copy-selected') {
    if (tableSelection) copySelectedTableRegion(tableSelection);
    closeTableMenu();
    return;
  }
  const table = cell.closest('table');
  if (!table) {
    closeTableMenu();
    return;
  }
  if (action === 'select-row' || action === 'select-column') {
    selectTableRegion(editor, table, cell, action === 'select-row' ? 'row' : 'column');
    closeTableMenu();
    editor.body.focus({ preventScroll: true });
    return;
  }
  if (action === 'auto-fit') {
    autoFitTable(table);
    closeTableMenu();
    editor.body.focus({ preventScroll: true });
    const firstCell = table.querySelector('th, td');
    if (firstCell && firstCell.isConnected) placeCaretInCell(firstCell);
    editor.body.dispatchEvent(new Event('input', { bubbles: true }));
    syncTableResizeHandles(editor);
    updateRichFormatState(editor);
    return;
  }
  if (action !== 'delete-table' && tableHasMergedCells(table)) {
    toast('Merged cells can’t be changed here');
    closeTableMenu();
    return;
  }
  clearTableSelection();
  let result = { focus: null, changed: false };
  if (action === 'row-above') result = { focus: insertTableRow(table, cell, 'above'), changed: true };
  else if (action === 'row-below') result = { focus: insertTableRow(table, cell, 'below'), changed: true };
  else if (action === 'column-left') result = { focus: insertTableColumn(table, cell, 'left'), changed: true };
  else if (action === 'column-right') result = { focus: insertTableColumn(table, cell, 'right'), changed: true };
  else if (action === 'delete-row') result = deleteTableRow(table, cell);
  else if (action === 'delete-column') result = deleteTableColumn(table, cell);
  else if (action === 'delete-table') {
    removeTableAndFocus(table);
    result = { focus: null, changed: true, removed: true };
  }
  closeTableMenu();
  if (result.focus && result.focus.isConnected) {
    editor.body.focus({ preventScroll: true });
    placeCaretInCell(result.focus);
  }
  if (result.changed) {
    editor.body.dispatchEvent(new Event('input', { bubbles: true }));
    updateRichFormatState(editor);
    syncTableResizeHandles(editor);
  }
}

function resetTableMenuConfirm(restoreLabel = true) {
  if (!tableMenuConfirm) return;
  clearTimeout(tableMenuConfirm.timer);
  if (restoreLabel && tableMenuConfirm.button && tableMenuConfirm.button.isConnected) {
    tableMenuConfirm.button.textContent = tableMenuConfirm.original;
    tableMenuConfirm.button.classList.remove('is-confirming');
  }
  tableMenuConfirm = null;
}

function closeTableMenu(restoreFocus = false) {
  resetTableMenuConfirm();
  const menu = $('#table-menu');
  const open = tableMenuOpen;
  if (menu) menu.hidden = true;
  tableMenuOpen = null;
  if (open?.button) open.button.setAttribute('aria-expanded', 'false');
  if (restoreFocus && open?.button && open.button.isConnected) {
    open.button.focus({ preventScroll: true });
  }
}

function positionTableMenu(button) {
  const menu = $('#table-menu');
  if (!menu || !button) return;
  const rect = button.getBoundingClientRect();
  menu.style.left = '0px';
  menu.style.top = '0px';
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function handleTableMenuClick(editor, cell, action, button) {
  const destructive = action === 'delete-row' || action === 'delete-column' || action === 'delete-table';
  if (destructive) {
    if (!tableMenuConfirm || tableMenuConfirm.action !== action || tableMenuConfirm.button !== button) {
      resetTableMenuConfirm();
      const original = button.textContent;
      button.textContent = action === 'delete-table' ? 'Confirm delete table?' : `Confirm ${action.replace('-', ' ')}?`;
      button.classList.add('is-confirming');
      tableMenuConfirm = {
        action,
        button,
        original,
        timer: setTimeout(() => resetTableMenuConfirm(), 4000),
      };
      return;
    }
    resetTableMenuConfirm(false);
  }
  runTableMenuAction(editor, cell, action);
}

function buildTableMenu(editor, cell) {
  const menu = $('#table-menu');
  const list = $('#table-menu-items');
  const title = $('#table-menu-title');
  if (!menu || !list) return;
  const table = cell.closest('table');
  const merged = tableHasMergedCells(table);
  const fixedWidths = tableHasFixedWidths(table);
  const selected = tableSelection && tableSelection.editor === editor && tableSelection.table === table
    ? tableSelection : null;
  if (title) title.textContent = selected
    ? `${selected.kind === 'row' ? 'Row' : 'Column'} selected`
    : 'Table';
  list.replaceChildren();
  const addGroup = (label, entries) => {
    if (!entries.length) return;
    const group = document.createElement('div');
    group.className = 'table-menu-group';
    const heading = document.createElement('div');
    heading.className = 'table-menu-label';
    heading.textContent = label;
    group.append(heading);
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'table-menu-item' + (entry.danger ? ' danger' : '');
      button.setAttribute('role', 'menuitem');
      button.textContent = entry.label;
      if (entry.disabled) {
        button.disabled = true;
        button.title = 'Merged cells can’t be changed here';
      } else {
        button.addEventListener('click', () => handleTableMenuClick(editor, cell, entry.action, button));
      }
      group.append(button);
    }
    list.append(group);
  };
  if (selected) {
    addGroup('Selection', [
      { action: 'copy-selected', label: `Copy ${selected.kind}` },
    ]);
  }
  addGroup('Insert', [
    { action: 'row-above', label: 'Row above', disabled: merged },
    { action: 'row-below', label: 'Row below', disabled: merged },
    { action: 'column-left', label: 'Column left', disabled: merged },
    { action: 'column-right', label: 'Column right', disabled: merged },
  ]);
  addGroup('Select', [
    { action: 'select-row', label: 'This row' },
    { action: 'select-column', label: 'This column' },
  ]);
  addGroup('Widths', [
    {
      action: 'auto-fit',
      label: fixedWidths ? 'Auto-fit columns' : 'Auto-fit (default)',
      disabled: merged || !fixedWidths,
    },
  ]);
  addGroup('Delete', [
    { action: 'delete-row', label: 'Row', disabled: merged, danger: true },
    { action: 'delete-column', label: 'Column', disabled: merged, danger: true },
    { action: 'delete-table', label: 'Table', danger: true },
  ]);
}

function openTableMenu(editor, cell) {
  const menu = $('#table-menu');
  const button = editor.toolbar?.querySelector('[data-note-format="table"]');
  if (!menu || !button || !cell?.isConnected) return;
  resetTableMenuConfirm();
  buildTableMenu(editor, cell);
  const wasOpen = Boolean(tableMenuOpen);
  tableMenuOpen = { editor, cell, button };
  menu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  positionTableMenu(button);
  if (wasOpen) return;
  const first = menu.querySelector('.table-menu-item:not(:disabled)');
  if (first) first.focus({ preventScroll: true });
}

document.addEventListener('pointerdown', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const keepMenu = Boolean(target.closest('#table-menu'));
  const keepButton = Boolean(target.closest('.note-format-btn[data-note-format="table"]'));
  if (tableMenuOpen && !keepMenu && !keepButton) closeTableMenu();
  if (tableSelection && !keepMenu && !keepButton) clearTableSelection();
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (tableMenuOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeTableMenu(true);
      return;
    }
    if (tableSelection) {
      event.preventDefault();
      event.stopPropagation();
      clearTableSelection();
      return;
    }
  }
  if (!tableMenuOpen) return;
  const menu = $('#table-menu');
  if (!menu || menu.hidden) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    event.stopPropagation();
    const items = Array.from(menu.querySelectorAll('.table-menu-item:not(:disabled)'));
    if (!items.length) return;
    const current = items.indexOf(document.activeElement);
    let next = current;
    if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
    else if (event.key === 'ArrowUp') next = current <= 0 ? items.length - 1 : current - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    items[next].focus({ preventScroll: true });
    return;
  }
  if (event.key === 'Tab') {
    closeTableMenu(true);
  }
}, true);

window.addEventListener('scroll', (event) => {
  if (!tableMenuOpen) return;
  const menu = $('#table-menu');
  const target = event.target;
  if (menu && target instanceof Node && (target === menu || menu.contains(target))) return;
  closeTableMenu();
}, true);

window.addEventListener('resize', () => {
  if (tableMenuOpen) closeTableMenu();
});

function insertRichTable(editor) {
  const body = editor.body;
  const rich = window.WorkspaceRichText;
  if (!rich) return;
  const saved = editor.savedRange;
  body.focus();
  if (!richSelectedRange(editor) && saved && body.contains(saved.commonAncestorContainer)) restoreRichRange(saved);
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!body.contains(range.commonAncestorContainer)) return;
  let tableHtml = '';
  if (!range.collapsed) {
    const selected = rich.gridTableFromText(range.toString());
    if (selected) tableHtml = selected;
  }
  if (!tableHtml) tableHtml = rich.tableSkeletonHtml();
  if (!range.collapsed) {
    if (!rich.gridTableFromText(range.toString())) range.collapse(false);
    else range.deleteContents();
  }
  const template = document.createElement('template');
  template.innerHTML = `${tableHtml}<p><br></p>`;
  const table = template.content.querySelector('table');
  const firstCell = table ? table.querySelector('th, td') : null;
  range.insertNode(template.content);
  editor.savedRange = null;
  if (firstCell && firstCell.isConnected) placeCaretInCell(firstCell);
  syncTableResizeHandles(editor);
  body.dispatchEvent(new Event('input', { bubbles: true }));
  updateRichFormatState(editor);
}

function applyRichFormat(editor, kind) {
  const body = editor.body;
  if (!body) return;
  const saved = editor.savedRange;
  body.focus();
  if (!richSelectedRange(editor) && saved && body.contains(saved.commonAncestorContainer)) restoreRichRange(saved);
  if (kind === 'link') {
    editor.linkRange = richSelectedRange(editor) || saved;
    editor.linkUrl.value = '';
    editor.linkRow.hidden = false;
    editor.linkUrl.focus();
    return;
  }
  if (kind === 'table') {
    if (tableMenuOpen) {
      const sameEditor = tableMenuOpen.editor === editor;
      closeTableMenu(sameEditor);
      if (sameEditor) return;
    }
    const context = richTableContext(editor);
    if (context) {
      openTableMenu(editor, context.cell);
      return;
    }
    clearTableSelection();
    insertRichTable(editor);
    return;
  }
  if (kind === 'linebreak') {
    if (!document.execCommand('insertLineBreak', false, null)) {
      document.execCommand('insertHTML', false, '<br>');
    }
    requestAnimationFrame(() => updateRichFormatState(editor));
    return;
  }
  if (kind === 'inlinecode') {
    toggleRichInlineCode(editor);
    requestAnimationFrame(() => updateRichFormatState(editor));
    return;
  }
  if (kind === 'code' || kind === 'quote') {
    toggleRichBlock(editor, kind === 'code' ? 'pre' : 'blockquote');
    requestAnimationFrame(() => updateRichFormatState(editor));
    return;
  }
  if (kind === 'h1' || kind === 'h2' || kind === 'h3') {
    const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    document.execCommand('formatBlock', false, current === kind ? 'p' : `<${kind}>`);
    requestAnimationFrame(() => updateRichFormatState(editor));
    return;
  }
  const command = kind === 'ul' ? 'insertUnorderedList'
    : kind === 'ol' ? 'insertOrderedList'
      : kind === 'strike' ? 'strikeThrough' : kind;
  document.execCommand(command, false, null);
  requestAnimationFrame(() => updateRichFormatState(editor));
}

function applyRichLink(editor) {
  const body = editor.body;
  if (!body) return;
  let url = editor.linkUrl.value.trim();
  if (!url) return;
  if (!/^(https?:\/\/|mailto:)/i.test(url)) url = 'https://' + url;
  body.focus();
  const link = document.createElement('a');
  link.href = url;
  if (editor.linkRange && !editor.linkRange.collapsed) {
    link.textContent = editor.linkRange.toString();
    editor.linkRange.deleteContents();
    editor.linkRange.insertNode(link);
  } else {
    link.textContent = url;
    if (editor.linkRange) editor.linkRange.insertNode(link);
    else body.append(link);
  }
  editor.linkRange = null;
  editor.linkRow.hidden = true;
  body.dispatchEvent(new Event('input', { bubbles: true }));
  requestAnimationFrame(() => updateRichFormatState(editor));
}

function insertLineBreakInRich(editor) {
  if (!document.execCommand('insertLineBreak', false, null)) {
    document.execCommand('insertHTML', false, '<br>');
  }
  requestAnimationFrame(() => updateRichFormatState(editor));
}

function handleRichTableKeydown(editor, event) {
  const cell = richTableCell(event.target, editor.body);
  if (!cell) return false;
  if (event.key === 'Enter' && !event.altKey) {
    event.preventDefault();
    insertLineBreakInRich(editor);
    return true;
  }
  if (event.key === 'Tab' && !event.altKey && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    const table = cell.closest('table');
    if (!table) return true;
    const cells = Array.from(table.querySelectorAll('th, td'));
    const index = cells.indexOf(cell);
    if (event.shiftKey) {
      if (index > 0) placeCaretInCell(cells[index - 1]);
      return true;
    }
    if (index >= 0 && index < cells.length - 1) {
      placeCaretInCell(cells[index + 1]);
      return true;
    }
    const tbody = table.tBodies[0] || table.appendChild(document.createElement('tbody'));
    const lastRow = tbody.rows[tbody.rows.length - 1] || table.rows[table.rows.length - 1];
    const columns = Math.max(1, table.rows[0] ? table.rows[0].cells.length : 1);
    const row = document.createElement('tr');
    for (let i = 0; i < columns; i += 1) {
      const next = document.createElement('td');
      next.innerHTML = '<br>';
      row.append(next);
    }
    tbody.append(row);
    placeCaretInCell(row.cells[0]);
    editor.body.dispatchEvent(new Event('input', { bubbles: true }));
    updateRichFormatState(editor);
    return true;
  }
  return false;
}

function handleRichKeydown(editor, event) {
  if (event.isComposing) return;
  if (handleRichTableKeydown(editor, event)) return;
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
    const key = String(event.key || '').toLowerCase();
    const shortcutFormat = { b: 'bold', i: 'italic', u: 'underline' }[key];
    if (shortcutFormat) {
      event.preventDefault();
      applyRichFormat(editor, shortcutFormat);
      return;
    }
  }
  const body = editor.body;
  if (event.key === 'Enter') {
    if (event.shiftKey) {
      event.preventDefault();
      insertLineBreakInRich(editor);
      return;
    }
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    let node = selection.anchorNode;
    let inBlock = false;
    while (node && node !== body) {
      if (node.nodeType === Node.ELEMENT_NODE && NOTE_BLOCK_TAGS.test(node.tagName)) {
        inBlock = true;
        break;
      }
      node = node.parentNode;
    }
    event.preventDefault();
    if (!inBlock && body.textContent.trim()) {
      document.execCommand('formatBlock', false, '<p>');
    }
    if (!document.execCommand('insertParagraph', false, null)) {
      document.execCommand('insertHTML', false, '<p><br></p>');
    }
    requestAnimationFrame(() => updateRichFormatState(editor));
    return;
  }
  if (event.key === 'Tab') {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    let node = selection.anchorNode;
    while (node && node !== body) {
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'LI') {
        event.preventDefault();
        document.execCommand(event.shiftKey ? 'outdent' : 'indent', false, null);
        requestAnimationFrame(() => updateRichFormatState(editor));
        return;
      }
      node = node.parentNode;
    }
  }
}

function handleRichPaste(editor, event) {
  event.preventDefault();
  const data = event.clipboardData;
  const html = data ? data.getData('text/html') : '';
  const plain = data ? data.getData('text/plain') : '';
  const rich = window.WorkspaceRichText;
  const tableHtml = rich && html ? rich.clipboardTableFromHtml(html) : '';
  if (tableHtml) {
    insertHtmlAtSelection(`${tableHtml}<p><br></p>`);
  } else {
    const safe = html ? pasteClipboardHtml(html) : '';
    if (safe) {
      insertHtmlAtSelection(safe);
    } else {
      const gridTable = rich ? rich.gridTableFromText(plain) : '';
      if (gridTable) insertHtmlAtSelection(`${gridTable}<p><br></p>`);
      else insertPlainTextAsBlocks(plain);
    }
  }
  requestAnimationFrame(() => {
    syncTableResizeHandles(editor);
    updateRichFormatState(editor);
  });
}

function bindRichEditor({ body, toolbar, linkRow, linkUrl, linkApply, linkCancel }) {
  if (!body || !toolbar) return null;
  const editor = richEditorFor(body);
  editor.toolbar = toolbar;
  editor.linkRow = linkRow;
  editor.linkUrl = linkUrl;
  for (const button of Array.from(toolbar.querySelectorAll('.note-format-btn'))) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => applyRichFormat(editor, button.dataset.noteFormat));
    if (button.dataset.noteFormat === 'table') {
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
    }
  }
  for (const guide of Array.from(toolbar.querySelectorAll('[data-format-guide]'))) {
    guide.addEventListener('mousedown', (event) => event.preventDefault());
    guide.addEventListener('click', () => openFormatGuide(guide));
  }
  if (linkApply) linkApply.addEventListener('click', () => applyRichLink(editor));
  if (linkCancel) {
    linkCancel.addEventListener('click', () => {
      editor.linkRange = null;
      if (linkRow) linkRow.hidden = true;
    });
  }
  if (linkUrl) {
    linkUrl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      applyRichLink(editor);
    });
  }
  body.addEventListener('keydown', (event) => {
    const handle = event.target.closest?.('.col-resize-handle');
    if (handle && body.contains(handle)) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        resizeTableColumnBy(editor, handle, event.key === 'ArrowLeft' ? -10 : 10);
      }
      event.stopPropagation();
      return;
    }
    handleRichKeydown(editor, event);
  });
  body.addEventListener('paste', (event) => handleRichPaste(editor, event));
  body.addEventListener('input', () => {
    if (tableSelection && tableSelection.editor === editor) clearTableSelection();
    syncTableResizeHandles(editor);
    updateRichFormatState(editor);
  });
  body.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest?.('.col-resize-handle');
    if (handle && body.contains(handle)) startTableColumnResize(editor, handle, event);
  });
  body.addEventListener('copy', (event) => {
    if (!tableSelection || tableSelection.editor !== editor) return;
    const { html, plain } = tableSelectionPayload(tableSelection);
    if (!event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/html', html);
    event.clipboardData.setData('text/plain', plain);
  });
  body.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link) event.preventDefault();
  });
  return editor;
}

function setRichPlainText(body, text) {
  if (!body) return;
  const source = String(text == null ? '' : text);
  const tokens = inlineTokensHtml(source);
  body.innerHTML = tokens;
}

function richReminderHtml(body) {
  if (!body) return '';
  const normalized = normalizeNoteHtml(body.innerHTML);
  if (!normalized) return '';
  const doc = new DOMParser().parseFromString(`<div>${normalized}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const richTags = new Set([
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'H1', 'H2', 'H3',
    'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'TABLE', 'HR',
  ]);
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (richTags.has(element.tagName)) return normalized;
    if (element.tagName === 'A' && !element.hasAttribute('data-ws-link')) return normalized;
  }
  return '';
}

function resetRichEditor(editor) {
  if (!editor) return;
  if (tableMenuOpen && tableMenuOpen.editor === editor) closeTableMenu();
  if (tableSelection && tableSelection.editor === editor) clearTableSelection();
  editor.savedRange = null;
  editor.linkRange = null;
  if (editor.linkRow) editor.linkRow.hidden = true;
  syncTableResizeHandles(editor);
}

function resetNoteMore() {
  const more = $('#n-more');
  const toggle = $('#n-more-toggle');
  clearTimeout(more._hideTimer);
  more.classList.remove('expanded');
  more.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  $('#n-more-label').textContent = 'More options';
}

function toggleNoteMore() {
  const more = $('#n-more');
  const toggle = $('#n-more-toggle');
  const expanded = toggle.getAttribute('aria-expanded') === 'true';
  clearTimeout(more._hideTimer);
  if (expanded) {
    toggle.setAttribute('aria-expanded', 'false');
    $('#n-more-label').textContent = 'More options';
    more.classList.remove('expanded');
    more._hideTimer = setTimeout(() => {
      if (toggle.getAttribute('aria-expanded') === 'false') more.hidden = true;
    }, 260);
  } else {
    toggle.setAttribute('aria-expanded', 'true');
    $('#n-more-label').textContent = 'Fewer options';
    more.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => more.classList.add('expanded')));
  }
}

function openNoteEditor(id) {
  const note = id ? noteById(id) : null;
  const editor = richEditorFor($('#n-body'));
  resetRichEditor(editor);
  resetNoteMore();
  state.noteEditingId = note ? note.id : null;
  state.notePendingFiles = [];
  state.noteRemovedFiles = [];
  $('#note-heading').textContent = note ? 'Edit Note' : 'New Note';
  $('#n-title').value = note ? note.title : '';
  $('#n-body').innerHTML = note
    ? (note.body_format === 'html' ? normalizeNoteHtml(note.body) : noteMarkdownEditorHtml(note.body))
    : '';
  syncTableResizeHandles(editor);
  $('#n-delete').hidden = !note;
  $('#n-delete').textContent = 'Delete Note';
  const folderSelect = $('#n-folder');
  folderSelect.replaceChildren();
  for (const folder of foldersFor('notes')) {
    folderSelect.append(el('option', { value: folder.id, text: folder.name }));
  }
  const preferred = note ? note.folder_id
    : (viewFolderId(state.view) || (systemFolder('notes') ? systemFolder('notes').id : null));
  if (preferred) folderSelect.value = String(preferred);
  syncNoteFolderVisual();
  state.noteSnapshot = note ? {
    title: note.title,
    body: normalizeNoteHtml($('#n-body').innerHTML),
    folder_id: note.folder_id,
  } : null;
  renderNoteAttachments();
  openSheet('#note-editor');
  requestAnimationFrame(() => {
    autoGrowNoteTitle();
    updateRichFormatState(editor);
  });
  if (!note) setTimeout(() => $('#n-title').focus(), 80);
}

function noteIsDirty() {
  if (state.notePendingFiles.length || state.noteRemovedFiles.length) return true;
  const title = $('#n-title').value.trim();
  const body = normalizeNoteHtml($('#n-body').innerHTML);
  const folderId = Number($('#n-folder').value);
  if (!state.noteEditingId) {
    return Boolean(title || $('#n-body').textContent.trim());
  }
  if (!state.noteSnapshot) return true;
  return title !== state.noteSnapshot.title
    || body !== state.noteSnapshot.body
    || folderId !== state.noteSnapshot.folder_id;
}

function syncNoteFolderVisual() {
  const folder = listById(Number($('#n-folder').value));
  $('#n-folder-value').textContent = folder ? folder.name : '';
  $('#n-folder-icon').style.setProperty('--c', colorVar(folder ? folder.color : 'gray'));
}

function renderNoteAttachments() {
  const wrap = $('#n-attachments');
  wrap.replaceChildren();
  const existing = state.noteEditingId
    ? attachmentsFor('note', state.noteEditingId).filter((file) => !state.noteRemovedFiles.includes(file.id))
    : [];
  const imageGallery = existing.filter((file) => isPreviewableImage(file.name));
  for (const file of existing) {
    wrap.append(attachmentRow(file, () => {
      state.noteRemovedFiles.push(file.id);
      renderNoteAttachments();
    }, imageGallery));
  }
  for (const file of state.notePendingFiles) {
    wrap.append(attachmentRow(file, () => {
      state.notePendingFiles = state.notePendingFiles.filter((item) => item !== file);
      renderNoteAttachments();
    }));
  }
  if (!wrap.childElementCount) wrap.append(el('p', { class: 'notify-hint', text: 'No attachments.' }));
}

async function saveNote(event) {
  event.preventDefault();
  const title = $('#n-title').value.trim();
  if (!title) {
    toast('Add a note title');
    return;
  }
  const folderId = noteEditorFolderId();
  if (!folderId) {
    toast('Choose a Notes folder');
    return;
  }
  const body = normalizeNoteHtml($('#n-body').innerHTML);
  const submit = $('#note-submit');
  submit.disabled = true;
  submit.textContent = 'Saving…';
  try {
    let id = state.noteEditingId;
    if (id) {
      await api('/api/notes/' + id, { method: 'PATCH', body: { title, body, body_format: 'html', folder_id: folderId } });
    } else {
      const created = await api('/api/notes', { method: 'POST', body: { title, body, body_format: 'html', folder_id: folderId } });
      id = created.id;
    }
    for (const fileId of state.noteRemovedFiles) {
      await api('/api/attachments/' + fileId, { method: 'DELETE' });
    }
    if (state.notePendingFiles.length) {
      await uploadFiles('/api/notes/' + id + '/attachments', state.notePendingFiles);
    }
    state.notePendingFiles = [];
    state.noteRemovedFiles = [];
    state.storage = null;
    closeSheet('#note-editor');
    await loadState();
    goOrRender('notes/folder/' + folderId);
    toast(state.noteEditingId ? 'Note saved' : 'Note added');
  } catch (err) {
    toast(err.message);
  } finally {
    submit.disabled = false;
    submit.textContent = 'Save';
  }
}

let noteDeleteArmed = false;
let noteDeleteTimer = null;

function resetNoteDelete() {
  noteDeleteArmed = false;
  clearTimeout(noteDeleteTimer);
  noteDeleteTimer = null;
  const button = $('#n-delete');
  if (button) {
    button.textContent = 'Delete Note';
    button.setAttribute('aria-label', 'Delete note');
  }
}

async function deleteNoteFromEditor() {
  if (!state.noteEditingId) return;
  const id = state.noteEditingId;
  const button = $('#n-delete');
  if (!noteDeleteArmed) {
    noteDeleteArmed = true;
    button.textContent = 'Confirm';
    button.setAttribute('aria-label', 'Confirm delete note');
    noteDeleteTimer = setTimeout(resetNoteDelete, INLINE_CONFIRM_MS);
    return;
  }
  resetNoteDelete();
  try {
    await api('/api/notes/' + id, { method: 'DELETE' });
    state.storage = null;
    closeSheet('#note-editor');
    state.noteEditingId = null;
    await loadState();
    render();
    toast('Note moved to Trash', 'Undo', () => undoTrash('notes', id));
  } catch (err) {
    toast(err.message);
  }
}

function openListSheet(list) {
  const system = Boolean(list && list.is_system);
  const tenant = list ? tenantOf(list) : state.tenant;
  const retention = list ? listRetention(list) : 'forever';
  hideListRetentionWarning();
  state.editingListId = list ? list.id : null;
  state.listTenant = tenant;
  state.selectedColor = list ? list.color : nextListColor();
  $('#list-heading').textContent = list ? (system ? 'Unfiled' : 'Edit Folder') : 'New Folder';
  $('#l-name').value = list ? list.name : '';
  $('#l-name').placeholder = 'Folder name';
  clearFieldError($('#l-name'), $('#l-name-error'));
  $('#l-name').disabled = system;
  $('#l-delete').hidden = !list || system;
  resetListDelete();
  $('#list-save').textContent = 'Save';
  $('#list-sheet').removeAttribute('aria-busy');
  $('#l-retention').value = retention;
  const retentionRow = $('.list-retention-row', $('#list-sheet'));
  const retentionHint = $('.list-retention-hint', $('#list-sheet'));
  if (retentionRow) retentionRow.hidden = tenant !== 'reminders';
  if (retentionHint) retentionHint.hidden = tenant !== 'reminders';
  renderSwatches();
  listSnapshot = list
    ? { name: $('#l-name').value.trim(), color: state.selectedColor, completed_retention: retention }
    : null;
  syncListSubmit();
  openSheet('#list-sheet');
  if (!system) setTimeout(() => $('#l-name').focus(), 80);
}

function renderSwatches() {
  const wrap = $('#swatches');
  wrap.replaceChildren();
  for (const color of COLORS) {
    wrap.append(el('button', {
      type: 'button',
      class: 'swatch' + (color === state.selectedColor ? ' selected' : ''),
      style: { '--c': colorVar(color) },
      'aria-label': 'Color ' + color,
      onclick: () => {
        hideListRetentionWarning();
        state.selectedColor = color;
        renderSwatches();
        syncListSubmit();
      },
    }));
  }
}

async function saveList(event, options = {}) {
  if (event) event.preventDefault();
  if (listSaving) return;
  if (listRetentionWarningOpen && !options.retentionConfirmed) return;
  if ($('#list-save').disabled && !options.retentionConfirmed) return;
  const existing = state.editingListId ? listById(state.editingListId) : null;
  const system = Boolean(existing && existing.is_system);
  const nameInput = $('#l-name');
  const name = nameInput.value.trim();
  if (!name) {
    showFieldError(nameInput, $('#l-name-error'), 'Folder name is required');
    return;
  }
  clearFieldError(nameInput, $('#l-name-error'));

  const retention = $('#l-retention').value || 'forever';
  const previousRetention = existing ? listRetention(existing) : 'forever';
  if (state.listTenant === 'reminders' && existing
    && RETENTION_ORDER[retention] < RETENTION_ORDER[previousRetention]
    && !options.retentionConfirmed) {
    const purgeCount = completedOlderThan(existing, retention);
    if (purgeCount > 0) {
      showListRetentionWarning(retention, purgeCount);
      return;
    }
  }
  hideListRetentionWarning();
  const body = state.listTenant === 'reminders'
    ? (system
      ? { color: state.selectedColor, completed_retention: retention }
      : { name, color: state.selectedColor, completed_retention: retention, tenant: state.listTenant })
    : (system
      ? { color: state.selectedColor }
      : { name, color: state.selectedColor, tenant: state.listTenant });
  const startedAt = Date.now();
  let created = null;
  let result = null;
  listSaving = true;
  $('#list-save').textContent = 'Saving...';
  $('#list-save').disabled = true;
  $('#list-sheet').setAttribute('aria-busy', 'true');
  try {
    if (system) {
      result = await api('/api/lists/' + existing.id, { method: 'PATCH', body });
    } else if (state.editingListId) {
      result = await api('/api/lists/' + state.editingListId, { method: 'PATCH', body });
    } else {
      created = await api('/api/lists', { method: 'POST', body });
    }
    listSnapshot = { name, color: state.selectedColor, completed_retention: retention };
    await settleSubmit(startedAt);
    closeSheet('#list-sheet');
    await loadState();
    if (!system && !state.editingListId) {
      go(state.listTenant === 'notes' ? 'notes/folder/' + created.id
        : state.listTenant === 'docs' ? 'docs/folder/' + created.id : 'list/' + created.id);
    } else {
      requestListAnimation();
      render();
    }
    const purged = result && result.purged || 0;
    if (purged) {
      toast(`${purged} old completed item${purged === 1 ? '' : 's'} deleted`);
    }
  } catch (err) {
    toast(err.message);
  } finally {
    listSaving = false;
    $('#list-save').textContent = 'Save';
    $('#list-sheet').removeAttribute('aria-busy');
    syncListSubmit();
  }
}

let listDeleteArmed = false;
let listDeleteTimer = null;

function resetListDelete() {
  listDeleteArmed = false;
  clearTimeout(listDeleteTimer);
  listDeleteTimer = null;
  if ($('#l-delete')) {
    $('#l-delete').textContent = 'Delete Folder';
    $('#l-delete').setAttribute('aria-label', 'Delete folder');
  }
  if ($('#l-delete-warn')) $('#l-delete-warn').hidden = true;
}

async function deleteList() {
  if (!state.editingListId) return;
  if (!listDeleteArmed) {
    listDeleteArmed = true;
    $('#l-delete').textContent = 'Confirm';
    $('#l-delete').setAttribute('aria-label', 'Confirm delete folder');
    const warn = $('#l-delete-warn');
    warn.textContent = 'Only empty folders can be deleted. Move items out, or permanently delete them from Trash, first.';
    warn.hidden = false;
    warn.scrollIntoView({
      block: 'nearest',
      behavior: MOTION_REDUCED.matches ? 'auto' : 'smooth',
    });
    clearTimeout(listDeleteTimer);
    listDeleteTimer = setTimeout(resetListDelete, INLINE_CONFIRM_MS);
    return;
  }
  const id = state.editingListId;
  resetListDelete();
  try {
    await api('/api/lists/' + id, { method: 'DELETE' });
    state.storage = null;
    closeSheet('#list-sheet');
    await loadState();
    if (state.view === id || viewFolderId(state.view) === id) {
      requestListAnimation();
      go('home');
    } else {
      requestListAnimation();
      render();
    }
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- Push notifications ---------------- */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((err) => {
    console.warn('Service worker registration failed:', err.message);
  });
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function syncPushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    state.subscription = await registration.pushManager.getSubscription();
  } catch {
    state.subscription = null;
  }
  renderSidebar();
  updateNotifyUI();
}

function updateNotifyUI() {
  const enabled = Boolean(state.subscription);
  $('#notify-status').textContent = enabled
    ? 'Notifications are on for this device. You will be notified when an item is due.'
    : 'Allow Workspace to send a notification when an item is due.';
  $('#notify-enable').hidden = enabled;
  $('#notify-test').hidden = !enabled;
  $('#notify-disable').hidden = !enabled;
  $('#notifications-label').textContent = enabled ? 'Notifications On' : 'Notifications';
  const menuStatus = $('#account-notifications-status');
  if (menuStatus) menuStatus.textContent = enabled ? 'On' : 'Off';
}

function openNotifySheet() {
  closeAccountMenu();
  const standalone = window.navigator.standalone === true
    || window.matchMedia('(display-mode: standalone)').matches;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const hint = $('#notify-hint');
  const enable = $('#notify-enable');

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    hint.hidden = false;
    hint.textContent = 'This browser does not support web push notifications.';
    enable.disabled = true;
  } else if (isIOS && !standalone) {
    hint.hidden = false;
    hint.textContent = 'On iPhone or iPad, notifications only work after adding Workspace to your Home Screen: tap Share, then Add to Home Screen, and open it from there.';
    enable.disabled = true;
  } else {
    hint.hidden = true;
    enable.disabled = false;
  }

  updateNotifyUI();
  openSheet('#notify-sheet');
}

async function enableNotifications() {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast('Notification permission was not granted');
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(state.vapidPublicKey),
    });
    await api('/api/push/subscribe', {
      method: 'POST',
      body: { subscription: subscription.toJSON() },
    });
    state.subscription = subscription;
    updateNotifyUI();
  } catch (err) {
    toast(err.message || 'Could not enable notifications');
  }
}

async function disableNotifications() {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = state.subscription || await registration.pushManager.getSubscription();
    if (subscription) {
      await api('/api/push/unsubscribe', {
        method: 'POST',
        body: { endpoint: subscription.endpoint },
      });
      await subscription.unsubscribe();
    }
    state.subscription = null;
    updateNotifyUI();
    toast('Notifications turned off');
  } catch (err) {
    toast(err.message);
  }
}

async function sendTestNotification() {
  try {
    const result = await api('/api/push/test', { method: 'POST' });
    if (!result.sent) toast('No device is subscribed for notifications');
    else toast('Test notification sent');
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- Sheets ---------------- */

let lastFocused = null;
// The page-behind lock fixes <body>; on phones the document is the scroller,
// so keep the background visually in place while the sheet is open and put
// the page back where it was on close.
let sheetPageScroll = null;

function syncSheetState() {
  const anyOpen = $$('.sheet').some((sheet) => !sheet.hidden);
  const wasOpen = document.body.classList.contains('sheet-open');
  if (PAGE_SCROLL_MEDIA.matches && anyOpen && !wasOpen) {
    sheetPageScroll = pageScroller().scrollTop;
    document.body.style.top = `-${sheetPageScroll}px`;
  }
  document.body.classList.toggle('sheet-open', anyOpen);
  if (!anyOpen && wasOpen) {
    const restore = sheetPageScroll;
    sheetPageScroll = null;
    document.body.style.top = '';
    if (restore != null) pageScroller().scrollTop = restore;
  }
  if (!anyOpen && lastFocused && document.contains(lastFocused)) {
    try { lastFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
    lastFocused = null;
  }
}

// Sheets are anchored to browser History so Back closes them like Escape:
// each open pushes one same-URL marker entry (no hashchange, so the background
// never re-renders); one Back press pops one marker and closes the topmost
// sheet with the same cancel semantics as Escape.
let sheetPopGuard = false;

const closingSheets = new WeakSet();
const sheetCloseTimers = new WeakMap();
const SHEET_MOBILE = window.matchMedia('(max-width: 899px)');
let formatGuideReturnFocus = null;

function openFormatGuide(trigger) {
  const sheet = $('#format-guide-sheet');
  if (!sheet || !sheet.hidden) return;
  formatGuideReturnFocus = trigger instanceof HTMLElement
    ? trigger
    : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  openSheet('#format-guide-sheet');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (sheet.hidden) return;
    const done = sheet.querySelector('.sheet-head [data-close]');
    if (done) done.focus({ preventScroll: true });
  }));
}

let pendingDiscard = null;
let discardBehindSheet = null;
let discardReturnFocus = null;

function releaseDiscardPrompt() {
  const behind = discardBehindSheet;
  discardBehindSheet = null;
  if (behind) behind.inert = false;
  const target = discardReturnFocus;
  discardReturnFocus = null;
  return target;
}

function restoreDiscardFocus(target) {
  if (!(target instanceof HTMLElement) || !document.contains(target)) return;
  try { target.focus({ preventScroll: true }); } catch { /* ignore */ }
}

function sheetHasUnsavedChanges(sheet) {
  if (!sheet || sheet.hidden) return false;
  if (sheet.id === 'editor') return editorIsDirty();
  if (sheet.id === 'note-editor') return noteIsDirty();
  if (sheet.id === 'doc-sheet') return docIsDirty();
  return false;
}

function openDiscardPrompt(sheetId, { fromHistory = false } = {}) {
  const prompt = $('#discard-sheet');
  if (!prompt) return;
  if (!prompt.hidden) {
    pendingDiscard = sheetId;
    return;
  }
  if (fromHistory) {
    try {
      const depth = (history.state && history.state.todoSheet) || 0;
      history.pushState({ todoSheet: Math.max(1, depth + 1) }, '', location.href);
    } catch { /* history unavailable */ }
  }
  discardReturnFocus = document.activeElement instanceof HTMLElement
    ? document.activeElement : null;
  discardBehindSheet = topOpenSheet();
  if (discardBehindSheet) discardBehindSheet.inert = true;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  pendingDiscard = sheetId;
  openSheet('#discard-sheet');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (prompt.hidden) return;
    const keep = $('#discard-keep');
    if (keep) keep.focus({ preventScroll: true });
  }));
}

function closeDiscardPrompt() {
  pendingDiscard = null;
  closeSheet('#discard-sheet');
}

function discardPendingChanges() {
  const target = pendingDiscard;
  pendingDiscard = null;
  discardReturnFocus = null;
  closeSheet('#discard-sheet');
  if (target) closeSheet('#' + target);
}

function requestSheetClose(sheet) {
  if (!sheet) return;
  if (sheetHasUnsavedChanges(sheet)) {
    openDiscardPrompt(sheet.id);
    return;
  }
  if (sheet.id === 'settings-sheet') revertSettingsPreview();
  closeSheet('#' + sheet.id);
}

function finishSheetClose(sheet) {
  const timer = sheetCloseTimers.get(sheet);
  if (timer) clearTimeout(timer);
  sheetCloseTimers.delete(sheet);
  closingSheets.delete(sheet);
  if (sheet.id === 'settings-sheet') clearTokenSecret();
  if (sheet.id === 'image-sheet') clearImageCache();
  if (sheet.id === 'pdf-sheet') closePdfViewer();
  if (sheet.id === 'bulk-complete-sheet') pendingBulkCompletion = null;
  if (sheet.id === 'discard-sheet') pendingDiscard = null;
  const discardFocus = sheet.id === 'discard-sheet' ? releaseDiscardPrompt() : null;
  const guideFocus = sheet.id === 'format-guide-sheet' ? formatGuideReturnFocus : null;
  if (sheet.id === 'format-guide-sheet') formatGuideReturnFocus = null;
  sheet.hidden = true;
  sheet.classList.remove('is-visible');
  syncSheetState();
  if (discardFocus) restoreDiscardFocus(discardFocus);
  if (guideFocus && guideFocus.isConnected) {
    try { guideFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}

function openSheet(selector) {
  if (scratchpadState.open) closeScratchpad();
  closeMovePicker();
  closeHighlightPicker();
  if (!$$('.sheet').some((sheet) => !sheet.hidden)) {
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  const sheet = $(selector);
  const timer = sheetCloseTimers.get(sheet);
  if (timer) clearTimeout(timer);
  sheetCloseTimers.delete(sheet);
  closingSheets.delete(sheet);
  sheet.hidden = false;
  if (MOTION_REDUCED.matches || !SHEET_MOBILE.matches) {
    sheet.classList.add('is-visible');
  } else {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!sheet.hidden) sheet.classList.add('is-visible');
    }));
  }
  try {
    const depth = (history.state && history.state.todoSheet || 0) + 1;
    history.pushState({ todoSheet: depth }, '', location.href);
  } catch { /* history unavailable (sandboxed frame): sheets still work */ }
  syncSheetState();
}

// App-initiated close of one sheet: consume exactly one marker entry so the
// user's next Back navigates the background as usual.
function consumeSheetMarker() {
  if (history.state && history.state.todoSheet) {
    sheetPopGuard = true;
    history.back();
  }
}

function closeSheet(selector) {
  const sheet = $(selector);
  if (!sheet) return;
  if (sheet.hidden) {
    consumeSheetMarker();
    syncSheetState();
    return;
  }
  if (closingSheets.has(sheet)) return;
  closingSheets.add(sheet);
  consumeSheetMarker();
  if (MOTION_REDUCED.matches || !SHEET_MOBILE.matches) {
    finishSheetClose(sheet);
    return;
  }
  sheet.classList.remove('is-visible');
  sheetCloseTimers.set(sheet, setTimeout(() => finishSheetClose(sheet), 280));
}

// Close the topmost sheet without touching History — composed by the
// user-facing paths below and used directly by the popstate handler (the
// traversal has already consumed that map's entry).
function closeTopSheetInPlace() {
  const open = $$('.sheet').filter((sheet) => !sheet.hidden);
  if (open.length) {
    const sheet = open[open.length - 1];
    if (sheetHasUnsavedChanges(sheet)) {
      openDiscardPrompt(sheet.id, { fromHistory: true });
      return false;
    }
    if (sheet.id === 'settings-sheet') {
      revertSettingsPreview();
      clearTokenSecret();
    }
    if (sheet.id === 'image-sheet') clearImageCache();
    if (sheet.id === 'pdf-sheet') closePdfViewer();
    if (sheet.id === 'bulk-complete-sheet') pendingBulkCompletion = null;
    if (sheet.id === 'discard-sheet') pendingDiscard = null;
    const discardFocus = sheet.id === 'discard-sheet' ? releaseDiscardPrompt() : null;
    const timer = sheetCloseTimers.get(sheet);
    if (timer) clearTimeout(timer);
    sheetCloseTimers.delete(sheet);
    closingSheets.delete(sheet);
    sheet.hidden = true;
    sheet.classList.remove('is-visible');
    if (discardFocus) restoreDiscardFocus(discardFocus);
  }
  syncSheetState();
  return open.length > 0;
}

function closeTopSheet() {
  const open = $$('.sheet').filter((sheet) => !sheet.hidden);
  if (!open.length) return false;
  const sheet = open[open.length - 1];
  if (sheet.id === 'settings-sheet') revertSettingsPreview();
  closeSheet('#' + sheet.id);
  return true;
}

function topOpenSheet() {
  const open = $$('.sheet').filter((sheet) => !sheet.hidden);
  return open.length ? open[open.length - 1] : null;
}

function focusableIn(sheet) {
  return $$('button, [href], input, select, textarea, [contenteditable="true"], [tabindex]:not([tabindex="-1"])', sheet)
    .filter((node) => !node.disabled && node.offsetParent !== null);
}

// Keep Tab inside the topmost sheet (WCAG 2.2 AA): focus wraps instead of
// escaping to the page behind, and any focus that already escaped is pulled
// back. Contenteditable bodies are included so the trap sees the real order.
function trapSheetTab(event) {
  const sheet = topOpenSheet();
  if (!sheet) return;
  if (event.defaultPrevented) return;
  if (event.target instanceof Element && event.target.closest('#inline-link-picker')) return;
  const focusable = focusableIn(sheet);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (!sheet.contains(event.target) || !sheet.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

document.addEventListener('focusin', (event) => {
  const sheet = topOpenSheet();
  if (!sheet || sheet.contains(event.target)) return;
  if (event.target instanceof Element && event.target.closest('#inline-link-picker')) return;
  const focusable = focusableIn(sheet);
  if (focusable.length) focusable[0].focus({ preventScroll: true });
});

// Interactive swipe: the card follows the pointer and reveals Delete beneath
// it. Completion lives on the checkbox, so there is no Done swipe action.
// Releasing past the threshold asks to delete; otherwise the card springs
// back. Works with touch and mouse (pointer events), vertical scrolling
// passes through untouched (rows declare touch-action: pan-y), and links /
// buttons opt out.
let swipe = null;
let lastSwipeEnd = 0;
let lastDocDragEnd = 0;
let mouseDrag = null;

function swipeContentOf(row) {
  return row ? row.querySelector('.swipe-content') : null;
}

function resetSwipe(row) {
  const content = swipeContentOf(row);
  if (content) {
    content.classList.remove('swiping');
    content.style.transform = '';
  }
  if (row) row.classList.remove('swipe-open', 'swipe-active');
  const action = row ? row.querySelector('.swipe-act.del') : null;
  if (action) {
    action.dataset.confirm = '';
    const label = action.querySelector('.del-label');
    if (label) label.textContent = 'Delete';
    action.setAttribute('aria-label', 'Delete item');
  }
}

function snapSwipeOpen(row) {
  const content = swipeContentOf(row);
  if (!content) return;
  const max = Math.min(140, (row.offsetWidth || 300) * 0.45);
  content.classList.remove('swiping');
  content.style.transform = `translateX(-${max}px)`;
  row.classList.remove('swipe-active');
  row.classList.add('swipe-open');
  const action = row.querySelector('.swipe-act.del');
  if (action) {
    action.dataset.confirm = '';
    const label = action.querySelector('.del-label');
    if (label) label.textContent = 'Delete';
    action.setAttribute('aria-label', 'Delete item');
  }
}

function releaseSwipePointer(current) {
  if (!current || !current.row) return;
  try { current.row.releasePointerCapture(current.pointerId); } catch { /* already released */ }
}

$('#content').addEventListener('pointerdown', (event) => {
  if (state.selection.active) return;
  // Swipe-to-delete was retired in v5.19.1; Delete now lives in the action row
  // on every device. Mouse drags still suppress the click that follows a drag.
  if (event.pointerType === 'mouse') {
    mouseDrag = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  }
});

$('#content').addEventListener('pointermove', (event) => {
  // A mouse drag is not a gesture, but it must not become a click on release.
  if (event.pointerType === 'mouse' && mouseDrag) {
    if (Math.abs(event.clientX - mouseDrag.x) > 8 || Math.abs(event.clientY - mouseDrag.y) > 8) {
      lastSwipeEnd = Date.now();
    }
    return;
  }
  if (!swipe || event.pointerId !== swipe.pointerId) return;
  if (!document.contains(swipe.row)) {
    swipe = null;
    return;
  }
  const dx = event.clientX - swipe.startX;
  const dy = event.clientY - swipe.startY;
  if (!swipe.active) {
    if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
    // A closed row only opens with a leftward drag. From a parked-open row,
    // either direction is a real gesture so the rightward drag can close it
    // under the finger instead of snapping shut on the first few pixels.
    if (!swipe.fromOpen && dx > 0) {
      lastSwipeEnd = Date.now();
      swipe = null;
      return;
    }
    swipe.active = true;
    try { swipe.row.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    const content = swipeContentOf(swipe.row);
    if (content) content.classList.add('swiping');
    swipe.row.classList.add('swipe-active');
  }
  event.preventDefault();
  const content = swipeContentOf(swipe.row);
  if (!content) return;
  const max = Math.min(140, (swipe.row.offsetWidth || 300) * 0.45);
  const base = swipe.fromOpen ? -max : 0;
  const clamped = Math.max(-max, Math.min(0, base + dx));
  content.style.transform = clamped ? `translateX(${clamped}px)` : '';
});

async function endSwipe(commit) {
  const current = swipe;
  swipe = null;
  if (!current || !current.active) return;
  lastSwipeEnd = Date.now();
  releaseSwipePointer(current);
  const exists = current.kind === 'note' ? Boolean(noteById(current.id))
    : current.kind === 'doc' ? Boolean(docById(current.id))
      : Boolean(findReminder(current.id));
  if (!exists || commit === 0) {
    resetSwipe(current.row);
    return;
  }
  // Park the row on the red Delete action. The user must tap Delete, then
  // Confirm — no browser dialog. Completed rows can be deleted too.
  snapSwipeOpen(current.row);
}

function endSwipeFromOpen(close) {
  const current = swipe;
  swipe = null;
  if (!current || !current.active) return;
  lastSwipeEnd = Date.now();
  releaseSwipePointer(current);
  if (close) resetSwipe(current.row);
  else snapSwipeOpen(current.row);
}

$('#content').addEventListener('pointerup', (event) => {
  if (event.pointerType === 'mouse') {
    mouseDrag = null;
    return;
  }
  if (!swipe || event.pointerId !== swipe.pointerId) return;
  if (!swipe.active) {
    swipe = null;
    return;
  }
  const dx = event.clientX - swipe.startX;
  const width = swipe.row.offsetWidth || 300;
  const threshold = Math.min(100, width * 0.35);
  if (swipe.fromOpen) {
    endSwipeFromOpen(dx >= threshold);
    return;
  }
  endSwipe(Math.abs(dx) < threshold ? 0 : dx);
});

$('#content').addEventListener('pointercancel', () => {
  mouseDrag = null;
  if (swipe && swipe.active) {
    if (swipe.fromOpen) snapSwipeOpen(swipe.row);
    else resetSwipe(swipe.row);
    releaseSwipePointer(swipe);
  }
  swipe = null;
});


/* ---------------- Theme & settings ---------------- */

const THEME_PREF_KEY = 'theme-preference';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let themePreference = localStorage.getItem(THEME_PREF_KEY) || 'auto';

function applyTheme(pref, persist = true) {
  themePreference = ['auto', 'light', 'dark'].includes(pref) ? pref : 'auto';
  if (persist) localStorage.setItem(THEME_PREF_KEY, themePreference);
  const update = () => {
    const dark = themePreference === 'dark' || (themePreference === 'auto' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#f5efe6');
    $$('.theme-option-btn').forEach((btn) => {
      const active = btn.dataset.themePref === themePreference;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };
  if (persist) runViewTransition(update);
  else update();
}

function renderDeviceZoneRow() {
  const s = state.settings;
  const serverZone = s.device_zone || '';
  $('#device-zone-label').textContent = serverZone
    ? `Floating items follow ${serverZone} — the last zone a device confirmed${s.device_zone_updated_at ? ` (${new Date(s.device_zone_updated_at).toLocaleString()})` : ''}.`
    : 'No device has confirmed its time zone yet — open the app once online.';
  const device = deviceZone();
  const useDevice = $('#zone-use-device');
  useDevice.hidden = !device || device === canonicalZone(serverZone);
  if (!useDevice.hidden) useDevice.textContent = `Use this device's time zone (${device})`;
}

const SETTINGS_DEFAULT_KEYS = ['default_time_model', 'default_time_zone', 'default_time'];
const SETTINGS_NOTIFY_KEYS = ['repush_enabled', 'repush_cadence_min', 'repush_max', 'quiet_start', 'quiet_end'];
const SETTINGS_UPLOAD_KEYS = ['optimize_uploads'];
let settingsSnapshot = null;
let sortSnapshot = null;
let appearanceSnapshot = null;
let tokenAccessSnapshot = new Map();
let settingsSaving = false;

function appearanceValues() {
  return {
    theme: themePreference,
    density: densityMode(),
  };
}

function appearanceIsDirty() {
  if (!appearanceSnapshot) return false;
  const current = appearanceValues();
  return current.theme !== appearanceSnapshot.theme
    || current.density !== appearanceSnapshot.density;
}

function revertSettingsAppearance() {
  if (!appearanceSnapshot) return;
  const current = appearanceValues();
  if (current.theme !== appearanceSnapshot.theme) applyTheme(appearanceSnapshot.theme);
  if (current.density !== appearanceSnapshot.density) {
    localStorage.setItem(DENSITY_KEY, appearanceSnapshot.density);
    applyDensity(true);
  }
  appearanceSnapshot = null;
}

// Cancel/backdrop/Escape: undo the live previews that are not committed by
// Save — device appearance (theme/density) and the server-backed list
// progress choices.
function revertSettingsPreview() {
  revertSettingsAppearance();
  if (settingsSnapshot && settingsSnapshot.card_body_size) {
    applyCardBodySize(settingsSnapshot.card_body_size);
  }
  if (settingsSnapshot) {
    for (const key of SETTINGS_PROGRESS_KEYS) {
      if (key in settingsSnapshot) state.settings[key] = settingsSnapshot[key];
    }
    $('#set-list-progress').value = getListProgress();
    $('#set-list-progress-range').value = getListProgressRange();
    renderSidebar();
  }
}

function settingsValues() {
  return {
    default_time_model: $('#set-default-model').value,
    default_time_zone: $('#set-default-zone').value,
    default_time: $('#set-default-time').value,
    repush_enabled: $('#set-repush').checked ? '1' : '0',
    repush_cadence_min: $('#set-repush-cadence').value,
    repush_max: $('#set-repush-max').value,
    quiet_start: $('#set-quiet-start').value,
    quiet_end: $('#set-quiet-end').value,
    optimize_uploads: $('#set-optimize-uploads').checked ? '1' : '0',
    card_body_size: $('#set-card-body-size').value,
    list_progress: $('#set-list-progress').value,
    list_progress_range: $('#set-list-progress-range').value,
  };
}

function sortValues() {
  return {
    field: $('#set-sort-field').value,
    dir: $('#set-sort-dir').value,
  };
}

function sortIsDirty() {
  if (!sortSnapshot) return false;
  const current = sortValues();
  return current.field !== sortSnapshot.field || current.dir !== sortSnapshot.dir;
}

function updateSettingsDirty(preserveMessage = false) {
  if (!settingsSnapshot) return;
  const current = settingsValues();
  const dirty = appearanceIsDirty()
    || sortIsDirty()
    || tokenAccessIsDirty()
    || Object.keys(current).some((key) => current[key] !== settingsSnapshot[key]);
  $('#settings-save').disabled = settingsSaving || !dirty;
  if (dirty && !preserveMessage) $('#settings-msg').hidden = true;
}

function openSettings() {
  closeAccountMenu();
  applyTheme(themePreference, false);
  $('#pw-msg').hidden = true;
  $('#settings-msg').hidden = true;
  $('#username-msg').hidden = true;
  $('#username-form').reset();
  updateUsernameDisplay();
  const s = state.settings || {};
  $('#set-density').value = densityMode();
  const bodySize = storedCardBodySize() ?? normalizedCardBodySize(s.card_body_size);
  $('#set-card-body-size').value = String(bodySize);
  applyCardBodySize(bodySize);
  $('#set-default-model').value = ['floating', 'anchored'].includes(s.default_time_model)
    ? s.default_time_model : 'floating';
  renderSettingsZones(s.default_time_zone || '');
  $('#set-default-time').value = s.default_time || '09:00';
  $('#set-repush').checked = s.repush_enabled === '1';
  $('#set-repush-cadence').value = s.repush_cadence_min || '60';
  $('#set-repush-max').value = s.repush_max || '3';
  $('#set-quiet-start').value = s.quiet_start || '23:00';
  $('#set-quiet-end').value = s.quiet_end || '07:00';
  $('#set-optimize-uploads').checked = s.optimize_uploads !== '0';
  $('#set-list-progress').value = getListProgress();
  $('#set-list-progress-range').value = getListProgressRange();
  $('#set-sort-field').value = state.sortDefault.field;
  $('#set-sort-dir').value = state.sortDefault.dir;
  syncSortDirLabels($('#set-sort-field'), $('#set-sort-dir'));
  renderDeviceZoneRow();
  storageLoadError = '';
  renderStorageSettings();
  loadStorageForSettings();
  $('#token-once').hidden = true;
  $('#token-value').textContent = '';
  $('#token-name').value = '';
  tokenAccessSnapshot = new Map();
  if (tokenCache !== null) {
    renderTokenListFromCache();
  } else {
    const active = $('#token-list');
    const revoked = $('#token-list-revoked');
    if (active) active.replaceChildren();
    if (revoked) revoked.replaceChildren();
    updateRevokedHeading();
  }
  loadTokenList();
  $('#settings-save').textContent = 'Save';
  $('#settings-sheet').removeAttribute('aria-busy');
  appearanceSnapshot = appearanceValues();
  settingsSnapshot = settingsValues();
  sortSnapshot = sortValues();
  updateSettingsDirty();
  openSheet('#settings-sheet');
}

async function loadStorageForSettings() {
  const seq = ++storageLoadSeq;
  try {
    const data = await api('/api/storage');
    if (seq !== storageLoadSeq) return;
    state.storage = data;
    storageLoadError = '';
    renderStorageSettings();
  } catch (err) {
    if (seq !== storageLoadSeq) return;
    if (!state.storage) {
      storageLoadError = err.message || 'storage unavailable';
      renderStorageSettings();
    }
  }
}

function settingsMessage(message, ok = false) {
  const node = $('#settings-msg');
  node.textContent = message;
  node.classList.toggle('ok', ok);
  node.hidden = false;
}

async function saveAppSettings() {
  if (settingsSaving) return;
  const current = settingsValues();
  const previous = settingsSnapshot || {};
  const changed = (keys) => keys.some((key) => current[key] !== previous[key]);
  const defaultsChanged = changed(SETTINGS_DEFAULT_KEYS);
  const notifyChanged = changed(SETTINGS_NOTIFY_KEYS);
  const progressChanged = changed(SETTINGS_PROGRESS_KEYS);
  const uploadChanged = changed(SETTINGS_UPLOAD_KEYS);
  const bodySizeChanged = changed(SETTINGS_BODY_KEYS);
  const serverChanged = defaultsChanged || notifyChanged || progressChanged || uploadChanged;
  const appearanceDirty = appearanceIsDirty();
  const sortChanged = sortIsDirty();
  const tokenChanges = tokenAccessChanges();
  const tokensChanged = tokenChanges.length > 0;
  if (!serverChanged && !bodySizeChanged && !appearanceDirty && !sortChanged && !tokensChanged) return;

  const saveBtn = $('#settings-save');
  const startedAt = Date.now();
  settingsSaving = true;
  saveBtn.textContent = 'Saving...';
  saveBtn.disabled = true;
  $('#settings-sheet').setAttribute('aria-busy', 'true');
  try {
    let message = '';
    if (serverChanged) {
      try {
        const serverSettings = { ...current };
        delete serverSettings.card_body_size;
        const result = await api('/api/settings', {
          method: 'POST',
          body: { settings: serverSettings },
        });
        state.settings = result.settings || state.settings;
        cacheListProgress();
        renderSidebar();
        if (defaultsChanged && notifyChanged) {
          message = 'Saved. New item defaults apply to new items only; notification changes apply to all items from now on.';
        } else if (notifyChanged) {
          message = 'Saved — applies to how all items notify from now on.';
        } else if (defaultsChanged) {
          message = 'Saved. Applies to new items only — existing items were not changed.';
        } else if (uploadChanged) {
          message = 'Saved. Upload optimization applies to new uploads only.';
        } else {
          message = 'Saved — folder progress now follows you on all devices.';
        }
        $('#settings-msg').hidden = true;
      } catch (err) {
        settingsMessage(err.message);
        return;
      }
    }
    if (bodySizeChanged) {
      localStorage.setItem(CARD_BODY_SIZE_KEY, String(normalizedCardBodySize(current.card_body_size)));
      message = message
        ? `${message} Card text size applies to this device.`
        : 'Saved — card text size applies to this device.';
    }
    if (sortChanged) {
      const sort = sortValues();
      state.sortDefault = sort;
      state.sortOverrides = {};
      localStorage.setItem('todo.sortField', sort.field);
      localStorage.setItem('todo.sortDir', sort.dir);
      saveSortOverrides();
      await pushSortWrite({ apply_all: true, field: sort.field, dir: sort.dir }, { applyAll: sort });
      sortSnapshot = sort;
      render();
      message = message
        ? `${message} Sorting applied to all folders and views.`
        : 'Saved — sorting applied to all folders.';
    }
    if (tokensChanged) {
      try {
        for (const change of tokenChanges) {
          const profileResult = await api('/api/tokens/' + change.id + '/profile', {
            method: 'POST', body: { profile: change.profile },
          });
          const token = tokenCache && tokenCache.find((item) => item.id === change.id);
          if (token) token.profile = (profileResult && profileResult.profile) || change.profile;
          const permissionResult = await api('/api/tokens/' + change.id + '/permissions', {
            method: 'POST', body: { permissions: change.permissions },
          });
          if (token) token.permissions = (permissionResult && permissionResult.permissions) || change.permissions;
          const saved = token || {
            id: change.id,
            profile: change.profile,
            permissions: change.permissions,
          };
          captureTokenSnapshotFor(saved);
          const row = document.querySelector(`#token-list .token-row[data-token-id="${change.id}"]`);
          if (row && token) {
            updateTokenRowSummary(row, token);
            refreshRowAccessState(row);
          }
          updateSettingsDirty(true);
        }
        message = message
          ? `${message} Token access updated.`
          : 'Saved — token access updated.';
      } catch (err) {
        settingsMessage(err.message);
        updateSettingsDirty(true);
        return;
      }
    }
    if (appearanceDirty) {
      message = message
        ? `${message} Appearance applies to this device.`
        : 'Saved — appearance applies to this device.';
    }
    if (!message) message = 'Saved.';
    settingsSnapshot = current;
    toast(message);
    appearanceSnapshot = null;
    saveBtn.disabled = true;
    await settleSubmit(startedAt);
    closeSheet('#settings-sheet');
  } finally {
    settingsSaving = false;
    saveBtn.textContent = 'Save';
    $('#settings-sheet').removeAttribute('aria-busy');
    updateSettingsDirty(true);
  }
}

const TOKEN_ACCESS_TENANTS = [
  { key: 'reminders', label: 'Reminders', levels: [['read', 'Read only'], ['write', 'Read + write']], deletable: true },
  { key: 'notes', label: 'Notes', levels: [['none', 'No access'], ['read', 'Read only'], ['write', 'Read + write']], deletable: true },
  { key: 'docs', label: 'Docs', levels: [['none', 'No access'], ['read', 'Read only'], ['write', 'Read + write']], deletable: true },
];
const TOKEN_OTHER_SCOPES = [
  ['folders', 'Folders'],
  ['backup', 'Backup'],
  ['batch', 'Batch writes'],
  ['storage:read', 'Storage usage'],
  ['search:read', 'Search'],
];
const TOKEN_OTHER_LABELS = new Map(TOKEN_OTHER_SCOPES);
let tokenCache = null;
let tokenLoadError = '';
let tokenLoadSeq = 0;
let tokenLoading = false;
let storageLoadSeq = 0;
let storageLoadError = '';

function tokenLevelFor(tenant, token) {
  if (tenant === 'reminders') {
    return token && (token.profile === 'write' || token.profile === 'legacy') ? 'write' : 'read';
  }
  const permissions = new Set((token && token.permissions) || []);
  if (permissions.has(`${tenant}:write`)) return 'write';
  if (permissions.has(`${tenant}:read`)) return 'read';
  return 'none';
}

function buildTokenAccessEditor(container, token = null) {
  container.replaceChildren();
  const permissions = (token && token.permissions) || [];
  for (const tenant of TOKEN_ACCESS_TENANTS) {
    const select = el('select', { 'aria-label': `${tenant.label} access` });
    for (const [value, label] of tenant.levels) select.append(el('option', { value, text: label }));
    select.value = tokenLevelFor(tenant.key, token);
    const children = [
      el('span', { class: 'token-access-name', text: tenant.label }),
      select,
    ];
    if (tenant.deletable) {
      children.push(el('label', { class: 'token-access-delete' }, [
        el('input', { type: 'checkbox', value: `${tenant.key}:delete`, checked: permissions.includes(`${tenant.key}:delete`) }),
        el('span', { text: 'Allow delete' }),
      ]));
    }
    container.append(el('div', { class: 'token-access-row' }, children));
  }
  const other = el('div', { class: 'token-access-row token-access-other' }, [
    el('span', { class: 'token-access-name', text: 'Other' }),
  ]);
  const extras = el('div', { class: 'token-access-options' });
  for (const [scope, label] of TOKEN_OTHER_SCOPES) {
    extras.append(el('label', { class: 'token-scope-option' }, [
      el('input', { type: 'checkbox', value: scope, checked: permissions.includes(scope) }),
      el('span', { text: label }),
    ]));
  }
  other.append(extras);
  container.append(other);
}

function tokenAccessValues(container) {
  const profile = container.querySelector('[aria-label="Reminders access"]').value === 'write' ? 'write' : 'read';
  const permissions = [];
  for (const tenant of TOKEN_ACCESS_TENANTS) {
    const select = container.querySelector(`[aria-label="${tenant.label} access"]`);
    const level = select ? select.value : 'none';
    if (tenant.key !== 'reminders') {
      if (level === 'read') permissions.push(`${tenant.key}:read`);
      if (level === 'write') permissions.push(`${tenant.key}:read`, `${tenant.key}:write`);
    }
    const deleteInput = container.querySelector(`input[type="checkbox"][value="${tenant.key}:delete"]`);
    if (deleteInput && deleteInput.checked) permissions.push(`${tenant.key}:delete`);
  }
  for (const [scope] of TOKEN_OTHER_SCOPES) {
    const input = container.querySelector(`input[type="checkbox"][value="${scope}"]`);
    if (input && input.checked) permissions.push(scope);
  }
  return { profile, permissions };
}

function clearTokenSecret() {
  const once = $('#token-once');
  const value = $('#token-value');
  if (once) once.hidden = true;
  if (value) value.textContent = '';
}

function tokenPermissionsKey(permissions) {
  return [...permissions].sort().join('\n');
}

function captureTokenAccessSnapshot() {
  const next = new Map();
  for (const grid of $$('#token-list .token-access-grid[data-token-id]')) {
    const id = Number(grid.dataset.tokenId);
    if (!id) continue;
    const values = tokenAccessValues(grid);
    next.set(id, {
      profile: values.profile,
      permissionsKey: tokenPermissionsKey(values.permissions),
    });
  }
  tokenAccessSnapshot = next;
}

function captureTokenSnapshotFor(token) {
  const permissions = (token && token.permissions) || [];
  tokenAccessSnapshot.set(Number(token.id), {
    profile: tokenLevelFor('reminders', token) === 'write' ? 'write' : 'read',
    permissionsKey: tokenPermissionsKey(permissions),
  });
}

function tokenAccessChanges() {
  const changes = [];
  for (const grid of $$('#token-list .token-access-grid[data-token-id]')) {
    const id = Number(grid.dataset.tokenId);
    const snapshot = tokenAccessSnapshot.get(id);
    if (!snapshot) continue;
    const values = tokenAccessValues(grid);
    if (values.profile === snapshot.profile
      && tokenPermissionsKey(values.permissions) === snapshot.permissionsKey) continue;
    changes.push({ id, profile: values.profile, permissions: values.permissions });
  }
  return changes;
}

function tokenAccessIsDirty() {
  return tokenAccessChanges().length > 0;
}

function tokenAccessSummary(token) {
  const permissions = (token && token.permissions) || [];
  const reminders = tokenLevelFor('reminders', token) === 'write' ? 'read + write' : 'read';
  const parts = [`Reminders ${reminders}${permissions.includes('reminders:delete') ? ' + delete' : ''}`];
  for (const tenant of ['notes', 'docs']) {
    const level = tokenLevelFor(tenant, token);
    const hasDelete = permissions.includes(`${tenant}:delete`);
    if (level === 'none') {
      parts.push(`${tenant === 'notes' ? 'Notes' : 'Docs'} ${hasDelete ? 'delete only' : 'no access'}`);
      continue;
    }
    const label = level === 'write' ? 'read + write' : 'read only';
    parts.push(`${tenant === 'notes' ? 'Notes' : 'Docs'} ${label}${hasDelete ? ' + delete' : ''}`);
  }
  const extras = permissions
    .filter((scope) => TOKEN_OTHER_LABELS.has(scope))
    .map((scope) => TOKEN_OTHER_LABELS.get(scope));
  if (extras.length) parts.push(extras.join(' + '));
  return parts.join(' · ');
}

function tokenPermissionsKeyFromToken(token) {
  return tokenPermissionsKey((token && token.permissions) || []);
}

function tokenMetaText(token) {
  const used = token.last_used_at ? new Date(token.last_used_at).toLocaleDateString() : 'never';
  return `${token.revoked_at ? 'revoked' : `used ${used}`} · ${tokenAccessSummary(token)}`;
}

function updateTokenRowSummary(row, token) {
  if (!row) return;
  const meta = row.querySelector('.token-meta');
  if (!meta) return;
  const text = tokenMetaText(token);
  meta.textContent = text;
  meta.title = text;
}

function refreshRowAccessState(row) {
  if (!row) return;
  const stateNode = row.querySelector('.token-access-state');
  const grid = row.querySelector('.token-access-grid');
  const snapshot = tokenAccessSnapshot.get(Number(row.dataset.tokenId));
  if (!stateNode || !grid || !snapshot) return;
  const values = tokenAccessValues(grid);
  const dirty = values.profile !== snapshot.profile
    || tokenPermissionsKey(values.permissions) !== snapshot.permissionsKey;
  row.dataset.accessDirty = dirty ? '1' : '0';
  stateNode.textContent = dirty ? 'Unsaved changes — use Save at top' : 'Saved';
  stateNode.classList.toggle('is-dirty', dirty);
}

function armTokenConfirm(button, idleLabel, confirmLabel, armedLabel, reset) {
  let armed = false;
  let timer = null;
  const resetButton = () => {
    armed = false;
    clearTimeout(timer);
    timer = null;
    if (!button.disabled) {
      button.textContent = idleLabel;
      button.setAttribute('aria-label', armedLabel);
    }
    if (reset) reset();
  };
  button.addEventListener('click', () => {
    if (button.disabled) return;
    if (!armed) {
      armed = true;
      button.textContent = 'Confirm';
      button.setAttribute('aria-label', confirmLabel);
      clearTimeout(timer);
      timer = setTimeout(resetButton, INLINE_CONFIRM_MS);
      return;
    }
    clearTimeout(timer);
    timer = null;
    armed = false;
    button.dataset.confirmed = '1';
  });
  return resetButton;
}

function buildAccessPanel(row, token) {
  const grid = el('div', { class: 'token-access-grid', 'data-token-id': String(token.id) });
  buildTokenAccessEditor(grid, token);
  const state = el('span', { class: 'token-access-state', text: 'Saved' });
  grid.addEventListener('change', () => {
    refreshRowAccessState(row);
    updateSettingsDirty();
  });
  const panel = el('div', { class: 'token-access-panel' }, [
    el('div', { class: 'token-access-head' }, [
      el('span', { class: 'token-access-title', text: `Access for ${token.name || 'token'}` }),
      state,
    ]),
    grid,
  ]);
  panel.hidden = true;
  return panel;
}

function buildActiveTokenRow(token) {
  const tokenName = token.name || 'token';
  const row = el('div', { class: 'token-row', 'data-token-id': String(token.id) });
  const meta = el('span', { class: 'token-meta' });
  const info = el('div', { class: 'token-info' }, [
    el('span', { class: 'token-name', text: tokenName }),
    meta,
  ]);
  const accessButton = el('button', {
    type: 'button',
    class: 'secondary-btn small-btn',
    text: 'Access',
    'aria-expanded': 'false',
    'aria-label': `Edit access for token ${tokenName}`,
  });
  const revokeButton = el('button', {
    type: 'button',
    class: 'secondary-btn small-btn',
    text: 'Revoke',
    'aria-label': `Revoke token ${tokenName}`,
  });
  const actions = el('div', { class: 'token-actions' }, [accessButton, revokeButton]);
  const panel = buildAccessPanel(row, token);
  accessButton.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    accessButton.textContent = open ? 'Close' : 'Access';
    accessButton.setAttribute('aria-expanded', String(open));
    if (open) {
      refreshRowAccessState(row);
      const focusTarget = panel.querySelector('select, input');
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    }
  });
  const resetRevoke = armTokenConfirm(
    revokeButton,
    'Revoke',
    `Confirm revoke token ${tokenName}`,
    `Revoke token ${tokenName}`,
  );
  revokeButton.addEventListener('click', async () => {
    if (revokeButton.dataset.confirmed !== '1') return;
    delete revokeButton.dataset.confirmed;
    resetRevoke();
    if (row.dataset.accessDirty === '1') {
      const stateNode = row.querySelector('.token-access-state');
      if (stateNode) {
        stateNode.textContent = 'Save or discard access changes before revoking';
        stateNode.classList.add('is-dirty');
      }
      panel.hidden = false;
      accessButton.textContent = 'Close';
      accessButton.setAttribute('aria-expanded', 'true');
      return;
    }
    const cached = tokenCache && tokenCache.find((item) => item.id === token.id);
    const previous = cached ? { ...cached } : { ...token };
    if (!cached) return;
    const activeList = row.parentNode;
    const activeNext = row.nextElementSibling;
    const pendingRevokedAt = new Date().toISOString();
    cached.revoked_at = pendingRevokedAt;
    tokenAccessSnapshot.delete(token.id);
    row.classList.add('is-revoked', 'is-pending');
    row.querySelectorAll('button, select, input').forEach((control) => { control.disabled = true; });
    panel.hidden = true;
    accessButton.hidden = true;
    revokeButton.textContent = 'Revoking…';
    const metaNode = row.querySelector('.token-meta');
    if (metaNode) {
      metaNode.textContent = `revoking · ${tokenAccessSummary(cached)}`;
      metaNode.title = metaNode.textContent;
    }
    const collapse = collapseRowOut(row);
    try {
      const result = await api('/api/tokens/' + token.id + '/revoke', { method: 'POST' });
      cached.revoked_at = (result && result.revoked_at) || pendingRevokedAt;
      await collapse.done;
      const revokedRow = buildRevokedTokenRow(cached);
      const revokedList = $('#token-list-revoked');
      revokedList.append(revokedRow);
      updateRevokedHeading();
      updateSettingsDirty();
      toast('Token revoked');
    } catch (err) {
      collapse.cancel();
      Object.assign(cached, previous);
      tokenAccessSnapshot.delete(token.id);
      captureTokenSnapshotFor(previous);
      const restored = buildActiveTokenRow(previous);
      if (row.isConnected) {
        row.replaceWith(restored);
      } else if (activeList) {
        if (activeNext && activeNext.parentNode === activeList) activeList.insertBefore(restored, activeNext);
        else activeList.append(restored);
      }
      captureTokenSnapshotFor(previous);
      refreshRowAccessState(restored);
      updateRevokedHeading();
      updateSettingsDirty();
      toast(err.message);
    }
  });
  updateTokenRowSummary(row, token);
  row.append(info, actions, panel);
  return row;
}

function buildRevokedTokenRow(token) {
  const tokenName = token.name || 'token';
  const row = el('div', { class: 'token-row is-revoked', 'data-token-id': String(token.id) });
  const meta = el('span', { class: 'token-meta', text: tokenMetaText(token) });
  meta.title = meta.textContent;
  row.append(
    el('div', { class: 'token-info' }, [
      el('span', { class: 'token-name', text: tokenName }),
      meta,
    ]),
  );
  const deleteButton = el('button', {
    type: 'button',
    class: 'secondary-btn small-btn token-delete-btn',
    text: 'Delete',
    'aria-label': `Delete token ${tokenName} permanently`,
  });
  const resetDelete = armTokenConfirm(
    deleteButton,
    'Delete',
    `Confirm delete token ${tokenName} permanently`,
    `Delete token ${tokenName} permanently`,
  );
  deleteButton.addEventListener('click', async () => {
    if (deleteButton.dataset.confirmed !== '1') return;
    delete deleteButton.dataset.confirmed;
    resetDelete();
    if (!tokenCache) return;
    const index = tokenCache.findIndex((item) => item.id === token.id);
    if (index < 0) return;
    const previous = { ...tokenCache[index] };
    const list = row.parentNode;
    const nextRow = row.nextElementSibling;
    tokenCache.splice(index, 1);
    tokenAccessSnapshot.delete(token.id);
    deleteButton.disabled = true;
    deleteButton.textContent = 'Deleting…';
    const collapse = collapseRowOut(row, () => updateRevokedHeading());
    updateSettingsDirty();
    try {
      await api('/api/tokens/' + token.id, { method: 'DELETE' });
      toast('Token deleted');
    } catch (err) {
      collapse.cancel();
      tokenCache.splice(Math.min(index, tokenCache.length), 0, previous);
      const restored = buildRevokedTokenRow(previous);
      if (row.isConnected) {
        row.replaceWith(restored);
      } else if (list) {
        if (nextRow && nextRow.parentNode === list) list.insertBefore(restored, nextRow);
        else list.append(restored);
      }
      updateRevokedHeading();
      updateSettingsDirty();
      toast(err.message);
    }
  });
  row.append(el('div', { class: 'token-actions' }, [deleteButton]));
  return row;
}

function updateRevokedHeading() {
  const revoked = $('#token-list-revoked');
  const heading = $('#token-revoked-heading');
  if (!revoked || !heading) return;
  heading.hidden = revoked.children.length === 0;
}

function setTokenLoading(loading) {
  tokenLoading = loading;
  const node = $('#token-loading');
  if (node) node.hidden = !loading;
}

function renderTokenListFromCache() {
  const active = $('#token-list');
  const revoked = $('#token-list-revoked');
  if (!active || !revoked) return;
  active.replaceChildren();
  revoked.replaceChildren();
  tokenAccessSnapshot = new Map();
  if (tokenCache === null) {
    if (tokenLoadError) {
      const message = el('p', { class: 'form-msg', text: tokenLoadError });
      const retry = el('button', {
        type: 'button',
        class: 'secondary-btn small-btn',
        text: 'Retry',
        onclick: () => loadTokenList(),
      });
      active.append(message, retry);
    }
    updateRevokedHeading();
    return;
  }
  if (!tokenCache.length) {
    active.append(el('p', { class: 'notify-hint', text: 'No tokens yet.' }));
    updateRevokedHeading();
    return;
  }
  const activeTokens = tokenCache.filter((token) => !token.revoked_at);
  const revokedTokens = tokenCache.filter((token) => token.revoked_at);
  if (!activeTokens.length) {
    active.append(el('p', { class: 'notify-hint', text: 'No active tokens.' }));
  }
  for (const token of activeTokens) active.append(buildActiveTokenRow(token));
  for (const token of revokedTokens) revoked.append(buildRevokedTokenRow(token));
  captureTokenAccessSnapshot();
  $$('#token-list .token-row').forEach(refreshRowAccessState);
  updateRevokedHeading();
}

async function loadTokenList() {
  const seq = ++tokenLoadSeq;
  tokenLoadError = '';
  setTokenLoading(true);
  if (tokenCache === null) renderTokenListFromCache();
  try {
    const data = await api('/api/tokens');
    if (seq !== tokenLoadSeq) return;
    setTokenLoading(false);
    const hasOpenEditor = Boolean(document.querySelector('#api-tokens-group .token-access-panel:not([hidden])'));
    if (tokenAccessIsDirty() || hasOpenEditor) return;
    tokenCache = data.tokens || [];
    renderTokenListFromCache();
  } catch (err) {
    if (seq !== tokenLoadSeq) return;
    setTokenLoading(false);
    tokenLoadError = err.message || 'Could not load tokens';
    if (tokenCache === null) renderTokenListFromCache();
  }
}

function insertActiveTokenRow(token) {
  const active = $('#token-list');
  if (!active) return;
  const empty = active.querySelector('.notify-hint');
  if (empty) empty.remove();
  captureTokenSnapshotFor(token);
  const row = buildActiveTokenRow(token);
  active.append(row);
  refreshRowAccessState(row);
}

async function generateToken() {
  const button = $('#token-generate');
  const name = $('#token-name').value.trim() || 'agent';
  const access = tokenAccessValues($('#token-access-new'));
  const profile = access.profile;
  const permissions = access.permissions;
  const startedAt = Date.now();
  button.disabled = true;
  button.textContent = 'Generating…';
  try {
    const result = await api('/api/tokens', { method: 'POST', body: { name, profile, permissions } });
    const token = {
      id: result.id,
      name: result.name || name,
      profile: result.profile || profile,
      permissions: result.permissions || permissions,
      created_at: result.created_at,
      last_used_at: null,
      revoked_at: null,
    };
    $('#token-value').textContent = result.token;
    $('#token-once').hidden = false;
    $('#token-name').value = '';
    if (tokenCache === null) {
      tokenCache = [token];
      tokenLoadSeq += 1;
      tokenLoadError = '';
      setTokenLoading(false);
      renderTokenListFromCache();
    } else if (!tokenCache.some((item) => item.id === token.id)) {
      tokenCache.push(token);
      insertActiveTokenRow(token);
    }
    updateRevokedHeading();
    updateSettingsDirty();
  } catch (err) {
    toast(err.message);
  } finally {
    await settleSubmit(startedAt, 700).catch(() => {});
    button.disabled = false;
    button.textContent = 'Generate token';
  }
}

async function downloadWorkspaceFile(pathname, fallbackName, successMessage) {
  const res = await fetch(pathname, { credentials: 'same-origin' });
  if (!res.ok) {
    let message = 'Download failed';
    try {
      const data = await res.json();
      if (data && data.error) message = data.error;
    } catch { /* non-JSON error */ }
    throw new Error(message);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const name = match ? match[1] : fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  if (successMessage) toast(successMessage);
}

async function exportBackup() {
  try {
    await downloadWorkspaceFile(
      '/api/export',
      `workspace-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'Backup downloaded',
    );
  } catch (err) {
    toast(err.message || 'Export failed');
  }
}

function openExports() {
  closeAccountMenu();
  openSheet('#exports-sheet');
}

async function runCsvExport(pathname, fallbackName) {
  try {
    await downloadWorkspaceFile(
      pathname,
      `${fallbackName}-${new Date().toISOString().slice(0, 10)}.csv`,
      'CSV downloaded',
    );
  } catch (err) {
    toast(err.message || 'Export failed');
  }
}

function exportComplete() {
  const link = document.createElement('a');
  link.href = '/api/export/complete';
  link.download = `workspace-complete-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  toast('Complete download started');
}

function importMessage(message, ok = false) {
  const node = $('#import-msg');
  node.textContent = message;
  node.classList.toggle('ok', ok);
  node.hidden = false;
}

async function importBackupFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const result = await api('/api/import', { method: 'POST', body: { data } });
    importMessage(
      `Imported ${result.listsAdded} lists and ${result.remindersAdded} items ` +
      `(${result.listsSkipped + result.remindersSkipped + result.occurrencesSkipped} skipped as already present).`,
      true
    );
    await loadState();
    render();
  } catch (err) {
    importMessage(err.message);
  }
}

function updateUsernameDisplay() {
  const node = $('#username-display');
  if (node) node.textContent = state.username ? `Username: ${state.username}` : 'Username: not set';
}

function usernameMessage(message, ok = false) {
  const node = $('#username-msg');
  node.textContent = message;
  node.classList.toggle('ok', ok);
  node.hidden = false;
}

async function changeUsername(event) {
  event.preventDefault();
  const username = $('#username-new').value.trim();
  const current = $('#username-current-password').value;
  if (!username) return usernameMessage('Choose a username');
  if (username.length > 50) return usernameMessage('Username must be 50 characters or fewer');
  if (!current) return usernameMessage('Enter your current password');
  try {
    const result = await api('/api/account/username', {
      method: 'POST',
      body: { username, currentPassword: current },
    });
    state.username = result.username;
    state.needsUsername = false;
    state.usernameRequired = true;
    updateUsernameDisplay();
    updateUsernameGate();
    $('#username-form').reset();
    usernameMessage('Username updated', true);
  } catch (err) {
    usernameMessage(err.message);
  }
}

function passwordMessage(message, ok = false) {
  const node = $('#pw-msg');
  node.textContent = message;
  node.classList.toggle('ok', ok);
  node.hidden = false;
}

async function changePassword(event) {
  event.preventDefault();
  const current = $('#pw-current').value;
  const next = $('#pw-new').value;
  const confirm = $('#pw-confirm').value;
  if (next.length < 8) return passwordMessage('Use at least 8 characters');
  if (next !== confirm) return passwordMessage('New passwords do not match');
  try {
    await api('/api/password', {
      method: 'POST',
      body: { current_password: current, new_password: next, confirm_password: confirm },
    });
    $('#password-form').reset();
    passwordMessage('Password updated — other sessions signed out', true);
  } catch (err) {
    passwordMessage(err.message);
  }
}

applyTheme(themePreference, false);
darkQuery.addEventListener('change', () => {
  if (themePreference === 'auto') applyTheme('auto', false);
});

/* ---------------- Events ---------------- */

$('#auth-form').addEventListener('submit', submitAuth);

$('#smart-nav').addEventListener('click', (event) => {
  const row = event.target.closest('.nav-row');
  if (!row) return;
  clearSearch();
  go(row.dataset.view);
  closeAccountMenu();
});

$('#tenant-switch').addEventListener('click', (event) => {
  const btn = event.target.closest('.tenant-btn');
  if (!btn) return;
  setTenant(btn.dataset.tenant);
  closeAccountMenu();
});

// Tenant swipe mirrors the image carousel: release past a horizontal
// threshold, then animate the new tenant in from the matching side.
let tenantSwipeStart = null;
let tenantSwipeSuppressClickUntil = 0;
const tenantSwipeSurface = $('.sidebar');

function canStartTenantSwipe(target) {
  if (document.body.dataset.screen !== 'home' || state.view !== 'home') return false;
  if (state.search || $('#search-form').classList.contains('open')) return false;
  if ($$('.sheet').some((sheet) => !sheet.hidden)) return false;
  if (!target) return false;
  // The tenant bar, smart-view rows and folder rows are safe gesture
  // surfaces. Folder rows only reserve their drag handle; the rest of the row
  // still opens the folder on tap.
  if (target.closest('.list-grip')) return false;
  if (target.closest('.tenant-switch, .nav-row, .list-row')) return true;
  return !target.closest('button, a, input, textarea, select, [contenteditable="true"], .reminder, .day-peek, .sidebar-head, .sidebar-foot');
}

tenantSwipeSurface.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' || !canStartTenantSwipe(event.target)) return;
  tenantSwipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
});

tenantSwipeSurface.addEventListener('pointerup', (event) => {
  if (!tenantSwipeStart || event.pointerId !== tenantSwipeStart.id) return;
  const dx = event.clientX - tenantSwipeStart.x;
  const dy = event.clientY - tenantSwipeStart.y;
  tenantSwipeStart = null;
  if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
  const direction = dx < 0 ? 1 : -1;
  const index = TENANTS.indexOf(state.tenant);
  const next = TENANTS[(index + direction + TENANTS.length) % TENANTS.length];
  tenantSwipeSuppressClickUntil = performance.now() + 500;
  setTenant(next, direction);
});

tenantSwipeSurface.addEventListener('click', (event) => {
  if (performance.now() >= tenantSwipeSuppressClickUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

tenantSwipeSurface.addEventListener('pointercancel', () => {
  tenantSwipeStart = null;
});

// Inside a folder or smart view, a rightward swipe simulates the Back icon.
// Leftward swipes stay reserved for row Delete.
let detailSwipeStart = null;
let detailSwipeSuppressClickUntil = 0;
const detailSwipeSurface = $('.main');

function canStartDetailSwipe(target) {
  if (isSplitLayout()) return false;
  if (document.body.dataset.screen !== 'detail' || state.view === 'home') return false;
  if (state.search || $('#main-search-form').classList.contains('open')) return false;
  if ($$('.sheet').some((sheet) => !sheet.hidden)) return false;
  if (!target) return false;
  if (target.closest('.reminder.swipe-open')) return false;
  return !target.closest('button, a, input, textarea, select, [contenteditable="true"], .sheet');
}

detailSwipeSurface.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' || !canStartDetailSwipe(event.target)) return;
  detailSwipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
});

detailSwipeSurface.addEventListener('pointerup', (event) => {
  if (!detailSwipeStart || event.pointerId !== detailSwipeStart.id) return;
  const dx = event.clientX - detailSwipeStart.x;
  const dy = event.clientY - detailSwipeStart.y;
  detailSwipeStart = null;
  if (dx < 40 || dx <= Math.abs(dy) * 1.2) return;
  detailSwipeSuppressClickUntil = performance.now() + 500;
  go('home');
});

detailSwipeSurface.addEventListener('pointercancel', () => {
  detailSwipeStart = null;
});

document.addEventListener('click', (event) => {
  if (performance.now() >= detailSwipeSuppressClickUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);


$('#new-list-2').addEventListener('click', () => openListSheet(null));
$('#back-btn').addEventListener('click', () => {
  clearSearch();
  go('home');
});
$('#logout-btn').addEventListener('click', logout);
$('#notifications-btn').addEventListener('click', openNotifySheet);
$('#settings-btn').addEventListener('click', openSettings);
$('#password-form').addEventListener('submit', changePassword);
$('#username-form').addEventListener('submit', changeUsername);
$('#gate-form').addEventListener('submit', submitUsernameGate);
$$('.theme-option-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyTheme(btn.dataset.themePref);
    updateSettingsDirty();
  });
});
$('#notify-enable').addEventListener('click', enableNotifications);
$('#notify-disable').addEventListener('click', disableNotifications);
$('#notify-test').addEventListener('click', sendTestNotification);
$('#settings-save').addEventListener('click', saveAppSettings);
$('#set-card-body-size').addEventListener('input', (event) => applyCardBodySize(event.target.value));
$('#settings-sheet').addEventListener('input', () => updateSettingsDirty());
$('#settings-sheet').addEventListener('change', () => updateSettingsDirty());
$('#set-density').addEventListener('change', () => {
  const density = DENSITY_MODES.includes($('#set-density').value) ? $('#set-density').value : 'comfortable';
  localStorage.setItem(DENSITY_KEY, density);
  applyDensity(true);
  updateSettingsDirty();
});
$('#set-list-progress').addEventListener('change', () => {
  previewListProgress($('#set-list-progress').value);
});
$('#set-list-progress-range').addEventListener('change', () => {
  previewListProgressRange($('#set-list-progress-range').value);
});
$('#zone-use-device').addEventListener('click', useThisDeviceZone);
$('#zone-keep').addEventListener('click', keepDeviceZone);
$('#zone-move').addEventListener('click', moveDeviceZone);
$('#token-generate').addEventListener('click', generateToken);
$('#token-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#token-value').textContent);
    toast('Token copied');
  } catch {
    toast('Copy failed — select the token manually');
  }
});
$('#export-btn').addEventListener('click', exportBackup);
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', (event) => {
  importBackupFile(event.target.files[0]);
  event.target.value = '';
});

function addNewItemForTenant() {
  if (state.tenant === 'notes') openNoteEditor(null);
  else if (state.tenant === 'docs') chooseDocsFiles();
  else openEditor(null);
}

$('#fab-add').addEventListener('click', addNewItemForTenant);

/* ---------------- Inline slash links ---------------- */

let inlinePicker = null;
let suppressInlineTrigger = false;
const INLINE_FIELDS = '#e-notes, #n-body, #doc-description';

function inlineSource(field) {
  if (field.id === 'e-notes') return { type: 'reminder', id: state.editingId };
  if (field.id === 'n-body') return { type: 'note', id: state.noteEditingId };
  return { type: 'doc', id: state.docEditingId };
}

function inlinePickerItems() {
  const { tenant, folderId } = inlinePicker;
  const source = inlinePicker.source;
  if (tenant === 'reminders') {
    return state.reminders
      .filter((item) => item.list_id === folderId && !(source.type === 'reminder' && source.id === item.id))
      .map((item) => ({ type: 'reminder', id: item.id, title: item.title, completed: item.completed }));
  }
  if (tenant === 'notes') {
    return state.notes
      .filter((item) => item.folder_id === folderId && !(source.type === 'note' && source.id === item.id))
      .map((item) => ({ type: 'note', id: item.id, title: item.title }));
  }
  return state.docs
    .filter((item) => item.folder_id === folderId && !(source.type === 'doc' && source.id === item.id))
    .map((item) => ({ type: 'doc', id: item.id, title: item.name }));
}

function closeInlinePicker({ restoreSlash = false, refocus = true } = {}) {
  const ctx = inlinePicker;
  if (!ctx) return;
  inlinePicker = null;
  $('#inline-link-picker').hidden = true;
  if (restoreSlash && ctx.range) {
    try {
      suppressInlineTrigger = true;
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(ctx.range);
      const slash = document.createTextNode('/');
      ctx.range.insertNode(slash);
      const after = document.createRange();
      after.setStart(slash, 1);
      after.collapse(true);
      selection.removeAllRanges();
      selection.addRange(after);
      ctx.field.dispatchEvent(new Event('input', { bubbles: true }));
      if (refocus) ctx.field.focus({ preventScroll: true });
    } catch { /* field changed */ } finally {
      suppressInlineTrigger = false;
    }
  } else if (refocus) {
    try { ctx.field.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}

function inlinePickerBack() {
  if (!inlinePicker) return;
  if (inlinePicker.level === 'item') {
    inlinePicker.level = 'folder';
    renderInlinePicker();
    return;
  }
  if (inlinePicker.level === 'folder') {
    inlinePicker.level = 'tenant';
    inlinePicker.tenant = null;
    inlinePicker.folderId = null;
    renderInlinePicker();
    return;
  }
  closeInlinePicker({ restoreSlash: true });
}

function positionInlinePicker() {
  if (!inlinePicker) return;
  const picker = $('#inline-link-picker');
  picker.hidden = false;
  const rect = inlinePicker.anchorRect;
  const width = picker.offsetWidth || 300;
  const height = picker.offsetHeight || 250;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
  picker.style.left = `${left}px`;
  picker.style.top = `${top}px`;
}

function renderInlinePicker() {
  if (!inlinePicker) return;
  const picker = $('#inline-link-picker');
  const list = $('#inline-link-list');
  list.setAttribute('role', 'listbox');
  const title = $('#inline-link-title');
  const back = $('#inline-link-back');
  const { level, tenant, folderId } = inlinePicker;
  back.hidden = level === 'tenant';
  if (level === 'tenant') title.textContent = 'Link to';
  else if (level === 'folder') title.textContent = ({ reminders: 'Reminders', notes: 'Notes', docs: 'Documents' })[tenant];
  else title.textContent = listById(folderId) ? listById(folderId).name : 'Items';
  list.replaceChildren();
  const addRow = (label, meta, onClick) => {
    const row = el('button', { type: 'button', class: 'inline-link-row', role: 'option', onclick: onClick }, [
      el('span', { text: label }),
      meta ? el('small', { text: meta }) : null,
    ]);
    list.append(row);
    return row;
  };
  if (level === 'tenant') {
    addRow('Reminders', '', () => { inlinePicker.tenant = 'reminders'; inlinePicker.level = 'folder'; renderInlinePicker(); });
    addRow('Notes', '', () => { inlinePicker.tenant = 'notes'; inlinePicker.level = 'folder'; renderInlinePicker(); });
    addRow('Documents', '', () => { inlinePicker.tenant = 'docs'; inlinePicker.level = 'folder'; renderInlinePicker(); });
  } else if (level === 'folder') {
    for (const folder of foldersFor(tenant)) {
      addRow(folder.name, '', () => { inlinePicker.folderId = folder.id; inlinePicker.level = 'item'; renderInlinePicker(); });
    }
    if (!foldersFor(tenant).length) list.append(el('p', { class: 'inline-link-empty', text: 'No folders yet.' }));
  } else {
    const items = inlinePickerItems();
    for (const item of items) {
      addRow(item.title, item.completed ? 'Completed' : '', () => insertInlineLink(item.type, item.id));
    }
    if (!items.length) list.append(el('p', { class: 'inline-link-empty', text: 'No items in this folder.' }));
  }
  requestAnimationFrame(() => {
    positionInlinePicker();
    const first = list.querySelector('.inline-link-row');
    if (first) first.focus({ preventScroll: true });
  });
}

function openInlinePicker(field, range, anchorRect, source) {
  inlinePicker = { field, range, anchorRect, source, level: 'tenant', tenant: null, folderId: null };
  $('#inline-link-picker').hidden = false;
  renderInlinePicker();
}

function insertInlineLink(type, id) {
  const ctx = inlinePicker;
  if (!ctx) return;
  inlinePicker = null;
  $('#inline-link-picker').hidden = true;
  const range = ctx.range;
  try {
    range.deleteContents();
    const anchor = wsLinkAnchor(type, id);
    const space = document.createTextNode('\u00A0\u200B');
    const frag = document.createDocumentFragment();
    frag.append(anchor, space);
    range.insertNode(frag);
    const selection = window.getSelection();
    const after = document.createRange();
    after.setStart(space, space.length);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
    ctx.field.focus({ preventScroll: true });
    ctx.field.dispatchEvent(new Event('input', { bubbles: true }));
  } catch {
    toast('Could not insert link');
  }
}

function maybeOpenInlinePicker(field) {
  if (inlinePicker || suppressInlineTrigger) return;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE || range.startOffset < 1) return;
  const text = node.nodeValue || '';
  const offset = range.startOffset;
  if (text[offset - 1] !== '/') return;
  const before = offset > 1 ? text[offset - 2] : '';
  if (before && !/\s/.test(before)) return;
  const caretRect = range.getClientRects()[0] || range.getBoundingClientRect();
  const fieldRect = field.getBoundingClientRect();
  const anchorRect = (caretRect.width || caretRect.height)
    ? caretRect
    : { left: fieldRect.left + 18, top: fieldRect.top + 18, bottom: fieldRect.top + 40 };
  const slash = document.createRange();
  slash.setStart(node, offset - 1);
  slash.setEnd(node, offset);
  slash.deleteContents();
  const caret = document.createRange();
  caret.setStart(node, offset - 1);
  caret.collapse(true);
  selection.removeAllRanges();
  selection.addRange(caret);
  openInlinePicker(field, caret.cloneRange(), anchorRect, inlineSource(field));
}

function navigateInlineTarget(type, id) {
  const target = wsLinkTarget(type, id);
  if (!target) return toast('Linked item is unavailable');
  pendingInlineFocus = { type, id };
  if (type === 'reminder') {
    const folderId = target.list_id;
    pendingInlineFocus.completed = Boolean(target.completed);
    state.tenant = 'reminders';
    if (state.view === folderId) {
      state.showCompleted = Boolean(target.completed);
      render();
    } else {
      go('list/' + folderId);
    }
    return;
  }
  if (type === 'note') {
    const next = 'notes-folder-' + target.folder_id;
    state.tenant = 'notes';
    if (state.view === next) render(); else go('notes/folder/' + target.folder_id);
  } else {
    const next = 'docs-folder-' + target.folder_id;
    state.tenant = 'docs';
    if (state.view === next) render(); else go('docs/folder/' + target.folder_id);
  }
}

let pendingInlineFocus = null;

function applyPendingInlineFocus() {
  if (!pendingInlineFocus) return;
  const { type, id } = pendingInlineFocus;
  const selector = type === 'reminder' ? `[data-reminder-id="${id}"]`
    : type === 'note' ? `[data-note-id="${id}"]` : `[data-doc-id="${id}"]`;
  const row = document.querySelector(selector);
  if (!row) {
    if (type !== 'reminder' && cardBatch && cardBatch.shown < cardBatch.items.length) {
      loadCardBatch();
      setTimeout(applyPendingInlineFocus, 80);
      return;
    }
    pendingInlineFocus = null;
    toast('Linked item is not in this folder');
    return;
  }
  pendingInlineFocus = null;
  row.scrollIntoView({ block: 'center' });
  row.classList.add('inline-target-highlight');
  setTimeout(() => row.classList.remove('inline-target-highlight'), 2200);
}

function escapeBack() {
  if (inlinePicker) { inlinePickerBack(); return true; }
  const menu = getAccountMenu();
  if (menu && !menu.hidden) { closeAccountMenu(); return true; }
  const openSheets = $$('.sheet').filter((sheet) => !sheet.hidden);
  if (openSheets.length) { requestSheetClose(openSheets[openSheets.length - 1]); return true; }
  const homeSearch = $('#search-form');
  const mainSearch = $('#main-search-form');
  if (state.search || homeSearch.classList.contains('open') || mainSearch.classList.contains('open')) {
    closeSearchOverlay(true, true);
    return true;
  }
  if (expandedNoteId) { collapseExpandedNote(); return true; }
  if (state.selection.active) { exitSelection(); return true; }
  if (!isSplitLayout() && document.body.dataset.screen === 'detail') { go('home'); return true; }
  return false;
}

const FINE_POINTER = window.matchMedia('(pointer: fine)');
const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const shortcutSearchKey = $('#shortcut-search-key');
if (shortcutSearchKey) shortcutSearchKey.textContent = IS_MAC ? '⌘K' : 'Ctrl K';

function shortcutTextTarget(target) {
  return target instanceof Element
    && Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

function shortcutItems() {
  const source = window.WorkspaceShortcuts && Array.isArray(window.WorkspaceShortcuts.groups)
    ? window.WorkspaceShortcuts.groups : [];
  const items = [];
  source.forEach((group) => {
    (group.items || []).forEach((item) => { if (item && item.match) items.push(item); });
  });
  return items;
}

function shortcutMatches(item, event) {
  const match = item.match;
  if (!match || match.context) return false;
  const mod = event.metaKey || event.ctrlKey;
  if (match.mod) {
    if (!mod || event.altKey || event.shiftKey) return false;
  } else {
    if (mod || event.altKey) return false;
    if (event.shiftKey && match.key !== '?') return false;
  }
  if (match.code && event.code) return event.code === match.code;
  if (match.key === 'Escape') return event.key === 'Escape';
  return String(event.key || '').toLowerCase() === String(match.key || '').toLowerCase();
}

function renderShortcutsSheet() {
  const list = $('#shortcuts-list');
  const source = window.WorkspaceShortcuts && Array.isArray(window.WorkspaceShortcuts.groups)
    ? window.WorkspaceShortcuts.groups : [];
  if (!list) return;
  list.textContent = '';
  source.forEach((group) => {
    const section = document.createElement('section');
    section.className = 'shortcuts-group';
    const title = document.createElement('h3');
    title.className = 'shortcuts-group-title';
    title.textContent = group.title || '';
    section.appendChild(title);
    (group.items || []).forEach((item) => {
      const row = document.createElement('div');
      row.className = 'shortcuts-row';
      const keys = document.createElement('kbd');
      keys.className = 'shortcuts-keys';
      keys.textContent = IS_MAC ? item.mac : item.other;
      const action = document.createElement('span');
      action.className = 'shortcuts-action';
      action.textContent = item.action || '';
      row.appendChild(keys);
      row.appendChild(action);
      section.appendChild(row);
    });
    list.appendChild(section);
  });
}

function openShortcutsSheet() {
  if (!$('#shortcuts-sheet')) return;
  closeAccountMenu();
  closeMovePicker();
  if (scratchpadState.open) closeScratchpad();
  renderShortcutsSheet();
  openSheet('#shortcuts-sheet');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const sheet = $('#shortcuts-sheet');
    if (!sheet || sheet.hidden) return;
    const done = sheet.querySelector('.sheet-head [data-close]');
    if (done) done.focus({ preventScroll: true });
  }));
}

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing || event.repeat) return;
  if (!state.authenticated || !FINE_POINTER.matches) return;

  const items = shortcutItems();
  const active = document.activeElement;
  const inField = shortcutTextTarget(event.target) || shortcutTextTarget(active);
  const sheetOpen = $$('.sheet').some((sheet) => !sheet.hidden);

  for (const item of items) {
    if (!shortcutMatches(item, event)) continue;
    if (inField && !item.match.allowInField) continue;
    if (sheetOpen && item.id !== 'escape') continue;

    if (item.id === 'search') {
      event.preventDefault();
      closeAccountMenu();
      closeMovePicker();
      if (scratchpadState.open) closeScratchpad();
      setSearchOverlay(true);
      return;
    }
    if (item.id === 'shortcuts') {
      event.preventDefault();
      openShortcutsSheet();
      return;
    }
    if (item.id === 'new-item') {
      event.preventDefault();
      closeAccountMenu();
      addNewItemForTenant();
      return;
    }
    if (item.id === 'scratchpad') {
      event.preventDefault();
      closeAccountMenu();
      closeMovePicker();
      openScratchpad();
      return;
    }
    if (item.id === 'density') {
      event.preventDefault();
      closeAccountMenu();
      toggleDensity();
      return;
    }
    if (item.id === 'refresh') {
      event.preventDefault();
      closeAccountMenu();
      refreshState();
      return;
    }
    if (item.id === 'escape') {
      event.preventDefault();
      escapeBack();
      return;
    }
  }
});
$('#menu-btn').addEventListener('click', handleMenuButton);
$('#sidebar-menu-btn').addEventListener('click', toggleAccountMenu);
$('#account-notifications').addEventListener('click', () => { closeAccountMenu(); openNotifySheet(); });
$('#account-storage').addEventListener('click', async () => {
  closeAccountMenu();
  await openSettings();
  const summary = $('#storage-summary');
  if (summary) summary.scrollIntoView({ block: 'center', behavior: MOTION_REDUCED.matches ? 'auto' : 'smooth' });
});
$('#account-trash').addEventListener('click', () => { openTrashSheet(); });
$('#account-exports').addEventListener('click', openExports);
$('#account-settings').addEventListener('click', () => { closeAccountMenu(); openSettings(); });
$('#account-logout').addEventListener('click', () => { closeAccountMenu(); logout(); });
$('#export-reminders-csv').addEventListener('click', () => runCsvExport('/api/export/reminders.csv', 'workspace-reminders'));
$('#export-notes-csv').addEventListener('click', () => runCsvExport('/api/export/notes.csv', 'workspace-notes'));
$('#export-docs-csv').addEventListener('click', () => runCsvExport('/api/export/docs.csv', 'workspace-docs'));
$('#export-all-csv').addEventListener('click', () => runCsvExport('/api/export/all.csv', 'workspace-all-tenants'));
$('#export-json-backup').addEventListener('click', exportBackup);
$('#export-complete-zip').addEventListener('click', exportComplete);
$('#trash-empty').addEventListener('click', async () => {
  const button = $('#trash-empty');
  if (!trashEmptyArmed) {
    trashEmptyArmed = true;
    button.textContent = 'Confirm';
    clearTimeout(trashEmptyTimer);
    trashEmptyTimer = setTimeout(resetTrashEmpty, INLINE_CONFIRM_MS);
    return;
  }
  resetTrashEmpty();
  button.disabled = true;
  try {
    await api('/api/trash/empty', { method: 'POST' });
    state.storage = null;
    await loadState();
    render();
    await loadTrash();
    toast('Trash emptied');
  } catch (err) {
    button.disabled = false;
    toast(err.message);
  }
});
document.addEventListener('click', (event) => {
  const menu = getAccountMenu();
  if (!menu || menu.hidden) return;
  if (event.target.closest('#account-menu, #menu-btn, #sidebar-menu-btn')) return;
  closeAccountMenu();
});
$$('.refresh-btn').forEach((btn) => btn.addEventListener('click', refreshState));

let searchTimer = null;

function searchInputForScreen() {
  return document.body.dataset.screen === 'detail' ? $('#main-search') : $('#search');
}

function setSearchOverlay(open) {
  for (const overlay of [$('#search-form'), $('#main-search-form')]) {
    if (!overlay) continue;
    overlay.classList.toggle('open', open);
    overlay.setAttribute('aria-hidden', open ? 'false' : 'true');
    overlay.inert = !open;
    const head = overlay.parentElement;
    if (head) {
      head.querySelectorAll(':scope > :not(.search-bar-overlay)').forEach((node) => {
        if (open) {
          node.setAttribute('inert', '');
          node.setAttribute('aria-hidden', 'true');
        } else {
          node.removeAttribute('inert');
          node.removeAttribute('aria-hidden');
        }
      });
    }
  }
  $$('.search-open-btn').forEach((button) => {
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  if (open) {
    const input = searchInputForScreen();
    if (input) setTimeout(() => input.focus(), 80);
  }
}

function closeSearchOverlay(clear = true, restoreFocus = false) {
  setSearchOverlay(false);
  if (clear && state.search) setSearch('', 'both');
  if (restoreFocus) {
    const trigger = document.body.dataset.screen === 'detail' ? $('#search-open-main') : $('#search-open-btn');
    if (trigger) trigger.focus({ preventScroll: true });
  }
}

function clearSearchResults() {
  state.searchSeq += 1;
  state.searchOpen = [];
  state.searchCompleted = [];
  state.searchNotes = [];
  state.searchDocs = [];
  state.searchTotals = { open: 0, completed: 0, notes: 0, docs: 0 };
  state.searchBest = { open: 0, completed: 0, notes: 0, docs: 0 };
  state.searchFilter = 'all';
  state.searchCompletedOpen = false;
  state.searchTruncated = false;
  state.searchLoading = false;
  state.searchOffline = false;
  state.searchQuery = '';
}

function scheduleSearch() {
  clearTimeout(searchTimer);
  if (!state.search) {
    clearSearchResults();
    return;
  }
  state.searchLoading = true;
  searchTimer = setTimeout(async () => {
    const ok = await runSearch(state.search);
    if (ok) render();
  }, 220);
}

// Open items are all in /api/state, but completed history is not (30-day
// cutoff), so the server searches the database. On a network failure fall
// back to the loaded reminders and say the history is incomplete.
async function runSearch(query) {
  const seq = ++state.searchSeq;
  const includeReminders = true;
  const includeNotes = true;
  const includeDocs = true;
  try {
    const data = await api(`/api/search?q=${encodeURIComponent(query)}&limit=all&scope=all`);
    if (seq !== state.searchSeq || query !== state.search) return false;
    state.searchQuery = query;
    state.searchOpen = data.open || [];
    state.searchCompleted = data.completed || [];
    state.searchNotes = data.notes || [];
    state.searchDocs = data.docs || [];
    state.searchTotals = data.totals || {
      open: state.searchOpen.length,
      completed: state.searchCompleted.length,
      notes: state.searchNotes.length,
      docs: state.searchDocs.length,
    };
    state.searchBest = data.best_scores || { open: 0, completed: 0, notes: 0, docs: 0 };
    state.searchTruncated = Boolean(data.truncated);
    state.searchOffline = false;
  } catch {
    if (seq !== state.searchSeq || query !== state.search) return false;
    state.searchQuery = query;
    const needle = query.toLowerCase();
    const bestOf = (entries) => (entries.length ? entries[0].score : 0);
    const numberMatch = /^#?\s*(\d{1,12})$/.exec(query.trim());
    const exactNumber = numberMatch ? Number(numberMatch[1]) : null;
    const withExactNumber = (entries, items, key) => {
      if (exactNumber == null) return entries;
      const list = entries || [];
      const seen = new Set(list.map((entry) => entry[key].id));
      const bumped = list.map((entry) => (
        entry[key].item_number === exactNumber
          ? { ...entry, score: Math.max(entry.score, 1000) } : entry
      ));
      const extras = items
        .filter((item) => item.item_number === exactNumber && !seen.has(item.id))
        .map((item) => ({ [key]: item, score: 1000 }));
      return bumped.concat(extras).sort((a, b) => b.score - a.score);
    };
    let localEntries = includeReminders && window.TodoFuzzy ? window.TodoFuzzy.rank(state.reminders, state.search) : null;
    if (includeReminders) localEntries = withExactNumber(localEntries, state.reminders, 'reminder');
    const local = includeReminders
      ? (localEntries
        ? localEntries.map((entry) => entry.reminder)
        : sortItems(state.reminders.filter(matchesSearch), effectiveSort(state.view)))
      : [];
    let noteEntries = includeNotes && window.TodoFuzzy
      ? window.TodoFuzzy.rankItems(state.notes, state.search, { title: 'title', notes: 'body' }) : null;
    let docEntries = includeDocs && window.TodoFuzzy
      ? window.TodoFuzzy.rankItems(state.docs, state.search, { title: 'name', tieBreak: window.TodoFuzzy.docTieBreak }) : null;
    if (includeNotes) noteEntries = withExactNumber(noteEntries, state.notes, 'item');
    if (includeDocs) docEntries = withExactNumber(docEntries, state.docs, 'item');
    state.searchOpen = local.filter((reminder) => !reminder.completed);
    state.searchCompleted = local.filter((reminder) => reminder.completed);
    state.searchBest = {
      open: localEntries ? bestOf(localEntries.filter((entry) => !entry.reminder.completed)) : 0,
      completed: localEntries ? bestOf(localEntries.filter((entry) => entry.reminder.completed)) : 0,
      notes: noteEntries ? bestOf(noteEntries) : 0,
      docs: docEntries ? bestOf(docEntries) : 0,
    };
    state.searchNotes = includeNotes
      ? (noteEntries
        ? noteEntries.map((entry) => entry.item)
        : state.notes.filter((note) => note.title.toLowerCase().includes(needle)
          || (note.body || '').toLowerCase().includes(needle)))
      : [];
    state.searchDocs = includeDocs
      ? (docEntries
        ? docEntries.map((entry) => entry.item)
        : state.docs.filter((doc) => doc.name.toLowerCase().includes(needle)))
      : [];
    state.searchTotals = {
      open: state.searchOpen.length,
      completed: state.searchCompleted.length,
      notes: state.searchNotes.length,
      docs: state.searchDocs.length,
    };
    state.searchTruncated = false;
    state.searchOffline = true;
  }
  if (seq === state.searchSeq) state.searchLoading = false;
  return true;
}

function setSearch(value, source) {
  if (state.selection.active) exitSelection();
  showListToolbar();
  const wasSearching = Boolean(state.search);
  const nextSearch = value.trim();
  const queryChanged = nextSearch !== state.search;
  state.search = nextSearch;
  if (Boolean(state.search) !== wasSearching || queryChanged) {
    expandedNoteId = null;
  }
  if (source !== 'sidebar') $('#search').value = value;
  if (source !== 'main') $('#main-search').value = value;
  scheduleSearch();
  if (state.search && state.view === 'home') {
    state.searchKeepNavigation = true;
    go('all');
    return;
  }
  render();
}


$('#search').addEventListener('input', (event) => setSearch(event.target.value, 'sidebar'));
$('#main-search').addEventListener('input', (event) => setSearch(event.target.value, 'main'));
$$('.search-open-btn').forEach((button) => {
  button.addEventListener('click', () => setSearchOverlay(true));
});
$('#search-close').addEventListener('click', () => closeSearchOverlay(true, true));
$('#main-search-close').addEventListener('click', () => closeSearchOverlay(true, true));
document.addEventListener('click', (event) => {
  // Both overlays are opened together so the bar survives the Home → results
  // transition. A click inside either one is inside search; the visible input
  // may be #main-search even though #search-form is also .open.
  const overlays = $$('.search-bar-overlay.open');
  if (!overlays.length) return;
  if (overlays.some((overlay) => overlay.contains(event.target))) return;
  // Result filter tabs belong to the open search UI; tapping one must not
  // count as an outside click that clears the query and closes the bar.
  if (event.target.closest && event.target.closest('.search-open-btn, .search-filters')) return;
  // Clicking a search result card/action is also inside the search workspace:
  // let its handler navigate/open/toggle without clearing the query first.
  if (state.search && event.target.closest && event.target.closest('#content')) return;
  closeSearchOverlay(true);
});
$('#select-toggle').addEventListener('click', () => {
  const type = selectionTypeForView();
  if (type) enterSelection(type);
});
$('#selection-all').addEventListener('click', selectAllVisible);
$('#selection-cancel').addEventListener('click', exitSelection);
$('#selection-delete').addEventListener('click', deleteSelection);
$('#selection-complete').addEventListener('click', selectionComplete);
$('#selection-uncomplete').addEventListener('click', selectionUncomplete);
$('#selection-inprogress').addEventListener('click', () => selectionInProgress(true));
$('#selection-notstarted').addEventListener('click', () => selectionInProgress(false));
$('#bulk-complete-confirm').addEventListener('click', () => {
  const pending = pendingBulkCompletion;
  pendingBulkCompletion = null;
  closeSheet('#bulk-complete-sheet');
  if (pending) runBulkCompletion(pending.ids, pending.completed);
});

$('#main-search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('#main-search').blur();
});

$('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('#search').blur();
});

$('#inline-link-back').addEventListener('click', inlinePickerBack);
$('#inline-link-close').addEventListener('click', () => closeInlinePicker({ restoreSlash: true }));

document.addEventListener('input', (event) => {
  const field = event.target.closest && event.target.closest(INLINE_FIELDS);
  if (field) maybeOpenInlinePicker(field);
});

document.addEventListener('keydown', (event) => {
  if (!inlinePicker) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    inlinePickerBack();
    return;
  }
  if (event.key === 'Tab') {
    const picker = $('#inline-link-picker');
    const focusable = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', picker)
      .filter((node) => !node.disabled && node.offsetParent !== null);
    if (!focusable.length) return;
    const current = focusable.indexOf(document.activeElement);
    event.preventDefault();
    event.stopPropagation();
    const next = event.shiftKey
      ? (current <= 0 ? focusable.length - 1 : current - 1)
      : (current < 0 ? 0 : (current + 1) % focusable.length);
    focusable[next].focus({ preventScroll: true });
    return;
  }
  const rows = $$('.inline-link-row', $('#inline-link-list'));
  if (!rows.length) return;
  let index = rows.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (event.key === 'ArrowDown') index = index < 0 ? 0 : (index + 1) % rows.length;
    else index = index <= 0 ? rows.length - 1 : index - 1;
    rows[index].focus({ preventScroll: true });
    rows[index].scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter' && document.activeElement.classList.contains('inline-link-row')) {
    event.preventDefault();
    document.activeElement.click();
  }
});

document.addEventListener('pointerdown', (event) => {
  if (!inlinePicker) return;
  if (event.target.closest('#inline-link-picker')) return;
  closeInlinePicker({ restoreSlash: true, refocus: false });
});

document.addEventListener('click', (event) => {
  const link = event.target.closest && event.target.closest('.ws-inline-link[data-ws-link]');
  if (!link) return;
  event.preventDefault();
  event.stopPropagation();
  if (link.closest(INLINE_FIELDS)) return;
  const [type, id] = link.dataset.wsLink.split(':');
  navigateInlineTarget(type, id);
});

$('#editor-form').addEventListener('submit', saveEditor);
$('#note-form').addEventListener('submit', saveNote);
$('#n-title').addEventListener('input', autoGrowNoteTitle);
$('#n-title').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  $('#note-form').requestSubmit();
});
$('#n-more-toggle').addEventListener('click', toggleNoteMore);
(function setupRichEditors() {
  const sourceBar = $('#note-format-bar');
  const reminderBar = $('#e-format-bar');
  if (sourceBar && reminderBar) {
    reminderBar.replaceChildren(...Array.from(sourceBar.children).map((button) => button.cloneNode(true)));
  }
  bindRichEditor({
    body: $('#n-body'),
    toolbar: sourceBar,
    linkRow: $('#note-link-row'),
    linkUrl: $('#note-link-url'),
    linkApply: $('#note-link-apply'),
    linkCancel: $('#note-link-cancel'),
  });
  bindRichEditor({
    body: $('#e-notes'),
    toolbar: reminderBar,
    linkRow: $('#e-note-link-row'),
    linkUrl: $('#e-note-link-url'),
    linkApply: $('#e-note-link-apply'),
    linkCancel: $('#e-note-link-cancel'),
  });
})();
function normalizePastedText(text) {
  if (window.WorkspacePasteText) return window.WorkspacePasteText.normalizeNewlines(text);
  return String(text == null ? '' : text).replace(/\r\n?/g, '\n');
}
function pasteTextHtml(text) {
  if (window.WorkspacePasteText) return window.WorkspacePasteText.textToHtml(text);
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}
function pasteClipboardHtml(html) {
  if (window.WorkspacePasteText) return window.WorkspacePasteText.sanitizeClipboardHtml(html);
  return '';
}
function insertHtmlAtSelection(html) {
  if (document.execCommand('insertHTML', false, html)) return;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const template = document.createElement('template');
  template.innerHTML = html;
  const fragment = template.content;
  const last = fragment.lastChild;
  range.insertNode(fragment);
  if (last) {
    const after = document.createRange();
    after.setStartAfter(last);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
  }
}
function insertPlainTextAsBlocks(text) {
  const lf = normalizePastedText(text);
  if (!lf) return;
  if (!lf.includes('\n')) {
    document.execCommand('insertText', false, lf);
    return;
  }
  insertHtmlAtSelection(pasteTextHtml(lf));
}
function insertPlainClipboardText(event) {
  event.preventDefault();
  insertPlainTextAsBlocks(event.clipboardData ? event.clipboardData.getData('text/plain') : '');
}
function insertPlainClipboardText(event) {
  event.preventDefault();
  insertPlainTextAsBlocks(event.clipboardData ? event.clipboardData.getData('text/plain') : '');
}
$('#doc-description').addEventListener('paste', insertPlainClipboardText);

function insertNormalizedParagraphs(event) {
  if (event.inputType !== 'insertFromDictation' && event.inputType !== 'insertText') return;
  if (!event.cancelable) return;
  const raw = typeof event.data === 'string'
    ? event.data
    : event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
  if (!raw || !normalizePastedText(raw).includes('\n')) return;
  event.preventDefault();
  insertPlainTextAsBlocks(raw);
  const editor = richEditorFor(event.target);
  if (editor) requestAnimationFrame(() => updateRichFormatState(editor));
}
for (const id of ['e-notes', 'n-body', 'doc-description']) {
  const field = document.getElementById(id);
  if (field) field.addEventListener('beforeinput', insertNormalizedParagraphs);
}
document.addEventListener('selectionchange', () => {
  const anchor = window.getSelection()?.anchorNode;
  for (const editor of RICH_EDITORS.values()) {
    updateRichFormatState(editor);
    if (!anchor || !editor.body.contains(anchor)) continue;
    const range = richSelectedRange(editor);
    if (range) editor.savedRange = range;
  }
});
$('#doc-form').addEventListener('submit', saveDoc);
$('#discard-confirm').addEventListener('click', discardPendingChanges);
$('#doc-folder').addEventListener('change', () => { syncDocFolderVisual(); syncDocSave(); });
$('#doc-name').addEventListener('input', syncDocSheetInfo);
$('#image-prev').addEventListener('click', () => stepImage(-1));
$('#image-next').addEventListener('click', () => stepImage(1));
$('#pdf-prev').addEventListener('click', () => stepPdfPage(-1));
$('#pdf-next').addEventListener('click', () => stepPdfPage(1));
$('#pdf-zoom-out').addEventListener('click', () => zoomPdf(-0.25));
$('#pdf-zoom-in').addEventListener('click', () => zoomPdf(0.25));
window.addEventListener('resize', () => {
  if (pdfViewer && !$('#pdf-sheet').hidden) renderPdfPage();
});
const imageViewerBody = $('.image-viewer-body');
imageViewerBody.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || event.target.closest('button')) return;
  imageSwipeStart = { x: event.clientX, y: event.clientY };
});
imageViewerBody.addEventListener('pointerup', (event) => {
  if (!imageSwipeStart || event.pointerType !== 'touch') return;
  const dx = event.clientX - imageSwipeStart.x;
  const dy = event.clientY - imageSwipeStart.y;
  imageSwipeStart = null;
  if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
  stepImage(dx < 0 ? 1 : -1);
});
imageViewerBody.addEventListener('pointercancel', () => { imageSwipeStart = null; });
document.addEventListener('keydown', (event) => {
  if (!$('#image-sheet').hidden) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepImage(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); stepImage(1); }
  }
  if (!$('#pdf-sheet').hidden) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepPdfPage(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); stepPdfPage(1); }
  }
});
$('#image-copy').addEventListener('click', copyCurrentImage);
$('#doc-description').addEventListener('input', () => { syncDocDescriptionCount(); syncDocSave(); });
$('#doc-image-preview-img').addEventListener('error', () => {
  $('#doc-image-preview').hidden = true;
});
$('#doc-name').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') event.preventDefault();
});
$('#n-delete').addEventListener('click', deleteNoteFromEditor);
$('#n-folder').addEventListener('change', syncNoteFolderVisual);
$('#e-files').addEventListener('change', (event) => {
  state.editorPendingFiles.push(...Array.from(event.target.files || []));
  event.target.value = '';
  renderEditorAttachments();
});
$('#n-files').addEventListener('change', (event) => {
  state.notePendingFiles.push(...Array.from(event.target.files || []));
  event.target.value = '';
  renderNoteAttachments();
});
initAttachmentDropZones();
$('#docs-file-input').addEventListener('change', (event) => {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  const folderId = state.docsUploadFolder
    || (systemFolder('docs') ? systemFolder('docs').id : null);
  uploadDocsFiles(files, folderId);
});
initDocsFileDrop();
$('#e-delete').addEventListener('click', deleteReminder);
$('#e-completed').addEventListener('change', syncRecordRows);
$('#e-date-on').addEventListener('change', () => { syncDateTimeRows(); markScheduleManual(); });
$('#e-time-on').addEventListener('change', () => { syncDateTimeRows(); markScheduleManual(); });
$('#e-repeat').addEventListener('change', () => onRepeatChange(true));
$('#e-repeat-interval').addEventListener('change', () => { syncRepeatRows(); markScheduleManual(); });
$('#e-repeat-unit').addEventListener('change', () => { syncRepeatRows(); markScheduleManual(); });
$('#e-model').addEventListener('change', syncModelRows);
$('#e-zone').addEventListener('change', () => { updateZoneVisual(); syncModelRows(); });
$('#e-snooze-btn').addEventListener('click', toggleEditorSnooze);$('#e-skip-btn').addEventListener('click', skipCurrentOccurrence);
$('#scope-occurrence').addEventListener('click', () => setScope('occurrence'));
$('#scope-series').addEventListener('click', () => setScope('series'));
$('#e-parse-chip').addEventListener('click', toggleParseSuggestion);
$('#e-date').addEventListener('change', () => {
  if (!$('#e-date').value) {
    $('#e-date-on').checked = false;
    $('#e-time-on').checked = false;
    syncDateTimeRows();
  } else {
    markScheduleManual();
  }
  syncDateHistoryHint();
});
$('#e-time').addEventListener('change', () => {
  if (!$('#e-time').value) {
    $('#e-time-on').checked = false;
    syncDateTimeRows();
  } else {
    markScheduleManual();
  }
  syncDateHistoryHint();
});
$('#e-list').addEventListener('change', updateEditorListVisual);

$('#e-more-toggle').addEventListener('click', toggleEditorMore);

$('#e-title').addEventListener('input', () => {
  autoGrowTitle();
  clearFieldError($('#e-title'), $('#e-title-error'));
  scheduleParse();
  syncEditorSubmit();
});

$('#editor-form').addEventListener('input', syncEditorSubmit);
$('#editor-form').addEventListener('change', syncEditorSubmit);
$('#e-notes').addEventListener('input', () => {
  autoGrowNotes();
  renderEditorLinks();
});
$('#sort-field').addEventListener('change', (event) => {
  const field = event.target.value;
  const patch = { field };
  if (field === 'due') patch.dir = 'asc';
  else if (field === 'completed') patch.dir = 'desc';
  setViewSort(state.view, patch);
  requestRowAnimation();
  render();
});
$('#sort-dir').addEventListener('change', (event) => {
  setViewSort(state.view, { dir: event.target.value });
  requestRowAnimation();
  render();
});
// Toggle the folder between its open and completed lists.
const folderOpenScroll = new Map();

$('#density-toggle').addEventListener('click', (event) => {
  event.stopPropagation();
  toggleDensity();
});

$('#sort-toggle').addEventListener('click', (event) => {
  event.stopPropagation();
  openSortPopover(event.currentTarget);
});

$('#sort-completed').addEventListener('click', (event) => {
  if (typeof state.view !== 'number' || event.currentTarget.disabled) return;
  const view = state.view;
  const scroller = screenScroller();
  if (!state.showCompleted && scroller) folderOpenScroll.set(view, scroller.scrollTop);
  state.showCompleted = !state.showCompleted;
  renderMain();
  const next = screenScroller();
  if (!next) return;
  if (state.showCompleted) {
    next.scrollTop = 0;
  } else {
    const saved = folderOpenScroll.get(view) || 0;
    next.scrollTop = Math.min(saved, Math.max(0, next.scrollHeight - next.clientHeight));
  }
});
$('#set-sort-field').addEventListener('change', () => {
  if ($('#set-sort-field').value === 'due') $('#set-sort-dir').value = 'asc';
  syncSortDirLabels($('#set-sort-field'), $('#set-sort-dir'));
});
$('#list-form').addEventListener('submit', saveList);
$('#l-name').addEventListener('input', () => {
  hideListRetentionWarning();
  clearFieldError($('#l-name'), $('#l-name-error'));
  syncListSubmit();
});
$('#l-retention').addEventListener('change', () => {
  hideListRetentionWarning();
  syncListSubmit();
});
$('#l-retention-cancel').addEventListener('click', () => {
  hideListRetentionWarning({ focus: true });
});
$('#l-retention-confirm').addEventListener('click', () => {
  saveList(null, { retentionConfirmed: true });
});
$('#l-name').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  if ($('#list-save').disabled) event.preventDefault();
});
$('#l-delete').addEventListener('click', deleteList);

document.addEventListener('click', (event) => {
  const closer = event.target.closest('[data-close]');
  if (closer) {
    const sheet = closer.closest('.sheet');
    if (sheet) {
      if (sheet.id === 'discard-sheet') closeDiscardPrompt();
      else requestSheetClose(sheet);
    }
  }
});

// Browser/hardware Back: one pop = one sheet closed (cancel semantics), or —
// once every sheet marker is popped — leave app-initiated sheets untouched
// (already closed). History-anchored sheets, see openSheet.
window.addEventListener('popstate', (event) => {
  const fromProgrammatic = programmaticHash !== null
    && location.hash === programmaticHash
    && performance.now() < programmaticUntil;
  programmaticHash = null;
  programmaticUntil = 0;
  if (sheetPopGuard) {
    sheetPopGuard = false;
    return;
  }
  const depth = event.state && event.state.todoSheet ? event.state.todoSheet : 0;
  if (!depth) {
    let closed = false;
    while (closeTopSheetInPlace()) closed = true;
    const hashChanged = location.hash !== lastRenderedHash;
    if (!closed && !fromProgrammatic && hashChanged) {
      historyBackHash = location.hash;
    } else if (!closed && !fromProgrammatic && activeNavSnapshot) {
      finishNavAnimation();
    }
    return;
  }
  while ($$('.sheet').filter((sheet) => !sheet.hidden).length > depth) {
    if (!closeTopSheetInPlace()) break;
  }
});

document.addEventListener('pointerdown', (event) => {
  $$('.row-delete.confirming').forEach((button) => {
    if (!button.contains(event.target)) resetRowDelete(button);
  });
  const toast = $('#toast');
  if (toast && !toast.hidden && !event.target.closest('.toast-action')) hideToast(true);
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  if ($('#username-gate') && !$('#username-gate').hidden) return;
  trapSheetTab(event);
});

// Cmd/Ctrl+Enter saves the item editor without touching the text. Capture
// phase keeps the Enter handlers inside contenteditable notes from firing.
document.addEventListener('keydown', (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
  if (event.key !== 'Enter' || event.isComposing) return;
  const sheet = topOpenSheet();
  if (!sheet) return;
  const config = {
    editor: { form: '#editor-form', submit: '#editor-submit' },
    'note-editor': { form: '#note-form', submit: '#note-submit' },
    'doc-sheet': { form: '#doc-form', submit: '#doc-save' },
  }[sheet.id];
  if (!config) return;
  const form = $(config.form);
  const submit = $(config.submit);
  if (!form || !submit) return;
  event.preventDefault();
  event.stopPropagation();
  if (submit.disabled) return;
  form.requestSubmit(submit);
}, true);

// The discard prompt is a two-choice alert: left picks Keep editing, right
// picks Discard. Enter/Space then activates the focused choice.
document.addEventListener('keydown', (event) => {
  const prompt = $('#discard-sheet');
  if (!prompt || prompt.hidden) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const target = event.key === 'ArrowLeft' ? $('#discard-keep') : $('#discard-confirm');
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  target.focus({ preventScroll: true });
}, true);

function resumeStateSignature() {
  return JSON.stringify({
    lists: state.lists,
    reminders: state.reminders,
    notes: state.notes,
    docs: state.docs,
    attachments: state.attachments,
    docFormats: state.docFormats,
    settings: state.settings,
    storeEpoch: state.storeEpoch,
    search: state.search ? {
      query: state.searchQuery,
      open: state.searchOpen,
      completed: state.searchCompleted,
      notes: state.searchNotes,
      docs: state.searchDocs,
      totals: state.searchTotals,
      truncated: state.searchTruncated,
      offline: state.searchOffline,
    } : '',
  });
}

let lastResumeRefreshAt = 0;
async function refreshOnResume() {
  if (!state.authenticated) return;
  // focus + visibilitychange often fire together when returning to the tab.
  // /api/state is the app's heaviest response; throttle resume refreshes so
  // switching apps does not queue overlapping ~400 KB downloads.
  const now = Date.now();
  if (now - lastResumeRefreshAt < 20000) return;
  lastResumeRefreshAt = now;
  checkDayRollover();
  const before = resumeStateSignature();
  try {
    await loadState();
    // Window focus/visibility refresh runs constantly when switching apps. Do
    // not replace the DOM when the server state is unchanged: doing so clears
    // any text selection and drops transient card state. Only re-render on a
    // real state difference.
    if (resumeStateSignature() !== before) render();
  } catch { /* offline — keep showing cached state */ }
  syncDeviceZone();
}

window.addEventListener('hashchange', route);
window.addEventListener('focus', refreshOnResume);
let noteSyncTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(noteSyncTimer);
  noteSyncTimer = setTimeout(() => {
    autoGrowNoteTitle();
    syncNoteExpanders();
    if (dayPeekOpen) syncDayCardHeight($('#day-card'), false);
  }, 120);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshOnResume();
});

applyDensity();
syncMenuButtons();
buildTokenAccessEditor($('#token-access-new'));

initPullToRefresh();
initDayPeek();
initFileDragSuppression();
initMovePicker();
initHighlightPicker();
initScratchpad();
initSidebarResizer();
function onScrollActivity() {
  lastNoteScrollAt = Date.now();
}

// Only trust the scroller that belongs to the current layout: when a resize
// swaps scrollers, the old one clamps to 0 and would otherwise overwrite the
// saved position with that clamp.
[$('.sidebar'), $('#content')].forEach((scroller) => {
  if (!scroller) return;
  scroller.addEventListener('scroll', () => {
    onScrollActivity();
    updateListToolbarAutoHide();
    if (!PAGE_SCROLL_MEDIA.matches) recordScreenScroll();
  }, { passive: true });
});
// The phone layout scrolls the document rather than those elements.
window.addEventListener('scroll', () => {
  onScrollActivity();
  updateListToolbarAutoHide();
  if (PAGE_SCROLL_MEDIA.matches) recordScreenScroll();
}, { passive: true });

// Crossing into the split layout while the phone folder list is showing has
// to load a real view for the right pane; crossing back just re-renders.
NAV_DESKTOP.addEventListener('change', (event) => {
  if (!state.authenticated) return;
  if (event.matches && state.view === 'home') {
    goOrRender(lastPathForTenant(state.tenant));
    return;
  }
  render();
});

// Crossing the layout breakpoint (e.g. rotating a large iPhone) swaps which
// element scrolls; carry the position across once the new styles settle.
PAGE_SCROLL_MEDIA.addEventListener('change', () => {
  requestAnimationFrame(() => {
    const screen = document.body.dataset.screen;
    if (!screen) return;
    const scroller = PAGE_SCROLL_MEDIA.matches
      ? pageScroller()
      : (screen === 'home' ? $('.sidebar') : $('#content'));
    if (scroller) scroller.scrollTop = screenScroll[screen] || 0;
  });
});

/* iOS keeps sticky elements on the layout viewport, so opening the keyboard
   can push a focused search bar above what the user can see (and leave search
   results starting at an old list position). Bring the screen to its top when
   search is focused, then nudge the active sticky header down if the visual
   viewport is still offset. */
function searchHasFocus() {
  const active = document.activeElement;
  return active === $('#search') || active === $('#main-search');
}

function activeTopBar() {
  return document.body.dataset.screen === 'home' ? $('.sidebar-top') : $('.main-top');
}

function resetTopBarTransforms() {
  for (const bar of [$('.sidebar-top'), $('.main-top')]) {
    if (bar) bar.style.transform = '';
  }
}

let searchHeaderFrame = 0;
function syncSearchHeaderShift() {
  if (searchHeaderFrame) return;
  searchHeaderFrame = requestAnimationFrame(() => {
    searchHeaderFrame = 0;
    resetTopBarTransforms();
    if (!PAGE_SCROLL_MEDIA.matches || !searchHasFocus()) return;
    const bar = activeTopBar();
    if (!bar) return;
    const viewport = window.visualViewport;
    const shift = Math.max(
      0,
      -bar.getBoundingClientRect().top,
      viewport ? viewport.offsetTop : 0,
    );
    if (shift > 0.5) bar.style.transform = `translateY(${shift}px)`;
  });
}

function bringSearchToTop() {
  if (!PAGE_SCROLL_MEDIA.matches) return;
  pageScroller().scrollTop = 0;
  syncSearchHeaderShift();
}

document.addEventListener('focusin', (event) => {
  if (event.target === $('#search') || event.target === $('#main-search')) {
    bringSearchToTop();
    // The keyboard animation reports its viewport after focus; re-check once.
    setTimeout(syncSearchHeaderShift, 300);
  }
});

document.addEventListener('focusout', (event) => {
  if (event.target === $('#search') || event.target === $('#main-search')) {
    setTimeout(syncSearchHeaderShift, 0);
  }
});

window.addEventListener('scroll', syncSearchHeaderShift, { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncSearchHeaderShift);
  window.visualViewport.addEventListener('scroll', syncSearchHeaderShift);
}

/* ---------------- App update prompt ---------------- */
(function initAppUpdatePrompt() {
  const UPDATE_RELOAD_WATCHDOG_MS = 5000;
  const UPDATE_DISMISS_KEY = 'workspace-update-dismissed-version';
  const UPDATE_TIMEOUT_HINT_HTML = 'Reload is taking too long. Tap <strong>Reload now</strong> again, or close and reopen Workspace.';
  const UPDATE_OFFLINE_HINT_HTML = 'You’re offline. Keep using Workspace and dismiss this if you want — Reload now will work when you’re back online.';
  const meta = document.querySelector('meta[name="app-version"]');
  const loadedVersion = meta ? String(meta.getAttribute('content') || '').trim() : '';
  if (!loadedVersion) return;
  function readDismissedVersion() {
    try { return window.sessionStorage ? String(window.sessionStorage.getItem(UPDATE_DISMISS_KEY) || '') : ''; } catch (error) { return ''; }
  }
  function writeDismissedVersion(version) {
    try {
      if (!window.sessionStorage) return;
      if (version) window.sessionStorage.setItem(UPDATE_DISMISS_KEY, String(version));
      else window.sessionStorage.removeItem(UPDATE_DISMISS_KEY);
    } catch (error) { /* private mode: in-memory dismissal still applies */ }
  }
  const updateState = { version: '', dismissedVersion: readDismissedVersion(), dismissed: false, checking: false, reloading: false, overlay: null, ready: null, reloadWatchdog: null };
  if (updateState.dismissedVersion === loadedVersion) { updateState.dismissedVersion = ''; writeDismissedVersion(''); }

  function clearReloadParamFromUrl() {
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has('_ws_reload')) return;
      url.searchParams.delete('_ws_reload');
      const clean = url.pathname + (url.search || '') + url.hash;
      if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState(window.history.state, '', clean);
      }
    } catch { /* keep the URL if history is unavailable */ }
  }

  function ensureUi() {
    if (updateState.overlay) return;
    const overlay = document.createElement('div');
    overlay.className = 'app-update-overlay';
    overlay.hidden = true;
    overlay.innerHTML = '<div class="app-update-card" role="alertdialog" aria-modal="true" aria-labelledby="app-update-title" aria-describedby="app-update-desc">' +
      '<h2 id="app-update-title">Workspace updated</h2>' +
      '<p id="app-update-desc">A new version is ready. Reload to get the latest features and fixes. If you are typing unsaved text, finish it first — reloading clears it.</p>' +
      '<p class="app-update-hint" data-update-reload-hint hidden>Reload is taking too long. Tap <strong>Reload now</strong> again, or close and reopen Workspace.</p>' +
      '<div class="app-update-actions"><button type="button" class="app-update-later">Later</button><button type="button" class="app-update-reload" data-busy-label="Reloading…">Reload now</button></div></div>';
    document.body.appendChild(overlay);
    const ready = document.createElement('button');
    ready.type = 'button';
    ready.className = 'app-update-ready';
    ready.hidden = true;
    ready.textContent = 'Update ready — Reload';
    ready.dataset.idleLabel = 'Update ready — Reload';
    document.body.appendChild(ready);
    overlay.querySelector('.app-update-later').addEventListener('click', dismissPrompt);
    overlay.querySelector('.app-update-reload').addEventListener('click', hardReload);
    ready.addEventListener('click', hardReload);
    updateState.overlay = overlay;
    updateState.ready = ready;
  }

  function typingNow() {
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName ? active.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable === true;
  }

  function showPrompt(version) {
    if (!version || String(version) === loadedVersion) return;
    if (updateState.version && updateState.version !== String(version)) {
      updateState.dismissed = false;
      updateState.dismissedVersion = '';
      writeDismissedVersion('');
    }
    updateState.version = String(version);
    ensureUi();
    if (updateState.reloading) return;
    if (updateState.dismissedVersion === updateState.version) updateState.dismissed = true;
    if (updateState.dismissed) {
      updateState.overlay.hidden = true;
      updateState.ready.hidden = false;
      return;
    }
    const hint = updateState.overlay.querySelector('[data-update-reload-hint]');
    if (hint) {
      hint.innerHTML = UPDATE_TIMEOUT_HINT_HTML;
      hint.hidden = true;
    }
    updateState.overlay.hidden = false;
    updateState.ready.hidden = true;
    if (!typingNow()) {
      const button = updateState.overlay.querySelector('.app-update-reload');
      if (button) button.focus({ preventScroll: true });
    }
  }

  function restoreButtons() {
    ensureUi();
    const reloadButton = updateState.overlay.querySelector('.app-update-reload');
    if (reloadButton) {
      reloadButton.disabled = false;
      reloadButton.textContent = 'Reload now';
      reloadButton.removeAttribute('aria-busy');
    }
    if (updateState.ready) {
      updateState.ready.disabled = false;
      updateState.ready.textContent = updateState.ready.dataset.idleLabel || 'Update ready — Reload';
      updateState.ready.removeAttribute('aria-busy');
    }
  }

  function cancelReloadAttempt() {
    updateState.reloading = false;
    if (updateState.reloadWatchdog) {
      window.clearTimeout(updateState.reloadWatchdog);
      updateState.reloadWatchdog = null;
    }
    clearReloadParamFromUrl();
    restoreButtons();
  }

  function dismissPrompt() {
    if (!updateState.overlay || updateState.overlay.hidden) return;
    cancelReloadAttempt();
    updateState.dismissed = true;
    updateState.dismissedVersion = updateState.version ? String(updateState.version) : '';
    writeDismissedVersion(updateState.dismissedVersion);
    updateState.overlay.hidden = true;
    const hint = updateState.overlay.querySelector('[data-update-reload-hint]');
    if (hint) hint.hidden = true;
    updateState.ready.hidden = false;
  }

  function resetUpdateReloadState() {
    cancelReloadAttempt();
    ensureUi();
    const hint = updateState.overlay.querySelector('[data-update-reload-hint]');
    if (updateState.dismissed || (updateState.version && updateState.dismissedVersion === updateState.version)) {
      updateState.overlay.hidden = true;
      if (!updateState.dismissed && updateState.version && updateState.dismissedVersion === updateState.version) updateState.dismissed = true;
      if (updateState.ready) updateState.ready.hidden = false;
      if (hint) hint.hidden = true;
      return;
    }
    updateState.overlay.hidden = false;
    if (hint) {
      hint.innerHTML = UPDATE_TIMEOUT_HINT_HTML;
      hint.hidden = false;
    }
  }

  function hardReload() {
    if (updateState.reloading) return;
    ensureUi();
    const modal = updateState.overlay;
    const hint = modal.querySelector('[data-update-reload-hint]');
    const ready = updateState.ready;
    if (navigator.onLine === false) {
      if (modal && !modal.hidden) {
        if (hint) {
          hint.innerHTML = UPDATE_OFFLINE_HINT_HTML;
          hint.hidden = false;
        }
      } else if (ready) {
        if (!ready.dataset.idleLabel) ready.dataset.idleLabel = ready.textContent;
        ready.textContent = 'Offline — try again when online';
        if (ready._relayOfflineTimer) window.clearTimeout(ready._relayOfflineTimer);
        ready._relayOfflineTimer = window.setTimeout(() => {
          ready._relayOfflineTimer = null;
          if (ready.textContent === 'Offline — try again when online') ready.textContent = ready.dataset.idleLabel || 'Update ready — Reload';
        }, 2600);
      }
      return;
    }
    updateState.reloading = true;
    if (ready && ready._relayOfflineTimer) {
      window.clearTimeout(ready._relayOfflineTimer);
      ready._relayOfflineTimer = null;
      if (ready.textContent === 'Offline — try again when online') ready.textContent = ready.dataset.idleLabel || 'Update ready — Reload';
    }
    const reloadButton = modal.querySelector('.app-update-reload');
    if (reloadButton) {
      reloadButton.disabled = true;
      reloadButton.textContent = 'Reloading…';
      reloadButton.setAttribute('aria-busy', 'true');
    }
    if (hint) hint.hidden = true;
    if (ready) {
      ready.disabled = true;
      ready.textContent = 'Reloading…';
      ready.setAttribute('aria-busy', 'true');
    }
    const version = updateState.version;
    if (version && 'serviceWorker' in navigator) {
      try {
        navigator.serviceWorker
          .register('/sw.js?v=' + encodeURIComponent(version), { scope: '/' })
          .then((registration) => {
            if (registration && registration.waiting && registration.waiting.postMessage) {
              try { registration.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch { /* ignore */ }
            }
          })
          .catch(() => { /* navigation still works without the background worker update */ });
      } catch { /* navigation still works if service workers are unavailable */ }
    }
    if (updateState.reloadWatchdog) window.clearTimeout(updateState.reloadWatchdog);
    updateState.reloadWatchdog = window.setTimeout(() => {
      updateState.reloadWatchdog = null;
      if (updateState.reloading) resetUpdateReloadState();
    }, UPDATE_RELOAD_WATCHDOG_MS);
    let target = location.href;
    try {
      const next = new URL(location.href);
      next.searchParams.set('_ws_reload', String(Date.now()));
      target = next.href;
    } catch { /* fall back to the current URL */ }
    try {
      window.location.replace(target);
    } catch {
      window.location.href = target;
    }
  }

  function checkVersion() {
    if (updateState.checking || updateState.reloading) return;
    updateState.checking = true;
    fetch('/api/version', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (data && data.version) showPrompt(data.version); })
      .catch(() => {})
      .finally(() => { updateState.checking = false; });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && updateState.overlay && !updateState.overlay.hidden) {
      event.preventDefault();
      dismissPrompt();
    }
  }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
  window.addEventListener('focus', checkVersion);
  window.addEventListener('pageshow', checkVersion);
  window.addEventListener('online', () => {
    ensureUi();
    const hint = updateState.overlay ? updateState.overlay.querySelector('[data-update-reload-hint]') : null;
    if (hint && hint.innerHTML === UPDATE_OFFLINE_HINT_HTML) hint.hidden = true;
    checkVersion();
  });
  window.addEventListener('offline', () => {
    ensureUi();
    const hint = updateState.overlay ? updateState.overlay.querySelector('[data-update-reload-hint]') : null;
    if (updateState.overlay && !updateState.overlay.hidden && hint) {
      hint.innerHTML = UPDATE_OFFLINE_HINT_HTML;
      hint.hidden = false;
    }
  });
  window.setInterval(() => { if (!document.hidden && !updateState.reloading) checkVersion(); }, 60000);
  clearReloadParamFromUrl();
  checkVersion();
})();

boot();
