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
    expect(calls).toEqual([
      ['post', '/v1/automations', rule, { params: { appId: 'app' } }],
      ['post', '/v1/automations/one-shots', shot, { params: {} }],
      ['post', '/v1/automations/a%2Fb/test', { runId: 'r' }, { params: {} }],
      ['post', '/v1/automations/executions/e/retry', {}, { params: {} }],
      ['put', '/v1/automations/budget', { dailyLimitAcu: 5 }, { params: {} }],
      ['get', '/v1/automations/executions', { params: { sourceRunId: 'r' } }],
      ['get', '/v1/automations/targets', { params: { target: 'x', kind: 'workflow' } }],
    ]);
  });
});
