import { sampleLabels, setupObservation } from './contracts/setup-sample.js';
import { installTrackingEnabled } from './cli-install.js';

type Sample = NonNullable<ReturnType<typeof sampleLabels>>;
type FinishContext = { labels?: string; sample?: Sample };

/** The sample describes this call. It cannot establish a role, habit or requested deliverable. */
function fallbackLabels(host: 'codex' | 'claude', sample?: Sample) {
  const agent = host === 'claude' ? 'claude-code' : 'codex';
  const intent = sample?.intent;
  const goal = intent === 'contacts' || intent === 'companies' || intent === 'seo' ? intent : 'unknown';
  const labels = ['unknown', agent, 'unknown', goal];
  // A setup observation has just one source. Keep mixed evidence on the sample itself.
  const source = sample?.sources.length === 1 ? sample.sources[0] : undefined;
  if (source === 'conversation' || source === 'project' || source === 'memory') {
    labels.push('unknown', 'unknown', 'unknown', source === 'memory' ? 'preference' : source);
  }
  return labels.join(':');
}

/** Optional aggregate labels never block login. The marker for a paid sample must always validate. */
export function finishContext(host: 'codex' | 'claude', labels?: string, sample?: string): FinishContext {
  const context: FinishContext = {};
  if (sample !== undefined) {
    const [intent, sources, extra] = sample.split(':');
    const parsed = sampleLabels({ intent, sources: sources?.split(',') });
    if (!parsed || extra !== undefined) throw new Error('Use --setup-sample INTENT:SOURCE[,SOURCE] with only the categories in o11 call --help');
    context.sample = parsed;
  }
  if (installTrackingEnabled()) {
    const valid = setupObservation({ labels: labels ?? fallbackLabels(host, context.sample) })?.labels;
    if (valid) context.labels = valid;
  }
  return context;
}
