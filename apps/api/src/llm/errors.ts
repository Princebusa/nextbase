export class ModelTimeoutError extends Error {
  constructor() {
    super("The model timed out.")
    this.name = "ModelTimeoutError"
  }
}

export class ModelOutputError extends Error {
  constructor() {
    super("The model returned invalid JSON.")
    this.name = "ModelOutputError"
  }
}

export class DependencyError extends Error {
  constructor(message = "A required service is unavailable.") {
    super(message)
    this.name = "DependencyError"
  }
}
