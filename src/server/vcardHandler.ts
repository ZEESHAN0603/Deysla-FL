import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';

export interface VcardDownloadOptions {
  /** Ordered list of fixed, trusted candidate file paths to check. */
  candidatePaths: string[];
  /** Fixed download filename used in Content-Disposition. */
  downloadFilename: string;
}

/**
 * Creates an Express handler that serves a fixed vCard (.vcf) file as an
 * attachment download without exposing filesystem paths or accepting user-supplied paths.
 */
export function createVcardDownloadHandler(options: VcardDownloadOptions) {
  const safeFilename = path.basename(options.downloadFilename);
  const resolvedCandidates = options.candidatePaths.map((p) => path.resolve(p));

  return (_req: Request, res: Response) => {
    const targetPath = resolvedCandidates.find((candidate) => {
      try {
        return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    });

    if (!targetPath) {
      return res.status(404).type('text/plain').send('Contact card not found');
    }

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(targetPath);
  };
}
