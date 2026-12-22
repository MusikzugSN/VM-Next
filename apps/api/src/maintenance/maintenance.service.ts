import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { todayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { MAINTENANCE_ORDER, type MaintenanceResult, type MaintenanceTask, type MaintenanceTaskName } from './maintenance-tasks';
import { describeErrorWithStack } from '../common/logging/describe-error';

const INTERVAL_MS = 60 * 60 * 1000;

@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MaintenanceService.name);
  private readonly tasks = new Map<MaintenanceTaskName, MaintenanceTask>();
  private readonly doneOn = new Map<MaintenanceTaskName, string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(@Inject(AppConfig) private readonly config: AppConfig) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.runDue(), INTERVAL_MS);
    this.timer.unref();
    void this.runDue();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  register(name: MaintenanceTaskName, task: MaintenanceTask): void {
    if (this.tasks.has(name)) throw new Error(`Maintenance task ${name} is registered twice`);
    this.tasks.set(name, task);
  }

  async runDue(today = todayIn(this.config.get('APP_TIMEZONE'))): Promise<MaintenanceResult> {
    const due = MAINTENANCE_ORDER.filter((name) => this.doneOn.get(name) !== today);
    const result = await this.runTasks(due, today);
    if (Object.keys(result.results).length) this.logger.log(`maintenance ${today}: ${JSON.stringify(result.results)}`);
    return result;
  }

  run(today: string): Promise<MaintenanceResult> {
    return this.runTasks(MAINTENANCE_ORDER, today);
  }

  private async runTasks(names: readonly MaintenanceTaskName[], today: string): Promise<MaintenanceResult> {
    const result: MaintenanceResult = { results: {}, failed: [] };
    for (const name of names) {
      const task = this.tasks.get(name);
      if (!task) continue;
      try {
        result.results[name] = await task(today);
        this.doneOn.set(name, today);
      } catch (error) {
        result.failed.push(name);
        this.logger.error(`maintenance task ${name} failed`, describeErrorWithStack(error));
      }
    }
    return result;
  }
}
