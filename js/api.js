/**
 * api.js — КондитерПРО
 * PocketBase JS SDK вместо Node.js сервера.
 *
 * !! НАСТРОЙТЕ СВОЙ URL !!
 * Замените строку ниже на адрес вашего PocketBase сервера (Railway и т.д.)
 */
const PB_URL = 'https://ВАШ_ПРОЕКТ.up.railway.app';

const pb = new PocketBase(PB_URL);
pb.autoCancellation(false);

/* ── утилиты ─────────────────────────────────────────────────────────────── */
const _rec = r => r ? { ...r } : r;
const _list = a => (a || []).map(_rec);

/* ── CRUD factory ────────────────────────────────────────────────────────── */
function crud(col) {
  return {
    list:   ()      => pb.collection(col).getFullList({ sort: '-created' }).then(_list),
    get:    id      => pb.collection(col).getOne(id).then(_rec),
    create: data    => pb.collection(col).create(data).then(_rec),
    update: (id, d) => pb.collection(col).update(id, d).then(_rec),
    remove: id      => pb.collection(col).delete(id).then(() => ({ ok: true })),
  };
}

/* ── ROLES ───────────────────────────────────────────────────────────────── */
const Roles = {
  list:   ()      => pb.collection('roles').getFullList({ sort: 'name' }).then(_list),
  create: data    => pb.collection('roles').create(data).then(_rec),
  update: (id, d) => pb.collection('roles').update(id, d).then(_rec),
  async remove(id) {
    const all = await pb.collection('roles').getFullList();
    const rbac = all.filter(r => Array.isArray(r.pages) && r.pages.includes('rbac'));
    if (rbac.length <= 1 && rbac.find(r => r.id === id))
      throw new Error('Нельзя удалить последнюю роль администратора');
    await pb.collection('roles').delete(id);
    return { ok: true };
  },
};

/* ── USERS ───────────────────────────────────────────────────────────────── */
const Users = {
  list: () => pb.collection('users').getFullList({ sort: '-created' }).then(_list),
  async create({ username, name, password, roleId }) {
    return pb.collection('users').create({
      username, name, roleId,
      email: `${username}@konditer.local`,
      password, passwordConfirm: password,
      verified: true,
    }).then(_rec);
  },
  async update(id, p) {
    const d = {};
    if (p.name)     d.name   = p.name;
    if (p.roleId)   d.roleId = p.roleId;
    if (p.password) { d.password = p.password; d.passwordConfirm = p.password; }
    return pb.collection('users').update(id, d).then(_rec);
  },
  remove: id => pb.collection('users').delete(id).then(() => ({ ok: true })),
};

/* ── AUTH ────────────────────────────────────────────────────────────────── */
async function pbGetMe() {
  if (!pb.authStore.isValid) return null;
  try { await pb.collection('users').authRefresh(); }
  catch { pb.authStore.clear(); return null; }
  const u = pb.authStore.model;
  if (!u) return null;
  let pages = [], roleId = u.roleId || '', roleName = '';
  if (roleId) {
    try {
      const role = await pb.collection('roles').getOne(roleId);
      pages    = Array.isArray(role.pages) ? role.pages : [];
      roleName = role.name || '';
    } catch { /**/ }
  }
  return { userId: u.id, username: u.username, name: u.name, roleId, roleName, pages };
}

/* ── FILE UPLOAD ─────────────────────────────────────────────────────────── */
async function pbUploadFile(formData) {
  const file = formData.get('file');
  if (!file) throw new Error('Файл не выбран');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('original', file.name);
  const rec = await pb.collection('uploads').create(fd);
  return { filename: rec.id, original: file.name, url: pb.files.getUrl(rec, rec.file) };
}

/* ── LOGIN (из login.html) ───────────────────────────────────────────────── */
async function pbLogin(username, password) {
  try {
    await pb.collection('users').authWithPassword(username, password);
  } catch {
    await pb.collection('users').authWithPassword(`${username}@konditer.local`, password);
  }
}

/* ── Главный объект API ──────────────────────────────────────────────────── */
const API = {
  raw: crud('raw'), pkg: crud('pkg'), events: crud('events'),
  products: crud('products'), plan: crud('plan'),
  production: crud('production'), requests: crud('requests'),
  roles: Roles, users: Users,
  me()           { return pbGetMe(); },
  logout()       { pb.authStore.clear(); },
  uploadFile(fd) { return pbUploadFile(fd); },
};
