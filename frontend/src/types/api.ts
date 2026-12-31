export type MediaMode = 'auto' | 'video' | 'audio' | 'mute' | 'gallery' | 'direct';
export type MediaType = 'video' | 'audio' | 'gallery' | 'direct';
export type EngineType = 'ytdlp' | 'gallery' | 'direct';
export type AudioFormat = 'best' | 'mp3' | 'm4a' | 'opus' | 'wav';
export type AudioBitrate = '128' | '192' | '320';
export type FilenameStyle = 'classic' | 'pretty' | 'basic' | 'nerdy';
export type DeliveryMode = 'job' | 'redirect';
export type PickerItemType = 'photo' | 'video';
export type JobStatus = 'inspecting' | 'downloading' | 'processing' | 'ready' | 'error';

export interface HealthResponse {
  status: string;
  ytdlp_version: string | null;
  ffmpeg_available: boolean;
}

export interface InspectRequest {
  url: string;
  mode: MediaMode;
}

export interface FormatOption {
  format_id: string;
  label: string;
  ext: string;
  resolution: string | null;
  filesize: number | null;
  filesize_approx: number | null;
  vcodec: string | null;
  acodec: string | null;
  type: MediaType;
}

export interface PickerItem {
  index: number;
  type: PickerItemType;
  url: string;
  thumb: string | null;
  filename: string;
}

export interface InspectResponse {
  platform: string;
  title: string;
  thumbnail: string | null;
  duration: number | null;
  type: MediaType;
  engine: EngineType;
  formats: FormatOption[];
  picker_items: PickerItem[];
  picker_audio_url?: string | null;
  picker_audio_filename?: string | null;
}

export interface DownloadRequest {
  url: string;
  mode: MediaMode;
  format_id: string | null;
  audio_format: AudioFormat | null;
  audio_bitrate?: AudioBitrate;
  filename_style?: FilenameStyle;
  force_proxy?: boolean;
}

export interface DownloadResponse {
  job_id: string | null;
  status: JobStatus;
  delivery: DeliveryMode;
  direct_url?: string | null;
  filename?: string | null;
}

export interface JobStatusResponse {
  job_id: string;
  status: JobStatus;
  progress: number;
  speed: string | null;
  filename: string | null;
  error: string | null;
  filesize: number | null;
}

export type ThemePreference = 'light' | 'dark';
export type AccentThemeId = 'sholix' | 'terracotta' | 'emerald' | 'ocean' | 'coral';
export type DefaultQuality =
  | 'best'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | 'audio_best'
  | 'audio_mp3'
  | 'audio_m4a'
  | 'audio_opus'
  | 'audio_wav';

export interface AppSettings {
  backendUrl: string;
  apiKey: string;
  defaultQuality: DefaultQuality;
  defaultMode: MediaMode;
  audioFormat: AudioFormat;
  audioBitrate: AudioBitrate;
  filenameStyle: FilenameStyle;
  forceProxy: boolean;
  theme: ThemePreference;
  accentTheme: AccentThemeId;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  platform: string;
  formatLabel: string;
  filename: string;
  filesize: number | null;
  downloadedAt: string;
}
