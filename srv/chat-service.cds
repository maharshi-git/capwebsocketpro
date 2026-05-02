using {sap.capire.bookshop as my} from '../db/schema';

@requires: 'authenticated-user'
service ChatService {
  entity ChatSessions as projection on my.ChatSessions;
  entity Chats        as projection on my.Chats;

  action createSession(title: String)                          returns ChatSessions;
  action sendMessage(sessionId: UUID, message: String)         returns Chats;
  function whoami()                                            returns String;
}
