const InitialJumpUtils = globalThis.ChatGPTInitialJumpUtils;

// ChatGPT's 2026 app-shell redraw replaced the old `data-turn` /
// `data-turn-id` markup with `[data-turn-key]` exchange wrappers and
// `[data-content-search-unit-key="<turn>:<index>:<role>"]` message units.
// Older layouts still exist (for logged-out/shared pages and staged rollouts),
// so keep the old selectors as fallbacks. Each list is ordered from the most
// specific/current role marker to the broadest legacy marker; use the first
// selector that matches to avoid counting nested wrappers twice.
const CHATGPT_USER_TURN_SELECTORS = [
    '[data-content-search-unit-key$=":user"]',
    '[data-chatgpt-search-unit-key$=":user"]',
    '[data-turn="user"]',
    '[data-message-author-role="user"]',
    '[data-user-message-bubble="true"]'
];
const CHATGPT_USER_TURN_QUERY = CHATGPT_USER_TURN_SELECTORS.join(', ');
const CHATGPT_READY_QUERY = `${CHATGPT_USER_TURN_QUERY}, .thread-scroll-container [data-turn-key]`;
const CHATGPT_TURN_ROOT_SELECTORS = [
    '[data-turn-key]',
    '[data-turn-id]',
    '[data-turn="user"], [data-turn="assistant"]',
    '[data-content-search-unit-key], [data-chatgpt-search-unit-key]',
    '[data-message-author-role]',
    '[data-testid^="conversation-turn-"]'
];
const CHATGPT_MUTATION_OPTIONS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
        'data-turn-id',
        'data-turn',
        'data-turn-key',
        'data-content-search-unit-key',
        'data-chatgpt-search-unit-key',
        'data-chatgpt-search-message-ids',
        'data-message-id',
        'data-user-message-bubble'
    ]
};

function queryChatGPTAll(selector, root = document) {
    try { return Array.from(root.querySelectorAll(selector)); } catch { return []; }
}

function getChatGPTUserTurnElements(root = document) {
    for (const selector of CHATGPT_USER_TURN_SELECTORS) {
        const matches = queryChatGPTAll(selector, root);
        if (matches.length) return matches;
    }
    return [];
}

function hasChatGPTUserTurns(root = document) {
    return getChatGPTUserTurnElements(root).length > 0;
}

function hasChatGPTConversationContent(root = document) {
    return hasChatGPTUserTurns(root) || Boolean(root.querySelector('.thread-scroll-container [data-turn-key]'));
}

function getChatGPTConversationRoots(root = document) {
    for (const selector of CHATGPT_TURN_ROOT_SELECTORS) {
        const matches = queryChatGPTAll(selector, root);
        if (matches.length) return matches;
    }
    return getChatGPTUserTurnElements(root);
}

// The 2026 app shell keeps the whole conversation in one stable scroller
// (`.thread-scroll-container`). Prefer it over the common ancestor of the
// currently-mounted turns: the shell virtualizes per-turn rows, so with only
// one mounted turn that ancestor can be a temporary row wrapper and would miss
// later turns appended outside it.
function getChatGPTConversationContainer(probe) {
    const thread = document.querySelector('.thread-scroll-container');
    if (thread && probe && thread.contains(probe)) return thread;
    const allTurns = getChatGPTConversationRoots(document);
    const roots = allTurns.length ? allTurns : (probe ? [probe] : []);
    return getChatGPTCommonAncestor(roots) || (probe ? probe.parentElement : null);
}

function getChatGPTThreadScroller(container) {
    const thread = document.querySelector('.thread-scroll-container');
    if (!thread || !container || !thread.contains(container)) return null;
    return (thread.clientHeight > 0 || thread === container) ? thread : null;
}

function getChatGPTCommonAncestor(elements) {
    if (!elements.length) return null;
    let root = elements[0].parentElement;
    while (root && root !== document.documentElement) {
        let allInside = true;
        for (const element of elements) {
            if (!root.contains(element)) { allInside = false; break; }
        }
        if (allInside) return root;
        root = root.parentElement;
    }
    return null;
}

function firstChatGPTIdToken(value) {
    const text = String(value || '').trim();
    return text ? text.split(/\s+/)[0] : '';
}

// The timeline marker ID. Old turns keep their `data-turn-id` so existing
// starred markers stay attached; the new app shell prefers the stable message
// id and falls back to the unit/turn key when the message id is absent.
function getChatGPTTurnId(el) {
    if (!el) return '';
    const oldId = el.getAttribute?.('data-turn-id') || el.closest?.('[data-turn-id]')?.getAttribute('data-turn-id');
    if (oldId) return oldId;

    const searchHolder = el.closest?.('[data-chatgpt-search-message-ids]');
    const searchIds = searchHolder?.getAttribute('data-chatgpt-search-message-ids') || el.getAttribute?.('data-chatgpt-search-message-ids');
    const searchId = firstChatGPTIdToken(searchIds);
    if (searchId) return `message:${searchId}`;

    const messageHolder = el.closest?.('[data-message-id]') || el.closest?.('[data-chatgpt-selection-message-id]')
        || el.querySelector?.('[data-message-id]') || el.querySelector?.('[data-chatgpt-selection-message-id]');
    const messageId = messageHolder?.getAttribute('data-message-id') || messageHolder?.getAttribute('data-chatgpt-selection-message-id');
    if (messageId) return `message:${messageId}`;

    const unitKey = el.getAttribute?.('data-content-search-unit-key')
        || el.getAttribute?.('data-chatgpt-search-unit-key')
        || el.closest?.('[data-chatgpt-search-unit-key]')?.getAttribute('data-chatgpt-search-unit-key');
    if (unitKey) return `unit:${unitKey}`;

    const turnKey = el.closest?.('[data-turn-key]')?.getAttribute('data-turn-key') || el.getAttribute?.('data-turn-key');
    if (turnKey) return `turn:${turnKey}:user`;
    return '';
}

function getChatGPTRoute() {
    try { return location.origin + location.pathname; } catch { return ''; }
}

function getChatGPTTurnAliases(el) {
    const aliases = new Set();
    if (!el) return aliases;
    const addMessageIds = (value) => {
        for (const token of String(value || '').split(/\s+/)) {
            if (token) aliases.add(`message:${token}`);
        }
    };
    addMessageIds(el.getAttribute?.('data-chatgpt-search-message-ids'));
    addMessageIds(el.closest?.('[data-chatgpt-search-message-ids]')?.getAttribute('data-chatgpt-search-message-ids'));
    addMessageIds(el.getAttribute?.('data-message-id'));
    addMessageIds(el.closest?.('[data-message-id]')?.getAttribute('data-message-id'));
    addMessageIds(el.querySelector?.('[data-message-id]')?.getAttribute('data-message-id'));
    addMessageIds(el.getAttribute?.('data-chatgpt-selection-message-id'));
    addMessageIds(el.closest?.('[data-chatgpt-selection-message-id]')?.getAttribute('data-chatgpt-selection-message-id'));

    const unitKey = el.getAttribute?.('data-content-search-unit-key')
        || el.getAttribute?.('data-chatgpt-search-unit-key')
        || el.closest?.('[data-chatgpt-search-unit-key]')?.getAttribute('data-chatgpt-search-unit-key');
    if (unitKey) aliases.add(`unit:${unitKey}`);

    const turnKey = el.closest?.('[data-turn-key]')?.getAttribute('data-turn-key') || el.getAttribute?.('data-turn-key');
    if (turnKey) aliases.add(`turn:${turnKey}:user`);

    const id = getChatGPTTurnId(el);
    if (id) aliases.add(id);
    return aliases;
}

class TimelineManager {
    constructor() {
        this.scrollContainer = null;
        this.conversationContainer = null;
        this.markers = [];
        this.mountedMarkers = [];
        this.activeTurnId = null;
        this.ui = { timelineBar: null, tooltip: null };
        this.isScrolling = false;

        this.mutationObserver = null;
        this.resizeObserver = null;
        this.intersectionObserver = null;
        this.themeObserver = null; // observe theme class changes to refresh geometry
        this.visibleUserTurns = new Set();
        this.onTimelineBarClick = null;
        this.onScroll = null;
        this.onTimelineBarOver = null;
        this.onTimelineBarOut = null;
        this.onTimelineBarFocusIn = null;
        this.onTimelineBarFocusOut = null;
        this.onWindowResize = null;
        this.onTimelineWheel = null;
        this.scrollRafId = null;
        this.smoothScrollRafId = null;
        this.smoothScrollSession = 0;
        this.scrollCorrectionRafId = null;
        this.scrollCorrectionSession = 0;
        this.initialJumpRafId = null;
        this.initialJumpReady = false;
        this.initialJumpStableFrames = 0;
        this.initialJumpMetrics = null;
        this.initialJumpStartedAt = 0;
        this.initialJumpReadyDeadline = 0;
        this.pendingInitialJump = null;
        this.scrollAnchoringRestoreValue = null;
        this.scrollAnchoringLockCount = 0;
        this.lastActiveChangeTime = 0;
        this.minActiveChangeInterval = 120; // ms
        this.pendingActiveId = null;
        this.activeChangeTimer = null;
        this.tooltipHideDelay = 100;
        this.tooltipHideTimer = null;
        this.measureEl = null; // legacy DOM measurer (kept as fallback)
        this.truncateCache = new Map();
        this.measureCanvas = null;
        this.measureCtx = null;
        this.showRafId = null;
        // Long-canvas scrollable track (Linked mode)
        this.ui.track = null;
        this.ui.trackContent = null;
        this.scale = 1;
        this.contentHeight = 0;
        this.yPositions = [];
        this.markerScrollPositions = [];
        this.visibleRange = { start: 0, end: -1 };
        this.firstUserTurnOffset = 0;
        this.contentSpanPx = 1;
        this.usePixelTop = false; // fallback when CSS var positioning is unreliable
        this._cssVarTopSupported = null;
        // Left-side slider (only controls timeline scroll)
        this.ui.slider = null;
        this.ui.sliderHandle = null;
        this.sliderDragging = false;
        this.sliderFadeTimer = null;
        this.sliderFadeDelay = 1000;
        this.sliderAlwaysVisible = false; // show slider persistently when scrollable
        this.onSliderDown = null;
        this.onSliderMove = null;
        this.onSliderUp = null;
        this.markersVersion = 0;
        // Debug perf
        this.debugPerf = false;
        try { this.debugPerf = (localStorage.getItem('chatgptTimelineDebugPerf') === '1'); } catch {}
        this.onVisualViewportResize = null;
        
        this.debouncedRecalculateAndRender = this.debounce(this.recalculateAndRenderMarkers, 350);

        // Summary cache: retain text when ChatGPT virtualizes off-screen elements
        this.summaryCache = new Map();
        // Full active-branch transcript from the new ChatGPT React rows (MAIN-world bridge)
        this.fullThread = [];
        this.fullThreadSignature = '';
        this.threadSnapshotLoaded = false;
        this.threadSnapshotAttempts = 0;
        this.threadRetryTimer = null;
        this.lastThreadReadAt = 0;
        this.onThreadBridgeReady = null;
        // Click-to-reveal navigation for markers whose DOM row is not mounted
        this.virtualJumpSession = 0;
        this.virtualJumpTargetId = null;
        this.virtualJumpActive = false;
        this.virtualAnchorLockCount = 0;
        this.virtualAnchorRestore = null;
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        this.pendingJumpRecalc = false;
        this.suppressHoverTooltipUntilPointerMove = false;
        this.onUserInterrupt = null;
        // Star/Highlight feature state
        this.starred = new Set();
        this.markerMap = new Map();
        this.conversationId = this.extractConversationIdFromPath(location.pathname);
        // Long-press gesture state
        this.longPressDuration = 550; // ms
        this.longPressMoveTolerance = 6; // px
        this.longPressTimer = null;
        this.longPressTriggered = false;
        this.pressStartPos = null;
        this.pressTargetDot = null;
        this.suppressClickUntil = 0;
        this.suppressActiveUntil = 0;
        // Cross-tab sync
        this.onStorage = null;
    }

    perfStart(name) {
        if (!this.debugPerf) return;
        try { performance.mark(`tg-${name}-start`); } catch {}
    }

    perfEnd(name) {
        if (!this.debugPerf) return;
        try {
            performance.mark(`tg-${name}-end`);
            performance.measure(`tg-${name}`, `tg-${name}-start`, `tg-${name}-end`);
            const entries = performance.getEntriesByName(`tg-${name}`).slice(-1)[0];
            if (entries) console.debug(`[TimelinePerf] ${name}: ${Math.round(entries.duration)}ms`);
        } catch {}
    }

    async init() {
        const elementsFound = await this.findCriticalElements();
        if (!elementsFound) return;
        
        this.injectTimelineUI();
        this.setupEventListeners();
        this.setupObservers();
        // Force an immediate first build so dots appear without waiting for mutations
        try { this.recalculateAndRenderMarkers(); } catch {}
        // Load persisted star markers for current conversation
        this.conversationId = this.extractConversationIdFromPath(location.pathname);
        this.loadStars();
        // After loading stars, sync current markers/dots to reflect star state immediately
        try {
            for (let i = 0; i < this.markers.length; i++) {
                const m = this.markers[i];
                const want = this.starred.has(m.id);
                if (m.starred !== want) {
                    m.starred = want;
                    if (m.dotElement) {
                        try {
                            m.dotElement.classList.toggle('starred', m.starred);
                            m.dotElement.setAttribute('aria-pressed', m.starred ? 'true' : 'false');
                        } catch {}
                    }
                }
            }
        } catch {}
        // Initial rendering will be triggered by observers; avoid duplicate delayed re-render
        this.startInitialJumpReadinessWatch();
    }

    async findCriticalElements() {
        const firstTurn = await this.waitForElement(CHATGPT_READY_QUERY);
        if (!firstTurn) return false;

        // Prefer ChatGPT's stable thread scroller; fall back to the common ancestor
        // of the mounted turns for the legacy layout.
        const probe = getChatGPTUserTurnElements(document)[0] || firstTurn;
        this.conversationContainer = getChatGPTConversationContainer(probe) || probe.parentElement;
        if (!this.conversationContainer) return false;

        this.scrollContainer = getChatGPTThreadScroller(this.conversationContainer)
            || this.getScrollableAncestor(this.conversationContainer);
        return this.scrollContainer !== null;
    }
    
