const cds = require('@sap/cds');
const { WebSocketServer } = require('ws');

// Map sessionId -> Set of WebSocket clients
const sessionClients = new Map();

cds.on('listening', ({ server }) => {
  const wss = new WebSocketServer({ server, path: '/ws/chat' });

  wss.on('connection', (ws) => {
    ws._sessions = new Set();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw);
        // Client joins a session
        if (msg.action === 'joinSession' && msg.sessionId) {
          ws._sessions.add(msg.sessionId);
          if (!sessionClients.has(msg.sessionId)) {
            sessionClients.set(msg.sessionId, new Set());
          }
          sessionClients.get(msg.sessionId).add(ws);
        }
        // Client leaves a session
        if (msg.action === 'leaveSession' && msg.sessionId) {
          ws._sessions.delete(msg.sessionId);
          const clients = sessionClients.get(msg.sessionId);
          if (clients) {
            clients.delete(ws);
            if (clients.size === 0) sessionClients.delete(msg.sessionId);
          }
        }
      } catch (e) { /* ignore non-JSON */ }
    });

    ws.on('close', () => {
      for (const sid of ws._sessions) {
        const clients = sessionClients.get(sid);
        if (clients) {
          clients.delete(ws);
          if (clients.size === 0) sessionClients.delete(sid);
        }
      }
    });

    ws.on('error', () => ws.close());
  });
});

function broadcastToSession(sessionId, data) {
  const clients = sessionClients.get(sessionId);
  if (!clients) return;
  const msg = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

module.exports = class ChatService extends cds.ApplicationService {
  init() {
    const { ChatSessions, Chats } = this.entities;

    // Filter sessions to only show the current user's sessions
    this.before('READ', ChatSessions, (req) => {
      req.query.where({ createdBy: req.user.id });
    });

    this.on('whoami', (req) => req.user.id);

    this.on('createSession', async (req) => {
      const { title } = req.data;
      const now = new Date().toISOString();
      const entry = {
        ID: cds.utils.uuid(),
        title: title || 'New Chat',
        createdAt: now,
        createdBy: req.user.id,
        modifiedAt: now,
        modifiedBy: req.user.id,
      };
      await INSERT.into(ChatSessions).entries(entry);
      const [created] = await SELECT.from(ChatSessions).where({ ID: entry.ID });
      return created;
    });

    this.on('sendMessage', async (req) => {
      const { sessionId, message, attachmentName, attachmentType, attachmentData } = req.data;
      const sender = req.user.id;
      const now = new Date().toISOString();

      const entry = {
        ID: cds.utils.uuid(),
        message: message || null,
        sender,
        session_ID: sessionId,
        attachmentName: attachmentName || null,
        attachmentType: attachmentType || null,
        attachmentData: attachmentData || null,
        createdAt: now,
        createdBy: sender,
        modifiedAt: now,
        modifiedBy: sender,
      };

      await INSERT.into(Chats).entries(entry);

      const [created] = await SELECT.from(Chats).where({ ID: entry.ID });

      broadcastToSession(sessionId, { event: 'receivedMessage', data: created });

      // Auto-reply: send 3 bot messages over ~1 second
      const replies = [
        `Bot: I received your message "${message}"`,
        `Bot: Processing your request...`,
        `Bot: Here is my response to "${message}" ✓`,
      ];
      for (let i = 0; i < replies.length; i++) {
        setTimeout(async () => {
          const replyEntry = {
            ID: cds.utils.uuid(),
            message: replies[i],
            sender: 'bot',
            session_ID: sessionId,
            createdAt: new Date().toISOString(),
            createdBy: 'bot',
            modifiedAt: new Date().toISOString(),
            modifiedBy: 'bot',
          };
          await INSERT.into(Chats).entries(replyEntry);
          const [saved] = await SELECT.from(Chats).where({ ID: replyEntry.ID });
          broadcastToSession(sessionId, { event: 'receivedMessage', data: saved });
        }, (i + 1) * 333);
      }

      return created;
    });

    return super.init();
  }
};
