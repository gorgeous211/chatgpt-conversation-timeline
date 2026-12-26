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
        this.themeObserver = null; // observe theme class changes to refresh geometry
        this.onTimelineBarClick = null;
        this.onScroll = null;
        this.onTimelineBarOver = null;
        this.onTimelineBarOut = null;
        this.onTimelineBarFocusIn = null;
        this.onTimelineBarFocusOut = null;
        this.onWindowResize = null;
        this.onTimelineWheel = null;
        this.scrollRafId = null;
        this.lastActiveChangeTime = 0;
        this.minActiveChangeInterval = 120; // ms
        this.pendingActiveId = null;
        this.activeChangeTimer = null;
        this.tooltipHideDelay = 100;
        this.tooltipHideTimer = null;
        this.measureEl = null; // DOM measurer for tooltip truncation
        this.truncateCache = new Map();
        this.showRafId = null;
        // Long-canvas scrollable track (Linked mode)
        this.ui.track = null;
        this.ui.trackContent = null;
        this.ui.customScrollbar = null;
        this.ui.customScrollbarThumb = null;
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
        this.onSliderCancel = null;
        this.onSliderRailDown = null;
        // Custom stable right-edge scrollbar & real-height cache
        this._scrollbarHiddenEl = null;
        this.scrollContainerResizeObserver = null;
        this.turnHeightObserver = null;
        this.observedTurnElements = new Set();
        this.measuredTurnHeights = new Map();
        this.markerByTurnElKey = new Map();
        this.cachedContentWidth = 0;
        this.topPadPx = 0;
        this.bottomPadPx = 140;
        this.hasMeasuredTopPad = false;
        this.hasMeasuredBottomPad = false;
        this.stablePrefixOffsets = [];
        this.stableTurnHeights = [];
        this.stableHeightTarget = 0;
        this.stableHeightDisplay = 0;
        this.stableHeightRafId = null;
        this.customScrollbarDragging = false;
        this.customScrollbarDragStartY = 0;
        this.customScrollbarDragStartThumbY = 0;
        this.customScrollbarDragP = 0;
        this.customScrollbarPendingP = null;
        this.customScrollbarDragRafId = null;
        this.customScrollbarCurrentP = 0;
        this.customScrollbarCurrentThumbY = 0;
        this.customScrollbarCurrentThumbH = 32;
        this.customScrollbarTrackH = 0;
        this.customScrollbarLastRect = { left: -1, top: -1, height: -1 };
        this.customScrollbarVisible = false;
        this.customScrollbarHovering = false;
        this.customScrollbarIdleTimer = null;
        this.customScrollbarIdleDelay = 1200;
        this.customScrollbarJumpOverrideP = null;
        this.onCustomScrollbarThumbDown = null;
        this.onCustomScrollbarRailDown = null;
        this.onCustomScrollbarMove = null;
        this.onCustomScrollbarUp = null;
        this.onCustomScrollbarCancel = null;
        this.onCustomScrollbarEnter = null;
        this.onCustomScrollbarLeave = null;
        this.onCustomScrollbarWheel = null;
        this.onWindowBlur = null;
        this.onPageHide = null;
        this.onVisibilityChange = null;
        this.markersVersion = 0;
        this.cachedHeaderOffset = null;
        this.cachedHeaderOffsetAt = 0;
        this.suppressHoverPointerOrigin = null;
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
        this._anchorLockedEl = null;
        this.virtualAnchorRestore = null;
        this.virtualAnchorHadInline = false;
        this.scrollBehaviorRestore = null;
        this.scrollBehaviorHadInline = false;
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
        this.syncCustomScrollbarBinding();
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
            tip.setAttribute('aria-hidden', 'true');
            try { tip.style.boxSizing = 'border-box'; } catch {}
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
                    boxSizing: cs.boxSizing || 'border-box',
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
                truncated: !!message.truncated,
                hasAttachment: !!message.hasAttachment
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
        if (!this.virtualJumpActive && this.measuredTurnHeights.size > 0) {
            const validKeys = new Set(items.map(item => item.key));
            for (const key of this.measuredTurnHeights.keys()) {
                if (!validKeys.has(key)) this.measuredTurnHeights.delete(key);
            }
        }
        for (const item of items) {
            if (item.text) this.summaryCache.set(item.key, item.text);
        }
        return true;
    }

    getEmptyPromptFallback(element = null, hasAttachment = false) {
        const isZh = /^zh/i.test(String(document.documentElement?.lang || navigator?.language || ''));
        const hasMedia = hasAttachment || Boolean(element?.querySelector?.('img, video, audio, [data-testid*="attachment"], [data-testid*="file"]'));
        if (hasMedia) return isZh ? '（图片/附件）' : '(Image/Attachment)';
        return '';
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
            const rawSummary = this.resolveSummary(el, id || `timeline-turn:${index}`);
            return {
                id,
                element: el,
                summary: rawSummary || this.getEmptyPromptFallback(el, false),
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
            else summary = this.getEmptyPromptFallback(element, !!item.hasAttachment);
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
            const rawSummary = this.resolveSummary(info.el, id);
            specs.push({
                id,
                element: info.el,
                summary: rawSummary || this.getEmptyPromptFallback(info.el, false),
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
        if (!this._checkingContainers) {
            this._checkingContainers = true;
            try {
                const prevContainer = this.conversationContainer;
                this.ensureContainersUpToDate();
                if (this.conversationContainer !== prevContainer) return;
            } catch {} finally {
                this._checkingContainers = false;
            }
        }
        if (!this.virtualJumpActive) {
            this.refreshThreadSnapshot(!this.threadSnapshotLoaded);
        }
        const userTurnElements = getChatGPTUserTurnElements(this.conversationContainer);
        const turnElements = Array.from(userTurnElements);
        const hasFullThread = this.fullThread.length > 0;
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

        const specs = hasFullThread
            ? this.buildFullThreadMarkerSpecs(turnElements)
            : this.buildDomMarkerSpecs(turnElements);
        // Preserve existing marker dot elements by ID to avoid destroying hover,
        // keyboard focus, active ring transitions, and long-press gestures on
        // every streaming mutation or virtual-scroll update.
        const previousMarkerMap = this.markerMap;
        const nextMarkerMap = new Map();
        const usedIds = new Set();
        const keptDots = new Set();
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
            const prev = previousMarkerMap.get(id);
            const reusableDot = prev?.dotElement?.isConnected ? prev.dotElement : null;
            if (reusableDot) {
                keptDots.add(reusableDot);
                const nextLabel = spec.summary || '';
                if (reusableDot.getAttribute('aria-label') !== nextLabel) {
                    reusableDot.setAttribute('aria-label', nextLabel);
                }
            }
            const reuseAnchor = prev?.element === spec.element && prev?.anchorElement?.isConnected && prev?.anchorHasText;
            const m = {
                id,
                index,
                element: spec.element || null,
                anchorElement: reuseAnchor ? prev.anchorElement : null,
                anchorHasText: reuseAnchor ? true : false,
                summary: spec.summary || '',
                n,
                baseN: n,
                messageIds: spec.messageIds || [],
                navigationKeys: spec.navigationKeys || [],
                virtual: !spec.element,
                dotElement: reusableDot,
                starred: false,
            };
            try { m.starred = this.starred.has(m.id); } catch {}
            nextMarkerMap.set(m.id, m);
            return m;
        });
        this.markerMap = nextMarkerMap;
        const turnElKeyMap = new Map();
        for (const m of this.markers) {
            if (m.id) turnElKeyMap.set(m.id, m);
            for (const mid of m.messageIds || []) {
                if (mid && !turnElKeyMap.has(mid)) turnElKeyMap.set(mid, m);
                if (mid && !turnElKeyMap.has(`message:${mid}`)) turnElKeyMap.set(`message:${mid}`, m);
            }
            for (const nk of m.navigationKeys || []) {
                if (nk && !turnElKeyMap.has(nk)) turnElKeyMap.set(nk, m);
                if (nk && !turnElKeyMap.has(`turn:${nk}:user`)) turnElKeyMap.set(`turn:${nk}:user`, m);
            }
        }
        this.markerByTurnElKey = turnElKeyMap;
        // Remove only dots that no longer belong to any marker.
        const trackHost = this.ui.trackContent || this.ui.timelineBar;
        trackHost.querySelectorAll('.timeline-dot').forEach(dot => {
            if (!keptDots.has(dot)) {
                try { dot.remove(); } catch {}
            }
        });
        // Reset visible window so virtual renderer reconciles cleanly against kept dots
        this.visibleRange = { start: 0, end: -1 };
        // Bump version after markers are rebuilt to invalidate concurrent passes
        this.markersVersion++;
        // Scroll-sync runs every animation frame. Keep the live DOM subset small
        // instead of rescanning every transcript node on every scroll frame.
        this.mountedMarkers = this.markers.filter(marker => marker.element?.isConnected);
        this.observeMountedTurnHeights();
        this.rebuildStableHeightModel();

        // Compute geometry and virtualize render
        this.updateTimelineGeometry();
        if (!this.activeTurnId || !this.markerMap.has(this.activeTurnId)) {
            this.activeTurnId = this.markers[this.markers.length - 1]?.id || null;
        }
        this.syncTimelineTrackToMain();
        this.updateVirtualRangeAndRender();
        this.updateCustomScrollbar();
        // Ensure active class is applied after dots are reconciled
        this.updateActiveDotUI();
        // Refresh visible tooltip in case summary hydrated after bridge loaded
        try {
            if (this.ui.tooltip?.classList.contains('visible')) {
                const currentDot = this.ui.timelineBar.querySelector('.timeline-dot:hover, .timeline-dot:focus');
                if (currentDot) this.refreshTooltipForDot(currentDot);
            }
        } catch {}
        this.scheduleScrollSync();
        this.perfEnd('recalc');
    }
    
    setupObservers() {
        this.mutationObserver = new MutationObserver(() => {
            if (this.virtualJumpActive) {
                this.pendingJumpRecalc = true;
                return;
            }
            if (!this.conversationContainer?.isConnected) {
                try { this.ensureContainersUpToDate(); } catch {}
            }
            this.debouncedRecalculateAndRender();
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

        // Observe theme toggles (class/data-theme/data-color-mode) to refresh geometry
        this.attachThemeObserver();
    }

    attachThemeObserver() {
        try {
            if (!this.themeObserver) {
                this.themeObserver = new MutationObserver(() => {
                    this.truncateCache.clear();
                    this.cachedHeaderOffset = null;
                    this.updateTimelineGeometry();
                    this.syncTimelineTrackToMain();
                    this.updateVirtualRangeAndRender();
                    this.updateCustomScrollbar();
                });
            }
            this.themeObserver.disconnect();
            const attrs = ['class', 'data-theme', 'data-color-mode', 'data-color-scheme'];
            this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: attrs });
            if (document.body) {
                this.themeObserver.observe(document.body, { attributes: true, attributeFilter: attrs });
            }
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
        const nextScroller = getChatGPTThreadScroller(newConv) || this.getScrollableAncestor(newConv);
        const scrollerChanged = nextScroller !== this.scrollContainer;
        // Detach old listeners
        if (this.scrollContainer && this.onScroll) {
            try { this.scrollContainer.removeEventListener('scroll', this.onScroll); } catch {}
        }
        try { this.mutationObserver?.disconnect(); } catch {}
        if (scrollerChanged) {
            this.endCustomScrollbarDrag();
            this.cancelVirtualJump();
            this.unlockVirtualAnchoring(true);
            this.releaseNativeScrollbarHide();
            try { this.scrollContainerResizeObserver?.disconnect(); } catch {}
            try { this.turnHeightObserver?.disconnect(); } catch {}
            this.observedTurnElements.clear();
            this.cachedContentWidth = 0;
        }

        this.conversationContainer = newConv;
        this.cachedHeaderOffset = null;

        this.scrollContainer = nextScroller;
        if (scrollerChanged) {
            this.syncCustomScrollbarBinding();
        }
        // Reattach scroll listener
        this.onScroll = () => {
            this.scheduleScrollSync(true);
        };
        this.scrollContainer.addEventListener('scroll', this.onScroll, { passive: true });

        // Re-observe mutations on the new conversation container
        this.mutationObserver.observe(this.conversationContainer, CHATGPT_MUTATION_OPTIONS);
        this.attachThemeObserver();

        // Force a recalc right away to rebuild markers
        this.recalculateAndRenderMarkers();
    }

    setupEventListeners() {
        this.onTimelineBarClick = (e) => {
            const dot = e.target.closest('.timeline-dot');
            if (dot) {
                // A click may move the timeline track under a stationary pointer.
                // Hide the preview and ignore scroll-induced hover events until the
                // pointer actually moves, so the tooltip cannot flicker/re-animate.
                this.suppressHoverTooltipUntilPointerMove = true;
                this.suppressHoverPointerOrigin = { x: e.clientX || 0, y: e.clientY || 0 };
                if (this.ui.tooltip) this.hideTooltip(true);
                const now = Date.now();
                if (now < (this.suppressClickUntil || 0)) {
                    try { e.preventDefault(); e.stopPropagation(); } catch {}
                    return;
                }
                const targetId = dot.dataset.targetTurnId;
                this.cancelVirtualJump();
                const marker = this.markerMap.get(targetId);
                if (marker?.element?.isConnected) {
                    if (targetId === this.activeTurnId && this.isElementNearFocus(marker.element)) return;
                    this.jumpToMountedMarker(targetId, marker.element);
                    return;
                }
                const targetElement = this.findUserTurnElement(targetId);
                if (targetElement) {
                    if (marker) {
                        marker.element = targetElement;
                        marker.virtual = false;
                    }
                    if (targetId === this.activeTurnId && this.isElementNearFocus(targetElement)) return;
                    this.jumpToMountedMarker(targetId, targetElement);
                } else if (marker) {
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
            this.suppressHoverPointerOrigin = { x: ev.clientX, y: ev.clientY };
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
            if (this.suppressHoverTooltipUntilPointerMove) {
                const origin = this.suppressHoverPointerOrigin;
                if (!origin) {
                    this.suppressHoverTooltipUntilPointerMove = false;
                } else {
                    const mdx = ev.clientX - origin.x;
                    const mdy = ev.clientY - origin.y;
                    if ((mdx * mdx + mdy * mdy) > 9) {
                        this.suppressHoverTooltipUntilPointerMove = false;
                        this.suppressHoverPointerOrigin = null;
                    }
                }
            }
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
            this.scheduleScrollSync(true);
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
            this.cachedHeaderOffset = null;
            this.truncateCache.clear();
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
                    this.placeTooltipAt(activeDot, p.placement, layout.width || p.width, layout.height);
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
            this.rebuildStableHeightModel();
            this.updateCustomScrollbar();
        };
        window.addEventListener('resize', this.onWindowResize);
        // VisualViewport resize can fire on zoom on some platforms; schedule correction
        if (window.visualViewport) {
            this.onVisualViewportResize = () => {
                this.cachedHeaderOffset = null;
                this.updateTimelineGeometry();
                this.syncTimelineTrackToMain();
                this.updateVirtualRangeAndRender();
                this.rebuildStableHeightModel();
                this.updateCustomScrollbar();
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
            if (!this.ui.sliderHandle || !this.ui.slider) return;
            try { ev.preventDefault(); } catch {}
            try { this.ui.sliderHandle.setPointerCapture(ev.pointerId); } catch {}
            this.sliderDragging = true;
            this.showSlider();
            this.sliderStartClientY = ev.clientY;
            const railRect = this.ui.slider.getBoundingClientRect();
            const handleRect = this.ui.sliderHandle.getBoundingClientRect();
            this.sliderStartOffset = handleRect.top - railRect.top;
            this.onSliderMove = (e) => this.handleSliderDrag(e);
            this.onSliderUp = (e) => this.endSliderDrag(e);
            this.onSliderCancel = (e) => this.endSliderDrag(e);
            window.addEventListener('pointermove', this.onSliderMove);
            window.addEventListener('pointerup', this.onSliderUp, { once: true });
            window.addEventListener('pointercancel', this.onSliderCancel, { once: true });
        };
        this.onSliderRailDown = (ev) => {
            if (ev.target === this.ui.sliderHandle || !this.ui.slider || !this.ui.track || !this.ui.timelineBar) return;
            try { ev.preventDefault(); } catch {}
            const railRect = this.ui.slider.getBoundingClientRect();
            const handleH = this.ui.sliderHandle?.getBoundingClientRect().height || 22;
            const maxTop = Math.max(1, railRect.height - handleH);
            const targetTop = Math.max(0, Math.min(maxTop, ev.clientY - railRect.top - handleH / 2));
            const r = targetTop / maxTop;
            const barH = this.ui.timelineBar.getBoundingClientRect().height || 0;
            const range = Math.max(1, this.contentHeight - barH);
            this.ui.track.scrollTop = Math.round(r * range);
            this.updateVirtualRangeAndRender();
            this.showSlider();
        };
        try {
            this.ui.sliderHandle?.addEventListener('pointerdown', this.onSliderDown);
            this.ui.slider?.addEventListener('pointerdown', this.onSliderRailDown);
        } catch {}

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
            if (event.type === 'pointerdown' && (
                event.target?.closest?.('.chatgpt-timeline-bar') ||
                event.target?.closest?.('.chatgpt-tl-scrollbar')
            )) {
                return;
            }
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
            if (!this.virtualJumpActive) return;
            this.cancelVirtualJump();
        };
        for (const type of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) {
            try { window.addEventListener(type, this.onUserInterrupt, { capture: true, passive: true }); } catch {}
        }
        this.onWindowBlur = () => {
            if (this.customScrollbarDragging) this.endCustomScrollbarDrag();
        };
        this.onPageHide = () => {
            this.endCustomScrollbarDrag();
            this.cancelVirtualJump();
            this.unlockVirtualAnchoring(true);
        };
        this.onVisibilityChange = () => {
            if (document.hidden) {
                this.endCustomScrollbarDrag();
                this.unlockVirtualAnchoring(true);
            }
        };
        try { window.addEventListener('blur', this.onWindowBlur); } catch {}
        try { window.addEventListener('pagehide', this.onPageHide); } catch {}
        try { document.addEventListener('visibilitychange', this.onVisibilityChange); } catch {}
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
                    const text = String(candidate.textContent || '').replace(/\s+/g, ' ').trim();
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

    detectStickyHeaderHeight() {
        if (!this.scrollContainer) return 0;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (this.cachedHeaderOffset !== null && now - this.cachedHeaderOffsetAt < 1500) {
            return this.cachedHeaderOffset;
        }
        let detected = 0;
        try {
            const containerRect = this.scrollContainer.getBoundingClientRect();
            const candidates = document.querySelectorAll('#page-header, [data-testid="page-header"], main header, header');
            for (const el of candidates) {
                if (!el || el.closest('[hidden], [inert], [aria-hidden="true"], nav, aside, [role="dialog"]')) continue;
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                const pos = style.position;
                if (pos !== 'sticky' && pos !== 'fixed') continue;
                const rect = el.getBoundingClientRect();
                if (rect.height < 24 || rect.height > 120) continue;
                // Only count headers overlapping the top edge of the scroll container
                const overlapsHorizontal = rect.right > containerRect.left && rect.left < containerRect.right;
                const overlapsTop = rect.top <= containerRect.top + 8 && rect.bottom > containerRect.top + 4;
                if (overlapsHorizontal && overlapsTop) {
                    const clearance = Math.round(rect.bottom - containerRect.top);
                    if (clearance > detected) detected = clearance;
                }
            }
        } catch {}
        this.cachedHeaderOffset = detected;
        this.cachedHeaderOffsetAt = now;
        return detected;
    }

    getScrollFocusOffset() {
        if (!this.scrollContainer) return 2;
        try {
            const style = getComputedStyle(this.scrollContainer);
            const containerScrollPaddingTop = this.readComputedPixelValue(
                style.getPropertyValue?.('scroll-padding-top'),
                style.getPropertyValue?.('--sticky-padding-top')
            );
            const headerOffset = containerScrollPaddingTop > 0 ? 0 : this.detectStickyHeaderHeight();
            return InitialJumpUtils.resolveScrollFocusOffset({
                containerScrollPaddingTop,
                fallbackOffset: Math.max(2, headerOffset),
                gapOffset: 12
            });
        } catch {
            return 14;
        }
    }

    isElementNearFocus(element) {
        if (!this.scrollContainer || !element?.isConnected) return false;
        try {
            const anchor = this.resolveTurnScrollAnchor(element) || element;
            const rootRect = this.scrollContainer.getBoundingClientRect();
            const targetRect = anchor.getBoundingClientRect();
            const focusOffset = this.getScrollFocusOffset();
            const delta = targetRect.top - (rootRect.top + focusOffset);
            return delta >= -16 && delta <= Math.min(rootRect.height * 0.35, 220);
        } catch {
            return false;
        }
    }

    jumpToMountedMarker(targetId, element) {
        if (!this.scrollContainer || !element?.isConnected) return;
        // Route mounted jumps through the same cancellable rAF settling pin as
        // virtual jumps: even when the target row is already mounted, ChatGPT's
        // virtualizer unmounts/hydrates neighboring rows over the next ~200-450ms
        // and would otherwise shove the target off-screen by 200-500px.
        this.startVirtualMarkerJump(targetId);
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

    getMarkerAnchorElement(marker) {
        if (!marker?.element?.isConnected) return null;
        if (marker.anchorElement?.isConnected && marker.anchorHasText) return marker.anchorElement;
        const anchor = this.resolveTurnScrollAnchor(marker.element) || marker.element;
        marker.anchorElement = anchor;
        try {
            marker.anchorHasText = Boolean((anchor.textContent || '').trim());
        } catch {
            marker.anchorHasText = false;
        }
        return anchor;
    }

    getMountedMarkerPairs(containerRect = null, focusOffset = null) {
        if (!this.scrollContainer) return [];
        const rootRect = containerRect || this.scrollContainer.getBoundingClientRect();
        const effectiveFocus = Number.isFinite(focusOffset) ? focusOffset : this.getScrollFocusOffset();
        const scrollTop = this.scrollContainer.scrollTop;
        const pairs = [];
        for (const marker of this.mountedMarkers) {
            if (!marker.element?.isConnected) continue;
            const anchor = this.getMarkerAnchorElement(marker);
            if (!anchor) continue;
            const targetRect = anchor.getBoundingClientRect();
            const rawTop = targetRect.top - rootRect.top + scrollTop;
            const position = rawTop - effectiveFocus;
            if (!Number.isFinite(position)) continue;
            pairs.push({
                marker,
                markerIndex: Number.isInteger(marker.index) ? marker.index : this.markers.indexOf(marker),
                position,
                ratio: marker.baseN ?? marker.n ?? 0
            });
        }
        return pairs;
    }

    cancelVirtualJump() {
        const wasActive = this.virtualJumpActive;
        this.virtualJumpSession++;
        this.virtualJumpActive = false;
        this.virtualJumpTargetId = null;
        this.customScrollbarJumpOverrideP = null;
        // User input owns the next scroll. Do not keep suppressing active-marker
        // updates for the rest of the jump's original timeout.
        if (wasActive) this.suppressActiveUntil = 0;
    }

    flushPendingJumpRecalc() {
        if (!this.pendingJumpRecalc) return;
        this.pendingJumpRecalc = false;
        try { this.recalculateAndRenderMarkers(); } catch {}
    }

    startVirtualMarkerJump(targetId) {
        const id = String(targetId || '').trim();
        if (!id || !this.markerMap.has(id) || !this.scrollContainer) return;
        const wasInterrupted = this.virtualJumpActive;
        this.cancelVirtualJump();
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        const session = this.virtualJumpSession;
        this.virtualJumpActive = true;
        this.virtualJumpTargetId = id;
        this.activeTurnId = id;
        this.pendingActiveId = null;
        if (this.activeChangeTimer) {
            try { clearTimeout(this.activeChangeTimer); } catch {}
            this.activeChangeTimer = null;
        }
        this.updateActiveDotUI();
        this.revealCustomScrollbar();
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        this.suppressActiveUntil = now + 30000;
        this.runVirtualMarkerJump({ session, targetId: id, wasInterrupted }).then(element => {
            if (this.virtualJumpSession !== session) return;
            this.virtualJumpActive = false;
            this.virtualJumpTargetId = null;
            this.customScrollbarJumpOverrideP = null;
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
            }
            this.suppressActiveUntil = 0;
            this.updateActiveDotUI();
            this.updateCustomScrollbar();
            this.scheduleScrollSync();
        }).catch(() => {
            if (this.virtualJumpSession !== session) return;
            this.virtualJumpActive = false;
            this.virtualJumpTargetId = null;
            this.customScrollbarJumpOverrideP = null;
            this.flushPendingJumpRecalc();
            this.suppressHoverTooltipUntilPointerMove = true;
            if (this.ui.tooltip) this.hideTooltip(true);
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
            this.suppressActiveUntil = 0;
            this.updateCustomScrollbar();
            this.scheduleScrollSync();
        });
    }

    prefersReducedMotion() {
        try { return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches); } catch { return false; }
    }

    easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    pickVisibleReferenceTurn(root) {
        if (!root?.isConnected) return null;
        try {
            const rootRect = root.getBoundingClientRect();
            const turns = root.querySelectorAll('[data-virtualized-turn]');
            const pivotY = rootRect.top + rootRect.height * 0.6;
            let fallback = null;
            for (const turn of turns) {
                const rect = turn.getBoundingClientRect();
                if (rect.height <= 4) continue;
                if (rect.bottom <= rootRect.top + 10 || rect.top >= rootRect.bottom - 10) continue;
                if (rect.top <= pivotY) return turn;
                if (!fallback) fallback = turn;
            }
            return fallback;
        } catch {
            return null;
        }
    }

    async runContinuousScrollGlide(opts) {
        const {
            valid,
            resolveLiveGoal,
            initialGoal,
            pTarget,
            hasScrollbarOverride = true
        } = opts;
        let pStart = opts.pStart;
        const root = this.scrollContainer;
        if (!root) return false;
        const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        let duration = Math.max(120, Number(opts.duration) || 320);
        let useEaseOut = Boolean(opts.useEaseOut);
        let startTop = root.scrollTop;
        let goalTop = initialGoal;
        let lastWritten = startTop;
        let targetWasMounted = Boolean(opts.targetInitiallyMounted);
        let startTime = nowMs();
        let prevProgress = 0;
        let refTurn = this.pickVisibleReferenceTurn(root);
        let refPrevTop = refTurn?.isConnected ? refTurn.getBoundingClientRect().top : null;
        let mountedAtLeastOnce = targetWasMounted;

        while (valid()) {
            const liveMax = Math.max(0, root.scrollHeight - root.clientHeight);
            const curScroll = root.scrollTop;
            // 1) Compensate async layout shifts above refTurn under overflow-anchor: none
            if (refTurn?.isConnected && refPrevTop !== null) {
                const shift = (refTurn.getBoundingClientRect().top - refPrevTop) + (curScroll - lastWritten);
                if (Number.isFinite(shift) && Math.abs(shift) > 1.5 && Math.abs(shift) < 4000) {
                    const shifted = Math.max(0, Math.min(liveMax, curScroll + shift));
                    startTop += shift;
                    goalTop += shift;
                    lastWritten = shifted;
                    root.scrollTop = shifted;
                }
            }
            // 2) Live target convergence (smooth re-base on first mount if >24px off)
            if (typeof resolveLiveGoal === 'function') {
                const live = resolveLiveGoal(liveMax);
                if (live && Number.isFinite(live.top)) {
                    if (live.mounted) {
                        mountedAtLeastOnce = true;
                        if (!targetWasMounted && Math.abs(live.top - goalTop) > 24) {
                            startTop = root.scrollTop;
                            if (hasScrollbarOverride && Number.isFinite(this.customScrollbarJumpOverrideP)) {
                                // Keep the custom scrollbar thumb advancing from its current
                                // position instead of snapping back to the original pStart.
                                pStart = this.customScrollbarJumpOverrideP;
                            }
                            startTime = nowMs();
                            duration = Math.max(160, Math.round(duration * Math.max(0.35, 1 - prevProgress)));
                            useEaseOut = true;
                        }
                        goalTop = live.top;
                        targetWasMounted = true;
                    } else if (live.alwaysUpdate) {
                        goalTop = live.top;
                    }
                }
            }
            // 3) Advance easing + drive custom scrollbar thumb on the same frame
            const p = Math.min(1, Math.max(0, (nowMs() - startTime) / duration));
            const eased = useEaseOut ? this.easeOutCubic(p) : this.easeInOutCubic(p);
            const clampedGoal = Math.max(0, Math.min(liveMax, goalTop));
            const nextTop = Math.max(0, Math.min(liveMax, startTop + (clampedGoal - startTop) * eased));
            if (Math.abs(nextTop - root.scrollTop) > 0.5) {
                root.scrollTop = nextTop;
                lastWritten = nextTop;
            }
            if (hasScrollbarOverride && Number.isFinite(pStart) && Number.isFinite(pTarget)) {
                this.customScrollbarJumpOverrideP = pStart + (pTarget - pStart) * eased;
                this.updateCustomScrollbar();
            }
            refTurn = this.pickVisibleReferenceTurn(root);
            refPrevTop = refTurn?.isConnected ? refTurn.getBoundingClientRect().top : null;
            prevProgress = p;
            if (p >= 1) break;
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
        return mountedAtLeastOnce;
    }

    async pinTargetUntilSettled(session, targetId, options = {}) {
        const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const valid = () => this.virtualJumpSession === session && this.virtualJumpTargetId === targetId;
        const root = this.scrollContainer;
        if (!root) return null;
        const marker = this.markerMap.get(targetId);
        const markerIdx = marker ? (Number.isInteger(marker.index) ? marker.index : this.markers.indexOf(marker)) : -1;
        const isFirst = markerIdx === 0;
        const isLast = this.markers.length > 0 && markerIdx === this.markers.length - 1;
        const maxMs = Math.max(400, Number(options.maxMs) || 950);
        const stableHoldMs = Math.max(120, Number(options.stableHoldMs) || 240);
        const started = nowMs();
        const focusOffset = this.getScrollFocusOffset();
        let cachedLiveEl = null;
        let cachedAnchor = null;
        let cachedAnchorHasText = false;
        let lastH = Math.round(root.scrollHeight);
        let lastTop = null;
        let stableSince = 0;
        let lastMounted = marker?.element?.isConnected ? marker.element : null;

        const getLiveElement = () => {
            const m = this.markerMap.get(targetId);
            if (m?.element?.isConnected) return m.element;
            const found = this.findTurnElementForMarker(m);
            if (found && m) {
                m.element = found;
                m.virtual = false;
                m.anchorElement = null;
                m.anchorHasText = false;
            }
            return found;
        };

        const getAnchor = (liveEl) => {
            if (!liveEl?.isConnected) return null;
            if (liveEl === cachedLiveEl && cachedAnchor?.isConnected && cachedAnchorHasText) {
                return cachedAnchor;
            }
            const anchor = this.resolveTurnScrollAnchor(liveEl) || liveEl;
            cachedLiveEl = liveEl;
            cachedAnchor = anchor;
            try {
                cachedAnchorHasText = Boolean((anchor.textContent || '').trim());
            } catch {
                cachedAnchorHasText = false;
            }
            const m = this.markerMap.get(targetId);
            if (m && m.element === liveEl) {
                m.anchorElement = anchor;
                m.anchorHasText = cachedAnchorHasText;
            }
            return anchor;
        };

        while (valid() && (nowMs() - started) < maxMs) {
            const liveEl = getLiveElement();
            if (liveEl) lastMounted = liveEl;
            const h = Math.round(root.scrollHeight);
            const prevScroll = root.scrollTop;
            const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
            let wrote = false;
            let topInRoot = null;

            if (isLast) {
                const targetScroll = maxScroll;
                if (liveEl?.isConnected) {
                    const anchor = getAnchor(liveEl);
                    if (anchor) {
                        const rootRect = root.getBoundingClientRect();
                        const targetRect = anchor.getBoundingClientRect();
                        topInRoot = targetRect.top - rootRect.top;
                    }
                }
                if (Math.abs(targetScroll - prevScroll) > 2) {
                    root.scrollTop = targetScroll;
                    wrote = true;
                    if (topInRoot !== null) {
                        topInRoot = topInRoot - (targetScroll - prevScroll);
                    }
                }
            } else if (liveEl?.isConnected) {
                const anchor = getAnchor(liveEl);
                if (anchor) {
                    const rootRect = root.getBoundingClientRect();
                    const targetRect = anchor.getBoundingClientRect();
                    topInRoot = targetRect.top - rootRect.top;
                    const delta = topInRoot - focusOffset;
                    const targetScroll = isFirst && (prevScroll + delta) <= 12
                        ? 0
                        : Math.max(0, Math.min(maxScroll, prevScroll + delta));
                    if (Math.abs(targetScroll - prevScroll) > 2) {
                        root.scrollTop = targetScroll;
                        wrote = true;
                        topInRoot = topInRoot - (targetScroll - prevScroll);
                    }
                }
            }

            const now = nowMs();
            if (wrote || !liveEl?.isConnected) {
                stableSince = 0;
            } else if (h !== lastH || lastTop === null || (topInRoot !== null && Math.abs(topInRoot - lastTop) > 2)) {
                stableSince = now;
            } else if (!stableSince) {
                stableSince = now;
            } else if (now - stableSince >= stableHoldMs) {
                return lastMounted;
            }

            lastH = h;
            lastTop = topInRoot;
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
        // Final safety alignment before releasing overflow-anchor
        if (valid() && lastMounted?.isConnected) {
            const anchor = getAnchor(lastMounted);
            if (anchor) {
                const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                const prevScroll = root.scrollTop;
                if (isLast) {
                    if (Math.abs(maxScroll - prevScroll) > 2) root.scrollTop = maxScroll;
                } else {
                    const topInRoot = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top;
                    const delta = topInRoot - focusOffset;
                    const targetScroll = isFirst && (prevScroll + delta) <= 12
                        ? 0
                        : Math.max(0, Math.min(maxScroll, prevScroll + delta));
                    if (Math.abs(targetScroll - prevScroll) > 2) root.scrollTop = targetScroll;
                }
            }
        }
        return lastMounted;
    }

    async runVirtualMarkerJump({ session, targetId, wasInterrupted = false }) {
        const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const valid = () => this.virtualJumpSession === session && this.virtualJumpTargetId === targetId;
        const mountedMarker = () => {
            const marker = this.markerMap.get(targetId);
            if (marker?.element?.isConnected) return marker.element;
            const found = this.findTurnElementForMarker(marker);
            if (found && marker) {
                marker.element = found;
                marker.virtual = false;
                marker.anchorElement = null;
                marker.anchorHasText = false;
            }
            return found;
        };
        const marker = this.markerMap.get(targetId);
        if (!marker || !this.scrollContainer) return null;
        const root = this.scrollContainer;
        const markerIdx = Number.isInteger(marker.index) ? marker.index : this.markers.indexOf(marker);
        const isFirst = markerIdx === 0;
        const isLast = this.markers.length > 0 && markerIdx === this.markers.length - 1;
        const vh = Math.max(300, root.clientHeight || 0);
        const tier1Threshold = vh * 4.5;
        const reduced = this.prefersReducedMotion();

        this.lockVirtualAnchoring(root);
        try {
            const focusOffset = this.getScrollFocusOffset();
            const pStart = this.customScrollbarCurrentP;
            const pTarget = this.computeMarkerJumpProgress(targetId, focusOffset);
            const resolveLiveGoal = (liveMax) => {
                const liveEl = mountedMarker();
                if (liveEl?.isConnected) {
                    const anchor = this.resolveTurnScrollAnchor(liveEl) || liveEl;
                    const raw = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - focusOffset;
                    const top = isLast
                        ? liveMax
                        : (isFirst && raw <= 12 ? 0 : Math.max(0, Math.min(liveMax, raw)));
                    return { mounted: true, top, alwaysUpdate: isLast };
                }
                if (isLast) return { mounted: false, top: liveMax, alwaysUpdate: true };
                if (isFirst) return { mounted: false, top: 0, alwaysUpdate: true };
                return null;
            };

            let element = mountedMarker();
            const maxScrollInit = Math.max(0, root.scrollHeight - root.clientHeight);

            // Already-mounted target: always Tier 1 pure continuous scrollTop glide
            if (element) {
                const anchor = this.resolveTurnScrollAnchor(element) || element;
                const rawTop = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - focusOffset;
                const targetTop = isLast
                    ? maxScrollInit
                    : (isFirst && rawTop <= 12 ? 0 : Math.max(0, Math.min(maxScrollInit, rawTop)));
                const dist = Math.abs(targetTop - root.scrollTop);
                if (reduced || dist <= 4) {
                    if (dist > 1) root.scrollTop = targetTop;
                    this.customScrollbarJumpOverrideP = pTarget;
                    this.updateCustomScrollbar();
                    return await this.pinTargetUntilSettled(session, targetId, { maxMs: 950, stableHoldMs: 240 });
                }
                const duration = Math.max(280, Math.min(480, Math.round(210 + Math.sqrt(dist) * 5.4)));
                await this.runContinuousScrollGlide({
                    valid,
                    resolveLiveGoal,
                    initialGoal: targetTop,
                    pStart,
                    pTarget,
                    duration,
                    useEaseOut: wasInterrupted,
                    targetInitiallyMounted: true
                });
                if (!valid()) return null;
                return await this.pinTargetUntilSettled(session, targetId, { maxMs: 950, stableHoldMs: 240 });
            }

            // Unmounted target: query MAIN-world bridge for exact virtualizer offset
            const keys = this.getMarkerNavigationKeys(marker);
            if (keys.length) {
                const frame = this.getScrollFrame();
                const result = this.requestVirtualOffset(keys);
                if (!valid()) return null;
                if (result?.accepted && Number.isFinite(result.offset) && frame && this.framesEqual(frame, result.frame)) {
                    this.suppressActiveUntil = nowMs() + 12000;
                    const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                    const startTop = root.scrollTop;
                    const raw = result.offset - focusOffset;
                    const targetTop = isLast
                        ? maxScroll
                        : (isFirst && raw <= 12 ? 0 : Math.max(0, Math.min(maxScroll, raw)));
                    const dist = Math.abs(targetTop - startTop);
                    const dir = targetTop >= startTop ? 1 : -1;

                    if (reduced) {
                        if (dist > 1) root.scrollTop = targetTop;
                        await this.waitForMountedMarker(session, targetId, 1600);
                        if (!valid()) return null;
                        this.customScrollbarJumpOverrideP = pTarget;
                        this.updateCustomScrollbar();
                        return await this.pinTargetUntilSettled(session, targetId, { maxMs: 950, stableHoldMs: 240 });
                    }

                    if (dist <= tier1Threshold) {
                        // Tier 1: pure continuous scrollTop glide (Gemini parity)
                        const duration = Math.max(280, Math.min(480, Math.round(210 + Math.sqrt(dist) * 5.4)));
                        await this.runContinuousScrollGlide({
                            valid,
                            resolveLiveGoal,
                            initialGoal: targetTop,
                            pStart,
                            pTarget,
                            duration,
                            useEaseOut: wasInterrupted,
                            targetInitiallyMounted: false
                        });
                    } else {
                        // Tier 2: single pre-stage near destination + immediate deceleration glide
                        const approachDist = Math.round(Math.min(vh * 0.75, 560));
                        const approachTop = Math.max(0, Math.min(maxScroll, targetTop - dir * approachDist));
                        if (Math.abs(approachTop - startTop) > 1) root.scrollTop = approachTop;
                        const duration = Math.max(300, Math.min(380, Math.round(220 + approachDist * 0.25)));
                        await this.runContinuousScrollGlide({
                            valid,
                            resolveLiveGoal,
                            initialGoal: targetTop,
                            pStart,
                            pTarget,
                            duration,
                            useEaseOut: true,
                            targetInitiallyMounted: false
                        });
                    }
                    if (!valid()) return null;
                    if (mountedMarker()) {
                        return await this.pinTargetUntilSettled(session, targetId, { maxMs: 950, stableHoldMs: 240 });
                    }
                    // If virtualizer offset was stale and target didn't mount by p >= 0.9/1,
                    // fall through to the bounded smooth step-glide fallback below.
                }
            }

            // Bounded smooth step-glide fallback
            const started = nowMs();
            let lastFingerprint = '';
            let lastProgressAt = started;
            let lastButtonAt = 0;
            let previousDirection = 0;
            let stepScale = 1;
            const finishFallback = async (mountedEl) => {
                const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                const anchor = this.resolveTurnScrollAnchor(mountedEl) || mountedEl;
                const rawTop = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - focusOffset;
                const goal = isLast
                    ? maxScroll
                    : (isFirst && rawTop <= 12 ? 0 : Math.max(0, Math.min(maxScroll, rawTop)));
                if (reduced || Math.abs(goal - root.scrollTop) <= 4) {
                    if (Math.abs(goal - root.scrollTop) > 1) root.scrollTop = goal;
                } else {
                    const dist = Math.abs(goal - root.scrollTop);
                    await this.runContinuousScrollGlide({
                        valid,
                        resolveLiveGoal,
                        initialGoal: goal,
                        pStart: this.customScrollbarCurrentP,
                        pTarget,
                        duration: Math.max(200, Math.min(340, Math.round(160 + Math.sqrt(dist) * 4.5))),
                        useEaseOut: true,
                        targetInitiallyMounted: true
                    });
                }
                if (!valid()) return null;
                return await this.pinTargetUntilSettled(session, targetId, { maxMs: 950, stableHoldMs: 240 });
            };
            for (let step = 0; step < 60 && valid() && nowMs() - started < 15000; step++) {
                try { this.recalculateAndRenderMarkers(); } catch {}
                if (!valid()) return null;
                element = mountedMarker();
                if (element) return await finishFallback(element);

                // Re-try exact virtualizer offset after each hydrated batch
                if (keys.length) {
                    const frame = this.getScrollFrame();
                    const retryOffset = this.requestVirtualOffset(keys);
                    if (retryOffset?.accepted && Number.isFinite(retryOffset.offset) && frame && this.framesEqual(frame, retryOffset.frame)) {
                        const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                        const raw = retryOffset.offset - focusOffset;
                        const goal = isLast
                            ? maxScroll
                            : (isFirst && raw <= 12 ? 0 : Math.max(0, Math.min(maxScroll, raw)));
                        const dist = Math.abs(goal - root.scrollTop);
                        if (dist > 4 && dist <= vh * 2.5) {
                            await this.runContinuousScrollGlide({
                                valid,
                                resolveLiveGoal,
                                initialGoal: goal,
                                pStart: this.customScrollbarCurrentP,
                                pTarget,
                                duration: reduced ? 1 : Math.max(180, Math.min(320, Math.round(150 + Math.sqrt(dist) * 4.5))),
                                useEaseOut: true,
                                targetInitiallyMounted: false
                            });
                            if (!valid()) return null;
                            element = mountedMarker();
                            if (element) return await finishFallback(element);
                        }
                    }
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
                const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
                const position = root.scrollTop;
                const stepSize = Math.max(100, root.clientHeight * 0.8 * stepScale);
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
                if (Math.abs(destination - position) > 1) {
                    if (reduced) {
                        root.scrollTop = destination;
                        await this.waitForMs(90);
                    } else {
                        await this.runContinuousScrollGlide({
                            valid,
                            resolveLiveGoal: () => {
                                const el = mountedMarker();
                                if (!el?.isConnected) return null;
                                const anchor = this.resolveTurnScrollAnchor(el) || el;
                                const liveMax = Math.max(0, root.scrollHeight - root.clientHeight);
                                const raw = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - focusOffset;
                                return { mounted: true, top: isLast ? liveMax : (isFirst && raw <= 12 ? 0 : Math.max(0, Math.min(liveMax, raw))) };
                            },
                            initialGoal: destination,
                            pStart: this.customScrollbarCurrentP,
                            pTarget,
                            duration: 140,
                            useEaseOut: true,
                            targetInitiallyMounted: false
                        });
                    }
                } else {
                    await this.waitForMs(100);
                }
                if (!valid()) return null;
                try { this.recalculateAndRenderMarkers(); } catch {}
                const again = mountedMarker();
                if (again) return await finishFallback(again);
            }
            return null;
        } finally {
            this.unlockVirtualAnchoring();
        }
    }

    startVirtualRatioGlide(targetP) {
        if (!this.scrollContainer) return;
        const pTarget = Math.max(0, Math.min(1, Number(targetP) || 0));
        this.cancelVirtualJump();
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        const session = this.virtualJumpSession;
        this.virtualJumpActive = true;
        this.virtualJumpTargetId = null;
        this.revealCustomScrollbar();
        const root = this.scrollContainer;
        const valid = () => this.virtualJumpSession === session && this.virtualJumpActive;
        const pStart = this.customScrollbarCurrentP;
        const goal = this.resolveScrollTopForVirtualRatio(pTarget);
        if (!Number.isFinite(goal)) {
            this.virtualJumpActive = false;
            return;
        }
        const reduced = this.prefersReducedMotion();
        const duration = Math.max(280, Math.min(420, Math.round(220 + Math.abs(pTarget - pStart) * 200)));
        this.lockVirtualAnchoring(root);
        const run = async () => {
            try {
                if (reduced) {
                    const liveMax = Math.max(0, root.scrollHeight - root.clientHeight);
                    root.scrollTop = Math.max(0, Math.min(liveMax, goal));
                    this.customScrollbarJumpOverrideP = pTarget;
                    this.updateCustomScrollbar();
                    return;
                }
                await this.runContinuousScrollGlide({
                    valid,
                    resolveLiveGoal: (liveMax) => {
                        if (pTarget <= 0.002) return { mounted: true, top: 0 };
                        if (pTarget >= 0.998) return { mounted: true, top: liveMax };
                        const resolved = this.resolveScrollTopForVirtualRatio(pTarget, true);
                        return resolved ? { mounted: resolved.mounted, top: resolved.top, alwaysUpdate: false } : null;
                    },
                    initialGoal: goal,
                    pStart,
                    pTarget,
                    duration,
                    useEaseOut: true,
                    targetInitiallyMounted: false
                });
            } finally {
                this.unlockVirtualAnchoring();
                if (this.virtualJumpSession === session) {
                    this.virtualJumpActive = false;
                    this.customScrollbarJumpOverrideP = null;
                    this.updateCustomScrollbar();
                    this.scheduleScrollSync();
                }
            }
        };
        run().catch(() => {});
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
            let rafId = null;
            const finish = (value) => {
                if (rafId !== null) {
                    try { cancelAnimationFrame(rafId); } catch {}
                    rafId = null;
                }
                resolve(value);
            };
            const tick = () => {
                rafId = null;
                if (this.virtualJumpSession !== session || this.virtualJumpTargetId !== targetId) return finish(null);
                const marker = this.markerMap.get(targetId);
                const element = this.findTurnElementForMarker(marker);
                if (element) {
                    if (marker && marker.element !== element) {
                        marker.element = element;
                        marker.virtual = false;
                        marker.anchorElement = null;
                        marker.anchorHasText = false;
                    }
                    return finish(element);
                }
                const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                if (now - started >= Math.max(0, Number(timeoutMs) || 0)) return finish(null);
                rafId = requestAnimationFrame(tick);
            };
            tick();
        });
    }

    lockVirtualAnchoring(targetEl = this.scrollContainer) {
        if (!targetEl) return;
        if (this._anchorLockedEl && this._anchorLockedEl !== targetEl) {
            this.unlockVirtualAnchoring(true);
        }
        this.virtualAnchorLockCount = Math.max(0, Number(this.virtualAnchorLockCount) || 0) + 1;
        if (this.virtualAnchorLockCount > 1) return;
        this._anchorLockedEl = targetEl;
        try {
            const inlineAnchor = targetEl.style.overflowAnchor;
            this.virtualAnchorHadInline = inlineAnchor !== '';
            this.virtualAnchorRestore = inlineAnchor || '';
            targetEl.style.overflowAnchor = 'none';
        } catch {}
        try {
            const inlineBehavior = targetEl.style.scrollBehavior;
            this.scrollBehaviorHadInline = inlineBehavior !== '';
            this.scrollBehaviorRestore = inlineBehavior || '';
            targetEl.style.scrollBehavior = 'auto';
        } catch {}
    }

    unlockVirtualAnchoring(force = false) {
        const el = this._anchorLockedEl;
        if (!el) {
            this.virtualAnchorLockCount = 0;
            this.virtualAnchorRestore = null;
            this.virtualAnchorHadInline = false;
            this.scrollBehaviorRestore = null;
            this.scrollBehaviorHadInline = false;
            return;
        }
        this.virtualAnchorLockCount = Math.max(0, Number(this.virtualAnchorLockCount) || 0);
        if (!force) {
            if (this.virtualAnchorLockCount === 0) return;
            this.virtualAnchorLockCount--;
            if (this.virtualAnchorLockCount > 0) return;
        } else {
            this.virtualAnchorLockCount = 0;
        }
        try {
            if (this.virtualAnchorHadInline) {
                el.style.overflowAnchor = this.virtualAnchorRestore;
            } else {
                el.style.removeProperty('overflow-anchor');
            }
        } catch {}
        try {
            if (this.scrollBehaviorHadInline) {
                el.style.scrollBehavior = this.scrollBehaviorRestore;
            } else {
                el.style.removeProperty('scroll-behavior');
            }
        } catch {}
        this._anchorLockedEl = null;
        this.virtualAnchorRestore = null;
        this.virtualAnchorHadInline = false;
        this.scrollBehaviorRestore = null;
        this.scrollBehaviorHadInline = false;
    }

    // --- Real-height cache & custom stable right-edge scrollbar ---
    isVirtualizedThreadScroller(el) {
        try { return Boolean(el?.matches?.('.thread-scroll-container')); } catch { return false; }
    }

    getTurnWrapperForMarker(marker) {
        if (!marker?.element?.isConnected) return null;
        try {
            return marker.element.closest('[data-virtualized-turn]')
                || marker.element.closest('[data-turn-key]')
                || marker.element;
        } catch {
            return marker.element;
        }
    }

    findMarkerForTurnWrapper(wrapper) {
        if (!wrapper?.isConnected) return null;
        for (const m of this.mountedMarkers) {
            if (m.element?.isConnected && (wrapper === m.element || wrapper.contains(m.element))) return m;
        }
        if (!this.markerByTurnElKey?.size) return null;
        const turnNode = wrapper.matches?.('[data-turn-key]') ? wrapper : wrapper.querySelector?.('[data-turn-key]');
        const turnKey = turnNode?.getAttribute?.('data-turn-key') || '';
        if (turnKey) {
            const found = this.markerByTurnElKey.get(turnKey) || this.markerByTurnElKey.get(`turn:${turnKey}:user`);
            if (found) return found;
        }
        const msgNode = wrapper.querySelector?.('[data-message-id], [data-chatgpt-search-message-ids]');
        if (msgNode) {
            const mid = msgNode.getAttribute('data-message-id');
            if (mid && this.markerByTurnElKey.has(mid)) return this.markerByTurnElKey.get(mid);
            const sids = (msgNode.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/);
            for (const sid of sids) {
                if (sid && this.markerByTurnElKey.has(sid)) return this.markerByTurnElKey.get(sid);
            }
        }
        return null;
    }

    measureHydratedTurnHeight(wrapper, markerId) {
        if (!wrapper?.isConnected) return null;
        const h = wrapper.getBoundingClientRect().height;
        if (!Number.isFinite(h) || h <= 20) return null;
        let hasContent = false;
        let hasAssistantContent = false;
        try {
            hasContent = Boolean(wrapper.querySelector(
                '[data-content-search-unit-key], [data-message-author-role], .markdown, .whitespace-pre-wrap'
            ));
            hasAssistantContent = Boolean(wrapper.querySelector('.markdown, [data-message-author-role="assistant"]'));
        } catch {
            return null;
        }
        if (!hasContent) return null;
        const prev = markerId ? this.measuredTurnHeights.get(markerId) : undefined;
        // Guard against transient ~142px placeholder collapses overriding a real cached height
        if (prev > 200 && h <= 165 && !hasAssistantContent) return null;
        return h;
    }

    observeMountedTurnHeights() {
        if (!this.scrollContainer || !this.isVirtualizedThreadScroller(this.scrollContainer)) return;
        if (typeof ResizeObserver !== 'function') return;
        if (!this.turnHeightObserver) {
            this.turnHeightObserver = new ResizeObserver((entries) => {
                let changed = false;
                for (const entry of entries) {
                    const wrapper = entry.target;
                    if (!wrapper?.isConnected) continue;
                    const marker = this.findMarkerForTurnWrapper(wrapper);
                    if (!marker?.id) continue;
                    const h = this.measureHydratedTurnHeight(wrapper, marker.id);
                    if (!Number.isFinite(h)) continue;
                    const prev = this.measuredTurnHeights.get(marker.id);
                    if (!Number.isFinite(prev) || Math.abs(h - prev) > 2) {
                        this.measuredTurnHeights.set(marker.id, h);
                        if (this.measuredTurnHeights.size > 2000) {
                            const oldest = this.measuredTurnHeights.keys().next().value;
                            if (oldest !== undefined) this.measuredTurnHeights.delete(oldest);
                        }
                        changed = true;
                    }
                }
                if (changed) {
                    this.rebuildStableHeightModel();
                    this.updateCustomScrollbar();
                }
            });
        }
        const current = new Set();
        for (const marker of this.mountedMarkers) {
            const wrapper = this.getTurnWrapperForMarker(marker);
            if (wrapper?.isConnected) current.add(wrapper);
        }
        for (const prevEl of this.observedTurnElements) {
            if (!current.has(prevEl) || !prevEl.isConnected) {
                try { this.turnHeightObserver.unobserve(prevEl); } catch {}
                this.observedTurnElements.delete(prevEl);
            }
        }
        for (const el of current) {
            if (!this.observedTurnElements.has(el)) {
                try {
                    this.turnHeightObserver.observe(el);
                    this.observedTurnElements.add(el);
                } catch {}
            }
        }
    }

    recordMountedTurnHeights() {
        if (!this.scrollContainer || !this.isVirtualizedThreadScroller(this.scrollContainer)) return false;
        let changed = false;
        const root = this.scrollContainer;
        const rootRect = root.getBoundingClientRect();
        const N = this.markers.length;
        for (const marker of this.mountedMarkers) {
            const wrapper = this.getTurnWrapperForMarker(marker);
            if (!wrapper?.isConnected) continue;
            const h = this.measureHydratedTurnHeight(wrapper, marker.id);
            if (Number.isFinite(h)) {
                const prev = this.measuredTurnHeights.get(marker.id);
                if (!Number.isFinite(prev) || Math.abs(h - prev) > 2) {
                    this.measuredTurnHeights.set(marker.id, h);
                    if (this.measuredTurnHeights.size > 2000) {
                        const oldest = this.measuredTurnHeights.keys().next().value;
                        if (oldest !== undefined) this.measuredTurnHeights.delete(oldest);
                    }
                    changed = true;
                }
            }
            if (marker.index === 0) {
                const rawTop = wrapper.getBoundingClientRect().top - rootRect.top + root.scrollTop;
                if (Number.isFinite(rawTop) && rawTop >= 0 && rawTop < 600 &&
                    (!this.hasMeasuredTopPad || Math.abs(rawTop - this.topPadPx) > 4)) {
                    this.topPadPx = rawTop;
                    this.hasMeasuredTopPad = true;
                    changed = true;
                }
            }
            if (N > 0 && marker.index === N - 1) {
                const bottomInScroll = (wrapper.getBoundingClientRect().bottom - rootRect.top) + root.scrollTop;
                const rawBottom = root.scrollHeight - bottomInScroll;
                if (Number.isFinite(rawBottom) && rawBottom >= 0 && rawBottom < 800 &&
                    (!this.hasMeasuredBottomPad || Math.abs(rawBottom - this.bottomPadPx) > 4)) {
                    this.bottomPadPx = rawBottom;
                    this.hasMeasuredBottomPad = true;
                    changed = true;
                }
            }
        }
        if (changed) this.rebuildStableHeightModel();
        return changed;
    }

    computeFallbackTurnHeight() {
        const values = [];
        for (const v of this.measuredTurnHeights.values()) {
            if (Number.isFinite(v) && v > 20) values.push(v);
        }
        if (!values.length) return 480;
        values.sort((a, b) => a - b);
        const rawMedian = values[values.length >> 1];
        const trimmed = values.filter(v => v <= rawMedian * 4);
        const med = trimmed.length ? trimmed[trimmed.length >> 1] : rawMedian;
        return Math.max(220, Math.min(1200, med));
    }

    rebuildStableHeightModel(snap = false) {
        const root = this.scrollContainer;
        if (!root) return;
        const clientH = root.clientHeight || 0;
        const cw = root.clientWidth || 0;
        const mountedIds = new Set();
        const liveHeights = new Map();

        for (const marker of this.mountedMarkers) {
            const wrapper = this.getTurnWrapperForMarker(marker);
            if (!wrapper?.isConnected) continue;
            const h = this.measureHydratedTurnHeight(wrapper, marker.id);
            if (Number.isFinite(h)) {
                mountedIds.add(marker.id);
                liveHeights.set(marker.id, h);
                this.measuredTurnHeights.set(marker.id, h);
            }
        }

        if (this.cachedContentWidth > 0 && cw > 0 && Math.abs(cw - this.cachedContentWidth) > 24) {
            const scale = Math.max(0.65, Math.min(1.5, this.cachedContentWidth / cw));
            for (const [k, v] of this.measuredTurnHeights.entries()) {
                if (!mountedIds.has(k) && Number.isFinite(v)) {
                    this.measuredTurnHeights.set(k, Math.max(60, v * scale));
                }
            }
            snap = true;
        }
        if (cw > 0) this.cachedContentWidth = cw;

        const fallbackH = this.computeFallbackTurnHeight();
        const N = this.markers.length;
        const prefix = new Array(N);
        const heights = new Array(N);
        let y = this.hasMeasuredTopPad ? this.topPadPx : 0;
        for (let i = 0; i < N; i++) {
            const id = this.markers[i].id;
            const h = liveHeights.get(id) ?? this.measuredTurnHeights.get(id) ?? fallbackH;
            prefix[i] = y;
            heights[i] = h;
            y += h;
        }
        this.stablePrefixOffsets = prefix;
        this.stableTurnHeights = heights;
        const bottomPad = this.hasMeasuredBottomPad ? this.bottomPadPx : 140;
        this.stableHeightTarget = N > 0
            ? Math.max(clientH, y + bottomPad)
            : Math.max(clientH, root.scrollHeight || 0);

        if (snap || !this.stableHeightDisplay) {
            this.stableHeightDisplay = this.stableHeightTarget;
            if (this.stableHeightRafId !== null) {
                try { cancelAnimationFrame(this.stableHeightRafId); } catch {}
                this.stableHeightRafId = null;
            }
        } else if (!this.customScrollbarDragging && Math.abs(this.stableHeightTarget - this.stableHeightDisplay) >= 1) {
            this.scheduleStableHeightDamp();
        }
    }

    scheduleStableHeightDamp() {
        if (this.stableHeightRafId !== null) return;
        this.stableHeightRafId = requestAnimationFrame(() => {
            this.stableHeightRafId = null;
            if (this.customScrollbarDragging) return;
            const diff = this.stableHeightTarget - this.stableHeightDisplay;
            if (Math.abs(diff) < 1) {
                this.stableHeightDisplay = this.stableHeightTarget;
                this.updateCustomScrollbar();
                return;
            }
            this.stableHeightDisplay += diff * 0.18;
            this.updateCustomScrollbar();
            this.scheduleStableHeightDamp();
        });
    }

    computeStableScrollProgress() {
        const root = this.scrollContainer;
        if (!root) return 0;
        const clientH = root.clientHeight || 0;
        const maxMainScroll = Math.max(0, root.scrollHeight - clientH);
        const scrollTop = root.scrollTop;
        if (maxMainScroll <= 2) return 0;
        if (scrollTop <= 2) return 0;
        if (scrollTop >= maxMainScroll - 2) return 1;
        if (!this.markers.length || !this.stablePrefixOffsets.length || this.stableHeightTarget <= clientH + 1) {
            return Math.max(0, Math.min(1, scrollTop / Math.max(1, maxMainScroll)));
        }
        const rootTop = root.getBoundingClientRect().top;
        let covering = null;
        let lastAbove = null;
        let firstBelow = null;
        for (const marker of this.mountedMarkers) {
            const idx = Number.isInteger(marker.index) ? marker.index : this.markers.indexOf(marker);
            if (idx < 0 || idx >= this.stablePrefixOffsets.length) continue;
            const wrapper = this.getTurnWrapperForMarker(marker);
            if (!wrapper?.isConnected) continue;
            const wr = wrapper.getBoundingClientRect();
            if (wr.height <= 4) continue;
            if (wr.top <= rootTop + 1 && wr.bottom > rootTop + 1) {
                covering = { idx, wr };
                break;
            }
            if (wr.bottom <= rootTop + 1) {
                if (!lastAbove || idx > lastAbove.idx) lastAbove = { idx, wr };
            } else if (!firstBelow || idx < firstBelow.idx) {
                firstBelow = { idx, wr };
            }
        }
        const sMax = Math.max(1, this.stableHeightTarget - clientH);
        let sVirtual;
        if (covering) {
            const u = Math.max(0, Math.min(1, (rootTop - covering.wr.top) / Math.max(1, covering.wr.height)));
            sVirtual = this.stablePrefixOffsets[covering.idx] + u * this.stableTurnHeights[covering.idx];
        } else if (firstBelow && firstBelow.idx === 0) {
            const gap = Math.max(0, firstBelow.wr.top - rootTop);
            sVirtual = Math.max(0, this.stablePrefixOffsets[0] - gap);
        } else if (lastAbove && firstBelow) {
            const endAbove = this.stablePrefixOffsets[lastAbove.idx] + this.stableTurnHeights[lastAbove.idx];
            const startBelow = this.stablePrefixOffsets[firstBelow.idx];
            const pxSpan = Math.max(1, firstBelow.wr.top - lastAbove.wr.bottom);
            const t = Math.max(0, Math.min(1, (rootTop - lastAbove.wr.bottom) / pxSpan));
            sVirtual = endAbove + t * (startBelow - endAbove);
        } else if (lastAbove && lastAbove.idx === this.markers.length - 1) {
            const endLast = this.stablePrefixOffsets[lastAbove.idx] + this.stableTurnHeights[lastAbove.idx];
            sVirtual = Math.min(sMax, endLast + Math.max(0, rootTop - lastAbove.wr.bottom));
        } else {
            return Math.max(0, Math.min(1, scrollTop / Math.max(1, maxMainScroll)));
        }
        return Math.max(0, Math.min(1, sVirtual / sMax));
    }

    computeMarkerJumpProgress(targetId, focusOffset = 0) {
        const root = this.scrollContainer;
        const marker = this.markerMap.get(targetId);
        if (!root || !marker || !this.markers.length) return this.customScrollbarCurrentP;
        const idx = Number.isInteger(marker.index) ? marker.index : this.markers.indexOf(marker);
        if (idx <= 0) return 0;
        if (idx >= this.markers.length - 1) return 1;
        const clientH = root.clientHeight || 0;
        const sMax = Math.max(1, this.stableHeightTarget - clientH);
        if (idx >= this.stablePrefixOffsets.length || this.stableHeightTarget <= clientH + 1) {
            return Math.max(0, Math.min(1, marker.baseN ?? marker.n ?? 0));
        }
        let anchorOffsetWithinTurn = 16;
        if (marker.element?.isConnected) {
            const wrapper = this.getTurnWrapperForMarker(marker);
            const anchor = this.resolveTurnScrollAnchor(marker.element) || marker.element;
            if (wrapper?.isConnected && anchor?.isConnected) {
                const raw = anchor.getBoundingClientRect().top - wrapper.getBoundingClientRect().top;
                if (Number.isFinite(raw) && raw >= 0 && raw < 200) anchorOffsetWithinTurn = raw;
            }
        }
        const sTarget = Math.max(0, this.stablePrefixOffsets[idx] + anchorOffsetWithinTurn - focusOffset);
        return Math.max(0, Math.min(1, sTarget / sMax));
    }

    resolveScrollTopForVirtualRatio(p, wantMeta = false) {
        const root = this.scrollContainer;
        if (!root) return wantMeta ? null : NaN;
        const clamped = Math.max(0, Math.min(1, Number(p) || 0));
        const clientH = root.clientHeight || 0;
        const maxMainScroll = Math.max(0, root.scrollHeight - clientH);
        if (clamped <= 0.002) return wantMeta ? { mounted: true, top: 0 } : 0;
        if (clamped >= 0.998) return wantMeta ? { mounted: true, top: maxMainScroll } : maxMainScroll;
        if (!this.markers.length || !this.stablePrefixOffsets.length || this.stableHeightTarget <= clientH + 1) {
            const top = Math.max(0, Math.min(maxMainScroll, clamped * maxMainScroll));
            return wantMeta ? { mounted: false, top } : top;
        }
        const sMax = Math.max(0, this.stableHeightTarget - clientH);
        const sTarget = clamped * sMax;
        const idx = Math.max(0, Math.min(this.markers.length - 1, this.upperBound(this.stablePrefixOffsets, sTarget)));
        const h = Math.max(1, this.stableTurnHeights[idx] || 1);
        const u = Math.max(0, Math.min(1, (sTarget - this.stablePrefixOffsets[idx]) / h));
        const marker = this.markers[idx];
        if (marker?.element?.isConnected) {
            const wrapper = this.getTurnWrapperForMarker(marker);
            if (wrapper?.isConnected) {
                const rootRect = root.getBoundingClientRect();
                const wr = wrapper.getBoundingClientRect();
                const top = Math.max(0, Math.min(maxMainScroll, (wr.top - rootRect.top + root.scrollTop) + u * wr.height));
                return wantMeta ? { mounted: true, top } : top;
            }
        }
        const keys = marker ? this.getMarkerNavigationKeys(marker) : [];
        if (keys.length) {
            const frame = this.getScrollFrame();
            const result = this.requestVirtualOffset(keys);
            if (result?.accepted && Number.isFinite(result.offset) && frame && this.framesEqual(frame, result.frame)) {
                const itemH = (Number.isFinite(result.height) && result.height > 0) ? result.height : h;
                const top = Math.max(0, Math.min(maxMainScroll, result.offset + u * itemH));
                return wantMeta ? { mounted: false, top } : top;
            }
        }
        const fallback = Math.max(0, Math.min(maxMainScroll, clamped * maxMainScroll));
        return wantMeta ? { mounted: false, top: fallback } : fallback;
    }

    scrollToVirtualRatio(p) {
        const root = this.scrollContainer;
        if (!root) return;
        const targetTop = this.resolveScrollTopForVirtualRatio(p, false);
        if (Number.isFinite(targetTop) && Math.abs(targetTop - root.scrollTop) > 0.5) {
            root.scrollTop = targetTop;
        }
    }

    injectCustomScrollbar() {
        try {
            let rail = document.querySelector('.chatgpt-tl-scrollbar');
            if (!rail) {
                rail = document.createElement('div');
                rail.className = 'chatgpt-tl-scrollbar';
                rail.setAttribute('aria-hidden', 'true');
                const thumb = document.createElement('div');
                thumb.className = 'chatgpt-tl-scrollbar-thumb';
                rail.appendChild(thumb);
                document.body.appendChild(rail);
            }
            const thumb = rail.querySelector('.chatgpt-tl-scrollbar-thumb');
            if (!rail.isConnected || !thumb) return false;
            this.ui.customScrollbar = rail;
            this.ui.customScrollbarThumb = thumb;
            this.attachCustomScrollbarListeners();
            return true;
        } catch {
            return false;
        }
    }

    attachCustomScrollbarListeners() {
        const rail = this.ui.customScrollbar;
        const thumb = this.ui.customScrollbarThumb;
        if (!rail || !thumb) return;
        this.detachCustomScrollbarListeners();
        this.onCustomScrollbarEnter = () => {
            this.customScrollbarHovering = true;
            this.revealCustomScrollbar();
        };
        this.onCustomScrollbarLeave = () => {
            this.customScrollbarHovering = false;
            this.scheduleCustomScrollbarIdle();
        };
        this.onCustomScrollbarWheel = (ev) => {
            if (!this.scrollContainer) return;
            try { ev.preventDefault(); } catch {}
            this.scrollContainer.scrollTop += ev.deltaY || 0;
            this.scheduleScrollSync(true);
        };
        this.onCustomScrollbarThumbDown = (ev) => {
            if (typeof ev.button === 'number' && ev.button !== 0) return;
            if (!this.scrollContainer || !this.ui.customScrollbar) return;
            try { ev.preventDefault(); ev.stopPropagation(); } catch {}
            this.cancelVirtualJump();
            this.activeTargetHoldId = null;
            this.activeTargetHoldUntil = 0;
            this.lockVirtualAnchoring(this.scrollContainer);
            this.customScrollbarDragging = true;
            this.customScrollbarDragStartY = ev.clientY;
            this.customScrollbarDragStartThumbY = this.customScrollbarCurrentThumbY;
            this.customScrollbarDragP = this.customScrollbarCurrentP;
            rail.classList.add('dragging');
            this.revealCustomScrollbar();
            try { thumb.setPointerCapture(ev.pointerId); } catch {}
            this.onCustomScrollbarMove = (e) => this.handleCustomScrollbarDrag(e);
            this.onCustomScrollbarUp = () => this.endCustomScrollbarDrag();
            this.onCustomScrollbarCancel = () => this.endCustomScrollbarDrag();
            window.addEventListener('pointermove', this.onCustomScrollbarMove);
            window.addEventListener('pointerup', this.onCustomScrollbarUp, { once: true });
            window.addEventListener('pointercancel', this.onCustomScrollbarCancel, { once: true });
        };
        this.onCustomScrollbarRailDown = (ev) => {
            if (ev.target === thumb || (typeof ev.button === 'number' && ev.button !== 0)) return;
            if (!this.scrollContainer || !this.ui.customScrollbar) return;
            try { ev.preventDefault(); ev.stopPropagation(); } catch {}
            const railRect = rail.getBoundingClientRect();
            const thumbH = this.customScrollbarCurrentThumbH || 32;
            const maxThumbY = Math.max(1, railRect.height - thumbH);
            const targetY = Math.max(0, Math.min(maxThumbY, ev.clientY - railRect.top - thumbH / 2));
            const clickP = targetY / maxThumbY;
            this.startVirtualRatioGlide(clickP);
        };
        try {
            rail.addEventListener('pointerenter', this.onCustomScrollbarEnter);
            rail.addEventListener('pointerleave', this.onCustomScrollbarLeave);
            rail.addEventListener('wheel', this.onCustomScrollbarWheel, { passive: false });
            thumb.addEventListener('pointerdown', this.onCustomScrollbarThumbDown);
            rail.addEventListener('pointerdown', this.onCustomScrollbarRailDown);
        } catch {}
    }

    detachCustomScrollbarListeners() {
        const rail = this.ui.customScrollbar;
        const thumb = this.ui.customScrollbarThumb;
        if (rail && this.onCustomScrollbarEnter) { try { rail.removeEventListener('pointerenter', this.onCustomScrollbarEnter); } catch {} }
        if (rail && this.onCustomScrollbarLeave) { try { rail.removeEventListener('pointerleave', this.onCustomScrollbarLeave); } catch {} }
        if (rail && this.onCustomScrollbarWheel) { try { rail.removeEventListener('wheel', this.onCustomScrollbarWheel); } catch {} }
        if (thumb && this.onCustomScrollbarThumbDown) { try { thumb.removeEventListener('pointerdown', this.onCustomScrollbarThumbDown); } catch {} }
        if (rail && this.onCustomScrollbarRailDown) { try { rail.removeEventListener('pointerdown', this.onCustomScrollbarRailDown); } catch {} }
        this.onCustomScrollbarEnter = this.onCustomScrollbarLeave = this.onCustomScrollbarWheel = null;
        this.onCustomScrollbarThumbDown = this.onCustomScrollbarRailDown = null;
    }

    handleCustomScrollbarDrag(e) {
        if (!this.customScrollbarDragging || !this.scrollContainer) return;
        try { e.preventDefault(); } catch {}
        const trackH = this.customScrollbarTrackH || 1;
        const thumbH = this.customScrollbarCurrentThumbH || 32;
        const maxThumbY = Math.max(0, trackH - thumbH);
        const deltaY = e.clientY - this.customScrollbarDragStartY;
        const nextY = Math.max(0, Math.min(maxThumbY, this.customScrollbarDragStartThumbY + deltaY));
        const dragP = maxThumbY > 0 ? nextY / maxThumbY : 0;
        this.customScrollbarDragP = dragP;
        this.customScrollbarPendingP = dragP;
        this.updateCustomScrollbar();
        if (this.customScrollbarDragRafId === null) {
            this.customScrollbarDragRafId = requestAnimationFrame(() => {
                this.customScrollbarDragRafId = null;
                if (!this.customScrollbarDragging || this.customScrollbarPendingP === null) return;
                const p = this.customScrollbarPendingP;
                this.customScrollbarPendingP = null;
                this.scrollToVirtualRatio(p);
            });
        }
    }

    endCustomScrollbarDrag() {
        const wasDragging = this.customScrollbarDragging;
        this.customScrollbarDragging = false;
        this.customScrollbarPendingP = null;
        if (this.customScrollbarDragRafId !== null) {
            try { cancelAnimationFrame(this.customScrollbarDragRafId); } catch {}
            this.customScrollbarDragRafId = null;
        }
        if (this.onCustomScrollbarMove) { try { window.removeEventListener('pointermove', this.onCustomScrollbarMove); } catch {} }
        if (this.onCustomScrollbarUp) { try { window.removeEventListener('pointerup', this.onCustomScrollbarUp); } catch {} }
        if (this.onCustomScrollbarCancel) { try { window.removeEventListener('pointercancel', this.onCustomScrollbarCancel); } catch {} }
        this.onCustomScrollbarMove = this.onCustomScrollbarUp = this.onCustomScrollbarCancel = null;
        if (this.ui.customScrollbar) {
            try { this.ui.customScrollbar.classList.remove('dragging'); } catch {}
        }
        if (wasDragging) {
            this.unlockVirtualAnchoring();
            this.scheduleCustomScrollbarIdle();
            this.rebuildStableHeightModel();
            this.scheduleScrollSync();
        }
    }

    syncCustomScrollbarBinding() {
        const useCustom = this.isVirtualizedThreadScroller(this.scrollContainer);
        if (useCustom && this.injectCustomScrollbar()) {
            if (this._scrollbarHiddenEl && this._scrollbarHiddenEl !== this.scrollContainer) {
                this.releaseNativeScrollbarHide();
            }
            try {
                this.scrollContainer.setAttribute('data-cgpt-tl-hide-scrollbar', '1');
                this._scrollbarHiddenEl = this.scrollContainer;
            } catch {}
            try { this.ui.timelineBar?.removeAttribute('data-native-scrollbar'); } catch {}
            if (typeof ResizeObserver === 'function') {
                if (!this.scrollContainerResizeObserver) {
                    this.scrollContainerResizeObserver = new ResizeObserver(() => {
                        this.rebuildStableHeightModel();
                        this.updateCustomScrollbar();
                    });
                }
                try {
                    this.scrollContainerResizeObserver.disconnect();
                    this.scrollContainerResizeObserver.observe(this.scrollContainer);
                } catch {}
            }
            this.updateCustomScrollbar();
            return;
        }
        // Fallback for legacy non-virtualized layouts (or if custom scrollbar failed to mount)
        this.releaseNativeScrollbarHide();
        this.removeCustomScrollbar();
        try { this.ui.timelineBar?.setAttribute('data-native-scrollbar', 'visible'); } catch {}
    }

    releaseNativeScrollbarHide() {
        if (this._scrollbarHiddenEl) {
            try { this._scrollbarHiddenEl.removeAttribute('data-cgpt-tl-hide-scrollbar'); } catch {}
            this._scrollbarHiddenEl = null;
        }
    }

    removeCustomScrollbar() {
        this.endCustomScrollbarDrag();
        this.detachCustomScrollbarListeners();
        if (this.customScrollbarIdleTimer) {
            try { clearTimeout(this.customScrollbarIdleTimer); } catch {}
            this.customScrollbarIdleTimer = null;
        }
        try { this.ui.customScrollbar?.remove(); } catch {}
        this.ui.customScrollbar = null;
        this.ui.customScrollbarThumb = null;
        this.customScrollbarVisible = false;
        this.customScrollbarHovering = false;
        this.customScrollbarLastRect = { left: -1, top: -1, height: -1 };
    }

    revealCustomScrollbar() {
        if (!this.ui.customScrollbar || !this.customScrollbarVisible) return;
        this.ui.customScrollbar.classList.add('visible');
        this.ui.customScrollbar.classList.remove('idle');
        this.scheduleCustomScrollbarIdle();
    }

    scheduleCustomScrollbarIdle() {
        if (this.customScrollbarIdleTimer) {
            try { clearTimeout(this.customScrollbarIdleTimer); } catch {}
            this.customScrollbarIdleTimer = null;
        }
        if (!this.ui.customScrollbar || !this.customScrollbarVisible || this.customScrollbarDragging || this.customScrollbarHovering) return;
        this.customScrollbarIdleTimer = setTimeout(() => {
            this.customScrollbarIdleTimer = null;
            if (!this.ui.customScrollbar || !this.customScrollbarVisible || this.customScrollbarDragging || this.customScrollbarHovering) return;
            this.ui.customScrollbar.classList.remove('visible');
            this.ui.customScrollbar.classList.add('idle');
        }, this.customScrollbarIdleDelay);
    }

    positionCustomScrollbar() {
        const rail = this.ui.customScrollbar;
        const root = this.scrollContainer;
        if (!rail || !root?.isConnected) return 0;
        const rect = root.getBoundingClientRect();
        const topInset = Math.max(4, this.detectStickyHeaderHeight());
        const bottomInset = 4;
        const left = Math.round(rect.right - 12);
        const top = Math.round(rect.top + topInset);
        const height = Math.max(0, Math.round(rect.height - topInset - bottomInset));
        const prev = this.customScrollbarLastRect;
        if (prev.left !== left || prev.top !== top || prev.height !== height) {
            rail.style.left = `${left}px`;
            rail.style.top = `${top}px`;
            rail.style.height = `${height}px`;
            this.customScrollbarLastRect = { left, top, height };
        }
        this.customScrollbarTrackH = height;
        return height;
    }

    updateCustomScrollbar() {
        const rail = this.ui.customScrollbar;
        const thumb = this.ui.customScrollbarThumb;
        const root = this.scrollContainer;
        if (!rail || !thumb || !root?.isConnected) return;
        const railH = this.positionCustomScrollbar();
        const clientH = root.clientHeight || 0;
        const maxMainScroll = Math.max(0, root.scrollHeight - clientH);
        const stableH = Math.max(clientH, this.stableHeightDisplay || this.stableHeightTarget || root.scrollHeight || 0);
        const isScrollable = (stableH > clientH + 4) || (maxMainScroll > 4);
        if (!isScrollable || railH <= 0) {
            this.customScrollbarVisible = false;
            rail.classList.remove('visible', 'idle');
            if (this.customScrollbarIdleTimer) {
                try { clearTimeout(this.customScrollbarIdleTimer); } catch {}
                this.customScrollbarIdleTimer = null;
            }
            return;
        }
        const wasHidden = !this.customScrollbarVisible;
        this.customScrollbarVisible = true;
        if (wasHidden) this.revealCustomScrollbar();

        let p;
        if (this.customScrollbarDragging) {
            p = this.customScrollbarDragP;
        } else if (this.customScrollbarJumpOverrideP !== null) {
            p = this.customScrollbarJumpOverrideP;
        } else {
            p = this.computeStableScrollProgress();
        }
        this.customScrollbarCurrentP = Math.max(0, Math.min(1, p));
        const ratioVisible = Math.min(1, clientH / Math.max(1, clientH, stableH));
        const thumbH = Math.round(Math.max(32, Math.min(railH, railH * ratioVisible)));
        const maxThumbY = Math.max(0, railH - thumbH);
        const thumbY = this.customScrollbarCurrentP * maxThumbY;
        if (thumbH !== this.customScrollbarCurrentThumbH) {
            thumb.style.height = `${thumbH}px`;
            this.customScrollbarCurrentThumbH = thumbH;
        }
        this.customScrollbarCurrentThumbY = thumbY;
        thumb.style.transform = `translateY(${thumbY.toFixed(2)}px)`;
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
        if (!fullText) {
            tip.setAttribute('aria-hidden', 'true');
            return;
        }
        try {
            const id = dot.dataset.targetTurnId;
            if (id && this.starred.has(id)) {
                fullText = `★ ${fullText}`;
            }
        } catch {}
        const p = this.computePlacementInfo(dot);
        const layout = this.truncateToThreeLines(fullText, p.width, true);
        tip.textContent = layout.text;
        this.placeTooltipAt(dot, p.placement, layout.width || p.width, layout.height);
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
        const boxGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-box', 6);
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
        if (!fullText) {
            this.hideTooltip(true);
            return;
        }
        try {
            const id = dot.dataset.targetTurnId;
            if (id && this.starred.has(id)) fullText = `★ ${fullText}`;
        } catch {}
        const p = this.computePlacementInfo(dot);
        const layout = this.truncateToThreeLines(fullText, p.width, true);
        tip.textContent = layout.text;
        this.placeTooltipAt(dot, p.placement, layout.width || p.width, layout.height);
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

    syncTimelineTrackToMain(cachedPairs = null) {
        if (this.sliderDragging) return; // do not override when user drags slider
        if (!this.ui.track || !this.scrollContainer || !this.contentHeight) return;
        const maxScroll = Math.max(0, this.contentHeight - (this.ui.track.clientHeight || 0));
        // During an active jump, track the target marker ratio smoothly instead
        // of bouncing around as ChatGPT swaps virtualized rows.
        if (this.virtualJumpActive && this.virtualJumpTargetId) {
            const targetMarker = this.markerMap.get(this.virtualJumpTargetId);
            if (targetMarker) {
                const targetRatio = Math.max(0, Math.min(1, targetMarker.baseN ?? targetMarker.n ?? 0));
                const jumpTarget = Math.round(targetRatio * maxScroll);
                if (Math.abs((this.ui.track.scrollTop || 0) - jumpTarget) > 1) {
                    this.ui.track.scrollTop = jumpTarget;
                }
                return;
            }
        }
        const scrollTop = this.scrollContainer.scrollTop;
        const maxMainScroll = Math.max(0, this.scrollContainer.scrollHeight - this.scrollContainer.clientHeight);
        let r;
        if (maxMainScroll <= 0) {
            r = 0;
        } else {
            const focusOffset = this.getScrollFocusOffset();
            const baseRef = focusOffset + 2;
            const ref = scrollTop + baseRef;
            const pairs = cachedPairs || this.getMountedMarkerPairs(null, focusOffset);
            if (!pairs.length) {
                r = Math.max(0, Math.min(1, scrollTop / maxMainScroll));
            } else {
                const firstPair = pairs[0];
                const lastPair = pairs[pairs.length - 1];
                if (ref < firstPair.position) {
                    if (firstPair.markerIndex > 0) {
                        const span = Math.max(1, firstPair.position - baseRef);
                        const progress = Math.max(0, Math.min(1, (ref - baseRef) / span));
                        r = Math.max(0, Math.min(1, firstPair.ratio * progress));
                    } else {
                        r = 0;
                    }
                } else if (ref > lastPair.position && lastPair.markerIndex < this.markers.length - 1) {
                    const endRef = Math.max(lastPair.position + 1, maxMainScroll + baseRef);
                    const progress = Math.max(0, Math.min(1, (ref - lastPair.position) / (endRef - lastPair.position)));
                    r = Math.max(0, Math.min(1, lastPair.ratio + (1 - lastPair.ratio) * progress));
                } else if (ref > lastPair.position) {
                    r = Math.max(0, Math.min(1, lastPair.ratio));
                } else {
                    const livePositions = pairs.map(pair => pair.position);
                    const visualRatios = pairs.map(pair => pair.ratio);
                    r = InitialJumpUtils.mapLiveReferenceToVisualRatio({
                        livePositions,
                        visualRatios,
                        referenceY: ref
                    });
                }
            }
        }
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
            // Reconcile without nuking reused dots inside [start, end]
            for (let i = 0; i < len; i++) {
                if (i >= start && i <= end) continue;
                const m = this.markers[i];
                if (m && m.dotElement) { try { m.dotElement.remove(); } catch {} m.dotElement = null; }
            }
        }

        // Reconcile dots in [start, end] while preserving visual DOM order
        // (for keyboard Tab / screen-reader navigation) without touching
        // already-ordered reused nodes (so hover/focus/long-press stay intact).
        let cursor = this.ui.trackContent.firstElementChild;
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
                this.ui.trackContent.insertBefore(dot, cursor || null);
            } else {
                const dot = marker.dotElement;
                try { dot.style.setProperty('--n', String(marker.n || 0)); } catch {}
                if (this.usePixelTop) {
                    dot.style.top = `${Math.round(this.yPositions[i])}px`;
                }
                try {
                    dot.classList.toggle('starred', !!marker.starred);
                    dot.setAttribute('aria-pressed', marker.starred ? 'true' : 'false');
                } catch {}
                if (dot === cursor) {
                    cursor = cursor.nextElementSibling;
                } else {
                    this.ui.trackContent.insertBefore(dot, cursor || null);
                }
            }
        }
        if (localVersion !== this.markersVersion) return; // stale pass, abort
        this.visibleRange = { start, end };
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
        this.ui.sliderHandle.style.transform = `translateY(${top}px)`;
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
        if (!this.sliderDragging || !this.ui.timelineBar || !this.ui.track || !this.ui.slider) return;
        try { e.preventDefault(); } catch {}
        const barRect = this.ui.timelineBar.getBoundingClientRect();
        const barH = barRect.height || 0;
        const railRect = this.ui.slider.getBoundingClientRect();
        const railLen = railRect.height || Math.max(120, Math.min(240, Math.floor(barH * 0.45)));
        const handleH = this.ui.sliderHandle.getBoundingClientRect().height || 22;
        const maxTop = Math.max(0, railLen - handleH);
        const delta = e.clientY - this.sliderStartClientY;
        const top = Math.max(0, Math.min(maxTop, this.sliderStartOffset + delta));
        const r = (maxTop > 0) ? (top / maxTop) : 0;
        const range = Math.max(1, this.contentHeight - barH);
        this.ui.track.scrollTop = Math.round(r * range);
        this.updateVirtualRangeAndRender();
        this.showSlider();
    }

    endSliderDrag(e) {
        this.sliderDragging = false;
        if (this.onSliderMove) {
            try { window.removeEventListener('pointermove', this.onSliderMove); } catch {}
        }
        if (this.onSliderUp) {
            try { window.removeEventListener('pointerup', this.onSliderUp); } catch {}
        }
        if (this.onSliderCancel) {
            try { window.removeEventListener('pointercancel', this.onSliderCancel); } catch {}
        }
        this.onSliderMove = null;
        this.onSliderUp = null;
        this.onSliderCancel = null;
        this.hideSliderDeferred();
    }

    computePlacementInfo(dot) {
        const tip = this.ui.tooltip || document.body;
        const dotRect = dot.getBoundingClientRect();
        const vw = window.innerWidth;
        const arrowOut = this.getCSSVarNumber(tip, '--timeline-tooltip-arrow-outside', 6);
        const baseGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-visual', 12);
        const boxGap = this.getCSSVarNumber(tip, '--timeline-tooltip-gap-box', 6);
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
            if (!this.measureEl || !this.ui.tooltip) return wantLayout ? { text, width: targetWidth, height: 0 } : text;
            const raw = String(text || '').replace(/\s+/g, ' ').trim();
            const widthPx = Math.max(0, Math.floor(targetWidth));
            const cacheKey = `${widthPx}\u0000${raw}`;
            const cached = this.truncateCache.get(cacheKey);
            if (cached) {
                return wantLayout ? cached : cached.text;
            }
            const tip = this.ui.tooltip;
            const lineH = this.getCSSVarNumber(tip, '--timeline-tooltip-lh', 18);
            const padY = this.getCSSVarNumber(tip, '--timeline-tooltip-pad-y', 10);
            const borderW = this.getCSSVarNumber(tip, '--timeline-tooltip-border-w', 1);
            const singleLineH = Math.round(lineH + 2 * padY + 2 * borderW);
            const maxH = Math.round(3 * lineH + 2 * padY + 2 * borderW);
            const ell = '…';
            const el = this.measureEl;
            el.style.width = `${widthPx}px`;

            // fast path: full text fits within 3 lines
            el.textContent = raw;
            let h = el.offsetHeight;
            let result;
            if (h <= maxH) {
                let fittedW = widthPx;
                // Shrink-wrap single-line tooltips so short prompts don't render
                // as wide empty boxes overlapping ChatGPT's composer controls.
                if (h <= singleLineH + 2) {
                    el.style.width = 'max-content';
                    el.style.maxWidth = `${widthPx}px`;
                    const naturalW = Math.ceil(el.getBoundingClientRect().width) + 2;
                    el.style.maxWidth = 'none';
                    fittedW = Math.max(40, Math.min(widthPx, naturalW));
                    el.style.width = `${fittedW}px`;
                    h = el.offsetHeight;
                }
                result = { text: raw, width: fittedW, height: h };
            } else {
                // binary search longest prefix that fits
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
                result = { text: out, width: widthPx, height: Math.min(h, maxH) };
            }
            if (this.truncateCache.size >= 500) this.truncateCache.clear();
            this.truncateCache.set(cacheKey, result);
            return wantLayout ? result : result.text;
        } catch {
            return wantLayout ? { text, width: targetWidth, height: 0 } : text;
        }
    }

    scheduleScrollSync(fromScroll = false) {
        if (fromScroll) this._pendingScrollReveal = true;
        if (this.scrollRafId !== null) return;
        this.scrollRafId = requestAnimationFrame(() => {
            this.scrollRafId = null;
            const shouldReveal = Boolean(this._pendingScrollReveal);
            this._pendingScrollReveal = false;
            this.recordMountedTurnHeights();
            // Read mounted marker positions ONCE per frame and share across sync + active check
            const pairs = this.scrollContainer ? this.getMountedMarkerPairs() : [];
            this.syncTimelineTrackToMain(pairs);
            this.updateVirtualRangeAndRender();
            this.computeActiveByScroll(pairs);
            this.updateSlider();
            this.updateCustomScrollbar();
            if (shouldReveal) this.revealCustomScrollbar();
        });
    }

    computeActiveByScroll(cachedPairs = null) {
        if (!this.scrollContainer || this.markers.length === 0) return;
        const nowCheck = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowCheck < (this.suppressActiveUntil || 0)) return;
        const scrollTop = this.scrollContainer.scrollTop;
        const focusOffset = this.getScrollFocusOffset();
        const ref = scrollTop + focusOffset + 2;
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
        const atTop = scrollTop <= 2;
        const atBottom = maxScroll > 2 && scrollTop >= maxScroll - 2;
        let activeId;
        if (atTop) {
            activeId = this.markers[0].id;
        } else if (atBottom) {
            // The last prompt may be below the focus line because scrollTop is
            // clamped at the bottom. Without this, the highlight falls back to
            // the second-to-last marker right after jumping to the last one.
            activeId = this.markers[this.markers.length - 1].id;
        } else {
            const pairs = cachedPairs || this.getMountedMarkerPairs(null, focusOffset);
            if (!pairs.length) return;
            const firstPair = pairs[0];
            if (ref < firstPair.position && firstPair.markerIndex > 0) {
                // In virtualized mode, if the top-most mounted marker is still
                // below the focus line, the user is reading the preceding turn's
                // response rather than this future turn.
                activeId = this.markers[firstPair.markerIndex - 1]?.id || firstPair.marker.id;
            } else {
                const positions = pairs.map(pair => pair.position);
                const activeIndex = InitialJumpUtils.selectActiveIndex({
                    positions,
                    referenceY: ref
                });
                activeId = pairs[activeIndex]?.marker.id || this.activeTurnId;
            }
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
        try { this.themeObserver?.disconnect(); } catch {}
        this.themeObserver = null;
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
        if (this.onWindowBlur) { try { window.removeEventListener('blur', this.onWindowBlur); } catch {} this.onWindowBlur = null; }
        if (this.onPageHide) { try { window.removeEventListener('pagehide', this.onPageHide); } catch {} this.onPageHide = null; }
        if (this.onVisibilityChange) { try { document.removeEventListener('visibilitychange', this.onVisibilityChange); } catch {} this.onVisibilityChange = null; }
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
        try { this.ui.slider?.removeEventListener('pointerdown', this.onSliderRailDown); } catch {}
        if (this.onSliderMove) { try { window.removeEventListener('pointermove', this.onSliderMove); } catch {} }
        if (this.onSliderUp) { try { window.removeEventListener('pointerup', this.onSliderUp); } catch {} }
        if (this.onSliderCancel) { try { window.removeEventListener('pointercancel', this.onSliderCancel); } catch {} }
        this.onSliderDown = this.onSliderRailDown = this.onSliderMove = this.onSliderUp = this.onSliderCancel = null;
        this.truncateCache.clear();
        this.cachedHeaderOffset = null;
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
        if (this.stableHeightRafId !== null) {
            try { cancelAnimationFrame(this.stableHeightRafId); } catch {}
            this.stableHeightRafId = null;
        }
        try { this.scrollContainerResizeObserver?.disconnect(); } catch {}
        this.scrollContainerResizeObserver = null;
        try { this.turnHeightObserver?.disconnect(); } catch {}
        this.turnHeightObserver = null;
        this.observedTurnElements.clear();
        this.removeCustomScrollbar();
        try {
            const strayScrollbar = document.querySelector('.chatgpt-tl-scrollbar');
            if (strayScrollbar) strayScrollbar.remove();
        } catch {}
        this.releaseNativeScrollbarHide();
        this.cancelVirtualJump();
        this.activeTargetHoldId = null;
        this.activeTargetHoldUntil = 0;
        this.unlockVirtualAnchoring(true);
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
        this.markerByTurnElKey.clear();
        this.measuredTurnHeights.clear();
        this.stablePrefixOffsets = [];
        this.stableTurnHeights = [];
        this.stableHeightTarget = 0;
        this.stableHeightDisplay = 0;
        this.cachedContentWidth = 0;
        this.fullThread = [];
        this.fullThreadSignature = '';
        this.summaryCache.clear();
        this.activeTurnId = null;
        this.scrollContainer = null;
        this.conversationContainer = null;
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
let currentPathname = location.pathname;
let initTimerId = null;            // cancellable delayed init
let routeCheckIntervalId = null;   // lightweight pathname polling fallback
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
            if (location.pathname !== currentPathname) handleUrlChange();
        }, 400);
    } catch {}
}

