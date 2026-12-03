import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { defineConfig, loadEnv } from 'vite';
import {
  convertTransitExport,
  transitExportSourceNames,
} from './scripts/transit-export-converter.js';
import { assertValidTransitImport } from './convex/transitValidation.js';

const execFileAsync = promisify(execFile);
const DRAFT_PREVIEW_PATH = '/__local/transit/draft-preview';
const DRAFT_PREPARE_PATH = '/__local/transit/draft-import/prepare';
const DRAFT_SAVE_PATH = '/__local/transit/draft-import/save';
const MAX_REQUEST_BYTES = 20 * 1024 * 1024;
const MAX_PREPARED_DRAFTS = 24;
const PREPARED_DRAFT_TTL_MS = 5 * 60 * 1000;
const preparedDrafts = new Map();

function respondJson(response, statusCode, value) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.end(JSON.stringify(value));
}

function isLoopback(address) {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

function hasLocalOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;

  try {
    const parsedOrigin = new URL(origin);
    const requestHost = request.headers.host;
    return (
      parsedOrigin.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(parsedOrigin.hostname) &&
      parsedOrigin.host === requestHost
    );
  } catch {
    return false;
  }
}

async function readJsonBody(request) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_REQUEST_BYTES) {
      const error = new Error('Request body exceeds the local import limit.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must contain valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

function getDevelopmentDeployment(server) {
  const environment = loadEnv(server.config.mode, server.config.envDir, '');
  const deploymentMatch = environment.CONVEX_DEPLOYMENT?.match(
    /^dev:([a-z0-9-]+)$/i,
  );
  if (!deploymentMatch) {
    return {
      error:
        'Local draft operations require a configured Convex development deployment.',
    };
  }

  const deploymentName = deploymentMatch[1];
  let frontendConvexUrl;
  try {
    frontendConvexUrl = new URL(environment.VITE_CONVEX_URL);
  } catch {
    return {
      error:
        'Local draft operations require a valid VITE_CONVEX_URL for the development deployment.',
    };
  }
  if (
    frontendConvexUrl.protocol !== 'https:' ||
    frontendConvexUrl.hostname !== `${deploymentName}.convex.cloud`
  ) {
    return {
      error:
        'Local draft operations are disabled because VITE_CONVEX_URL does not match the configured development deployment.',
    };
  }
  return { deploymentName };
}

async function runConvexFunction(server, deploymentName, functionName, args) {
  const cliPath = resolve(server.config.root, 'node_modules/convex/bin/main.js');
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      cliPath,
      'run',
      functionName,
      JSON.stringify(args),
      '--deployment',
      deploymentName,
    ],
    {
      cwd: server.config.root,
      timeout: 30_000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    },
  );
  return JSON.parse(stdout);
}

function prunePreparedDrafts(now = Date.now()) {
  for (const [token, prepared] of preparedDrafts) {
    if (prepared.expiresAt <= now) preparedDrafts.delete(token);
  }
}

