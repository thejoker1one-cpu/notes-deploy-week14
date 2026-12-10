const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('token');
let email = localStorage.getItem('email');

function show(msg, el = 'auth-msg', ok = false) {
  $(el).textContent = msg || '';
  $(el).className = 'msg' + (ok ? ' ok' : '');
}

function setView() {
  const logged = !!token;
  $('auth-view').hidden = logged;
  $('notes-view').hidden = !logged;
  if (logged) { $('who').textContent = email; loadNotes(); }
}

function logout(message) {
  token = null; email = null;
  localStorage.removeItem('token');
  localStorage.removeItem('email');
  setView();
  show(message || '');
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API_URL + path, { ...options, headers });
  if (res.status === 401 && token) {
    logout('Сессия истекла — войдите снова');
    throw new Error('401');
  }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error((data && data.error) || 'Ошибка запроса');
  return data;
}

async function auth(path) {
  show('');
  try {
    const data = await api(path, {
      method: 'POST',
      body: JSON.stringify({ email: $('email').value, password: $('password').value }),
    });
    return data;
  } catch (e) { show(e.message); }
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = await auth('/auth/login');
  if (data) {
    token = data.token; email = data.email;
    localStorage.setItem('token', token);
    localStorage.setItem('email', email);
    $('password').value = '';
    setView();
  }
});

$('register-btn').addEventListener('click', async () => {
  const data = await auth('/auth/register');
  if (data) show('Аккаунт создан! Теперь нажмите «Войти».', 'auth-msg', true);
});

$('logout').addEventListener('click', () => logout());

$('note-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/notes', { method: 'POST', body: JSON.stringify({ title: $('title').value, text: $('text').value }) });
    $('title').value = ''; $('text').value = '';
    loadNotes();
  } catch (err) { if (err.message !== '401') show(err.message, 'notes-msg'); }
});

async function loadNotes() {
  try {
    const notes = await api('/notes');
    show('', 'notes-msg');
    const ul = $('notes');
    ul.innerHTML = '';
    if (!notes.length) { show('Заметок пока нет — добавьте первую!', 'notes-msg', true); return; }
    for (const n of notes) {
      const li = document.createElement('li');
      const h = document.createElement('b'); h.textContent = n.title;
      const p = document.createElement('p'); p.textContent = n.text;
      const del = document.createElement('button');
      del.textContent = 'Удалить'; del.className = 'secondary small';
      del.onclick = async () => {
        try { await api('/notes/' + n.id, { method: 'DELETE' }); loadNotes(); }
        catch (err) { if (err.message !== '401') show(err.message, 'notes-msg'); }
      };
      li.append(h, p, del);
      ul.append(li);
    }
  } catch (err) { if (err.message !== '401') show(err.message, 'notes-msg'); }
}

setView();
