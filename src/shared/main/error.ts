export type AppErrorCode =
  | "http"
  | "database"
  | "config"
  | "steam_not_found"
  | "backend"
  | "source"
  | "archive"
  | "invalid_input"
  | "not_found";
const mk = (c: AppErrorCode, p: string) => (m: string) =>
  new AppError(c, `${p}: ${m}`);
export class AppError extends Error {
  readonly code: AppErrorCode;
  constructor(code: AppErrorCode, msg: string) {
    super(msg);
    this.name = "AppError";
    this.code = code;
  }
  static http = mk("http", "HTTP error");
  static database = mk("database", "Database error");
  static config = mk("config", "Config error");
  static steamNotFound = () =>
    new AppError("steam_not_found", "Steam installation not found");
  static backend = mk("backend", "Backend error");
  static source = mk("source", "Manifest source error");
  static archive = mk("archive", "Archive error");
  static invalidInput = mk("invalid_input", "Invalid input");
  static notFound = mk("not_found", "Not found");
}
export const formatError = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
