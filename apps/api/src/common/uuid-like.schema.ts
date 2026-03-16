import { z } from "zod";

const uuidLikePattern =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const uuidLikeSchema = z.string().regex(uuidLikePattern, "Invalid UUID");
