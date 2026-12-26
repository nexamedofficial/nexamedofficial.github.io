/* NEXAMED accounts: the sign-in card.
   One card, two ways in (email and password, or Google), a name asked once, and
   the answers this device already holds uploaded on the first sign-in so nothing
   a student did before is lost. Nothing here runs until the project is configured
   in supabase-config.js. */
const cfg = window.NX_SUPABASE || {};
const ready = !!(cfg.url && cfg.anonKey);
let supabase = null;
async function connect() {
  /* loaded only once the project is configured, so an unconfigured card still
     renders and explains itself instead of failing on a missing import */
  const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/+esm');
  supabase = mod.createClient(cfg.url, cfg.anonKey, {
    auth: {
      /* one sign-in, and it stays: the session is kept in this browser, renewed
         before it expires, and read back from a link if one arrives with it */
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'sb-ufjrnyphwwjuhxpqwhnw-auth-token',
      flowType: 'implicit'
    }
  });
}

const BANKS = [
  'nexamed.id1.quiz.progress.v1',
  'nexamed.foundation.quiz.progress.v1',
  'nexamed.cns.quiz.progress.v1',
  'nexamed.concept2.quiz.progress.v1',
  'nexamed.tropical.quiz.progress.v1',
  'nexamed.tropical.wagdy.quiz.progress.v1',
  'nexamed.tropical.end.quiz.progress.v1'
];

const $ = (id) => document.getElementById(id);
/* the loader: the NEXAMED mark with a gold arc travelling round it, shown while
   the page checks for a session and while a request is in flight, and taken down
   the moment the request answers, right or wrong */
function busy(on, text) {
  const box = $('authLoading');
  const label = $('authLoadingText');
  if (!box) return;
  if (text && label) label.textContent = text;
  box.hidden = !on;
}
/* a session can outlive the account it belongs to: if the row is gone, the
   device must stop reading as signed in, so the header chip goes back to
   "Sign in" and the card goes back to the sign-in form */
function resetHeader() {
  const link = document.getElementById('nxAccountLink');
  if (!link) return;
  link.textContent = 'Sign in';
  link.classList.remove('nx-account--in');
  link.removeAttribute('title');
}

const msg = (el, text, kind) => {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'auth-msg' + (kind ? ' is-' + kind : '');
};

function show(which) {
  const panes = { signIn: $('paneSignIn'), signUp: $('paneSignUp'), name: $('paneName') };
  const tabs = { signIn: $('tabSignIn'), signUp: $('tabSignUp') };
  Object.keys(panes).forEach((key) => {
    const pane = panes[key];
    if (!pane) return;
    if (key === which) {
      pane.hidden = false;
      pane.classList.remove('is-out');
      requestAnimationFrame(() => { pane.style.opacity = '1'; pane.style.transform = 'translateX(0)'; });
    } else {
      pane.hidden = true;
    }
  });
  if (tabs.signIn) tabs.signIn.setAttribute('aria-selected', String(which === 'signIn'));
  if (tabs.signUp) tabs.signUp.setAttribute('aria-selected', String(which === 'signUp'));
  const tabsRow = document.querySelector('.auth-tabs');
  if (tabsRow) tabsRow.hidden = which === 'name';
  if (which === 'name') {
    $('authEyebrow').textContent = 'One last thing';
    $('authTitle').textContent = 'What should we call you?';
    $('authLede').textContent = 'Asked once. After this the site greets you by your own name.';
  } else if (which === 'signUp') {
    $('authEyebrow').textContent = 'Your account';
    $('authTitle').textContent = 'Create your account.';
    $('authLede').textContent = 'Your answers, your streak and the last thing you studied, on every device you sign in on.';
  } else {
    $('authEyebrow').textContent = 'Your account';
    $('authTitle').textContent = 'Keep your progress with you.';
    $('authLede').textContent = 'Sign in and your answers, your streak and the last thing you studied follow you from one device to the next.';
  }
}

async function mergeDeviceProgress(userId) {
  const rows = [];
  for (const key of BANKS) {
    let store = null;
    try { store = JSON.parse(localStorage.getItem(key) || 'null'); } catch (err) { store = null; }
    const answered = store && store.answered;
    if (!answered || typeof answered !== 'object') continue;
    for (const id of Object.keys(answered)) {
      const entry = answered[id];
      if (!entry || typeof entry !== 'object') continue;
      rows.push({
        user_id: userId,
        question_id: id,
        selected: entry.selected == null ? null : String(entry.selected),
        correct: !!entry.correct,
        at: entry.at || new Date().toISOString()
      });
    }
  }
  if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { error } = await supabase.from('answers').upsert(chunk, { onConflict: 'user_id,question_id', ignoreDuplicates: false });
    if (error) return -1;
  }
  return rows.length;
}

/* the numbers under the name on the card: the same server counts the board and
   the progress page use, so the three can never disagree */
