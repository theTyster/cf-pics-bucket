// The link preview: one picture, chosen by the admin, that chat apps show when
// the album's link is shared. It is a separate small copy of the chosen photo,
// stored under its own key, so making it public exposes nothing else: not the
// original, not the photo's id, not any other photo.
export const PREVIEW_KEY = "_preview/preview.jpg";
export const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;
