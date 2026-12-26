// tour.js: first-time tours of Home and Study tools, guided by the AI buddy (#mx).
// Self-contained: adds its own styles and changes no existing design.
(() => {
  const scr = document.querySelector('.screen');
  if (!scr) return;
  // ?tour replays each page's tour once
  const forced = new Set(new URLSearchParams(location.search).has('tour') ? ['home', 'study'] : []);
  let page = '', step = 0, root = null, saved = '', timer = 0, fly = 0;

  const q = s => scr.querySelector(s);
  const section = title => {
    const row = [...scr.querySelectorAll('#sc .row')].find(r => r.textContent.includes(title));
    return row ? [row, row.nextElementSibling] : [];
  };
  const upTo = (title, n) => {
    const out = [];
    for (let e = section(title)[0]; e && out.length < n; e = e.nextElementSibling) out.push(e);
    return out;
  };
  const TOURS = {
  home: [
    [() => [q('#sc .head')], "Hi, I'm your study buddy. Up here you'll find your progress and your notifications."],
    [() => [q('#sc .quick')], 'Ask a question, start a focus timer, or tap the AI button to chat with me.'],
    [() => [q('#sc .promo')], 'This card suggests what to do next, so you always know where to start.'],
    [() => [q('#sc .stats')], 'Your lessons, study hours and day streak are counted here.'],
    [() => section('Shortcuts'), 'Shortcuts take you straight to assignments, textbooks and flashcards.'],
    [() => [...section("Today's Tasks"), q('#tk')], "Plan your day here. Add your tasks and tick them off as you finish."],
    [() => [q('.nav')], 'Use this bar to move between Home, Study, Tutor, Stats and your profile.']
  ],
  study: [
    [() => [q('#sc section.card')], 'Welcome to Study tools. This shows your level, semester, courses, units and CGPA. Change your semester here.'],
    [() => [q('#sc .st-row')], 'Open your timetable, tasks, calendar, exam countdown and CGPA calculator from this row.'],
    [() => upTo('Your courses', 2), 'Your courses are listed here. Tap one to see its outline, materials and study tools.'],
    [() => [q('#sc button[onclick*="x:add"]')], 'Tap Add course and search by code or title.'],
    [() => section('More study tools'), 'Find flashcards, assignment help, past questions and the reader here.']
  ]
  };

  const css = document.createElement('style');
  css.textContent = `
#tour{position:absolute;inset:0;z-index:55;touch-action:none}
#tour .tr-blur{position:absolute;inset:0;background:rgba(18,16,31,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
#tour .tr-ring{position:absolute;border-radius:24px;box-shadow:0 0 0 3px #8B72FF;pointer-events:none}
#tour .tr-box{position:absolute;left:20px;right:44px;background:#fff;color:#17132E;border-radius:22px 22px 22px 6px;padding:16px 18px 6px;box-shadow:0 14px 36px rgba(0,0,0,.28)}
#tour .tr-box::before{content:"";position:absolute;left:28px;top:-9px;border:10px solid transparent;border-top:0;border-bottom-color:inherit;border-bottom-color:#fff}
#tour .tr-box.above{border-radius:22px}
#tour .tr-box.above::before{top:auto;bottom:-9px;border:10px solid transparent;border-bottom:0;border-top-color:#fff}
[data-t=dark] #tour .tr-box{background:#1E1A33;color:#F4F2FF}
[data-t=dark] #tour .tr-box::before{border-bottom-color:#1E1A33}
[data-t=dark] #tour .tr-box.above::before{border-top-color:#1E1A33}
#tour p{margin:0 0 4px;font-size:15px;line-height:1.5;font-weight:600}
#tour .tr-act{display:flex;justify-content:space-between}
#tour button{font:inherit;font-size:15px;font-weight:800;border:0;background:none;padding:12px 2px;cursor:pointer;color:inherit;opacity:.55}
#tour .tr-next{color:#6C4DF6;opacity:1}
[data-t=dark] #tour .tr-next{color:#B9A7FF}
.screen #mx.touring{z-index:56;pointer-events:none;transform:none;transition:left 1.5s cubic-bezier(.45,0,.55,1),top 1.5s cubic-bezier(.45,0,.55,1)}
@media(prefers-reduced-motion:reduce){.screen #mx.touring{transition:none}}`;
  document.head.append(css);

  const mx = () => document.getElementById('mx');

  function draw() {
    if (!root) return;
    const STEPS = TOURS[page], els = STEPS[step][0]().filter(Boolean);
    if (!els.length) return move(1);
    const sc = q('#sc'), s = scr.getBoundingClientRect();
    if (sc && sc.contains(els[0])) {
      sc.scrollTop += els[0].getBoundingClientRect().top - s.top - 70;
    }
    const rs = els.map(e => e.getBoundingClientRect());
    const W = scr.clientWidth, H = scr.clientHeight, p = 8;
    const x = Math.max(4, Math.min(...rs.map(r => r.left)) - s.left - p);
    const y = Math.max(4, Math.min(...rs.map(r => r.top)) - s.top - p);
    const r = Math.min(W - 4, Math.max(...rs.map(r => r.right)) - s.left + p);
    const b = Math.min(H - 4, Math.max(...rs.map(r => r.bottom)) - s.top + p);
    const w = r - x, h = b - y, k = Math.min(24, h / 2);
    root.querySelector('.tr-blur').style.clipPath =
      `path(evenodd,"M0 0H${W}V${H}H0Z M${x + k} ${y}h${w - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${h - 2 * k}a${k} ${k} 0 0 1 ${-k} ${k}h${2 * k - w}a${k} ${k} 0 0 1 ${-k} ${-k}v${2 * k - h}a${k} ${k} 0 0 1 ${k} ${-k}z")`;
    Object.assign(root.querySelector('.tr-ring').style,
      { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: k + 'px' });

    root.querySelector('p').textContent = STEPS[step][1];
    root.querySelector('.tr-next').textContent = step === STEPS.length - 1 ? 'Finish' : 'Next';

    // The chat bubble goes below the section if it fits, otherwise above it.
    const box = root.querySelector('.tr-box'), bh = box.offsetHeight, gap = 76;
    const below = H - b >= bh + gap + 8;
    const top = below ? b + gap : Math.max(8, y - gap - bh);
    box.classList.toggle('above', !below);
    box.style.top = top + 'px';
    orbit(x, y, r, b, W);
  }

  // The buddy flies around the highlighted section, never over the chat bubble.
  function orbit(x, y, r, b, W) {
    clearInterval(fly);
    const c = mx();
    if (!c) return;
    const left = Math.max(2, x - 6), right = Math.min(W - 74, r - 66), mid = (left + right) / 2;
    const H = scr.clientHeight, over = y - 66, under = b - 10;
    const hasOver = over >= 0, hasUnder = under + 84 <= H;
    const path = hasOver && hasUnder ? [[left, over], [right, over], [right, under], [left, under]]
      : [left, mid, right, mid].map((px, i) => [px, (hasOver ? over : under) - (i % 2 ? 0 : 6)]);
    let i = 0;
    const go = () => {
      const [px, py] = path[i++ % path.length];
      Object.assign(c.style, { left: px + 'px', top: py + 'px', right: 'auto', bottom: 'auto' });
    };
    go();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) fly = setInterval(go, 1600);
  }

  function move(d) {
    step += d;
    if (step >= TOURS[page].length) return end();
    draw();
  }

  function end() {
    clearInterval(fly);
    root.remove();
    root = null;
    const c = mx();
    if (c) { c.classList.remove('touring'); c.style.cssText = saved; }
    const sc = q('#sc');
    if (sc) sc.scrollTop = 0;
    forced.delete(page);
    if (page === 'home') { S.tourDone = 1; S.needTour = 0; }
    else S.tourStudy = 1;
    save();
  }

  function begin(name) {
    page = name;
    step = 0;
    root = document.createElement('div');
    root.id = 'tour';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'App tour');
    root.innerHTML = '<div class="tr-blur"></div><div class="tr-ring"></div><div class="tr-box"><p aria-live="polite"></p><div class="tr-act"><button class="tr-skip">Skip</button><button class="tr-next"></button></div></div>';
    root.querySelector('.tr-skip').onclick = end;
    root.querySelector('.tr-next').onclick = () => move(1);
    root.onkeydown = e => e.key === 'Escape' && end();
    scr.append(root);
    const c = mx();
    if (c) { saved = c.style.cssText; c.classList.remove('off', 'snap'); c.classList.add('touring'); }
    draw();
  }

  // Which tour fits the screen on show, if any.
  const ready = () => {
    if (!S.user || S.needOnb || ONE || q('.pop,.sheet')) return '';
    if (V === 'home' && q('#sc .head')) return 'home';
    return V === 'study' && !seg && q('#sc .st-row') ? 'study' : '';
  };
  const due = name => forced.has(name) || (name === 'home' ? S.needTour && !S.tourDone
    : name === 'study' && (S.needTour || S.tourDone) && !S.tourStudy);

  function check() {
    // app.js sets needOnb only for brand new accounts.
    if (S.needOnb && !S.tourDone && !S.needTour) { S.needTour = 1; save(); }
    if (root) {
      if (ready() !== page) { // a popup, sign out or another screen took over: pause and retry later
        clearInterval(fly); root.remove(); root = null;
        const c = mx();
        if (c) { c.classList.remove('touring'); c.style.cssText = saved; }
      }
      return;
    }
    const name = ready();
    if (name && due(name)) begin(name);
  }

  const later = () => { clearTimeout(timer); timer = setTimeout(check, 500); };
  new MutationObserver(m => {
    if (m.some(x => !(root && root.contains(x.target)) && x.target !== root)) later();
  }).observe(scr, { childList: true, subtree: true });
  // Re-rendering the home screen while touring moves things, so measure again.
  new MutationObserver(() => requestAnimationFrame(draw))
    .observe(document.getElementById('app'), { childList: true });
  addEventListener('resize', draw);
  later();
})();
