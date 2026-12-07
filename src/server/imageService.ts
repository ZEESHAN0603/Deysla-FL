import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { execute, isPostgresConfigured } from "./db/postgres.ts";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const ALLOWED_IMAGE_FORMATS = new Set([
  "jpeg",
  "png",
  "webp",
  "gif",
  "svg",
  "tiff",
  "heif",
]);

function isProductionMode(): boolean {
  return process.env.NODE_ENV === "production";
}

function isPathInside(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedBase, resolvedTarget);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function getUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim();
  if (configured && configured !== "") {
    return path.resolve(configured);
  }
  if (isProductionMode()) {
    throw new Error(
      "UPLOADS_DIR environment variable must be set to a persistent directory outside the repository in production (e.g. UPLOADS_DIR=/var/www/deysla-uploads).",
    );
  }
  return path.resolve(process.cwd(), "data", "uploads");
}

export function getLegacyUploadsDir(): string {
  return path.resolve(PUBLIC_DIR, "assets", "uploads");
}

export function ensureUploadsDir(): string {
  const uploadsDir = getUploadsDir();
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  try {
    fs.accessSync(uploadsDir, fs.constants.R_OK | fs.constants.W_OK);
  } catch (err: any) {
    throw new Error(
      `Uploads directory "${uploadsDir}" is not readable/writable by the application process: ${err?.message || err}`,
    );
  }

  const legacyDir = getLegacyUploadsDir();
  const isProd = isProductionMode();

  // In local development, ensure legacy uploads dir exists for Vite static fallback
  if (!isProd && !fs.existsSync(legacyDir)) {
    try {
      fs.mkdirSync(legacyDir, { recursive: true });
    } catch {}
  }

  if (legacyDir !== uploadsDir) {
    // 1. One-way sync: legacyDir -> uploadsDir (preserves tracked legacy assets in UPLOADS_DIR)
    if (fs.existsSync(legacyDir)) {
      try {
        const files = fs.readdirSync(legacyDir);
        for (const file of files) {
          const srcPath = path.join(legacyDir, file);
          const destPath = path.join(uploadsDir, file);
          if (
            fs.existsSync(srcPath) &&
            fs.statSync(srcPath).isFile() &&
            !fs.existsSync(destPath)
          ) {
            fs.copyFileSync(srcPath, destPath);
          }
        }
      } catch (syncErr) {
        console.warn(
          "[DEYSLA ImageService] Note syncing legacy upload files:",
          syncErr,
        );
      }
    }

    // 2. In non-production only, mirror uploadsDir -> legacyDir for local dev convenience.
    // Production mode must never write uploads into the Git working tree (public/assets/uploads).
    if (!isProd && fs.existsSync(uploadsDir) && fs.existsSync(legacyDir)) {
      try {
        const files = fs.readdirSync(uploadsDir);
        for (const file of files) {
          const srcPath = path.join(uploadsDir, file);
          const destPath = path.join(legacyDir, file);
          if (
            fs.existsSync(srcPath) &&
            fs.statSync(srcPath).isFile() &&
            !fs.existsSync(destPath)
          ) {
            fs.copyFileSync(srcPath, destPath);
          }
        }
      } catch (syncErr) {
        console.warn(
          "[DEYSLA ImageService] Note syncing persistent to legacy files:",
          syncErr,
        );
      }
    }
  }

  return uploadsDir;
}

export interface ExistingImageInfo {
  path: string;
  name: string;
  folder: string;
  size: number;
}

