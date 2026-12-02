// Where to go after signing in, from the ?next= query param. Only a path on
// this site is allowed, so a crafted login link can't send someone to another
// site right after they enter their password. Browsers treat "//x", "/\x" and
// "/<tab>/x" as other hosts, so those are refused too.
export function safeNextPath(next) {
    return typeof next === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : '/';
}
