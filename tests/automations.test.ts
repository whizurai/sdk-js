import { AutomationsResource } from '../src/resources/automations';

const http = () => {
  const calls: unknown[][] = [];
  const answer = (method: string) => async (...args: unknown[]) => {
    calls.push([method, ...args]);
    return { data: { automation: { id: 'a' }, execution: { id: 'e' }, executions: [{ id: 'e' }], targets: [{ slug: 'x' }], budget: { dailyLimitAcu: 5 }, matched: true, replayed: false } };
  };
  return { calls, client: { get: answer('get'), post: answer('post'), put: answer('put'), delete: answer('delete') } as never };
};

describe('AutomationsResource', () => {
  it('sends the platform contract unchanged', async () => {
    const { calls, client } = http();
    const automations = new AutomationsResource(client);
    const action = { type: 'run_outcome' as const, outcomeId: 'dst', version: 'latest', inputs: { brief: { from: 'output' as const, output: 'plan' } } };
    const rule = { name: 'n', source: { kind: 'outcome' as const, outcomeId: 'src', version: 'v1', output: 'plan' }, action };
    const shot = { name: 'n', mode: 'use_results' as const, clientRequestId: 'c', source: { kind: 'outcome_run' as const, runId: 'r' }, action };
    expect((await automations.create(rule, { appId: 'app' })).warnings).toEqual([]);
    await automations.oneShot(shot);
    await automations.test('a/b', 'r');
    expect((await automations.retry('e')).id).toBe('e');
    expect((await automations.setBudget(5)).dailyLimitAcu).toBe(5);
    expect(await automations.executions({ sourceRunId: 'r' })).toHaveLength(1);
    expect(await automations.targets('workflow', { target: 'x' })).toEqual([{ slug: 'x' }]);
    await automations.runSource('w/1', { appId: 'app' });
    expect(calls).toEqual([
      ['post', '/v1/automations', rule, { params: { appId: 'app' } }],
      ['post', '/v1/automations/one-shots', shot, { params: {} }],
      ['post', '/v1/automations/a%2Fb/test', { runId: 'r' }, { params: {} }],
      ['post', '/v1/automations/executions/e/retry', {}, { params: {} }],
      ['put', '/v1/automations/budget', { dailyLimitAcu: 5 }, { params: {} }],
      ['get', '/v1/automations/executions', { params: { sourceRunId: 'r' } }],
      ['get', '/v1/automations/targets', { params: { target: 'x', kind: 'workflow' } }],
      ['get', '/v1/automations/run-source/w%2F1', { params: { appId: 'app' } }],
    ]);
  });

  it('sends steps, schedules, primitives and one-run sources unchanged', async () => {
    const { calls, client } = http();
    const automations = new AutomationsResource(client);
    const action = { type: 'run_workflow' as const, workflow: 'w', version: 'latest', inputs: { day: { from: 'schedule' as const, field: 'date' as const } } };
    const schedule = { name: 's', event: 'schedule.fired' as const, source: { kind: 'schedule' as const, cron: '0 9 * * 1-5', timezone: 'UTC', missed: 'run_once' as const }, action };
    const primitive = {
      name: 'p',
      event: 'primitive.created' as const,
      source: { kind: 'primitive' as const, type: 'dataset' as const, status: 'active' as const },
      action: { ...action, inputs: { slug: { from: 'primitive' as const, field: 'slug' as const } } },
    };
    const step = { name: 't', event: 'step.succeeded' as const, source: { kind: 'step' as const, producer: 'workflow' as const, target: 'w', version: 'any', step: 'draft' }, action };
    const shot = { name: 'o', mode: 'when_succeeds' as const, clientRequestId: 'c', source: { kind: 'capability_run' as const, runId: 'r' }, action };
    await automations.create(schedule);
    await automations.create(primitive);
    await automations.create(step);
    await automations.oneShot(shot);
    expect(calls.map((call) => call[2])).toEqual([schedule, primitive, step, shot]);
  });
});
