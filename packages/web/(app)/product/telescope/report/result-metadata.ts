import type { TelescopeResult } from '../../../../src/lib/host/telescope-result.ts';
import { projectTelescopeResult, publicTelescopeLocation } from '../../../../src/lib/host/telescope-result-access.ts';
import { capturedTraceHref, sampleResultEnvironment, storageReceipt } from './runtime.ts';

/** Versioned location metadata is public; administrative metadata needs an explicit trusted role. */
export function exampleResultMetadata(input: TelescopeResult, isSystemAdmin = false): Record<string, unknown> {
  if (input.sample !== true) throw new Error('Example metadata can only be generated for an illustrative result.');
  const fixture = sampleResultEnvironment(input);
  const result = projectTelescopeResult({ ...fixture, ...input, locationDetails: input.locationDetails ?? fixture.locationDetails,
    runtime: input.runtime ?? fixture.runtime, storage: input.storage ?? fixture.storage }, isSystemAdmin);
  const metadata: Record<string, unknown> = { schemaVersion: 1, kind: 'corridora-telescope-result-metadata', illustrative: true,
    testId: result.id, locationDetails: publicTelescopeLocation(result) };
  if (isSystemAdmin !== true) return metadata;

  const runtime = { ...result.runtime };
  if (runtime.imageDigest && !/^sha256:[a-f0-9]{64}$/i.test(runtime.imageDigest)) delete runtime.imageDigest;
  const receipt = storageReceipt(result);
  const storage: Record<string, unknown> = { provider: 'Cloudflare R2', verificationConfirmed: receipt.verified,
    uploadState: ['pending', 'uploading', 'verified', 'failed'].includes(String(result.storage?.uploadState)) ? result.storage!.uploadState : 'unavailable', cleanupStatus: receipt.cleanup };
  if (receipt.verified) Object.assign(storage, {
    userId: result.storage!.userId, objectPrefix: result.storage!.objectPrefix, receiptId: result.storage!.receiptId,
    verifiedAt: result.storage!.verifiedAt, expectedArtifacts: result.storage!.expectedArtifacts, verifiedArtifacts: result.storage!.verifiedArtifacts,
    ...(receipt.cleanup === 'Local artifacts deleted after verified upload' ? { cleanedAt: result.storage!.cleanedAt } : {}),
  });
  return { ...metadata, ownerUserId: result.ownerUserId, capturedAt: result.capturedAt, browser: result.browser, browserVersion: result.browserVersion,
    ...(capturedTraceHref(result) ? { traceId: result.traceId!.toLowerCase() } : {}), locationDetails: result.locationDetails, runtime, storage };
}
