import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { UnauthorizedException } from "@nestjs/common";
import type { Server, Socket } from "socket.io";

import { JwtService } from "../auth/jwt.service";
import { ChatSocketService } from "./chat-socket.service";
import { OrdersService } from "./orders.service";
import type { AccessTokenPayload } from "../auth/auth.types";

type ChatSocket = Socket & {
  data: {
    auth?: AccessTokenPayload;
  };
};

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class ChatGateway
  implements OnGatewayInit<Server>, OnGatewayConnection<ChatSocket>, OnGatewayDisconnect<ChatSocket>
{
  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly chatSocketService: ChatSocketService,
    private readonly jwtService: JwtService,
    private readonly ordersService: OrdersService,
  ) {}

  afterInit(server: Server) {
    this.chatSocketService.setServer(server);
  }

  handleConnection(client: ChatSocket) {
    const token = this.extractToken(client);
    if (!token) {
      client.disconnect();
      return;
    }

    try {
      client.data.auth = this.jwtService.verifyAccessToken(token);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(_client: ChatSocket) {}

  @SubscribeMessage("chat:join")
  async handleJoin(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: { orderId: string },
  ) {
    const auth = this.requireAuth(client);
    await this.ordersService.assertChatAccess(payload.orderId, auth.sub, auth.role);
    await client.join(this.getRoom(payload.orderId));

    return {
      orderId: payload.orderId,
      joined: true,
    };
  }

  @SubscribeMessage("message:send")
  async handleSendMessage(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: { orderId: string; body: string; messageType?: "text" | "file" | "image" | "video" },
  ) {
    const auth = this.requireAuth(client);
    await this.ordersService.assertChatAccess(payload.orderId, auth.sub, auth.role);

    return this.ordersService.createOrderMessage(payload.orderId, {
      authorUserId: auth.sub,
      authorRole: auth.role,
      body: payload.body,
      messageType: payload.messageType ?? "text",
    });
  }

  @SubscribeMessage("typing")
  async handleTyping(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() payload: { orderId: string; isTyping: boolean },
  ) {
    const auth = this.requireAuth(client);
    await this.ordersService.assertChatAccess(payload.orderId, auth.sub, auth.role);

    this.chatSocketService.emitTyping(payload.orderId, {
      userId: auth.sub,
      role: auth.role,
      isTyping: payload.isTyping,
    });

    return {
      orderId: payload.orderId,
      isTyping: payload.isTyping,
    };
  }

  private extractToken(client: ChatSocket) {
    const authorization =
      typeof client.handshake.auth?.token === "string"
        ? client.handshake.auth.token
        : typeof client.handshake.headers.authorization === "string"
          ? client.handshake.headers.authorization
          : "";

    if (!authorization) {
      return null;
    }

    return authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : authorization;
  }

  private requireAuth(client: ChatSocket) {
    if (!client.data.auth) {
      throw new UnauthorizedException("Chat socket is not authenticated");
    }

    return client.data.auth;
  }

  private getRoom(orderId: string) {
    return `order:${orderId}`;
  }
}
