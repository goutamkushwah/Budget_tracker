/* =============================================
   Auth Helper — static/js/auth.js
   Used by both login.html and register.html
   ============================================= */

function showMsg(elId, text, ok) {
  const el = document.getElementById(elId);
  el.textContent  = text;
  el.className    = 'form-msg ' + (ok ? 'success' : 'error');
  el.style.display = 'block';
}

/**
 * Send a JSON POST to a Flask auth endpoint.
 * Shows loading state on the button, displays errors automatically.
 * Returns the parsed response JSON (or null on network error).
 */
async function authRequest(url, body, btnId, originalLabel) {
  const btn = document.getElementById(btnId);
  btn.disabled    = true;
  btn.textContent = 'Please wait…';

  // Hide any previous message
  const msgEl = document.getElementById('authMsg');
  if (msgEl) msgEl.style.display = 'none';

  try {
    const res  = await fetch(url, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(body)
    });
    const data = await res.json();

    if (!data.success) {
      showMsg('authMsg', data.message, false);
    }

    return data;

  } catch (err) {
    showMsg('authMsg', 'Network error. Please try again.', false);
    return null;

  } finally {
    btn.disabled    = false;
    btn.textContent = originalLabel;
  }
}