function detachRouteListeners() {
    if (!routeListenersAttached) return;
    routeListenersAttached = false;
    try { window.removeEventListener('popstate', handleUrlChange); } catch {}
    try { window.removeEventListener('hashchange', handleUrlChange); } catch {}
    try { if (routeCheckIntervalId) { clearInterval(routeCheckIntervalId); routeCheckIntervalId = null; } } catch {}
}

function initializeTimeline() {
    if (timelineManagerInstance) {
        try { timelineManagerInstance.destroy(); } catch {}
        timelineManagerInstance = null;
    }
    // Remove any leftover UI before creating a new instance
    try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
    try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
    try { document.querySelector('.chatgpt-tl-scrollbar')?.remove(); } catch {}
    try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
    timelineManagerInstance = new TimelineManager();
    timelineManagerInstance.init().catch(err => console.error("Timeline initialization failed:", err));
 }

function handleUrlChange() {
    if (location.pathname === currentPathname) return;
    currentPathname = location.pathname;

    // Cancel any pending init from previous route
    try { if (initTimerId) { clearTimeout(initTimerId); initTimerId = null; } } catch {}

    if (isConversationRoute() && (timelineActive && providerEnabled)) {
        // Delay slightly to allow DOM to settle; re-check path before init
        initTimerId = setTimeout(() => {
            initTimerId = null;
            if (isConversationRoute() && (timelineActive && providerEnabled)) initializeTimeline();
        }, 250);
    } else {
        if (timelineManagerInstance) {
            try { timelineManagerInstance.destroy(); } catch {}
            timelineManagerInstance = null;
        }
        try { document.querySelector('.chatgpt-timeline-bar')?.remove(); } catch {}
        try { document.querySelector('.timeline-left-slider')?.remove(); } catch {}
        try { document.getElementById('chatgpt-timeline-tooltip')?.remove(); } catch {}
    }
}

function startWhenConversationReady() {
    if (!hasChatGPTConversationContent()) return false;
    if (isConversationRoute() && (timelineActive && providerEnabled)) { initializeTimeline(); }
    try { initialObserver.disconnect(); } catch {}
    // Route changes are tracked via popstate/hashchange + lightweight pathname poll
    // instead of observing all document.body mutations during streaming.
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
