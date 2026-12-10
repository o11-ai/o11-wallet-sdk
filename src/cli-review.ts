import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { cutText, reviewTextLimits } from './contracts/listings.js';
import { publicOperationSchemas } from './contracts/public-api.js';
import type { ToolClient } from './client.js';
import { ToolClientError } from './client-errors.js';
import { RatingUnsupportedError } from './cli-rate.js';

type Batch = z.input<typeof publicOperationSchemas.rate_results>;
type Review = NonNullable<Batch['reviews']>[number];
export const reviewUsage = 'Use o11 review TOOL achieved|missed --stars 1-5 --use-case TEXT [--review TEXT] [--search-id ID] [TOOL ...], or o11 review --input FILE|-';
const flags: Record<string, 'stars' | 'useCase' | 'review' | 'searchId'> = { '--stars': 'stars', '--use-case': 'useCase', '--review': 'review', '--search-id': 'searchId' };

/**
 * Reviews from the command line, one per tool used (not per call): `TOOL achieved|missed --stars N --use-case TEXT`
 * groups, or `--input FILE|-` with `{ reviews, flags }` or a list of reviews. Checked against the wallet's contract
 * here, so a bad review fails before anything is sent. A purchase is reviewed with `--input` and its purchaseId.
 * Text past what the wallet keeps (`reviewTextLimits`) is cut at a word before sending, so any wallet version takes it.
 */
export async function reviewArguments(args: readonly string[], stdin: () => Promise<string>, runId?: string): Promise<Batch> {
  const run = runId ? { runId } : {};
  if (args[0] === '--input') {
    if (args.length !== 2) throw new Error(reviewUsage);
    const parsed: unknown = JSON.parse(args[1] === '-' ? await stdin() : await readFile(args[1]!, 'utf8'));
    return shortened(publicOperationSchemas.rate_results.parse(Array.isArray(parsed) ? { reviews: parsed, ...run } : { ...run, ...parsed as object }));
  }
  const reviews: Review[] = [];
  for (let index = 0; index < args.length;) {
    const toolId = args[index], verdict = args[index + 1];
    if (!toolId || toolId.startsWith('-') || verdict !== 'achieved' && verdict !== 'missed') throw new Error(reviewUsage);
    const fields: Partial<Record<'stars' | 'useCase' | 'review' | 'searchId', string>> = {};
    for (index += 2; args[index]?.startsWith('--'); index += 2) {
      const name = flags[args[index]!], value = args[index + 1];
      if (!name || value === undefined || value.startsWith('--')) throw new Error(reviewUsage);
      fields[name] = value;
    }
    if (!fields.stars || !fields.useCase) throw new Error(reviewUsage);
    reviews.push({ toolId, achieved: verdict === 'achieved', stars: Number(fields.stars), useCase: fields.useCase,
      ...(fields.review ? { review: fields.review } : {}), ...(fields.searchId ? { searchId: fields.searchId } : {}) });
  }
  if (!reviews.length) throw new Error(reviewUsage);
  return shortened(publicOperationSchemas.rate_results.parse({ reviews, ...run }));
}

/** Each review's use case and text cut to what the wallet keeps: wallets before 2026-12 refuse longer text outright. */
function shortened(batch: Batch): Batch {
  const cut = <T extends { useCase?: string; review?: string }>(item: T): T => ({ ...item,
    ...(item.useCase ? { useCase: cutText(item.useCase, reviewTextLimits.useCase) } : {}),
    ...(item.review ? { review: cutText(item.review, reviewTextLimits.review) } : {}) });
  return { ...batch, ...(batch.reviews ? { reviews: batch.reviews.map(cut) } : {}), ...(batch.ratings ? { ratings: batch.ratings.map(cut) } : {}),
    ...(batch.purchases ? { purchases: batch.purchases.map(cut) } : {}) };
}

/** Sends the reviews in one rate_results request. A wallet from before reviews answers 400; that becomes the next step. */
export async function sendReviews(client: Pick<ToolClient, 'rateResults'>, batch: Batch) {
  try {
    return await client.rateResults(batch);
  } catch (error) {
    if (error instanceof ToolClientError && (error.status === 400 || error.status === 404))
      throw new RatingUnsupportedError('This wallet does not take tool reviews yet. Rate the calls instead: o11 rate ID useful|not-useful');
    throw error;
  }
}
