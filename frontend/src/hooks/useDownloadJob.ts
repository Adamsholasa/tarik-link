import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiError,
  downloadJobFile,
  getDirectFileDownloadUrl,
  getJobStatus,
  hasConfiguredApiKey,
  startDownload,
  triggerBrowserDownload,
  triggerNativeBrowserDownload,
} from '../services/apiClient';
import type {
  AudioBitrate,
  AudioFormat,
  DeliveryMode,
  FilenameStyle,
  JobStatus,
  MediaMode,
} from '../types/api';

const POLL_INTERVAL_MS = 1500;

export type ActiveJobPhase = 'idle' | JobStatus | 'downloading_to_device';

export interface ActiveJobState {
  phase: ActiveJobPhase;
  jobId: string | null;
  delivery: DeliveryMode | null;
  progress: number;
  speed: string | null;
  filename: string | null;
  filesize: number | null;
  error: string | null;
  title: string | null;
  fileDownloadUrl: string | null;
  directUrl: string | null;
  usesApiKey: boolean;
}

export interface StartJobParams {
  url: string;
  mode: MediaMode;
  formatId: string | null;
  audioFormat: AudioFormat | null;
  audioBitrate: AudioBitrate;
  filenameStyle: FilenameStyle;
  forceProxy: boolean;
  title: string;
  platform: string;
  formatLabel: string;
}

export interface CompletedDownloadRecord {
  url: string;
  title: string;
  platform: string;
  formatLabel: string;
  filename: string;
  filesize: number | null;
}

const INITIAL_STATE: ActiveJobState = {
  phase: 'idle',
  jobId: null,
  delivery: null,
  progress: 0,
  speed: null,
  filename: null,
  filesize: null,
  error: null,
  title: null,
  fileDownloadUrl: null,
  directUrl: null,
  usesApiKey: false,
};

