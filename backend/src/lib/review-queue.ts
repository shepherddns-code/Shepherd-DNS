import { getAdminClient } from './supabase.js';

export interface PendingReviewItem {
  review_type: string;
  title: string;
  description: string;
  data: Record<string, unknown>;
}

/**
 * Add a review item only if no pending item with the same
 * (tenant_id, review_type, title) exists.
 *
 * Migration 010 makes the unique key apply to pending rows only, so a title
 * that was already approved, rejected or ignored can become pending again.
 * Returns true when a new pending row was inserted.
 */
export async function enqueuePendingReviewItem(
  tenantId: string,
  item: PendingReviewItem
): Promise<boolean> {
  const db = getAdminClient();

  const { data: existing } = await db
    .from('parent_review_queue')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('review_type', item.review_type)
    .eq('title', item.title)
    .eq('status', 'pending')
    .single();

  if (existing) return false;

  const { error } = await db.from('parent_review_queue').insert({
    tenant_id: tenantId,
    review_type: item.review_type,
    title: item.title,
    description: item.description,
    data: item.data,
    status: 'pending',
  });

  return !error;
}
