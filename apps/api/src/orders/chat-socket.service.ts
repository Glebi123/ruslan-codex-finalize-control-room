import { Injectable } from "@nestjs/common";
import type { Server } from "socket.io";

import type { OrderMessageSummary } from "./orders.types";

@Injectable()
export class ChatSocketService {
  private server: Server | null = null;

  setServer(server: Server) {
    this.server = server;
  }

  emitMessage(orderId: string, message: OrderMessageSummary) {
    this.server?.to(this.getRoom(orderId)).emit("message:received", message);
  }

  emitSystemMessage(orderId: string, message: OrderMessageSummary) {
    this.server?.to(this.getRoom(orderId)).emit("message:received", message);
  }

  emitTyping(orderId: string, payload: { userId: string; role: string; isTyping: boolean }) {
    this.server?.to(this.getRoom(orderId)).emit("typing", payload);
  }

  private getRoom(orderId: string) {
    return `order:${orderId}`;
  }
}
