(() => {
  'use strict';

  const POSTS_KEY = 'bside.posts.v1';
  const THEME_KEY = 'bside.theme';

  const $ = (sel, root = document) => root.querySelector(sel);

  /* ---------- Storage ---------- */

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  }

  function seedPosts() {
    const now = Date.now();
    const day = 86400000;
    return [
      {
        id: 'seed-2',
        thought: 'Open this in a week. You will know what changed.',
        song: 'Fast Car – Tracy Chapman',
        name: 'B-Side',
        createdAt: now - 60000,
        unlockAt: now + 7 * day
      },
      {
        id: 'seed-1',
        thought: 'The second chorus is where I stopped pretending I was fine.',
        song: 'Skinny Love – Bon Iver',
        name: 'B-Side',
        createdAt: now - 3600000,
        unlockAt: null
      }
    ];
  }

  function loadPosts() {
    const raw = safeGet(POSTS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* fall through to seed */ }
    }
    const seeded = seedPosts();
    safeSet(POSTS_KEY, JSON.stringify(seeded));
    return seeded;
  }

  function savePosts() {
    safeSet(POSTS_KEY, JSON.stringify(posts));
  }

  let posts = loadPosts();
  let filter = 'all';

  /* ---------- Helpers ---------- */

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === false || value == null) continue;
      if (key === 'class') el.className = value;
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return el;
  }

  function ago(ts) {
    const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m ago`;
    const hr = Math.round(m / 60);
    if (hr < 24) return `${hr}h ago`;
    const d = Math.round(hr / 24);
    if (d < 30) return `${d}d ago`;
    return new Date(ts).toLocaleDateString();
  }

  function duration(ms) {
    const m = Math.max(0, Math.ceil(ms / 60000));
    const d = Math.floor(m / 1440);
    const hr = Math.floor((m % 1440) / 60);
    const mi = m % 60;
    if (d) return `${d}d ${hr}h`;
    if (hr) return `${hr}h ${mi}m`;
    return `${mi}m`;
  }

  function formatDate(ts) {
    return new Date(ts).toLocaleString([], {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  }

  function toLocalInput(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
           `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  const isSealed = post => post.unlockAt && post.unlockAt > Date.now();

  /* ---------- Song parsing ---------- */

  function parseSong(raw) {
    const input = String(raw).trim();
    let url = null;
    try { url = new URL(input); } catch { /* not a URL */ }

    if (url && /^https?:$/.test(url.protocol)) {
      const host = url.hostname.replace(/^www\./, '');

      if (host === 'open.spotify.com') {
        const m = url.pathname.match(/\/(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
        if (m) {
          return {
            kind: 'spotify',
            label: `Spotify ${m[1]}`,
            url: input,
            embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}`,
            height: (m[1] === 'track' || m[1] === 'episode') ? 152 : 352
          };
        }
      }

      let id = null;
      if (host === 'youtu.be') {
        id = url.pathname.slice(1).split('/')[0];
      } else if (host.endsWith('youtube.com')) {
        id = url.searchParams.get('v');
        if (!id) {
          const m = url.pathname.match(/\/(shorts|embed|live)\/([\w-]{11})/);
          if (m) id = m[2];
        }
      }
      if (id && /^[\w-]{11}$/.test(id)) {
        return {
          kind: 'youtube',
          label: 'YouTube video',
          url: input,
          embed: `https://www.youtube-nocookie.com/embed/${id}`
        };
      }

      return { kind: 'link', label: host, url: input };
    }

    return { kind: 'text', title: input };
  }

  /* ---------- Rendering ---------- */

  const feedEl = $('#feed');

  function songStrip(post, song) {
    const playerSlot = h('div');

    let title;
    let source = '';
    let action;

    if (song.kind === 'spotify' || song.kind === 'youtube') {
      title = song.label;
      source = 'Play here';
      const btn = h('button', { type: 'button', class: 'song-btn', 'aria-expanded': 'false' }, 'Play');
      btn.addEventListener('click', () => {
        const open = btn.getAttribute('aria-expanded') === 'true';
        playerSlot.replaceChildren();
        if (open) {
          btn.setAttribute('aria-expanded', 'false');
          btn.textContent = 'Play';
          return;
        }
        const iframe = h('iframe', {
          src: song.kind === 'youtube' ? `${song.embed}?autoplay=1` : song.embed,
          title: `${song.label} player`,
          allow: 'autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture',
          loading: 'lazy',
          class: song.kind === 'youtube' ? 'yt' : '',
          height: song.height || null
        });
        playerSlot.append(h('div', { class: 'player' }, iframe));
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = 'Close';
      });
      action = btn;
    } else if (song.kind === 'link') {
      title = song.label;
      source = 'External link';
      action = h('a', { class: 'song-btn', href: song.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open');
    } else {
      title = song.title;
      source = 'Not linked';
      action = h('a', {
        class: 'song-btn',
        href: `https://www.youtube.com/results?search_query=${encodeURIComponent(song.title)}`,
        target: '_blank',
        rel: 'noopener noreferrer'
      }, 'Find it');
    }

    const strip = h('div', { class: 'song' },
      h('div', { class: 'song-info' },
        h('span', { class: 'song-title' }, title),
        h('span', { class: 'song-source' }, source)
      ),
      action
    );

    return [strip, playerSlot];
  }

  function buildCard(post) {
    const sealed = isSealed(post);
    const card = h('article', { class: sealed ? 'card sealed' : 'card' });
    const meta = h('div', { class: 'meta' },
      h('span', {}, post.name || 'Anonymous'),
      h('span', {}, ago(post.createdAt))
    );

    if (sealed) {
      const countdown = h('strong', { 'data-unlock': String(post.unlockAt) }, duration(post.unlockAt - Date.now()));
      card.append(
        h('div', { class: 'card-body' },
          h('p', { class: 'sealed-title' }, 'Sealed'),
          h('p', { class: 'sealed-time' }, 'Opens in ', countdown, ` on ${formatDate(post.unlockAt)}`),
          meta
        ),
        h('div', { class: 'song' },
          h('div', { class: 'song-info' },
            h('span', { class: 'song-title' }, 'Song hidden'),
            h('span', { class: 'song-source' }, 'Revealed when the capsule opens')
          )
        )
      );
    } else {
      const body = h('div', { class: 'card-body' });
      if (post.unlockAt) {
        body.append(h('p', { class: 'opened-tag' }, `Opened after ${duration(post.unlockAt - post.createdAt)}`));
      }
      body.append(h('p', { class: 'thought' }, post.thought), meta);
      card.append(body, ...songStrip(post, parseSong(post.song)));
    }

    card.append(
      h('div', { class: 'card-actions' },
        h('button', {
          type: 'button',
          class: 'text-btn',
          onclick: () => {
            if (!confirm('Delete this post?')) return;
            posts = posts.filter(p => p.id !== post.id);
            savePosts();
            render();
          }
        }, 'Delete')
      )
    );

    return h('li', {}, card);
  }

  function render() {
    const visible = posts
      .filter(p => filter === 'all' ? true : filter === 'sealed' ? isSealed(p) : !isSealed(p))
      .sort((a, b) => b.createdAt - a.createdAt);

    feedEl.replaceChildren();

    if (!visible.length) {
      const message = filter === 'sealed'
        ? 'Nothing is sealed right now. Seal a thought above to open it later.'
        : 'No posts yet. Write a thought and pin a song to it.';
      feedEl.append(h('li', { class: 'empty' }, message));
      return;
    }

    visible.forEach(p => feedEl.append(buildCard(p)));
  }

  // Update countdowns without rebuilding cards (keeps open players alive).
  setInterval(() => {
    const counters = document.querySelectorAll('[data-unlock]');
    let needsRender = false;
    counters.forEach(el => {
      const left = Number(el.dataset.unlock) - Date.now();
      if (left <= 0) needsRender = true;
      else el.textContent = duration(left);
    });
    if (needsRender) render();
  }, 15000);

  /* ---------- Filters ---------- */

  document.querySelectorAll('.filter').forEach(btn => {
    btn.addEventListener('click', () => {
      filter = btn.dataset.filter;
      document.querySelectorAll('.filter').forEach(b =>
        b.setAttribute('aria-pressed', String(b === btn)));
      render();
    });
  });

  /* ---------- Composer ---------- */

  const form = $('#composer');
  const thoughtEl = $('#thought');
  const songEl = $('#song');
  const nameEl = $('#name');
  const sealEl = $('#seal');
  const sealOptions = $('#seal-options');
  const unlockEl = $('#unlock');
  const counterEl = $('#counter');
  const errorEl = $('#error');

  function updateCounter() {
    counterEl.textContent = `${thoughtEl.maxLength - thoughtEl.value.length} left`;
  }

  thoughtEl.addEventListener('input', updateCounter);

  sealEl.addEventListener('change', () => {
    sealOptions.hidden = !sealEl.checked;
    if (sealEl.checked) {
      const min = new Date(Date.now() + 60000);
      unlockEl.min = toLocalInput(min);
      if (!unlockEl.value) {
        unlockEl.value = toLocalInput(new Date(Date.now() + 7 * 86400000));
      }
    }
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    errorEl.textContent = '';

    const thought = thoughtEl.value.trim();
    const song = songEl.value.trim();

    if (!thought) {
      errorEl.textContent = 'Write a thought first.';
      thoughtEl.focus();
      return;
    }
    if (!song) {
      errorEl.textContent = 'Add a song. Paste a link or type Title – Artist.';
      songEl.focus();
      return;
    }

    let unlockAt = null;
    if (sealEl.checked) {
      unlockAt = unlockEl.value ? new Date(unlockEl.value).getTime() : NaN;
      if (!Number.isFinite(unlockAt) || unlockAt <= Date.now()) {
        errorEl.textContent = 'Pick an opening date in the future.';
        unlockEl.focus();
        return;
      }
    }

    posts.push({
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
      thought,
      song,
      name: nameEl.value.trim() || 'Anonymous',
      createdAt: Date.now(),
      unlockAt
    });
    savePosts();

    thoughtEl.value = '';
    songEl.value = '';
    sealEl.checked = false;
    sealOptions.hidden = true;
    unlockEl.value = '';
    updateCounter();
    render();
  });

  /* ---------- Theme ---------- */

  const root = document.documentElement;
  const themeBtn = $('#theme-toggle');

  function effectiveTheme() {
    const set = root.getAttribute('data-theme');
    if (set) return set;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function updateThemeButton() {
    themeBtn.textContent = effectiveTheme() === 'dark' ? 'Light mode' : 'Dark mode';
  }

  const savedTheme = safeGet(THEME_KEY);
  if (savedTheme === 'light' || savedTheme === 'dark') {
    root.setAttribute('data-theme', savedTheme);
  }

  themeBtn.addEventListener('click', () => {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    safeSet(THEME_KEY, next);
    updateThemeButton();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeButton);

  /* ---------- Start ---------- */

  updateCounter();
  updateThemeButton();
  render();
})();
