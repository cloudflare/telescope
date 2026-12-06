import { downloadFile } from './model.ts';
import type { TelescopeResult } from './model.ts';
import { sampleReportArtifacts } from './report/fixtures.ts';
import { sanitizedConfiguration } from './report/configuration.ts';
import type { ReportArtifacts } from './report/types.ts';

interface ArchiveFile {
  name: Uint8Array;
  body: Uint8Array;
  checksum: number;
  offset: number;
}

/** Builds a JSON diagnostics archive from the same artifacts displayed by the sample report. */
export function downloadArchive(result: TelescopeResult): void {
  const encoder = new TextEncoder();
  const capture = result.artifacts ?? (result.sample ? sampleReportArtifacts(result) : {});
  const artifacts: Record<string, string> = {
    'README.txt': 'Corridora Telescope design preview\n\nThis is an illustrative JSON diagnostics archive, not a live browser capture.\nNo recorded screenshot, filmstrip, or video is included. The original saved ZIP is used instead when its download URL is supplied.\n',
  };
  const add = (filename: string, value: unknown) => { if (value !== undefined && value !== null) artifacts[filename] = JSON.stringify(value, null, 2); };
  const addCapture = (prefix: string, data: ReportArtifacts) => {
    add(`${prefix}metrics.json`, data.metrics); add(`${prefix}resources.json`, data.resources);
    add(`${prefix}console.json`, data.console); add(`${prefix}pageload.har`, data.har);
  };
  addCapture('', capture);
  if (capture.config) add('config.json', sanitizedConfiguration(capture.config));
  if (capture.scenario) {
    add('scenario.json', { ...capture.scenario, video: undefined, steps: capture.scenario.steps.map(step => ({ ...step,
      artifacts: undefined, media: { status: 'unavailable', reason: 'This sample archive contains JSON diagnostics only.' },
    })) });
    for (const step of capture.scenario.steps) {
      if (/^steps\/[a-zA-Z0-9_/-]+$/.test(step.artifactBase) && !step.artifactBase.split('/').includes('..')) {
        addCapture(`${step.artifactBase}/`, capture.steps?.[step.id] ?? {});
      }
    }
  }
  let offset = 0;
  const files: ArchiveFile[] = Object.entries(artifacts).map(([filename, content]) => {
    const name = encoder.encode(`${result.id}/${filename}`);
    const body = encoder.encode(content);
    const file = { name, body, checksum: crc32(body), offset };
    offset += 30 + name.length + body.length;
    return file;
  });
  const centralSize = files.reduce((total, file) => total + 46 + file.name.length, 0);
  const archive = new Uint8Array(offset + centralSize + 22);
  const view = new DataView(archive.buffer);
  const stamp = dosDate(result.capturedAt);
  for (const file of files) {
    const start = file.offset;
    view.setUint32(start, 0x04034b50, true);
    view.setUint16(start + 4, 20, true);
    view.setUint16(start + 6, 0x0800, true);
    view.setUint16(start + 10, stamp.time, true);
    view.setUint16(start + 12, stamp.date, true);
    view.setUint32(start + 14, file.checksum, true);
    view.setUint32(start + 18, file.body.length, true);
    view.setUint32(start + 22, file.body.length, true);
    view.setUint16(start + 26, file.name.length, true);
    archive.set(file.name, start + 30);
    archive.set(file.body, start + 30 + file.name.length);
  }
  let centralOffset = offset;
  for (const file of files) {
    const start = centralOffset;
    view.setUint32(start, 0x02014b50, true);
    view.setUint16(start + 4, 20, true);
    view.setUint16(start + 6, 20, true);
    view.setUint16(start + 8, 0x0800, true);
    view.setUint16(start + 12, stamp.time, true);
    view.setUint16(start + 14, stamp.date, true);
    view.setUint32(start + 16, file.checksum, true);
    view.setUint32(start + 20, file.body.length, true);
    view.setUint32(start + 24, file.body.length, true);
    view.setUint16(start + 28, file.name.length, true);
    view.setUint32(start + 42, file.offset, true);
    archive.set(file.name, start + 46);
    centralOffset += 46 + file.name.length;
  }
  view.setUint32(centralOffset, 0x06054b50, true);
  view.setUint16(centralOffset + 8, files.length, true);
  view.setUint16(centralOffset + 10, files.length, true);
  view.setUint32(centralOffset + 12, centralSize, true);
  view.setUint32(centralOffset + 16, offset, true);
  downloadFile(`${result.id}-example.zip`, new Blob([archive], { type: 'application/zip' }));
}

function crc32(bytes: Uint8Array): number {
  let checksum = 0xffffffff;
  for (const byte of bytes) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit++) checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0);
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

function dosDate(value: string): { date: number; time: number } {
  const date = new Date(value);
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  return {
    date: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2),
  };
}
