export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "HttpError"
  }
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } }
}
