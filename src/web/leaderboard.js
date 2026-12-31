/* Weekly Leaderboard - injected into jellyfin-web by the Weekly Leaderboard plugin. */
(function () {
    'use strict';
    if (window.__weeklyLeaderboard) { return; }
    window.__weeklyLeaderboard = true;

    var TROPHY = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>';
    var CROWN = '<svg width="26" height="20" viewBox="0 0 24 18" aria-hidden="true"><path d="M2 5l5 5 5-8 5 8 5-5-2.5 12h-15z" fill="#E3B85C"/></svg>';
    var CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    var MEDALS = { 1: ['#E3B85C', 72, 62, '#3a2a0a'], 2: ['#C9CED6', 58, 44, '#23262b'], 3: ['#CD8B5A', 58, 32, '#2e1a0e'] };
    var GRADS = ['#f59e0b,#b45309', '#60a5fa,#1e3a8a', '#f472b6,#9d174d', '#34d399,#065f46', '#a78bfa,#4c1d95', '#f87171,#7f1d1d', '#2dd4bf,#134e4a'];

    var data = null, dataUser = null, fetchedAt = 0, clockOffset = 0;
    var btn = null, panel = null, backdrop = null, tickers = [];
    var tickTimer = null, pollTimer = null, badgeTimer = null, retryTimer = null;

    function client() { return window.ApiClient; }
    function userId() {
        var c = client();
        try { return c && c.getCurrentUserId ? c.getCurrentUserId() : null; } catch (e) { return null; }
    }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (text !== undefined && text !== null) { e.textContent = text; }
        return e;
    }
    function icon(markup) { var s = el('span', 'wlb-ico'); s.innerHTML = markup; return s; } // constant markup only
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function elapsed() { return data ? Math.max(0, (Date.now() - fetchedAt) / 1000) : 0; }
    function hms(sec) { sec = Math.max(0, Math.floor(sec)); return { h: Math.floor(sec / 3600), m: pad(Math.floor(sec / 60) % 60), s: pad(sec % 60) }; }
    function dur(sec) {
        var p = hms(sec);
        if (p.h > 0) { return p.h + 'h ' + p.m + 'm'; }
        if (+p.m > 0) { return (+p.m) + 'm ' + p.s + 's'; }
        return (+p.s) + 's';
    }
    function countdown(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        return Math.floor(s / 86400) + 'd ' + (Math.floor(s / 3600) % 24) + 'h ' + pad(Math.floor(s / 60) % 60) + 'm ' + pad(s % 60) + 's';
    }
    function grad(id) {
        var n = 0;
        for (var i = 0; i < id.length; i++) { n = (n * 31 + id.charCodeAt(i)) % 9973; }
        return GRADS[n % GRADS.length];
    }
    function reduceMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    function isPhone() { return !(window.matchMedia && window.matchMedia('(min-width: 700px)').matches); }

    function addStyles() {
        if (document.getElementById('wlb-style')) { return; }
        var css = [
            '.wlb-btn{position:relative;color:inherit;overflow:visible!important;contain:none!important}',
            '.wlb-tray{display:flex;align-items:center}',
            '.MuiToolbar-root .wlb-btn{display:inline-flex!important;align-items:center;justify-content:center;box-sizing:border-box;width:48px!important;height:48px!important;padding:0!important;margin:0!important;border:0;border-radius:50%;background:transparent;cursor:pointer}',
            '.MuiToolbar-root .wlb-btn:hover{background:rgba(255,255,255,.08)}',
            '.MuiToolbar-root .wlb-btn.wlb-open{background:rgba(227,184,92,.18)}',
            '.wlb-btn.wlb-open{color:#E3B85C;background:rgba(227,184,92,.18)}',
            '.osdHeader .wlb-btn{display:none!important}',
            '.wlb-ico{display:inline-flex;align-items:center;justify-content:center;line-height:0}',
            '.wlb-badge{position:absolute;right:0;bottom:2px;z-index:1;white-space:nowrap;font-size:10px;font-weight:800;line-height:1;padding:3px 5px;border-radius:8px;background:#E3B85C;color:#2a0a10;pointer-events:none;font-family:inherit}',
            '.wlb-badge:empty{display:none}',
            '@keyframes wlbPop{0%{transform:scale(1)}40%{transform:scale(1.35)}100%{transform:scale(1)}}',
            '.wlb-badge.wlb-pulse{animation:wlbPop .8s ease-out 2}',
            '#wlb-panel{position:fixed;z-index:100001;box-sizing:border-box;color:#F1ECEC;font-family:inherit;overflow-y:auto;-webkit-overflow-scrolling:touch}',
            '#wlb-panel.wlb-pop{width:380px;max-width:calc(100vw - 16px);padding:18px 20px 16px;background:rgba(26,15,18,.96);border:1px solid rgba(255,255,255,.1);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}',
            '#wlb-panel.wlb-sheet{left:0;right:0;bottom:0;max-height:88vh;padding:0 20px calc(20px + env(safe-area-inset-bottom,0px));background:#1a0f12;border-radius:22px 22px 0 0;border-top:1px solid rgba(255,255,255,.1);box-shadow:0 -20px 50px rgba(0,0,0,.5)}',
            '.wlb-grab{width:40px;height:5px;border-radius:3px;background:rgba(255,255,255,.25);margin:10px auto 14px}',
            '.wlb-arrow{position:fixed;z-index:100002;width:12px;height:12px;transform:rotate(45deg);background:#1a0f12;border-left:1px solid rgba(255,255,255,.1);border-top:1px solid rgba(255,255,255,.1)}',
            '#wlb-backdrop{position:fixed;inset:0;z-index:100000;background:rgba(8,2,4,.6)}',
            '@keyframes wlbUp{from{transform:translateY(40px);opacity:.4}}',
            '@keyframes wlbIn{from{opacity:0;transform:translateY(8px)}}',
            '@keyframes wlbShine{40%{filter:brightness(1.35) drop-shadow(0 0 14px rgba(227,184,92,.8))}}',
            '@keyframes wlbPulse{0%{box-shadow:0 0 0 0 rgba(74,222,128,.6)}100%{box-shadow:0 0 0 6px rgba(74,222,128,0)}}',
            '#wlb-panel.wlb-sheet{animation:wlbUp .35s ease-out}',
            '#wlb-panel.wlb-pop{animation:wlbIn .25s ease-out}',
            '.wlb-head{display:flex;align-items:center;gap:10px}',
            '.wlb-line{flex:1;height:1px;background:linear-gradient(90deg,transparent,#C9A24D)}',
            '.wlb-line.r{background:linear-gradient(90deg,#C9A24D,transparent)}',
            '.wlb-head h2{margin:0;font-size:12px;letter-spacing:.38em;font-weight:700;color:#E3B85C;white-space:nowrap}',
            '.wlb-x{width:36px;height:36px;border:2px solid transparent;border-radius:10px;background:transparent;color:#B8AEB0;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;flex:none}',
            '.wlb-x:hover,.wlb-x:focus{background:rgba(255,255,255,.08);color:#fff;outline:none;border-color:rgba(255,255,255,.4)}',
            '.wlb-status{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:#B8AEB0;flex-wrap:wrap}',
            '.wlb-status b{color:#F1ECEC;font-weight:600;font-variant-numeric:tabular-nums}',
            '.wlb-live{display:inline-block;width:8px;height:8px;border-radius:50%;background:#4ADE80;animation:wlbPulse 1.8s ease-out infinite;flex:none}',
            '.wlb-livewrap{display:flex;align-items:center;gap:7px}',
            '.wlb-podium{display:flex;align-items:flex-end;justify-content:center;gap:10px;margin-top:20px}',
            '.wlb-col{flex:1;min-width:0;max-width:120px;display:flex;flex-direction:column;align-items:center;gap:5px;animation:wlbIn .45s ease-out}',
            '.wlb-av{position:relative;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;flex:none}',
            '.wlb-av img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}',
            '.wlb-av .wlb-live{position:absolute;right:2px;bottom:2px;border:2px solid #1a0f12}',
            '.wlb-first{animation:wlbShine 1.8s ease-out 1}',
            '.wlb-name{margin-top:4px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#F7F2F2}',
            '.wlb-me-name{color:#FF8FA3}',
            '.wlb-time{font-size:12px;color:#E6DEE0;font-variant-numeric:tabular-nums;white-space:nowrap}',
            '.wlb-time i{font-style:normal;color:#8F8587}',
            '.wlb-plinth{width:100%;margin-top:4px;border-radius:10px 10px 4px 4px;display:flex;align-items:flex-start;justify-content:center;padding-top:6px;box-sizing:border-box;font-size:13px;font-weight:800}',
            '.wlb-gap{margin-top:12px;padding:9px 12px;border-radius:12px;background:rgba(255,92,122,.12);border:1px solid rgba(255,92,122,.35);font-size:12.5px;color:#FFD5DD;text-align:center}',
            '.wlb-gap b{color:#fff;font-variant-numeric:tabular-nums}',
            '.wlb-rows{display:flex;flex-direction:column;gap:6px;margin-top:14px}',
            '.wlb-row{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.04);animation:wlbIn .45s ease-out}',
            '.wlb-row.wlb-me{background:rgba(255,92,122,.10);border:1px solid rgba(255,92,122,.45)}',
            '.wlb-rank{width:22px;text-align:center;font-size:13px;font-weight:700;color:#B8AEB0;flex:none}',
            '.wlb-me .wlb-rank{color:#FF8FA3;font-weight:800}',
            '.wlb-mid{flex:1;min-width:0}',
            '.wlb-rowname{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;overflow:hidden;white-space:nowrap}',
            '.wlb-rowname span:first-child{overflow:hidden;text-overflow:ellipsis}',
            '.wlb-rowname .wlb-live{width:6px;height:6px}',
            '.wlb-sub{font-size:12px;color:#FFC2CE;margin-top:2px}',
            '.wlb-bar{height:3px;border-radius:2px;background:rgba(255,255,255,.08);margin-top:6px}',
            '.wlb-bar i{display:block;height:3px;border-radius:2px;background:linear-gradient(90deg,#8a2a3a,#E3B85C)}',
            '.wlb-rtime{font-size:13px;color:#E6DEE0;font-variant-numeric:tabular-nums;white-space:nowrap}',
            '.wlb-dots{text-align:center;color:#6F6567;letter-spacing:.3em;margin:6px 0 2px;font-size:14px}',
            '.wlb-foot{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.07);font-size:12px;color:#A39A9C;text-align:center;flex-wrap:wrap}',
            '.wlb-foot b{color:#E6DEE0;font-weight:600}',
            '.wlb-empty{padding:28px 8px;text-align:center;color:#B8AEB0;font-size:14px;line-height:1.5}',
            '@media (prefers-reduced-motion:reduce){#wlb-panel,.wlb-col,.wlb-row,.wlb-first,.wlb-live,.wlb-badge.wlb-pulse{animation:none!important}}'
        ].join('\n');
        var s = el('style');
        s.id = 'wlb-style';
        s.textContent = css;
        document.head.appendChild(s);
    }

    /* ---------- data ---------- */

    function fetchBoard() {
        var c = client();
        var user = userId();
        if (!c || !user) { return; }
        c.getJSON(c.getUrl('WeeklyLeaderboard')).then(function (d) {
            if (user !== userId()) { return; } // signed in as someone else meanwhile
            data = d;
            if (d.blocked) { ensureButton(); return; }
            fetchedAt = Date.now();
            clockOffset = d.now - Date.now();
            updateBadge();
            if (panel) { render(); }
        }, function () {
            if (!data) { clearTimeout(retryTimer); retryTimer = setTimeout(fetchBoard, 10000); }
        });
    }

    function updateBadge() {
        if (!btn || !data) { return; }
        var badge = btn.querySelector('.wlb-badge');
        var rank = data.me && data.me.rank ? '#' + data.me.rank : '';
        var key = 'wlb-rank-' + userId();
        var before = null;
        try { before = window.localStorage.getItem(key); window.localStorage.setItem(key, rank); } catch (e) { /* private mode */ }
        badge.textContent = rank;
        btn.setAttribute('aria-label', 'Weekly leaderboard' + (rank ? ', you are ' + rank : ''));
        if (before !== null && before !== rank && rank && !reduceMotion()) {
            badge.classList.remove('wlb-pulse');
            void badge.offsetWidth;
            badge.classList.add('wlb-pulse');
        }
    }

    /* ---------- rendering ---------- */

    function liveSeconds(u) { return u.seconds + (u.live ? elapsed() : 0); }

    function tick(node, fn) { tickers.push(function () { fn(node); }); fn(node); return node; }

    function timeNode(u, cls) {
        return tick(el('div', cls), function (n) {
            var p = hms(liveSeconds(u));
            n.textContent = p.h + 'h ' + p.m + 'm ';
            if (cls === 'wlb-time') { n.appendChild(el('i', null, p.s + 's')); }
        });
    }

    function avatar(u, size, ring, isMe, showLive) {
        var a = el('div', 'wlb-av', (u.name || '?').charAt(0).toUpperCase());
        a.style.width = a.style.height = size + 'px';
        a.style.fontSize = Math.round(size / 2.6) + 'px';
        a.style.background = 'linear-gradient(135deg,' + grad(u.id) + ')';
        if (ring) {
            a.style.boxShadow = '0 0 0 3px ' + ring + (isMe ? ',0 0 0 6px #FF5C7A' : ',0 0 0 6px rgba(0,0,0,.35)');
        } else if (isMe) {
            a.style.boxShadow = '0 0 0 2px #FF5C7A';
        }
        if (u.image) {
            var img = el('img');
            img.alt = '';
            img.loading = 'lazy';
            img.src = client().getUrl('Users/' + u.id + '/Images/Primary', { maxHeight: size * 2, quality: 90 });
            img.onerror = function () { if (img.parentNode) { img.parentNode.removeChild(img); } };
            a.appendChild(img);
        }
        if (showLive && u.live) { a.appendChild(el('span', 'wlb-live')); }
        return a;
    }

    function podiumColumn(u, meId) {
        var m = MEDALS[u.rank];
        var isMe = u.id === meId;
        var col = el('div', 'wlb-col');
        if (u.rank === 1) { col.appendChild(icon(CROWN)); }
        var av = avatar(u, m[1], m[0], isMe, true);
        if (u.rank === 1) {
            av.classList.add('wlb-first');
            av.style.boxShadow += ',0 8px 30px rgba(227,184,92,.35)';
        }
        col.appendChild(av);
        var name = el('div', 'wlb-name' + (isMe ? ' wlb-me-name' : ''), isMe ? 'You' : u.name);
        name.style.fontSize = (u.rank === 1 ? 15 : 13) + 'px';
        name.title = u.name;
        col.appendChild(name);
        col.appendChild(timeNode(u, 'wlb-time'));
        var plinth = el('div', 'wlb-plinth', String(u.rank));
        plinth.style.height = m[2] + 'px';
        plinth.style.color = m[3];
        plinth.style.background = 'linear-gradient(180deg,' + m[0] + ',rgba(255,255,255,.04))';
        col.appendChild(plinth);
        return col;
    }

    function row(u, isMe, top) {
        var r = el('div', 'wlb-row' + (isMe ? ' wlb-me' : ''));
        r.appendChild(el('span', 'wlb-rank', u.rank ? String(u.rank) : '–'));
        r.appendChild(avatar(u, 32, null, isMe, false));
        var mid = el('div', 'wlb-mid');
        var nm = el('div', 'wlb-rowname');
        nm.appendChild(el('span', null, isMe ? 'You' : u.name));
        if (u.live) { nm.appendChild(el('span', 'wlb-live')); }
        mid.appendChild(nm);
        if (isMe && u.rank > 5 && data.me.gap) {
            var sub = el('div', 'wlb-sub');
            sub.appendChild(gapText(data.me.gap, function (s) { return ' behind #' + data.me.gap.rank; }));
            mid.appendChild(sub);
        } else if (isMe && !u.rank) {
            mid.appendChild(el('div', 'wlb-sub', data.me.hidden ? 'Hidden from the leaderboard' : 'Watch something to join the board'));
        } else if (top) {
            var bar = el('div', 'wlb-bar');
            var fill = el('i');
            tick(fill, function (n) { n.style.width = Math.max(2, Math.min(100, liveSeconds(u) / liveSeconds(top) * 100)) + '%'; });
            bar.appendChild(fill);
            mid.appendChild(bar);
        }
        r.appendChild(mid);
        r.appendChild(timeNode(u, 'wlb-rtime'));
        return r;
    }

    // The gap moves live: it shrinks while you watch and grows while they do.
    function gapText(gap, suffix) {
        var span = el('span');
        var me = data.me;
        var b = tick(el('b'), function (n) {
            var rate = (me.live ? 1 : 0) - (gap.live ? 1 : 0);
            var s = gap.kind === 'ahead' ? gap.seconds + rate * elapsed() : gap.seconds - rate * elapsed();
            n.textContent = dur(Math.max(0, s));
        });
        span.appendChild(b);
        span.appendChild(document.createTextNode(suffix()));
        return span;
    }

    function showMessage(text) {
        var body = panel && panel.querySelector('.wlb-body');
        if (body) { body.textContent = ''; body.appendChild(el('div', 'wlb-empty', text)); }
    }

    function render() {
        var body = panel.querySelector('.wlb-body');
        tickers = [];
        body.textContent = '';
        var d = data, me = d.me;

        var status = el('div', 'wlb-status');
        var live = el('span', 'wlb-livewrap');
        live.appendChild(el('span', 'wlb-live'));
        live.appendChild(document.createTextNode(d.showLive ? 'Live · ' + d.watchingNow + ' watching now' : 'Live'));
        status.appendChild(live);
        var reset = el('span', null, 'Resets in ');
        reset.appendChild(tick(el('b'), function (n) { n.textContent = countdown(d.resetsAt - (Date.now() + clockOffset)); }));
        status.appendChild(reset);
        body.appendChild(status);

        if (!d.top.length) {
            body.appendChild(el('div', 'wlb-empty', 'Nobody has watched anything yet this week. Press play and take #1.'));
        } else {
            var podium = el('div', 'wlb-podium');
            [d.top[1], d.top[0], d.top[2]].forEach(function (u) { if (u) { podium.appendChild(podiumColumn(u, me.id)); } });
            body.appendChild(podium);
        }

        if (me.rank && me.rank <= 5 && me.gap) {
            var strip = el('div', 'wlb-gap');
            strip.appendChild(gapText(me.gap, function () {
                return me.gap.kind === 'ahead' ? ' ahead of ' + me.gap.name : ' to overtake ' + me.gap.name + ' for #' + me.gap.rank;
            }));
            body.appendChild(strip);
        }

        if (d.top.length > 3) {
            var rows = el('div', 'wlb-rows');
            d.top.slice(3).forEach(function (u) { rows.appendChild(row(u, u.id === me.id, d.top[0])); });
            body.appendChild(rows);
        }

        if (!me.rank || me.rank > 5) {
            if (d.top.length) { body.appendChild(el('div', 'wlb-dots', '···')).setAttribute('aria-hidden', 'true'); }
            body.appendChild(row(me, true, null));
        }

        if (d.champion) {
            var foot = el('div', 'wlb-foot');
            foot.appendChild(icon(CROWN.replace('width="26" height="20"', 'width="14" height="11"').replace('#E3B85C', '#C9A24D')));
            foot.appendChild(document.createTextNode("Last week's champion: "));
            foot.appendChild(el('b', null, d.champion.name));
            foot.appendChild(document.createTextNode(' · ' + dur(d.champion.seconds)));
            body.appendChild(foot);
        }
    }

    /* ---------- panel ---------- */

    function place() {
        if (!panel || !btn || panel.classList.contains('wlb-sheet')) { return; }
        var r = btn.getBoundingClientRect();
        var w = Math.min(380, window.innerWidth - 16);
        var centre = r.left + r.width / 2;
        var left = Math.max(8, Math.min(window.innerWidth - w - 8, centre - w + 40));
        panel.style.top = (r.bottom + 10) + 'px';
        panel.style.left = left + 'px';
        panel.style.maxHeight = (window.innerHeight - r.bottom - 24) + 'px';
        var arrow = document.getElementById('wlb-arrow');
        if (arrow) { arrow.style.top = (r.bottom + 4) + 'px'; arrow.style.left = (centre - 6) + 'px'; }
    }

    function onKey(e) { if (e.key === 'Escape' && panel) { e.stopPropagation(); close(); } }
    function onOutside(e) {
        if (panel && !panel.contains(e.target) && !(btn && btn.contains(e.target))) { close(); }
    }

    function open() {
        if (panel || !userId()) { return; }
        addStyles();
        var sheet = isPhone();
        panel = el('div', sheet ? 'wlb-sheet' : 'wlb-pop');
        panel.id = 'wlb-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Weekly leaderboard');
        if (sheet) {
            backdrop = el('div');
            backdrop.id = 'wlb-backdrop';
            backdrop.addEventListener('click', close);
            document.body.appendChild(backdrop);
            panel.appendChild(el('div', 'wlb-grab'));
        } else {
            var arrow = el('div', 'wlb-arrow');
            arrow.id = 'wlb-arrow';
            document.body.appendChild(arrow);
        }
        var head = el('div', 'wlb-head');
        head.appendChild(el('div', 'wlb-line'));
        head.appendChild(el('h2', null, 'WEEKLY LEADERBOARD'));
        head.appendChild(el('div', 'wlb-line r'));
        var x = el('button', 'wlb-x');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close leaderboard');
        x.appendChild(icon(CLOSE));
        x.addEventListener('click', close);
        head.appendChild(x);
        panel.appendChild(head);
        panel.appendChild(el('div', 'wlb-body'));
        document.body.appendChild(panel);

        if (data) { render(); } else { showMessage('Loading…'); }
        place();
        if (btn) { btn.classList.add('wlb-open'); btn.setAttribute('aria-expanded', 'true'); }
        fetchBoard();
        pollTimer = setInterval(fetchBoard, 20000);
        tickTimer = setInterval(function () { tickers.forEach(function (f) { f(); }); }, 1000);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('mousedown', onOutside, true);
        window.addEventListener('resize', place);
        x.focus();
    }

    function close() {
        if (!panel) { return; }
        clearInterval(pollTimer);
        clearInterval(tickTimer);
        tickers = [];
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('mousedown', onOutside, true);
        window.removeEventListener('resize', place);
        [panel, backdrop, document.getElementById('wlb-arrow')].forEach(function (n) { if (n && n.parentNode) { n.parentNode.removeChild(n); } });
        panel = backdrop = null;
        if (btn) {
            btn.classList.remove('wlb-open');
            btn.setAttribute('aria-expanded', 'false');
            if (document.body.contains(btn)) { btn.focus(); }
        }
    }

    /* ---------- header button ---------- */

    function makeButton() {
        var b = el('button', 'headerButton headerButtonRight paper-icon-button-light wlb-btn');
        b.type = 'button';
        b.id = 'wlb-btn';
        b.title = 'Weekly Leaderboard';
        b.setAttribute('aria-label', 'Weekly leaderboard');
        b.setAttribute('aria-haspopup', 'dialog');
        b.setAttribute('aria-expanded', 'false');
        b.appendChild(icon(TROPHY));
        b.appendChild(el('span', 'wlb-badge'));
        b.addEventListener('click', function () { if (panel) { close(); } else { open(); } });
        return b;
    }

    // Jellyfin 12's default layout hides the legacy header behind an inline display:none wrapper.
    function hiddenByInlineStyle(node) {
        for (var n = node; n && n !== document.body; n = n.parentElement) {
            if (n.style && n.style.display === 'none') { return true; }
        }
        return false;
    }

    // Same container Jellyfin Enhanced uses: the legacy .headerRight when it is on screen,
    // otherwise the button tray of the new toolbar, just left of the user menu.
    function findTray() {
        var legacy = document.querySelector('.skinHeader:not(.osdHeader) .headerRight');
        if (legacy && !hiddenByInlineStyle(legacy) && legacy.offsetParent !== null) { return legacy; }

        var userButton = document.querySelector('[aria-controls="app-user-menu"]');
        var toolbar = (userButton && userButton.closest('.MuiToolbar-root')) || document.querySelector('.MuiAppBar-root .MuiToolbar-root');
        if (!toolbar) { return null; }
        var userBox = userButton;
        while (userBox && userBox.parentElement !== toolbar) { userBox = userBox.parentElement; }
        var tray = userBox && userBox.previousElementSibling;
        if (tray && !tray.matches('button, a, [role="button"]')) { return tray; }

        var own = toolbar.querySelector(':scope > .wlb-tray');
        if (!own) {
            own = el('div', 'wlb-tray');
            toolbar.insertBefore(own, userBox || null);
        }
        return own;
    }

    function ensureButton() {
        var existing = document.getElementById('wlb-btn');
        if (userId() !== dataUser) {
            dataUser = userId();
            data = null;
            fetchBoard();
        }
        // No trophy until the server says this user may see the board, so it never flashes for hidden users.
        if (!data || data.blocked) {
            if (existing && existing.parentNode) { existing.parentNode.removeChild(existing); }
            close();
            return;
        }
        // Once placed, leave it: other plugins (Jellyfin Enhanced's More menu) may move header buttons.
        if (existing && document.body.contains(existing) && !hiddenByInlineStyle(existing)) { return; }
        var right = findTray();
        if (!right) { return; }
        addStyles();
        btn = existing || makeButton();
        right.insertBefore(btn, right.firstChild);
        updateBadge();
    }

    function start() {
        setInterval(function () { try { ensureButton(); } catch (e) { /* header not ready */ } }, 1000);
        badgeTimer = setInterval(function () { if (!panel) { fetchBoard(); } }, 120000);
        window.addEventListener('hashchange', function () { close(); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
