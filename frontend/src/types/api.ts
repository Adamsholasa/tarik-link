export type MediaMode = 'auto' | 'video' | 'audio' | 'gallery' | 'direct';
export type MediaType = 'video' | 'audio' | 'gallery' | 'direct';
export type EngineType = 'ytdlp' | 'gallery' | 'direct';
export type AudioFormat = 'mp3' | 'm4a';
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

export interface InspectResponse {
  platform: string;
  title: string;
  thumbnail: string | null;
  duration: number | null;
  type: MediaType;
  engine: EngineType;
  formats: FormatOption[];
}

export interface DownloadRequest {
  url: string;
  mode: MediaMode;
  format_id: string | null;
  audio_format: AudioFormat | null;
}

export interface DownloadResponse {
  job_id: string;
  status: JobStatus;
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
export type DefaultQuality =
  | 'best'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | 'audio_mp3'
  | 'audio_m4a';

export interface AppSettings {
  backendUrl: string;
  apiKey: string;
  defaultQuality: DefaultQuality;
  defaultMode: MediaMode;
  theme: ThemePreference;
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
