const progressNumber = new Intl.NumberFormat('en');
let progressRequest;

function progressCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

async function countCompleted(client, table, column, userId, signal) {
  const pageSize = 500;
  const completed = new Set();
  let offset = 0;
  for (;;) {
    const { data, error } = await client.from(table).select(column).eq('user_id', userId)
      .order(column).range(offset, offset + pageSize - 1).abortSignal(signal);
    if (error || !Array.isArray(data)) throw new Error('Progress unavailable');
    for (const row of data) {
      if (row[column] != null) completed.add(row[column]);
    }
    if (!data.length) return completed.size;
    offset += data.length;
  }
}

async function progressRPC(client, rpc, signal, params) {
  const { data, error } = await client.rpc(rpc, params).abortSignal(signal);
  if (error || !data || typeof data !== 'object') throw new Error('Progress unavailable');
  return data;
}

async function careerStreak(client, userId, signal) {
  const { data, error } = await client.from('profiles').select('longest_streak')
    .eq('user_id', userId).abortSignal(signal).maybeSingle();
  if (error) throw error;
  return progressCount(data?.longest_streak);
}

function progressMarkup(graphic, ids = ['basketball-play-offs', 'hockey-play-offs', 'football-play-offs', 'career', 'flag', 'daily-flags', 'airport', 'capitals', 'countries', 'war', 'mumla', 'elections', 'f1', 'us-states', 'team-colors', 'elements', 'mlb-ballparks', 'movie', 'artist', 'football-kits', 'football-stadiums', 'cities']) {
  return `<section class="section" id="profile-progress" aria-labelledby="progress-title">
    <h2 id="progress-title">Game stats</h2>
    <ul class="profile-stats" tabindex="0" aria-labelledby="progress-title">${ids.filter(id => games.some(game => game.id === id)).map(id => {
      const game = games.find(item => item.id === id);
      return `<li class="profile-stat-card ${game.category}">
        <div class="profile-stat-heading">${graphic(game.art, 'sticker')}<h3>${game.name}</h3></div>
        <div data-progress="${id}" aria-live="polite">Loading progress…</div>
      </li>`;
    }).join('')}</ul>
  </section>`;
}

async function loadSudokuStats(section, client, signal) {
  const source = section.dataset.source === 'tango' ? 'disco_tango' : section.dataset.source === 'queens' ? 'disco_queens' : section.dataset.source === 'killer' ? 'disco_killer' : 'disco_sudoku';
  const results = await Promise.allSettled([source + '_stats', source + '_hard_stats'].map(
    rpc => progressRPC(client, rpc, signal)));
  if (signal.aborted || !section.isConnected || client !== shellAuth.privateClient) return;
  const rows = section.querySelectorAll('tbody tr');
  const solved = results.map(({ value }, i) => {
    const values = [value?.solved, value?.current_streak, value?.best_streak].map(progressCount);
    values.forEach((n, j) => { rows[i].cells[j + 1].textContent = n === null ? '–' : progressNumber.format(n); });
    return values[0];
  });
  section.querySelector('[data-sudoku-total]').textContent = solved.includes(null)
    ? 'Total unavailable' : progressNumber.format(solved[0] + solved[1]) + ' solved in total';
}


async function loadMumlaStats(card, client, signal) {
  const results = await Promise.allSettled(['mumla_my_stats','mumla_eng_my_stats'].map(rpc=>progressRPC(client,rpc,signal)));
  if (signal.aborted || !card.isConnected || client !== shellAuth.privateClient) return;
  const rows = card.querySelectorAll('tbody tr');
  const solved = results.map(({value},i)=>{
    const values=[value?.wins,value?.streak,value?.best].map(progressCount);
    values.forEach((n,j)=>{ rows[i].cells[j+1].textContent=n===null?'–':progressNumber.format(n); });
    return values[0];
  });
  card.querySelector('[data-mumla-total]').textContent=solved.includes(null)?'Total unavailable':progressNumber.format(solved[0]+solved[1])+' solved in total';
}

