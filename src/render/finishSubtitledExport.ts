import { existsSync, lstatSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Project } from '@core/project/schema';
import { serializeSubtitles } from '@core/project/subtitles';

export function finishSubtitledExport(
  partial: string,
  output: string,
  project: Project,
  introOffsetSeconds = 0,
) {
  const shiftedProject =
    introOffsetSeconds > 0
      ? {
          ...project,
          timeline: {
            ...project.timeline,
            tracks: project.timeline.tracks.map((tr) =>
              tr.kind === 'subtitles'
                ? {
                    ...tr,
                    clips: tr.clips.map((c) => ({
                      ...c,
                      start: c.start + Math.round(introOffsetSeconds * project.timeline.fps),
                    })),
                  }
                : tr,
            ),
          },
        }
      : project;
  const srt = serializeSubtitles(shiftedProject, 'srt');
  const parent = dirname(output);
  const stem = basename(output, '.mp4');
  const sidecars = (['srt', 'vtt'] as const).map((format) => ({
    output: join(parent, `${stem}.${format}`),
    content: format === 'srt' ? srt : serializeSubtitles(shiftedProject, format),
  }));
  if (!srt && sidecars.every((entry) => !existsSync(entry.output))) {
    renameSync(partial, output);
    return;
  }

  const stage = mkdtempSync(join(parent, '.vox-subtitles-'));
  const files = sidecars.map((file, i) => ({
    ...file,
    staged: join(stage, `new-${i}`),
    previous: join(stage, `old-${i}`),
    replaced: false,
  }));
  let safeToDelete = true;
  try {
    for (const file of files) if (srt) writeFileSync(file.staged, file.content);
    for (const file of files) {
      const current = lstatSync(file.output, { throwIfNoEntry: false });
      if (current) {
        if (!current.isFile()) throw new Error('Subtitle export destination is not a file');
        renameSync(file.output, file.previous);
      }
      if (srt) {
        renameSync(file.staged, file.output);
        file.replaced = true;
      }
    }
    // Keep the previous MP4 in place until both subtitle files are ready.
    renameSync(partial, output);
  } catch (error) {
    try {
      for (const file of files) {
        if (file.replaced) rmSync(file.output, { force: true });
        if (existsSync(file.previous)) renameSync(file.previous, file.output);
      }
    } catch (restoreError) {
      safeToDelete = false;
      throw new AggregateError(
        [error, restoreError],
        `Subtitle export rollback failed. Backup: ${stage}`,
        { cause: restoreError },
      );
    }
    throw error;
  } finally {
    if (safeToDelete) {
      try {
        rmSync(stage, { recursive: true, force: true });
      } catch {
        /* Export is already committed or rolled back. */
      }
    }
  }
}
