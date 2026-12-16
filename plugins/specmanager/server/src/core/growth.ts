import fs from "node:fs/promises";
import path from "node:path";
import { ProductProfile, ProductProfileSchema, Scorecard, ScorecardSchema } from "./types.js";
import { growthDir, productDir, productPlaysDir, projectRoot } from "./paths.js";
import { nowIso, slugify } from "./ids.js";
import { ensureSpecsRoot, uniqueSlug } from "./features.js";
import { events } from "./events.js";

/** Product id for a growth slug. */
export function productId(slug: string): string {
  return `product-${slug}`;
}

/** Slug of a product id; throws on anything else. */
export function productSlug(id: string): string {
  if (!id.startsWith("product-")) throw new Error(`Not a product id: ${id}`);
  return id.slice("product-".length);
}

export function productProfileFile(slug: string, root = projectRoot()): string {
  return path.join(productDir(slug, root), "profile.json");
}

export function productScorecardFile(slug: string, root = projectRoot()): string {
  return path.join(productDir(slug, root), "scorecard.json");
}

/** `growth/pending.json`: shipped features waiting for a product. */
export function growthPendingFile(root = projectRoot()): string {
  return path.join(growthDir(root), "pending.json");
}

const RESERVED_SLUGS = new Set(["init"]);
const CODE_RE = /^[A-Z]{2,4}$/;

/** Default 2–4 capital code: initials of a multi-word title, else its first three letters. */
export function defaultProductCode(title: string): string {
  const words = title.toUpperCase().replace(/[^A-Z]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const initials = words.map((w) => w[0]).join("").slice(0, 4);
  const code = initials.length >= 2 ? initials : (words[0] ?? "").slice(0, 3);
  if (!CODE_RE.test(code)) throw new Error(`Cannot derive a 2–4 capital code from "${title}"; pass one`);
  return code;
}

/**
 * Create `growth/<slug>/profile.json` (unaudited) and an empty `scorecard.json`.
 * `repos` are paths, absolute or relative to the project root; the slug `init` is refused.
 */
export async function createProduct(
  input: { title: string; site: string; repos: string[]; code?: string },
  root = projectRoot()
): Promise<ProductProfile> {
  const base = slugify(input.title);
  if (RESERVED_SLUGS.has(base)) throw new Error(`The product name "${input.title}" is reserved; pick another`);
  const code = input.code ?? defaultProductCode(input.title);
  if (!CODE_RE.test(code)) throw new Error(`Product code must be 2–4 capital letters, got "${code}"`);

  await ensureSpecsRoot(root);
  await fs.mkdir(growthDir(root), { recursive: true });
  const slug = await uniqueSlug(base, growthDir(root));
  await fs.mkdir(productPlaysDir(slug, root), { recursive: true });

  const profile = ProductProfileSchema.parse({
    id: productId(slug),
    slug,
    title: input.title,
    code,
    site: input.site,
    repos: input.repos.map((p) => {
      const abs = path.resolve(root, p);
      return { name: path.basename(abs), sourcePath: path.relative(path.dirname(root), abs) };
    }),
    createdAt: nowIso(),
  });
  const scorecard = ScorecardSchema.parse({ productId: profile.id });
  await fs.writeFile(productProfileFile(slug, root), JSON.stringify(profile, null, 2), "utf8");
  await fs.writeFile(productScorecardFile(slug, root), JSON.stringify(scorecard, null, 2), "utf8");
  events.emit({ type: "product.created", productId: profile.id });
  return profile;
}

/** All products, oldest first; a malformed profile.json is skipped with a stderr warning. */
export async function listProducts(root = projectRoot()): Promise<ProductProfile[]> {
  const entries = await fs.readdir(growthDir(root), { withFileTypes: true }).catch(() => []);
  const products: ProductProfile[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = productProfileFile(entry.name, root);
    const raw = await fs.readFile(file, "utf8").catch(() => null);
    if (raw === null) continue;
    try {
      products.push(ProductProfileSchema.parse(JSON.parse(raw)));
    } catch (err) {
      console.error(`specmanager: skipping malformed ${file}: ${(err as Error).message}`);
    }
  }
  products.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return products;
}

/** Read one product's profile by id. */
export async function readProduct(id: string, root = projectRoot()): Promise<ProductProfile> {
  const slug = productSlug(id);
  const raw = await fs.readFile(productProfileFile(slug, root), "utf8").catch(() => null);
  if (raw === null) throw new Error(`Product not found: ${id}`);
  return ProductProfileSchema.parse(JSON.parse(raw));
}

/** Read one product's scorecard; a missing file reads as an empty scorecard. */
export async function readScorecard(id: string, root = projectRoot()): Promise<Scorecard> {
  const raw = await fs.readFile(productScorecardFile(productSlug(id), root), "utf8").catch(() => null);
  if (raw === null) return ScorecardSchema.parse({ productId: id });
  return ScorecardSchema.parse(JSON.parse(raw));
}
