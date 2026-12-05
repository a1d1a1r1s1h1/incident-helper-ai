export const PRODUCT_FILM = {
  // Public HTTPS URL of the web-optimised MP4 (1080p60, fast-start). Empty until the external media host is configured.
  // The file is hosted on external media storage, never bundled or committed; the poster IS bundled (small).
  src: "" as string,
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
