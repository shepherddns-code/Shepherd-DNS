import { useReviewQueue, useApproveReview, useRejectReview, useIgnoreReview } from '../../hooks/useApi';
import { PageHeader, FullPageSpinner, EmptyState } from '../../components/ui';
import { ReviewItem } from '../../types';

export function ReviewPage() {
  const { data: items, isLoading } = useReviewQueue();
  const approve = useApproveReview();
  const reject = useRejectReview();
  const ignore = useIgnoreReview();

  if (isLoading) return <FullPageSpinner />;

  return (
    <div className="p-6">
      <PageHeader
        title="AI Review Queue"
        subtitle={`${(items ?? []).length} items need your attention`}
      />

      {/* Info banner */}
      <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-5 text-sm text-status-review flex items-start gap-3">
        <span className="text-xl flex-shrink-0">🤖</span>
        <div>
          <strong>About AI suggestions:</strong> ShepherdDNS uses AI to identify new services and devices based on DNS patterns. No rules are applied automatically — you approve every change. AI may occasionally misidentify services; you can always reject or edit suggestions.
        </div>
      </div>

      {(items ?? []).length === 0 ? (
        <EmptyState icon="✅" title="Review queue is clear" description="Great job! When new services or devices are detected, they'll appear here for your review." />
      ) : (
        <div className="space-y-4">
          {(items ?? []).map((item: ReviewItem) => (
            <ReviewCard key={item.id} item={item}
              onApprove={() => approve.mutate(item.id)}
              onReject={() => reject.mutate(item.id)}
              onIgnore={() => ignore.mutate(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewCard({ item, onApprove, onReject, onIgnore }: {
  item: ReviewItem;
  onApprove: () => void;
  onReject: () => void;
  onIgnore: () => void;
}) {
  const data = item.data as any;
  const classification = data?.classification;
  const confidence = classification?.confidence ?? 0;
  const confidencePct = Math.round(confidence * 100);

  const typeIcon: Record<string, string> = {
    new_service: '🌐',
    new_device: '📱',
    policy_suggestion: '💡',
    anomaly: '⚠️',
  };

  return (
    <div className="bg-white border-l-4 border-status-review border border-purple-100 rounded-card p-5">
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <span className="text-2xl flex-shrink-0">{typeIcon[item.review_type] ?? '🔍'}</span>
        <div className="flex-1">
          <div className="font-bold text-sm text-content-primary">{item.title}</div>
          <div className="text-xs text-content-muted mt-0.5">{new Date(item.created_at).toLocaleString()}</div>
        </div>
        <div className="flex-shrink-0">
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
            confidence >= 0.85 ? 'bg-amber-50 text-amber-700' :
            confidence >= 0.5 ? 'bg-purple-50 text-status-review' :
            'bg-gray-100 text-content-muted'
          }`}>
            {confidencePct}% confidence
          </span>
        </div>
      </div>

      {/* Description */}
      <p className="text-sm text-content-secondary leading-relaxed mb-4">{item.description}</p>

      {/* Domain evidence */}
      {data?.domains?.length > 0 && (
        <div className="mb-4">
          <div className="text-xs font-bold text-content-muted uppercase tracking-wide mb-1.5">Domains observed</div>
          <div className="flex flex-wrap gap-1.5">
            {(data.domains as string[]).slice(0, 8).map((d: string) => (
              <code key={d} className="text-[10px] bg-surface-bg border border-surface-border px-2 py-0.5 rounded font-mono">{d}</code>
            ))}
            {data.domains.length > 8 && <span className="text-xs text-content-muted">+{data.domains.length - 8} more</span>}
          </div>
        </div>
      )}

      {/* Classification details */}
      {classification && (
        <div className="bg-surface-bg rounded-lg p-3 mb-4 text-sm">
          <div className="grid grid-cols-2 gap-2 text-xs">
            {classification.service_name && <div><span className="text-content-muted">Service:</span> <strong>{classification.service_name}</strong></div>}
            {classification.service_type && <div><span className="text-content-muted">Category:</span> <strong className="capitalize">{classification.service_type?.replace('_', ' ')}</strong></div>}
            {classification.maturity_level !== undefined && <div><span className="text-content-muted">Maturity:</span> <strong>Level {classification.maturity_level}</strong></div>}
            {classification.risks?.length > 0 && (
              <div className="col-span-2">
                <span className="text-content-muted">Risk tags:</span>{' '}
                {classification.risks.map((r: string) => (
                  <span key={r} className="inline-block bg-amber-50 text-amber-700 text-[10px] font-bold px-1.5 py-0.5 rounded mr-1">{r}</span>
                ))}
              </div>
            )}
          </div>
          {classification.reasoning_summary && (
            <p className="text-xs text-content-muted mt-2 pt-2 border-t border-surface-border italic">"{classification.reasoning_summary}"</p>
          )}
        </div>
      )}

      {/* AI recommended policies */}
      {classification?.recommended_policy_by_profile?.length > 0 && (
        <div className="mb-4">
          <div className="text-xs font-bold text-content-muted uppercase tracking-wide mb-1.5">AI recommends</div>
          <div className="space-y-1.5">
            {classification.recommended_policy_by_profile.map((rec: any) => (
              <div key={rec.profile_name} className="flex items-start gap-2 text-xs bg-surface-bg rounded p-2">
                <span className="font-bold text-content-primary w-28 flex-shrink-0">{rec.profile_name}:</span>
                <span className={`font-bold flex-shrink-0 ${
                  rec.suggested_policy === 'allow' ? 'text-status-allowed' :
                  rec.suggested_policy === 'block' ? 'text-status-blocked' :
                  rec.suggested_policy === 'schedule_only' ? 'text-amber-700' :
                  'text-status-review'
                }`}>{rec.suggested_policy.replace('_', ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())}</span>
                <span className="text-content-muted flex-1">{rec.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2 pt-2 border-t border-surface-border">
        <button onClick={onApprove} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
          ✓ Approve suggestion
        </button>
        <button onClick={onReject} className="btn-secondary text-xs py-1.5 px-3 text-status-blocked hover:border-status-blocked">
          ✗ Reject
        </button>
        <button onClick={onIgnore} className="btn-secondary text-xs py-1.5 px-3 text-content-muted ml-auto">
          Ignore for now
        </button>
      </div>
    </div>
  );
}
