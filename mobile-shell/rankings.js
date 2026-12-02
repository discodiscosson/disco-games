// Matches the leaderboard RPCs and result shape used by the root index.html.
const leaderboardSources = {
  career: { rpc: 'get_leaderboard', filters: { p_league_id: null, p_club_id: null }, unit: 'players' },
  airport: { rpc: 'ap_get_leaderboard', filters: { p_continent: null }, unit: 'airports' },
  flag: { rpc: 'get_flag_leaderboard', filters: { p_continent: null, p_subcategory: null }, unit: 'flags' }
};

// The caller supplies the client. The local shell supplies only a demo client.
function requestLeaderboard(client, game, limit) {
  const { rpc, filters } = leaderboardSources[game];
  return client.rpc(rpc, { ...filters, p_limit: limit });
}

const rankingCountries = { SE: 'Sweden', US: 'United States', GB: 'United Kingdom' };
const rankingPeriods = { weekly: 'Weekly', monthly: 'Monthly', all: 'All time' };
const rankingPreview = { game: 'career', country: '', period: 'all', signedIn: false };

// Synthetic scores keyed by game. Each tuple holds weekly, monthly and all-time scores.
const demoPlayers = [
  { id: 'comet', name: 'Comet', country: 'SE', career: [73, 184, 490], airport: [19, 48, 103], flag: [35, 84, 164] },
  { id: 'atlas', name: 'Atlas', country: 'US', career: [92, 170, 450], airport: [31, 65, 144], flag: [29, 76, 151] },
  { id: 'nova', name: 'Nova', country: 'GB', career: [53, 160, 422], airport: [25, 61, 124], flag: [39, 92, 171] },
  { id: 'orbit', name: 'Orbit', country: 'SE', career: [65, 152, 385], airport: [12, 43, 97], flag: [32, 67, 127] },
  { id: 'sol', name: 'Sol', country: 'US', career: [39, 126, 352], airport: [16, 40, 93], flag: [21, 58, 116] },
  { id: 'pixel', name: 'Pixel', country: 'GB', career: [46, 110, 318], airport: [14, 36, 72], flag: [18, 54, 99] },
  { id: 'echo', name: 'Echo', country: 'SE', career: [29, 99, 274], airport: [11, 25, 68], flag: [22, 51, 91] }
];

function demoLeaderboard(game, limit) {
  const { country, period, signedIn } = rankingPreview;
  const scoreIndex = Object.keys(rankingPeriods).indexOf(period);
  const entries = demoPlayers
    .filter(player => !country || country === player.country)
    .map(player => ({
      user_id: player.id,
      username: player.name,
      country_code: player.country,
      score: player[game][scoreIndex]
    }))
    .sort((a, b) => b.score - a.score)
    .map((entry, index) => ({ ...entry, pos: index + 1 }));

  return { data: {
    entries: entries.slice(0, limit),
    me: signedIn ? entries.find(entry => entry.user_id === 'echo') : null
  } };
}

const demoRankingClient = {
  rpc(name, { p_limit: limit }) {
    const game = Object.keys(leaderboardSources).find(id => leaderboardSources[id].rpc === name);
    return demoLeaderboard(game, limit);
  }
}

function rankingResults() {
  const { game, country, period, signedIn } = rankingPreview;
  const { data: { entries, me } } = requestLeaderboard(demoRankingClient, game, demoPlayers.length);
  const unit = leaderboardSources[game].unit;
  return `
    <section aria-labelledby="ranking-scope">
      <div class="ranking-section-title">
        <h2 id="ranking-scope">${country ? rankingCountries[country] : 'Global leaderboard'}</h2>
        <span class="badge demo-badge">Demo</span>
      </div>
      <p class="ranking-note">${rankingPeriods[period]} · Ranked by ${unit} found</p>
      <ol class="podium" aria-label="Top three demo placements">
        ${entries.slice(0, 3).map(entry => `
          <li class="podium-place place-${entry.pos}">
            <span class="medal" aria-label="Place ${entry.pos}">${entry.pos}</span>
            <strong>${entry.username}</strong>
            <span>${rankingCountries[entry.country_code]}</span>
            <strong class="podium-score">${entry.score}</strong>
          </li>`).join('')}
      </ol>
      ${entries.length > 3 ? `<h3 class="other-placements">Other placements</h3>
        <ol class="rank-list" start="4">${entries.slice(3).map(entry => `
          <li><span class="rank-position">#${entry.pos}</span><strong>${entry.username}</strong>
            <span class="rank-country">${rankingCountries[entry.country_code]}</span><strong>${entry.score}</strong></li>`).join('')}</ol>`
        : '<p class="ranking-note">No other placements for this filter.</p>'}
    </section>
    <section class="empty personal-rank" aria-labelledby="personal-title">
      <div class="ranking-section-title"><h2 id="personal-title">Your rank</h2>${signedIn ? '<span class="badge demo-badge">Demo</span>' : ''}</div>
      <p>${signedIn
        ? me ? `#${me.pos} · ${me.score} ${unit} found · ${me.username}` : 'Your demo player has no rank for this filter.'
        : 'Sign in to see your personal rank. Sign-in is unavailable in this preview.'}</p>
      <button class="rank-preview-button" type="button" aria-pressed="${signedIn}">Preview signed-in state (Demo)</button>
    </section>`;
}

function rankingsPage(games, graphic) {
  const { game, country, period } = rankingPreview;
  return `
    <div class="ranking-heading">
      <div><h1>Leaderboards</h1><p class="welcome">Compare scores by game.</p></div>
      ${graphic('trophy', 'ranking-sticker sticker')}
    </div>
    <form class="rank-filters" aria-label="Leaderboard filters">
      <label>Game
        <select name="game">${games.map(item => `
          <option value="${item.id}" ${item.id === game ? 'selected' : ''} ${leaderboardSources[item.id] ? '' : 'disabled'}>${item.name}${leaderboardSources[item.id] ? '' : ' (unavailable)'}</option>`).join('')}</select>
      </label>
      <label>Country <span class="filter-tag">Prototype</span>
        <select name="country">
          <option value="">All countries</option>
          ${Object.entries(rankingCountries).map(([code, name]) => `<option value="${code}" ${code === country ? 'selected' : ''}>${name}</option>`).join('')}
        </select>
      </label>
      <fieldset>
        <legend>Time period <span class="filter-tag">Prototype</span></legend>
        <div class="period-options">${Object.entries(rankingPeriods).map(([value, label]) => `
          <label><input type="radio" name="period" value="${value}" ${period === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
      </fieldset>
    </form>
    <div id="ranking-results" aria-live="polite">${rankingResults()}</div>`;
}

function updateRankingResults() {
  const results = document.getElementById('ranking-results');
  results.innerHTML = rankingResults();
  return results;
}

document.addEventListener('change', event => {
  const input = event.target;
  if (!input.closest('.rank-filters')) return;
  rankingPreview[input.name] = input.value;
  updateRankingResults();
});

document.addEventListener('click', event => {
  if (!event.target.closest('.rank-preview-button')) return;
  rankingPreview.signedIn = !rankingPreview.signedIn;
  updateRankingResults().querySelector('.rank-preview-button').focus();
});
