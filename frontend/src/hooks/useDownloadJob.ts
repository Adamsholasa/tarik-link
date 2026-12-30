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
import type { AudioFormat, JobStatus, MediaMode } from '../types/api';

const POLL_INTERVAL_MS = 1500;

export type ActiveJobPhase = 'idle' | JobStatus | 'downloading_to_device';

export interface ActiveJobState {
  phase: ActiveJobPhase;
  jobId: string | null;
  progress: number;
  speed: string | null;
  filename: string | null;
  filesize: number | null;
  error: string | null;
  title: string | null;
  fileDownloadUrl: string | null;
  usesApiKey: boolean;
}

export interface StartJobParams {
  url: string;
  mode: MediaMode;
  formatId: string | null;
  audioFormat: AudioFormat | null;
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
  progress: 0,
  speed: null,
  filename: null,
  filesize: null,
  error: null,
  title: null,
  fileDownloadUrl: null,
  usesApiKey: false,
};

export function useDownloadJob(
  onCompleted: (record: CompletedDownloadRecord) => void,
) {
  const [job, setJob] = useState<ActiveJobState>(INITIAL_STATE);
  const timerRef = useRef<number | null>(null);
  const runTokenRef = useRef(0);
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
      const usesApiKey = hasConfiguredApiKey();

      setJob({
        phase: 'inspecting',
        jobId: null,
        progress: 0,
        speed: null,
        filename: null,
        filesize: null,
        error: null,
        title: params.title,
        fileDownloadUrl: null,
        usesApiKey,
      });

      try {
        const created = await startDownload({
          url: params.url,
          mode: params.mode,
          format_id: params.formatId,
          audio_format: params.audioFormat,
        });

        if (runTokenRef.current !== token) {
          return;
        }

        setJob((prev) => ({
          ...prev,
          jobId: created.job_id,
          phase: created.status,
        }));

        const poll = async (): Promise<void> => {
          if (runTokenRef.current !== token) {
            return;
          }
          try {
            const statusData = await getJobStatus(created.job_id);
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
                const directUrl = getDirectFileDownloadUrl(created.job_id);
                triggerNativeBrowserDownload(directUrl, statusData.filename || undefined);

                setJob((prev) => ({
                  ...prev,
                  phase: 'ready',
                  progress: 100,
                  speed: null,
                  filename: fallbackName,
                  filesize: statusData.filesize,
                  fileDownloadUrl: directUrl,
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
                progress: 0,
                speed: null,
                filename: statusData.filename,
                filesize: statusData.filesize,
                fileDownloadUrl: null,
                usesApiKey: true,
              }));

              const { blob, filename } = await downloadJobFile(
                created.job_id,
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
                progress: 100,
                speed: null,
                filename,
                filesize: finalSize,
                fileDownloadUrl: null,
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

  const isBusy =
    job.phase === 'inspecting' ||
    job.phase === 'downloading' ||
    job.phase === 'processing' ||
    job.phase === 'downloading_to_device';

  return {
    job,
    isBusy,
    startJob,
    resetJob,
  };
}