async function prepareDraftImport(server, request, response, deploymentName) {
  let input;
  try {
    input = await readJsonBody(request);
  } catch (error) {
    return respondJson(response, error.statusCode ?? 400, {
      error: error.message,
    });
  }

  const sourceNames = transitExportSourceNames();
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (key) => !['routeId', 'patternId', 'files'].includes(key),
    ) ||
    typeof input.routeId !== 'string' ||
    !input.routeId.trim() ||
    input.routeId.length > 200 ||
    typeof input.patternId !== 'string' ||
    !input.patternId.trim() ||
    input.patternId.length > 200 ||
    !input.files ||
    typeof input.files !== 'object' ||
    Array.isArray(input.files) ||
    Object.keys(input.files).length !== sourceNames.length ||
    sourceNames.some((name) => typeof input.files[name] !== 'string') ||
    Object.keys(input.files).some((name) => !sourceNames.includes(name))
  ) {
    return respondJson(response, 400, {
      error:
        'Provide the selected route and pattern IDs plus all four canonical source files.',
    });
  }

  let conversion;
  try {
    conversion = convertTransitExport(input.files, {
      routeId: input.routeId.trim(),
      patternId: input.patternId.trim(),
    });
    assertValidTransitImport(conversion.packageValue);
  } catch (error) {
    return respondJson(response, 422, {
      error: error.message,
    });
  }

  let impact;
  try {
    impact = await runConvexFunction(
      server,
      deploymentName,
      'transitImports:previewImportImpact',
      { package: conversion.packageValue },
    );
  } catch {
    server.config.logger.error(
      'Draft import review failed. Check the Convex CLI session and development deployment.',
    );
    return respondJson(response, 502, {
      error:
        'Could not review shared-record effects in Convex development. No data was written.',
    });
  }
  if (
    !Array.isArray(impact.affectedPatterns) ||
    !Array.isArray(impact.warnings)
  ) {
    return respondJson(response, 502, {
      error: 'Convex returned an invalid shared-pattern review response.',
    });
  }

  prunePreparedDrafts();
  if (preparedDrafts.size >= MAX_PREPARED_DRAFTS) {
    return respondJson(response, 429, {
      error: 'Too many draft reviews are pending. Wait a few minutes and retry.',
    });
  }

  const token = randomUUID();
  const warnings = [...new Set([...conversion.warnings, ...impact.warnings])];
  const expiresAt = Date.now() + PREPARED_DRAFT_TTL_MS;
  preparedDrafts.set(token, {
    packageValue: conversion.packageValue,
    deploymentName,
    warnings,
    report: conversion.report,
    affectedPatterns: impact.affectedPatterns,
    expiresAt,
  });
  return respondJson(response, 200, {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    warnings,
    report: conversion.report,
    affectedPatterns: impact.affectedPatterns,
  });
}

async function savePreparedDraft(server, request, response, deploymentName) {
  let input;
  try {
    input = await readJsonBody(request);
  } catch (error) {
    return respondJson(response, error.statusCode ?? 400, {
      error: error.message,
    });
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    typeof input.token !== 'string' ||
    Object.keys(input).some(
      (key) => !['token', 'confirmSharedEffects'].includes(key),
    ) ||
    (input.confirmSharedEffects !== undefined &&
      typeof input.confirmSharedEffects !== 'boolean')
  ) {
    return respondJson(response, 400, {
      error: 'Provide a valid prepared-draft token and confirmation value.',
    });
  }

  prunePreparedDrafts();
  const prepared = preparedDrafts.get(input.token);
  if (!prepared) {
    return respondJson(response, 409, {
      error: 'This draft review expired. Prepare and review it again before saving.',
    });
  }
  if (prepared.deploymentName !== deploymentName) {
    preparedDrafts.delete(input.token);
    return respondJson(response, 409, {
      error:
        'The configured development deployment changed. Prepare and review the draft again.',
    });
  }
  if (
    prepared.affectedPatterns.length > 0 &&
    input.confirmSharedEffects !== true
  ) {
    return respondJson(response, 409, {
      error:
        'Confirm the listed shared-pattern effects before saving this draft.',
    });
  }

  preparedDrafts.delete(input.token);
  try {
    const result = await runConvexFunction(
      server,
      deploymentName,
      'transitImports:savePreparedPackage',
      {
        package: prepared.packageValue,
        expectedAffectedPatterns: prepared.affectedPatterns.map(
          ({ patternExternalId, publicationStatus, sharedRecords }) => ({
            patternExternalId,
            publicationStatus,
            sharedRecords,
          }),
        ),
      },
    );
    return respondJson(response, 200, {
      ...result,
      savedAt: new Date().toISOString(),
      warnings: prepared.warnings,
    });
  } catch (error) {
    server.config.logger.error(
      'Development draft save failed. Check the Convex CLI session and development deployment.',
    );
    const errorOutput = [
      error.stderr,
      error.stdout,
      error.message,
    ].filter(Boolean).join('\n');
    if (errorOutput.includes('Shared-pattern effects changed after review.')) {
      return respondJson(response, 409, {
        error:
          'Shared-pattern effects changed after review. Prepare and review the draft again before saving.',
      });
    }
    return respondJson(response, 502, {
      error:
        'The development draft could not be saved. Check the Convex CLI session and prepare the draft again before retrying.',
    });
  }
}

