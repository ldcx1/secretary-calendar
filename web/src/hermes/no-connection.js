/** Hermes is away or starts again. Then its error has the address of the call or a status, and nobody can use these words. */
export const isNoConnection = error => /^Network request failed|\b50[234]: /.test(error?.message || '')
