export type UserRole =
  | "client"
  | "specialist"
  | "sales_manager"
  | "admin"
  | "quality_control";

export type AccessTokenPayload = {
  sub: string;
  role: UserRole;
  phone: string;
  fullName: string;
  type: "access";
};

export type RefreshTokenPayload = {
  sub: string;
  role: UserRole;
  type: "refresh";
};

export type SessionLoginRequest = {
  userId: string;
  role: UserRole;
  phone: string;
  fullName: string;
};

export type WhatsappOtpRequest = {
  phone: string;
  role: UserRole;
  fullName?: string;
  cityId?: string;
};

export type SmsOtpRequest = WhatsappOtpRequest;

export type WhatsappOtpVerifyRequest = {
  phone: string;
  role: UserRole;
  code: string;
  fullName?: string;
};

export type SmsOtpVerifyRequest = WhatsappOtpVerifyRequest;

export type SpecialistPasswordSetupRequest = {
  phone: string;
  code: string;
  password: string;
};

export type SpecialistPasswordLoginRequest = {
  phone: string;
  password: string;
};