async function showCardStats() {
  const el = $('signedInStats');
  if (!el) return;
  try {
    const { data, error } = await supabase.rpc('nx_my_stats');
    const s = data && data[0];
    if (error || !s) { el.hidden = true; return; }
    const bits = [];
    bits.push(s.streak > 0 ? s.streak + '-day streak' : 'No streak yet');
    bits.push(s.answers_7d + (s.answers_7d === 1 ? ' question in the last 7 days' : ' questions in the last 7 days'));
    bits.push(s.total + ' answered in all');
    el.textContent = bits.join(' \u00b7 ');
    el.hidden = false;
  } catch (err) { el.hidden = true; }
}

function showSignedIn(profile, user) {
  const pane = $('paneSignedIn');
  if (!pane) return;
  $('paneSignIn').hidden = true;
  $('paneSignUp').hidden = true;
  $('paneName').hidden = true;
  pane.hidden = false;
  const tabs = document.querySelector('.auth-tabs');
  if (tabs) tabs.hidden = true;
  $('authEyebrow').textContent = 'Your account';
  $('authTitle').textContent = 'You are signed in.';
  $('authLede').textContent = 'Your answers and your streak follow this account from one device to the next.';
  $('signedInName').textContent = profile && profile.name ? profile.name : 'Your account';
  $('signedInEmail').textContent = user && user.email ? user.email : '';
  /* the name lives on the account, so the header chip reads it on any device
     the moment the session lands, not only on the device that typed it */
  if (profile && profile.name) {
    try { localStorage.setItem('nx.account', JSON.stringify({ name: profile.name, email: (user && user.email) || '' })); } catch (err) { /* storage full */ }
  }
  try { localStorage.setItem('nx.seen', String(Date.now())); } catch (err) { /* storage off */ }
  showCardStats();
}

/* Where the gate sends a visitor back to. The card is handed the page the
   visitor asked for (?next=), and keeps a copy in this tab in case they confirm
   their address by email and come back through a link with no query on it.
   Anything that is not a plain path on this site is ignored, and the account
   pages are never a destination, so the card cannot send itself to itself. */
