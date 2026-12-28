(() => {
  const DATA = window.SARHACK_DATA || { meta: {}, rows: [], wmSvg: '' };
  const THEME_KEY = 'sarhack_theme_v1';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Safe URL helpers ---------- */
  function safeUrl(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    try {
      const parsed = new URL(s.startsWith('http://') || s.startsWith('https://') ? s : 'https://' + s);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    } catch {}
    return '';
  }

  function hostOf(u) {
    try {
      const parsed = new URL(u);
      const h = parsed.hostname.replace(/^www\./, '');
      const p = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/$/, '') : '';
      const combined = h + (p.length <= 24 ? p : p.slice(0, 21) + '…');
      return combined;
    } catch {
      return u;
    }
  }

  function xSearchUrl(row) {
    const name = row.name.trim();
    const qParts = [`"${name}"`];
    if (row.team && row.team !== 'Solo' && row.team.length >= 3) {
      qParts.push(`"${row.team}"`);
    }
    const query = `(${qParts.join(' OR ')}) (SarvamYearEndHackathon OR SarvamAI OR SarvamForDevs OR sarvam)`;
    return `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query&f=live`;
  }

  function getMergedRows() {
    return DATA.rows;
  }

  /* ---------- Theme ---------- */
  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch {}
    $('themeIcon').innerHTML = t === 'dark'
      ? '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
  }
  applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
  $('themeBtn').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  /* ---------- Mount official Sarvam wordmark ---------- */
  if (DATA.wmSvg) {
    $('wmSlot').innerHTML = DATA.wmSvg;
  } else {
    $('wmSlot').innerHTML = '<strong style="font-size:18px;letter-spacing:-0.03em;color:#FBFAFA">sarvam</strong>';
  }

  /* ---------- Score breakdown bar ---------- */
  function scoreBarHtml(r, maxScore) {
    const bd = r.bd || {};
    const m = Math.max(1, maxScore);
    const segs = [
      ['var(--or)', bd.st || 0],
      ['var(--ind2)', bd.prods || 0],
      ['var(--ok)', bd.dp || 0],
      ['var(--xp)', bd.xp || 0],
      ['var(--vi)', bd.qp || 0],
      ['var(--am)', bd.pts || 0],
      ['var(--no)', bd.cp || 0],
    ];
    return `<div class="track" aria-hidden="true">${segs
      .filter(([, v]) => v > 0)
      .map(([c, v]) => `<i style="width:${((v / m) * 100).toFixed(2)}%;background:${c}"></i>`)
      .join('')}</div>`;
  }

  const INFO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>';
  const EXT_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7"/><path d="M8 7h9v9"/></svg>';

  /* ---------- State ---------- */
  let state = {
    filter: 'all',
    search: '',
    sortKey: 'rank',
    sortDir: 'asc',
    page: 0,
    perPage: 25,
  };

  /* ---------- Render stats ---------- */
  function renderHeader(rows) {
    const meta = DATA.meta || {};
    const liveCount = rows.filter(r => r.liveUrl).length;
    const repoCount = rows.filter(r => r.repoUrl).length;
    const xCount = rows.filter(r => r.xUrl).length;

    $('statRanked').textContent = rows.length.toLocaleString('en-IN');
    $('statRegistered').textContent = `of ${(meta.totalRegistered || rows.length).toLocaleString('en-IN')} registered`;
    $('statLive').textContent = liveCount.toLocaleString('en-IN');
    $('statRepos').textContent = repoCount.toLocaleString('en-IN');
    $('statX').textContent = xCount.toLocaleString('en-IN');

    if (meta.updatedAt) {
      const dt = new Date(meta.updatedAt).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
      });
      $('updatedMeta').textContent = `Last snapshot: ${dt} IST · ${liveCount} hosted links verified`;
    } else {
      $('updatedMeta').textContent = `${liveCount} hosted links verified`;
    }
  }

  /* ---------- Filtering & Sorting ---------- */
  function getFiltered(rows) {
    const q = state.search.trim().toLowerCase();
    const numQ = q.startsWith('#') ? q.slice(1) : q;

    let out = rows.filter(r => {
      if (state.filter === 'live' && !r.liveUrl) return false;
      if (state.filter === 'repo' && !r.repoUrl) return false;
      if (state.filter === 'x' && !r.xUrl) return false;
      if (state.filter === 'team' && r.team === 'Solo') return false;
      if (state.filter === 'solo' && r.team !== 'Solo') return false;
      if (state.filter === 'missing' && r.liveUrl) return false;
      if (!q) return true;
      if (/^\d+$/.test(numQ) && String(r.rank) === numQ) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.team.toLowerCase().includes(q) ||
        (r.projectName || '').toLowerCase().includes(q) ||
        (r.liveUrl || '').toLowerCase().includes(q) ||
        (r.repoUrl || '').toLowerCase().includes(q) ||
        (r.xHandle || '').toLowerCase().includes(q) ||
        (r.discord || '').toLowerCase().includes(q) ||
        (r.mail || '').toLowerCase().includes(q)
      );
    });

    const dir = state.sortDir === 'asc' ? 1 : -1;
    out.sort((a, b) => {
      switch (state.sortKey) {
        case 'name':
          return dir * a.name.localeCompare(b.name);
        case 'team': {
          const ta = a.team === 'Solo' ? '\uffff' : a.team.toLowerCase();
          const tb = b.team === 'Solo' ? '\uffff' : b.team.toLowerCase();
          return dir * ta.localeCompare(tb) || (a.rank - b.rank);
        }
        case 'link': {
          const la = a.liveUrl ? 0 : (a.repoUrl ? 1 : 2);
          const lb = b.liveUrl ? 0 : (b.repoUrl ? 1 : 2);
          return dir * (la - lb) || (a.rank - b.rank);
        }
        case 'score':
          return dir * (a.score - b.score) || (a.rank - b.rank);
        case 'rank':
        default:
          return dir * (a.rank - b.rank);
      }
    });
    return out;
  }

  /* ---------- Render Table & Pager ---------- */
  function render() {
    const rows = getMergedRows();
    renderHeader(rows);

    const filtered = getFiltered(rows);
    const maxScore = Math.max(1, ...rows.map(r => r.score || 0));
    $('shownCount').textContent = filtered.length.toLocaleString('en-IN');

    // Update sort buttons
    document.querySelectorAll('.sort-btn').forEach(btn => {
      const k = btn.dataset.sort;
      const active = k === state.sortKey;
      btn.classList.toggle('active', active);
      btn.querySelector('.sarr').textContent = active ? (state.sortDir === 'asc' ? '↑' : '↓') : '↕';
    });

    // Update filter pills
    document.querySelectorAll('.fchip').forEach(ch => {
      ch.classList.toggle('on', ch.dataset.filter === state.filter);
    });

    const pages = Math.max(1, Math.ceil(filtered.length / state.perPage));
    state.page = Math.min(state.page, pages - 1);
    const start = state.page * state.perPage;
    const shown = filtered.slice(start, start + state.perPage);

    if (!shown.length) {
      $('lbBody').innerHTML = `<tr><td colspan="5" class="empty">No participants match your search or filter. Try clearing the search box.</td></tr>`;
      $('pager').hidden = true;
      return;
    }

    $('lbBody').innerHTML = shown.map(r => {
      const live = safeUrl(r.liveUrl);
      const repo = safeUrl(r.repoUrl);
      const rkCls = r.rank === 1 ? ' rk-top1' : r.rank === 2 ? ' rk-top2' : r.rank === 3 ? ' rk-top3' : '';
      const isSolo = r.team === 'Solo';

      const subBits = [];
      if (r.mail) {
        subBits.push(`<span>${esc(r.mail)}</span>`);
      }

      const linkParts = [];
      if (live) {
        linkParts.push(`<div class="link-row">
          <a class="live-btn" href="${esc(live)}" target="_blank" rel="noopener nofollow" title="${esc(live)}">
            <span class="host">${esc(hostOf(live))}</span>${EXT_ICON}
          </a>
        </div>`);
        const metaLine = [];
        if (r.projectName) metaLine.push(`<span>${esc(r.projectName)}</span>`);
        if (repo) metaLine.push(`<a class="mini-link" href="${esc(repo)}" target="_blank" rel="noopener nofollow">GitHub</a>`);
        if (r.source) metaLine.push(`<span title="Discovery source">${esc(r.source.split('(')[0].trim())}</span>`);
        if (metaLine.length) linkParts.push(`<div class="proj-title">${metaLine.join('')}</div>`);
      } else {
        const altRow = [];
        if (repo) altRow.push(`<a class="mini-link" href="${esc(repo)}" target="_blank" rel="noopener nofollow">GitHub Repo ↗</a>`);
        if (altRow.length) {
          linkParts.push(`<div class="link-row">${altRow.join('')}</div>`);
        } else {
          linkParts.push(`<span class="meta-inline">—</span>`);
        }
        if (r.projectName) {
          linkParts.push(`<div class="proj-title"><span>${esc(r.projectName)}</span></div>`);
        }
      }

      return `<tr>
        <td class="rk${rkCls}">#${r.rank}</td>
        <td class="name-cell">
          <b>${esc(r.name)}</b>
          ${subBits.length ? `<div class="name-sub">${subBits.join('')}</div>` : ''}
        </td>
        <td>
          <span class="team-chip${isSolo ? ' solo' : ''}" title="${esc(r.team)}">${esc(r.team)}</span>
        </td>
        <td>
          <div class="link-stack">${linkParts.join('')}</div>
        </td>
        <td>
          <div class="sc-top">
            <b>${r.score}</b>
            <button type="button" class="ib" data-score="${esc(r.slug)}" aria-label="How ${esc(r.name)} got ${r.score} points" title="View score breakdown">${INFO_ICON}</button>
          </div>
          ${scoreBarHtml(r, maxScore)}
        </td>
      </tr>`;
    }).join('');

    renderPager(pages, start + 1, start + shown.length, filtered.length);
  }

  function renderPager(pages, from, to, total) {
    const nav = $('pager');
    if (pages <= 1) {
      nav.hidden = true;
      return;
    }
    nav.hidden = false;
    const p = state.page;
    const nums = [];
    for (let i = 0; i < pages; i++) {
      if (i === 0 || i === pages - 1 || Math.abs(i - p) <= 1) {
        nums.push(i);
      } else if (nums[nums.length - 1] !== '...') {
        nums.push('...');
      }
    }
    nav.innerHTML = `
      <span class="pinfo">Showing <b>${from.toLocaleString('en-IN')}–${to.toLocaleString('en-IN')}</b> of <b>${total.toLocaleString('en-IN')}</b> builders</span>
      <div class="pnav">
        <button type="button" class="parr" data-p="${p - 1}" ${p === 0 ? 'disabled' : ''} aria-label="Previous page">← Prev</button>
        ${nums.map(n => n === '...'
          ? '<span class="gap">…</span>'
          : `<button type="button" data-p="${n}" ${n === p ? 'aria-current="page"' : ''}>${n + 1}</button>`
        ).join('')}
        <button type="button" class="parr" data-p="${p + 1}" ${p >= pages - 1 ? 'disabled' : ''} aria-label="Next page">Next →</button>
      </div>`;
  }

  /* ---------- Score Breakdown Dialog ---------- */
  function openScoreDialog(slug) {
    const dlg = $('scoreDlg');
    const body = $('scoreDlgBody');
    if (!slug) {
      $('scoreDlgTitle').textContent = 'How the Score Works';
      body.innerHTML = `
        <p class="dlg-note" style="margin-top:0">The live leaderboard accounts for <strong>10%</strong> of the final hackathon score. Judges review every submission for the remaining <strong>90%</strong>.</p>
        <ul>
          <li><i style="background:var(--or)"></i><span><b>Progress stage</b><small>Started / Building / Shipped milestone</small></span><em>30</em></li>
          <li><i style="background:var(--ind2)"></i><span><b>Sarvam products used</b><small>Across 105B, Saaras, Bulbul, Mayura, Prism, etc.</small></span><em>70</em></li>
          <li><i style="background:var(--ok)"></i><span><b>Build streak</b><small>Consecutive days with updates</small></span><em>20</em></li>
          <li><i style="background:var(--xp)"></i><span><b>Languages, live link, demo, README</b><small>Bonus for multilingual &amp; shipped proof</small></span><em>45</em></li>
          <li><i style="background:var(--vi)"></i><span><b>Project quality review</b><small>Automated repo &amp; app quality score</small></span><em>46+</em></li>
          <li><i style="background:var(--am)"></i><span><b>Public progress posts</b><small>Shared with #SarvamYearEndHackathon</small></span><em>80</em></li>
          <li><i style="background:var(--no)"></i><span><b>Product feedback</b><small>Actionable Sarvam product feedback</small></span><em>10</em></li>
        </ul>`;
      dlg.showModal();
      return;
    }

    const r = getMergedRows().find(x => x.slug === slug);
    if (!r) return;
    const bd = r.bd || {};
    const x = r.x || {};
    $('scoreDlgTitle').textContent = `#${r.rank} ${r.name}`;
    body.innerHTML = `
      <ul>
        <li><i style="background:var(--or)"></i><span><b>Progress stage</b><small>${esc(r.stage || 'none')}</small></span><em>${bd.st || 0}</em></li>
        <li><i style="background:var(--ind2)"></i><span><b>Sarvam products (${(r.products || []).length})</b><small>${esc((r.products || []).slice(0, 6).join(', ') || 'None listed')}${(r.products || []).length > 6 ? '…' : ''}</small></span><em>${bd.prods || 0}</em></li>
        <li><i style="background:var(--ok)"></i><span><b>Build streak</b><small>${r.days || 0} day${r.days === 1 ? '' : 's'} active</small></span><em>${bd.dp || 0}</em></li>
        <li><i style="background:var(--xp)"></i><span><b>Extras</b><small>${x.langs || 0} langs · live: ${x.live ? 'yes' : 'no'} · demo: ${x.demo ? 'yes' : 'no'} · README: ${x.readme ? 'yes' : 'no'}</small></span><em>${bd.xp || 0}</em></li>
        <li><i style="background:var(--vi)"></i><span><b>Project quality</b><small>Repo &amp; implementation check</small></span><em>${bd.qp || 0}</em></li>
        <li><i style="background:var(--am)"></i><span><b>Posts (${r.posts || 0})</b><small>Social updates submitted</small></span><em>${bd.pts || 0}</em></li>
        <li><i style="background:var(--no)"></i><span><b>Feedback</b><small>Product feedback bonus</small></span><em>${bd.cp || 0}</em></li>
        <li class="tot"><span><b>Total Score</b><small>Team: ${esc(r.team)}</small></span><em>${r.score}</em></li>
      </ul>
      ${r.liveUrl ? `<p class="dlg-note">Hosted link: <a href="${esc(safeUrl(r.liveUrl))}" target="_blank" rel="noopener nofollow">${esc(r.liveUrl)}</a></p>` : ''}`;
    dlg.showModal();
  }

  $('scoreDlgClose').addEventListener('click', () => $('scoreDlg').close());
  $('scoreDlg').addEventListener('click', e => { if (e.target === $('scoreDlg')) $('scoreDlg').close(); });

  /* ---------- Wire Events ---------- */
  $('searchInput').addEventListener('input', e => {
    state.search = e.target.value;
    state.page = 0;
    $('clearSearchBtn').hidden = !state.search;
    render();
  });

  $('clearSearchBtn').addEventListener('click', () => {
    state.search = '';
    $('searchInput').value = '';
    $('clearSearchBtn').hidden = true;
    state.page = 0;
    render();
  });

  $('perPage').addEventListener('change', e => {
    state.perPage = parseInt(e.target.value, 10) || 25;
    state.page = 0;
    render();
  });

  document.querySelectorAll('.fchip').forEach(btn => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      state.page = 0;
      render();
    });
  });

  $('heroLiveBtn').addEventListener('click', () => {
    state.filter = 'live';
    state.page = 0;
    render();
    $('leaderboardSection').scrollIntoView({ behavior: 'smooth' });
  });

  document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.sort;
      if (state.sortKey === k) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortKey = k;
        state.sortDir = k === 'score' ? 'desc' : 'asc';
      }
      state.page = 0;
      render();
    });
  });

  $('pager').addEventListener('click', e => {
    const b = e.target.closest('button[data-p]');
    if (!b || b.disabled) return;
    state.page = parseInt(b.dataset.p, 10) || 0;
    render();
    $('leaderboardSection').scrollIntoView({ behavior: 'smooth' });
  });

  document.addEventListener('click', e => {
    const sb = e.target.closest('button[data-score]');
    if (sb) { openScoreDialog(sb.dataset.score); }
  });

  /* Initial render */
  render();
})();
