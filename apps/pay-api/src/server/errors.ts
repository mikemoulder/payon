/** An error whose message is safe and useful to show to the person paying. */
export class PayError extends Error {
  constructor(readonly status: number, message: string, readonly code = "invalid") { super(message); }
}
