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

export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }

  static http(message: string): AppError {
    return new AppError("http", `HTTP error: ${message}`);
  }

  static database(message: string): AppError {
    return new AppError("database", `Database error: ${message}`);
  }

  static config(message: string): AppError {
    return new AppError("config", `Config error: ${message}`);
  }

  static steamNotFound(): AppError {
    return new AppError("steam_not_found", "Steam installation not found");
  }

  static backend(message: string): AppError {
    return new AppError("backend", `Backend error: ${message}`);
  }

  static source(message: string): AppError {
    return new AppError("source", `Manifest source error: ${message}`);
  }

  static archive(message: string): AppError {
    return new AppError("archive", `Archive error: ${message}`);
  }

  static invalidInput(message: string): AppError {
    return new AppError("invalid_input", `Invalid input: ${message}`);
  }

  static notFound(message: string): AppError {
    return new AppError("not_found", `Not found: ${message}`);
  }
}

export function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
