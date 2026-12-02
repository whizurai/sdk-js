/**
 * Automations resource — when a run finishes, a step succeeds, a schedule comes
 * round or a primitive is created, start an outcome, capability or workflow. An app-bound API key implies the app; any other caller passes `appId`.
 */

import { AxiosInstance } from 'axios';
import {
  Automation,
  AutomationBudget,
  AutomationExecution,
  AutomationIssue,
  AutomationOneShotInput,
  AutomationRunSource,
  AutomationTarget,
  AutomationTestResult,
  CreateAutomationInput,
} from '../types';

const path = (...parts: string[]) => `/v1/automations${parts.map((part) => `/${encodeURIComponent(part)}`).join('')}`;

export interface AutomationScope {
  appId?: string;
}

export class AutomationsResource {
  constructor(private readonly http: AxiosInstance) {}

  async list(scope: AutomationScope = {}): Promise<{ automations: Automation[]; budget: AutomationBudget }> {
    const res = await this.http.get(path(), { params: scope });
    return res.data;
  }

  async get(id: string, scope: AutomationScope = {}): Promise<Automation> {
    const res = await this.http.get(path(id), { params: scope });
    return res.data.automation;
  }

  /** Acts on runs that finish after it is saved, never on existing results. */
  async create(input: CreateAutomationInput, scope: AutomationScope = {}): Promise<{ automation: Automation; warnings: AutomationIssue[] }> {
    const res = await this.http.post(path(), input, { params: scope });
    return { automation: res.data.automation, warnings: res.data.warnings ?? [] };
  }

  /** Any change is a new revision. */
  async update(id: string, input: Partial<CreateAutomationInput>, scope: AutomationScope = {}): Promise<{ automation: Automation; warnings: AutomationIssue[] }> {
    const res = await this.http.put(path(id), input, { params: scope });
    return { automation: res.data.automation, warnings: res.data.warnings ?? [] };
  }

  async delete(id: string, scope: AutomationScope = {}): Promise<void> {
    await this.http.delete(path(id), { params: scope });
  }

  /** Would this run have matched, and with what input? */
  async test(id: string, runId: string, scope: AutomationScope = {}): Promise<AutomationTestResult> {
    const res = await this.http.post(path(id, 'test'), { runId }, { params: scope });
    return res.data;
  }

  /** One downstream run from one exact run. */
  async oneShot(input: AutomationOneShotInput, scope: AutomationScope = {}): Promise<{ automation: Automation; execution: AutomationExecution | null; replayed: boolean }> {
    const res = await this.http.post(path('one-shots'), input, { params: scope });
    return res.data;
  }

  /** Capabilities or workflows an automation here may run; `target` returns one with each version's inputs. */
  async targets(kind: 'capability' | 'workflow', options: AutomationScope & { target?: string } = {}): Promise<AutomationTarget[]> {
    const res = await this.http.get(path('targets'), { params: { ...options, kind } });
    return res.data.targets ?? [];
  }

  /** What a capability or workflow run page can be a one-shot's source as. 404 `NOT_A_SOURCE` when it cannot. */
  async runSource(runId: string, scope: AutomationScope = {}): Promise<AutomationRunSource> {
    const res = await this.http.get(path('run-source', runId), { params: scope });
    return res.data;
  }

  async executions(options: AutomationScope & { automationId?: string; sourceRunId?: string; limit?: number } = {}): Promise<AutomationExecution[]> {
    const res = await this.http.get(path('executions'), { params: options });
    return res.data.executions ?? [];
  }

  /** Resume a blocked or failed execution. It still starts at most one run. */
  async retry(executionId: string, scope: AutomationScope = {}): Promise<AutomationExecution> {
    const res = await this.http.post(path('executions', executionId, 'retry'), {}, { params: scope });
    return res.data.execution;
  }

  async budget(scope: AutomationScope = {}): Promise<AutomationBudget> {
    const res = await this.http.get(path('budget'), { params: scope });
    return res.data.budget;
  }

  /** ACU per UTC day, shared by every automation in the app. */
  async setBudget(dailyLimitAcu: number, scope: AutomationScope = {}): Promise<AutomationBudget> {
    const res = await this.http.put(path('budget'), { dailyLimitAcu }, { params: scope });
    return res.data.budget;
  }
}