export function useDownloadJob(
  onCompleted: (record: CompletedDownloadRecord) => void,
) {
  const [job, setJob] = useState<ActiveJobState>(INITIAL_STATE);
  const timerRef = useRef<number | null>(null);
  const runTokenRef = useRef(0);
  const lastParamsRef = useRef<StartJobParams | null>(null);
  const onCompletedRef = useRef(onCompleted);

  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

  const clearPollTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      runTokenRef.current += 1;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const resetJob = useCallback(() => {
    runTokenRef.current += 1;
    clearPollTimer();
    setJob(INITIAL_STATE);
  }, [clearPollTimer]);

  const startJob = useCallback(
    async (params: StartJobParams) => {
      clearPollTimer();
      const token = runTokenRef.current + 1;
      runTokenRef.current = token;
      lastParamsRef.current = params;
      const usesApiKey = hasConfiguredApiKey();

      setJob({
        phase: 'inspecting',
        jobId: null,
        delivery: null,
        progress: 0,
        speed: null,
        filename: null,
        filesize: null,
        error: null,
        title: params.title,
        fileDownloadUrl: null,
        directUrl: null,
        usesApiKey,
      });

      try {
        const created = await startDownload({
          url: params.url,
          mode: params.mode,
          format_id: params.formatId,
          audio_format: params.audioFormat,
          audio_bitrate: params.audioBitrate,
          filename_style: params.filenameStyle,
          force_proxy: params.forceProxy,
        });

        if (runTokenRef.current !== token) {
          return;
        }

        if (created.delivery === 'redirect' && created.direct_url) {
          const redirectName = created.filename || `${params.title}.mp4`;
          triggerNativeBrowserDownload(created.direct_url, redirectName, { newTab: true });

          setJob({
            phase: 'ready',
            jobId: null,
            delivery: 'redirect',
            progress: 100,
            speed: null,
            filename: redirectName,
            filesize: null,
            error: null,
            title: params.title,
            fileDownloadUrl: null,
            directUrl: created.direct_url,
            usesApiKey,
          });

          onCompletedRef.current({
            url: params.url,
            title: params.title,
            platform: params.platform,
            formatLabel: params.formatLabel,
            filename: redirectName,
            filesize: null,
          });
          return;
        }

        if (!created.job_id) {
          throw new ApiError(
            'Respons server tidak memuat job_id atau direct_url.',
            null,
            'SERVER',
          );
        }

        const activeJobId = created.job_id;
        setJob((prev) => ({
          ...prev,
          jobId: activeJobId,
          delivery: 'job',
          phase: created.status,
        }));

        const poll = async (): Promise<void> => {
          if (runTokenRef.current !== token) {
            return;
          }
          try {
            const statusData = await getJobStatus(activeJobId);
            if (runTokenRef.current !== token) {
              return;
            }

            if (statusData.status === 'error') {
              setJob((prev) => ({
                ...prev,
                phase: 'error',
                progress: statusData.progress,
                speed: null,
                error: statusData.error || 'Gagal mengunduh media dari backend.',
              }));
              return;
            }

            if (statusData.status === 'ready') {
              const fallbackName = statusData.filename || `${params.title}.mp4`;

              if (!usesApiKey) {
                const directUrl = getDirectFileDownloadUrl(activeJobId);
                triggerNativeBrowserDownload(directUrl, statusData.filename || undefined);

                setJob((prev) => ({
                  ...prev,
                  phase: 'ready',
                  delivery: 'job',
                  progress: 100,
                  speed: null,
                  filename: fallbackName,
                  filesize: statusData.filesize,
                  fileDownloadUrl: directUrl,
                  directUrl: null,
                  usesApiKey: false,
                  error: null,
                }));

                onCompletedRef.current({
                  url: params.url,
                  title: params.title,
                  platform: params.platform,
                  formatLabel: params.formatLabel,
                  filename: fallbackName,
                  filesize: statusData.filesize,
                });
                return;
              }

              setJob((prev) => ({
                ...prev,
                phase: 'downloading_to_device',
                delivery: 'job',
                progress: 0,
                speed: null,
                filename: statusData.filename,
                filesize: statusData.filesize,
                fileDownloadUrl: null,
                directUrl: null,
                usesApiKey: true,
              }));

              const { blob, filename } = await downloadJobFile(
                activeJobId,
                fallbackName,
                ({ percent, loaded, total }) => {
                  if (runTokenRef.current !== token) {
                    return;
                  }
                  setJob((prev) => ({
                    ...prev,
                    phase: 'downloading_to_device',
                    progress: percent ?? prev.progress,
                    filesize: total ?? prev.filesize ?? loaded,
                  }));
                },
              );

              if (runTokenRef.current !== token) {
                return;
              }

              triggerBrowserDownload(blob, filename);
              const finalSize = statusData.filesize ?? blob.size;

              setJob((prev) => ({
                ...prev,
                phase: 'ready',
                delivery: 'job',
                progress: 100,
                speed: null,
                filename,
                filesize: finalSize,
                fileDownloadUrl: null,
                directUrl: null,
                usesApiKey: true,
                error: null,
              }));

              onCompletedRef.current({
                url: params.url,
                title: params.title,
                platform: params.platform,
                formatLabel: params.formatLabel,
                filename,
                filesize: finalSize,
              });
              return;
            }

            setJob((prev) => ({
              ...prev,
              phase: statusData.status,
              progress: statusData.progress,
              speed: statusData.speed,
              filename: statusData.filename,
              filesize: statusData.filesize,
            }));

            timerRef.current = window.setTimeout(() => {
              void poll();
            }, POLL_INTERVAL_MS);
          } catch (pollErr) {
            if (runTokenRef.current !== token) {
              return;
            }
            const message =
              pollErr instanceof ApiError
                ? pollErr.message
                : 'Gagal memeriksa status unduhan.';
            setJob((prev) => ({
              ...prev,
              phase: 'error',
              speed: null,
              error: message,
            }));
          }
        };

        timerRef.current = window.setTimeout(() => {
          void poll();
        }, 400);
      } catch (startErr) {
        if (runTokenRef.current !== token) {
          return;
        }
        const message =
          startErr instanceof ApiError
            ? startErr.message
            : 'Gagal memulai tugas unduhan.';
        setJob((prev) => ({
          ...prev,
          phase: 'error',
          speed: null,
          error: message,
        }));
      }
    },
    [clearPollTimer],
  );

  const retryWithProxy = useCallback(() => {
    const last = lastParamsRef.current;
    if (!last) {
      return;
    }
    void startJob({
      ...last,
      forceProxy: true,
    });
  }, [startJob]);

  const isBusy =
    job.phase === 'inspecting' ||
    job.phase === 'downloading' ||
    job.phase === 'processing' ||
    job.phase === 'downloading_to_device';

  return {
    job,
    isBusy,
    startJob,
    retryWithProxy,
    resetJob,
  };
}
