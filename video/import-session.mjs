// Builds .profile/state.json from a tenant.session.token value saved in .profile/token (never printed).
import fs from 'node:fs';
const dir = new URL('./.profile/', import.meta.url).pathname;
const HOST = process.argv[2] || 'blambodh.atlassian.net';
const OUTFILE = process.argv[3] || 'state.json';
const value = fs.readFileSync(dir + 'token', 'utf8').trim();
const expires = Math.floor(Date.now() / 1000) + 2 * 24 * 3600;
const cookie = (domain) => ({ name: 'tenant.session.token', value, domain, path: '/', expires, httpOnly: true, secure: true, sameSite: 'None' });
fs.writeFileSync(dir + OUTFILE, JSON.stringify({ cookies: [cookie(HOST)], origins: [] }), { mode: 0o600 });
fs.unlinkSync(dir + 'token');
console.log('Session imported.');
