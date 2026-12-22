export const SITE = {
  name: "yTwin",
  version: "0.1",
  url: "https://yt.axshy.xyz",
  apiUrl: "https://api.yt.axshy.xyz",
  creatorName: "Aradhya",
  creatorFullName: "Aradhya Shaswat",
  creatorLabel: "aradhya.xyz",
  creatorUrl: "https://aradhya.xyz",
  repoUrl: "https://github.com/aradhya-shaswat/yTwin",
  issuesUrl: "https://github.com/aradhya-shaswat/yTwin/issues",
  ffmpegUpstreamUrl: "https://github.com/ffmpegwasm/ffmpeg.wasm",
  license: "MIT",
} as const;

export const DOC_LINKS = [
  { label: "README", href: `${SITE.repoUrl}/blob/main/README.md` },
  { label: "Audio pipeline", href: `${SITE.repoUrl}/blob/main/docs/AUDIO-PIPELINE.md` },
  { label: "API", href: `${SITE.repoUrl}/blob/main/docs/API.md` },
  { label: "Security", href: `${SITE.repoUrl}/blob/main/docs/SECURITY.md` },
  { label: "Privacy", href: `${SITE.repoUrl}/blob/main/docs/PRIVACY.md` },
  { label: "Licences", href: `${SITE.repoUrl}/blob/main/docs/DEPENDENCIES-AND-LICENCES.md` },
  { label: "Changelog", href: `${SITE.repoUrl}/blob/main/CHANGELOG.md` },
] as const;
