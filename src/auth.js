// Cloudflare Access does the login, in front of every private subdomain. It signs each request it lets through;
// this checks that signature, so nothing gets in around it.
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = s => JSON.parse(new TextDecoder().decode(bytes(s)));
let keys = [], fetched = 0;

async function findKey(team, kid) {
  let k = keys.find(k => k.kid === kid);
  if (!k && Date.now() - fetched > 60_000) {
    const res = await fetch(`${team}/cdn-cgi/access/certs`);
    if (res.ok) { keys = (await res.json()).keys; fetched = Date.now(); }
    k = keys.find(k => k.kid === kid);
  }
  return k;
}

// What the signed login says (email for a person, common_name for the uploader), or null.
export async function claims(req, env, aud) {
  try {
    const [h, p, s] = req.headers.get('Cf-Access-Jwt-Assertion').split('.'), head = json(h), user = json(p), now = Date.now() / 1000;
    if (head.alg !== 'RS256' || user.iss !== env.ACCESS_TEAM || ![].concat(user.aud).includes(aud) || !(user.exp > now) || user.nbf > now + 60) return null;
    const jwk = await findKey(env.ACCESS_TEAM, head.kid), alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
    return await crypto.subtle.verify(alg, key, bytes(s), new TextEncoder().encode(`${h}.${p}`)) ? user : null;
  } catch { return null; }
}
