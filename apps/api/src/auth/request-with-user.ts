import type { Request } from "express";

import type { AccessTokenPayload } from "./auth.types";

export type RequestWithUser = Request & {
  user?: AccessTokenPayload;
};
