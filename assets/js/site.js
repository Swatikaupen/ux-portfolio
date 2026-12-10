/*!
 * site.js: native, dependency-free replacements for the behaviours the
 * portfolio used to get from Webflow's runtime (webflow.js + jQuery):
 *   1. Responsive navbar (.w-nav)
 *   2. Sliders (.w-slider)
 *   3. Lightboxes (.w-lightbox) for images and YouTube videos
 *   4. Interactions: page-load, scroll-into-view, scroll-progress, hover
 *      and click animations, driven by the exported data in
 *      assets/js/interactions-data.js (window.SITE_INTERACTIONS).
 * The original class names are kept so the existing CSS keeps working.
 */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function ready(fn) { if (doc.readyState !== 'loading') fn(); else doc.addEventListener('DOMContentLoaded', fn); }

  /* Breakpoints used by the original site (same as Webflow defaults). */
  var BREAKPOINTS = { main: [992, 1e5], medium: [768, 991], small: [480, 767], tiny: [0, 479] };
  var COLLAPSE_MAX = { all: 1e5, medium: 991, small: 767, tiny: 479, none: -1 };
  function currentBreakpoint() {
    var w = window.innerWidth;
    for (var k in BREAKPOINTS) if (w >= BREAKPOINTS[k][0] && w <= BREAKPOINTS[k][1]) return k;
    return 'main';
  }

  /* ------------------------------------------------------------------ */
  /* Easing                                                              */
  /* ------------------------------------------------------------------ */
  function bezier(p1x, p1y, p2x, p2y) {
    function a(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function b(a1, a2) { return 3 * a2 - 6 * a1; }
    function c(a1) { return 3 * a1; }
    function calc(t, a1, a2) { return ((a(a1, a2) * t + b(a1, a2)) * t + c(a1)) * t; }
    function slope(t, a1, a2) { return 3 * a(a1, a2) * t * t + 2 * b(a1, a2) * t + c(a1); }
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var s = slope(t, p1x, p2x); if (Math.abs(s) < 1e-6) break;
        t -= (calc(t, p1x, p2x) - x) / s;
      }
      return calc(t, p1y, p2y);
    };
  }
  var EASINGS = {
    linear: function (t) { return t; },
    ease: bezier(0.25, 0.1, 0.25, 1),
    easeIn: bezier(0.42, 0, 1, 1),
    easeOut: bezier(0, 0, 0.58, 1),
    easeInOut: bezier(0.42, 0, 0.58, 1),
    inQuad: function (t) { return t * t; },
    outQuad: function (t) { return t * (2 - t); },
    inOutQuad: function (t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; },
    inCubic: function (t) { return t * t * t; },
    outCubic: function (t) { return (--t) * t * t + 1; },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1; },
    inQuart: function (t) { return t * t * t * t; },
    outQuart: function (t) { return 1 - (--t) * t * t * t; },
    inOutQuart: function (t) { return t < 0.5 ? 8 * t * t * t * t : 1 - 8 * (--t) * t * t * t; },
    inQuint: function (t) { return t * t * t * t * t; },
    outQuint: function (t) { return 1 + (--t) * t * t * t * t; },
    inExpo: function (t) { return t === 0 ? 0 : Math.pow(2, 10 * (t - 1)); },
    outExpo: function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    inOutExpo: function (t) { if (t === 0 || t === 1) return t; return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2; },
    inSine: function (t) { return 1 - Math.cos(t * Math.PI / 2); },
    outSine: function (t) { return Math.sin(t * Math.PI / 2); },
    inOutSine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; }
  };
  function easing(name) {
    if (!name) return EASINGS.linear;
    if (EASINGS[name]) return EASINGS[name];
    var m = /^\[?\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\]?$/.exec(name);
    return m ? bezier(+m[1], +m[2], +m[3], +m[4]) : EASINGS.ease;
  }

  /* ------------------------------------------------------------------ */
  /* Per-element animation state                                          */
  /* ------------------------------------------------------------------ */
  var STATE = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function parseInlineTransform(el) {
    var st = {
      move: { x: [0, 'px'], y: [0, 'px'], z: [0, 'px'] },
      scale: { x: 1, y: 1, z: 1 },
      rotate: { x: [0, 'deg'], y: [0, 'deg'], z: [0, 'deg'] },
      skew: { x: [0, 'deg'], y: [0, 'deg'] }
    };
    var t = el.style.transform || '';
    var m;
    if ((m = /translate3d\(\s*([-\d.]+)([a-z%]*)\s*,\s*([-\d.]+)([a-z%]*)\s*,\s*([-\d.]+)([a-z%]*)\s*\)/i.exec(t))) {
      st.move.x = [+m[1], m[2] || 'px']; st.move.y = [+m[3], m[4] || 'px']; st.move.z = [+m[5], m[6] || 'px'];
    }
    if ((m = /scale3d\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/i.exec(t))) {
      st.scale.x = +m[1]; st.scale.y = +m[2]; st.scale.z = +m[3];
    }
    ['X', 'Y', 'Z'].forEach(function (ax) {
      var r = new RegExp('rotate' + ax + '\\(\\s*([-\\d.]+)([a-z]*)\\s*\\)', 'i').exec(t);
      if (r) st.rotate[ax.toLowerCase()] = [+r[1], r[2] || 'deg'];
    });
    if ((m = /skew\(\s*([-\d.]+)([a-z]*)\s*,\s*([-\d.]+)([a-z]*)\s*\)/i.exec(t))) {
      st.skew.x = [+m[1], m[2] || 'deg']; st.skew.y = [+m[3], m[4] || 'deg'];
    }
    return st;
  }
  function state(el) {
    var s = STATE ? STATE.get(el) : el.__ixState;
    if (!s) {
      s = { tf: parseInlineTransform(el), tweens: {} };
      if (STATE) STATE.set(el, s); else el.__ixState = s;
    }
    return s;
  }
  function applyTransform(el) {
    var t = state(el).tf;
    var v = 'translate3d(' + t.move.x[0] + t.move.x[1] + ', ' + t.move.y[0] + t.move.y[1] + ', ' + t.move.z[0] + t.move.z[1] + ') ' +
      'scale3d(' + t.scale.x + ', ' + t.scale.y + ', ' + t.scale.z + ') ' +
      'rotateX(' + t.rotate.x[0] + t.rotate.x[1] + ') rotateY(' + t.rotate.y[0] + t.rotate.y[1] + ') rotateZ(' + t.rotate.z[0] + t.rotate.z[1] + ') ' +
      'skew(' + t.skew.x[0] + t.skew.x[1] + ', ' + t.skew.y[0] + t.skew.y[1] + ')';
    el.style.transform = v;
    el.style.webkitTransform = v;
  }
  function unit(u, fallback) {
    if (!u) return fallback;
    u = String(u).toLowerCase();
    return u === 'auto' ? 'auto' : u;
  }
  function currentOpacity(el) {
    var o = el.style.opacity;
    if (o === '') o = window.getComputedStyle(el).opacity;
    return o === '' ? 1 : parseFloat(o);
  }
  function currentSize(el, dim) {
    var inline = el.style[dim];
    if (inline && /px$/.test(inline)) return parseFloat(inline);
    return dim === 'height' ? el.getBoundingClientRect().height : el.getBoundingClientRect().width;
  }
  function autoSize(el, dim) {
    var prev = el.style[dim];
    el.style[dim] = 'auto';
    var v = dim === 'height' ? el.scrollHeight : el.scrollWidth;
    el.style[dim] = prev;
    return v;
  }

  /*
   * Build a "track" for one action item on one element: a function that
   * renders progress p in [0, 1] plus a finaliser. Values not given in the
   * item keep their current value, as in the original runtime.
   */
  function makeTrack(el, item) {
    var c = item.config || {};
    var s = state(el);
    var type = item.actionTypeId;
    if (type === 'STYLE_OPACITY') {
      var from = currentOpacity(el), to = c.value == null ? from : +c.value;
      return { key: 'opacity', render: function (p) { el.style.opacity = from + (to - from) * p; } };
    }
    if (type === 'TRANSFORM_MOVE' || type === 'TRANSFORM_ROTATE' || type === 'TRANSFORM_SKEW') {
      var group = type === 'TRANSFORM_MOVE' ? 'move' : type === 'TRANSFORM_ROTATE' ? 'rotate' : 'skew';
      var defU = group === 'move' ? 'px' : 'deg';
      var axes = group === 'skew' ? ['x', 'y'] : ['x', 'y', 'z'];
      var plan = [];
      axes.forEach(function (ax) {
        var val = c[ax + 'Value'];
        if (val == null) return;
        var cur = s.tf[group][ax];
        var u = unit(c[ax + 'Unit'], defU);
        var start = cur[1] === u ? cur[0] : 0; /* unit change: start from 0 */
        plan.push([ax, start, +val, u]);
      });
      return {
        key: group, render: function (p) {
          plan.forEach(function (a) { s.tf[group][a[0]] = [a[1] + (a[2] - a[1]) * p, a[3]]; });
          applyTransform(el);
        }
      };
    }
    if (type === 'TRANSFORM_SCALE') {
      var splan = [];
      ['x', 'y', 'z'].forEach(function (ax) {
        var val = c[ax + 'Value'];
        if (val == null) return;
        splan.push([ax, s.tf.scale[ax], +val]);
      });
      return {
        key: 'scale', render: function (p) {
          splan.forEach(function (a) { s.tf.scale[a[0]] = a[1] + (a[2] - a[1]) * p; });
          applyTransform(el);
        }
      };
    }
    if (type === 'STYLE_SIZE') {
      var dims = [];
      [['width', 'widthValue', 'widthUnit'], ['height', 'heightValue', 'heightUnit']].forEach(function (d) {
        var u = unit(c[d[2]], 'px');
        if (u === 'auto') { dims.push([d[0], currentSize(el, d[0]), null, 'auto']); return; }
        if (c[d[1]] == null) return;
        dims.push([d[0], u === 'px' ? currentSize(el, d[0]) : parseFloat(el.style[d[0]]) || 0, +c[d[1]], u]);
      });
      return {
        key: 'size', render: function (p) {
          dims.forEach(function (d) {
            if (d[3] === 'auto') {
              if (d[2] == null) d[2] = autoSize(el, d[0]);
              el.style[d[0]] = p >= 1 ? 'auto' : (d[1] + (d[2] - d[1]) * p) + 'px';
            } else {
              el.style[d[0]] = (d[1] + (d[2] - d[1]) * p) + d[3];
            }
          });
        }
      };
    }
    if (type === 'GENERAL_DISPLAY') {
      return { key: 'display', render: function (p) { if (p >= 1) el.style.display = c.value === 'none' ? 'none' : c.value; } };
    }
    if (type === 'STYLE_BACKGROUND_COLOR' || type === 'STYLE_TEXT_COLOR' || type === 'STYLE_BORDER') {
      var prop = type === 'STYLE_BACKGROUND_COLOR' ? 'backgroundColor' : type === 'STYLE_TEXT_COLOR' ? 'color' : 'borderColor';
      var rgba = 'rgba(' + c.rValue + ',' + c.gValue + ',' + c.bValue + ',' + (c.aValue == null ? 1 : c.aValue) + ')';
      return { key: prop, render: function (p) { if (p >= 1) el.style[prop] = rgba; } };
    }
    if (type === 'STYLE_FILTER') {
      return { key: 'filter', render: function (p) { if (p >= 1 && c.filters) el.style.filter = c.filters.map(function (f) { return f.type + '(' + f.value + f.unit + ')'; }).join(' '); } };
    }
    return null;
  }

  /* One tween = one action item on one element, run on requestAnimationFrame. */
  var running = [];
  var rafId = 0;
  function tick(now) {
    rafId = 0;
    for (var i = running.length - 1; i >= 0; i--) {
      var tw = running[i];
      if (tw.cancelled) { running.splice(i, 1); continue; }
      if (tw.start == null) tw.start = now + tw.delay;
      if (now < tw.start) continue;
      if (!tw.track) {
        tw.track = makeTrack(tw.el, tw.item);
        if (!tw.track) { running.splice(i, 1); tw.done(); continue; }
        /* A newer animation on the same property of the same element wins. */
        var tws = state(tw.el).tweens;
        if (tws[tw.track.key] && tws[tw.track.key] !== tw) tws[tw.track.key].cancelled = true;
        tws[tw.track.key] = tw;
      }
      var p = tw.duration > 0 ? Math.min(1, (now - tw.start) / tw.duration) : 1;
      tw.track.render(tw.ease(p));
      if (p >= 1) { running.splice(i, 1); tw.done(); }
    }
    if (running.length) rafId = requestAnimationFrame(tick);
  }
  function tween(el, item, done) {
    var c = item.config || {};
    var tw = {
      el: el, item: item, delay: reduceMotion ? 0 : (+c.delay || 0), duration: reduceMotion ? 0 : (+c.duration || 0),
      ease: easing(c.easing), done: done || function () { }, start: null, track: null
    };
    running.push(tw);
    if (!rafId) rafId = requestAnimationFrame(tick);
    return tw;
  }
  function renderInstant(el, item) {
    var tr = makeTrack(el, item);
    if (!tr) return;
    var tws = state(el).tweens;
    if (tws[tr.key]) tws[tr.key].cancelled = true;
    tr.render(1);
  }

  /* ------------------------------------------------------------------ */
  /* Interactions                                                         */
  /* ------------------------------------------------------------------ */
  function initInteractions() {
    var data = window.SITE_INTERACTIONS;
    if (!data) return;
    var pageId = root.getAttribute('data-page');
    var events = data.events || {};
    var lists = data.actionLists || {};

    function splitId(id) { var i = (id || '').indexOf('|'); return i < 0 ? [null, id] : [id.slice(0, i), id.slice(i + 1)]; }
    function byWid(wid) { return wid ? $all('[data-w-id="' + wid + '"]') : []; }

    /* Elements that trigger an event on this page. */
    function triggersFor(ev) {
      var t = ev.target || {};
      if (t.appliesTo === 'PAGE') return splitId(t.id)[0] === pageId ? [doc.body] : [];
      if (t.appliesTo === 'CLASS' && t.selector) return $all(t.selector);
      var parts = splitId(t.id);
      if (parts[0] && parts[0] !== pageId) return [];
      return byWid(parts[1]);
    }

    /* Elements an action item affects, relative to the trigger element. */
    function targetsFor(item, trigger) {
      var t = (item.config && item.config.target) || {};
      var use = t.useEventTarget;
      if (t.appliesTo === 'TRIGGER_ELEMENT' || (use === true && !t.selector)) return trigger && trigger !== doc.body ? [trigger] : byWid(splitId(t.id)[1]);
      if (t.appliesTo === 'BODY') return [doc.body];
      if (t.selector) {
        if (use === 'CHILDREN' && trigger) return $all(t.selector, trigger);
        if (use === 'SIBLINGS' && trigger && trigger.parentNode) {
          return $all(t.selector, trigger.parentNode).filter(function (n) { return n.parentNode === trigger.parentNode && n !== trigger; });
        }
        if (use === 'PARENT' && trigger) {
          var p = trigger.parentNode;
          while (p && p !== doc) { if (p.matches && p.matches(t.selector)) return [p]; p = p.parentNode; }
          return [];
        }
        if (use === true && trigger && trigger.matches && trigger.matches(t.selector)) return [trigger];
        return $all(t.selector);
      }
      if (t.id) return byWid(splitId(t.id)[1]);
      return trigger && trigger !== doc.body ? [trigger] : [];
    }

    function mqOk(ev) { var mq = ev.mediaQueries; return !mq || !mq.length || mq.indexOf(currentBreakpoint()) >= 0; }

    function applyGroup(group, trigger) {
      (group.actionItems || []).forEach(function (item) {
        targetsFor(item, trigger).forEach(function (el) { renderInstant(el, item); });
      });
    }

    /* Play an action list from a trigger; groups run one after the other. */
    var playToken = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    function play(list, trigger, opts) {
      opts = opts || {};
      var groups = list.actionItemGroups || [];
      if (!groups.length) return;
      var startIdx = 0;
      if (list.useFirstGroupAsInitialState) { applyGroup(groups[0], trigger); startIdx = 1; }
      var token = {};
      if (playToken) {
        var m = playToken.get(trigger) || {};
        m[list.id] = token; playToken.set(trigger, m);
      }
      function alive() { return !playToken || (playToken.get(trigger) || {})[list.id] === token; }
      function runGroup(i) {
        if (!alive()) return;
        if (i >= groups.length) {
          if (opts.loop) runGroup(startIdx);
          return;
        }
        var items = [];
        (groups[i].actionItems || []).forEach(function (item) {
          targetsFor(item, trigger).forEach(function (el) { items.push([el, item]); });
        });
        if (!items.length) { runGroup(i + 1); return; }
        var left = items.length;
        items.forEach(function (pair) {
          tween(pair[0], pair[1], function () { if (--left === 0) runGroup(i + 1); });
        });
      }
      runGroup(startIdx);
    }

    /* Scroll-linked (continuous) actions. */
    var continuous = [];
    function interpolate(group, progress, trigger) {
      var frames = group.continuousActionGroups || [];
      if (!frames.length) return;
      var pct = progress * 100;
      /* Collect per-(element, item id family) keyframes. */
      var byKey = {};
      frames.forEach(function (f) {
        (f.actionItems || []).forEach(function (item) {
          var t = item.config.target || {};
          var k = item.actionTypeId + '|' + (t.selector || t.id || '') + '|' + (t.useEventTarget || '');
          (byKey[k] = byKey[k] || []).push({ kf: f.keyframe, item: item });
        });
      });
      Object.keys(byKey).forEach(function (k) {
        var kfs = byKey[k].sort(function (a, b) { return a.kf - b.kf; });
        var a = kfs[0], b = kfs[kfs.length - 1];
        for (var i = 0; i < kfs.length - 1; i++) {
          if (pct >= kfs[i].kf && pct <= kfs[i + 1].kf) { a = kfs[i]; b = kfs[i + 1]; break; }
        }
        if (pct <= kfs[0].kf) { a = b = kfs[0]; }
        if (pct >= kfs[kfs.length - 1].kf) { a = b = kfs[kfs.length - 1]; }
        var local = a === b ? 1 : (pct - a.kf) / (b.kf - a.kf);
        local = easing(b.item.config.easing)(Math.max(0, Math.min(1, local)));
        targetsFor(a.item, trigger).forEach(function (el) {
          /* Render keyframe a instantly, then move towards keyframe b. */
          renderInstant(el, a.item);
          if (a !== b) { var tr = makeTrack(el, b.item); if (tr) tr.render(local); }
        });
      });
    }
    function scrollProgress(el, cfg) {
      var vh = window.innerHeight;
      var rect = el.getBoundingClientRect();
      var top = rect.top + window.pageYOffset;
      var start = cfg.startsEntering ? top - vh : top;
      var end = cfg.startsExiting ? top : top + rect.height;
      if (cfg.addStartOffset) start += (cfg.addOffsetValue || 0) / 100 * vh;
      if (cfg.addEndOffset) end -= (cfg.endOffsetValue || 0) / 100 * vh;
      start = Math.max(0, start);
      if (end <= start) return 1;
      return Math.max(0, Math.min(1, (window.pageYOffset - start) / (end - start)));
    }
    var contRaf = 0;
    function updateContinuous() {
      contRaf = 0;
      var again = false;
      continuous.forEach(function (c) {
        if (!mqOk(c.ev)) return;
        var target = scrollProgress(c.trigger, c.cfg);
        var smoothing = reduceMotion ? 0 : Math.max(0, Math.min(99, c.cfg.smoothing || 0)) / 100;
        c.value = c.value == null ? target : c.value + (target - c.value) * (1 - smoothing);
        if (Math.abs(c.value - target) > 0.0005) again = true; else c.value = target;
        if (c.last !== c.value) { c.last = c.value; interpolate(c.group, c.value, c.trigger); }
      });
      if (again) contRaf = requestAnimationFrame(updateContinuous);
    }
    function requestContinuous() { if (!contRaf) contRaf = requestAnimationFrame(updateContinuous); }

    /* Scroll-into-view triggers. */
    var inView = [];
    var ivRaf = 0;
    function checkInView() {
      ivRaf = 0;
      var vh = window.innerHeight;
      for (var i = inView.length - 1; i >= 0; i--) {
        var w = inView[i];
        var r = w.el.getBoundingClientRect();
        if (!r.width && !r.height && w.el.offsetParent === null) continue; /* hidden */
        var off = w.cfg.scrollOffsetValue || 0;
        var offPx = (w.cfg.scrollOffsetUnit === 'PX' || w.cfg.scrollOffsetUnit === 'px') ? off : off / 100 * vh;
        var visible = r.top < vh - offPx && r.bottom > 0;
        if (visible && !w.inside) {
          w.inside = true;
          w.fire(w.el);
          inView.splice(i, 1);
        } else if (!visible) {
          w.inside = false;
        }
      }
    }
    function requestInView() { if (!ivRaf) ivRaf = requestAnimationFrame(checkInView); }
    window.addEventListener('scroll', requestInView, { passive: true });
    window.addEventListener('resize', requestInView);
    window.addEventListener('load', requestInView);

    /* Wire up every event. */
    var clickState = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    Object.keys(events).forEach(function (id) {
      var ev = events[id];
      var action = ev.action || {};
      var cfg = action.config || {};
      var list = lists[cfg.actionListId];
      if (!list) return;
      var triggers = triggersFor(ev);
      if (!triggers.length) return;
      var type = ev.eventTypeId;
      var evCfg = ev.config || {};

      if (type === 'SCROLLING_IN_VIEW' || action.actionTypeId === 'GENERAL_CONTINUOUS_ACTION') {
        var cfgs = Array.isArray(ev.config) ? ev.config : [ev.config || {}];
        cfgs.forEach(function (pc) {
          var group = (list.continuousParameterGroups || []).filter(function (g) { return g.id === pc.continuousParameterGroupId; })[0];
          if (!group || group.type !== 'SCROLL_PROGRESS') return;
          triggers.forEach(function (tr) { continuous.push({ ev: ev, cfg: pc, group: group, trigger: tr }); });
        });
        return;
      }

      /* Initial state is applied up front, like the original runtime did. */
      if (list.useFirstGroupAsInitialState && list.actionItemGroups && list.actionItemGroups.length && mqOk(ev)) {
        triggers.forEach(function (tr) { applyGroup(list.actionItemGroups[0], tr); });
      }

      function fire(tr) {
        if (!mqOk(ev)) return;
        var delay = reduceMotion ? 0 : (+evCfg.delay || 0);
        var go = function () { play(list, tr, { loop: !!evCfg.loop }); };
        if (delay) setTimeout(go, delay); else go();
      }

      if (type === 'PAGE_START' || type === 'PAGE_FINISH') {
        if (type === 'PAGE_FINISH' && doc.readyState !== 'complete') window.addEventListener('load', function () { fire(doc.body); });
        else fire(doc.body);
      } else if (type === 'SCROLL_INTO_VIEW') {
        /* Geometry-based (not IntersectionObserver) so that elements clipped by an
           overflow:hidden parent, e.g. headings pushed down for a reveal, still fire. */
        triggers.forEach(function (tr) {
          inView.push({ el: tr, cfg: evCfg, fire: fire, inside: false });
        });
        requestInView();
      } else if (type === 'MOUSE_OVER' || type === 'MOUSE_OUT') {
        var name = type === 'MOUSE_OVER' ? 'mouseenter' : 'mouseleave';
        triggers.forEach(function (tr) { tr.addEventListener(name, function () { fire(tr); }); });
      } else if (type === 'MOUSE_CLICK' || type === 'MOUSE_SECOND_CLICK') {
        /* First click plays MOUSE_CLICK, the second MOUSE_SECOND_CLICK, and so on. */
        var want = type === 'MOUSE_CLICK' ? 'first' : 'second';
        triggers.forEach(function (tr) {
          var cs = clickState ? clickState.get(tr) : tr.__ixClicks;
          if (!cs) {
            cs = { count: 0, first: [], second: [] };
            if (clickState) clickState.set(tr, cs); else tr.__ixClicks = cs;
            tr.addEventListener('click', function () {
              cs.count++;
              var fns = cs.count % 2 === 1 ? cs.first : cs.second;
              fns.forEach(function (fn) { fn(); });
            });
          }
          cs[want].push(function () { fire(tr); });
        });
      }
    });

    if (continuous.length) {
      window.addEventListener('scroll', requestContinuous, { passive: true });
      window.addEventListener('resize', requestContinuous);
      requestContinuous();
    }
    root.className += ' w-mod-ix';
  }

  /* ------------------------------------------------------------------ */
  /* Navbar                                                               */
  /* ------------------------------------------------------------------ */
  function initNav() {
    $all('.w-nav').forEach(function (nav) {
      var menu = nav.querySelector('.w-nav-menu');
      var button = nav.querySelector('.w-nav-button');
      if (!menu || !button) return;
      var home = menu.parentNode;
      var placeholder = doc.createComment('nav-menu');
      home.insertBefore(placeholder, menu);
      var overlay = nav.querySelector('.w-nav-overlay');
      if (!overlay) { overlay = doc.createElement('div'); overlay.className = 'w-nav-overlay'; nav.appendChild(overlay); }
      var duration = reduceMotion ? 0 : parseInt(nav.getAttribute('data-duration') || '400', 10);
      var anim = nav.getAttribute('data-animation') || 'default';
      var open = false;
      button.setAttribute('role', 'button');
      button.setAttribute('tabindex', '0');
      button.setAttribute('aria-label', 'menu');
      button.setAttribute('aria-expanded', 'false');

      function collapsed() {
        var max = COLLAPSE_MAX[nav.getAttribute('data-collapse') || 'medium'];
        return window.innerWidth <= max;
      }
      function setOpen(v) {
        if (v === open) return;
        open = v;
        button.classList.toggle('w--open', open);
        button.setAttribute('aria-expanded', String(open));
        if (open) {
          overlay.appendChild(menu);
          menu.setAttribute('data-nav-menu-open', '');
          overlay.style.display = 'block';
          var h = menu.offsetHeight;
          overlay.style.height = h + 'px';
          if (anim.indexOf('over') === 0) { overlay.style.height = 'auto'; }
          menu.style.transition = 'transform ' + duration + 'ms ease';
          menu.style.transform = anim === 'over-left' ? 'translateX(-100%)' : anim === 'over-right' ? 'translateX(100%)' : 'translateY(-' + h + 'px)';
          void menu.offsetHeight;
          menu.style.transform = 'none';
        } else {
          var hh = menu.offsetHeight;
          menu.style.transform = anim === 'over-left' ? 'translateX(-100%)' : anim === 'over-right' ? 'translateX(100%)' : 'translateY(-' + hh + 'px)';
          setTimeout(function () {
            if (open) return;
            menu.removeAttribute('data-nav-menu-open');
            menu.style.transition = ''; menu.style.transform = '';
            overlay.style.display = 'none'; overlay.style.height = '';
            home.insertBefore(menu, placeholder);
          }, duration);
        }
      }
      button.addEventListener('click', function (e) { e.preventDefault(); setOpen(!open); });
      button.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!open); } });
      menu.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a') && open) setOpen(false); });
      doc.addEventListener('click', function (e) { if (open && !nav.contains(e.target)) setOpen(false); });
      doc.addEventListener('keydown', function (e) { if (open && e.key === 'Escape') setOpen(false); });
      window.addEventListener('resize', function () { if (open && !collapsed()) setOpen(false); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Slider                                                               */
  /* ------------------------------------------------------------------ */
  function initSliders() {
    $all('.w-slider').forEach(function (slider) {
      var mask = slider.querySelector('.w-slider-mask');
      if (!mask) return;
      var slides = $all('.w-slide', mask).filter(function (s) { return s.parentNode === mask; });
      if (!slides.length) return;
      var left = slider.querySelector('.w-slider-arrow-left');
      var right = slider.querySelector('.w-slider-arrow-right');
      var navEl = slider.querySelector('.w-slider-nav');
      var animation = slider.getAttribute('data-animation') || 'slide';
      var duration = reduceMotion ? 0 : parseInt(slider.getAttribute('data-duration') || '500', 10);
      var autoplay = slider.getAttribute('data-autoplay') === 'true';
      var delay = parseInt(slider.getAttribute('data-delay') || '4000', 10);
      var infinite = slider.getAttribute('data-infinite') !== 'false';
      var hideArrows = slider.getAttribute('data-hide-arrows') === 'true';
      var autoMax = parseInt(slider.getAttribute('data-autoplay-limit') || '0', 10);
      var ease = slider.getAttribute('data-easing') || 'ease';
      var cssEase = { ease: 'ease', easeIn: 'ease-in', easeOut: 'ease-out', easeInOut: 'ease-in-out', linear: 'linear' }[ease] || 'ease';
      var index = 0, timer = null, autoCount = 0, hideTimer = null;

      slider.setAttribute('role', 'region');
      slider.setAttribute('aria-label', 'carousel');
      slides.forEach(function (s, i) {
        s.setAttribute('aria-label', (i + 1) + ' of ' + slides.length);
        s.setAttribute('role', 'group');
        if (animation === 'fade' || animation === 'cross' || animation === 'outin') {
          s.style.transition = 'opacity ' + duration + 'ms ' + cssEase;
        } else {
          s.style.transition = 'transform ' + duration + 'ms ' + cssEase;
        }
      });

      var live = doc.createElement('div');
      live.className = 'w-slider-aria-label';
      live.setAttribute('aria-live', 'off');
      live.setAttribute('aria-atomic', 'true');
      mask.appendChild(live);
      var dots = [];
      if (navEl) {
        navEl.innerHTML = '';
        slides.forEach(function (_, i) {
          var d = doc.createElement('div');
          d.className = 'w-slider-dot';
          d.setAttribute('role', 'button');
          d.setAttribute('tabindex', '0');
          d.setAttribute('aria-label', 'Show slide ' + (i + 1) + ' of ' + slides.length);
          d.addEventListener('click', function () { go(i, true); });
          d.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i, true); } });
          navEl.appendChild(d);
          dots.push(d);
        });
      }

      function render() {
        var w = mask.offsetWidth;
        slides.forEach(function (s, i) {
          if (animation === 'fade' || animation === 'cross' || animation === 'outin') {
            s.style.transform = 'translateX(' + (-i * w) + 'px)';
            s.style.opacity = i === index ? '1' : '0';
            s.style.visibility = '';
          } else {
            s.style.transform = 'translateX(' + (-index * w) + 'px)';
            s.style.visibility = '';
          }
          s.setAttribute('aria-hidden', i === index ? 'false' : 'true');
        });
        /* Like the original, slides that are not showing are hidden once the move ends. */
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () {
          slides.forEach(function (s, i) { if (i !== index) s.style.visibility = 'hidden'; });
        }, duration + 20);
        live.textContent = 'Slide ' + (index + 1) + ' of ' + slides.length + '.';
        dots.forEach(function (d, i) { d.classList.toggle('w-active', i === index); d.setAttribute('aria-pressed', String(i === index)); });
        if (hideArrows && !infinite) {
          if (left) left.style.display = index === 0 ? 'none' : '';
          if (right) right.style.display = index === slides.length - 1 ? 'none' : '';
        }
      }
      function go(i, user) {
        var n = slides.length;
        if (infinite) i = (i + n) % n; else i = Math.max(0, Math.min(n - 1, i));
        index = i;
        render();
        if (user) restart();
      }
      function restart() {
        if (timer) clearInterval(timer);
        timer = null;
        if (!autoplay || reduceMotion) return;
        timer = setInterval(function () {
          if (autoMax && ++autoCount > autoMax * slides.length) { clearInterval(timer); return; }
          if (!infinite && index === slides.length - 1) { clearInterval(timer); return; }
          go(index + 1);
        }, delay + duration);
      }
      [[left, -1], [right, 1]].forEach(function (pair) {
        var el = pair[0];
        if (!el) return;
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', pair[1] < 0 ? 'previous slide' : 'next slide');
        el.addEventListener('click', function () { go(index + pair[1], true); });
        el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(index + pair[1], true); } });
      });
      /* Swipe support on touch screens. */
      var sx = null;
      mask.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
      mask.addEventListener('touchend', function (e) {
        if (sx == null) return;
        var dx = e.changedTouches[0].clientX - sx; sx = null;
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1), true);
      });
      window.addEventListener('resize', function () {
        slides.forEach(function (s) { s.style.transitionDuration = '0ms'; });
        render();
        requestAnimationFrame(function () { slides.forEach(function (s) { s.style.transitionDuration = duration + 'ms'; }); });
      });
      slides.forEach(function (s) { s.style.transitionDuration = '0ms'; });
      render();
      requestAnimationFrame(function () { slides.forEach(function (s) { s.style.transitionDuration = duration + 'ms'; }); });
      restart();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Lightbox                                                             */
  /* ------------------------------------------------------------------ */
  function initLightbox() {
    var links = $all('.w-lightbox');
    if (!links.length) return;
    var groups = {};
    var entries = [];
    links.forEach(function (a) {
      var json = a.querySelector('script.w-json');
      var data;
      try { data = json ? JSON.parse(json.textContent) : null; } catch (e) { data = null; }
      if (!data || !data.items || !data.items.length) return;
      var key = data.group || null;
      var entry = { link: a, items: data.items, group: key };
      entries.push(entry);
      if (key) (groups[key] = groups[key] || []).push.apply(groups[key], data.items);
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var list = key ? groups[key] : data.items;
        open(list, key ? list.indexOf(data.items[0]) : 0, a);
      });
    });
    if (!entries.length) return;

    var box, stage, caption, prevBtn, nextBtn, closeBtn, list = [], idx = 0, opener = null;
    function youtubeId(url) {
      var m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{6,})/.exec(url || '');
      return m ? m[1] : null;
    }
    function vimeoId(url) { var m = /vimeo\.com\/(?:video\/)?(\d+)/.exec(url || ''); return m ? m[1] : null; }
    function build() {
      box = doc.createElement('div');
      box.className = 'site-lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Media viewer');
      box.innerHTML = '<div class="site-lightbox__stage"></div><div class="site-lightbox__caption"></div>' +
        '<button type="button" class="site-lightbox__btn site-lightbox__prev" aria-label="Previous">&#8249;</button>' +
        '<button type="button" class="site-lightbox__btn site-lightbox__next" aria-label="Next">&#8250;</button>' +
        '<button type="button" class="site-lightbox__btn site-lightbox__close" aria-label="Close">&#215;</button>';
      doc.body.appendChild(box);
      stage = box.querySelector('.site-lightbox__stage');
      caption = box.querySelector('.site-lightbox__caption');
      prevBtn = box.querySelector('.site-lightbox__prev');
      nextBtn = box.querySelector('.site-lightbox__next');
      closeBtn = box.querySelector('.site-lightbox__close');
      prevBtn.addEventListener('click', function () { show(idx - 1); });
      nextBtn.addEventListener('click', function () { show(idx + 1); });
      closeBtn.addEventListener('click', close);
      box.addEventListener('click', function (e) { if (e.target === box || e.target === stage) close(); });
      doc.addEventListener('keydown', function (e) {
        if (!box.classList.contains('is-open')) return;
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft') show(idx - 1);
        else if (e.key === 'ArrowRight') show(idx + 1);
      });
    }
    function show(i) {
      if (!list.length) return;
      idx = (i + list.length) % list.length;
      var it = list[idx];
      stage.innerHTML = '';
      var yt = youtubeId(it.url || it.originalUrl), vm = vimeoId(it.url || it.originalUrl);
      if (it.type === 'video' || yt || vm) {
        var frame = doc.createElement('iframe');
        frame.src = yt ? 'https://www.youtube-nocookie.com/embed/' + yt + '?autoplay=1&rel=0' : vm ? 'https://player.vimeo.com/video/' + vm + '?autoplay=1' : it.url;
        frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
        frame.setAttribute('allowfullscreen', '');
        frame.setAttribute('title', it.alt || 'Video');
        frame.className = 'site-lightbox__video';
        stage.appendChild(frame);
      } else {
        var img = doc.createElement('img');
        img.src = it.url;
        img.alt = it.alt || '';
        img.className = 'site-lightbox__img';
        stage.appendChild(img);
      }
      caption.textContent = it.caption || '';
      var multi = list.length > 1;
      prevBtn.style.display = nextBtn.style.display = multi ? '' : 'none';
    }
    function open(items, i, from) {
      if (!box) build();
      list = items; opener = from;
      show(i < 0 ? 0 : i);
      box.classList.add('is-open');
      root.classList.add('site-lightbox-open');
      closeBtn.focus();
    }
    function close() {
      box.classList.remove('is-open');
      root.classList.remove('site-lightbox-open');
      stage.innerHTML = '';
      if (opener) opener.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Background videos: make sure they start (some browsers need a nudge) */
  /* ------------------------------------------------------------------ */
  function initVideos() {
    $all('.w-background-video video').forEach(function (v) {
      v.muted = true;
      if (reduceMotion) { v.removeAttribute('autoplay'); v.pause(); return; }
      var p = v.play && v.play();
      if (p && p.catch) p.catch(function () { });
    });
  }

  ready(function () {
    initNav();
    initSliders();
    initLightbox();
    initVideos();
    initInteractions();
  });
})();
