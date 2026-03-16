import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

type LogLevel = "INFO" | "WARN" | "ERROR";

type LogPayload = Record<string, unknown>;

function parseEnabled(value: string | undefined) {
  if (!value) {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  return !(normalized === "0" || normalized === "false" || normalized === "off");
}

function safeStringify(payload: unknown) {
  try {
    return JSON.stringify(payload);
  } catch {
    return JSON.stringify({ note: "unserializable_payload" });
  }
}

function maskPhone(value: unknown) {
  if (typeof value !== "string" || value.length < 4) {
    return undefined;
  }

  return `***${value.slice(-4)}`;
}

export class RealtimeLogger {
  private static readonly enabled = parseEnabled(process.env.REALTIME_LOGGER_ENABLED);
  private static readonly logFilePath = process.env.REALTIME_LOG_FILE?.trim() ?? "";

  static isEnabled() {
    return RealtimeLogger.enabled;
  }

  static startup(meta: LogPayload) {
    RealtimeLogger.log("startup", meta);
  }

  static requestStart(meta: LogPayload) {
    RealtimeLogger.log("request.start", meta);
  }

  static requestEnd(meta: LogPayload, hasError = false) {
    RealtimeLogger.log("request.end", meta, hasError ? "ERROR" : "INFO");
  }

  static event(event: string, meta: LogPayload, level: LogLevel = "INFO") {
    RealtimeLogger.log(event, meta, level);
  }

  static authEvent(event: string, meta: LogPayload) {
    RealtimeLogger.log(`auth.${event}`, meta);
  }

  static orderEvent(event: string, meta: LogPayload) {
    RealtimeLogger.log(`order.${event}`, meta);
  }

  static qualificationEvent(event: string, meta: LogPayload) {
    RealtimeLogger.log(`qualification.${event}`, meta);
  }

  static intakeEvent(event: string, meta: LogPayload) {
    RealtimeLogger.log(`intake.${event}`, meta);
  }

  static normalizePhone(rawPhone: unknown) {
    return maskPhone(rawPhone);
  }

  private static log(event: string, meta: LogPayload, level: LogLevel = "INFO") {
    if (!RealtimeLogger.enabled) {
      return;
    }

    const timestamp = new Date().toISOString();
    const line = `${timestamp} [${level}] ${event} ${safeStringify(meta)}`;
    console.log(line);

    if (!RealtimeLogger.logFilePath) {
      return;
    }

    try {
      const directory = dirname(RealtimeLogger.logFilePath);
      if (!existsSync(directory)) {
        mkdirSync(directory, { recursive: true });
      }
      appendFileSync(RealtimeLogger.logFilePath, `${line}\n`, "utf8");
    } catch {
      console.log(`${timestamp} [WARN] logger.file_write_failed {"path":"${RealtimeLogger.logFilePath}"}`);
    }
  }
}
