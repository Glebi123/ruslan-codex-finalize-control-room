export type DeliveryChannel = "push" | "sms" | "whatsapp" | "in_app";

export type NotificationStatus = "pending" | "sent" | "failed";

export type NotificationSummary = {
  id: string;
  userId: string;
  notificationType: string;
  title: string;
  body: string;
  deliveryChannel: DeliveryChannel;
  status: NotificationStatus;
  sentAt: string | null;
  createdAt: string;
};

export type CreateNotificationRequest = {
  userId: string;
  notificationType: string;
  title: string;
  body: string;
  deliveryChannel: DeliveryChannel;
};

export type DevicePlatform = "ios" | "android" | "web";

export type DeviceTokenSummary = {
  id: string;
  userId: string;
  devicePlatform: DevicePlatform;
  deviceToken: string;
  isActive: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RegisterDeviceTokenRequest = {
  userId: string;
  devicePlatform: DevicePlatform;
  deviceToken: string;
};

export type BroadcastNotificationRequest = {
  notificationType: string;
  title: string;
  body: string;
  deliveryChannel: DeliveryChannel;
  categoryId?: string;
  role?: "client" | "specialist" | "sales_manager" | "admin" | "quality_control";
  isActive?: boolean;
};
