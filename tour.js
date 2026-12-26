// tour.js: first-time home screen tour, guided by the AI buddy (#mx).
// Self-contained: adds its own styles and changes no existing design.
(() => {
  const scr = document.querySelector('.screen');
  if (!scr) return;
  const force = new URLSearchParams(location.search).has('tour'); // ?tour replays it
  let forced = force, step = 0, root = null, saved = '', timer = 0;

  const q = s => scr.querySelector(s);
  const section = title => {
    const row = [...scr.querySelectorAll('#sc .row')].find(r => r.textContent.includes(title));
    return row ? [row, row.nextElementSibling] : [];
  };
  const STEPS = [
    [() => [q('#sc .head')], "Hi, I'm your study buddy. Up here you'll find your progress and your notifications."],
    [() => [q('#sc .quick')], 'Ask a question, start a focus timer, or tap the AI button to chat with me.'],
    [() => [q('#sc .promo')], 'This card suggests what to do next, so you always know where to start.'],
    [() => [q('#sc .stats')], 'Your lessons, study hours and day streak are counted here.'],
    [() => section('Shortcuts'), 'Shortcuts take you straight to assignments, textbooks and flashcards.'],
    [() => [...section("Today's Tasks"), q('#tk')], "Plan your day here. Add your tasks and tick them off as you finish."],
    [() => [q('.nav')], 'Use this bar to move between Home, Study, Tutor, Stats and your profile.']
  ];

  const css = document.createElement('style');
  css.textContent = `
#tour{position:absolute;inset:0;z-index:55;touch-action:none}
#tour .tr-blur{position:absolute;inset:0;background:rgba(18,16,31,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
#tour .tr-ring{position:absolute;border-radius:24px;box-shadow:0 0 0 3px #8B72FF;pointer-events:none}
#tour .tr-box{position:absolute;left:16px;right:16px;background:#fff;color:#17132E;border-radius:24px;padding:18px;box-shadow:0 18px 44px rgba(0,0,0,.3)}
[data-t=dark] #tour .tr-box{background:#1E1A33;color:#F4F2FF}
#tour p{margin:0 0 14px;font-size:15px;line-height:1.5;font-weight:600}
#tour .tr-act{display:flex;align-items:center;gap:10px}
#tour .tr-n{margin-right:auto;font-size:12px;opacity:.6}
#tour button{font:inherit;font-size:14px;font-weight:700;border:0;border-radius:99px;padding:11px 20px;cursor:pointer;background:transparent;color:inherit}
#tour .tr-next{background:#6C4DF6;color:#fff}
.screen #mx.touring{z-index:56;pointer-events:none;transform:none}`;
  document.head.append(css);

  const mx = () => document.getElementById('mx');

  function draw() {
    if (!root) return;
    const els = STEPS[step][0]().filter(Boolean);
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
    root.querySelector('.tr-n').textContent = `${step + 1} of ${STEPS.length}`;
    root.querySelector('.tr-next').textContent = step === STEPS.length - 1 ? 'Finish' : 'Next';

    // Box and buddy go below the highlighted section if they fit, otherwise above it.
    const box = root.querySelector('.tr-box'), bh = box.offsetHeight, need = bh + 96;
    const below = H - b >= need;
    const top = below ? b + 96 : Math.max(96, y - bh - 14);
    box.style.top = top + 'px';
    const c = mx();
    if (c) Object.assign(c.style, { left: '24px', top: top - 88 + 'px', right: 'auto', bottom: 'auto' });
  }

  function move(d) {
    step += d;
    if (step >= STEPS.length) return end();
    draw();
  }

  function end() {
    root.remove();
    root = null;
    const c = mx();
    if (c) { c.classList.remove('touring'); c.style.cssText = saved; }
    const sc = q('#sc');
    if (sc) sc.scrollTop = 0;
    forced = false;
    S.tourDone = 1;
    S.needTour = 0;
    save();
  }

  function begin() {
    step = 0;
    root = document.createElement('div');
    root.id = 'tour';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'App tour');
    root.innerHTML = '<div class="tr-blur"></div><div class="tr-ring"></div><div class="tr-box"><p aria-live="polite"></p><div class="tr-act"><span class="tr-n"></span><button class="tr-skip">Skip</button><button class="tr-next"></button></div></div>';
    root.querySelector('.tr-skip').onclick = end;
    root.querySelector('.tr-next').onclick = () => move(1);
    root.onkeydown = e => e.key === 'Escape' && end();
    scr.append(root);
    const c = mx();
    if (c) { saved = c.style.cssText; c.classList.remove('off', 'snap'); c.classList.add('touring'); }
    draw();
    root.querySelector('.tr-next').focus({ preventScroll: true });
  }

  const ready = () =>
    S.user && !S.needOnb && !ONE && V === 'home' && q('#sc .head') && !q('.pop,.sheet');

  function check() {
    // app.js sets needOnb only for brand new accounts.
    if (S.needOnb && !S.tourDone && !S.needTour) { S.needTour = 1; save(); }
    if (root) {
      if (!ready()) { // a popup or sign out took over: pause and retry later
        root.remove(); root = null;
        const c = mx();
        if (c) { c.classList.remove('touring'); c.style.cssText = saved; }
      }
      return;
    }
    if ((forced || (S.needTour && !S.tourDone)) && ready()) begin();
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