function nextTarget() {
  let asked = '';
  try { asked = new URLSearchParams(location.search).get('next') || ''; } catch (err) { asked = ''; }
  let kept = '';
  try { kept = sessionStorage.getItem('nx.gate.next') || ''; } catch (err) { kept = ''; }
  const raw = asked || kept;
  if (!raw || raw.charAt(0) !== '/') return '';
  if (raw.charAt(1) === '/' || raw.charAt(1) === '\\') return '';
  if (/^\/account(\/|$|\?|#)/i.test(raw)) return '';
  return raw;
}
function forgetNext() {
  try { sessionStorage.removeItem('nx.gate.next'); } catch (err) { /* storage off */ }
}
function goNext() {
  const target = nextTarget();
  forgetNext();
  location.replace(target || '/');
}
/* signing out always lands on the account screen, never on a page the gate
   would have to bounce anyway */
function goAccount() {
  forgetNext();
  location.replace('/account/');
}

let justSubmitted = false;

async function afterSignIn(session) {
  if (!session || !session.user) return;
  const user = session.user;
  const { data: profile, error } = await supabase.from('profiles').select('name').eq('id', user.id).maybeSingle();
  if (error) {
    msg($('msgSignIn'), 'Signed in, but the profile could not be read. Please try again.', 'error');
    return;
  }
  if (!profile || !profile.name) {
    /* no profile row: either a brand-new account that still needs a name, or a
       session left behind by an account that no longer exists. Ask the server
       which, and clear the device if the user is gone. */
    const { data: who, error: whoError } = await supabase.auth.getUser();
    if (whoError || !who || !who.user) {
      await supabase.auth.signOut().catch(() => {});
      try { localStorage.removeItem('nx.account'); } catch (err) { /* nothing stored */ }
      resetHeader();
      show('signIn');
      msg($('msgSignIn'), 'That account is no longer active. Sign in again, or create a new one.', 'error');
      return;
    }
    show('name');
    return;
  }
  if (!justSubmitted) { showSignedIn(profile, user); return; }
  showSignedIn(profile, user);
  await mergeDeviceProgress(user.id);
  await supabase.rpc('touch_last_seen');
  goNext();
}

async function wire() {
  if (!ready) {
    const note = 'Accounts are being switched on. The card will work as soon as the project is connected.';
    msg($('msgSignIn'), note);
    msg($('msgSignUp'), note);
    ['btnSignIn', 'btnSignUp', 'btnGoogle', 'btnGoogleUp', 'linkForgot'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.setAttribute('aria-disabled', 'true');
      el.addEventListener('click', (ev) => { ev.preventDefault(); msg($('msgSignIn'), note); });
    });
    return;
  }

  await connect();

  /* the reset page sends people here once the new password is saved, and the
     card says so plainly on the sign-in form */
  try {
    if (new URLSearchParams(location.search).get('reset') === 'done') {
      msg($('msgSignIn'), 'Your password has been changed. Sign in with the new one.', 'ok');
    }
  } catch (err) { /* no query string */ }

  $('tabSignIn').addEventListener('click', () => show('signIn'));
  $('tabSignUp').addEventListener('click', () => show('signUp'));

  $('paneSignIn').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = $('inEmail').value.trim();
    const password = $('inPassword').value;
    if (!email || !password) { msg($('msgSignIn'), 'Enter your email and your password.', 'error'); return; }
    msg($('msgSignIn'), '');
    justSubmitted = true;
    busy(true, 'Signing you in…');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) { busy(false); msg($('msgSignIn'), error.message, 'error'); return; }
    await afterSignIn(data.session);
    busy(false);
  });

  $('paneSignUp').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = $('upEmail').value.trim();
    const password = $('upPassword').value;
    if (!email || !password) { msg($('msgSignUp'), 'Enter an email and a password.', 'error'); return; }
    if (password.length < 8) { msg($('msgSignUp'), 'The password needs eight characters or more.', 'error'); return; }
    msg($('msgSignUp'), '');
    justSubmitted = true;
    busy(true, 'Creating your account…');
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { emailRedirectTo: location.origin + '/account/' }
    });
    if (error) { busy(false); msg($('msgSignUp'), error.message, 'error'); return; }
    if (data.session) { await afterSignIn(data.session); busy(false); return; }
    busy(false);
    msg($('msgSignUp'), 'Check your email: one link confirms the address, and then you are in.', 'ok');
  });

  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + '/account/' }
    });
    if (error) msg($('msgSignIn'), error.message, 'error');
  };
  $('btnGoogle').addEventListener('click', google);
  $('btnGoogleUp').addEventListener('click', google);

  $('linkForgot').addEventListener('click', async (ev) => {
    ev.preventDefault();
    const email = $('inEmail').value.trim();
    if (!email) { msg($('msgSignIn'), 'Type your email first, then tap the link again.', 'error'); return; }
    /* say something the moment the link is tapped: a student who taps and sees
       nothing taps again, and the second request is the one that gets refused */
    msg($('msgSignIn'), 'Sending a reset link to ' + email + ' \u2026', 'ok');
    let error = null;
    try {
      const out = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/account/reset/' });
      error = out && out.error;
    } catch (err) {
      error = err || { message: 'The request did not go through. Check the connection and try again.' };
    }
    if (error && /rate limit/i.test(String(error.message || ''))) {
      msg($('msgSignIn'), 'Too many emails have gone out from the site just now. Try again in a few minutes.', 'error');
      return;
    }
    msg($('msgSignIn'), error
      ? String(error.message || 'The request did not go through. Try again in a minute.')
      : 'A reset link is on its way to ' + email + '. Open it to choose a new password.', error ? 'error' : 'ok');
  });

  const signOut = $('btnSignOut');
  if (signOut) {
    signOut.addEventListener('click', async () => {
      busy(true, 'Signing you out…');
      await supabase.auth.signOut();
      try { localStorage.removeItem('nx.account'); } catch (err) { /* nothing stored */ }
      busy(false);
      goAccount();
    });
  }

  $('paneName').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = $('nameField').value.trim();
    if (!name) { msg($('msgName'), 'Type the name you want the site to use.', 'error'); return; }
    const { data: sessionData } = await supabase.auth.getUser();
    const user = sessionData && sessionData.user;
    if (!user) { msg($('msgName'), 'The session ended. Please sign in again.', 'error'); return; }
    const { error } = await supabase.from('profiles').upsert({ id: user.id, name }, { onConflict: 'id' });
    if (error) { msg($('msgName'), error.message, 'error'); return; }
    msg($('msgName'), '');
    busy(true, 'Saving your name…');
    try { localStorage.setItem('nx.account', JSON.stringify({ name: name, email: user.email || '' })); } catch (err) { /* storage full */ }
    await mergeDeviceProgress(user.id);
    await supabase.rpc('touch_last_seen');
    busy(false);
    goNext();
  });

  busy(true, 'Checking your session…');
  supabase.auth.getSession().then(async ({ data }) => {
    if (data && data.session) {
      await afterSignIn(data.session);
      /* someone the gate sent here who is already signed in goes straight back
         to the page they asked for. A brand-new account still gets asked for
         its name first. */
      if (!justSubmitted && nextTarget()) {
        let known = null;
        try { known = JSON.parse(localStorage.getItem('nx.account') || 'null'); } catch (err) { known = null; }
        if (known && known.name) { goNext(); return; }
      }
    }
    busy(false);
  }).catch(() => { busy(false); });
}

wire().catch(() => { msg($('msgSignIn'), 'The sign-in card could not load. Check the connection and reload.'); });