function loadProfileProgress(onlyGame) {
  const puzzles = document.querySelectorAll('.profile-sudoku');
  const section = document.getElementById('profile-progress');
  if (!onlyGame) {
    progressRequest?.abort();
    progressRequest = section || puzzles.length ? new AbortController() : null;
  }
  const { user, privateClient } = shellAuth;
  if (!user || !privateClient || !progressRequest) return;
  if (!onlyGame) for (const puzzle of puzzles) void loadSudokuStats(puzzle, privateClient, progressRequest.signal);
  if (!section) return;
  const { signal } = progressRequest;
  const playOffProgress = rpc => ['Perfect play-offs', async () => {
    const data = await progressRPC(privateClient, rpc, signal);
    const [count, played, perfect] = [data.total, data.played, data.perfect].map(progressCount);
    if ([count, played, perfect].includes(null)) throw new Error('Progress unavailable');
    return { count, played, perfect };
  }];
  const gamesToLoad = {
    cities: ['Cities found', async () => {
      const data = await progressRPC(privateClient, 'disco_cities_stats', signal);
      return { count: progressCount(data.completed), current: progressCount(data.current_streak), streak: progressCount(data.best_streak) };
    }],
    'car-plates': ['Countries found', async () => {
      const data = await progressRPC(privateClient, 'disco_plates_stats', signal);
      return { count: progressCount(data.completed), current: progressCount(data.current_streak), streak: progressCount(data.best_streak) };
    }],
    'basketball-play-offs': playOffProgress('bpo_my_progress'),
    'hockey-play-offs': playOffProgress('hpo_my_progress'),
    'football-kits': ['Clubs found', async () => {
      const data = await progressRPC(privateClient, 'fk_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    artist: ['Artists found', async () => {
      const data = await progressRPC(privateClient, 'ar_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    movie: ['Movies found', async () => {
      const data = await progressRPC(privateClient, 'mv_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    career: ['Players identified', () => countCompleted(privateClient, 'completed_players', 'player_id', user.id, signal),
      () => careerStreak(privateClient, user.id, signal)],
    'daily-flags': ['Perfect rounds', async () => {
      const data = await progressRPC(privateClient, 'disco_daily_flags_stats', signal);
      return {count:progressCount(data.solved),current:progressCount(data.current_streak),streak:progressCount(data.best_streak)};
    }],
    flag: ['Flags identified', () => countCompleted(privateClient, 'flag_completed', 'flag_id', user.id, signal),
      async () => progressCount((await progressRPC(privateClient, 'get_my_flag_rewards', signal)).longest_streak)],
    'football-play-offs': playOffProgress('fpo_my_progress'),
    capitals: ['Countries identified', async () => {
      const data = await progressRPC(privateClient, 'capitals_my_progress', signal);
      return { count: progressCount(data.completed), streak: progressCount(data.longest_streak) };
    }],
    airport: ['Airports identified', async () => {
      const data = await progressRPC(privateClient, 'ap_my_progress', signal);
      if (!Array.isArray(data.completed)) throw new Error('Progress unavailable');
      return { count: new Set(data.completed.filter(id => id != null)).size, streak: progressCount(data.longest_streak) };
    }],
    war: ['Wars identified', async () => {
      const data = await progressRPC(privateClient, 'gw_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    'team-colors': ['Teams identified', async () => {
      const leagues = await Promise.all(Object.keys(teamLimits).map(p_league =>
        progressRPC(privateClient, 'tc_my_progress', signal, { p_league })));
      if (leagues.some(row => progressCount(row.completed) === null || progressCount(row.best_streak) === null))
        throw new Error('Progress unavailable');
      const count = leagues.reduce((sum, row) => sum + row.completed, 0);
      if (leagues.some(row => row.overall_completed !== count)) throw new Error('Progress changed');
      return { count, streak: Math.max(...leagues.map(row => row.best_streak)) };
    }],
    'mlb-ballparks': ['Ballparks identified', async () => {
      const data = await progressRPC(privateClient, 'bp_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    elements: ['Elements identified', async () => {
      const data = await progressRPC(privateClient, 'el_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    'football-stadiums': ['Clubs found', async () => {
      const data = await progressRPC(privateClient, 'stadiums_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    countries: ['Countries identified', async () => {
      const data = await progressRPC(privateClient, 'countries_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    'us-states': ['States identified', async () => {
      const data = await progressRPC(privateClient, 'us_state_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    f1: ['Tracks identified', async () => {
      const data = await progressRPC(privateClient, 'f1_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    elections: ['Elections identified', async () => {
      const data = await progressRPC(privateClient, 'ue_my_progress', signal);
      const count = progressCount(data.completed);
      const streak = progressCount(data.best_streak);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    mumla: ['Words solved', async () => {
      const data = await progressRPC(privateClient, 'mumla_my_stats', signal);
      const count = progressCount(data.wins);
      const streak = progressCount(data.best);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }],
    'mumla-eng': ['Words solved', async () => {
      const data = await progressRPC(privateClient, 'mumla_eng_my_stats', signal);
      const count = progressCount(data.wins);
      const streak = progressCount(data.best);
      if (count === null || streak === null) throw new Error('Progress unavailable');
      return { count, streak };
    }]
  };

  for (const card of section.querySelectorAll('[data-progress]')) {
    if (onlyGame && card.dataset.progress !== onlyGame) continue;
    if (card.dataset.progress==='mumla') {
      card.innerHTML = `<table class="queens-stats" aria-label="Mumla stats">
        <thead><tr><th>Mode</th><th>Solved</th><th>Daily streak</th><th>Longest streak</th></tr></thead>
        <tbody>${['Swe','Eng'].map(mode=>'<tr><th scope="row">'+mode+'</th><td>–</td><td>–</td><td>–</td></tr>').join('')}</tbody>
      </table><strong data-mumla-total>Loading…</strong>`;
      void loadMumlaStats(card,privateClient,signal);
      continue;
    }
    if (['queens-star-battle','tango'].includes(card.dataset.progress)) {
      const tango = card.dataset.progress === 'tango';
      card.dataset.source = tango ? 'tango' : 'queens';
      card.innerHTML = `<table class="queens-stats" aria-label="${tango?'Tango':'Queens Star Battle'} stats">
        <thead><tr><th>Mode</th><th>Solved</th><th>Daily streak</th><th>Longest streak</th></tr></thead>
        <tbody>${['Normal','Hard'].map(mode => '<tr><th scope="row">'+mode+'</th><td>–</td><td>–</td><td>–</td></tr>').join('')}</tbody>
        </table><strong data-sudoku-total>Loading…</strong>`;
      void loadSudokuStats(card, privateClient, signal);
      continue;
    }
    const [label, readCount, readStreak] = gamesToLoad[card.dataset.progress];
    card.textContent = 'Loading progress…';
    Promise.allSettled([readCount(), readStreak?.()]).then(([count, streak]) => {
      if (signal.aborted || !card.isConnected || shellAuth.privateClient !== privateClient) return;
      const total = count.status === 'fulfilled' ? count.value?.count ?? count.value : null;
      const best = readStreak ? streak.value : count.value?.streak;
      card.innerHTML = `<dl>
        ${total == null ? '' : `<div><dt>${label}</dt><dd>${card.dataset.progress === 'team-colors' ? teamMeter(total) : progressNumber.format(total)}</dd></div>`}
        ${count.status === 'fulfilled' && count.value?.played != null
          ? `<div><dt>Editions played</dt><dd>${progressNumber.format(count.value.played)}</dd></div>` : ''}
        ${count.value?.current == null ? '' : `<div><dt>Weekly streak</dt><dd>${progressNumber.format(count.value.current)}</dd></div>`}
        ${best == null ? '' : `<div><dt>Longest streak</dt><dd>${progressNumber.format(best)}</dd></div>`}
      </dl>${count.status === 'rejected' || streak.status === 'rejected'
        ? '<p class="ranking-note">Some progress could not be loaded.</p><button class="profile-button" data-progress-retry type="button">Try again</button>' : ''}`;
    });
  }
}

document.addEventListener('click', event => {
  const retry = event.target.closest('[data-progress-retry]');
  if (retry) loadProfileProgress(retry.closest('[data-progress]').dataset.progress);
});