    injectTimelineUI() {
        // Idempotent: ensure bar exists, then ensure track + content exist
        let timelineBar = document.querySelector('.chatgpt-timeline-bar');
        if (!timelineBar) {
            timelineBar = document.createElement('div');
            timelineBar.className = 'chatgpt-timeline-bar';
            document.body.appendChild(timelineBar);
        }
        this.ui.timelineBar = timelineBar;
        // Track + content
        let track = this.ui.timelineBar.querySelector('.timeline-track');
        if (!track) {
            track = document.createElement('div');
            track.className = 'timeline-track';
            this.ui.timelineBar.appendChild(track);
        }
        let trackContent = track.querySelector('.timeline-track-content');
        if (!trackContent) {
            trackContent = document.createElement('div');
            trackContent.className = 'timeline-track-content';
            track.appendChild(trackContent);
        }
        this.ui.track = track;
        this.ui.trackContent = trackContent;
        // Ensure external left-side slider exists (outside the bar)
        let slider = document.querySelector('.timeline-left-slider');
        if (!slider) {
            slider = document.createElement('div');
            slider.className = 'timeline-left-slider';
            const handle = document.createElement('div');
            handle.className = 'timeline-left-handle';
            slider.appendChild(handle);
            document.body.appendChild(slider);
        }
        this.ui.slider = slider;
        this.ui.sliderHandle = slider.querySelector('.timeline-left-handle');
        // Visibility will be controlled by updateSlider() based on scrollable state
        if (!this.ui.tooltip) {
            const tip = document.createElement('div');
            tip.className = 'timeline-tooltip';
            tip.setAttribute('role', 'tooltip');
            tip.id = 'chatgpt-timeline-tooltip';
            document.body.appendChild(tip);
            this.ui.tooltip = tip;
            // Hidden measurement node for legacy DOM truncation (fallback)
            if (!this.measureEl) {
                const m = document.createElement('div');
                m.setAttribute('aria-hidden', 'true');
                m.style.position = 'fixed';
                m.style.left = '-9999px';
                m.style.top = '0px';
                m.style.visibility = 'hidden';
                m.style.pointerEvents = 'none';
                const cs = getComputedStyle(tip);
                Object.assign(m.style, {
                    backgroundColor: cs.backgroundColor,
                    color: cs.color,
                    fontFamily: cs.fontFamily,
                    fontSize: cs.fontSize,
                    lineHeight: cs.lineHeight,
                    padding: cs.padding,
                    border: cs.border,
                    borderRadius: cs.borderRadius,
                    whiteSpace: 'normal',
                    wordBreak: 'break-word',
                    maxWidth: 'none',
                    display: 'block',
                    transform: 'none',
                    transition: 'none'
                });
                // Ensure no clamping interferes with measurement
                try { m.style.webkitLineClamp = 'unset'; } catch {}
                document.body.appendChild(m);
                this.measureEl = m;
            }
            // Create canvas for text layout based truncation (primary)
            if (!this.measureCanvas) {
                this.measureCanvas = document.createElement('canvas');
                this.measureCtx = this.measureCanvas.getContext('2d');
            }
        }
    }

    extractThreadSnapshot() {
        try {
            let snapshot = null;
            const route = getChatGPTRoute();
            const handler = (event) => {
                const detail = event.detail;
                if (!detail || detail.route !== route || !Array.isArray(detail.messages)) return;
                snapshot = detail;
            };
            document.addEventListener('timeline-thread-result', handler, { once: true });
            document.dispatchEvent(new CustomEvent('timeline-extract-thread', { detail: { route } }));
            document.removeEventListener('timeline-thread-result', handler);
            return snapshot;
        } catch {
            return null;
        }
    }

    scheduleThreadSnapshotRetry() {
        if (this.threadRetryTimer || this.threadSnapshotAttempts >= 12) return;
        const delay = Math.min(2000, 250 * (this.threadSnapshotAttempts + 1));
        this.threadRetryTimer = setTimeout(() => {
            this.threadRetryTimer = null;
            this.threadSnapshotAttempts++;
            if (this.refreshThreadSnapshot(true)) {
                try { this.recalculateAndRenderMarkers(); } catch {}
            } else {
                this.scheduleThreadSnapshotRetry();
            }
        }, delay);
    }

    normalizeThreadMessages(messages) {
        const items = [];
        const seen = new Set();
        for (const message of messages) {
            if (!message || message.role !== 'user') continue;
            const ids = Array.isArray(message.ids) ? message.ids.map(id => String(id)).filter(Boolean) : [];
            const turnKey = String(message.turnKey || '').trim();
            const key = ids.length ? `message:${ids[0]}` : (turnKey ? `turn:${turnKey}:user` : '');
            if (!key || seen.has(key)) continue;
            seen.add(key);
            items.push({
                key,
                ids,
                turnKey,
                text: this.normalizeText(message.text || ''),
                truncated: !!message.truncated
            });
        }
        return items;
    }