async function previewDraft(server, response, patternExternalId, deploymentName) {
  try {
    const draft = await runConvexFunction(
      server,
      deploymentName,
      'transitImports:previewDraftPattern',
      { patternExternalId },
    );
    return respondJson(response, 200, draft);
  } catch {
    server.config.logger.error(
      'Local Convex draft preview failed. Check the pattern ID, CLI session, and development deployment.',
    );
    return respondJson(response, 502, {
      error:
        'Could not load this draft. Check the pattern ID, Convex CLI session, and configured development deployment.',
    });
  }
}

function localDraftPreviewPlugin() {
  return {
    name: 'local-convex-draft-workflow',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url) return next();

        let requestUrl;
        try {
          requestUrl = new URL(request.url, 'http://127.0.0.1');
        } catch {
          return next();
        }

        const path = requestUrl.pathname;
        if (
          ![
            DRAFT_PREVIEW_PATH,
            DRAFT_PREPARE_PATH,
            DRAFT_SAVE_PATH,
          ].includes(path)
        ) {
          return next();
        }

        const expectedMethod =
          path === DRAFT_PREVIEW_PATH ? 'GET' : 'POST';
        const isWriteRequest = path !== DRAFT_PREVIEW_PATH;
        if (
          !isLoopback(request.socket.remoteAddress) ||
          !hasLocalOrigin(request) ||
          (isWriteRequest && !request.headers.origin)
        ) {
          return respondJson(response, 403, {
            error: 'Local transit operations are available only from this computer.',
          });
        }
        if (request.method !== expectedMethod) {
          response.setHeader('Allow', expectedMethod);
          return respondJson(response, 405, {
            error: `This local transit operation supports ${expectedMethod} requests only.`,
          });
        }
        if (
          isWriteRequest &&
          !request.headers['content-type']?.toLowerCase().startsWith(
            'application/json',
          )
        ) {
          return respondJson(response, 415, {
            error: 'Local draft operations require an application/json body.',
          });
        }
        const contentLength = Number(request.headers['content-length']);
        if (
          isWriteRequest &&
          Number.isFinite(contentLength) &&
          contentLength > MAX_REQUEST_BYTES
        ) {
          return respondJson(response, 413, {
            error: 'Request body exceeds the local import limit.',
          });
        }

        const configured = getDevelopmentDeployment(server);
        if (!configured.deploymentName) {
          return respondJson(response, 503, {
            error: configured.error,
          });
        }

        if (path === DRAFT_PREPARE_PATH) {
          return void prepareDraftImport(
            server,
            request,
            response,
            configured.deploymentName,
          ).catch(() => {
            server.config.logger.error('Local draft preparation failed.');
            if (!response.headersSent) {
              respondJson(response, 500, {
                error: 'Could not prepare this development draft.',
              });
            }
          });
        }
        if (path === DRAFT_SAVE_PATH) {
          return void savePreparedDraft(
            server,
            request,
            response,
            configured.deploymentName,
          ).catch(() => {
            server.config.logger.error('Local development draft save failed.');
            if (!response.headersSent) {
              respondJson(response, 500, {
                error: 'Could not save this development draft.',
              });
            }
          });
        }

        const patternExternalId = requestUrl.searchParams
          .get('patternExternalId')
          ?.trim();
        if (!patternExternalId || patternExternalId.length > 200) {
          return respondJson(response, 400, {
            error: 'Provide a valid patternExternalId.',
          });
        }
        return void previewDraft(
          server,
          response,
          patternExternalId,
          configured.deploymentName,
        );
      });
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [localDraftPreviewPlugin()],
  server: {
    host: '127.0.0.1',
  },
  esbuild: {
    jsx: 'automatic',
  },
  build: {
    rollupOptions: {
      input: resolve(process.cwd(), 'index.html'),
    },
  },
});
