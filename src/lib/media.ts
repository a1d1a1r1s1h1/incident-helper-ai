export const PRODUCT_FILM = {
  // Public HTTPS URL of the web-optimised MP4 (1080p60, fast-start), served by Cloudflare R2 (bucket
  // incidentgpt-media). This is the r2.dev development URL: free, but Cloudflare rate-limits it and
  // calls it non-production. For a longer-lived site, point a custom domain at the bucket and change
  // only this string. The file is never bundled or committed; the poster IS bundled (small).
  src: "https://pub-b4bc1931613d458cb698c9a432b6c133.r2.dev/film/incidentgpt-product-film-v5-1080p60.mp4" as string,
  type: "video/mp4",
  title: "IncidentGPT product film",
  durationLabel: "4:53",
  durationSeconds: 293.65,
  qualityLabel: "Full HD",
  frameRateLabel: "60 FPS",
  width: 1920,
  height: 1080,
} as const;

export const hasProductFilm = () => PRODUCT_FILM.src.length > 0;