    refreshThreadSnapshot(force = false) {
        // The legacy layout has no React `rows` transcript; its markers come
        // directly from the DOM and must not wait on this bridge.
        if (!document.querySelector('[data-turn-key]')) return false;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!force && now - this.lastThreadReadAt < 800) return false;
        this.lastThreadReadAt = now;
        const snapshot = this.extractThreadSnapshot();
        if (!snapshot) {
            this.scheduleThreadSnapshotRetry();
            return false;
        }
        this.threadSnapshotAttempts = 0;
        if (this.threadRetryTimer) {
            try { clearTimeout(this.threadRetryTimer); } catch {}
            this.threadRetryTimer = null;
        }
        const items = this.normalizeThreadMessages(snapshot.messages);
        if (!items.length) {
            this.scheduleThreadSnapshotRetry();
            return false;
        }
        const signature = items.map(item =>
            `${item.key}\u0000${item.turnKey}\u0000${item.ids.join(',')}\u0000${item.text}`).join('\u0001');
        if (signature === this.fullThreadSignature) return false;
        this.threadSnapshotLoaded = true;
        this.fullThreadSignature = signature;
        this.fullThread = items;
        for (const item of items) {
            if (item.text) this.summaryCache.set(item.key, item.text);
        }
        return true;
    }

    buildDomMarkerSpecs(turnElements) {
        const measuredPositions = turnElements.map(el => this.getElementScrollAnchorTop(el));
        const firstTurnOffset = measuredPositions.find(Number.isFinite) || 0;
        const finitePositions = measuredPositions.filter(Number.isFinite);
        const lastTurnOffset = finitePositions[finitePositions.length - 1] || firstTurnOffset;
        const previousRatiosById = new Map(this.markers.map(marker => [marker.id, marker.baseN ?? marker.n ?? 0]));
        const previousRatios = turnElements.map(el => previousRatiosById.get(getChatGPTTurnId(el)));
        const markerRatios = InitialJumpUtils.normalizeMarkerRatios({
            positions: measuredPositions,
            previous: previousRatios,
            preservePreviousOnSkew: previousRatiosById.size > 0
        });
        this.firstUserTurnOffset = firstTurnOffset;
        this.contentSpanPx = Math.max(1, lastTurnOffset - firstTurnOffset);
        this.markerScrollPositions = measuredPositions;
        return turnElements.map((el, index) => {
            let n = markerRatios[index];
            n = Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
            const id = getChatGPTTurnId(el);
            const turnKey = el.closest?.('[data-turn-key]')?.getAttribute('data-turn-key') || el.getAttribute?.('data-turn-key') || '';
            return {
                id,
                element: el,
                summary: this.resolveSummary(el, id || `timeline-turn:${index}`),
                n,
                baseN: n,
                messageIds: [],
                navigationKeys: turnKey ? [turnKey] : []
            };
        });
    }

    buildFullThreadMarkerSpecs(domTurns) {
        const domInfos = domTurns.map(el => {
            const id = getChatGPTTurnId(el);
            const aliases = getChatGPTTurnAliases(el);
            const turnKey = el.closest?.('[data-turn-key]')?.getAttribute('data-turn-key') || el.getAttribute?.('data-turn-key') || '';
            const messageIds = [...new Set([...aliases]
                .filter(alias => alias.startsWith('message:'))
                .map(alias => alias.slice('message:'.length))
                .filter(Boolean))];
            return { el, id, aliases, turnKey, messageIds };
        });
        const byAlias = new Map();
        for (const info of domInfos) {
            for (const alias of info.aliases) {
                if (!byAlias.has(alias)) byAlias.set(alias, info);
            }
            if (info.id && !byAlias.has(info.id)) byAlias.set(info.id, info);
        }
        const matched = new Set();
        const specs = [];
        for (const item of this.fullThread) {
            let domInfo = byAlias.get(item.key) || null;
            if (!domInfo) {
                for (const id of item.ids) {
                    const candidate = byAlias.get(`message:${id}`);
                    if (candidate) { domInfo = candidate; break; }
                }
            }
            if (!domInfo && item.turnKey) domInfo = byAlias.get(`turn:${item.turnKey}:user`) || null;
            if (domInfo && matched.has(domInfo)) domInfo = null;
            if (domInfo) matched.add(domInfo);
            const element = domInfo?.el || null;
            let summary = element ? this.resolveSummary(element, item.key) : '';
            if (!summary) summary = this.normalizeText(item.text || '') || this.summaryCache.get(item.key) || '';
            if (summary) this.summaryCache.set(item.key, summary);
            specs.push({
                id: item.key,
                element,
                summary,
                n: 0,
                baseN: 0,
                messageIds: item.ids.slice(),
                navigationKeys: item.turnKey ? [item.turnKey] : []
            });
        }
        // A just-sent prompt can appear in the DOM before React's rows prop
        // includes it. Append such unindexed turns in DOM order.
        for (const info of domInfos) {
            if (matched.has(info)) continue;
            const id = info.id || `timeline-turn:${specs.length}`;
            specs.push({
                id,
                element: info.el,
                summary: this.resolveSummary(info.el, id),
                n: 0,
                baseN: 0,
                messageIds: info.messageIds.slice(),
                navigationKeys: info.turnKey ? [info.turnKey] : []
            });
        }
        const count = specs.length;
        for (let i = 0; i < count; i++) {
            const n = count > 1 ? i / (count - 1) : 0;
            specs[i].n = n;
            specs[i].baseN = n;
        }
        this.markerScrollPositions = [];
        this.firstUserTurnOffset = 0;
        this.contentSpanPx = 1;
        return specs;
    }

    recalculateAndRenderMarkers() {
        this.perfStart('recalc');
        if (!this.conversationContainer || !this.ui.timelineBar || !this.scrollContainer) return;

        // The MAIN-world bridge can provide every prompt in the active branch,
        // even when ChatGPT only keeps a small virtual window in the DOM.
        if (!this.virtualJumpActive) {
            this.refreshThreadSnapshot(!this.threadSnapshotLoaded);
        }
        const userTurnElements = getChatGPTUserTurnElements(this.conversationContainer);
        const turnElements = Array.from(userTurnElements);
        const hasFullThread = this.fullThread.length > 0;
        // Reset visible window to avoid cleaning with stale indices after rebuild
        this.visibleRange = { start: 0, end: -1 };
        // If the conversation is transiently empty (branch switching), don't wipe UI immediately
        if (turnElements.length === 0 && !hasFullThread) {
            if (!this.zeroTurnsTimer) {
                this.zeroTurnsTimer = setTimeout(() => {
                    this.zeroTurnsTimer = null;
                    this.recalculateAndRenderMarkers();
                }, 350);
            }
            return;
        }
        if (this.zeroTurnsTimer) { try { clearTimeout(this.zeroTurnsTimer); } catch {} this.zeroTurnsTimer = null; }
        // Legacy virtualized DOM elements need the old fiber text bridge; the
        // new shell's transcript already carries prompt text.
        if (!hasFullThread) {
            try { this.extractFiberTexts(); } catch {}
        }
        // Clear old dots from track/content (now that we know content exists)
        (this.ui.trackContent || this.ui.timelineBar).querySelectorAll('.timeline-dot').forEach(n => n.remove());

        const specs = hasFullThread
            ? this.buildFullThreadMarkerSpecs(turnElements)
            : this.buildDomMarkerSpecs(turnElements);
        // Build markers with normalized position along conversation
        const usedIds = new Set();
        this.markerMap.clear();
        this.markers = specs.map((spec, index) => {
            let n = spec.n;
            n = Math.max(0, Math.min(1, n));
            let id = spec.id;
            if (!id) id = `timeline-turn:${index}`;
            if (usedIds.has(id)) {
                let suffix = 2;
                while (usedIds.has(`${id}#${suffix}`)) suffix++;
                id = `${id}#${suffix}`;
            }
            usedIds.add(id);
            const m = {
                id,
                element: spec.element || null,
                summary: spec.summary || '',
                n,
                baseN: n,
                messageIds: spec.messageIds || [],
                navigationKeys: spec.navigationKeys || [],
                virtual: !spec.element,
                dotElement: null,
                starred: false,
            };
            try { m.starred = this.starred.has(m.id); } catch {}
            this.markerMap.set(m.id, m);
            return m;
        });
        // Bump version after markers are rebuilt to invalidate concurrent passes
        this.markersVersion++;
        // Scroll-sync runs every animation frame. Keep the live DOM subset small
        // instead of rescanning every transcript node on every scroll frame.
        this.mountedMarkers = this.markers.filter(marker => marker.element?.isConnected);

        // Compute geometry and virtualize render
        this.updateTimelineGeometry();
        if (!this.activeTurnId || !this.markerMap.has(this.activeTurnId)) {
            this.activeTurnId = this.markers[this.markers.length - 1]?.id || null;
        }
        this.syncTimelineTrackToMain();
        this.updateVirtualRangeAndRender();
        // Ensure active class is applied after dots are created
        this.updateActiveDotUI();
        this.scheduleScrollSync();
        this.perfEnd('recalc');
    }
    
    setupObservers() {
        this.mutationObserver = new MutationObserver(() => {
            if (this.virtualJumpActive) {
                this.pendingJumpRecalc = true;
                return;
            }
            try { this.ensureContainersUpToDate(); } catch {}
            this.debouncedRecalculateAndRender();
            this.updateIntersectionObserverTargets();
        });
        this.mutationObserver.observe(this.conversationContainer, CHATGPT_MUTATION_OPTIONS);
        // Resize: update long-canvas geometry and virtualization
        this.resizeObserver = new ResizeObserver(() => {
            this.updateTimelineGeometry();
            this.syncTimelineTrackToMain();
            this.updateVirtualRangeAndRender();
        });
        if (this.ui.timelineBar) {
            this.resizeObserver.observe(this.ui.timelineBar);
        }

        this.intersectionObserver = new IntersectionObserver(entries => {
            // Maintain which user turns are currently visible
            entries.forEach(entry => {
                const target = entry.target;
                if (entry.isIntersecting) {
                    this.visibleUserTurns.add(target);
                } else {
                    this.visibleUserTurns.delete(target);
                }
            });

            // Defer active state decision to scroll-based computation
            this.scheduleScrollSync();
        }, { 
            root: this.scrollContainer,
            threshold: 0.1,
            rootMargin: "-40% 0px -59% 0px"
        });

        this.updateIntersectionObserverTargets();

        // Observe theme toggles (e.g., html.dark) to refresh geometry immediately
        try {
            if (!this.themeObserver) {
                this.themeObserver = new MutationObserver(() => {
                    this.updateTimelineGeometry();
                    this.syncTimelineTrackToMain();
                    this.updateVirtualRangeAndRender();
                });
            }
            this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        } catch {}
    }

    // Ensure our conversation/scroll containers are still current after DOM replacements
    ensureContainersUpToDate() {
        const first = getChatGPTUserTurnElements(document)[0];
        if (!first) return;
        // Resolve the conversation container the same way as findCriticalElements
        const newConv = getChatGPTConversationContainer(first) || first.parentElement;
        if (newConv && newConv !== this.conversationContainer) {
            // Rebind observers and listeners to the new conversation root
            this.rebindConversationContainer(newConv);
        }
    }

    rebindConversationContainer(newConv) {
        // Detach old listeners
        if (this.scrollContainer && this.onScroll) {
            try { this.scrollContainer.removeEventListener('scroll', this.onScroll); } catch {}
        }
        try { this.mutationObserver?.disconnect(); } catch {}
        try { this.intersectionObserver?.disconnect(); } catch {}
        try { this.themeObserver?.disconnect(); } catch {}

        this.conversationContainer = newConv;

        this.scrollContainer = getChatGPTThreadScroller(newConv) || this.getScrollableAncestor(newConv);
        // Reattach scroll listener
        this.onScroll = () => {
            this.scheduleScrollSync();
        };
        this.scrollContainer.addEventListener('scroll', this.onScroll, { passive: true });

        // Recreate IntersectionObserver with new root
        this.intersectionObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                const target = entry.target;
                if (entry.isIntersecting) { this.visibleUserTurns.add(target); }
                else { this.visibleUserTurns.delete(target); }
            });
            this.scheduleScrollSync();
        }, { root: this.scrollContainer, threshold: 0.1, rootMargin: "-40% 0px -59% 0px" });
        this.updateIntersectionObserverTargets();

        // Re-observe mutations on the new conversation container
        this.mutationObserver.observe(this.conversationContainer, CHATGPT_MUTATION_OPTIONS);

        // Force a recalc right away to rebuild markers
        this.recalculateAndRenderMarkers();
    }

    updateIntersectionObserverTargets() {
        if (!this.intersectionObserver || !this.conversationContainer) return;
        this.intersectionObserver.disconnect();
        this.visibleUserTurns.clear();
        const userTurns = getChatGPTUserTurnElements(this.conversationContainer);
        userTurns.forEach(el => this.intersectionObserver.observe(el));
    }

    setupEventListeners() {
        this.onTimelineBarClick = (e) => {
            const dot = e.target.closest('.timeline-dot');
            if (dot) {
                // A click may move the timeline track under a stationary pointer.
                // Hide the preview and ignore scroll-induced hover events until the
                // pointer actually moves, so the tooltip cannot flicker/re-animate.
                this.suppressHoverTooltipUntilPointerMove = true;
                if (this.ui.tooltip) this.hideTooltip(true);
                const now = Date.now();
                if (now < (this.suppressClickUntil || 0)) {
                    try { e.preventDefault(); e.stopPropagation(); } catch {}
                    return;
                }
                const targetId = dot.dataset.targetTurnId;
                this.cancelVirtualJump();
                if (this.fullThread.length > 0 && this.markerMap.has(targetId)) {
                    const marker = this.markerMap.get(targetId);
                    if (targetId === this.activeTurnId && marker?.element?.isConnected) return;
                    this.startVirtualMarkerJump(targetId);
                    return;
                }
                const targetElement = this.findUserTurnElement(targetId);
                if (targetElement) {
                    // Only scroll; let scroll-based computation set active to avoid double-flash
                    this.queueOrRunTimelineJump(targetId);
                } else if (this.markerMap.has(targetId)) {
                    this.startVirtualMarkerJump(targetId);
                }
            }
        };
        this.ui.timelineBar.addEventListener('click', this.onTimelineBarClick);
        // Long-press gesture on dots (delegated on bar)
        this.onPointerDown = (ev) => {
            const dot = ev.target.closest?.('.timeline-dot');
            if (!dot) return;
            if (typeof ev.button === 'number' && ev.button !== 0) return; // left button only
            this.suppressHoverTooltipUntilPointerMove = true;
            if (this.ui.tooltip) this.hideTooltip(true);
            this.cancelLongPress();
            this.pressTargetDot = dot;
            this.pressStartPos = { x: ev.clientX, y: ev.clientY };
            try { dot.classList.add('holding'); } catch {}
            this.longPressTriggered = false;
            this.longPressTimer = setTimeout(() => {
                this.longPressTimer = null;
                if (!this.pressTargetDot) return;
                const id = this.pressTargetDot.dataset.targetTurnId;
                this.toggleStar(id);
                this.longPressTriggered = true;
                this.suppressClickUntil = Date.now() + 350;
                // If tooltip is visible for this dot, refresh immediately to reflect ★ prefix change
                try { this.refreshTooltipForDot(this.pressTargetDot); } catch {}
                try { this.pressTargetDot.classList.remove('holding'); } catch {}
            }, this.longPressDuration);
        };
        this.onPointerMove = (ev) => {
            this.suppressHoverTooltipUntilPointerMove = false;
            if (!this.pressTargetDot || !this.pressStartPos) return;
            const dx = ev.clientX - this.pressStartPos.x;
            const dy = ev.clientY - this.pressStartPos.y;
            if ((dx * dx + dy * dy) > (this.longPressMoveTolerance * this.longPressMoveTolerance)) {
                this.cancelLongPress();
            }
        };
        this.onPointerUp = () => { this.cancelLongPress(); };
        this.onPointerCancel = () => { this.cancelLongPress(); };
        this.onPointerLeave = (ev) => {
            const dot = ev.target.closest?.('.timeline-dot');
            if (dot && dot === this.pressTargetDot) this.cancelLongPress();
        };
        try {
            this.ui.timelineBar.addEventListener('pointerdown', this.onPointerDown);
            window.addEventListener('pointermove', this.onPointerMove, { passive: true });
            window.addEventListener('pointerup', this.onPointerUp, { passive: true });
            window.addEventListener('pointercancel', this.onPointerCancel, { passive: true });
            this.ui.timelineBar.addEventListener('pointerleave', this.onPointerLeave);
        } catch {}
        // Listen to container scroll to keep marker active state in sync
        this.onScroll = () => {
            this.scheduleScrollSync();
        };
        this.scrollContainer.addEventListener('scroll', this.onScroll, { passive: true });

        // Tooltip interactions (delegated)
        this.onTimelineBarOver = (e) => {
            if (this.suppressHoverTooltipUntilPointerMove || this.virtualJumpActive) return;
            const dot = e.target.closest('.timeline-dot');
            if (dot) this.showTooltipForDot(dot);
        };
        this.onTimelineBarOut = (e) => {
            const fromDot = e.target.closest('.timeline-dot');
            const toDot = e.relatedTarget?.closest?.('.timeline-dot');
            if (fromDot && !toDot) this.hideTooltip();
        };
        this.onTimelineBarFocusIn = (e) => {
            if (this.suppressHoverTooltipUntilPointerMove || this.virtualJumpActive) return;
            const dot = e.target.closest('.timeline-dot');
            if (dot) this.showTooltipForDot(dot);
        };
        this.onTimelineBarFocusOut = (e) => {
            const dot = e.target.closest('.timeline-dot');
            if (dot) this.hideTooltip();
        };
        this.ui.timelineBar.addEventListener('mouseover', this.onTimelineBarOver);
        this.ui.timelineBar.addEventListener('mouseout', this.onTimelineBarOut);
        this.ui.timelineBar.addEventListener('focusin', this.onTimelineBarFocusIn);
        this.ui.timelineBar.addEventListener('focusout', this.onTimelineBarFocusOut);

        // Slider visibility on hover (time axis or slider itself) with stable refs
        // Define and persist handlers so we can remove them in destroy()
        this.onBarEnter = () => this.showSlider();
        this.onBarLeave = () => this.hideSliderDeferred();
        this.onSliderEnter = () => this.showSlider();
        this.onSliderLeave = () => this.hideSliderDeferred();
        try {
            this.ui.timelineBar.addEventListener('pointerenter', this.onBarEnter);
            this.ui.timelineBar.addEventListener('pointerleave', this.onBarLeave);
            if (this.ui.slider) {
                this.ui.slider.addEventListener('pointerenter', this.onSliderEnter);
                this.ui.slider.addEventListener('pointerleave', this.onSliderLeave);
            }
        } catch {}

        // Reposition tooltip on resize
        this.onWindowResize = () => {
            if (this.ui.tooltip?.classList.contains('visible')) {
                const activeDot = this.ui.timelineBar.querySelector('.timeline-dot:hover, .timeline-dot:focus');
                if (activeDot) {
                    // Re-run T0->T1 to avoid layout during animation
                    const tip = this.ui.tooltip;
                    tip.classList.remove('visible');
                    let fullText = (activeDot.getAttribute('aria-label') || '').trim();
                    try {
                        const id = activeDot.dataset.targetTurnId;
                        if (id && this.starred.has(id)) fullText = `★ ${fullText}`;
                    } catch {}
                    const p = this.computePlacementInfo(activeDot);
                    const layout = this.truncateToThreeLines(fullText, p.width, true);
                    tip.textContent = layout.text;
                    this.placeTooltipAt(activeDot, p.placement, p.width, layout.height);
                    if (this.showRafId !== null) {
                        try { cancelAnimationFrame(this.showRafId); } catch {}
                        this.showRafId = null;
                    }
                    this.showRafId = requestAnimationFrame(() => {
                        this.showRafId = null;
                        tip.classList.add('visible');
                    });
                }
            }
            // Update long-canvas geometry and virtualization
            this.updateTimelineGeometry();
            this.syncTimelineTrackToMain();
            this.updateVirtualRangeAndRender();
        };
        window.addEventListener('resize', this.onWindowResize);
        // VisualViewport resize can fire on zoom on some platforms; schedule correction
        if (window.visualViewport) {
            this.onVisualViewportResize = () => {
                this.updateTimelineGeometry();
                this.syncTimelineTrackToMain();
                this.updateVirtualRangeAndRender();
            };
            try { window.visualViewport.addEventListener('resize', this.onVisualViewportResize); } catch {}
        }

        // Scroll wheel on the timeline controls the main scroll container (Linked mode)
        this.onTimelineWheel = (e) => {
            // Prevent page from attempting to scroll anything else
            try { e.preventDefault(); } catch {}
            const delta = e.deltaY || 0;
            this.scrollContainer.scrollTop += delta;
            // Keep markers in sync on next frame
            this.scheduleScrollSync();
            this.showSlider();
        };
        this.ui.timelineBar.addEventListener('wheel', this.onTimelineWheel, { passive: false });

        // Slider drag handlers
        this.onSliderDown = (ev) => {
            if (!this.ui.sliderHandle) return;
            try { this.ui.sliderHandle.setPointerCapture(ev.pointerId); } catch {}
            this.sliderDragging = true;
            this.showSlider();
            this.sliderStartClientY = ev.clientY;
            const rect = this.ui.sliderHandle.getBoundingClientRect();
            this.sliderStartTop = rect.top;
            this.onSliderMove = (e) => this.handleSliderDrag(e);
            this.onSliderUp = (e) => this.endSliderDrag(e);
            window.addEventListener('pointermove', this.onSliderMove);
            window.addEventListener('pointerup', this.onSliderUp, { once: true });
        };
        try { this.ui.sliderHandle?.addEventListener('pointerdown', this.onSliderDown); } catch {}

        // Cross-tab star sync via localStorage 'storage' event
        this.onStorage = (e) => {
            try {
                if (!e || e.storageArea !== localStorage) return;
                const cid = this.conversationId;
                if (!cid) return;
                const expectedKey = `chatgptTimelineStars:${cid}`;
                if (e.key !== expectedKey) return;

                // Parse new star set
                let nextArr = [];
                try { nextArr = JSON.parse(e.newValue || '[]') || []; } catch { nextArr = []; }
                const nextSet = new Set(nextArr.map(x => String(x)));

                // Fast no-op check: if sizes match and all entries exist, skip
                if (nextSet.size === this.starred.size) {
                    let same = true;
                    for (const id of this.starred) { if (!nextSet.has(id)) { same = false; break; } }
                    if (same) return;
                }

                // Apply to in-memory set
                this.starred = nextSet;

                // Update markers and any visible dots
                for (let i = 0; i < this.markers.length; i++) {
                    const m = this.markers[i];
                    const want = this.starred.has(m.id);
                    if (m.starred !== want) {
                        m.starred = want;
                        if (m.dotElement) {
                            try {
                                m.dotElement.classList.toggle('starred', m.starred);
                                m.dotElement.setAttribute('aria-pressed', m.starred ? 'true' : 'false');
                            } catch {}
                        }
                    }
                }

                // If a tooltip is currently visible over any dot, refresh it to reflect ★
                try {
                    if (this.ui.tooltip?.classList.contains('visible')) {
                        const currentDot = this.ui.timelineBar.querySelector('.timeline-dot:hover, .timeline-dot:focus');
                        if (currentDot) this.refreshTooltipForDot(currentDot);
                    }
                } catch {}
            } catch {}
        };
        try { window.addEventListener('storage', this.onStorage); } catch {}
        this.onThreadBridgeReady = () => {
            if (this.refreshThreadSnapshot(true)) {
                try { this.recalculateAndRenderMarkers(); } catch {}
            }
        };
        try { document.addEventListener('timeline-thread-bridge-ready', this.onThreadBridgeReady); } catch {}
        const readingKeys = ['Escape', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
        this.onUserInterrupt = (event) => {
            if (event.type === 'keydown') {
                this.suppressHoverTooltipUntilPointerMove = false;
                if (!readingKeys.includes(event.key)) return;
            }
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
            if (!this.virtualJumpActive) return;
            this.cancelVirtualJump();
        };
        for (const type of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) {
            try { window.addEventListener(type, this.onUserInterrupt, { capture: true, passive: true }); } catch {}
        }
    }
    
    cancelSmoothScroll() {
        this.smoothScrollSession++;
        if (this.smoothScrollRafId !== null) {
            try { cancelAnimationFrame(this.smoothScrollRafId); } catch {}
            this.smoothScrollRafId = null;
        }
        this.isScrolling = false;
        this.unlockScrollAnchoring();
    }

    cancelScrollCorrection() {
        this.scrollCorrectionSession = (Number(this.scrollCorrectionSession) || 0) + 1;
        if (this.scrollCorrectionRafId !== null) {
            try { cancelAnimationFrame(this.scrollCorrectionRafId); } catch {}
            this.scrollCorrectionRafId = null;
        }
        this.unlockScrollAnchoring();
    }

    cancelInitialJumpReadinessWatch() {
        if (this.initialJumpRafId !== null) {
            try { cancelAnimationFrame(this.initialJumpRafId); } catch {}
            this.initialJumpRafId = null;
        }
    }

    lockScrollAnchoring() {
        if (!this.scrollContainer) return;
        this.scrollAnchoringLockCount = Math.max(0, Number(this.scrollAnchoringLockCount) || 0) + 1;
        if (this.scrollAnchoringLockCount > 1) return;
        try {
            this.scrollAnchoringRestoreValue = this.scrollContainer.style.overflowAnchor || '';
            this.scrollContainer.style.overflowAnchor = InitialJumpUtils.resolveScrollAnchoring({
                active: true,
                fallback: this.scrollAnchoringRestoreValue
            });
        } catch {}
    }

    isElementScrollable(el) {
        if (!el) return false;
        try {
            const style = window.getComputedStyle(el);
            const overflowY = String(style.overflowY || '').toLowerCase();
            const allowed = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
            const isDocument = el === document.scrollingElement || el === document.documentElement || el === document.body;
            if (!allowed && !isDocument) return false;
            if ((el.scrollHeight - el.clientHeight) > 4) return true;
            const previous = el.scrollTop;
            el.scrollTop = previous + 1;
            const changed = el.scrollTop !== previous;
            el.scrollTop = previous;
            return changed;
        } catch {
            return false;
        }
    }

    getScrollableAncestor(startEl) {
        const candidates = [];
        let node = startEl;
        let depth = 0;
        while (node && node !== document.body) {
            if (this.isElementScrollable(node)) {
                candidates.push({
                    element: node,
                    overflow: Math.max(0, (node.scrollHeight || 0) - (node.clientHeight || 0)),
                    isDocument: false,
                    depth
                });
            }
            node = node.parentElement;
            depth++;
        }
        const documentScroll = document.scrollingElement || document.documentElement || document.body;
        if (this.isElementScrollable(documentScroll)) {
            candidates.push({
                element: documentScroll,
                overflow: Math.max(0, (documentScroll.scrollHeight || 0) - (documentScroll.clientHeight || 0)),
                isDocument: true,
                depth: Number.MAX_SAFE_INTEGER
            });
        }
        const best = InitialJumpUtils.pickBestScrollableCandidate(candidates);
        return best?.element || documentScroll;
    }

    unlockScrollAnchoring() {
        if (!this.scrollContainer) {
            this.scrollAnchoringLockCount = 0;
            this.scrollAnchoringRestoreValue = null;
            return;
        }
        this.scrollAnchoringLockCount = Math.max(0, Number(this.scrollAnchoringLockCount) || 0);
        if (this.scrollAnchoringLockCount === 0) return;
        this.scrollAnchoringLockCount--;
        if (this.scrollAnchoringLockCount > 0) return;
        try {
            this.scrollContainer.style.overflowAnchor = InitialJumpUtils.resolveScrollAnchoring({
                active: false,
                fallback: this.scrollAnchoringRestoreValue
            });
            if (!this.scrollAnchoringRestoreValue) {
                try { this.scrollContainer.style.removeProperty('overflow-anchor'); } catch {}
            }
        } catch {}
        this.scrollAnchoringRestoreValue = null;
    }

    resolvePendingJumpTarget(pending = this.pendingInitialJump) {
        const targetId = String(pending?.targetId || '').trim();
        if (!targetId || !this.conversationContainer) return null;
        const turnElement = this.findUserTurnElement(targetId);
        const targetElement = this.resolveTurnScrollAnchor(turnElement);
        if (!targetElement) return null;
        return { targetId, turnElement, targetElement };
    }

    resolveTurnScrollAnchor(turnElement) {
        if (!turnElement) return null;
        const textSelectors = [
            '.whitespace-pre-wrap',
            '[dir="auto"]',
            '.markdown',
            'p',
            'pre'
        ];
        let textAnchor = null;
        for (const selector of textSelectors) {
            try {
                const candidates = Array.from(turnElement.querySelectorAll(selector));
                for (const candidate of candidates) {
                    const text = String(candidate.innerText || candidate.textContent || '').replace(/\s+/g, ' ').trim();
                    if (!text) continue;
                    textAnchor = candidate;
                    break;
                }
            } catch {}
            if (textAnchor) break;
        }
        if (!textAnchor) return turnElement;

        let bubbleAnchor = textAnchor;
        let node = textAnchor;
        while (node && node !== turnElement) {
            try {
                const style = getComputedStyle(node);
                const backgroundColor = String(style.backgroundColor || '').trim().toLowerCase();
                const hasBackground = backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent';
                const radius = parseFloat(style.borderTopLeftRadius || '0') || 0;
                const hasBorder = (parseFloat(style.borderTopWidth || '0') || 0) > 0;
                const hasPadding = ((parseFloat(style.paddingTop || '0') || 0) + (parseFloat(style.paddingBottom || '0') || 0)) > 0;
                if ((hasBackground || hasBorder) && (radius > 0 || hasPadding)) {
                    bubbleAnchor = node;
                }
            } catch {}
            node = node.parentElement;
        }
        return bubbleAnchor || textAnchor || turnElement;
    }

    getTargetScrollTop(targetElement) {
        if (!this.scrollContainer || !targetElement) return NaN;
        const containerRect = this.scrollContainer.getBoundingClientRect();
        const targetRect = targetElement.getBoundingClientRect();
        const rawTop = targetRect.top - containerRect.top + this.scrollContainer.scrollTop;
        return InitialJumpUtils.resolveScrollTarget({
            rawTop,
            focusOffset: this.getScrollFocusOffset()
        });
    }

    readComputedPixelValue(...values) {
        for (const value of values) {
            const text = String(value || '').trim();
            if (!text) continue;
            const n = parseFloat(text);
            if (Number.isFinite(n)) return n;
        }
        return 0;
    }

    getScrollFocusOffset() {
        if (!this.scrollContainer) return 2;
        try {
            const style = getComputedStyle(this.scrollContainer);
            const containerScrollPaddingTop = this.readComputedPixelValue(
                style.getPropertyValue?.('scroll-padding-top'),
                style.getPropertyValue?.('--sticky-padding-top')
            );
            return InitialJumpUtils.resolveScrollFocusOffset({
                containerScrollPaddingTop,
                fallbackOffset: 2,
                gapOffset: 12
            });
        } catch {
            return 14;
        }
    }

    getActiveReferenceY(scrollTop = this.scrollContainer?.scrollTop || 0) {
        return InitialJumpUtils.resolveActiveReferenceY({
            scrollTop,
            focusOffset: this.getScrollFocusOffset(),
            epsilon: 2
        });
    }

    getElementScrollAnchorTop(targetElement) {
        if (!targetElement) return NaN;
        const anchorElement = this.resolveTurnScrollAnchor(targetElement);
        const top = this.getTargetScrollTop(anchorElement);
        if (Number.isFinite(top)) return top;
        try { return Number(targetElement?.offsetTop) || 0; } catch { return 0; }
    }

    getMountedMarkerPairs() {
        const pairs = [];
        for (const marker of this.mountedMarkers) {
            if (!marker.element?.isConnected) continue;
            const position = this.getElementScrollAnchorTop(marker.element);
            if (!Number.isFinite(position)) continue;
            pairs.push({
                marker,
                position,
                ratio: marker.baseN ?? marker.n ?? 0
            });
        }
        return pairs;
    }

    refreshMarkerScrollPositions() {
        if (!this.markers.length) {
            this.markerScrollPositions = [];
            return this.markerScrollPositions;
        }
        const positions = this.markers.map(marker =>
            marker.element?.isConnected ? this.getElementScrollAnchorTop(marker.element) : NaN);
        this.markerScrollPositions = positions;
        const finite = positions.filter(Number.isFinite);
        const first = finite[0] || 0;
        const last = finite[finite.length - 1] || first;
        this.firstUserTurnOffset = first;
        this.contentSpanPx = Math.max(1, last - first);
        return positions;
    }

    captureInitialJumpMetrics() {
        if (!this.scrollContainer) return null;
        const pendingTarget = this.resolvePendingJumpTarget();
        let anchorTop = pendingTarget?.targetElement ? this.getTargetScrollTop(pendingTarget.targetElement) : NaN;
        if (!Number.isFinite(anchorTop)) {
            const probeTarget = this.markers.find(marker => marker.element?.isConnected)?.element
                || getChatGPTUserTurnElements(this.conversationContainer || document)[0];
            anchorTop = this.getTargetScrollTop(probeTarget);
        }
        return {
            scrollTop: Number(this.scrollContainer.scrollTop) || 0,
            scrollHeight: Number(this.scrollContainer.scrollHeight) || 0,
            anchorTop: Number.isFinite(anchorTop) ? anchorTop : 0
        };
    }

    markInitialJumpReady(reason = 'stable') {
        if (this.initialJumpReady) return;
        this.initialJumpReady = true;
        this.initialJumpStableFrames = 0;
        this.initialJumpMetrics = null;
        this.initialJumpStartedAt = 0;
        this.initialJumpReadyDeadline = 0;
        this.cancelInitialJumpReadinessWatch();
        if (!this.pendingInitialJump) return;
        const pending = this.resolvePendingJumpTarget();
        this.pendingInitialJump = null;
        if (pending?.targetElement) {
            this.activeTurnId = pending.targetId;
            this.pendingActiveId = null;
            this.updateActiveDotUI();
            this.suppressHoverTooltipUntilPointerMove = true;
            if (this.ui.tooltip) this.hideTooltip(true);
            if (this.scrollToTargetElementDirect(pending.targetElement)) {
                const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                this.activeTargetHoldId = pending.targetId;
                this.activeTargetHoldUntil = now + 900;
            }
            this.scheduleScrollSync();
        }
    }

    startInitialJumpReadinessWatch() {
        if (this.initialJumpReady || !this.scrollContainer) return;
        if (!this.initialJumpReadyDeadline) {
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            this.initialJumpStartedAt = now;
            this.initialJumpReadyDeadline = now + 1600;
        }
        if (this.initialJumpRafId !== null) return;

        const tick = () => {
            this.initialJumpRafId = null;
            if (this.initialJumpReady || !this.scrollContainer) return;
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            const currentMetrics = this.captureInitialJumpMetrics();
            const previousMetrics = this.initialJumpMetrics;
            this.initialJumpMetrics = currentMetrics;
            const readiness = InitialJumpUtils.evaluateInitialJumpReadiness({
                stableFrames: this.initialJumpStableFrames,
                previousScrollTop: previousMetrics?.scrollTop,
                currentScrollTop: currentMetrics?.scrollTop,
                previousScrollHeight: previousMetrics?.scrollHeight,
                currentScrollHeight: currentMetrics?.scrollHeight,
                previousAnchorTop: previousMetrics?.anchorTop,
                currentAnchorTop: currentMetrics?.anchorTop,
                elapsedMs: now - (this.initialJumpStartedAt || now),
                minReadyMs: 250
            });
            this.initialJumpStableFrames = readiness.stableFrames;
            if (readiness.ready) {
                this.markInitialJumpReady('stable-frames');
                return;
            }
            if (now >= this.initialJumpReadyDeadline) {
                this.markInitialJumpReady('deadline');
                return;
            }
            this.initialJumpRafId = requestAnimationFrame(tick);
        };

        this.initialJumpRafId = requestAnimationFrame(tick);
    }

    queueOrRunTimelineJump(targetId) {
        const resolved = this.resolvePendingJumpTarget({ targetId });
        if (!resolved?.targetElement) return;
        if (!InitialJumpUtils.shouldRunTimelineJump({
            targetId: resolved.targetId,
            activeTurnId: this.activeTurnId,
            initialJumpReady: this.initialJumpReady
        })) {
            this.pendingInitialJump = null;
            return;
        }
        this.activeTurnId = resolved.targetId;
        this.pendingActiveId = null;
        this.updateActiveDotUI();
        if (!this.initialJumpReady) {
            this.pendingInitialJump = { targetId };
            this.startInitialJumpReadinessWatch();
            return;
        }
        this.pendingInitialJump = null;
        this.suppressHoverTooltipUntilPointerMove = true;
        if (this.ui.tooltip) this.hideTooltip(true);
        if (this.scrollToTargetElementDirect(resolved.targetElement)) {
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            this.activeTargetHoldId = resolved.targetId;
            this.activeTargetHoldUntil = now + 900;
        }
        this.scheduleScrollSync();
    }

    cancelVirtualJump() {
        const wasActive = this.virtualJumpActive;
        this.virtualJumpSession++;
        this.virtualJumpActive = false;
        this.virtualJumpTargetId = null;
        // User input owns the next scroll. Do not keep suppressing active-marker
        // updates for the rest of the jump's original timeout.
        if (wasActive) this.suppressActiveUntil = 0;
    }

    flushPendingJumpRecalc() {
        if (!this.pendingJumpRecalc) return;
        this.pendingJumpRecalc = false;
        try { this.updateIntersectionObserverTargets(); } catch {}
        try { this.recalculateAndRenderMarkers(); } catch {}
    }

    startVirtualMarkerJump(targetId) {
        const id = String(targetId || '').trim();
        if (!id || !this.markerMap.has(id) || !this.scrollContainer) return;
        this.cancelSmoothScroll();
        this.cancelScrollCorrection();
        this.cancelVirtualJump();
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        this.pendingJumpRecalc = false;
        const session = this.virtualJumpSession;
        this.virtualJumpActive = true;
        this.virtualJumpTargetId = id;
        this.activeTurnId = id;
        this.pendingActiveId = null;
        if (this.activeChangeTimer) {
            try { clearTimeout(this.activeChangeTimer); } catch {}
            this.activeChangeTimer = null;
        }
        this.pendingInitialJump = null;
        this.updateActiveDotUI();
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        this.suppressActiveUntil = now + 30000;
        this.runVirtualMarkerJump({ session, targetId: id }).then(element => {
            if (this.virtualJumpSession !== session) return;
            this.virtualJumpActive = false;
            this.virtualJumpTargetId = null;
            this.flushPendingJumpRecalc();
            this.suppressHoverTooltipUntilPointerMove = true;
            if (this.ui.tooltip) this.hideTooltip(true);
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            if (element?.isConnected) {
                this.activeTargetHoldId = id;
                this.activeTargetHoldUntil = now + 900;
            } else {
                this.activeTargetHoldId = null;
                this.activeTargetHoldUntil = 0;
                this.activeTurnId = null;
            }
            this.suppressActiveUntil = 0;
            this.updateActiveDotUI();
            this.scheduleScrollSync();
        }).catch(() => {
            if (this.virtualJumpSession !== session) return;
            this.virtualJumpActive = false;
            this.virtualJumpTargetId = null;
            this.flushPendingJumpRecalc();
            this.suppressHoverTooltipUntilPointerMove = true;
            if (this.ui.tooltip) this.hideTooltip(true);
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
            this.activeTurnId = null;
            this.suppressActiveUntil = 0;
            this.scheduleScrollSync();
        });
    }

    async runVirtualMarkerJump({ session, targetId }) {
        const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const valid = () => this.virtualJumpSession === session && this.virtualJumpTargetId === targetId;
        const mountedMarker = () => {
            const marker = this.markerMap.get(targetId);
            return marker?.element?.isConnected ? marker.element : null;
        };
        let element = mountedMarker();
        if (element) {
            this.scrollToTargetElementDirect(element);
            return element;
        }
        const marker = this.markerMap.get(targetId);
        if (!marker || !this.scrollContainer) return null;

        // 1) Ask the MAIN-world bridge for the virtualizer's exact offset.
        const keys = this.getMarkerNavigationKeys(marker);
        if (keys.length) {
            const frame = this.getScrollFrame();
            const result = this.requestVirtualOffset(keys);
            if (!valid()) return null;
            if (result?.accepted && Number.isFinite(result.offset) && frame && this.framesEqual(frame, result.frame)) {
                const root = this.scrollContainer;
                const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                const top = Math.max(0, Math.min(maxScroll, result.offset - this.getScrollFocusOffset()));
                this.suppressActiveUntil = nowMs() + 12000;
                // Stability first: one direct scroll write, no animation and no
                // follow-up position correction fighting the virtualizer.
                if (Math.abs(top - root.scrollTop) > 1) root.scrollTop = top;
                const mounted = await this.waitForMountedMarker(session, targetId, 2000);
                if (!valid()) return null;
                // If the exact virtualizer offset was accepted, do not fall into
                // the multi-step fallback: extra scroll writes are what makes the
                // target bubble visibly shake.
                return mounted || null;
            }
        }

        // 2) Bounded fallback: scroll toward the target one viewport at a time.
        // The DOM window and target mount are re-checked on every step.
        const started = nowMs();
        let lastFingerprint = '';
        let lastProgressAt = started;
        let lastButtonAt = 0;
        let previousDirection = 0;
        let stepScale = 1;
        for (let step = 0; step < 80 && valid() && nowMs() - started < 20000; step++) {
            try { this.recalculateAndRenderMarkers(); } catch {}
            if (!valid()) return null;
            element = mountedMarker();
            if (element) {
                this.scrollToTargetElementDirect(element);
                return element;
            }
            const current = this.markerMap.get(targetId);
            if (!current) return null;
            let targetIndex = -1;
            const mounted = [];
            for (let i = 0; i < this.markers.length; i++) {
                const candidate = this.markers[i];
                if (candidate.id === targetId) targetIndex = i;
                if (candidate.element?.isConnected) mounted.push({ index: i, marker: candidate });
            }
            if (targetIndex < 0 || !mounted.length) return null;
            const firstIndex = mounted[0].index;
            const lastIndex = mounted[mounted.length - 1].index;
            let direction = targetIndex < firstIndex ? -1 : targetIndex > lastIndex ? 1 : 0;
            if (!direction) {
                let nearest = mounted[0];
                for (const entry of mounted) {
                    if (Math.abs(entry.index - targetIndex) < Math.abs(nearest.index - targetIndex)) nearest = entry;
                }
                direction = targetIndex < nearest.index ? -1 : 1;
            }
            if (previousDirection && direction !== previousDirection) {
                stepScale = Math.max(0.15, stepScale * 0.5);
            }
            previousDirection = direction;
            const root = this.scrollContainer;
            const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
            const position = root.scrollTop;
            const stepSize = Math.max(100, root.clientHeight * 0.82 * stepScale);
            let destination = Math.max(0, Math.min(maxScroll, position + direction * stepSize));
            const atBoundary = Math.abs(destination - position) < 3;
            if (atBoundary) {
                const button = this.findNativeLoadButton(direction);
                if (button && nowMs() - lastButtonAt > 1500) {
                    lastButtonAt = nowMs();
                    try { button.click(); } catch {}
                }
                destination = direction < 0 ? 0 : maxScroll;
            }
            const fingerprint = `${mounted.map(entry => entry.marker.id).join('|')}:${Math.round(root.scrollHeight)}:${Math.round(position)}`;
            if (fingerprint !== lastFingerprint) {
                lastFingerprint = fingerprint;
                lastProgressAt = nowMs();
            } else if (nowMs() - lastProgressAt > 4000) {
                break;
            }
            this.suppressActiveUntil = nowMs() + 6000;
            if (Math.abs(destination - position) > 1) root.scrollTop = destination;
            await this.waitForMs(100);
            if (!valid()) return null;
            try { this.recalculateAndRenderMarkers(); } catch {}
            const again = mountedMarker();
            if (again) {
                this.scrollToTargetElementDirect(again);
                return again;
            }
            await this.waitForMs(120);
        }
        return null;
    }

    getMarkerNavigationKeys(marker) {
        const keys = [];
        const add = (value) => {
            const key = String(value || '').trim();
            if (key && !keys.includes(key)) keys.push(key);
        };
        for (const key of marker.navigationKeys || []) add(key);
        for (const id of marker.messageIds || []) add(id);
        return keys.slice(0, 64);
    }

    createNavigationRequestId() {
        try {
            if (globalThis.crypto?.getRandomValues) {
                return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
            }
        } catch {}
        return `tl-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    requestVirtualOffset(keys) {
        try {
            let result = null;
            const route = getChatGPTRoute();
            const requestId = this.createNavigationRequestId();
            const handler = (event) => {
                const detail = event.detail;
                if (!detail || detail.requestId !== requestId || detail.route !== route) return;
                result = detail;
            };
            document.addEventListener('timeline-nav-result', handler, { once: true });
            document.dispatchEvent(new CustomEvent('timeline-nav-measure', {
                detail: { requestId, route, keys, deadline: Date.now() + 700 }
            }));
            document.removeEventListener('timeline-nav-result', handler);
            return result;
        } catch {
            return null;
        }
    }

    getScrollFrame() {
        if (!this.scrollContainer) return null;
        const element = this.scrollContainer;
        const rect = element.getBoundingClientRect();
        return [element.scrollTop, element.scrollHeight, element.clientHeight, element.clientWidth, rect.top, rect.left];
    }

    framesEqual(a, b) {
        return Array.isArray(b) && Array.isArray(a) && b.length === a.length &&
            a.every((value, index) => Number.isFinite(b[index]) && Math.abs(value - b[index]) <= 2);
    }

    findTurnElementForMarker(marker) {
        if (!marker) return null;
        if (marker.element?.isConnected) return marker.element;
        const wanted = new Set();
        if (marker.id) wanted.add(marker.id);
        for (const id of marker.messageIds || []) if (id) wanted.add(`message:${id}`);
        for (const key of marker.navigationKeys || []) if (key) wanted.add(`turn:${key}:user`);
        if (!wanted.size) return null;
        for (const el of getChatGPTUserTurnElements(this.conversationContainer || document)) {
            const aliases = getChatGPTTurnAliases(el);
            for (const alias of aliases) {
                if (wanted.has(alias)) return el;
            }
            const id = getChatGPTTurnId(el);
            if (id && wanted.has(id)) return el;
        }
        return null;
    }

    waitForMountedMarker(session, targetId, timeoutMs) {
        const started = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        return new Promise((resolve) => {
            let timer = null;
            const finish = (value) => {
                if (timer !== null) {
                    try { clearTimeout(timer); } catch {}
                    timer = null;
                }
                resolve(value);
            };
            const tick = () => {
                if (this.virtualJumpSession !== session || this.virtualJumpTargetId !== targetId) return finish(null);
                const marker = this.markerMap.get(targetId);
                const element = this.findTurnElementForMarker(marker);
                if (element) {
                    if (marker && marker.element !== element) {
                        marker.element = element;
                        marker.virtual = false;
                    }
                    return finish(element);
                }
                const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                if (now - started >= Math.max(0, Number(timeoutMs) || 0)) return finish(null);
                timer = setTimeout(tick, 30);
            };
            tick();
        });
    }

    async mountAndAlignVirtualTarget(session, targetId, timeoutMs) {
        const mounted = await this.waitForMountedMarker(session, targetId, timeoutMs);
        if (this.virtualJumpSession !== session || this.virtualJumpTargetId !== targetId) return null;
        if (!mounted) return null;
        const aligned = await this.alignVirtualTarget(mounted, session, targetId);
        if (this.virtualJumpSession !== session || this.virtualJumpTargetId !== targetId) return null;
        return aligned ? (this.markerMap.get(targetId)?.element || mounted) : null;
    }

    async alignVirtualTarget(element, session, targetId) {
        const valid = () => this.virtualJumpSession === session && this.virtualJumpTargetId === targetId;
        const root = this.scrollContainer;
        if (!root || !element?.isConnected) return false;
        const targetElement = () => this.markerMap.get(targetId)?.element;
        const visible = () => {
            const target = targetElement();
            if (!target?.isConnected) return false;
            const rootRect = root.getBoundingClientRect();
            const targetRect = target.getBoundingClientRect();
            return targetRect.bottom > rootRect.top && targetRect.top < rootRect.bottom;
        };
        const destination = () => {
            const target = targetElement();
            if (!target?.isConnected) return null;
            const targetTop = this.getTargetScrollTop(target);
            if (!Number.isFinite(targetTop)) return null;
            const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
            return Math.max(0, Math.min(maxScroll, targetTop));
        };
        const place = () => {
            if (!valid()) return false;
            const top = destination();
            if (top === null) return false;
            if (Math.abs(top - root.scrollTop) > 1) root.scrollTop = top;
            return true;
        };
        // Turn off browser scroll anchoring while the virtualizer swaps rows.
        // Without this, rows mounting/unmounting above the viewport make the
        // browser shift scrollTop again right after the jump (notably the last
        // node), so the view appears to bounce back.
        this.lockVirtualAnchoring();
        try {
            if (!place()) return false;
            await this.waitForMs(90);
            if (!valid()) return false;
            try { this.recalculateAndRenderMarkers(); } catch {}
            if (!targetElement()?.isConnected) return false;
            if (!visible()) {
                if (!place()) return false;
                await this.waitForMs(60);
                if (!valid()) return false;
            }
            // One late check instead of a continuous correction loop. If the
            // site pulls the target out of view once, put it back; if it keeps
            // moving, let the site win rather than shaking the bubbles.
            await this.waitForMs(180);
            if (!valid()) return false;
            if (!targetElement()?.isConnected) return false;
            if (!visible()) {
                if (!place()) return false;
                await this.waitForMs(60);
                if (!valid()) return false;
            }
            return visible();
        } finally {
            this.unlockVirtualAnchoring();
        }
    }

    lockVirtualAnchoring() {
        if (!this.scrollContainer) return;
        this.virtualAnchorLockCount = Math.max(0, Number(this.virtualAnchorLockCount) || 0) + 1;
        if (this.virtualAnchorLockCount > 1) return;
        try {
            this.virtualAnchorRestore = this.scrollContainer.style.overflowAnchor || '';
            this.scrollContainer.style.overflowAnchor = 'none';
        } catch {}
    }

    unlockVirtualAnchoring() {
        if (!this.scrollContainer) {
            this.virtualAnchorLockCount = 0;
            this.virtualAnchorRestore = null;
            return;
        }
        this.virtualAnchorLockCount = Math.max(0, Number(this.virtualAnchorLockCount) || 0);
        if (this.virtualAnchorLockCount === 0) return;
        this.virtualAnchorLockCount--;
        if (this.virtualAnchorLockCount > 0) return;
        try {
            if (this.virtualAnchorRestore) {
                this.scrollContainer.style.overflowAnchor = this.virtualAnchorRestore;
            } else {
                this.scrollContainer.style.removeProperty('overflow-anchor');
            }
        } catch {}
        this.virtualAnchorRestore = null;
    }

    waitForMs(ms) {
        return new Promise(resolve => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
    }

    findNativeLoadButton(direction) {
        const scope = document.querySelector('main, [role="main"]') || document;
        const older = /^(?:load|show)\s+(?:earlier|older|previous|more)\s+messages|^(?:加载|显示)(?:更早|之前|更多)(?:的)?消息/i;
        const newer = /^(?:load|show)\s+(?:newer|next)\s+messages|^(?:加载|显示)(?:更新|后续)(?:的)?消息/i;
        const pattern = direction < 0 ? older : newer;
        for (const button of scope.querySelectorAll('button, [role="button"]')) {
            if (button.disabled || button.getAttribute('aria-disabled') === 'true' || !button.getClientRects().length) continue;
            if (button.closest('form, nav, aside, [role="dialog"], [data-turn-key], [data-turn], #chatgpt-timeline-tooltip')) continue;
            const label = (button.getAttribute('aria-label') || button.textContent || '').trim();
            if (pattern.test(label)) return button;
        }
        return null;
    }

    scrollToTargetElementDirect(targetElement) {
        if (!this.scrollContainer || !targetElement) return false;
        const targetTop = this.getTargetScrollTop(targetElement);
        if (!Number.isFinite(targetTop)) return false;
        const maxScroll = Math.max(0, this.scrollContainer.scrollHeight - this.scrollContainer.clientHeight);
        const destination = Math.max(0, Math.min(maxScroll, targetTop));
        if (Math.abs(destination - this.scrollContainer.scrollTop) > 1) {
            this.scrollContainer.scrollTop = destination;
        }
        return true;
    }

    smoothScrollTo(targetElement, duration = 600) {
        this.cancelSmoothScroll();
        this.cancelScrollCorrection();
        this.lockScrollAnchoring();
        const session = this.smoothScrollSession;
        const container = this.scrollContainer;
        const nowBase = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        this.suppressActiveUntil = nowBase + duration + 1800;
        const startPosition = this.scrollContainer.scrollTop;
        const targetPosition = this.getTargetScrollTop(targetElement);
        if (!Number.isFinite(targetPosition) || Math.abs(targetPosition - startPosition) <= 1) {
            this.isScrolling = false;
            this.smoothScrollRafId = null;
            this.suppressActiveUntil = 0;
            this.unlockScrollAnchoring();
            this.scheduleScrollSync();
            return;
        }
        let startTime = null;
        const animation = (currentTime) => {
            if (session !== this.smoothScrollSession || !this.scrollContainer || this.scrollContainer !== container) return;
            this.isScrolling = true;
            if (startTime === null) startTime = currentTime;
            const timeElapsed = currentTime - startTime;
            const liveTargetPosition = this.getTargetScrollTop(targetElement);
            const effectiveTarget = Number.isFinite(liveTargetPosition) ? liveTargetPosition : targetPosition;
            const liveDistance = effectiveTarget - startPosition;
            const run = this.easeInOutQuad(timeElapsed, startPosition, liveDistance, duration);
            this.scrollContainer.scrollTop = run;
            if (timeElapsed < duration) {
                this.smoothScrollRafId = requestAnimationFrame(animation);
            } else {
                const finalTargetPosition = this.getTargetScrollTop(targetElement);
                this.scrollContainer.scrollTop = Number.isFinite(finalTargetPosition) ? finalTargetPosition : effectiveTarget;
                this.correctScrollPositionNow(targetElement, 6);
                this.isScrolling = false;
                this.smoothScrollRafId = null;
                this.beginScrollCorrection(targetElement, {
                    reason: 'timeline-click'
                });
            }
        };
        this.smoothScrollRafId = requestAnimationFrame(animation);
    }

    correctScrollPositionNow(targetElement, maxWrites = 6) {
        if (!this.scrollContainer || !targetElement) return false;
        let wrote = false;
        for (let i = 0; i < maxWrites; i++) {
            const targetTop = this.getTargetScrollTop(targetElement);
            if (!Number.isFinite(targetTop)) break;
            const delta = targetTop - this.scrollContainer.scrollTop;
            if (Math.abs(delta) <= 1) break;
            this.scrollContainer.scrollTop = targetTop;
            wrote = true;
            try { targetElement.getBoundingClientRect(); } catch {}
        }
        return wrote;
    }

    beginScrollCorrection(targetElement, options = {}) {
        if (!this.scrollContainer || !targetElement) return;
        this.cancelScrollCorrection();
        this.lockScrollAnchoring();
        const session = this.scrollCorrectionSession;
        const wantedTurnId = String(options.wantedTurnId || this.getMarkerIdForElement(targetElement) || '').trim() || null;
        const nowBase = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const deadline = nowBase + Math.max(400, Number(options.durationMs) || 1800);
        let stableFrames = 0;
        this.suppressActiveUntil = deadline;

        const tick = () => {
            if (session !== this.scrollCorrectionSession || !this.scrollContainer) return;
            if (!targetElement?.isConnected) {
                this.scrollCorrectionRafId = null;
                this.suppressActiveUntil = 0;
                this.unlockScrollAnchoring();
                return;
            }
            const targetTop = this.getTargetScrollTop(targetElement);
            if (!Number.isFinite(targetTop)) {
                this.scrollCorrectionRafId = null;
                this.suppressActiveUntil = 0;
                this.unlockScrollAnchoring();
                return;
            }
            const currentTop = this.scrollContainer.scrollTop;
            const delta = targetTop - currentTop;
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            const decision = InitialJumpUtils.evaluateScrollCorrection({
                delta,
                stableFrames,
                now,
                deadline
            });
            if (decision.needsWrite) {
                this.scrollContainer.scrollTop = targetTop;
                stableFrames = 0;
            } else {
                stableFrames++;
            }

            if (wantedTurnId) {
                this.activeTurnId = wantedTurnId;
                this.pendingActiveId = null;
                this.updateActiveDotUI();
            }
            this.refreshMarkerScrollPositions();
            this.syncTimelineTrackToMain();
            this.updateVirtualRangeAndRender();

            if (decision.shouldContinue) {
                this.scrollCorrectionRafId = requestAnimationFrame(tick);
                return;
            }

            this.scrollCorrectionRafId = null;
            this.suppressActiveUntil = 0;
            this.unlockScrollAnchoring();
            this.scheduleScrollSync();
        };

        this.scrollCorrectionRafId = requestAnimationFrame(tick);
    }
    
    easeInOutQuad(t, b, c, d) {
        t /= d / 2;
        if (t < 1) return c / 2 * t * t + b;
        t--;
        return -c / 2 * (t * (t - 2) - 1) + b;
    }

    updateActiveDotUI() {
        this.markers.forEach(marker => {
            marker.dotElement?.classList.toggle('active', marker.id === this.activeTurnId);
        });
    }

    debounce(func, delay) {
        let timeout;
        return (...args) => {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), delay);
        };
    }

    // Read numeric CSS var from the timeline bar element
    getCSSVarNumber(el, name, fallback) {
        const v = getComputedStyle(el).getPropertyValue(name).trim();
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : fallback;
    }

    // Normalize whitespace and trim; remove leading SR-only prefixes like "You said:" / "你说："; no manual ellipsis
    normalizeText(text) {
        try {
            let s = String(text || '').replace(/\s+/g, ' ').trim();
            // Strip only if it appears at the very start
            s = s.replace(/^\s*(you\s*said\s*[:：]?\s*)/i, '');
            s = s.replace(/^\s*((你说|您说|你說|您說)\s*[:：]?\s*)/, '');
            return s;
        } catch {
            return '';
        }
    }

    // Trigger the MAIN-world bridge script (fiber-bridge-chatgpt.js) to read React
    // fiber data for virtualized elements. Data flows back via CustomEvent.detail
    // into summaryCache — zero DOM modifications, zero traces on the page.
    extractFiberTexts() {
        try {
            let received = false;
            const handler = (e) => {
                received = true;
                const data = e.detail;
                if (!data || typeof data !== 'object') return;
                for (const id of Object.keys(data)) {
                    const text = this.normalizeText(data[id] || '');
                    if (text) this.summaryCache.set(id, text);
                }
            };
            document.addEventListener('timeline-fiber-result', handler, { once: true });
            document.dispatchEvent(new CustomEvent('timeline-extract-fiber'));
            // DOM events are synchronous — if bridge responded, handler already ran.
            // If not (bridge not loaded yet), clean up the orphaned listener.
            if (!received) {
                document.removeEventListener('timeline-fiber-result', handler);
            }
        } catch {}
    }

    // Two-tier summary resolution: DOM text → summaryCache (populated by fiber bridge)
    resolveSummary(el, id = getChatGPTTurnId(el)) {
        // Priority 1: DOM text (most reliable when element is not virtualized)
        const domText = this.normalizeText(el.textContent || '');
        if (domText) { this.summaryCache.set(id, domText); return domText; }
        // Priority 2: cached value (filled by fiber bridge or previous DOM reads)
        return this.summaryCache.get(id) || '';
    }

    getTrackPadding() {
        if (!this.ui.timelineBar) return 12;
        return this.getCSSVarNumber(this.ui.timelineBar, '--timeline-track-padding', 12);
    }

    getMinGap() {
        if (!this.ui.timelineBar) return 12;
        return this.getCSSVarNumber(this.ui.timelineBar, '--timeline-min-gap', 12);
    }

    // Enforce a minimum pixel gap between positions while staying within bounds
    applyMinGap(positions, minTop, maxTop, gap) {
        const n = positions.length;
        if (n === 0) return positions;
        const out = positions.slice();
        // Clamp first and forward pass (monotonic increasing)
        out[0] = Math.max(minTop, Math.min(positions[0], maxTop));
        for (let i = 1; i < n; i++) {
            const minAllowed = out[i - 1] + gap;
            out[i] = Math.max(positions[i], minAllowed);
        }
        // If last exceeds max, backward pass
        if (out[n - 1] > maxTop) {
            out[n - 1] = maxTop;
            for (let i = n - 2; i >= 0; i--) {
                const maxAllowed = out[i + 1] - gap;
                out[i] = Math.min(out[i], maxAllowed);
            }
            // Ensure first still within min
            if (out[0] < minTop) {
                out[0] = minTop;
                for (let i = 1; i < n; i++) {
                    const minAllowed = out[i - 1] + gap;
                    out[i] = Math.max(out[i], minAllowed);
                }
            }
        }
        // Final clamp
        for (let i = 0; i < n; i++) {
            if (out[i] < minTop) out[i] = minTop;
            if (out[i] > maxTop) out[i] = maxTop;
        }
        return out;
    }

    // (Removed) Idle min-gap reapply; ChatGPT keeps min-gap solely in updateTimelineGeometry

    showTooltipForDot(dot) {
        if (!this.ui.tooltip) return;
        try { if (this.tooltipHideTimer) { clearTimeout(this.tooltipHideTimer); this.tooltipHideTimer = null; } } catch {}
        // T0: compute + write geometry while hidden
        const tip = this.ui.tooltip;
        tip.classList.remove('visible');
        let fullText = (dot.getAttribute('aria-label') || '').trim();
        try {
            const id = dot.dataset.targetTurnId;
            if (id && this.starred.has(id)) {
                fullText = `★ ${fullText}`;
            }
        } catch {}
        const p = this.computePlacementInfo(dot);
        const layout = this.truncateToThreeLines(fullText, p.width, true);
        tip.textContent = layout.text;
        this.placeTooltipAt(dot, p.placement, p.width, layout.height);
        tip.setAttribute('aria-hidden', 'false');
        // T1: next frame add visible for non-geometric animation only
        if (this.showRafId !== null) {
            try { cancelAnimationFrame(this.showRafId); } catch {}
            this.showRafId = null;
        }
        this.showRafId = requestAnimationFrame(() => {
            this.showRafId = null;
            tip.classList.add('visible');
        });
    }

    hideTooltip(immediate = false) {
        if (!this.ui.tooltip) return;
        if (this.showRafId !== null) {
            try { cancelAnimationFrame(this.showRafId); } catch {}
            this.showRafId = null;
        }
        const doHide = () => {
            this.ui.tooltip.classList.remove('visible');
            this.ui.tooltip.setAttribute('aria-hidden', 'true');
            this.tooltipHideTimer = null;
        };
        if (immediate) return doHide();
        try { if (this.tooltipHideTimer) { clearTimeout(this.tooltipHideTimer); } } catch {}
        this.tooltipHideTimer = setTimeout(doHide, this.tooltipHideDelay);
    }

    placeTooltipAt(dot, placement, width, height) {
        if (!this.ui.tooltip) return;
        const tip = this.ui.tooltip;
        const dotRect = dot.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const arrowOut = this.getCSSVarNumber(tip, '--timeline-tooltip-arrow-outside', 6);
        const baseGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-visual', 12);
        const boxGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-box', 8);
        const gap = baseGap + Math.max(0, arrowOut) + Math.max(0, boxGap);
        const viewportPad = 8;

        let left;
        if (placement === 'left') {
            left = Math.round(dotRect.left - gap - width);
            if (left < viewportPad) {
                // Clamp within viewport: switch to right if impossible
                const altLeft = Math.round(dotRect.right + gap);
                if (altLeft + width <= vw - viewportPad) {
                    placement = 'right';
                    left = altLeft;
                } else {
                    // shrink width to fit
                    const fitWidth = Math.max(120, vw - viewportPad - altLeft);
                    left = altLeft;
                    width = fitWidth;
                }
            }
        } else {
            left = Math.round(dotRect.right + gap);
            if (left + width > vw - viewportPad) {
                const altLeft = Math.round(dotRect.left - gap - width);
                if (altLeft >= viewportPad) {
                    placement = 'left';
                    left = altLeft;
                } else {
                    const fitWidth = Math.max(120, vw - viewportPad - left);
                    width = fitWidth;
                }
            }
        }

        let top = Math.round(dotRect.top + dotRect.height / 2 - height / 2);
        top = Math.max(viewportPad, Math.min(vh - height - viewportPad, top));
        tip.style.width = `${Math.floor(width)}px`;
        tip.style.height = `${Math.floor(height)}px`;
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
        tip.setAttribute('data-placement', placement);
    }

    // Refresh the currently visible tooltip for a given dot in place (no hide/show flicker)
    refreshTooltipForDot(dot) {
        if (!this.ui?.tooltip || !dot) return;
        const tip = this.ui.tooltip;
        // Only update when tooltip is currently visible
        const isVisible = tip.classList.contains('visible');
        if (!isVisible) return;

        let fullText = (dot.getAttribute('aria-label') || '').trim();
        try {
            const id = dot.dataset.targetTurnId;
            if (id && this.starred.has(id)) fullText = `★ ${fullText}`;
        } catch {}
        const p = this.computePlacementInfo(dot);
        const layout = this.truncateToThreeLines(fullText, p.width, true);
        tip.textContent = layout.text;
        this.placeTooltipAt(dot, p.placement, p.width, layout.height);
    }

    // --- Long-canvas geometry and virtualization (Linked mode) ---
    updateTimelineGeometry() {
        if (!this.ui.timelineBar || !this.ui.trackContent) return;
        const H = this.ui.timelineBar.clientHeight || 0;
        const pad = this.getTrackPadding();
        const minGap = this.getMinGap();
        const N = this.markers.length;
        const markerRatios = this.markers.map(marker => marker.baseN ?? marker.n ?? 0);
        const desired = InitialJumpUtils.calculateTimelineContentHeight({
            viewportHeight: H,
            padding: pad,
            minGap,
            markerRatios
        });
        this.contentHeight = Math.ceil(desired);
        this.scale = (H > 0) ? (this.contentHeight / H) : 1;
        try { this.ui.trackContent.style.height = `${this.contentHeight}px`; } catch {}

        // Precompute desired Y from normalized baseN and enforce min-gap
        const usableC = Math.max(1, this.contentHeight - 2 * pad);
        const desiredY = this.markers.map(m => pad + Math.max(0, Math.min(1, (m.baseN ?? m.n ?? 0))) * usableC);
        const adjusted = this.applyMinGap(desiredY, pad, pad + usableC, minGap);
        this.yPositions = adjusted;
        // Update normalized n for CSS positioning
        for (let i = 0; i < N; i++) {
            const top = adjusted[i];
            const n = (top - pad) / usableC;
            this.markers[i].n = Math.max(0, Math.min(1, n));
            if (this.markers[i].dotElement && !this.usePixelTop) {
                try { this.markers[i].dotElement.style.setProperty('--n', String(this.markers[i].n)); } catch {}
            }
        }
        if (this._cssVarTopSupported === null) {
            this._cssVarTopSupported = this.detectCssVarTopSupport(pad, usableC);
            this.usePixelTop = !this._cssVarTopSupported;
        }
        this.updateSlider();
        // First-time nudge: if content is scrollable, briefly reveal slider
        const barH = this.ui.timelineBar?.clientHeight || 0;
        if (this.contentHeight > barH + 1) {
            this.sliderAlwaysVisible = true;
            this.showSlider();
        } else {
            this.sliderAlwaysVisible = false;
        }
    }

    detectCssVarTopSupport(pad, usableC) {
        try {
            if (!this.ui.trackContent) return false;
            const test = document.createElement('button');
            test.className = 'timeline-dot';
            test.style.visibility = 'hidden';
            test.style.pointerEvents = 'none';
            test.setAttribute('aria-hidden', 'true');
            const expected = pad + 0.5 * usableC;
            test.style.setProperty('--n', '0.5');
            this.ui.trackContent.appendChild(test);
            const cs = getComputedStyle(test);
            const topStr = cs.top || '';
            const px = parseFloat(topStr);
            test.remove();
            if (!Number.isFinite(px)) return false;
            return Math.abs(px - expected) <= 2;
        } catch {
            return false;
        }
    }

    syncTimelineTrackToMain() {
        if (this.sliderDragging) return; // do not override when user drags slider
        if (!this.ui.track || !this.scrollContainer || !this.contentHeight) return;
        const scrollTop = this.scrollContainer.scrollTop;
        const ref = this.getActiveReferenceY(scrollTop);
        const pairs = this.getMountedMarkerPairs();
        if (!pairs.length) return;
        const livePositions = pairs.map(pair => pair.position);
        const visualRatios = pairs.map(pair => pair.ratio);
        const r = InitialJumpUtils.mapLiveReferenceToVisualRatio({
            livePositions,
            visualRatios,
            referenceY: ref
        });
        const maxScroll = Math.max(0, this.contentHeight - (this.ui.track.clientHeight || 0));
        const target = Math.round(r * maxScroll);
        if (Math.abs((this.ui.track.scrollTop || 0) - target) > 1) {
            this.ui.track.scrollTop = target;
        }
    }

    updateVirtualRangeAndRender() {
        const localVersion = this.markersVersion;
        if (!this.ui.track || !this.ui.trackContent || this.markers.length === 0) return;
        const st = this.ui.track.scrollTop || 0;
        const vh = this.ui.track.clientHeight || 0;
        const buffer = Math.max(100, vh);
        const minY = st - buffer;
        const maxY = st + vh + buffer;
        const start = this.lowerBound(this.yPositions, minY);
        const end = Math.max(start - 1, this.upperBound(this.yPositions, maxY));

        let prevStart = this.visibleRange.start;
        let prevEnd = this.visibleRange.end;
        const len = this.markers.length;
        // Clamp previous indices into current bounds to avoid undefined access
        if (len > 0) {
            prevStart = Math.max(0, Math.min(prevStart, len - 1));
            prevEnd = Math.max(-1, Math.min(prevEnd, len - 1));
        }
        if (prevEnd >= prevStart) {
            for (let i = prevStart; i < Math.min(start, prevEnd + 1); i++) {
                const m = this.markers[i];
                if (m && m.dotElement) { try { m.dotElement.remove(); } catch {} m.dotElement = null; }
            }
            for (let i = Math.max(end + 1, prevStart); i <= prevEnd; i++) {
                const m = this.markers[i];
                if (m && m.dotElement) { try { m.dotElement.remove(); } catch {} m.dotElement = null; }
            }
        } else {
            (this.ui.trackContent || this.ui.timelineBar).querySelectorAll('.timeline-dot').forEach(n => n.remove());
            this.markers.forEach(m => { m.dotElement = null; });
        }

        const frag = document.createDocumentFragment();
        for (let i = start; i <= end; i++) {
            const marker = this.markers[i];
            if (!marker) continue;
            if (!marker.dotElement) {
                const dot = document.createElement('button');
                dot.className = 'timeline-dot';
                dot.dataset.targetTurnId = marker.id;
                dot.setAttribute('aria-label', marker.summary);
                dot.setAttribute('tabindex', '0');
                dot.setAttribute('type', 'button');
                try { dot.setAttribute('aria-describedby', 'chatgpt-timeline-tooltip'); } catch {}
                try { dot.style.setProperty('--n', String(marker.n || 0)); } catch {}
                if (this.usePixelTop) {
                    dot.style.top = `${Math.round(this.yPositions[i])}px`;
                }
                // Apply active state immediately if this is the active marker
                try { dot.classList.toggle('active', marker.id === this.activeTurnId); } catch {}
                // Apply starred state and aria
                try {
                    dot.classList.toggle('starred', !!marker.starred);
                    dot.setAttribute('aria-pressed', marker.starred ? 'true' : 'false');
                } catch {}
                marker.dotElement = dot;
                frag.appendChild(dot);
            } else {
                try { marker.dotElement.style.setProperty('--n', String(marker.n || 0)); } catch {}
                if (this.usePixelTop) {
                    marker.dotElement.style.top = `${Math.round(this.yPositions[i])}px`;
                }
                try {
                    marker.dotElement.classList.toggle('starred', !!marker.starred);
                    marker.dotElement.setAttribute('aria-pressed', marker.starred ? 'true' : 'false');
                } catch {}
            }
        }
        if (localVersion !== this.markersVersion) return; // stale pass, abort
        if (frag.childNodes.length) this.ui.trackContent.appendChild(frag);
        this.visibleRange = { start, end };
        // keep slider in sync with timeline scroll
        this.updateSlider();
    }

    lowerBound(arr, x) {
        let lo = 0, hi = arr.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (arr[mid] < x) lo = mid + 1; else hi = mid;
        }
        return lo;
    }

    upperBound(arr, x) {
        let lo = 0, hi = arr.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (arr[mid] <= x) lo = mid + 1; else hi = mid;
        }
        return lo - 1;
    }

    // --- Left slider helpers ---
    updateSlider() {
        if (!this.ui.slider || !this.ui.sliderHandle) return;
        if (!this.contentHeight || !this.ui.timelineBar || !this.ui.track) return;
        const barRect = this.ui.timelineBar.getBoundingClientRect();
        const barH = barRect.height || 0;
        const pad = this.getTrackPadding();
        const innerH = Math.max(0, barH - 2 * pad);
        if (this.contentHeight <= barH + 1 || innerH <= 0) {
            this.sliderAlwaysVisible = false;
            try {
                this.ui.slider.classList.remove('visible');
                this.ui.slider.style.opacity = '';
            } catch {}
            return;
        }
        this.sliderAlwaysVisible = true;
        // External slider geometry (short rail centered on inner area)
        const railLen = Math.max(120, Math.min(240, Math.floor(barH * 0.45)));
        const railTop = Math.round(barRect.top + pad + (innerH - railLen) / 2);
        const railLeftGap = 8; // px gap from bar's left edge
        const sliderWidth = 12; // matches CSS
        const left = Math.round(barRect.left - railLeftGap - sliderWidth);
        this.ui.slider.style.left = `${left}px`;
        this.ui.slider.style.top = `${railTop}px`;
        this.ui.slider.style.height = `${railLen}px`;

        const handleH = 22; // fixed concise handle
        const maxTop = Math.max(0, railLen - handleH);
        const range = Math.max(1, this.contentHeight - barH);
        const st = this.ui.track.scrollTop || 0;
        const r = Math.max(0, Math.min(1, st / range));
        const top = Math.round(r * maxTop);
        this.ui.sliderHandle.style.height = `${handleH}px`;
        this.ui.sliderHandle.style.top = `${top}px`;
        try {
            this.ui.slider.classList.add('visible');
            this.ui.slider.style.opacity = '';
        } catch {}
    }

    showSlider() {
        if (!this.ui.slider) return;
        this.ui.slider.classList.add('visible');
        if (this.sliderFadeTimer) { try { clearTimeout(this.sliderFadeTimer); } catch {} this.sliderFadeTimer = null; }
        this.updateSlider();
    }

    hideSliderDeferred() {
        if (this.sliderDragging || this.sliderAlwaysVisible) return;
        if (this.sliderFadeTimer) { try { clearTimeout(this.sliderFadeTimer); } catch {} }
        this.sliderFadeTimer = setTimeout(() => {
            this.sliderFadeTimer = null;
            try { this.ui.slider?.classList.remove('visible'); } catch {}
        }, this.sliderFadeDelay);
    }

    handleSliderDrag(e) {
        if (!this.sliderDragging || !this.ui.timelineBar || !this.ui.track) return;
        const barRect = this.ui.timelineBar.getBoundingClientRect();
        const barH = barRect.height || 0;
        const railLen = parseFloat(this.ui.slider.style.height || '0') || Math.max(120, Math.min(240, Math.floor(barH * 0.45)));
        const handleH = this.ui.sliderHandle.getBoundingClientRect().height || 22;
        const maxTop = Math.max(0, railLen - handleH);
        const delta = e.clientY - this.sliderStartClientY;
        let top = Math.max(0, Math.min(maxTop, (this.sliderStartTop + delta) - (parseFloat(this.ui.slider.style.top) || 0)));
        const r = (maxTop > 0) ? (top / maxTop) : 0;
        const range = Math.max(1, this.contentHeight - barH);
        this.ui.track.scrollTop = Math.round(r * range);
        this.updateVirtualRangeAndRender();
        this.showSlider();
        this.updateSlider();
    }

    endSliderDrag(e) {
        this.sliderDragging = false;
        try { window.removeEventListener('pointermove', this.onSliderMove); } catch {}
        this.onSliderMove = null;
        this.onSliderUp = null;
        this.hideSliderDeferred();
    }

    computePlacementInfo(dot) {
        const tip = this.ui.tooltip || document.body;
        const dotRect = dot.getBoundingClientRect();
        const vw = window.innerWidth;
        const arrowOut = this.getCSSVarNumber(tip, '--timeline-tooltip-arrow-outside', 6);
        const baseGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-visual', 12);
        const boxGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-box', 8);
        const gap = baseGap + Math.max(0, arrowOut) + Math.max(0, boxGap);
        const viewportPad = 8;
        const maxW = this.getCSSVarNumber(tip, '--timeline-tooltip-max', 288);
        const minW = 160;
        const leftAvail = Math.max(0, dotRect.left - gap - viewportPad);
        const rightAvail = Math.max(0, vw - dotRect.right - gap - viewportPad);
        let placement = (rightAvail > leftAvail) ? 'right' : 'left';
        let avail = placement === 'right' ? rightAvail : leftAvail;
        // choose width tier for determinism
        const tiers = [280, 240, 200, 160];
        const hardMax = Math.max(minW, Math.min(maxW, Math.floor(avail)));
        let width = tiers.find(t => t <= hardMax) || Math.max(minW, Math.min(hardMax, 160));
        // if no tier fits (very tight), try switching side
        if (width < minW && placement === 'left' && rightAvail > leftAvail) {
            placement = 'right';
            avail = rightAvail;
            const hardMax2 = Math.max(minW, Math.min(maxW, Math.floor(avail)));
            width = tiers.find(t => t <= hardMax2) || Math.max(120, Math.min(hardMax2, minW));
        } else if (width < minW && placement === 'right' && leftAvail >= rightAvail) {
            placement = 'left';
            avail = leftAvail;
            const hardMax2 = Math.max(minW, Math.min(maxW, Math.floor(avail)));
            width = tiers.find(t => t <= hardMax2) || Math.max(120, Math.min(hardMax2, minW));
        }
        width = Math.max(120, Math.min(width, maxW));
        return { placement, width };
    }

    truncateToThreeLines(text, targetWidth, wantLayout = false) {
        try {
            if (!this.measureEl || !this.ui.tooltip) return wantLayout ? { text, height: 0 } : text;
            const tip = this.ui.tooltip;
            const lineH = this.getCSSVarNumber(tip, '--timeline-tooltip-lh', 18);
            const padY = this.getCSSVarNumber(tip, '--timeline-tooltip-pad-y', 10);
            const borderW = this.getCSSVarNumber(tip, '--timeline-tooltip-border-w', 1);
            const maxH = Math.round(3 * lineH + 2 * padY + 2 * borderW);
            const ell = '…';
            const el = this.measureEl;
            el.style.width = `${Math.max(0, Math.floor(targetWidth))}px`;

            // fast path: full text fits within 3 lines
            el.textContent = String(text || '').replace(/\s+/g, ' ').trim();
            let h = el.offsetHeight;
            if (h <= maxH) {
                return wantLayout ? { text: el.textContent, height: h } : el.textContent;
            }

            // binary search longest prefix that fits
            const raw = el.textContent;
            let lo = 0, hi = raw.length, ans = 0;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                el.textContent = raw.slice(0, mid).trimEnd() + ell;
                h = el.offsetHeight;
                if (h <= maxH) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
            }
            const out = (ans >= raw.length) ? raw : (raw.slice(0, ans).trimEnd() + ell);
            el.textContent = out;
            h = el.offsetHeight;
            return wantLayout ? { text: out, height: Math.min(h, maxH) } : out;
        } catch {
            return wantLayout ? { text, height: 0 } : text;
        }
    }

    scheduleScrollSync() {
        if (this.scrollRafId !== null) return;
        this.scrollRafId = requestAnimationFrame(() => {
            this.scrollRafId = null;
            // Sync long-canvas scroll and virtualized dots before computing active
            this.syncTimelineTrackToMain();
            this.updateVirtualRangeAndRender();
            this.computeActiveByScroll();
            this.updateSlider();
        });
    }

    computeActiveByScroll() {
        if (!this.scrollContainer || this.markers.length === 0) return;
        const nowCheck = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowCheck < (this.suppressActiveUntil || 0)) return;
        const scrollTop = this.scrollContainer.scrollTop;
        const ref = this.getActiveReferenceY(scrollTop);
        if (this.activeTargetHoldId && this.activeTurnId === this.activeTargetHoldId &&
            nowCheck < (this.activeTargetHoldUntil || 0)) {
            const held = this.markerMap.get(this.activeTargetHoldId);
            if (held?.element?.isConnected) {
                const rootRect = this.scrollContainer.getBoundingClientRect();
                const targetRect = held.element.getBoundingClientRect();
                if (targetRect.bottom > rootRect.top && targetRect.top < rootRect.bottom) return;
            }
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
        }
        const maxScroll = Math.max(0, this.scrollContainer.scrollHeight - this.scrollContainer.clientHeight);
        const atBottom = maxScroll > 2 && scrollTop >= maxScroll - 2;
        let activeId;
        if (atBottom) {
            // The last prompt may be below the focus line because scrollTop is
            // clamped at the bottom. Without this, the highlight falls back to
            // the second-to-last marker right after jumping to the last one.
            activeId = this.markers[this.markers.length - 1].id;
        } else {
            const pairs = this.getMountedMarkerPairs();
            if (!pairs.length) return;
            const positions = pairs.map(pair => pair.position);
            const activeIndex = InitialJumpUtils.selectActiveIndex({
                positions,
                referenceY: ref
            });
            activeId = pairs[activeIndex]?.marker.id || this.activeTurnId;
        }
        if (this.activeTurnId !== activeId) {
            const now = nowCheck;
            const since = now - this.lastActiveChangeTime;
            if (since < this.minActiveChangeInterval) {
                // Coalesce rapid changes during fast scrolling/layout shifts
                this.pendingActiveId = activeId;
                if (!this.activeChangeTimer) {
                    const delay = Math.max(this.minActiveChangeInterval - since, 0);
                    this.activeChangeTimer = setTimeout(() => {
                        this.activeChangeTimer = null;
                        if (this.pendingActiveId && this.pendingActiveId !== this.activeTurnId) {
                            this.activeTurnId = this.pendingActiveId;
                            this.updateActiveDotUI();
                            this.lastActiveChangeTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                        }
                        this.pendingActiveId = null;
                    }, delay);
                }
            } else {
                this.activeTurnId = activeId;
                this.updateActiveDotUI();
                this.lastActiveChangeTime = now;
            }
        }
    }

    waitForElement(selector) {
        return new Promise((resolve) => {
            const element = document.querySelector(selector);
            if (element) return resolve(element);
            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
                if (el) {
                    try { observer.disconnect(); } catch {}
                    resolve(el);
                }
            });
            try { observer.observe(document.body, { childList: true, subtree: true }); } catch {}
            // Guard against long-lived observers on wrong pages
            setTimeout(() => { try { observer.disconnect(); } catch {} resolve(null); }, 5000);
        });
    }

    findUserTurnElement(targetId) {
        const id = String(targetId || '').trim();
        if (!id) return null;
        for (const marker of this.markers) {
            if (marker.id === id && marker.element?.isConnected) return marker.element;
        }
        const scope = this.conversationContainer || document;
        for (const el of getChatGPTUserTurnElements(scope)) {
            if (getChatGPTTurnId(el) === id) return el;
        }
        try {
            const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/"/g, '\\"');
            const legacy = scope.querySelector(`[data-turn-id="${escaped}"]`);
            if (legacy) return legacy;
        } catch {}
        return null;
    }

    getMarkerIdForElement(element) {
        if (!element) return null;
        const marker = this.markers.find(m =>
            m.element === element || m.element?.contains?.(element) || element.contains?.(m.element));
        if (marker) return marker.id;
        return getChatGPTTurnId(element) || null;
    }

    destroy() {
        try { this.mutationObserver?.disconnect(); } catch {}
        try { this.resizeObserver?.disconnect(); } catch {}
        try { this.intersectionObserver?.disconnect(); } catch {}
        this.visibleUserTurns.clear();
        if (this.ui.timelineBar && this.onTimelineBarClick) {
            try { this.ui.timelineBar.removeEventListener('click', this.onTimelineBarClick); } catch {}
        }
        try { window.removeEventListener('storage', this.onStorage); } catch {}
        if (this.onThreadBridgeReady) {
            try { document.removeEventListener('timeline-thread-bridge-ready', this.onThreadBridgeReady); } catch {}
            this.onThreadBridgeReady = null;
        }
        if (this.onUserInterrupt) {
            for (const type of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) {
                try { window.removeEventListener(type, this.onUserInterrupt, true); } catch {}
            }
            this.onUserInterrupt = null;
        }
        try { this.ui.timelineBar?.removeEventListener('pointerdown', this.onPointerDown); } catch {}
        try { window.removeEventListener('pointermove', this.onPointerMove); } catch {}
        try { window.removeEventListener('pointerup', this.onPointerUp); } catch {}
        try { window.removeEventListener('pointercancel', this.onPointerCancel); } catch {}
        try { this.ui.timelineBar?.removeEventListener('pointerleave', this.onPointerLeave); } catch {}
        if (this.scrollContainer && this.onScroll) {
            try { this.scrollContainer.removeEventListener('scroll', this.onScroll); } catch {}
        }
        if (this.ui.timelineBar) {
            try { this.ui.timelineBar.removeEventListener('mouseover', this.onTimelineBarOver); } catch {}
            try { this.ui.timelineBar.removeEventListener('mouseout', this.onTimelineBarOut); } catch {}
            try { this.ui.timelineBar.removeEventListener('focusin', this.onTimelineBarFocusIn); } catch {}
            try { this.ui.timelineBar.removeEventListener('focusout', this.onTimelineBarFocusOut); } catch {}
            try { this.ui.timelineBar.removeEventListener('wheel', this.onTimelineWheel); } catch {}
            // Remove hover handlers with stable refs
            try { this.ui.timelineBar?.removeEventListener('pointerenter', this.onBarEnter); } catch {}
            try { this.ui.timelineBar?.removeEventListener('pointerleave', this.onBarLeave); } catch {}
            try { this.ui.slider?.removeEventListener('pointerenter', this.onSliderEnter); } catch {}
            try { this.ui.slider?.removeEventListener('pointerleave', this.onSliderLeave); } catch {}
            this.onBarEnter = this.onBarLeave = this.onSliderEnter = this.onSliderLeave = null;
        }
        try { this.ui.sliderHandle?.removeEventListener('pointerdown', this.onSliderDown); } catch {}
        try { window.removeEventListener('pointermove', this.onSliderMove); } catch {}
        if (this.onWindowResize) {
            try { window.removeEventListener('resize', this.onWindowResize); } catch {}
        }
        if (this.onVisualViewportResize && window.visualViewport) {
            try { window.visualViewport.removeEventListener('resize', this.onVisualViewportResize); } catch {}
            this.onVisualViewportResize = null;
        }
        if (this.scrollRafId !== null) {
            try { cancelAnimationFrame(this.scrollRafId); } catch {}
            this.scrollRafId = null;
        }
        this.cancelSmoothScroll();
        this.cancelScrollCorrection();
        this.cancelInitialJumpReadinessWatch();
        this.cancelVirtualJump();
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        if (this.scrollContainer && this.virtualAnchorLockCount > 0) {
            try {
                if (this.virtualAnchorRestore) {
                    this.scrollContainer.style.overflowAnchor = this.virtualAnchorRestore;
                } else {
                    this.scrollContainer.style.removeProperty('overflow-anchor');
                }
            } catch {}
        }
        this.virtualAnchorLockCount = 0;
        this.virtualAnchorRestore = null;
        if (this.threadRetryTimer) {
            try { clearTimeout(this.threadRetryTimer); } catch {}
            this.threadRetryTimer = null;
        }
        try { this.ui.timelineBar?.remove(); } catch {}
        try { this.ui.tooltip?.remove(); } catch {}
        try { this.measureEl?.remove(); } catch {}
        // Ensure external left slider is fully removed and not intercepting pointer events
        try {
            if (this.ui.slider) {
                try { this.ui.slider.style.pointerEvents = 'none'; } catch {}
                try { this.ui.slider.remove(); } catch {}
            }
            const straySlider = document.querySelector('.timeline-left-slider');
            if (straySlider) {
                try { straySlider.style.pointerEvents = 'none'; } catch {}
                try { straySlider.remove(); } catch {}
            }
        } catch {}
        this.ui.slider = null;
        this.ui.sliderHandle = null;
        this.ui = { timelineBar: null, tooltip: null };
        this.markers = [];
        this.mountedMarkers = [];
        this.markerMap.clear();
        this.fullThread = [];
        this.fullThreadSignature = '';
        this.summaryCache.clear();
        this.activeTurnId = null;
        this.scrollContainer = null;
        this.conversationContainer = null;
        this.initialJumpMetrics = null;
        this.pendingInitialJump = null;
        this.onTimelineBarClick = null;
        this.onTimelineBarOver = null;
        this.onTimelineBarOut = null;
        this.onTimelineBarFocusIn = null;
        this.onTimelineBarFocusOut = null;
        this.onScroll = null;
        this.onWindowResize = null;
        if (this.activeChangeTimer) {
            try { clearTimeout(this.activeChangeTimer); } catch {}
            this.activeChangeTimer = null;
        }
        if (this.tooltipHideTimer) {
            try { clearTimeout(this.tooltipHideTimer); } catch {}
            this.tooltipHideTimer = null;
        }
        
        if (this.sliderFadeTimer) { try { clearTimeout(this.sliderFadeTimer); } catch {} this.sliderFadeTimer = null; }
        this.pendingActiveId = null;
    }

    // --- Star/Highlight helpers ---
    extractConversationIdFromPath(pathname = location.pathname) {
        try {
            const segs = String(pathname || '').split('/').filter(Boolean);
            const i = segs.indexOf('c');
            if (i === -1) return null;
            const slug = segs[i + 1];
            if (slug && /^[A-Za-z0-9_-]+$/.test(slug)) return slug;
            return null;
        } catch { return null; }
    }

    loadStars() {
        this.starred.clear();
        const cid = this.conversationId;
        if (!cid) return;
        try {
            const raw = localStorage.getItem(`chatgptTimelineStars:${cid}`);
            if (!raw) return;
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) arr.forEach(id => this.starred.add(String(id)));
        } catch {}
    }

    saveStars() {
        const cid = this.conversationId;
        if (!cid) return;
        try { localStorage.setItem(`chatgptTimelineStars:${cid}`, JSON.stringify(Array.from(this.starred))); } catch {}
    }

    toggleStar(turnId) {
        const id = String(turnId || '');
        if (!id) return;
        if (this.starred.has(id)) this.starred.delete(id); else this.starred.add(id);
        this.saveStars();
        const m = this.markerMap.get(id);
        if (m) {
            m.starred = this.starred.has(id);
            if (m.dotElement) {
                try {
                    m.dotElement.classList.toggle('starred', m.starred);
                    m.dotElement.setAttribute('aria-pressed', m.starred ? 'true' : 'false');
                } catch {}
                // If tooltip is visible and anchored to this dot, update immediately
                try { this.refreshTooltipForDot(m.dotElement); } catch {}
            }
        }
    }

    cancelLongPress() {
        if (this.longPressTimer) { try { clearTimeout(this.longPressTimer); } catch {} this.longPressTimer = null; }
        if (this.pressTargetDot) { try { this.pressTargetDot.classList.remove('holding'); } catch {} }
        this.pressTargetDot = null;
        this.pressStartPos = null;
        this.longPressTriggered = false;
    }
}


// --- Entry Point and SPA Navigation Handler ---
let timelineManagerInstance = null;
let currentUrl = location.href;
let initTimerId = null;            // cancellable delayed init
let pageObserver = null;           // page-level MutationObserver (managed)
let routeCheckIntervalId = null;   // lightweight href polling fallback
let routeListenersAttached = false;
let timelineActive = true;         // global on/off
let providerEnabled = true;        // per-provider on/off (chatgpt)

// Accept both /c/<id> and nested routes like /g/.../c/<id>
function isConversationRoute(pathname = location.pathname) {
  // Split path into segments and ensure there's an independent "c" segment
  const segs = pathname.split('/').filter(Boolean);
  const i = segs.indexOf('c');
  if (i === -1) return false;           // no "c" segment → not a conversation route
  const slug = segs[i + 1];             // the segment right after "c" must exist
  // Lightweight validity check: allow letters/digits/_/-
  return typeof slug === 'string' && slug.length > 0 && /^[A-Za-z0-9_-]+$/.test(slug);
}

function attachRouteListenersOnce() {
    if (routeListenersAttached) return;
    routeListenersAttached = true;
    try { window.addEventListener('popstate', handleUrlChange); } catch {}
    try { window.addEventListener('hashchange', handleUrlChange); } catch {}
    // Lightweight polling fallback for pushState-driven SPA changes
    try {
        routeCheckIntervalId = setInterval(() => {
            if (location.href !== currentUrl) handleUrlChange();
        }, 800);
    } catch {}
}

function detachRouteListeners() {
    if (!routeListenersAttached) return;
    routeListenersAttached = false;
    try { window.removeEventListener('popstate', handleUrlChange); } catch {}
    try { window.removeEventListener('hashchange', handleUrlChange); } catch {}
    try { if (routeCheckIntervalId) { clearInterval(routeCheckIntervalId); routeCheckIntervalId = null; } } catch {}
}

function cleanupGlobalObservers() {
    try { pageObserver?.disconnect(); } catch {}
    pageObserver = null;
}

function initializeTimeline() {
    if (timelineManagerInstance) {
        try { timelineManagerInstance.destroy(); } catch {}
        timelineManagerInstance = null;
    }
    // Remove any leftover UI before creating a new instance
    try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
    try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
    try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
    timelineManagerInstance = new TimelineManager();
    timelineManagerInstance.init().catch(err => console.error("Timeline initialization failed:", err));
 }

function handleUrlChange() {
    if (location.href === currentUrl) return;
    currentUrl = location.href;

    // Cancel any pending init from previous route
    try { if (initTimerId) { clearTimeout(initTimerId); initTimerId = null; } } catch {}

    if (isConversationRoute() && (timelineActive && providerEnabled)) {
        // Delay slightly to allow DOM to settle; re-check path before init
        initTimerId = setTimeout(() => {
            initTimerId = null;
            if (isConversationRoute() && (timelineActive && providerEnabled)) initializeTimeline();
        }, 300);
    } else {
        if (timelineManagerInstance) {
            try { timelineManagerInstance.destroy(); } catch {}
            timelineManagerInstance = null;
        }
        try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
        try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
        try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
        cleanupGlobalObservers();
    }
}

function startWhenConversationReady() {
    if (!hasChatGPTConversationContent()) return false;
    if (isConversationRoute() && (timelineActive && providerEnabled)) { initializeTimeline(); }
    try { initialObserver.disconnect(); } catch {}
    // Create a single managed pageObserver
    pageObserver = new MutationObserver(handleUrlChange);
    try { pageObserver.observe(document.body, { childList: true, subtree: true }); } catch {}
    attachRouteListenersOnce();
    return true;
}
const initialObserver = new MutationObserver(startWhenConversationReady);
// ChatGPT may have finished mounting its conversation before this script runs.
// Check once immediately instead of relying solely on a future DOM mutation.
if (!startWhenConversationReady()) {
    try { initialObserver.observe(document.body, { childList: true, subtree: true }); } catch {}
}

// Read initial toggles (new keys only) and react to changes
try {
  if (chrome?.storage?.local) {
    chrome.storage.local.get({ timelineActive: true, timelineProviders: {} }, (res) => {
      try { timelineActive = !!res.timelineActive; } catch { timelineActive = true; }
      try {
        const map = res.timelineProviders || {};
        providerEnabled = (typeof map.chatgpt === 'boolean') ? map.chatgpt : true;
      } catch { providerEnabled = true; }

      const enabled = timelineActive && providerEnabled;
      if (!enabled) {
        if (timelineManagerInstance) { try { timelineManagerInstance.destroy(); } catch {} timelineManagerInstance = null; }
        try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
        try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
        try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
      } else {
        if (isConversationRoute() && hasChatGPTConversationContent()) {
          initializeTimeline();
        }
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes) return;
      let changed = false;
      if ('timelineActive' in changes) {
        timelineActive = !!changes.timelineActive.newValue;
        changed = true;
      }
      if ('timelineProviders' in changes) {
        try {
          const map = changes.timelineProviders.newValue || {};
          providerEnabled = (typeof map.chatgpt === 'boolean') ? map.chatgpt : true;
          changed = true;
        } catch {}
      }
      if (!changed) return;
      const enabled = timelineActive && providerEnabled;
      if (!enabled) {
        if (timelineManagerInstance) { try { timelineManagerInstance.destroy(); } catch {} timelineManagerInstance = null; }
        try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
        try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
        try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
      } else {
        if (isConversationRoute() && hasChatGPTConversationContent()) {
          initializeTimeline();
        }
      }
    });
  }
} catch {}
