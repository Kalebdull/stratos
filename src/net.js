// Peer-to-peer rooms over WebRTC (PeerJS public broker, no server needed).
// The host's peer id is PREFIX + code; friends join with the code. Clients
// only talk to the host; the host relays broadcast messages to everyone else.
import Peer from 'peerjs';

const PREFIX = 'stratos-sky-v1-';
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RELAY = new Set(['s', 'kill', 'msl', 'flare', 'chat', 'boom']);

export function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPH[Math.floor(Math.random() * ALPH.length)];
  return s;
}

export class Net {
  constructor() {
    this.peer = null; this.conns = new Map(); this.isHost = false; this.myId = null; this.hostId = null; this.code = null;
    this.handlers = new Map();
  }
  on(type, fn) { this.handlers.set(type, fn); }
  off(type) { this.handlers.delete(type); }
  emit(type, msg, from) { this.handlers.get(type)?.(msg, from); }

  host() {
    return new Promise((resolve, reject) => {
      const attempt = (n) => {
        const code = makeCode();
        const peer = new Peer(PREFIX + code, { debug: 0 });
        let opened = false;
        peer.on('open', (id) => { opened = true; this.peer = peer; this.isHost = true; this.myId = id; this.hostId = id; this.code = code; resolve(code); });
        peer.on('connection', (conn) => this.setup(conn));
        peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
        peer.on('error', (e) => {
          if (!opened && e.type === 'unavailable-id' && n < 5) { peer.destroy(); attempt(n + 1); }
          else if (!opened) reject(e);
          else this.emit('neterror', { error: e });
        });
      };
      attempt(0);
    });
  }

  join(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      const timer = setTimeout(() => { reject(new Error('Timed out reaching the room. Check the code and try again.')); peer.destroy(); }, 15000);
      peer.on('open', (id) => {
        this.peer = peer; this.myId = id; this.isHost = false; this.code = code.toUpperCase();
        const conn = peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
        this.hostId = PREFIX + this.code;
        conn.on('open', () => { clearTimeout(timer); this.setup(conn); resolve(); });
      });
      peer.on('error', (e) => {
        clearTimeout(timer);
        if (e.type === 'peer-unavailable') reject(new Error('No room with that code. Ask your friend for a fresh one.'));
        else reject(e);
      });
    });
  }

  setup(conn) {
    const add = () => { this.conns.set(conn.peer, conn); this.emit('join', { pid: conn.peer }); };
    if (conn.open) add(); else conn.on('open', add);
    conn.on('data', (d) => this.onData(d, conn.peer));
    conn.on('close', () => { this.conns.delete(conn.peer); this.emit('leave', { pid: conn.peer }); });
    conn.on('error', () => { this.conns.delete(conn.peer); this.emit('leave', { pid: conn.peer }); });
  }

  onData(d, from) {
    if (!d || typeof d !== 'object') return;
    if (this.isHost) {
      d.from = from; // trust the transport, not the payload
      if (d.to && d.to !== this.myId) { this.conns.get(d.to)?.send(d); return; }
      if (!d.to && RELAY.has(d.t)) for (const [pid, c] of this.conns) if (pid !== from && c.open) c.send(d);
    }
    this.emit(d.t, d, d.from || from);
  }

  send(msg, to = null) {
    msg.from = this.myId;
    if (to) msg.to = to;
    if (this.isHost) {
      if (to) { const c = this.conns.get(to); if (c?.open) c.send(msg); }
      else for (const c of this.conns.values()) if (c.open) c.send(msg);
    } else {
      for (const c of this.conns.values()) if (c.open) c.send(msg);
    }
  }

  get peers() { return [...this.conns.keys()]; }
  get connected() { return this.conns.size > 0; }

  close() {
    try { this.peer?.destroy(); } catch (e) { /* ignore */ }
    this.peer = null; this.conns.clear(); this.isHost = false; this.handlers.clear();
  }
}
