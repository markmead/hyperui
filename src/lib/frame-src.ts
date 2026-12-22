/**
 * The URL to load an example from. The built site serves `/1.html` at `/1` and
 * redirects the first to the second, so ask for `/1` there. The dev server only
 * has the file. Everything else keys on the `.html` path, so use this for the
 * frame's address only.
 */
export const frameSrc = (src: string): string =>
  import.meta.env.PROD ? src.replace(/\.html$/, '') : src
