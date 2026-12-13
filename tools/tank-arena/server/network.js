import {networkInterfaces} from 'node:os';
import {isIPv4} from 'node:net';

const ipNumber = ip => ip.split('.').reduce((acc,n) => (acc << 8) + Number(n),0) >>> 0;
const privateIP = ip => isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
export function lanAddresses() {
  return Object.values(networkInterfaces()).flat()
    .filter(it => !it.internal && it.family === 'IPv4' && privateIP(it.address));
}
export function directPeer(peer,local,network) {
  if (!network) return local === '127.0.0.1' && peer === local;
  if (local !== network.address || !privateIP(local) || !privateIP(peer)) return false;
  const mask = ipNumber(network.netmask);
  return mask !== 0 && (ipNumber(peer) & mask) === (ipNumber(local) & mask);
}

export function allowedRequest(req,mode,network) {
  const h = req.headers;
  if (!h.host || h['sec-fetch-site'] === 'cross-site') return false;
  if (h.origin) {
    let origin;
    try { origin = new URL(h.origin); } catch { return false; }
    if (origin.host !== h.host || !['http:','https:'].includes(origin.protocol)) return false;
  }
  if (mode === 'cloud') return true;
  if (h.forwarded !== undefined || h['x-real-ip'] !== undefined ||
      Object.keys(h).some(k => k.startsWith('x-forwarded-'))) return false;
  const {localAddress,remoteAddress,localPort} = req.socket;
  if (!directPeer(remoteAddress,localAddress,network)) return false;
  return [localAddress,...(mode === 'local' ? ['localhost'] : [])]
    .some(host => h.host === host+':'+localPort || (localPort === 80 && h.host === host));
}

export function capabilities(mode) {
  return {mode,script:mode !== 'lan',human:mode !== 'cloud'};
}
