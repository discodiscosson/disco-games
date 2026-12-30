// Both daily RPCs use Stockholm calendar days, including 23/25-hour days.
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' });
export function resetAt(day) {
  let end = Date.parse(day + 'T00:00:00Z') + 86400000;
  for (let i=0; i<3 && calendar.format(end - 1) !== day; i++) end -= 3600000;
  if (calendar.format(end - 1) !== day) throw Error('Invalid puzzle day');
  return end;
}

export function daily(api, renderWord) {
  const en = document.documentElement.lang === 'en';
  const t = (sw, eng) => en ? eng : sw;
  const id = key => document.getElementById(key);
  function node(tag, text, click) {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (click) n.addEventListener('click', click);
    return n;
  }
  const panel = id('panel');
  const content = id('panel-content');
  const flip = id('flip');
  const feedback = id('feedback');
  const other = node('button', t('Spela Eng','Play Swe'), () => flip.click());
  const clock = node('p');
  const info = node('div');
  const stats = node('section');
  const lang = t('SWE','ENG');
  let puzzle, play, awarded = false, errorTimer, deadline, loading;
  other.hidden = true;
  id('word-details').addEventListener('click', open);
  id('word-details').textContent = t('Visa resultat','View result');
  id('close-panel').textContent = t('Till spelbrädet','Back to board');
  panel.classList.add('word-details-panel');
  function clearError() {
    clearTimeout(errorTimer);
    if (feedback.classList.contains('invalid')) feedback.textContent = '';
    feedback.classList.remove('invalid');
  }
  function status(index, data) {
    const step = data?.done ? (data.won ? 2 : 3) : data?.guesses?.length ? 1 : 0;
    const label = t(['Inte påbörjat','Pågår','Löst','Ej löst'],['Not started','In progress','Solved','Unsolved'])[step];
    const tab = flip.children[index];
    tab.textContent = ['Swe','Eng'][index] + [' ○',' …',' ✓',' ✕'][step];
    tab.title = label;
    tab.dataset.state = step;
    flip.setAttribute('aria-description', Array.from(flip.children, n => n.textContent.slice(0,3)+' '+(n.title || '—')).join(', '));
  }
  async function refreshOther() {
    try {
      const data = api.otherPlay ? await api.otherPlay() :
        JSON.parse(localStorage.getItem(t('disco-mumla-eng-preview-v1','disco-mumla-preview-sample-v1')));
      status(en ? 0 : 1, data);
      other.hidden = Boolean(data?.done);
    } catch { other.hidden = true; }
  }
  function tick() {
    const minutes = Math.ceil((deadline - Date.now()) / 60000);
    clock.textContent = minutes > 0
      ? t('Nytt ord om ','New word in ') + Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min'
      : t('Ladda om för nästa ord.', 'Reload for the next word.');
  }
  function start(data) {
    puzzle = data;
    if (data.day) {
      deadline = resetAt(data.day);
      tick();
      setInterval(tick, 10000);
    }
    refreshOther();
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  }
  function update(data) {
    if (play === data && api.otherPlay) return;
    play = data;
    status(en ? 1 : 0, data);
    id('keyboard').hidden = data.done;
    id('word-details').hidden = !data.done;
  }
  async function submit(previous, guess, flipRow) {
    const row = previous.guesses.length;
    const changed = t('Nytt ord. Ladda om sidan.', 'New word. Reload to play.');
    if (deadline && Date.now() >= deadline) { feedback.textContent = changed; return; }
    try {
      const response = await api.guess(guess);
      if (response.status !== 'closed') {
        awarded = Boolean(puzzle.day && response.solved && response.done);
        try { await flipRow(row, response.result); } catch { /* Restore saved colors below. */ }
      }
    } catch (error) {
      if (error.code === 'invalid_word' || error.message === 'Finns inte i ordlistan.') {
        feedback.textContent = guess.toUpperCase() + t(' finns inte i ordlistan.', ' is not in the word list.');
        feedback.classList.add('invalid');
        errorTimer = setTimeout(clearError, 3000);
        return;
      }
      if (error.code === 'day_changed') { feedback.textContent = changed; return; }
      // A lost response or a second tab may have already closed this round.
    }
    try {
      const saved = await api.myPlay();
      if (deadline && Date.now() >= deadline) { location.reload(); return; }
      if (saved.done || saved.guesses.length > row) return saved;
      feedback.textContent = t('Kunde inte spara. Försök igen.', 'Could not save. Try again.');
    } catch {
      // Do not replay an uncertain write.
      feedback.textContent = t('Ladda om för att se sparade försök.', 'Reload to check saved guesses.');
      id('keyboard').inert = true;
    }
  }
  function showStats(s) {
    if (!s?.played) return;
    stats.append(node('h3',lang+' · '+t('Statistik','Statistics')),
      node('p',s.wins+' / '+s.played+t(' lösta',' solved')+' · '+Math.round(100*s.wins/s.played)+'%'),
      node('p',t('I rad ','Streak ')+s.streak+' · '+t('Bästa ','Best ')+s.best));
    if (s.dist?.length !== 6) return;
    const chart = node('div');
    chart.className = 'distribution';
    s.dist.forEach((count,i) => {
      const bar = node('progress');
      bar.max = Math.max(1,...s.dist);
      bar.value = count;
      bar.setAttribute('aria-label',(i+1)+t(' försök',' guesses'));
      chart.append(node('span',String(i+1)),bar,node('span',String(count)));
    });
    stats.append(chart);
  }
  async function details() {
    try {
      const word = await api.wordDetails();
      if (!word?.word) throw Error();
      info.replaceChildren(renderWord(word));
    } catch {
      loading = false;
      info.replaceChildren(node('button',t('Hämta ordet igen','Retry word details'), load));
    }
  }
  function load() {
    if (loading) return;
    loading = true;
    info.replaceChildren(node('p',play.won ? play.guesses.at(-1).toUpperCase() : t('Hämtar ordet…','Loading word…')));
    details();
  }
  function open() {
    if (!play?.done) return;
    if (!content.childElementCount) {
      const score = (play.won ? play.guesses.length : 'X') + '/6';
      id('panel-title').textContent = (play.won ? t('Snyggt! ','Nice work! ') : t('Nära! ','So close! ')) + score;
      if (awarded && play.won) panel.querySelector('header').append(node('span',t('+1 poäng','+1 point')));
      const caption = node('p',lang+' · '+puzzle.label);
      content.append(caption,info);
      if (!play.won) content.append(node('p',t('Dagens omgång är avslutad.', 'Done for today, not solved.')));
      content.append(clock,stats);
      if (puzzle.day) api.myStats().then(showStats).catch(()=>{});
      const squares = { hit:'🟦', near:'🟨', miss:'⬜' };
      const grid = play.results.map(row => row.map(c => squares[c]).join('')).join('\n');
      const text = 'Mumla '+lang+(puzzle.number ? ' #'+puzzle.number : ' Preview')+' '+score+'\n\n'+grid+'\n\ndisco.games/play/mumla'+t('','-eng');
      const note = node('div');
      note.setAttribute('role','status');
      async function copy() {
        try {
          await navigator.clipboard.writeText(text);
          note.textContent = t('Kopierat!', 'Copied!');
        } catch { note.replaceChildren(node('pre',text)); }
      }
      const actions = node('div');
      actions.className = 'share-actions';
      actions.append(node('button',t('Dela','Share'),async () => {
        if (!navigator.share) return copy();
        try { await navigator.share({text}); }
        catch (e) { if (e.name !== 'AbortError') note.replaceChildren(node('pre',text)); }
      }));
      if (navigator.share) actions.append(node('button',t('Kopiera','Copy'),copy));
      actions.append(other);
      content.append(actions,note);
    }
    load();
    if (!panel.open) panel.showModal();
  }
  function tileLabel(row,col,value,state) {
    return [t('Rad ','Row ')+(row+1),t('plats ','position ')+(col+1),value.toUpperCase() || t('tom','empty'),state].filter(Boolean).join(', ');
  }
  return {start, update, submit, clearError, open, tileLabel};
}
