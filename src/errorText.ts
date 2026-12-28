/** The words of an error, also of a cloud error, which is a plain object with a message. */
export const errorText = (error: unknown) => typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error)
