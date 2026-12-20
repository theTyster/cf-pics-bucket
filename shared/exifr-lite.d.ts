// exifr ships types only for its full build. The lite build (JPEG and HEIC,
// EXIF block, no Node-only code) is the one that runs both in a browser and in
// a Cloudflare Pages Function, so the one call used from it is declared here.
declare module "exifr/dist/lite.esm.mjs" {
  export function parse(
    data: ArrayBuffer | Uint8Array,
    options?: { pick?: string[]; reviveValues?: boolean },
  ): Promise<Record<string, unknown> | undefined>;
}
