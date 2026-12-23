/* NEXAMED: the page the recovery link lands on.
   The link in the email carries a one-time token. This page takes it, lets the
   student choose a new password, and then sends them back to the account screen
   signed out, with the card saying the password changed. Every way the link can
   fail has its own sentence on the page instead of a dead end. */
const cfg = window.NX_SUPABASE || {};
const ready = !!(cfg.url && cfg.anonKey);
let supabase = null;

const $ = (id) => document.getElementById(id);

function busy(on, text) {
  const box = $('authLoading');
  const label = $('authLoadingText');
  if (!box) return;
  if (text && label) label.textContent = text;
  box.hidden = !on;
}

function msg(text, kind) {
  const el = $('msgReset');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'auth-msg' + (kind ? ' is-' + kind : '');
}

/* the form is only ever shown when a real recovery session is in hand */
function showForm() {
  $('paneDead').hidden = true;
  $('paneReset').hidden = false;
  busy(false);
  const first = $('newPassword');
  if (first) first.focus();
}

/* a link that cannot be used: expired, already used, or not a recovery link at
   all. The page says which in plain words and offers the way back. */
function showDead(text) {
  $('paneReset').hidden = true;
  $('paneDead').hidden = false;
  $('deadMessage').textContent = text;
  $('resetTitle').textContent = 'That link cannot be used.';
  $('resetLede').textContent = 'Nothing has changed on your account.';
  busy(false);
}

function hashParams() {
  const out = {};
  const raw = (location.hash || '').replace(/^#/, '');
  if (!raw) return out;
  raw.split('&').forEach((pair) => {
    const i = pair.indexOf('=');
    if (i < 0) return;
    out[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
  });
  return out;
}

function queryParams() {
  const out = {};
  try {
    new URLSearchParams(location.search).forEach((value, key) => { out[key] = value; });
  } catch (err) { /* no query */ }
  return out;
}

/* the token is spent the moment it is read, so it is taken out of the address
   bar before anything else happens: a refresh or a shared screenshot of the
   address can never carry it on */
function cleanAddress() {
  try { history.replaceState(null, '', location.pathname); } catch (err) { /* nothing to clean */ }
}

async function takeSession() {
  const hash = hashParams();
  const query = queryParams();

  if (hash.error || hash.error_description) {
    const code = hash.error_code || hash.error || '';
    cleanAddress();
    if (/expired|invalid/i.test(code) || /expired/i.test(hash.error_description || '')) {
      showDead('This link has expired. Recovery links last one hour, and they work once.');
    } else {
      showDead('This link has already been used, or it is not a recovery link. Ask for a fresh one from the account screen.');
    }
    return;
  }

  if (hash.access_token && hash.refresh_token) {
    cleanAddress();
    const { error } = await supabase.auth.setSession({
      access_token: hash.access_token,
      refresh_token: hash.refresh_token
    });
    if (error) {
      showDead('This link has expired or has already been used. Ask for a fresh one from the account screen.');
      return;
    }
    showForm();
    return;
  }

  /* the other shapes a Supabase link can arrive in */
  if (query.code) {
    cleanAddress();
    const { error } = await supabase.auth.exchangeCodeForSession(query.code);
    if (error) {
      showDead('This link has expired or has already been used. Ask for a fresh one from the account screen.');
      return;
    }
    showForm();
    return;
  }
  if (query.token_hash) {
    cleanAddress();
    const { error } = await supabase.auth.verifyOtp({ token_hash: query.token_hash, type: query.type || 'recovery' });
    if (error) {
      showDead('This link has expired or has already been used. Ask for a fresh one from the account screen.');
      return;
    }
    showForm();
    return;
  }

  showDead('This page needs the link from the recovery email. Open that link, or ask for a new one from the account screen.');
}

async function wire() {
  if (!ready) {
    showDead('Accounts are being switched on. Try again in a moment.');
    return;
  }

  const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/+esm');
  supabase = mod.createClient(cfg.url, cfg.anonKey);

  busy(true, 'Checking your link…');
  await takeSession();

  $('paneReset').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const one = $('newPassword').value;
    const two = $('newPassword2').value;
    if (!one || !two) { msg('Type the new password in both boxes.', 'error'); return; }
    if (one.length < 8) { msg('The password needs eight characters or more.', 'error'); return; }
    if (one !== two) { msg('The two passwords do not match. Type them again.', 'error'); return; }
    msg('');
    busy(true, 'Saving the new password…');
    const { error } = await supabase.auth.updateUser({ password: one });
    if (error) {
      busy(false);
      const text = String(error.message || '');
      if (/should be different|same password/i.test(text)) {
        msg('That is the password you already had. Choose a different one.', 'error');
      } else if (/weak|strength|characters/i.test(text)) {
        msg('That password is too weak. Use eight characters or more, and mix letters and numbers.', 'error');
      } else {
        msg(text || 'The password could not be saved. Try again.', 'error');
      }
      return;
    }
    /* the new password is set: sign this tab out so the card opens on the
       sign-in form, and let the card say the password changed */
    try { await supabase.auth.signOut(); } catch (err) { /* the password is already set */ }
    try { localStorage.removeItem('nx.account'); } catch (err) { /* nothing stored */ }
    location.replace('/account/?reset=done');
  });
}

wire().catch(() => {
  showDead('This link could not be checked. Check the connection and open it again.');
});
