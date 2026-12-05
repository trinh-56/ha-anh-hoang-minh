import { TARGET, countdownParts } from './countdown.js';

// Start every visit at page 1: stop the browser restoring the old scroll position on reload.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

// Everything on the page fades with its position on screen: in at the edge it enters from, out at the edge it
// leaves by, in both scroll directions. CSS drives .fade on the compositor; older browsers use the fallback below.
// The fade is opacity only, so it also runs when the phone's Reduce Motion setting is on (that setting is about movement).
// The thank-you panel is the end of the page and shorter than the screen, so it never fades (it would stay faint at the bottom).
const FADE_TARGETS = '.page > section:not(#intro):not(#thanks):not(#album) > :not(.countdown-photo), #album .rv';
// Share of the element's trip across the screen spent fading (matches @keyframes scroll-fade).
const FADE_IN = 0.3;
const FADE_OUT = 0.12;

const intro = document.getElementById('intro');
const openCard = intro.querySelector('.open-card');

// Background music. Browsers only allow sound after a tap, so the song starts when the guest taps "Mở thiệp".
// The round button (top right) turns it off and on; a guest who turned it off is not played to again on their next visit.
const bgm = document.getElementById('bgm');
const musicBtn = document.getElementById('music-toggle');
const MUSIC_KEY = 'music-off';
const storage = {
  get: () => { try { return localStorage.getItem(MUSIC_KEY) === '1'; } catch { return false; } },
  set: (off) => { try { localStorage.setItem(MUSIC_KEY, off ? '1' : '0'); } catch { /* private mode: ignore */ } },
};

function showMusicState(playing) {
  musicBtn.setAttribute('aria-pressed', String(playing));
  musicBtn.setAttribute('aria-label', playing ? 'Tắt nhạc' : 'Bật nhạc');
}

async function playMusic() {
  try {
    await bgm.play();
    showMusicState(true);
  } catch (err) {
    console.warn('Music could not start:', err);
    showMusicState(false);
  }
}

bgm.addEventListener('error', () => { musicBtn.hidden = true; }); // song file missing: no dead button

musicBtn.addEventListener('click', () => {
  if (bgm.paused) {
    storage.set(false);
    playMusic();
  } else {
    bgm.pause();
    storage.set(true);
    showMusicState(false);
  }
});

// Stop the song when the guest leaves the tab or locks the phone; carry on when they return (unless they turned it off).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) bgm.pause();
  else if (!musicBtn.hidden && !storage.get() && musicBtn.getAttribute('aria-pressed') === 'true') playMusic();
});

openCard.addEventListener('click', () => {
  intro.classList.add('is-open');
  document.body.classList.remove('is-locked');
  intro.classList.add('fade');

  musicBtn.hidden = false;
  if (storage.get()) showMusicState(false);
  else playMusic();
});

// Coming back via the browser's back/forward cache would keep the page opened and scrolled: replay the intro instead.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  intro.classList.remove('is-open');
  document.body.classList.add('is-locked');
  intro.classList.remove('fade');
  intro.style.opacity = '';
  bgm.pause();
  musicBtn.hidden = true;
  window.scrollTo(0, 0);
});

{
  const targets = [...document.querySelectorAll(FADE_TARGETS)];
  targets.forEach((el) => el.classList.add('fade'));

  if (!CSS.supports('animation-timeline: view()')) {
    const items = [intro, ...targets].map((el) => ({ el, base: parseFloat(getComputedStyle(el).opacity) }));
    let queued = false;
    const paint = () => {
      queued = false;
      const vh = window.innerHeight;
      for (const { el, base } of items) {
        if (!el.classList.contains('fade')) continue;
        const r = el.getBoundingClientRect();
        const progress = (vh - r.top) / (vh + r.height);
        const k = Math.max(0, Math.min(1, progress / FADE_IN, (1 - progress) / FADE_OUT));
        el.style.opacity = base * k;
        if (el.matches('#album .rv')) el.style.scale = 0.88 + 0.12 * k; // same grow/shrink as @keyframes scroll-fade-grow
      }
    };
    const queue = () => {
      if (!queued) requestAnimationFrame(paint);
      queued = true;
    };
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    queue();
  }
}

// Countdown

const row = document.getElementById('countdown-row');
const done = document.getElementById('countdown-done');
const nums = {
  days: row.querySelector('[data-unit="days"]'),
  hours: row.querySelector('[data-unit="hours"]'),
  minutes: row.querySelector('[data-unit="minutes"]'),
  seconds: row.querySelector('[data-unit="seconds"]'),
};
let lastMinuteLabel = '';

function tick() {
  const remaining = TARGET - Date.now();
  if (remaining <= 0) {
    row.hidden = true;
    done.hidden = false;
    return;
  }
  const parts = countdownParts(remaining);
  for (const key of Object.keys(nums)) {
    nums[key].textContent = String(parts[key]).padStart(2, '0');
  }
  // Screen readers get a short summary once a minute, not every second.
  const label = `Còn ${parts.days} ngày ${parts.hours} giờ ${parts.minutes} phút`;
  if (label !== lastMinuteLabel) {
    row.setAttribute('aria-label', label);
    lastMinuteLabel = label;
  }
}

tick();
setInterval(tick, 1000);

// RSVP
const RSVP_URL = 'https://script.google.com/macros/s/AKfycbycKTbrWNLMCBz_QZwaJbGPSOdZTzSqWWKYctRFRsRQmXbM4gHa23W44sA5fKNjLPsr/exec';

const form = document.getElementById('rsvp-form');
const statusEl = document.getElementById('rsvp-status');
const submitBtn = document.getElementById('rsvp-submit');

form.addEventListener('change', (e) => {
  if (e.target.name === 'attending') statusEl.textContent = '';
});

function showError(message) {
  statusEl.textContent = message;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (submitBtn.disabled) return;

  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const attending = data.get('attending');
  const message = String(data.get('message') ?? '').trim();
  const website = String(data.get('website') ?? '');

  if (!name) return showError('Vui lòng nhập tên của quý khách.');
  if (!attending) return showError('Vui lòng chọn tham dự hay không.');

  submitBtn.disabled = true;
  statusEl.textContent = 'Đang gửi…';

  try {
    if (!RSVP_URL) throw new Error('RSVP_URL not set');
    const res = await fetch(RSVP_URL, {
      method: 'POST',
      body: new URLSearchParams({
        name,
        attending,
        message,
        website,
      }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error('rejected');

    const done = document.createElement('p');
    done.className = 'rsvp-done';
    done.textContent = 'Cảm ơn quý khách đã xác nhận!';
    form.replaceWith(done);
    document.getElementById('thanks').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    console.warn('RSVP submit failed:', err);
    statusEl.textContent = 'Gửi chưa được, vui lòng thử lại.';
    submitBtn.disabled = false;
  }
});
