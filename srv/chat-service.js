const cds = require('@sap/cds');
const { WebSocketServer } = require('ws');

const clients = new Set();

cds.on('listening', ({ server }) => {
  const wss = new WebSocketServer({ server, path: '/ws/chat' });

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });
});

function broadcast(data) {
  const msg = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

module.exports = class ChatService extends cds.ApplicationService {
  init() {
    this.on('sendMessage', async (req) => {
      const { message } = req.data;
      const sender = req.user.id;

      const entry = {
        ID: cds.utils.uuid(),
        message,
        sender
      };

      await INSERT.into('sap.capire.bookshop.Chats').entries(entry);

      const [created] = await SELECT.from('sap.capire.bookshop.Chats')
        .where({ ID: entry.ID });

      broadcast({ event: 'receivedMessage', data: created });

      return created;
    });

    return super.init();
  }
};
