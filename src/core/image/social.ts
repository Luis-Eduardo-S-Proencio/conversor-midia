/** Medidas recomendadas pelas plataformas (conferidas em 30/11/2026). */
export interface SocialPreset {
  id: string
  label: string
  width: number
  height: number
}

export const SOCIAL_PRESETS: readonly SocialPreset[] = [
  { id: 'ig-post', label: 'Instagram: post (4:5)', width: 1080, height: 1350 },
  { id: 'ig-square', label: 'Instagram: quadrado', width: 1080, height: 1080 },
  { id: 'story', label: 'Stories, Reels e TikTok (9:16)', width: 1080, height: 1920 },
  { id: 'ig-profile', label: 'Foto de perfil', width: 800, height: 800 },
  { id: 'fb-cover', label: 'Facebook: capa', width: 1640, height: 624 },
  { id: 'fb-post', label: 'Facebook: link e post', width: 1200, height: 630 },
  { id: 'yt-thumb', label: 'YouTube: miniatura', width: 1280, height: 720 },
  { id: 'yt-banner', label: 'YouTube: capa do canal', width: 2560, height: 1440 },
  { id: 'x-post', label: 'X: post', width: 1600, height: 900 },
  { id: 'x-cover', label: 'X: capa', width: 1500, height: 500 },
  { id: 'in-post', label: 'LinkedIn: post', width: 1200, height: 627 },
  { id: 'in-cover', label: 'LinkedIn: capa', width: 1584, height: 396 },
  { id: 'wa-status', label: 'WhatsApp: status', width: 1080, height: 1920 },
  { id: 'pin', label: 'Pinterest: pin', width: 1000, height: 1500 },
]

export const socialPreset = (id: string): SocialPreset => SOCIAL_PRESETS.find((preset) => preset.id === id) ?? (SOCIAL_PRESETS[0] as SocialPreset)
