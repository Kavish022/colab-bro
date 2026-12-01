export function authErrorMessage(error: { name?: string; message: string }): string {
  if (error.name === "AuthRetryableFetchError") {
    return "Unable to connect. Check your connection and try again; your details have been kept.";
  }
  return error.message;
}
