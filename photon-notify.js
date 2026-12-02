/* ===================================================================
   Photon Academy - Notifications card (students and parents)
   Shows what is new: homework for the class, announcements, marks published, new fees.
   Parents see the same items for their approved child. Each person can switch categories on or off.
   In-app only (no email or SMS), so it costs nothing. Notifications older than 30 days are deleted by the database.
   The unread number is checked once a minute, only while the tab is visible.
   =================================================================== */
(function () {
  'use strict';
  var POLL_MS = 60000, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var KIND = { homework: 'Homework', announcement: 'Announcement', marks: 'Marks', fee: 'Fees' };
  function sb() { return window.photonSupabase; }
  function el(tag, attrs) {
    var e = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (v === null || v === undefined || v === false) return; if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = !!v; else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]); return e;
  }
  function add(p, c) { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) { c.forEach(function (x) { add(p, x); }); return; } p.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  var css = el('style'); css.textContent = [
    '.nt-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.nt-head h2{margin:0!important;border:none!important;padding:0!important}',
    '.nt-badge{min-width:22px;padding:0 7px;border-radius:99px;background:#ff7b7b;color:#fff;font-size:12.5px;line-height:22px;text-align:center;font-weight:600}',
    '.nt-btn{border:1px solid var(--line,rgba(127,127,127,.6));background:transparent;color:inherit;border-radius:10px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}.nt-btn.pri{background:#4fd6e8;border-color:#4fd6e8;color:#06202a;font-weight:600}',
    '.nt-list{margin-top:10px;display:grid;gap:8px}.nt-item{display:block;width:100%;text-align:left;font:inherit;color:inherit;border:1px solid rgba(127,127,127,.45);border-radius:12px;padding:9px 12px;background:rgba(127,127,127,.07);cursor:pointer}',
    '.nt-item.unread{border-color:#4fd6e8;background:rgba(79,214,232,.12)}.nt-item b{display:block;font-size:14.5px;font-weight:600}.nt-item.read b{font-weight:500}',
    '.nt-meta{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;opacity:.8;margin-top:3px}.nt-tag{border:1px solid rgba(127,127,127,.6);border-radius:99px;padding:0 8px}.nt-body{font-size:13.5px;opacity:.9;margin-top:2px}',
    '.nt-muted{opacity:.78;font-size:13.5px}.nt-prefs{margin-top:12px}.nt-prefs label{display:flex;gap:10px;align-items:center;margin:8px 0;font-size:14px;cursor:pointer}.nt-msg{min-height:18px;font-size:13px;margin-top:6px}.nt-msg.err{color:#ff7b7b}',
    '.nt-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}'
  ].join('\n'); document.head.appendChild(css);

  function when(ts) {
    var d = new Date(ts); if (isNaN(d)) return ''; var n = new Date(), h = d.getHours(), ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
    var clock = h + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() + ' ' + ap;
    if (d.toDateString() === n.toDateString()) return 'Today ' + clock;
    var y = new Date(n.getTime() - 864e5); if (d.toDateString() === y.toDateString()) return 'Yesterday ' + clock;
    return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  async function call(name, args) { var r = await sb().rpc(name, args || {}); if (r.error) throw r.error; return r.data; }

  function build() {
    var unread = 0, shown = 8, items = [], timer = null, busy = false;
    var badge = el('span', { class: 'nt-badge', style: 'display:none' }), list = el('div', { class: 'nt-list', 'aria-live': 'polite' }), msg = el('div', { class: 'nt-msg' }), more = el('button', { type: 'button', class: 'nt-btn', style: 'display:none' }, 'Show more');
    var allRead = el('button', { type: 'button', class: 'nt-btn', style: 'display:none' }, 'Mark all as read');
    var prefs = el('div', { class: 'nt-prefs' });
    var settings = el('details', { style: 'margin-top:12px' }, el('summary', { style: 'cursor:pointer;font-size:14px' }, 'Notification settings'), prefs);
    var card = el('div', { class: 'pm-card', id: 'nt-card' }, el('div', { class: 'nt-head' }, el('h2', {}, 'Notifications'), badge),
      el('div', { class: 'nt-muted' }, 'New homework, announcements, marks and fees show up here.'), list, el('div', { class: 'nt-acts' }, allRead, more), msg, settings);

    function drawBadge() { badge.style.display = unread > 0 ? '' : 'none'; badge.textContent = unread > 99 ? '99+' : String(unread); badge.setAttribute('aria-label', unread + ' unread'); allRead.style.display = unread > 0 ? '' : 'none'; }
    function draw() {
      clear(list);
      if (!items.length) { list.appendChild(el('div', { class: 'nt-muted' }, 'Nothing new yet.')); more.style.display = 'none'; return; }
      items.slice(0, shown).forEach(function (n) {
        var it = el('button', { type: 'button', class: 'nt-item ' + (n.read ? 'read' : 'unread'), onclick: function () { open(n, it); } },
          el('b', {}, n.title), n.body ? el('div', { class: 'nt-body' }, n.body) : null, el('div', { class: 'nt-meta' }, el('span', { class: 'nt-tag' }, KIND[n.kind] || n.kind), el('span', {}, when(n.created_at))));
        list.appendChild(it);
      });
      more.style.display = items.length > shown ? '' : 'none';
    }
    async function load() {
      try { items = await call('my_notifications', { p_limit: 30 }); unread = await call('notif_unread_count'); drawBadge(); draw(); msg.textContent = ''; }
      catch (e) { msg.textContent = 'Notifications could not be loaded.'; msg.className = 'nt-msg err'; }
    }
    async function open(n, node) {
      if (n.read) return; n.read = true; unread = Math.max(0, unread - 1); node.className = 'nt-item read'; drawBadge();
      try { await call('notif_mark_read', { p_id: n.id }); } catch (e) { }
    }
    allRead.addEventListener('click', async function () {
      try { await call('notif_mark_read'); items.forEach(function (n) { n.read = true; }); unread = 0; drawBadge(); draw(); } catch (e) { msg.textContent = 'Could not save. Please try again.'; msg.className = 'nt-msg err'; }
    });
    more.addEventListener('click', function () { shown += 10; draw(); });

    async function loadPrefs() {
      var p; try { var r = await call('notif_get_prefs'); p = r && r[0]; } catch (e) { return; } if (!p) return;
      var boxes = {}; clear(prefs);
      [['homework', 'New homework'], ['announcement', 'Announcements'], ['marks', 'Marks published'], ['fee', 'New fees']].forEach(function (c) {
        var cb = el('input', { type: 'checkbox', checked: p[c[0]] !== false }); boxes[c[0]] = cb; prefs.appendChild(el('label', {}, cb, c[1]));
      });
      var pm = el('div', { class: 'nt-msg' }), save = el('button', { type: 'button', class: 'nt-btn pri' }, 'Save');
      save.addEventListener('click', async function () {
        save.disabled = true;
        try { await call('notif_set_prefs', { p_homework: boxes.homework.checked, p_announcement: boxes.announcement.checked, p_marks: boxes.marks.checked, p_fee: boxes.fee.checked }); pm.textContent = 'Saved.'; pm.className = 'nt-msg'; }
        catch (e) { pm.textContent = 'Could not save. Please try again.'; pm.className = 'nt-msg err'; }
        save.disabled = false;
      });
      prefs.appendChild(save); prefs.appendChild(pm);
    }

    async function tick(force) {
      if (!card.isConnected) { stop(); return; } if ((document.hidden && !force) || busy) return; busy = true;
      try { var c = await call('notif_unread_count'); if (c !== unread) await load(); } catch (e) { } finally { busy = false; }
    }
    function onVis() { if (!card.isConnected) { stop(); return; } if (!document.hidden) tick(true); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } document.removeEventListener('visibilitychange', onVis); }

    load(); loadPrefs();
    timer = setInterval(function () { tick(false); }, POLL_MS); document.addEventListener('visibilitychange', onVis);
    return card;
  }

  function findCard(h) { var root = document.getElementById('ss-root'); if (!root) return null; var hs = root.querySelectorAll('h2'); for (var i = 0; i < hs.length; i++) if (hs[i].textContent.trim() === h) return hs[i].closest('.card'); return null; }
  function inject() {
    var root = document.getElementById('ss-root'); if (!root || !sb() || root.querySelector('#nt-card')) return;
    var par = root.querySelector('#pp-parent');                       // an approved parent's dashboard
    if (par) { par.before(build()); return; }
    var sn = findCard('Special notes');                               // a student's dashboard (teachers do not get this card)
    if (sn) (sn.closest('.cols2') || sn).before(build());
  }
  function start() { var root = document.getElementById('ss-root'); if (!root) return; if (window.PhotonUI && window.PhotonUI.onMount) window.PhotonUI.onMount(inject); inject(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