export function listExistingImages(): ExistingImageInfo[] {
  const uploadsDir = ensureUploadsDir();
  const legacyDir = getLegacyUploadsDir();

  const folders = [
    { name: "uploads", dir: uploadsDir, prefix: "/uploads/" },
    { name: "legacy-uploads", dir: legacyDir, prefix: "/assets/uploads/" },
    {
      name: "products",
      dir: path.join(PUBLIC_DIR, "assets", "products"),
      prefix: "/assets/products/",
    },
    {
      name: "catalog",
      dir: path.join(PUBLIC_DIR, "assets", "catalog"),
      prefix: "/assets/catalog/",
    },
    {
      name: "brands",
      dir: path.join(PUBLIC_DIR, "assets", "brands"),
      prefix: "/assets/brands/",
    },
  ];

  const results: ExistingImageInfo[] = [];
  const seenPaths = new Set<string>();

  for (const f of folders) {
    if (!fs.existsSync(f.dir)) continue;
    try {
      const files = fs.readdirSync(f.dir);
      for (const file of files) {
        const ext = path.extname(file).toLowerCase();
        if ([".png", ".webp", ".jpg", ".jpeg", ".svg", ".gif"].includes(ext)) {
          const fullPath = path.join(f.dir, file);
          const stat = fs.statSync(fullPath);
          const webPath = `${f.prefix}${file}`;

          if (!seenPaths.has(webPath)) {
            seenPaths.add(webPath);
            results.push({
              path: webPath,
              name: file,
              folder: f.name === "legacy-uploads" ? "uploads" : f.name,
              size: stat.size,
            });
          }
        }
      }
    } catch (err) {
      console.error(`Failed to scan folder ${f.dir}:`, err);
    }
  }

  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export function validateImagePath(requestedPath: string): {
  valid: boolean;
  exists: boolean;
  message: string;
  resolvedPath?: string;
} {
  if (!requestedPath || typeof requestedPath !== "string") {
    return { valid: false, exists: false, message: "Image path is empty." };
  }

  const trimmed = requestedPath.trim();
  if (!trimmed) {
    return { valid: false, exists: false, message: "Image path is empty." };
  }

  // Reject null bytes, backslashes, Windows drive prefixes, UNC paths, and protocol URLs
  if (
    trimmed.includes("\0") ||
    trimmed.includes("\\") ||
    /^[a-zA-Z]:/.test(trimmed) ||
    trimmed.startsWith("//") ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
  ) {
    return {
      valid: false,
      exists: false,
      message: "Invalid or unsafe image path.",
    };
  }

  // Decode URI components safely to catch encoded traversal such as %2e%2e or %2f
  let cleanPath: string;
  try {
    cleanPath = decodeURIComponent(trimmed);
  } catch {
    return {
      valid: false,
      exists: false,
      message: "Malformed URL encoding in image path.",
    };
  }

  if (
    cleanPath.includes("\0") ||
    cleanPath.includes("\\") ||
    cleanPath.includes("%") ||
    cleanPath.split("/").some((segment) => segment === "..")
  ) {
    return {
      valid: false,
      exists: false,
      message: "Path traversal detected in image path.",
    };
  }

  const uploadsDir = ensureUploadsDir();
  const legacyDir = getLegacyUploadsDir();

  // Allowed target paths check
  let targetAbsolutePath: string | null = null;
  let allowedRoots: string[] = [];

  if (cleanPath.startsWith("/uploads/")) {
    const filename = cleanPath.replace(/^\/uploads\//, "");
    if (!filename || filename.endsWith("/")) {
      return { valid: false, exists: false, message: "Image filename is empty." };
    }
    targetAbsolutePath = path.resolve(uploadsDir, filename);
    if (!isPathInside(targetAbsolutePath, uploadsDir)) {
      return {
        valid: false,
        exists: false,
        message: "Path traversal detected in upload path.",
      };
    }
    allowedRoots = [uploadsDir];
  } else if (cleanPath.startsWith("/assets/uploads/")) {
    const filename = cleanPath.replace(/^\/assets\/uploads\//, "");
    if (!filename || filename.endsWith("/")) {
      return { valid: false, exists: false, message: "Image filename is empty." };
    }
    const candidateUploads = path.resolve(uploadsDir, filename);
    const candidateLegacy = path.resolve(legacyDir, filename);
    const uploadsInside = isPathInside(candidateUploads, uploadsDir);
    const legacyInside = isPathInside(candidateLegacy, legacyDir);
    if (!uploadsInside && !legacyInside) {
      return {
        valid: false,
        exists: false,
        message: "Path traversal detected.",
      };
    }
    if (uploadsInside && fs.existsSync(candidateUploads)) {
      targetAbsolutePath = candidateUploads;
    } else if (legacyInside) {
      targetAbsolutePath = candidateLegacy;
    } else {
      return {
        valid: false,
        exists: false,
        message: "Path traversal detected.",
      };
    }
    allowedRoots = [uploadsDir, legacyDir];
  } else if (cleanPath.startsWith("/assets/")) {
    const relativePart = cleanPath.replace(/^\//, "");
    if (!relativePart || relativePart === "assets/" || relativePart.endsWith("/")) {
      return { valid: false, exists: false, message: "Image filename is empty." };
    }
    targetAbsolutePath = path.resolve(PUBLIC_DIR, relativePart);
    if (!isPathInside(targetAbsolutePath, PUBLIC_DIR)) {
      return {
        valid: false,
        exists: false,
        message: "Path traversal detected.",
      };
    }
    allowedRoots = [PUBLIC_DIR];
  } else {
    // Relative or direct file path inside uploads or public (reject leading slash like /etc/passwd)
    if (cleanPath.startsWith("/")) {
      return {
        valid: false,
        exists: false,
        message: "Path must point to /uploads/ or /assets/.",
      };
    }
    const candidateUploads = path.resolve(uploadsDir, cleanPath);
    const candidatePublic = path.resolve(PUBLIC_DIR, cleanPath);
    if (
      isPathInside(candidateUploads, uploadsDir) &&
      fs.existsSync(candidateUploads)
    ) {
      targetAbsolutePath = candidateUploads;
      allowedRoots = [uploadsDir];
    } else if (isPathInside(candidatePublic, PUBLIC_DIR)) {
      targetAbsolutePath = candidatePublic;
      allowedRoots = [PUBLIC_DIR];
    } else {
      return {
        valid: false,
        exists: false,
        message: "Path must point to /uploads/ or /assets/.",
      };
    }
  }

  const ext = path.extname(targetAbsolutePath).toLowerCase();
  if (![".png", ".webp", ".jpg", ".jpeg", ".svg", ".gif"].includes(ext)) {
    return {
      valid: false,
      exists: false,
      message:
        "Path must point to a valid image file (.png, .webp, .jpg, .jpeg, .svg, .gif).",
    };
  }

  const exists = fs.existsSync(targetAbsolutePath);
  if (!exists) {
    return {
      valid: false,
      exists: false,
      message: `File does not exist on server at "${requestedPath}".`,
    };
  }

  // Symlink escape protection: verify resolved realpath stays inside an allowed root
  try {
    const realTarget = fs.realpathSync(targetAbsolutePath);
    const stat = fs.statSync(realTarget);
    if (!stat.isFile()) {
      return {
        valid: false,
        exists: false,
        message: "Target path is not a regular file.",
      };
    }
    const insideAllowedRoot = allowedRoots.some((root) => {
      try {
        return isPathInside(realTarget, fs.realpathSync(root));
      } catch {
        return false;
      }
    });
    if (!insideAllowedRoot) {
      return {
        valid: false,
        exists: false,
        message: "Symlink escape detected outside allowed directory.",
      };
    }
    targetAbsolutePath = realTarget;
  } catch {
    return {
      valid: false,
      exists: false,
      message: `Unable to verify file on storage at "${requestedPath}".`,
    };
  }

  return {
    valid: true,
    exists: true,
    message: "Image file is verified and exists on storage.",
    resolvedPath: targetAbsolutePath,
  };
}

export interface UploadImageDeps {
  executeFn?: typeof execute;
  isPgConfiguredFn?: typeof isPostgresConfigured;
  writeWebpFn?: (buffer: Buffer, destPath: string) => Promise<unknown>;
  promoteTempFileFn?: (tempPath: string, destPath: string) => void;
}

function defaultPromoteTempFile(tempPath: string, destPath: string): void {
  try {
    // Atomic non-overwriting hard link (throws EEXIST on both Windows and POSIX if destPath exists)
    fs.linkSync(tempPath, destPath);
  } catch (err: any) {
    if (err?.code === "EXDEV" || err?.code === "EPERM" || err?.code === "ENOTSUP") {
      fs.copyFileSync(tempPath, destPath, fs.constants.COPYFILE_EXCL);
    } else {
      throw err;
    }
  }
}

export async function processAndSaveImageUpload(
  imageBase64: string,
  preferredName?: string,
  deps?: UploadImageDeps,
): Promise<{ success: boolean; url?: string; error?: string }> {
  const executeFn = deps?.executeFn ?? execute;
  const isPgConfiguredFn = deps?.isPgConfiguredFn ?? isPostgresConfigured;
  const writeWebpFn =
    deps?.writeWebpFn ??
    ((buf: Buffer, destPath: string) =>
      sharp(buf).webp({ quality: 90, effort: 4 }).toFile(destPath));
  const promoteTempFileFn = deps?.promoteTempFileFn ?? defaultPromoteTempFile;

  let tempFilePath: string | null = null;
  let targetFilePath: string | null = null;
  let finalFileCreated = false;
  let mirroredLegacyPath: string | null = null;
  try {
    if (!imageBase64 || typeof imageBase64 !== "string") {
      return { success: false, error: "Image base64 data is required." };
    }

    const trimmedInput = imageBase64.trim();
    if (trimmedInput.startsWith("data:")) {
      const validDataUri = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml|tiff|heif|heic|avif);base64,/i.test(
        trimmedInput,
      );
      if (!validDataUri) {
        return {
          success: false,
          error: "Unsupported or invalid image MIME type.",
        };
      }
    }

    const uploadsDir = ensureUploadsDir();

    // 1. Sanitize base64, validate strict syntax, and enforce max size before decoding
    const base64Data = trimmedInput
      .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "")
      .replace(/[\r\n]/g, "");

    if (
      !base64Data ||
      base64Data.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Data)
    ) {
      return {
        success: false,
        error: "Invalid base64 image encoding.",
      };
    }

    const MAX_SIZE = 5 * 1024 * 1024;
    if (base64Data.length > Math.ceil((MAX_SIZE * 4) / 3) + 64) {
      return {
        success: false,
        error: "File size exceeds maximum allowed limit of 5MB.",
      };
    }

    const buffer = Buffer.from(base64Data, "base64");

    // 2. Validate decoded buffer size (5MB max)
    if (buffer.length > MAX_SIZE) {
      return {
        success: false,
        error: "File size exceeds maximum allowed limit of 5MB.",
      };
    }

    if (buffer.length < 10) {
      return { success: false, error: "Image buffer too small or corrupted." };
    }

    // 3. Validate image using sharp
    let metadata: any;
    try {
      metadata = await sharp(buffer).metadata();
      if (!metadata.format || !ALLOWED_IMAGE_FORMATS.has(metadata.format)) {
        return {
          success: false,
          error: "Invalid or unsupported image format.",
        };
      }
    } catch (sharpErr: any) {
      return {
        success: false,
        error: `Invalid image content: ${sharpErr?.message || "Unrecognized format"}`,
      };
    }

    // 4. Convert to high-quality optimized WebP in a unique temp file inside uploadsDir
    const cleanPrefix = preferredName
      ? preferredName
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 40)
      : "upload";

    const timestamp = Date.now();
    tempFilePath = path.join(
      uploadsDir,
      `.tmp-${timestamp}-${crypto.randomBytes(6).toString("hex")}.webp`,
    );

    await writeWebpFn(buffer, tempFilePath);

    // 5. Promote temp file to a unique, non-overwriting final filename
    let randomHex = crypto.randomBytes(4).toString("hex");
    let filename = `${cleanPrefix || "upload"}-${timestamp}-${randomHex}.webp`;
    let promoted = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt > 0) {
        randomHex = crypto.randomBytes(4).toString("hex");
        filename = `${cleanPrefix || "upload"}-${timestamp}-${randomHex}.webp`;
      }
      const candidatePath = path.join(uploadsDir, filename);
      try {
        promoteTempFileFn(tempFilePath, candidatePath);
        targetFilePath = candidatePath;
        finalFileCreated = true;
        promoted = true;
        break;
      } catch (promoteErr: any) {
        if (promoteErr?.code === "EEXIST") {
          continue;
        }
        throw promoteErr;
      }
    }

    if (!promoted || !targetFilePath) {
      return {
        success: false,
        error: "Unable to allocate unique filename for upload.",
      };
    }

    // Remove temporary file after successful promotion
    if (fs.existsSync(tempFilePath)) {
      try {
        fs.unlinkSync(tempFilePath);
      } catch {}
    }
    tempFilePath = null;

    const stat = fs.statSync(targetFilePath);
    const publicUrl = `/uploads/${filename}`;

    // Mirror to legacy uploads directory ONLY in non-production local dev
    const legacyDir = getLegacyUploadsDir();
    if (!isProductionMode() && legacyDir !== uploadsDir && fs.existsSync(legacyDir)) {
      try {
        const candidateMirror = path.join(legacyDir, filename);
        fs.copyFileSync(targetFilePath, candidateMirror);
        mirroredLegacyPath = candidateMirror;
      } catch (copyErr) {
        console.warn(
          "[DEYSLA ImageService] Note mirroring to legacy uploads:",
          copyErr,
        );
      }
    }

    // 6. Record upload in PostgreSQL cms_media table
    // In production or whenever PostgreSQL is configured, DB persistence is mandatory.
    if (isPgConfiguredFn() || isProductionMode()) {
      if (!isPgConfiguredFn()) {
        if (finalFileCreated && targetFilePath && fs.existsSync(targetFilePath)) {
          try {
            fs.unlinkSync(targetFilePath);
          } catch {}
        }
        if (mirroredLegacyPath && fs.existsSync(mirroredLegacyPath)) {
          try {
            fs.unlinkSync(mirroredLegacyPath);
          } catch {}
        }
        return {
          success: false,
          error: "PostgreSQL is not configured; cannot persist upload metadata.",
        };
      }

      try {
        const mediaId = `media-${timestamp}-${randomHex}`;
        await executeFn(
          `INSERT INTO cms_media (id, filename, public_url, folder, size_bytes, mime_type, uploaded_at)
           VALUES ($1, $2, $3, 'uploads', $4, 'image/webp', NOW())`,
          [mediaId, filename, publicUrl, stat.size],
        );
      } catch (dbErr: any) {
        // Rollback newly written file if database logging fails (never delete pre-existing files)
        if (finalFileCreated && targetFilePath && fs.existsSync(targetFilePath)) {
          try {
            fs.unlinkSync(targetFilePath);
          } catch {}
        }
        if (mirroredLegacyPath && fs.existsSync(mirroredLegacyPath)) {
          try {
            fs.unlinkSync(mirroredLegacyPath);
          } catch {}
        }
        return {
          success: false,
          error: `Database failure saving upload record: ${dbErr?.message || "Database insert failed"}`,
        };
      }
    }

    return { success: true, url: publicUrl };
  } catch (err: any) {
    if (tempFilePath && fs.existsSync(tempFilePath)) {
      try {
        fs.unlinkSync(tempFilePath);
      } catch {}
    }
    if (finalFileCreated && targetFilePath && fs.existsSync(targetFilePath)) {
      try {
        fs.unlinkSync(targetFilePath);
      } catch {}
    }
    if (mirroredLegacyPath && fs.existsSync(mirroredLegacyPath)) {
      try {
        fs.unlinkSync(mirroredLegacyPath);
      } catch {}
    }
    console.error(
      "[DEYSLA ImageService] Error in processAndSaveImageUpload:",
      err,
    );
    return {
      success: false,
      error: err?.message || "Failed to process and store image upload.",
    };
  }
}
