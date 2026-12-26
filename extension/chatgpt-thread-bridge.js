// Runs in ChatGPT's MAIN world. The isolated content script cannot read React
// fiber state, but the 2026 app shell keeps the complete active transcript in a
// `rows` (or `entries`) prop on the thread component. This bridge exposes only
// user-message text/IDs through DOM CustomEvents and answers virtualizer
// measurements for timeline clicks. It never calls page APIs or changes chat data.
(function () {
  'use strict';
  if (window.top !== window) return;

  const THREAD_REQUEST = 'timeline-extract-thread';
  const THREAD_RESULT = 'timeline-thread-result';
  const NAV_REQUEST = 'timeline-nav-measure';
  const NAV_RESULT = 'timeline-nav-result';
  const SCROLL_ROOT = '.thread-scroll-container';
  const TURN_SELECTOR = '[data-turn-key], [data-testid^="conversation-turn-"], [data-turn="user"], [data-turn="assistant"]';
  const MESSAGE_SELECTOR = '[data-message-id], [data-chatgpt-search-message-ids]';
  const MAX_ROWS = 20000;
  const MAX_TEXT = 8000;
  const TEXT_BUDGET = 4 * 1024 * 1024;
  let lastThreadRows = null;
  let lastThreadMessages = [];
  let lastThreadRoute = '';

  const value = (object, key) => {
    try { return object && Object.getOwnPropertyDescriptor(object, key)?.value; } catch { return undefined; }
  };
  const prop = (object, key) => {
    for (let i = 0; object && i < 3; i++, object = Object.getPrototypeOf(object)) {
      const found = value(object, key);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 512 && !/\s/.test(id);
  const idList = values => [...new Set(values.filter(validId))].slice(0, 32);
  const route = () => location.origin + location.pathname;

  function ancestors(head) {
    const path = [], visited = new Set();
    for (let fiber = head; fiber && path.length < 640 && !visited.has(fiber); fiber = value(fiber, 'return')) {
      visited.add(fiber);
      path.push(fiber);
    }
    return path;
  }

  function committedPath(node) {
    const property = Object.getOwnPropertyNames(node).find(key => key.startsWith('__reactFiber$'));
    if (!property) return [];
    const head = value(node, property);
    const props = value(node, property.replace('Fiber', 'Props'));
    const alternate = value(head, 'alternate');
    const current = props && value(alternate, 'memoizedProps') === props && value(head, 'memoizedProps') !== props
      ? alternate : head;
    const path = ancestors(current);
    const top = path[path.length - 1];
    const root = value(value(top, 'stateNode'), 'current');
    return root && top !== root ? ancestors(value(current, 'alternate')) : path;
  }

  function visible(element) {
    if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]')) return false;
    if (typeof element.checkVisibility === 'function' &&
        !element.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: false })) return false;
    return getComputedStyle(element).visibility !== 'hidden';
  }

  function mountedIds(nodes) {
    const mounted = new Set();
    for (const node of nodes) {
      mounted.add(node.getAttribute('data-turn-key'));
      for (const message of [node, ...node.querySelectorAll(MESSAGE_SELECTOR)]) {
        const values = [
          message.getAttribute('data-message-id'),
          ...(message.getAttribute('data-chatgpt-search-message-ids') || '').split(/\s+/)
        ];
        for (const id of values) if (validId(id)) mounted.add(id);
      }
    }
    mounted.delete(null);
    return mounted;
  }

  function isTranscript(rows, conversationId, witnesses, owned) {
    if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) return false;
    let matched = false;
    for (let i = 0; i < rows.length; i++) {
      const row = value(rows, i), turn = value(row, 'turn');
      if (!Array.isArray(value(turn, 'items'))) continue;
      const id = value(row, 'conversationId');
      if (id !== conversationId && (id != null || !owned)) return false;
      const messageIds = value(turn, 'messageIds');
      matched ||= witnesses.has(value(row, 'id')) || witnesses.has(value(turn, 'firstServerMessageId')) ||
        (Array.isArray(messageIds) && messageIds.slice(0, 128).some(messageId => witnesses.has(messageId)));
    }
    return matched;
  }

  function conversationId() {
    return /(?:^|\/)c\/([^/?#]+)/.exec(location.pathname)?.[1] || '';
  }

  function transcript(currentConversationId) {
    const main = document.querySelector('main:not([hidden]), [role="main"]:not([hidden])');
    const roots = [...document.querySelectorAll(SCROLL_ROOT), main].filter(Boolean);
    for (const root of roots) {
      if (root.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]')) continue;
      const turns = [...root.querySelectorAll(TURN_SELECTOR)].filter(visible);
      if (!turns.length) continue;
      const seeds = [...new Set([turns[turns.length - 1], turns[0], turns[Math.floor(turns.length / 2)]])];
      const witnesses = mountedIds(seeds);
      let virtualRows;
      for (const node of seeds) {
        for (const fiber of committedPath(node).slice(0, 40)) {
          const props = value(fiber, 'memoizedProps');
          if (value(props, 'conversationId') === currentConversationId) {
            const entries = value(props, 'entries');
            if (isTranscript(entries, currentConversationId, witnesses, true)) return entries;
          }
          const rows = value(props, 'rows');
          if (!virtualRows && typeof value(props, 'getRowKey') === 'function' &&
              isTranscript(rows, currentConversationId, witnesses, false)) {
            virtualRows = rows;
          }
          const list = value(props, 'list');
          const listRows = value(list, 'rows');
          if (!virtualRows && typeof value(list, 'getRowKey') === 'function' &&
              isTranscript(listRows, currentConversationId, witnesses, false)) {
            virtualRows = listRows;
          }
        }
        if (virtualRows) return virtualRows;
      }
    }
    return null;
  }

  function extractEntryText(entry) {
    const editPrompt = value(entry, 'initialEditMessage');
    const raw = typeof editPrompt === 'string' ? editPrompt : value(entry, 'message');
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
      const parts = [];
      for (let i = 0; i < raw.length && parts.length < 32; i++) {
        const part = value(raw, i);
        if (typeof part === 'string') parts.push(part);
        else {
          const text = value(part, 'text');
          if (typeof text === 'string') parts.push(text);
        }
      }
      return parts.join(' ');
    }
    const contentParts = value(value(entry, 'content'), 'parts');
    if (Array.isArray(contentParts)) {
      const parts = [];
      for (let i = 0; i < contentParts.length && parts.length < 32; i++) {
        const part = value(contentParts, i);
        if (typeof part === 'string') parts.push(part);
      }
      return parts.join(' ');
    }
    return '';
  }

  function hasEntryAttachment(entry) {
    const attachments = value(entry, 'attachments');
    if (Array.isArray(attachments) && attachments.length > 0) return true;
    const files = value(entry, 'files');
    if (Array.isArray(files) && files.length > 0) return true;
    const images = value(entry, 'images');
    if (Array.isArray(images) && images.length > 0) return true;
    const contentParts = value(value(entry, 'content'), 'parts');
    if (Array.isArray(contentParts)) {
      for (let i = 0; i < contentParts.length && i < 16; i++) {
        const part = value(contentParts, i);
        if (part && typeof part === 'object') return true;
      }
    }
    return false;
  }

  function projectUserMessages(rows) {
    const messages = [];
    let budget = TEXT_BUDGET;
    for (let i = 0; i < rows.length; i++) {
      const row = value(rows, i), turn = value(row, 'turn'), entries = value(turn, 'items');
      if (!Array.isArray(entries)) continue;
      const firstId = value(turn, 'firstServerMessageId');
      const turnKey = validId(firstId) ? firstId : value(row, 'id');
      for (let n = 0; n < entries.length; n++) {
        const entry = value(entries, n);
        if (value(entry, 'type') !== 'user-message' || value(entry, 'isToolOutput')) continue;
        const text = extractEntryText(entry);
        const ids = idList([value(entry, 'serverMessageId'), value(entry, 'messageId')]);
        if (!ids.length && !validId(turnKey)) continue;
        const limit = Math.min(MAX_TEXT, Math.max(160, budget));
        const excerpt = text.slice(0, limit);
        budget -= excerpt.length;
        const item = {
          role: 'user',
          turnKey: validId(turnKey) ? turnKey : '',
          ids,
          text: excerpt,
          truncated: excerpt.length < text.length
        };
        if (!excerpt.trim() && hasEntryAttachment(entry)) item.hasAttachment = true;
        messages.push(item);
      }
    }
    return messages;
  }

  function frameOf(scroller) {
    const rect = scroller.getBoundingClientRect();
    return [scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight, scroller.clientWidth, rect.top, rect.left];
  }

  function virtualOffset(main, requestedKeys) {
    const rows = [...main.querySelectorAll('[data-virtualized-turn] [data-turn-key]')].filter(node =>
      !node.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"]'));
    const seed = rows[rows.length - 1];
    const scroller = seed?.closest(SCROLL_ROOT);
    if (!scroller?.clientHeight) return null;
    const frame = frameOf(scroller);
    const anchors = new Map();
    const sampledRows = rows.length <= 12
      ? rows
      : [...new Set([...rows.slice(0, 4), ...rows.slice(-8)])];
    for (const node of sampledRows) {
      if (node.closest(SCROLL_ROOT) !== scroller) continue;
      const rect = node.closest('[data-virtualized-turn]').getBoundingClientRect();
      if (rect.height > 4) {
        anchors.set(node.getAttribute('data-turn-key'), {
          top: frame[0] + rect.top - frame[4] - scroller.clientTop,
          height: rect.height
        });
      }
    }
    if (!anchors.size) return null;
    const requested = new Set(requestedKeys);
    const property = Object.getOwnPropertyNames(seed).find(key => key.startsWith('__reactFiber$'));
    const head = value(seed, property);
    const hostProps = value(seed, property?.replace('Fiber', 'Props'));
    const alternate = value(head, 'alternate');
    let fiber = hostProps && value(alternate, 'memoizedProps') === hostProps &&
      value(head, 'memoizedProps') !== hostProps ? alternate : head;
    for (let depth = 0; fiber && depth < 28; depth++, fiber = value(fiber, 'return')) {
      const props = value(fiber, 'memoizedProps');
      // ChatGPT 2026-12 moved rows/getRowKey into props.list on the inner virtualizer fiber.
      const directList = Array.isArray(value(props, 'rows')) && typeof value(props, 'getRowKey') === 'function';
      const nestedList = value(props, 'list');
      const hasList = directList || (Array.isArray(value(nestedList, 'rows')) && typeof value(nestedList, 'getRowKey') === 'function');
      if (!hasList) continue;
      for (let hook = value(fiber, 'memoizedState'), n = 0; hook && n < 110; n++, hook = value(hook, 'next')) {
        const layout = value(value(hook, 'memoizedState'), 'current');
        const keys = value(layout, 'turnKeys'), offsets = value(layout, 'topOffsetsPx'), heights = value(layout, 'heightsPx');
        const total = value(layout, 'totalHeightPx');
        if (!Number.isFinite(total) || !Array.isArray(keys) || !Array.isArray(offsets) || !Array.isArray(heights) ||
            keys.length !== offsets.length || keys.length !== heights.length || keys.length > MAX_ROWS) continue;
        let offset, matchedHeight, origin, matches = 0, aligned = true;
        for (let i = 0; i < keys.length; i++) {
          const key = value(keys, i), top = value(offsets, i), height = value(heights, i), anchor = anchors.get(key);
          if (requested.has(key)) {
            if (offset !== undefined && Math.abs(offset - top) > 2) { aligned = false; break; }
            offset = top;
            if (Number.isFinite(height) && height > 0) matchedHeight = height;
          }
          if (!anchor || !Number.isFinite(top) || !Number.isFinite(height) || Math.abs(anchor.height - height) > 6) continue;
          const shift = anchor.top - top;
          if (origin !== undefined && Math.abs(shift - origin) > 5) { aligned = false; break; }
          origin = shift;
          matches++;
        }
        if (aligned && matches >= Math.min(2, anchors.size) && Number.isFinite(offset) && offset >= 0 && offset <= total &&
            Math.abs(total + origin - frame[1]) <= Math.max(800, frame[2])) {
          const payload = { accepted: true, offset: offset + origin, frame, layout: 'virtual-turns' };
          if (Number.isFinite(matchedHeight)) payload.height = matchedHeight;
          return payload;
        }
      }
    }
    return null;
  }

  function seek(keys) {
    const main = document.querySelector('main, [role="main"], #thread');
    if (!main) return { accepted: false, reason: 'no-main' };
    const virtual = virtualOffset(main, keys);
    if (virtual) return virtual;
    const selector = '[data-turn-key], [data-turn], [data-message-author-role], [data-content-search-unit-key]';
    const messages = Array.from(main.querySelectorAll(selector)).filter(node =>
      !node.closest('nav, aside, form, [role="dialog"]'));
    const seeds = [main, ...messages.slice(0, 12), ...messages.slice(-6)];
    const queue = [], seenNodes = new Set(), seen = new WeakSet();
    for (let element of seeds) {
      for (let depth = 0; element && depth < 7; element = element.parentElement, depth++) {
        if (seenNodes.has(element)) continue;
        seenNodes.add(element);
        for (const key of Object.getOwnPropertyNames(element)) {
          if (/^__react(Fiber|Props|InternalInstance|Container)\$/.test(key)) {
            queue.push([value(element, key), 0]);
          }
        }
      }
    }
    const start = performance.now();
    const preferred = ['memoizedState', 'memoizedProps', 'ref', 'current', 'return', 'child', 'sibling', 'next',
      'virtualizer', 'virtualizerRef', 'listRef', 'scrollRef', 'value'];
    for (let i = 0; i < queue.length && i < 4500 && performance.now() - start < 12; i++) {
      const [object, depth] = queue[i];
      if (!object || typeof object !== 'object' || object instanceof Node || seen.has(object)) continue;
      seen.add(object);
      const scroller = prop(object, 'scrollElement'), measurements = prop(object, 'measurementsCache');
      const correct = Array.isArray(measurements) && scroller instanceof Element && !scroller.closest(selector) &&
        (scroller.contains(main) || messages.filter(message => scroller.contains(message)).length >= Math.min(2, messages.length || 2));
      if (correct) {
        for (let n = 0; n < Math.min(measurements.length, 100000) && performance.now() - start < 24; n++) {
          const entry = value(measurements, n), key = prop(entry, 'key'), offset = prop(entry, 'start');
          if (!['string', 'number'].includes(typeof key) || !keys.includes(String(key)) || !Number.isFinite(offset)) continue;
          return { accepted: true, offset, frame: frameOf(scroller) };
        }
      }
      if (depth > 17 || queue.length > 14000) continue;
      for (const key of preferred) {
        const next = value(object, key);
        if (next && typeof next === 'object') queue.push([next, depth + 1]);
      }
      let entries;
      try { entries = Object.entries(Object.getOwnPropertyDescriptors(object)); } catch { continue; }
      for (const [key, descriptor] of entries.slice(0, 60)) {
        if (preferred.includes(key) || /^(stateNode|_owner|updateQueue|dependencies|cache|client|session|auth|token|children)$/i.test(key)) continue;
        if (descriptor.value && typeof descriptor.value === 'object' &&
            (/^\d+$/.test(key) || /^(?:.*Ref|.*Virtualizer|list|virtual|scroll|handle|instance)$/i.test(key))) {
          queue.push([descriptor.value, depth + 1]);
        }
      }
    }
    return { accepted: false, reason: 'no-exact-measurement' };
  }

  document.addEventListener(THREAD_REQUEST, event => {
    let messages = [];
    try {
      const currentRoute = route();
      const id = conversationId();
      const rows = id ? transcript(id) : null;
      if (rows) {
        if (rows === lastThreadRows && currentRoute === lastThreadRoute) {
          messages = lastThreadMessages;
        } else {
          messages = projectUserMessages(rows);
          lastThreadRows = rows;
          lastThreadMessages = messages;
          lastThreadRoute = currentRoute;
        }
      } else if (currentRoute !== lastThreadRoute) {
        lastThreadRows = null;
        lastThreadMessages = [];
        lastThreadRoute = currentRoute;
      }
    } catch {}
    try {
      document.dispatchEvent(new CustomEvent(THREAD_RESULT, {
        detail: { route: route(), messages }
      }));
    } catch {}
  });

  document.addEventListener(NAV_REQUEST, event => {
    const detail = event.detail;
    if (!detail || typeof detail.requestId !== 'string' || detail.route !== route() ||
        !Array.isArray(detail.keys) || detail.keys.length > 64 ||
        !detail.keys.every(key => typeof key === 'string' && key.length > 0 && key.length <= 512) ||
        !Number.isFinite(detail.deadline) || Date.now() > detail.deadline ||
        detail.deadline > Date.now() + 2000) return;
    let result;
    try { result = seek(detail.keys); } catch { result = { accepted: false, reason: 'helper-error' }; }
    try {
      document.dispatchEvent(new CustomEvent(NAV_RESULT, {
        detail: { requestId: detail.requestId, route: detail.route, ...result }
      }));
    } catch {}
  });

  try { document.dispatchEvent(new CustomEvent('timeline-thread-bridge-ready')); } catch {}
})();
