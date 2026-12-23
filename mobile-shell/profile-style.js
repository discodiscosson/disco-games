// Profile customization is intentionally independent of scoring and leaderboard ranking.
const discoProfilePalette = Object.freeze([
  {
    "id": "lime",
    "name": "Lime",
    "background": "#d7fa54",
    "foreground": "#17131f"
  },
  {
    "id": "sun",
    "name": "Sun",
    "background": "#ffe54e",
    "foreground": "#17131f"
  },
  {
    "id": "sky",
    "name": "Sky",
    "background": "#7bdcf6",
    "foreground": "#17131f"
  },
  {
    "id": "lilac",
    "name": "Lilac",
    "background": "#d6b6fa",
    "foreground": "#17131f"
  },
  {
    "id": "bubblegum",
    "name": "Bubblegum",
    "background": "#ff69b4",
    "foreground": "#17131f"
  },
  {
    "id": "peach",
    "name": "Peach",
    "background": "#ffc99b",
    "foreground": "#17131f"
  },
  {
    "id": "tangerine",
    "name": "Tangerine",
    "background": "#ffb36b",
    "foreground": "#17131f"
  },
  {
    "id": "mint",
    "name": "Mint",
    "background": "#8ff0c4",
    "foreground": "#17131f"
  },
  {
    "id": "butter",
    "name": "Butter",
    "background": "#fff3a8",
    "foreground": "#17131f"
  },
  {
    "id": "blush",
    "name": "Blush",
    "background": "#ffc4dd",
    "foreground": "#17131f"
  },
  {
    "id": "coral",
    "name": "Coral",
    "background": "#ff8a7a",
    "foreground": "#17131f"
  },
  {
    "id": "lavender",
    "name": "Lavender",
    "background": "#b9b4ff",
    "foreground": "#17131f"
  },
  {
    "id": "periwinkle",
    "name": "Periwinkle",
    "background": "#9fb8ff",
    "foreground": "#17131f"
  },
  {
    "id": "aqua",
    "name": "Aqua",
    "background": "#5fe3e0",
    "foreground": "#17131f"
  },
  {
    "id": "pistachio",
    "name": "Pistachio",
    "background": "#c6eda0",
    "foreground": "#17131f"
  },
  {
    "id": "sand",
    "name": "Sand",
    "background": "#efe3cf",
    "foreground": "#17131f"
  },
  {
    "id": "grape",
    "name": "Grape",
    "background": "#6a3fd1",
    "foreground": "#ffffff"
  },
  {
    "id": "cherry",
    "name": "Cherry",
    "background": "#d6245f",
    "foreground": "#ffffff"
  },
  {
    "id": "ocean",
    "name": "Ocean",
    "background": "#1f6fd6",
    "foreground": "#ffffff"
  },
  {
    "id": "ink",
    "name": "Ink",
    "background": "#17131f",
    "foreground": "#ffffff"
  }
]);
const discoProfileColors = new Set(discoProfilePalette.map(color => color.id));
const validProfileInitials = value => typeof value === 'string' && Array.from(value).length >= 1 &&
  Array.from(value).length <= 3 && !/[\p{C}\p{Z}]/u.test(value);

function normalizeProfileStyle(style) {
  return {
    initials: validProfileInitials(style?.initials) ? style.initials : null,
    color: discoProfileColors.has(style?.color) ? style.color : null
  };
}
function setProfileStyle(avatar, card, style, fallback) {
  const { initials, color } = normalizeProfileStyle(style);
  if (avatar) {
    avatar.textContent = initials || fallback;
    avatar.dataset.avatarLength = String(Array.from(avatar.textContent).length);
  }
  for (const element of [avatar, card]) {
    if (!element) continue;
    if (color) element.dataset.profileColor = color;
    else delete element.dataset.profileColor;
  }
}

// One bounded public request per leaderboard, using only existing opaque profile IDs.
async function readPublicProfileStyles(ids, signal) {
  if (!sharesGameSession || SUPABASE_URL !== productionAuthOrigin) return {};
  const safe = [...new Set(ids.filter(id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)))].slice(0, 20);
  if (!safe.length) return {};
  try {
    const url = new URL('/rest/v1/rpc/disco_profile_styles', productionAuthOrigin);
    url.searchParams.set('p_ids', safe.join(','));
    const response = await fetch(url, { method: 'GET', headers: { apikey: SUPABASE_ANON_KEY },
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal });
    if (!response.ok) return {};
    const data = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return Object.fromEntries(safe.filter(id => Object.hasOwn(data, id)).map(id => [id, normalizeProfileStyle(data[id])]));
  } catch { return {}; }
}
async function paintBoardProfileStyles(results, signal) {
  const avatars = [...results.querySelectorAll('[data-board-profile-style]')];
  const styles = await readPublicProfileStyles(avatars.map(el => el.dataset.boardProfileStyle), signal);
  if (signal.aborted || !results.isConnected) return;
  for (const avatar of avatars) {
    if (!avatar.isConnected || !Object.hasOwn(styles, avatar.dataset.boardProfileStyle)) continue;
    setProfileStyle(avatar, null, styles[avatar.dataset.boardProfileStyle], avatar.textContent);
  }
}

