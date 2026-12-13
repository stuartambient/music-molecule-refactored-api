// Presentation-only connection for the isolated development preview.
const net = require('node:net');
const endpoint = `\\\\.\\pipe\\music-molecule-beatdrop-info-${process.env.USERNAME || 'user'}`;
const statuses = new Set(['idle', 'playing', 'paused', 'finished', 'error']);
const empty = () => ({ title: '', artist: '', status: 'idle' });
function metadata(value) {
  if (!value) return empty();
  return {
    title: String(value.title || '').slice(0, 4096),
    artist: String(value.artist || '').slice(0, 4096),
    status: statuses.has(value.status) ? value.status : 'idle'
  };
}
function createMetadataPublisher({ enabled = false, address = endpoint, retryMs = 1500 } = {}) {
  let sent = '',
    current = empty(),
    socket,
    timer,
    closed = false;
  function deliver() {
    const line = JSON.stringify(current) + '\n';
    if (socket?.readyState === 'open' && !socket.writableNeedDrain && line !== sent) {
      sent = line;
      socket.write(line);
    }
  }
  function connect() {
    if (!enabled || closed || socket) return;
    socket = net.createConnection(address);
    socket.on('connect', () => {
      sent = '';
      deliver();
    });
    socket.on('drain', deliver);
    socket.on('error', () => {});
    socket.on('close', () => {
      socket = null;
      if (!closed) {
        timer = setTimeout(connect, retryMs);
        timer.unref();
      }
    });
  }
  connect();
  return {
    update(value) {
      current = metadata(value);
      if (enabled && !closed) deliver();
    },
    close() {
      closed = true;
      clearTimeout(timer);
      if (socket) {
        current = empty();
        deliver();
        socket.end();
        socket.unref();
      }
    }
  };
}
function createMetadataServer({ onUpdate, address = endpoint }) {
  const clients = new Set();
  const server = net.createServer((socket) => {
    if (clients.size >= 2) {
      socket.destroy();
      return;
    }
    clients.add(socket);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('error', () => {});
    socket.on('data', (data) => {
      buffer += data;
      if (Buffer.byteLength(buffer) > 65536) {
        socket.destroy();
        return;
      }
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        try {
          const value = JSON.parse(line);
          if (
            value &&
            typeof value.title === 'string' &&
            typeof value.artist === 'string' &&
            statuses.has(value.status)
          )
            onUpdate(metadata(value));
        } catch {
          /* Ignore malformed presentation data. */
        }
      }
    });
    socket.on('close', () => {
      clients.delete(socket);
      if (!clients.size) onUpdate(empty());
    });
  });
  server.on('error', (error) =>
    onUpdate({
      ...empty(),
      connectionError:
        error.code === 'EADDRINUSE'
          ? 'Another BeatDrop preview already has the metadata connection.'
          : error.message
    })
  );
  server.listen(address);
  return {
    close() {
      for (const socket of clients) socket.destroy();
      server.close();
    }
  };
}
module.exports = { createMetadataPublisher, createMetadataServer };
