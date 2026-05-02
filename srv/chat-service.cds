using {sap.capire.bookshop as my} from '../db/schema';

@requires: 'authenticated-user'
service ChatService {
  entity Chats as projection on my.Chats;
  action sendMessage(message: String) returns Chats;
}
