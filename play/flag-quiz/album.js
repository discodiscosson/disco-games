export const groupName = item => item.category === 'countries' ? item.continent : item.subcategory;
export const groupKey = item => JSON.stringify([item.category, groupName(item) ?? null]);
export const continentOrder = ['Europe','Asia','Africa','North America','South America','Oceania'];
const first = ['US States','UK & Crown Dependencies','Dutch Provinces','Italian Regions'];
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};

export function album(root, catalog, collected, missed, play, expanded) {
  const count = items => items.filter(item => collected.has(item.id)).length;
  const meter = items => {
    const bar = document.createElement('progress');
    bar.max = items.length;
    bar.value = count(items);
    bar.setAttribute('aria-label','Flags collected');
    return bar;
  };
  function button(label, items, practice = false) {
    const node = element('button',label);
    node.className = 'button';
    node.disabled = !items.some(item => !collected.has(item.id));
    node.onclick = () => play(items, practice);
    return node;
  }
  const countries = catalog.filter(item => item.category === 'countries');
  const remaining = countries.length - count(countries);
  const hero = element('section','');
  hero.className = 'album-hero';
  hero.innerHTML = '<svg aria-hidden="true"><use href="/mobile-shell/stickers.svg#flag"/></svg><h1>Your flag album</h1>';
  const actions = element('div','');
  actions.append(button(remaining ? 'Play '+Math.min(10,remaining)+' country '+(remaining===1?'flag':'flags') : 'Countries complete', countries),
    button('Missed ('+missed.size+')',catalog.filter(item => missed.has(item.id)),true));
  hero.append(element('p',count(catalog)+' of '+catalog.length+' flags collected'),meter(catalog),actions);
  root.replaceChildren(hero);
  for (const [type,title] of [['countries','Countries'],['regions','States & regions'],['coat_of_arms','Coats of arms']]) {
    const items = catalog.filter(item => item.category === type);
    if (!items.length) continue;
    const heading = element('h2',title);
    heading.append(element('small',count(items)+' / '+items.length));
    const list = element('div','');
    list.className = type;
    const priority = type === 'countries' ? continentOrder : first;
    const rank = name => priority.includes(name) ? priority.indexOf(name) : priority.length;
    const groups = [...new Set(items.map(groupName))].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b,'en'));
    for (const name of groups) {
      const subset = items.filter(item => groupName(item) === name);
      const card = button('',subset);
      card.append(element('strong',name),meter(subset),element('span',count(subset)+' / '+subset.length));
      if (card.disabled && type === 'countries') card.append(element('small','COMPLETE'));
      list.append(card);
    }
    if (type === 'regions' && groups.length > 4) {
      const toggle = element('button','');
      toggle.className = 'expand';
      const update = open => {
        list.classList.toggle('collapsed',!open);
        toggle.setAttribute('aria-expanded',String(open));
        toggle.textContent = open ? 'Show fewer collections' : 'Show all collections';
      };
      update(expanded);
      toggle.onclick = () => update(list.classList.contains('collapsed'));
      list.append(toggle);
    }
    root.append(heading,list);
  }
}