function profileStyleForm() {
  const style = normalizeProfileStyle(shellAuth.profile?.style);
  const automatic = profileInitials(shellAuth.profile?.username || 'Player');
  const option = (id, name, checked, color = '') => '<label class="profile-color-option">' +
    '<input type="radio" name="color" value="' + id + '"' + (checked ? ' checked' : '') + '>' +
    '<span class="profile-color-swatch"' + (color ? ' data-profile-color="' + color + '"' : '') + ' aria-hidden="true">Aa</span>' +
    '<span>' + name + '</span></label>';
  return `<form class="profile-style-form" data-profile-style-form>
    <div class="profile-style-preview" data-style-preview-card${style.color ? ' data-profile-color="' + style.color + '"' : ''}>
      <span class="profile-style-preview-avatar" data-style-preview-avatar${style.color ? ' data-profile-color="' + style.color + '"' : ''} data-avatar-length="${Array.from(style.initials || automatic).length}">${escapeRankingText(style.initials || automatic)}</span>
      <div><strong>Profile preview</strong><small>Shown on your profile and leaderboards</small></div>
    </div>
    <label class="profile-style-label">Avatar initials
      <input name="initials" type="text" maxlength="6" autocomplete="off" spellcheck="false" placeholder="${escapeRankingText(automatic)}" value="${escapeRankingText(style.initials || '')}" aria-describedby="profile-style-help">
    </label>
    <p id="profile-style-help">Choose 1–3 characters. Leave empty to use initials from your display name.</p>
    <fieldset><legend>Profile color</legend>
      <div class="profile-color-grid">${option('default', 'Automatic', !style.color)}${discoProfilePalette.map(color => option(color.id, color.name, style.color === color.id, color.id)).join('')}</div>
    </fieldset>
    <p data-style-status role="status" hidden></p>
    <button class="profile-button profile-name-save" type="submit">Save appearance</button>
  </form>`;
}

function previewProfileStyle(form) {
  const initials = form.elements.initials.value.trim();
  const color = form.elements.color.value;
  setProfileStyle(form.querySelector('[data-style-preview-avatar]'), form.querySelector('[data-style-preview-card]'),
    { initials, color }, profileInitials(shellAuth.profile?.username || 'Player'));
}

document.addEventListener('input', event => {
  const form = event.target.closest('[data-profile-style-form]');
  if (form) previewProfileStyle(form);
});
document.addEventListener('change', event => {
  const form = event.target.closest('[data-profile-style-form]');
  if (form) previewProfileStyle(form);
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-profile-style-form]')) return;
  event.preventDefault();
  if (!canEditProfileName() || shellAuth.loading || shellAuth.busy) return;
  const submit = form.querySelector('[type=submit]');
  const status = form.querySelector('[data-style-status]');
  if (submit.disabled) return;
  const initials = form.elements.initials.value.trim() || null;
  const choice = form.elements.color.value;
  const color = choice === 'default' ? null : choice;
  const showError = message => { status.textContent = message; status.hidden = false; };
  if ((initials !== null && !validProfileInitials(initials)) || (color !== null && !discoProfileColors.has(color))) {
    showError('Choose 1–3 characters without spaces or control characters, and a listed color.');
    return;
  }
  const userId = shellAuth.user.id, revision = authRevision, client = shellAuth.privateClient;
  submit.disabled = true;
  status.textContent = 'Saving…'; status.hidden = false;
  try {
    const { data, error } = await client.rpc('disco_set_profile_style', { p_initials: initials, p_color: color });
    if (error || !data || data.initials !== initials || data.color !== color) throw new Error('Save failed');
    if (revision !== authRevision || shellAuth.user?.id !== userId) return;
    updateShellAuth({ profile: { ...shellAuth.profile, style: normalizeProfileStyle(data) }, notice: 'Profile appearance saved.', error: '' });
    document.querySelector('[data-profile-style-form]')?.closest('details')?.setAttribute('open', '');
  } catch {
    if (form.isConnected && revision === authRevision && shellAuth.user?.id === userId) showError('Could not save your appearance. Try again.');
  } finally { if (submit.isConnected) submit.disabled = false; }
});
